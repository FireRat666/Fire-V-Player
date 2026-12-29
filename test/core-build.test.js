'use strict';
// Verifies the built public/core.js matches a fresh build of src/core/,
// preserves the build mark, classic-script globals, prototype members, footer pattern,
// reload safety (FireLog and volume scale persistence), and compatibility with native-video.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'core.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'core.orig.txt');
const NATIVE_PATH = path.join(ROOT, 'public', 'native-video.js');

function makeSandbox(extra = {}) {
  const window = extra.window || { location: { search: '' } };
  const sandbox = {
    window,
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
    Set,
    ...extra
  };
  sandbox.window = window;
  vm.createContext(sandbox);
  return sandbox;
}

test('committed public/core.js matches a fresh build of src/core/', async () => {
  const target = TARGETS.find(t => t.name === 'core');
  assert.ok(target, 'core target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/core.js is out of date; run `npm run build`');
});

test('built core.js keeps header comment, build mark first, footer pattern, globals, and reloadability', async () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.match(src, /^\/\/ Generated from src\/core\//);
  assert.ok(src.includes('__FVP_BUILD__'));

  // Exact footer pattern relied on by tests that strip startup lines.
  const cutPattern = /\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/;
  assert.match(src, cutPattern, 'built core.js must end with top-level window.videoPlayerCore = new Core();');
  const tail = src.match(cutPattern)[0];
  assert.ok(tail.includes('window.cleanupVideoPlayer = () => {'), 'footer defines window.cleanupVideoPlayer');

  const events = [];
  const win = { location: { search: '?mode=playlist' } };
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  let rawLogs = 0;
  const baseConsole = {
    log() { rawLogs++; },
    info() {},
    warn() {},
    error() {}
  };
  const sandbox = makeSandbox({ window: win, console: baseConsole });
  vm.runInContext(src, sandbox, { filename: 'core.js' });

  assert.strictEqual(events[0], 'FireVPlayer', 'build mark runs first');
  assert.strictEqual(win.FireVPlayer.builds.core, '__FVP_BUILD__');

  const firstCore = vm.runInContext('Core', sandbox);
  const firstFireLog = vm.runInContext('FireLog', sandbox);
  const firstInstance = win.videoPlayerCore;
  assert.strictEqual(typeof firstCore, 'function');
  assert.strictEqual(typeof firstFireLog, 'object');
  assert.strictEqual(typeof firstFireLog.lines, 'function');
  assert.strictEqual(typeof firstFireLog.listen, 'function');
  assert.strictEqual(typeof firstFireLog.share, 'function');
  assert.strictEqual(vm.runInContext('LAYER_UI', sandbox), 5);
  assert.strictEqual(vm.runInContext('SCREEN_PIXELS_PER_M', sandbox), 1300);
  assert.strictEqual(vm.runInContext('SCREEN_WIDTH_M', sandbox), 1);
  assert.ok(firstInstance instanceof firstCore);
  assert.strictEqual(typeof win.cleanupVideoPlayer, 'function');

  // Record a log line and set a volume scale before reloading core.js.
  sandbox.console.log('[Core] Before reload');
  assert.strictEqual(firstFireLog.lines().length, 1);
  firstInstance.setVolumeScale(0.4);
  assert.strictEqual(win.__fvpVolume.scale, 0.4);

  // Loading a second time on the same page succeeds without redeclaration errors,
  // keeps FireLog and its history (without double-wrapping console), keeps __fvpVolume,
  // and starts a fresh window.videoPlayerCore.
  const prevShare = firstFireLog.share;
  vm.runInContext(src, sandbox, { filename: 'core.js' });
  const secondCore = vm.runInContext('Core', sandbox);
  const secondFireLog = vm.runInContext('FireLog', sandbox);
  assert.strictEqual(typeof secondCore, 'function');
  assert.strictEqual(secondFireLog, firstFireLog, 'FireLog object preserved across reload');
  assert.notStrictEqual(secondFireLog.share, prevShare, 'FireLog.share refreshed by newest core.js');
  assert.strictEqual(win.__fvpVolume.scale, 0.4, 'volume scale preserved across reload');
  assert.ok(win.videoPlayerCore instanceof secondCore);
  assert.notStrictEqual(win.videoPlayerCore, firstInstance);

  // Console is still only wrapped once (one new line added, one underlying console call).
  rawLogs = 0;
  sandbox.console.log('[Core] After reload');
  assert.strictEqual(secondFireLog.lines().length, 2);
  assert.strictEqual(rawLogs, 1);

  // cleanupVideoPlayer cleans up the active instance.
  win.cleanupVideoPlayer();
  assert.strictEqual(win.videoPlayerCore, null);
});

test('built Core retains every prototype method, static member, and constructor field from original core.js', () => {
  const inspect = file => {
    const src = fs.readFileSync(file, 'utf8').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');
    const sandbox = makeSandbox();
    vm.runInContext(src, sandbox, { filename: 'core.js' });
    const CoreCtor = vm.runInContext('Core', sandbox);
    return {
      proto: Object.getOwnPropertyNames(CoreCtor.prototype).sort(),
      stat: Object.getOwnPropertyNames(CoreCtor).sort(),
      instKeys: Object.keys(new CoreCtor())
    };
  };
  const orig = inspect(ORIG_PATH);
  const built = inspect(BUILT_PATH);
  // Methods removed with the 2D playlist/karaoke pages, and playlistUnavailable added for the fallback notice.
  const removedProto = new Set(['getPlaylistPageUrl', 'makeAndAddElement', 'openPlaylistPage', 'setupSearchOverlay']);
  const expectedProto = orig.proto.filter(m => !removedProto.has(m)).concat(['playlistUnavailable']).sort();
  assert.deepStrictEqual(built.proto, expectedProto);
  assert.deepStrictEqual(built.stat, orig.stat);
  assert.deepStrictEqual(built.instKeys, orig.instKeys);
});

test('built core.js exposes screen/layer globals needed by native-video.js', () => {
  const sandbox = makeSandbox({
    BS: { Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } } }
  });
  vm.runInContext(fs.readFileSync(BUILT_PATH, 'utf8').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n'), sandbox, { filename: 'core.js' });
  vm.runInContext(fs.readFileSync(NATIVE_PATH, 'utf8'), sandbox, { filename: 'native-video.js' });
  const Screen = vm.runInContext('FireNativeScreen', sandbox);
  const s = Object.create(Screen.prototype);
  s.bilibili = { id: 'BV1' };
  assert.deepStrictEqual(Array.from(s.size()), [1, 9 / 16]);
  const scale = s.pageScale(1600);
  assert.strictEqual(scale.x, 1300 / 1600);
  assert.strictEqual(scale.y, 1300 / 1600);
  assert.strictEqual(scale.z, 1);
});

test('built core.js uses no newer JavaScript syntax than original core.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  // Strip comments and string literals before syntax feature checks.
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
});
