'use strict';
// Updating the player on a page to the server's newer build without leaving (src/core/update.ts),
// with the built core.js, base-player.js and playlist-player.js, and the panel's offer of it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const buildStamp = require('../server/build-stamp.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const OLD = '2027-01-01 (aaaaaaa)';
const NEW = '2027-01-02 (bbbbbbb)';
const wait = async check => {
  for (let i = 0; i < 400 && !check(); i++) await new Promise(r => setTimeout(r, 5));
  assert.ok(check(), 'it never happened');
};

/** A page that runs the player's real scripts, each stamped with the build `site` serves now. */
async function page(site) {
  const loads = [];
  const sandbox = {
    URL, URLSearchParams, performance, Map, Set, Promise,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn, ms) => (ms > 7000 ? setTimeout(fn, ms).unref() : setTimeout(fn, Math.min(ms || 0, 5))),
    setInterval: () => 0, clearTimeout, clearInterval() {},
    navigator: { userAgent: 'test' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { href: 'https://world.test/', search: '', hostname: 'world.test', protocol: 'https:' },
    addEventListener() {}, removeEventListener() {},
    Toastify: () => ({ showToast() {} }),
    APP_CONFIG: { HOST_URL: 'player.test' },
    user: { id: 'me', name: 'Me' },
    WebSocket: class {
      constructor() {
        this.readyState = 1;
        this.sent = [];
        const down = site.down > 0 && site.down--;
        setTimeout(() => (down ? this.onclose && this.onclose() : this.onopen && this.onopen()), 1);
      }
      send(m) { this.sent.push(JSON.parse(m)); }
      close() { this.closed = true; }
    }
  };
  sandbox.WebSocket.OPEN = 1;
  sandbox.window = sandbox;
  const element = () => ({
    attrs: {}, on: {}, style: {},
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; },
    addEventListener(k, fn) { this.on[k] = fn; }
  });
  const run = el => {
    if (!el.attrs.src) return;
    const url = new URL(el.attrs.src);
    const name = url.pathname.slice(1);
    loads.push(name);
    setTimeout(() => {
      if (site.fails && site.fails(name)) return el.on.error && el.on.error();
      const file = path.join(PUBLIC, name);
      // The screens and the panel need a world: only whether they're loaded again counts here.
      if (['core.js', 'base-player.js', 'playlist-player.js', 'commands.js'].includes(name)) {
        vm.runInContext(buildStamp.stamp(fs.readFileSync(file, 'utf8'), site.build), sandbox, { filename: name });
      } else {
        sandbox.FireVPlayer.builds[name.replace(/\.js$/, '')] = site.build;
      }
      if (name === 'core.js') {
        const core = sandbox.videoPlayerCore;
        core.setupBrowserElement = async () => {};
        core.shouldUsePlaylistPanel = () => false;
      }
      el.on.load && el.on.load();
    }, 1);
  };
  sandbox.document = { createElement: element, addEventListener() {}, body: { appendChild: run }, head: { appendChild: run } };
  sandbox.BS = { BanterScene: { GetInstance: () => ({ unityLoaded: true, On() {}, Off() {} }) } };
  vm.createContext(sandbox);
  vm.runInContext(buildStamp.stamp(fs.readFileSync(path.join(PUBLIC, 'playlist-player.js'), 'utf8'), site.build), sandbox);
  const source = { src: 'https://player.test/playlist.js', attributes: [], getAttribute: k => ({ volume: '20', instance: 'room' })[k] || null };
  const player = await sandbox.FireVPlayer.startPlaylistPlayer(source);
  await player.ready;
  assert.ok(sandbox.videoPlayerCore && !sandbox.videoPlayerCore.destroyed, 'the first player started');
  return { win: sandbox, loads };
}

test('a server with another build is offered, and the update starts the player again in it as the viewer had it', async () => {
  const site = { build: OLD };
  const { win, loads } = await page(site);
  const old = win.videoPlayerCore;
  old.serverVersion = OLD;
  assert.equal(old.updateAvailable(), '', 'the same build');
  old.serverVersion = '';
  assert.equal(old.updateAvailable(), '', 'an unknown build');
  old.serverVersion = NEW;
  assert.equal(old.updateAvailable(), NEW);

  // Browse's file, loaded since the server was updated, isn't out of date: Update Now is offered.
  win.FireVPlayer.staleFiles = [{ name: 'site-browser', build: NEW }];
  const notices = [];
  old.notice = text => notices.push(text);
  old.warnStaleFiles();
  assert.deepEqual(notices, []);
  old.serverVersion = OLD;
  old.warnStaleFiles();
  assert.match(notices[0], /site-browser\.js/);
  old.serverVersion = NEW;
  win.FireVPlayer.builds['site-browser'] = OLD;

  site.build = NEW;
  Object.assign(old.params, { volume: 7, mute: 'true' });
  Object.assign(old, { captions: false, lyrics: 'on', autoSync: true });
  win.FirePlaylistPanel = win.FvpI18n = win.FireSiteBrowser = function Old() {};
  let opened = 0;
  win.FireVPlayer.openPlaylist = () => {};
  const socket = old.ws;
  loads.length = 0;
  const both = [old.updatePlayer(), old.updatePlayer()];
  Object.defineProperty(win.FireVPlayer, 'openPlaylist', { get: () => () => { opened++; }, set() {}, configurable: true });
  assert.deepEqual(await Promise.all(both), [true, false], 'a second press while it runs does nothing');

  const now = win.videoPlayerCore;
  assert.notEqual(now, old);
  assert.ok(old.destroyed && socket.closed, 'the old one is gone');
  assert.ok(!now.destroyed && win.playlistPlayerInstance.core === now);
  assert.equal(win.FireVPlayer.build, NEW);
  assert.equal(win.FireVPlayer.builds.core, NEW);
  assert.deepEqual([now.params.volume, now.params.mute, now.captions, now.lyrics, now.autoSync], [7, 'true', false, 'on', true]);
  assert.equal(win.FireVPlayer.keep, undefined);
  assert.equal(win.FireVPlayer.builds['site-browser'], undefined, 'what went with the old player is no longer out of date');
  assert.deepEqual([win.FirePlaylistPanel, win.FvpI18n, win.FireSiteBrowser], [undefined, undefined, undefined], 'loaded again when needed');
  assert.equal(opened, 1, 'the panel is opened again');
  assert.deepEqual(loads.slice(0, 2), ['base-player.js', 'playlist-player.js'], 'the launcher comes before the old player goes');
  now.serverVersion = NEW;
  assert.equal(now.updateAvailable(), '');
});

test('a new build that can\'t be loaded, or isn\'t served yet, leaves the player as it was', async () => {
  for (const bad of ['base-player.js', 'playlist-player.js', 'the old build']) {
    const site = { build: OLD };
    const { win } = await page(site);
    const core = win.videoPlayerCore;
    core.serverVersion = NEW;
    if (bad !== 'the old build') site.build = NEW;
    site.fails = name => name === bad;
    assert.equal(await core.updatePlayer(), false, bad);
    assert.ok(win.videoPlayerCore === core && !core.destroyed, bad);
    assert.equal(win.FireVPlayer.build, OLD, bad);
    assert.equal(core.updateAvailable(), NEW, `${bad}: offered again`);
    // And it works once it's there.
    site.build = NEW;
    site.fails = null;
    assert.equal(await core.updatePlayer(), true, bad);
    assert.equal(win.FireVPlayer.builds.core, NEW, bad);
  }
});

test('an updated core.js that doesn\'t load at first is tried again', async () => {
  const site = { build: OLD };
  const { win } = await page(site);
  win.videoPlayerCore.serverVersion = NEW;
  site.build = NEW;
  let fails = 1;
  site.fails = name => name === 'core.js' && fails-- > 0;
  assert.equal(await win.videoPlayerCore.updatePlayer(), true);
  await wait(() => win.videoPlayerCore);
  assert.equal(win.FireVPlayer.builds.core, NEW);
  assert.equal(win.videoPlayerCore.params.volume, 20);
});

test('a connection that fails as the new player starts does not hold it up', async () => {
  const site = { build: OLD };
  const { win } = await page(site);
  win.videoPlayerCore.serverVersion = NEW;
  const type = () => win.videoPlayerCore.ws.sent.find(m => m.path === 'set-ws-type');
  assert.equal(type().again, undefined, 'a new visit');
  site.build = NEW;
  site.down = 3;
  assert.equal(await win.videoPlayerCore.updatePlayer(), true);
  assert.equal(win.FireVPlayer.builds.core, NEW);
  assert.equal(site.down, 0);
  assert.equal(type().again, true, 'the same visit');
});

test('a new player that takes longer to start than the update waits still opens its panel, once it has started', async () => {
  const site = { build: OLD };
  const { win } = await page(site);
  win.videoPlayerCore.serverVersion = NEW;
  site.build = NEW;
  let opened = 0;
  Object.defineProperty(win.FireVPlayer, 'openPlaylist', { get: () => () => { opened++; }, set() {}, configurable: true });
  // Its core.js is here, but it isn't ready until the test says so.
  let begin;
  const startPlayer = win.FireVPlayer.startPlayer;
  const slow = starts => async (...args) => Object.defineProperty(await starts(...args), 'ready', { value: new Promise(r => { begin = r; }) });
  let starts = startPlayer;
  Object.defineProperty(win.FireVPlayer, 'startPlayer', { get: () => slow(starts), set: fn => { starts = fn; }, configurable: true });
  assert.equal(await win.videoPlayerCore.updatePlayer(), true);
  assert.equal(opened, 0, 'not before it has started');
  begin();
  await wait(() => opened);
  assert.equal(opened, 1);

  // Opened by the viewer meanwhile: the same press would close it.
  win.videoPlayerCore.serverVersion = '2027-01-03 (ccccccc)';
  site.build = '2027-01-03 (ccccccc)';
  assert.equal(await win.videoPlayerCore.updatePlayer(), true);
  win.videoPlayerCore.playlistPanel = { visible: true, destroy() {} };
  begin();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(opened, 1);
});
