'use strict';
// Verifies the built public/media-players.js matches a fresh build of src/media-players/,
// has no build mark, preserves exact load order (window.MediaSwitch then the two fullscreen
// listeners), adds no extra globals and does not clash with companion scripts, looks up
// MediaSources and third-party SDKs as globals at call time, retains exact prototype/static/
// accessor/constructor members for MediaSwitch and every source class, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'media-players.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'media-players.orig.txt');
const CORE_BUILT_PATH = path.join(ROOT, 'public', 'core.js');
const CORE_ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'core.orig.txt');
const MEDIA_SOURCES_SRC = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');

function makeMiniEl(tag = 'div', doc) {
  const el = {
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    src: '',
    alt: '',
    referrerPolicy: '',
    allow: '',
    allowFullscreen: true,
    playsInline: false,
    autoplay: false,
    crossOrigin: null,
    muted: false,
    paused: true,
    ended: false,
    readyState: 0,
    duration: NaN,
    currentTime: 0,
    playbackRate: 1,
    volume: 1,
    srcObject: null,
    style: {},
    parentNode: null,
    children: [],
    listeners: {},
    classList: {
      set: new Set(),
      toggle(name, on) {
        if (on) this.set.add(name);
        else this.set.delete(name);
      }
    },
    textTracks: { addEventListener() {} },
    contentWindow: { postMessage() {} },
    appendChild(child) {
      if (child.parentNode && child.parentNode.children) {
        const i = child.parentNode.children.indexOf(child);
        if (i >= 0) child.parentNode.children.splice(i, 1);
      }
      child.parentNode = el;
      el.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      if (child.parentNode && child.parentNode.children) {
        const i = child.parentNode.children.indexOf(child);
        if (i >= 0) child.parentNode.children.splice(i, 1);
      }
      child.parentNode = el;
      const idx = ref ? el.children.indexOf(ref) : -1;
      if (idx >= 0) el.children.splice(idx, 0, child);
      else el.children.push(child);
      return child;
    },
    remove() {
      if (el.parentNode && el.parentNode.children) {
        const i = el.parentNode.children.indexOf(el);
        if (i >= 0) el.parentNode.children.splice(i, 1);
      }
      el.parentNode = null;
    },
    addEventListener(type, fn) {
      (el.listeners[type] = el.listeners[type] || []).push(fn);
    },
    removeAttribute(name) {
      if (name === 'src') el.src = '';
    },
    play() { return Promise.resolve(); },
    pause() { el.paused = true; },
    load() {},
    canPlayType() { return ''; },
    querySelector(sel) {
      const target = sel.toUpperCase();
      for (const c of el.children) {
        if (c.tagName === target) return c;
        const found = c.querySelector && c.querySelector(sel);
        if (found) return found;
      }
      return null;
    }
  };
  if (doc) {
    Object.defineProperty(el, '_doc', { value: doc, enumerable: false });
  }
  return el;
}

function makeMiniDoc() {
  const byId = new Map();
  const doc = {
    head: null,
    body: null,
    listeners: {},
    createElement(tag) {
      const el = makeMiniEl(tag, doc);
      let idVal = '';
      Object.defineProperty(el, 'id', {
        enumerable: true,
        configurable: true,
        get() { return idVal; },
        set(v) {
          if (idVal && byId.get(idVal) === el) byId.delete(idVal);
          idVal = String(v || '');
          if (idVal) byId.set(idVal, el);
        }
      });
      return el;
    },
    getElementById(id) {
      return byId.get(id) || null;
    },
    addEventListener(type, fn) {
      (doc.listeners[type] = doc.listeners[type] || []).push(fn);
    },
    removeEventListener() {}
  };
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  const stage = doc.createElement('div');
  stage.id = 'stage';
  doc.body.appendChild(stage);
  return doc;
}

test('committed public/media-players.js matches a fresh build of src/media-players/', async () => {
  const target = TARGETS.find(t => t.name === 'media-players');
  assert.ok(target, 'media-players target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/media-players.js is out of date; run `npm run build`');
});

test('built media-players.js has generated header, no build mark, exact load order, and adds no extra globals', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/media-players\//);
  assert.ok(!builtSrc.includes('__FVP_BUILD__'), 'media-players.js must have no build mark');
  assert.ok(!builtSrc.includes('FireVPlayer'), 'media-players.js must not touch window.FireVPlayer');

  const runLoadCheck = (src, filename) => {
    const events = [];
    const win = {};
    Object.defineProperty(win, 'MediaSwitch', {
      configurable: true,
      enumerable: true,
      get() { return this._ms; },
      set(v) {
        events.push('window.MediaSwitch');
        this._ms = v;
      }
    });
    const doc = {
      addEventListener(name) {
        events.push(`document.addEventListener:${name}`);
      },
      createElement() {
        events.push('UNEXPECTED:createElement');
        throw new Error('createElement must not be called at load time');
      },
      getElementById() {
        events.push('UNEXPECTED:getElementById');
        throw new Error('getElementById must not be called at load time');
      }
    };
    const sandbox = {
      window: win,
      document: doc,
      console: { log() {}, warn() {}, error() {} },
      setTimeout() { events.push('UNEXPECTED:setTimeout'); return 1; },
      setInterval() { events.push('UNEXPECTED:setInterval'); return 1; },
      fetch() { events.push('UNEXPECTED:fetch'); }
    };
    for (const g of ['MediaSources', 'Hls', 'mpegts', 'dashjs', 'Twitch', 'Vimeo', 'YT']) {
      Object.defineProperty(sandbox, g, {
        configurable: true,
        enumerable: false,
        get() {
          events.push(`UNEXPECTED_GLOBAL:${g}`);
          return undefined;
        }
      });
    }
    const winKeysBefore = new Set(Object.keys(win));
    const sandboxKeysBefore = new Set(Object.keys(sandbox));
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename });
    return {
      events,
      winAdded: Object.keys(win).filter(k => !winKeysBefore.has(k) && k !== '_ms').sort(),
      sandboxAdded: Object.keys(sandbox).filter(k => !sandboxKeysBefore.has(k)).sort(),
      ctorType: typeof win.MediaSwitch
    };
  };

  const orig = runLoadCheck(origSrc, 'media-players.orig.js');
  const built = runLoadCheck(builtSrc, 'media-players.js');

  assert.deepStrictEqual(built.events, [
    'window.MediaSwitch',
    'document.addEventListener:fullscreenchange',
    'document.addEventListener:webkitfullscreenchange'
  ]);
  assert.deepStrictEqual(built.events, orig.events);
  assert.strictEqual(built.ctorType, 'function');
  assert.deepStrictEqual(built.winAdded, orig.winAdded);
  assert.deepStrictEqual(built.sandboxAdded, [], 'built media-players.js must not add any global to globalThis');
});

test('built media-players.js looks up MediaSources and third-party SDKs as globals at call time', async () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const doc = makeMiniDoc();
  const appendedScripts = [];
  const origAppend = doc.head.appendChild.bind(doc.head);
  doc.head.appendChild = el => {
    origAppend(el);
    appendedScripts.push(el);
    return el;
  };
  const win = {
    location: { hostname: 'player.test', ancestorOrigins: [] },
    devicePixelRatio: 1
  };
  win.top = win;
  const sandbox = {
    window: win,
    location: win.location,
    document: doc,
    navigator: { userAgent: 'Desktop' },
    console: { log() {}, warn() {}, error() {} },
    performance: { now: () => 1000 },
    URL,
    AbortController,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: true, status: 200, statusText: 'OK', url: 'https://x.test/a.m3u8', text: () => Promise.resolve('#EXTM3U') })
  };
  vm.createContext(sandbox);
  // Load media-players.js with NONE of MediaSources, Hls, mpegts, dashjs, Twitch, Vimeo defined.
  vm.runInContext(builtSrc, sandbox, { filename: 'media-players.js' });

  // Define MediaSources AFTER load.
  vm.runInContext(MEDIA_SOURCES_SRC, sandbox, { filename: 'media-sources.js' });
  win.MediaSources = sandbox.MediaSources;

  const yt = {
    loadVideoById() {},
    stopVideo() {},
    getIframe() { return null; },
    setVolume() {},
    mute() {},
    unMute() {}
  };
  const ms = new win.MediaSwitch(yt, {
    getId: () => false,
    onDuration() {},
    onError() {},
    allowUntrusted: () => true,
    allowMature: () => true,
    requestClick() {}
  });

  // Load an HLS stream; verify hls.js script is requested from exact CDN URL and Hls global is read AFTER load.
  let hlsCtorConfig = null;
  ms.loadMedia('https://streams.test/live.m3u8', 0);
  assert.strictEqual(appendedScripts.length, 1);
  assert.strictEqual(appendedScripts[0].src, 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js');

  class FakeHls {
    constructor(cfg) { hlsCtorConfig = cfg; }
    on() {}
    loadSource() {}
    attachMedia() {}
    destroy() {}
    static isSupported() { return true; }
  }
  FakeHls.Events = { LEVEL_LOADED: 'll', SUBTITLE_TRACKS_UPDATED: 'st', ERROR: 'er' };
  sandbox.Hls = win.Hls = FakeHls;
  appendedScripts[0].onload();
  await new Promise(r => setImmediate(r));
  assert.deepStrictEqual({ ...hlsCtorConfig }, { liveDurationInfinity: true });

  // Now trigger noReferrer path directly via VideoElementSource.load and verify NoReferrerLoader is a constructible class.
  let noRefConfig = null;
  class FakeHls2 extends FakeHls {
    constructor(cfg) { super(cfg); noRefConfig = cfg; }
  }
  sandbox.Hls = win.Hls = FakeHls2;
  ms.source.load(ms.source.opts, { type: 'hls', noReferrer: true }, ms.source.el, 'https://nasa.test/stream.m3u8');
  await new Promise(r => setImmediate(r));
  assert.strictEqual(typeof noRefConfig.loader, 'function');
  const loaderInst = new noRefConfig.loader();
  assert.strictEqual(typeof loaderInst.load, 'function');
  assert.strictEqual(typeof loaderInst.abort, 'function');
  assert.strictEqual(typeof loaderInst.destroy, 'function');
  assert.strictEqual(loaderInst.stats.aborted, false);
  loaderInst.destroy();
  assert.strictEqual(loaderInst.stats.aborted, true);

  // Verify mpegts, dashjs, Twitch, and Vimeo are also looked up live from globals after load.
  let mpegtsUsed = 0;
  ms.loadMedia('https://stream.vrcdn.live/live/demo.live.ts', 0);
  assert.strictEqual(appendedScripts[appendedScripts.length - 1].src, 'https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.js');
  sandbox.mpegts = win.mpegts = {
    isSupported: () => true,
    Events: { ERROR: 'err' },
    createPlayer: () => { mpegtsUsed++; return { on() {}, attachMediaElement() {}, load() {}, destroy() {} }; }
  };
  appendedScripts[appendedScripts.length - 1].onload();
  await new Promise(r => setImmediate(r));
  assert.strictEqual(mpegtsUsed, 1);

  let dashUsed = 0;
  ms.loadMedia('https://streams.test/movie.mpd', 0);
  assert.strictEqual(appendedScripts[appendedScripts.length - 1].src, 'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js');
  const dashPlayer = { updateSettings() {}, on() {}, isDynamic: () => false, initialize() {}, getTracksFor: () => [], enableText() {}, setTextTrack() {}, reset() {} };
  const mediaPlayerFn = () => ({ create: () => { dashUsed++; return dashPlayer; } });
  mediaPlayerFn.events = { STREAM_INITIALIZED: 'si', TEXT_TRACKS_ADDED: 'tt', ERROR: 'er' };
  sandbox.dashjs = win.dashjs = { supportsMediaSource: () => true, Debug: { LOG_LEVEL_WARNING: 2 }, MediaPlayer: mediaPlayerFn };
  appendedScripts[appendedScripts.length - 1].onload();
  await new Promise(r => setImmediate(r));
  assert.strictEqual(dashUsed, 1);

  let twitchUsed = 0;
  ms.loadMedia('https://www.twitch.tv/shroud', 0);
  assert.strictEqual(appendedScripts[appendedScripts.length - 1].src, 'https://player.twitch.tv/js/embed/v1.js');
  class FakeTwitchPlayer {
    constructor() { twitchUsed++; }
    addEventListener() {}
    play() {}
    pause() {}
    setVolume() {}
    setMuted() {}
    isPaused() { return false; }
    getMuted() { return false; }
  }
  FakeTwitchPlayer.READY = 'ready';
  FakeTwitchPlayer.PLAYING = 'playing';
  FakeTwitchPlayer.PAUSE = 'pause';
  sandbox.Twitch = win.Twitch = { Player: FakeTwitchPlayer };
  appendedScripts[appendedScripts.length - 1].onload();
  await new Promise(r => setImmediate(r));
  assert.strictEqual(twitchUsed, 1);

  let vimeoUsed = 0;
  ms.loadMedia('https://vimeo.com/123456', 0);
  assert.strictEqual(appendedScripts[appendedScripts.length - 1].src, 'https://player.vimeo.com/api/player.js');
  sandbox.Vimeo = win.Vimeo = {
    Player: class {
      constructor() { vimeoUsed++; }
      on() {}
      destroy() { return Promise.resolve(); }
    }
  };
  appendedScripts[appendedScripts.length - 1].onload();
  await new Promise(r => setImmediate(r));
  assert.strictEqual(vimeoUsed, 1);

  ms.stopSource();
});

test('built MediaSwitch and every source class retain exact prototype, static, accessor, and constructor members from original', async () => {
  const inspectFile = async (file) => {
    const src = fs.readFileSync(file, 'utf8');
    const doc = makeMiniDoc();
    const headScripts = [];
    const origAppend = doc.head.appendChild.bind(doc.head);
    doc.head.appendChild = el => {
      origAppend(el);
      headScripts.push(el);
      return el;
    };
    const win = {
      location: { hostname: 'player.test', ancestorOrigins: [] },
      devicePixelRatio: 1
    };
    win.top = win;
    let capturedNoRefLoader = null;
    class FakeHls {
      constructor(cfg) {
        if (cfg && cfg.loader) capturedNoRefLoader = cfg.loader;
      }
      on() {}
      loadSource() {}
      attachMedia() {}
      destroy() {}
      static isSupported() { return true; }
    }
    FakeHls.Events = { LEVEL_LOADED: 'll', SUBTITLE_TRACKS_UPDATED: 'st', ERROR: 'er' };
    class FakeTwitchPlayer {
      addEventListener() {}
      play() {}
      pause() {}
      setVolume() {}
      setMuted() {}
      isPaused() { return false; }
      getMuted() { return false; }
    }
    FakeTwitchPlayer.READY = 'ready';
    FakeTwitchPlayer.PLAYING = 'playing';
    FakeTwitchPlayer.PAUSE = 'pause';
    FakeTwitchPlayer.ENDED = 'ended';
    FakeTwitchPlayer.OFFLINE = 'offline';
    FakeTwitchPlayer.ONLINE = 'online';

    const sandbox = {
      window: win,
      location: win.location,
      document: doc,
      navigator: { userAgent: 'Mozilla/5.0 Desktop' },
      console: { log() {}, warn() {}, error() {} },
      performance: { now: () => 5000 },
      URL,
      AbortController,
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      fetch: () => new Promise(() => {}), // never resolves during constructor inspection
      Hls: FakeHls,
      Twitch: { Player: FakeTwitchPlayer },
      Vimeo: { Player: class { on() {} destroy() { return Promise.resolve(); } } }
    };
    win.Hls = sandbox.Hls;
    win.Twitch = sandbox.Twitch;
    win.Vimeo = sandbox.Vimeo;

    vm.createContext(sandbox);
    vm.runInContext(MEDIA_SOURCES_SRC, sandbox, { filename: 'media-sources.js' });
    win.MediaSources = sandbox.MediaSources;
    vm.runInContext(src, sandbox, { filename: path.basename(file) });

    const yt = {
      loadVideoById() {},
      stopVideo() {},
      getIframe() { return null; },
      setVolume() {},
      mute() {},
      unMute() {}
    };
    const ms = new win.MediaSwitch(yt, {
      getId: () => false,
      onDuration() {},
      onError() {},
      allowUntrusted: () => true,
      allowMature: () => true,
      requestClick() {}
    });

    const snapClass = (inst) => {
      const proto = Object.getPrototypeOf(inst);
      const ctor = proto.constructor;
      const accessors = {};
      for (const k of Object.getOwnPropertyNames(proto)) {
        const d = Object.getOwnPropertyDescriptor(proto, k);
        if (d && (d.get || d.set)) {
          accessors[k] = { get: typeof d.get, set: typeof d.set };
        }
      }
      return {
        proto: Object.getOwnPropertyNames(proto).sort(),
        stat: Object.getOwnPropertyNames(ctor).sort(),
        instKeys: Object.keys(inst).sort(),
        accessors
      };
    };

    const result = {};
    result.MediaSwitch = snapClass(ms);

    // 1. VideoElementSource (file) + BaseMediaSource
    ms.loadMedia('https://files.test/movie.mp4', 5);
    result.VideoElementSource = snapClass(ms.source);
    const baseProto = Object.getPrototypeOf(Object.getPrototypeOf(ms.source));
    result.BaseMediaSourceProto = Object.getOwnPropertyNames(baseProto).sort();

    // Capture NoReferrerLoader via HLS noReferrer load
    ms.source.load(ms.source.opts, { type: 'hls', noReferrer: true }, ms.source.el, 'https://nasa.test/a.m3u8');
    headScripts.forEach(s => s.onload && s.onload());
    headScripts.length = 0;
    await new Promise(r => setImmediate(r));
    assert.ok(capturedNoRefLoader, `${file}: expected NoReferrerLoader to be passed to Hls`);
    const loaderInst = new capturedNoRefLoader();
    result.NoReferrerLoader = snapClass(loaderInst);

    // 2. RadioCard (via VideoElementSource for radio)
    ms.loadMedia('https://somafm.com/groovesalad/', 0, { title: 'Groove Salad (radio)', thumbnail: 'https://img.test/a.png' });
    result.RadioCard = snapClass(ms.source.radioCard);

    // 3. TwitchSource
    ms.loadMedia('https://www.twitch.tv/shroud', 0);
    result.TwitchSource = snapClass(ms.source);

    // 4. TwitchClipSource
    ms.loadMedia('https://clips.twitch.tv/CoolClipSlug', 0);
    result.TwitchClipSource = snapClass(ms.source);

    // 5. VdoNinjaSource
    ms.loadMedia('https://vdo.ninja/?view=abc123', 0);
    result.VdoNinjaSource = snapClass(ms.source);

    // 6. SdqSource
    ms.loadMedia('https://screen.sdq.st:8443/?room=testroom', 0);
    result.SdqSource = snapClass(ms.source);

    // 7. BilibiliSource
    ms.loadMedia('https://www.bilibili.com/video/BV1xx411c7mD', 10, { thumbnail: 'https://i0.hdslb.com/a.jpg@100w_100h.jpg' });
    result.BilibiliSource = snapClass(ms.source);

    // 8. VimeoSource
    ms.loadMedia('https://vimeo.com/123456789', 0);
    result.VimeoSource = snapClass(ms.source);

    // 9. ImageSource
    ms.loadMedia('https://files.test/pic.png', 0);
    result.ImageSource = snapClass(ms.source);

    // 10. NoticeSource (via untrusted link when allowUntrusted returns false)
    ms.opts.allowUntrusted = () => false;
    ms.loadMedia('https://files.test/movie.mp4', 0);
    result.NoticeSource = snapClass(ms.source);

    ms.stopSource();
    return result;
  };

  const orig = await inspectFile(ORIG_PATH);
  const built = await inspectFile(BUILT_PATH);
  assert.deepStrictEqual(built, orig);
});

test('built media-players.js globals do not clash with core.js (built or original), player.js, base-player.js, commands.js, or media-sources.js', () => {
  const mediaPlayersSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const playerSrc = fs.readFileSync(path.join(ROOT, 'public', 'player.js'), 'utf8')
    .replace('window.playerInstance = new Player();', 'window.Player = Player;');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const basePlayerSrc = fs.readFileSync(path.join(ROOT, 'public', 'base-player.js'), 'utf8');

  for (const corePath of [CORE_BUILT_PATH, CORE_ORIG_PATH]) {
    const coreSrc = fs.readFileSync(corePath, 'utf8')
      .replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');
    const script = { src: 'https://player.test/player.js', setAttribute() {}, addEventListener(type, fn) { script.loaded = fn; } };
    const win = { location: { search: '' } };
    const sandbox = {
      window: win,
      location: win.location,
      document: {
        currentScript: script,
        createElement: () => script,
        body: { appendChild() {} },
        addEventListener() {}
      },
      console: { log() {}, info() {}, warn() {}, error() {} },
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      performance,
      URL,
      URLSearchParams,
      TextEncoder,
      AbortController,
      Date,
      Math,
      JSON,
      Promise,
      Map,
      Set
    };
    vm.createContext(sandbox);
    vm.runInContext(playerSrc, sandbox, { filename: 'player.js' });
    vm.runInContext(basePlayerSrc, sandbox, { filename: 'base-player.js' });
    vm.runInContext(coreSrc, sandbox, { filename: path.basename(corePath) });
    vm.runInContext(commandsSrc, sandbox, { filename: 'commands.js' });
    vm.runInContext(MEDIA_SOURCES_SRC, sandbox, { filename: 'media-sources.js' });
    vm.runInContext(mediaPlayersSrc, sandbox, { filename: 'media-players.js' });
    script.loaded();
    assert.strictEqual(typeof win.MediaSwitch, 'function');
    assert.strictEqual(typeof win.Player, 'function');
    assert.strictEqual(typeof vm.runInContext('Core', sandbox), 'function');
  }
});

test('built media-players.js uses no newer JavaScript syntax than original media-players.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
