'use strict';
// What the player does to cost a world less: browsers that aren't the screen are kept small or
// closed, a closed panel has nothing to draw, and the head and hands are followed only while used.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { load } = require('./browser-scripts.js');

const flush = async (n = 20) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
const V3 = class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } };

// Timers run by hand.
function fakeTimers() {
  let id = 0;
  const all = new Map();
  return {
    all,
    setTimeout: (fn, ms) => { all.set(++id, { fn, ms }); return id; },
    clearTimeout: i => { all.delete(i); },
    async run(ms) {
      for (const [i, t] of [...all]) if (t.ms === ms) { all.delete(i); t.fn(); }
      await flush();
    }
  };
}

function fakeObject(name) {
  const go = { name, calls: [], handlers: {}, watches: [] };
  return Object.assign(go, {
    On(ev, fn) { go.handlers[ev] = fn; },
    async SetLocalPosition(p) { go.position = p; },
    async SetLocalScale(s) { go.scale = s; },
    async WatchTransform(props, cb) { go.watches.push(props.length); go.watchCb = cb; },
    async GetComponentAsync() { return null; },
    Destroy() { go.gone = true; }
  });
}

function world() {
  const s = load();
  const timers = fakeTimers();
  Object.assign(s.sandbox, {
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    BS: { Vector3: V3, Browser: class {}, PN: { position: 1, rotation: 2 } }
  });
  const made = [];
  const heard = [];
  const core = Object.create(s.Core.prototype);
  Object.assign(core, {
    screenReady: true, worldObjects: [], params: { position: '0 2 -5', resolution: '1280' }, player: { paused: true },
    makeObject: async name => { const go = fakeObject(name); made.push(go); return go; },
    addComponent: async (go, c) => c,
    bsComponent: (name, settings) => ({ ...settings, unityId: made.length, ToggleInteraction(on) { this.clicks = on; }, RunActions() {} }),
    applyAudio: async () => {}, syncSecondScreens() {}, onBrowserMessage(e) { heard.push(e.detail); }
  });
  return { s, core, timers, made, heard };
}

test('a browser that gives way is kept small, blank and out of sight, and is the screen again next time', async () => {
  const { core, made, heard } = world();
  core.createBrowser('https://p.test/one', null);
  await flush();
  const first = core.browser;
  assert.equal(first.component.pageWidth, 1280);
  core.removeBrowser(true);
  const { component } = first;
  assert.equal(core.browser, null);
  assert.equal(made[0].gone, undefined);
  assert.deepEqual([component.url, component.pageWidth, component.pageHeight, component.clicks], ['about:blank', 320, 180, false]);
  assert.ok(made[0].scale.x > 0 && made[0].scale.x < 0.001); // never 0
  made[0].handlers['browser-message']({ detail: 'late' });
  assert.deepEqual(heard, []);

  core.createBrowser('https://p.test/two', null);
  await flush();
  assert.equal(made.length, 1); // no second browser
  assert.equal(core.browser.component, component);
  assert.deepEqual([component.url, component.pageWidth, component.pageHeight, component.clicks], ['https://p.test/two', 1280, 720, true]);
  assert.deepEqual({ ...made[0].position }, { ...core.screenTransform().position });
  assert.deepEqual({ ...made[0].scale }, { ...core.browserScale() });
  made[0].handlers['browser-message']({ detail: 'hello' });
  assert.deepEqual(heard, ['hello']);
  assert.equal(core.browser.textureReady, true);
});

test('a kept browser goes after ten minutes, and Reload Screen never keeps one', async () => {
  const { core, made, timers } = world();
  core.createBrowser('https://p.test/one', null);
  await flush();
  core.removeBrowser(true);
  await timers.run(10 * 60 * 1000);
  assert.equal(made[0].gone, true);
  assert.equal(core.spareBrowser, null);
  core.createBrowser('https://p.test/two', null);
  await flush();
  core.removeBrowser();
  assert.equal(made[1].gone, true);
});

test('a kept browser that will not come back is replaced by a new one', async () => {
  const { core, made } = world();
  core.updateScreen = () => core.createBrowser('https://p.test/again', null);
  core.createBrowser('https://p.test/one', null);
  await flush();
  core.removeBrowser(true);
  made[0].SetLocalPosition = async () => { throw new Error('gone'); };
  core.createBrowser('https://p.test/two', null);
  await flush(60);
  assert.equal(made[0].gone, true);
  assert.equal(made.length, 2);
  assert.equal(core.browser.go, made[1]);
});

test('the space page is small while the world\'s video player is the screen, and full size when it is the screen again', async () => {
  const { s, core } = world();
  s.setScreenClass(class { constructor() { this.link = 'x'; } destroy() {} });
  const sizes = [];
  let native = true;
  Object.assign(core, {
    spaceSurface: { sized: true, size: [1280, 720] }, player: { playlist: [{ link: 'x' }], currentTrack: 0 },
    requestSpacePageSize(w, h) { sizes.push([w, h].join('x')); return true; },
    wantsNativeScreen: () => native, screenLink: () => 'x', currentLink: () => 'x', needsClickableScreen: () => false, wantsRealAudio: () => false,
    browserUrl: () => 'https://p.test/', createBrowser(url, surface) { this.browser = { surface }; }
  });
  core.updateScreen();
  core.updateScreen();
  assert.deepEqual(sizes, ['320x180']); // once
  assert.deepEqual([...core.spaceSurface.size], [320, 180]); // buildSpaceScreen sizes it again from this
  native = false;
  core.updateScreen();
  assert.equal(core.browser.surface, core.spaceSurface);
  // Another browser is the screen (2D sound, a site that needs clicking).
  core.spaceSurface.size = [1280, 720];
  core.wantsRealAudio = () => true;
  core.updateScreen();
  assert.equal(core.browser.surface, null);
  assert.deepEqual(sizes, ['320x180', '320x180']);
});

test('the head is followed only for the distance fade or an open panel, where its pose can be read when needed', async () => {
  const { s, core } = world();
  s.sandbox.BS.Unity = { Transform: class {} };
  let fades = true;
  Object.assign(core, { fadesVolume: () => fades, updateSpatialVolume() {}, playlistPanel: { visible: false } });
  const go = core.headMarker = core.headWatched = fakeObject('head');
  core.syncHeadWatch(); await flush();
  assert.deepEqual(go.watches, []);
  fades = false;
  core.syncHeadWatch(); core.syncHeadWatch(); await flush();
  assert.deepEqual(go.watches, [0]); // stopped, once
  core.playlistPanel.visible = true;
  core.syncHeadWatch(); await flush();
  assert.deepEqual(go.watches, [0, 2]);
  go.watchCb({ position: { x: 1, y: 2, z: 3 }, rotation: {} });
  assert.equal(core.headMarkerPose.position.x, 1);
  // An app that can't read it: its reports are all there is, so they go on.
  delete s.sandbox.BS.Unity;
  core.playlistPanel.visible = false;
  core.syncHeadWatch(); await flush();
  assert.deepEqual(go.watches, [0, 2]);
});

function panelCode() {
  const sandbox = { window: {}, console: { log() {}, warn() {} }, setTimeout, clearTimeout, setInterval, clearInterval, URL, Date, Math, JSON, Promise, Map, Set, WeakMap,
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}, BS: { Vector3: V3, PN: { position: 1, rotation: 2 } } };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/commands.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/playlist-panel.js'), 'utf8'), sandbox);
  return sandbox.window.FirePlaylistPanel;
}

test('a closed panel has its contents hidden and the hands not followed; opening brings both back', async () => {
  const Panel = panelCode();
  const panel = Object.create(Panel.prototype);
  const el = () => ({ shown: null, SetStyles(st) { if (st.display) this.shown = st.display; } });
  const hand = fakeObject('hand');
  const heads = [];
  Object.assign(panel, {
    core: { player: null, requestState() {}, syncHeadWatch() { heads.push(panel.visible); } }, cache: new Map(), tab: 'playlist', view: 'main', visible: false,
    themeRoot: el(), dragBar: el(), handMarkers: [hand], handSides: new Map([[hand, 'left']]), handGen: 1, handPoses: {},
    tickTimer: null, moverHidden: false, shownPos: new V3(0, 0, 0), hiddenPos: new V3(0, -1000, 0), panelObj: fakeObject('panel'), mover: fakeObject('mover'),
    render() {}, refresh() {}, resetScroll() {}, stopPreview() {}
  });
  await panel.open();
  await flush();
  assert.deepEqual([panel.themeRoot.shown, panel.dragBar.shown], ['flex', 'flex']);
  assert.deepEqual(hand.watches, [2]);
  hand.watchCb({ position: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
  assert.ok(panel.handPoses.left);
  const closing = panel.close();
  await closing; await flush();
  assert.deepEqual([panel.themeRoot.shown, panel.dragBar.shown], ['none', 'none']);
  assert.deepEqual(hand.watches, [2, 0]);
  assert.equal(panel.handPoses.left, undefined); // no old pose for the next drag
  assert.equal(panel.panelObj.scale, undefined); // never shrunk
  assert.deepEqual(heads, [true, false]);
  // Opened again while it's still closing: it stays shown.
  await panel.open();
  const a = panel.close();
  const b = panel.open();
  await a; await b;
  assert.equal(panel.themeRoot.shown, 'flex');
  clearInterval(panel.tickTimer);
});

for (const [file, cls, ready] of [['youtube-native.js', 'FireYouTubeResolver', 'yt-resolve'], ['tubi-native.js', 'FireTubiResolver', 'tubi-resolve']]) {
  test(`${cls}: the lookup page closes when idle and is made again for the next lookup`, async () => {
    const timers = fakeTimers();
    const made = [];
    const sandbox = { window: { isBanter: true }, console: { log() {}, warn() {} }, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
      performance, Date, JSON, Promise, Map, Set, Math, AbortController, BS: { Vector3: V3, Browser: class {} } };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public', file), 'utf8'), sandbox);
    const Resolver = vm.runInContext(cls, sandbox);
    const core = {
      params: {}, hostUrl: 'p.test', getProtocol: () => 'https', screenTransform: () => ({ position: { x: 0, y: 0, z: 0 } }),
      makeObject: async name => { const go = fakeObject(name); made.push(go); return go; }, destroyObject: go => go.Destroy(),
      addComponent: async (go, c) => c, bsComponent: () => ({ RunActions() {} })
    };
    const r = new Resolver(core);
    const say = go => go.handlers['browser-message']({ detail: { from: ready, type: 'ready' } });
    const IDLE = 10 * 60 * 1000;
    const first = r.whenReady();
    await flush();
    say(made[0]);
    assert.equal(await first, true);
    // Still busy: not closed.
    r.pending.set(1, { resolve() {}, timer: 0 });
    await timers.run(IDLE);
    assert.equal(made[0].gone, undefined);
    r.pending.clear();
    if (cls === 'FireYouTubeResolver') {
      // A PO token that didn't help is still not tried again on the page made after this one.
      const asked = r.resolve('dQw4w9WgXcQ', 720);
      await flush();
      made[0].handlers['browser-message']({ detail: { from: ready, type: 'result', n: r.n, ok: false, botCheck: true, pot: "tried, didn't help" } });
      await asked;
      assert.equal(r.allowsPoToken(), true); // the same page sees to it itself
    }
    await timers.run(IDLE);
    assert.equal(made[0].gone, true);
    assert.equal(r.failed, null); // YouTube still goes to the world's player
    // Two lookups at once make one page.
    const again = [r.whenReady(), r.whenReady()];
    await flush();
    assert.equal(made.length, 2);
    say(made[1]);
    assert.deepEqual(await Promise.all(again), [true, true]);
    if (cls === 'FireYouTubeResolver') assert.equal(r.allowsPoToken(), false);
    if (cls === 'FireYouTubeResolver') {
      // One that doesn't start again fails that lookup only; the third in a row is given up on.
      for (const [n, over] of [[2, false], [3, false], [4, true]]) {
        if (n === 2) await timers.run(IDLE);
        const p = r.whenReady();
        await flush();
        assert.equal(made.length, n + 1);
        await timers.run(20000);
        assert.equal(await p, false);
        assert.equal(!!r.failed, over);
      }
    }
    r.destroy();
    assert.equal(made.at(-1).gone, true);
    assert.equal([...timers.all.values()].filter(t => t.ms === IDLE).length, 0);
  });
}

test('Monochrome gets a screen that can be clicked, for its check', () => {
  const { core } = world();
  for (const [link, clicks] of [['https://monochrome.tf/track/154150918357520384', true], ['https://www.twitch.tv/some_one', true], ['https://vimeo.com/1', false]]) {
    assert.equal(core.needsClickableScreen(link), clicks, link);
  }
});

test("a site's player that won't start gets a screen that can be clicked", () => {
  const link = 'https://soundcloud.com/a/b';
  for (const [says, surface, swapped, notices] of [[link, {}, 1, 1], [link, null, 0, 1], ['https://soundcloud.com/a/other', {}, 0, 0]]) {
    const { core } = world();
    const said = [];
    let updates = 0;
    Object.assign(core, { browser: { surface }, currentLink: () => link, notice: m => said.push(m), updateScreen: () => { updates++; } });
    core.recieveBrowserMessage({ path: 'needs-click', data: { link: says } });
    assert.deepEqual([updates, said.length, core.needsClickableScreen(link)], [swapped, notices, !!swapped], says);
    if (said.length) assert.match(said[0], /^SoundCloud didn't start.*not a bot/);
  }
});

test('a screen page just loaded has Auto Sync as this viewer has it', async () => {
  for (const [autoSync, told] of [[true, 1], [false, 0], [undefined, 0]]) {
    const { s, core } = world();
    const sent = [];
    delete core.onBrowserMessage;
    Object.assign(core, { autoSync, browser: {}, sendPreviewToPage() {}, recieveBrowserMessage() {}, sendBrowserMessage: async m => { sent.push(m); } });
    core.onBrowserMessage({ detail: { path: s.Commands.SCREEN_PAGE_READY } });
    assert.equal(sent.filter(m => m.path === s.Commands.AUTO_SYNC && m.data === true).length, told);
  }
});
