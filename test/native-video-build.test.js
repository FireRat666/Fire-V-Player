'use strict';
// Verifies the built public/native-video.js matches a fresh build of src/native-video/,
// preserves the build mark first (with its typeof window guard), exposes only the single
// `var FireNativeScreen` global (reload-safe), looks up companion globals at call time rather
// than load time, retains exact prototype/static/constructor/PageVideo members, preserves
// BILIBILI_SCRIPT and PageVideo scripts character-for-character, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'native-video.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'native-video.orig.txt');
const CORE_BUILT_PATH = path.join(ROOT, 'public', 'core.js');
const CORE_ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'core.orig.txt');

function makeSandbox(extra = {}) {
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance,
    Date,
    Math,
    JSON,
    Promise,
    Map,
    Set,
    ...extra
  };
  vm.createContext(sandbox);
  return sandbox;
}

test('committed public/native-video.js matches a fresh build of src/native-video/', async () => {
  const target = TARGETS.find(t => t.name === 'native-video');
  assert.ok(target, 'native-video target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/native-video.js is out of date; run `npm run build`');
});

test('built native-video.js keeps header comment, build mark first with window guard, single var global, and reloadability', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = readSource(ORIG_PATH);
  assert.match(src, /^\/\/ Generated from src\/native-video\//);
  assert.ok(src.includes('__FVP_BUILD__'));

  // Build mark runs first when window is present, and adds only FireNativeScreen as a global.
  const events = [];
  const win = {};
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  const builtSandbox = makeSandbox({ window: win });
  const keysBefore = new Set(Object.keys(builtSandbox));
  vm.runInContext(src, builtSandbox, { filename: 'native-video.js' });
  const addedBuilt = Object.keys(builtSandbox).filter(k => !keysBefore.has(k)).sort();

  const origSandbox = makeSandbox({ window: {} });
  const origKeysBefore = new Set(Object.keys(origSandbox));
  vm.runInContext(origSrc, origSandbox, { filename: 'native-video.orig.js' });
  const addedOrig = Object.keys(origSandbox).filter(k => !origKeysBefore.has(k)).sort();

  assert.strictEqual(events[0], 'FireVPlayer', 'build mark runs first');
  assert.strictEqual(win.FireVPlayer.builds['native-video'], '__FVP_BUILD__');
  assert.deepStrictEqual(addedBuilt, ['FireNativeScreen']);
  assert.deepStrictEqual(addedBuilt, addedOrig, 'built script adds the exact same globals as original');

  const firstClass = vm.runInContext('FireNativeScreen', builtSandbox);
  assert.strictEqual(typeof firstClass, 'function');
  // Replacing FireNativeScreen (as tests do) works because it is declared with `var`.
  const fakeReplacement = class FakeScreen {};
  builtSandbox.FireNativeScreen = fakeReplacement;
  assert.strictEqual(vm.runInContext('FireNativeScreen', builtSandbox), fakeReplacement);

  // Loading a second time does not throw and replaces the class with a fresh one.
  vm.runInContext(src, builtSandbox, { filename: 'native-video.js' });
  const secondClass = vm.runInContext('FireNativeScreen', builtSandbox);
  assert.strictEqual(typeof secondClass, 'function');
  assert.notStrictEqual(secondClass, firstClass);
  assert.notStrictEqual(secondClass, fakeReplacement);

  // Without `window` defined, loading still succeeds without throwing.
  const noWinSandbox = makeSandbox();
  vm.runInContext(src, noWinSandbox, { filename: 'native-video.js' });
  assert.strictEqual(typeof vm.runInContext('FireNativeScreen', noWinSandbox), 'function');
});

test('built native-video.js looks up companion globals at call time, never bundled or captured at load', async () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  // Load with NO BS, Commands, MediaSources, LAYER_UI, SCREEN_PIXELS_PER_M, SCREEN_WIDTH_M defined.
  const sandbox = makeSandbox({ window: {} });
  vm.runInContext(src, sandbox, { filename: 'native-video.js' });
  const Screen = vm.runInContext('FireNativeScreen', sandbox);

  // Now define those globals AFTER load and verify methods read their live values.
  sandbox.SCREEN_WIDTH_M = 2.5;
  sandbox.SCREEN_PIXELS_PER_M = 1600;
  sandbox.LAYER_UI = 17;
  sandbox.BS = {
    Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    Browser: class {}
  };
  sandbox.Commands = { SET_VOLUME: 'custom-vol-cmd', REQUEST_SYNC: 'custom-sync-cmd' };
  sandbox.MediaSources = {
    youtubeId: () => 'abc12345678',
    detect: () => ({ type: 'bilibili', id: 'BV1xx411c7mD', part: 2 })
  };

  const s = Object.create(Screen.prototype);
  s.bilibili = { id: 'BV1xx411c7mD', part: 2 };
  assert.deepStrictEqual(Array.from(s.size()), [2.5, 2.5 * 9 / 16]);
  const scale = s.pageScale(1000);
  assert.strictEqual(scale.x, (2.5 * 1600) / 1000);

  // Changing globals again is seen immediately on the next call.
  sandbox.SCREEN_WIDTH_M = 4;
  assert.deepStrictEqual(Array.from(s.size()), [4, 4 * 9 / 16]);

  // Commands lookup is live.
  let volApplied = 0;
  s.destroyed = false;
  s.volume = 50;
  s.applyVolume = () => { volApplied++; };
  s.handle({ path: 'custom-vol-cmd', data: 77 });
  assert.strictEqual(s.volume, 77);
  assert.strictEqual(volApplied, 1);

  // LAYER_UI and SCREEN_PIXELS_PER_M are read live in createPage().
  let capturedLayer = null;
  let capturedPpu = null;
  const pageGo = { On() {} };
  const timers = [];
  sandbox.setTimeout = fn => { timers.push(fn); return timers.length; };
  sandbox.clearTimeout = () => {};
  sandbox.setInterval = () => 1;
  sandbox.clearInterval = () => {};
  s.core = {
    params: { 'mip-maps': 1 },
    screenPageSize: () => [1280, 720],
    makeObject: async (name, opts) => { capturedLayer = opts.layer; return pageGo; },
    bsComponent: (name, settings) => { capturedPpu = settings.pixelsPerUnit; return { RunActions() {} }; },
    addComponent: async (go, c) => c,
    modernSdk: () => true,
    applyAudio() {}
  };
  s.unityVolume = () => 0.5;
  s.wantPaused = false;
  s.held = () => false;
  s.applyResolution = () => {};
  s.startPolling = () => {};
  await s.createPage({ name: 'root' });
  assert.strictEqual(capturedLayer, 17);
  assert.strictEqual(capturedPpu, 1600);
  s.vp.destroy();
});

test('built FireNativeScreen and PageVideo retain every prototype, static, accessor, and constructor member from original', async () => {
  const inspect = async file => {
    const raw = readSource(file);
    const createdTimers = [];
    const sandbox = makeSandbox({
      window: {},
      LAYER_UI: 5,
      SCREEN_PIXELS_PER_M: 1300,
      SCREEN_WIDTH_M: 1,
      BS: {
        Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        Browser: class {}
      },
      MediaSources: {
        youtubeId: () => false,
        detect: () => null,
        parseUrl: u => new URL(u)
      },
      setTimeout: fn => { createdTimers.push(fn); return createdTimers.length; },
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {}
    });
    vm.runInContext(raw, sandbox, { filename: path.basename(file) });
    const Ctor = vm.runInContext('FireNativeScreen', sandbox);

    // Inspect constructor own keys without letting create() start real work.
    const savedCreate = Ctor.prototype.create;
    Ctor.prototype.create = () => Promise.resolve();
    const fakeCore = {
      params: { volume: 50, mute: 'false' },
      tempVolume: 50,
      autoSync: false,
      player: { paused: false },
      countdownUntil: 0
    };
    const inst = new Ctor(fakeCore, 'https://files.test/video.mp4');
    Ctor.prototype.create = savedCreate;

    // Inspect PageVideo via createPage().
    const ps = Object.create(Ctor.prototype);
    ps.bilibili = { type: 'bilibili', id: 'BV1xx411c7mD', part: 1 };
    ps.link = 'https://www.bilibili.com/video/BV1xx411c7mD';
    ps.destroyed = false;
    ps.warned = false;
    ps.wantPaused = false;
    ps.core = {
      params: { 'mip-maps': 1 },
      screenPageSize: () => [1280, 720],
      makeObject: async () => ({ On() {} }),
      bsComponent: () => ({ RunActions() {} }),
      addComponent: async (g, c) => c,
      modernSdk: () => true,
      applyAudio() {}
    };
    ps.unityVolume = () => 0.4;
    ps.held = () => false;
    ps.applyResolution = () => {};
    ps.startPolling = () => {};
    await ps.createPage({});
    const pv = ps.vp;
    const pvProto = Object.getPrototypeOf(pv);
    const timeDesc = Object.getOwnPropertyDescriptor(pvProto, 'time');
    const volDesc = Object.getOwnPropertyDescriptor(pvProto, 'volume');
    pv.destroy();

    return {
      proto: Object.getOwnPropertyNames(Ctor.prototype).sort(),
      stat: Object.getOwnPropertyNames(Ctor).sort(),
      instKeys: Object.keys(inst).sort(),
      pvProto: Object.getOwnPropertyNames(pvProto).sort(),
      pvKeys: Object.keys(pv).sort(),
      pvAccessors: {
        timeGet: typeof (timeDesc && timeDesc.get),
        timeSet: typeof (timeDesc && timeDesc.set),
        volGet: typeof (volDesc && volDesc.get),
        volSet: typeof (volDesc && volDesc.set)
      }
    };
  };

  const orig = await inspect(ORIG_PATH);
  const built = await inspect(BUILT_PATH);
  assert.deepStrictEqual(built.proto, orig.proto);
  assert.deepStrictEqual(built.stat, orig.stat);
  assert.deepStrictEqual(built.instKeys, orig.instKeys);
  assert.deepStrictEqual(built.pvProto, orig.pvProto);
  assert.deepStrictEqual(built.pvKeys, orig.pvKeys);
  assert.deepStrictEqual(built.pvAccessors, orig.pvAccessors);
});

test('BILIBILI_SCRIPT and every script PageVideo sends match the original character-for-character', async () => {
  const capturePageScripts = async file => {
    const raw = fs.readFileSync(file, 'utf8');
    const actionsLog = [];
    const handlers = {};
    const timers = [];
    const sandbox = makeSandbox({
      window: {},
      LAYER_UI: 5,
      SCREEN_PIXELS_PER_M: 1300,
      SCREEN_WIDTH_M: 1,
      BS: {
        Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        Browser: class {}
      },
      setTimeout: fn => { timers.push(fn); return timers.length; },
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {}
    });
    vm.runInContext(raw, sandbox, { filename: path.basename(file) });
    const Ctor = vm.runInContext('FireNativeScreen', sandbox);
    const s = Object.create(Ctor.prototype);
    s.bilibili = { type: 'bilibili', id: 'BV1xx411c7mD', part: 2 };
    s.link = 'https://www.bilibili.com/video/BV1xx411c7mD?p=2';
    s.destroyed = false;
    s.warned = false;
    s.wantPaused = false;
    let browserUrl = null;
    s.core = {
      params: { 'mip-maps': 1 },
      screenPageSize: () => [1280, 720],
      makeObject: async () => ({ On(ev, fn) { handlers[ev] = fn; } }),
      bsComponent: (name, settings) => {
        browserUrl = settings.url;
        return {
          pageWidth: 1280,
          pageHeight: 720,
          RunActions(json) { actionsLog.push(JSON.parse(json)); }
        };
      },
      addComponent: async (g, c) => c,
      modernSdk: () => true,
      applyAudio() {}
    };
    s.unityVolume = () => 0.75;
    s.held = () => false;
    s.applyResolution = () => {};
    s.startPolling = () => {};
    await s.createPage({});
    const pv = s.vp;

    // 1) Initial tick sent BILIBILI_SCRIPT + tick probe script
    // 2) Hello message triggers push() (setScript)
    handlers['browser-message']({ detail: JSON.stringify({ from: 'fvp-bili', type: 'hello' }) });
    // 3) Next tick after scriptIn=true sends only the probe/set script
    timers[timers.length - 1]();
    // 4) Seek, volume, pause, and blocked click2d
    pv.time = 12.5;
    pv.volume = 0.25;
    pv.setPlaying(false);
    pv.setPlaying(true);
    handlers['browser-message']({
      detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 12.5, dur: 90, paused: true, ended: false, seekN: 1, blocked: 'NotAllowedError' })
    });
    pv.destroy();

    return { browserUrl, actionsLog };
  };

  const orig = await capturePageScripts(ORIG_PATH);
  const built = await capturePageScripts(BUILT_PATH);
  assert.strictEqual(built.browserUrl, orig.browserUrl);
  assert.deepStrictEqual(built.actionsLog, orig.actionsLog);
  // Sanity check that the full BILIBILI_SCRIPT was captured and compared.
  assert.ok(built.actionsLog[0].actions[0].strParam1.includes('window.__fvpBili'));
  assert.ok(built.actionsLog[0].actions[0].strParam1.includes('.bpx-player-enter-button'));
  assert.strictEqual(built.actionsLog[0].actions[0].strParam1, orig.actionsLog[0].actions[0].strParam1);
});

test('built native-video.js globals do not clash with core.js (built or original) or companion scripts', () => {
  const nativeSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const mediaSourcesSrc = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');
  const ytNativeSrc = fs.readFileSync(path.join(ROOT, 'public', 'youtube-native.js'), 'utf8');
  const tubiNativeSrc = fs.readFileSync(path.join(ROOT, 'public', 'tubi-native.js'), 'utf8');

  for (const corePath of [CORE_BUILT_PATH, CORE_ORIG_PATH]) {
    const coreSrc = fs.readFileSync(corePath, 'utf8').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');
    const win = { location: { search: '' } };
    const sandbox = makeSandbox({
      window: win,
      URL,
      URLSearchParams,
      TextEncoder,
      AbortController
    });
    vm.runInContext(commandsSrc, sandbox, { filename: 'commands.js' });
    vm.runInContext(mediaSourcesSrc, sandbox, { filename: 'media-sources.js' });
    vm.runInContext(coreSrc, sandbox, { filename: path.basename(corePath) });
    vm.runInContext(nativeSrc, sandbox, { filename: 'native-video.js' });
    vm.runInContext(ytNativeSrc, sandbox, { filename: 'youtube-native.js' });
    vm.runInContext(tubiNativeSrc, sandbox, { filename: 'tubi-native.js' });
    assert.strictEqual(typeof vm.runInContext('FireNativeScreen', sandbox), 'function');
    assert.strictEqual(typeof vm.runInContext('Core', sandbox), 'function');
    // Reloading native-video.js alongside everything else succeeds without error.
    vm.runInContext(nativeSrc, sandbox, { filename: 'native-video.js' });
  }
});

test('built native-video.js uses no newer JavaScript syntax than original native-video.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
});
