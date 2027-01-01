'use strict';
// Tests for removing the 2D playlist/karaoke pages: playlist-ui="page" uses the in-world panel,
// fallbacks without UI Kit or when the panel fails show a screen notice and log why without
// opening any broken page or throwing, openPage stays working for other links, 2D fallback logs
// no playlist page URL, and the server no longer sends AUTO_SYNC_STATE_CHANGED to playlist sockets.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const COMMANDS_SRC = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
const CORE_SRC = fs.readFileSync(
  process.env.FVP_TEST_CORE_PATH || path.join(ROOT, 'public', 'core.js'),
  'utf8'
);
const PANEL_SRC = fs.readFileSync(
  process.env.FVP_TEST_PANEL_PATH || path.join(ROOT, 'public', 'playlist-panel.js'),
  'utf8'
);

function makeEnv(opts = {}) {
  let now = 1_700_000_000_000;
  let perfNow = 1000;
  const logs = [];
  const toasts = [];
  const openedPages = [];
  const browserActions = [];
  const domAppended = [];
  const gameObjects = [];
  const timers = new Map();
  let nextTimerId = 1;

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    return args.length ? new Date(...args) : new Date(now);
  }
  FakeDate.now = () => now;
  FakeDate.prototype = Date.prototype;

  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    timers.set(id, { id, fn, at: now + Math.max(0, Number(ms) || 0) });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };
  const setIntervalFake = () => nextTimerId++;
  const clearIntervalFake = () => {};

  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  }
  class Vector4 {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  }
  class GameObject {
    constructor(cfg) {
      this.name = (cfg && cfg.name) || 'GO';
      this._handlers = {};
      this.destroyed = false;
      gameObjects.push(this);
    }
    async Async() { return this; }
    async AddComponent(comp) { return comp; }
    On(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); }
    emit(ev, detail) { (this._handlers[ev] || []).forEach(fn => fn({ detail })); }
    SetActive() {}
    SetLocalScale() {}
    Destroy() { this.destroyed = true; }
  }
  class Browser {
    constructor(cfg) { this.url = cfg.url; this.unityId = 1; }
    RunActions(json) { browserActions.push(JSON.parse(json)); }
    ToggleInteraction() {}
  }
  class UI {}
  if (!opts.noUiKit) {
    UI.prototype.CreateKitButton = function () {};
  }

  const scene = {
    unityLoaded: true,
    localUser: { uid: 'u1', name: 'Alice' },
    objects: {},
    On() {},
    Off() {},
    OpenPage: opts.openPageMode === 'scene' ? url => openedPages.push(['scene', url]) : undefined
  };
  const BS = {
    Vector3,
    Vector4,
    GameObject,
    Browser,
    Plane: class {},
    Material: class {},
    BoxCollider: class {},
    UI,
    Scene: { GetInstance: () => scene }
  };

  const makeEl = tag => {
    const el = {
      tagName: String(tag).toUpperCase(),
      style: {},
      _attrs: {},
      _handlers: {},
      setAttribute(k, v) { this._attrs[k] = String(v); },
      getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
      addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
      emit(ev) { (this._handlers[ev] || []).forEach(fn => fn()); },
      remove() {}
    };
    return el;
  };

  const win = {
    isBanter: opts.isBanter !== false,
    user: opts.user !== undefined ? opts.user : { id: 'u1', name: 'Alice' },
    BS: opts.isBanter === false ? undefined : BS,
    location: { href: 'https://world.example/room', host: 'world.example', hostname: 'world.example', protocol: 'https:', search: '' },
    openPage: opts.openPageMode === 'window' ? url => openedPages.push(['window', url]) : undefined,
    banter: opts.openPageMode === 'banter' ? { openPage: url => openedPages.push(['banter', url]) } : undefined
  };

  const Toastify = opts.throwToast
    ? () => { throw new Error('toast broken'); }
    : cfg => ({ showToast() { toasts.push({ text: cfg.text, duration: cfg.duration }); } });

  const sandbox = {
    window: win,
    location: win.location,
    BS: win.BS,
    Toastify,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      createElement: makeEl,
      head: { appendChild(el) { domAppended.push(el); } },
      body: {
        appendChild(el) {
          domAppended.push(el);
          if (opts.onAppend) opts.onAppend(el, sandbox);
        }
      }
    },
    console: {
      log: (...a) => logs.push(['log', a.map(String).join(' ')]),
      warn: (...a) => logs.push(['warn', a.map(String).join(' ')]),
      error: (...a) => logs.push(['error', a.map(String).join(' ')])
    },
    Date: FakeDate,
    performance: { now: () => perfNow },
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: clearIntervalFake,
    URL,
    URLSearchParams,
    Math,
    JSON,
    Promise,
    Map,
    Set
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  if (!opts.noCommands) {
    vm.runInContext(COMMANDS_SRC, sandbox, { filename: 'commands.js' });
  }
  vm.runInContext(CORE_SRC, sandbox, { filename: 'core.js' });
  const core = win.videoPlayerCore;
  core.hostUrl = 'vidya.test';
  core.hostProtocol = 'https';

  const makeScript = (attrs = {}) => ({
    src: 'https://vidya.test/playlist.js',
    getAttribute: k => (k in attrs ? attrs[k] : null)
  });

  const screenNotices = () => browserActions
    .flatMap(a => a.actions || [])
    .filter(a => a.actionType === 'postmessage')
    .map(a => JSON.parse(a.strParam1))
    .filter(m => m.path === 'screen-notice');

  const cleanup = () => {
    try { core.destroy(); } catch (_) {}
    timers.clear();
  };

  return {
    sandbox,
    win,
    core,
    BS,
    scene,
    logs,
    toasts,
    openedPages,
    browserActions,
    domAppended,
    gameObjects,
    makeScript,
    screenNotices,
    advance(ms) { now += ms; perfNow += ms; },
    cleanup
  };
}

test('deleted 2D page files are gone while world entry scripts and config stay', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'playlist')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'karaoke')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'playlist.html')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'playlist.js')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'karaoke.js')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'config.js')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'index.html')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'admin.html')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'paste.html')), true);

  const env = makeEnv();
  try {
    const proto = Object.getPrototypeOf(env.core);
    for (const removed of ['getPlaylistPageUrl', 'openPlaylistPage', 'setupSearchOverlay', 'makeAndAddElement']) {
      assert.equal(typeof proto[removed], 'undefined', `${removed} should be removed`);
    }
    assert.equal(typeof proto.openPage, 'function', 'openPage stays for other links');
  } finally {
    env.cleanup();
  }
});

test('playlist-ui="page" keeps working and gets the in-world panel when UI Kit is present', async () => {
  const toggles = [];
  const env = makeEnv({ openPageMode: 'window' });
  try {
    env.sandbox.FvpI18n = function () {};
    env.sandbox.FirePlaylistPanel = class {
      constructor(c) { this.core = c; }
      build() { return Promise.resolve(); }
      toggle(where) { toggles.push(where || 'home'); }
      destroy() {}
      setStatus() {}
    };
    env.core.parseParams(env.makeScript({ 'playlist-ui': 'page', 'space-screen': 'false' }));
    assert.equal(env.core.shouldUsePlaylistPanel(), true);
    assert.ok(env.logs.some(([lvl, m]) => lvl === 'log' && m.includes('playlist-ui="page"')));

    await env.core.setupPlaylistPanel();
    assert.ok(env.core.playlistPanel, 'in-world panel created');
    env.core.openPlaylist('front');
    assert.deepEqual(toggles, ['front']);
    assert.deepEqual(env.openedPages, [], 'must not call openPage');
  } finally {
    env.cleanup();
  }
});

test('without UI Kit: pressing Playlist opens nothing, shows screen message, logs why, and never throws', async () => {
  for (const mode of ['auto', 'panel', 'page']) {
    for (const karaoke of [false, true]) {
      const env = makeEnv({ noUiKit: true, openPageMode: 'window' });
      try {
        env.core.parseParams(env.makeScript({ 'playlist-ui': mode, 'space-screen': 'false' }));
        env.core.isKaraoke = karaoke;
        assert.equal(env.core.shouldUsePlaylistPanel(), false);
        await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
        await env.core.browser.ready;

        assert.doesNotThrow(() => env.core.openPlaylist());
        assert.deepEqual(env.openedPages, [], 'must not open any 2D page');
        assert.ok(env.logs.some(([lvl, m]) => lvl === 'warn' && /UI Kit/i.test(m)), 'logs missing UI Kit reason');
        const expectedWord = karaoke ? 'Singers' : 'playlist';
        assert.ok(env.toasts.some(t => t.text.includes(expectedWord)), 'shows notice toast');
        const notices = env.screenNotices();
        assert.equal(notices.length, 1, 'sends SCREEN_NOTICE to the browser screen');
        assert.ok(notices[0].data.text.includes(expectedWord));
      } finally {
        env.cleanup();
      }
    }
  }
});

test('when FirePlaylistPanel fails to build: pressing Playlist opens nothing, shows screen message, logs why, and never throws', async () => {
  const env = makeEnv({ openPageMode: 'scene' });
  try {
    env.sandbox.FvpI18n = function () {};
    // Load the real built playlist-panel.js, then remove BS.UI before build so _build fails cleanly.
    vm.runInContext(PANEL_SRC, env.sandbox, { filename: 'playlist-panel.js' });
    env.core.parseParams(env.makeScript({ 'space-screen': 'false' }));
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.core.browser.ready;
    await env.core.setupPlaylistPanel();
    // Break UI Kit before the panel's build creates its UI component (simulating a runtime build failure).
    env.BS.UI = class { constructor() { throw new Error('UI build boom'); } };
    await env.core.playlistPanel.build();
    assert.equal(env.core.playlistPanel.failed, true);

    assert.doesNotThrow(() => env.core.openPlaylist());
    await new Promise(r => setImmediate(r));
    assert.deepEqual(env.openedPages, [], 'must not open any 2D page');
    assert.ok(env.logs.some(([lvl, m]) => lvl === 'warn' && /failed to build/i.test(m)), 'logs build failure reason');
    assert.ok(env.toasts.some(t => /Couldn't open/.test(t.text)), 'shows notice toast');
    assert.equal(env.screenNotices().length, 1, 'sends SCREEN_NOTICE to the screen');
  } finally {
    env.cleanup();
  }
});

test('when setupPlaylistPanel fails to load or toggle() throws/rejects: shows screen message, logs why, never throws', async () => {
  // 1) setupScript fails (playlist-panel.js errors)
  const env1 = makeEnv({
    openPageMode: 'window',
    onAppend(el) {
      if ((el._attrs.src || '').includes('playlist-panel.js')) el.emit('error');
    }
  });
  try {
    env1.sandbox.FvpI18n = function () {};
    env1.core.parseParams(env1.makeScript({ 'space-screen': 'false' }));
    await env1.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env1.core.browser.ready;
    await env1.core.setupPlaylistPanel();
    assert.equal(env1.core.playlistPanel, null);
    assert.equal(env1.core.playlistPanelFailed, true);

    assert.doesNotThrow(() => env1.core.openPlaylist());
    assert.deepEqual(env1.openedPages, []);
    assert.ok(env1.logs.some(([lvl, m]) => lvl === 'warn' && /failed to build/i.test(m)));
    assert.equal(env1.screenNotices().length, 1);
  } finally {
    env1.cleanup();
  }

  // 2) toggle() throws synchronously AND rejects asynchronously; broken Toastify + missing Commands never throw
  const env2 = makeEnv({ throwToast: true, noCommands: true, openPageMode: 'window' });
  try {
    env2.core.parseParams(env2.makeScript({ 'space-screen': 'false' }));
    env2.core.playlistPanel = {
      toggle() { throw new Error('sync boom'); },
      setStatus() {},
      destroy() {}
    };
    assert.doesNotThrow(() => env2.core.openPlaylist('front'));
    assert.ok(env2.logs.some(([lvl, m]) => lvl === 'error' && /Could not open the playlist panel/.test(m)));
    assert.deepEqual(env2.openedPages, []);

    env2.advance(1000);
    env2.core.playlistPanel = {
      toggle() { return Promise.reject(new Error('async boom')); },
      setStatus() {},
      destroy() {}
    };
    assert.doesNotThrow(() => env2.core.openPlaylist('front'));
    await new Promise(r => setImmediate(r));
    assert.ok(env2.logs.filter(([lvl, m]) => lvl === 'error' && /Could not open the playlist panel/.test(m)).length >= 2);
  } finally {
    env2.cleanup();
  }
});

test('blocked user press does nothing and 2D fallback logs no playlist page URL', async () => {
  const env1 = makeEnv({ noUiKit: true });
  try {
    env1.core.parseParams(env1.makeScript({}));
    env1.core.blocked = true;
    env1.core.openPlaylist();
    assert.equal(env1.toasts.length, 0);
    assert.equal(env1.logs.filter(([lvl]) => lvl === 'warn').length, 0);
  } finally {
    env1.cleanup();
  }

  const env2 = makeEnv({ isBanter: false });
  try {
    env2.core.parseParams(env2.makeScript({}));
    await env2.core.setupBrowserElement('https://vidya.test/?mode=playlist');
    assert.ok(env2.domAppended.some(el => el.tagName === 'IFRAME'), 'creates fallback 2D iframe');
    assert.ok(env2.toasts.some(t => t.text === 'Player is in 2D mode.'), 'shows plain 2D mode toast');
    assert.ok(!env2.logs.some(([, m]) => m.includes('/playlist/') || m.includes('playlist URL')), 'no 2D playlist page URL logged');
    assert.doesNotThrow(() => env2.core.openPlaylist());
    assert.ok(env2.logs.some(([lvl, m]) => lvl === 'warn' && /not in a world/i.test(m)));
  } finally {
    env2.cleanup();
  }
});

test('openPage keeps working for other links such as the panel donate link', () => {
  for (const mode of ['window', 'banter', 'scene']) {
    const env = makeEnv({ openPageMode: mode });
    try {
      assert.equal(env.core.openPage('https://ko-fi.com/firerat'), true);
      assert.deepEqual(env.openedPages, [[mode, 'https://ko-fi.com/firerat']]);
    } finally {
      env.cleanup();
    }
  }
  const none = makeEnv();
  try {
    assert.equal(none.core.openPage('https://ko-fi.com/firerat'), false);
    assert.ok(none.logs.some(([lvl, m]) => lvl === 'warn' && m.includes('No openPage API available. URL:')));
  } finally {
    none.cleanup();
  }
});

test('server AUTO_SYNC_STATE_CHANGED only forwards to space sockets, not playlist sockets', async () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'server', 'app.js'), 'utf8');
  // Load only the class definition without starting the HTTP server or timers.
  const startIdx = appSrc.search(/\n(?:const|var) app = new App\(\);/);
  assert.ok(startIdx > 0, 'server/app.js should define App before instantiating it');
  const classOnly = appSrc.slice(0, startIdx) + '\nmodule.exports = App;\n';
  const sandbox = {
    require: id => {
      if (id.startsWith('.')) return require(path.resolve(ROOT, 'server', id));
      return require(id);
    },
    module: { exports: {} },
    exports: {},
    __dirname: path.join(ROOT, 'server'),
    __filename: path.join(ROOT, 'server', 'app.js'),
    process,
    console: { log() {}, warn() {}, error() {} },
    Buffer,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval
  };
  vm.createContext(sandbox);
  vm.runInContext(classOnly, sandbox, { filename: 'server/app.js' });
  const App = sandbox.module.exports;
  const Commands = require('../public/commands.js');

  const sent = [];
  const app = Object.create(App.prototype);
  app.blacklist = { refuses: () => false };
  app.send = (socket, cmd, data) => sent.push({ type: socket.type, uid: socket.u.id, cmd, data });
  const spaceSock = { i: 'r1', u: { id: 'u1' }, type: 'space' };
  const playlistSock = { i: 'r1', u: { id: 'u1' }, type: 'playlist' };
  const otherSpaceSock = { i: 'r1', u: { id: 'u2' }, type: 'space' };
  const playerSock = { i: 'r1', u: { id: 'u1' }, type: 'player' };
  app.videoPlayers = { r1: { sockets: [spaceSock, playlistSock, otherSpaceSock, playerSock] } };

  await app.parseMessage({ path: Commands.AUTO_SYNC_STATE_CHANGED, data: { enabled: false } }, playerSock);
  assert.deepEqual(sent, [{ type: 'space', uid: 'u1', cmd: Commands.AUTO_SYNC_STATE_CHANGED, data: { enabled: false } }]);
});

test('the Singers button has a place to go by default however the scale is written', () => {
  const placeFor = scale => {
    const env = makeEnv();
    env.core.parseParams(env.makeScript(scale ? { scale } : {}));
    const place = env.core.params['singer-button-position'];
    env.cleanup();
    return place;
  };
  const usual = placeFor('');
  assert.equal(usual, '0 -0.335 3');
  assert.equal(placeFor('2 2 2'), '0 -0.67 3');
  assert.equal(placeFor('2, 2, 2'), '0 -0.67 3');
  assert.ok(!placeFor('2').includes('NaN'));
});
