'use strict';
// Verifies the built public/youtube-native.js matches a fresh build of src/youtube/,
// preserves the build mark first (with its typeof window guard), exposes only `var FireYouTubeResolver`
// (reload-safe), looks up BS at call time, retains every prototype/static/constructor member
// and loader() script character-for-character, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'youtube-native.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'youtube-native.orig.txt');
const CORE_BUILT_PATH = path.join(ROOT, 'public', 'core.js');
const CORE_ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'core.orig.txt');

function makeSandbox(extra = {}) {
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    performance,
    AbortController,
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

test('committed public/youtube-native.js matches a fresh build of src/youtube/', async () => {
  const target = TARGETS.find(t => t.name === 'youtube-native');
  assert.ok(target, 'youtube-native target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/youtube-native.js is out of date; run `npm run build`');
});

test('built youtube-native.js keeps generated header, build mark first with window guard, single var global, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = readSource(ORIG_PATH);
  assert.match(builtSrc, /^\/\/ Generated from src\/youtube\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

  const events = [];
  const win = {};
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  const builtSb = makeSandbox({ window: win });
  const before = new Set(Object.keys(builtSb));
  vm.runInContext(builtSrc, builtSb, { filename: 'youtube-native.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !before.has(k)).sort();

  const origSb = makeSandbox({ window: {} });
  const origBefore = new Set(Object.keys(origSb));
  vm.runInContext(origSrc, origSb, { filename: 'youtube-native.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !origBefore.has(k)).sort();

  assert.strictEqual(events[0], 'FireVPlayer', 'build mark runs first');
  assert.strictEqual(win.FireVPlayer.builds['youtube-native'], '__FVP_BUILD__');
  assert.deepStrictEqual(addedBuilt, ['FireYouTubeResolver']);
  assert.deepStrictEqual(addedBuilt, addedOrig);

  // Reloading a second time works cleanly because it is declared with `var`.
  const firstCtor = vm.runInContext('FireYouTubeResolver', builtSb);
  vm.runInContext(builtSrc, builtSb, { filename: 'youtube-native.js' });
  const secondCtor = vm.runInContext('FireYouTubeResolver', builtSb);
  assert.notStrictEqual(secondCtor, firstCtor);

  // Without `window` defined, loading still succeeds cleanly.
  const noWinSb = makeSandbox();
  vm.runInContext(builtSrc, noWinSb, { filename: 'youtube-native.js' });
  assert.strictEqual(typeof vm.runInContext('FireYouTubeResolver', noWinSb), 'function');
});

test('built FireYouTubeResolver looks up BS at call time and matches original members, constructor keys, and loader script', async () => {
  const inspect = async file => {
    const raw = readSource(file);
    const sandbox = makeSandbox({ window: {}, setTimeout: () => 1, clearTimeout: () => {} });
    // Load WITHOUT BS defined to verify BS is never read at load time.
    vm.runInContext(raw, sandbox, { filename: path.basename(file) });
    const Ctor = vm.runInContext('FireYouTubeResolver', sandbox);

    const savedCreate = Ctor.prototype.create;
    Ctor.prototype.create = () => Promise.resolve();
    const core = {
      params: {},
      hostUrl: 'player.example',
      getProtocol: () => 'https',
      screenTransform: () => ({ position: { x: 1, y: 2, z: 3 } }),
      makeObject: async (name, opts) => ({ name, opts, On() {} }),
      destroyObject() {},
      bsComponent: (_, settings) => ({ settings }),
      addComponent: async (g, c) => c
    };
    const inst = new Ctor(core);
    Ctor.prototype.create = savedCreate;

    // Define BS AFTER load and call makeBrowser() to verify live lookup.
    sandbox.BS = { Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
    const holder = {};
    await inst.makeBrowser(holder, 'Probe', {}, () => {});

    return {
      proto: Object.getOwnPropertyNames(Ctor.prototype).sort(),
      stat: Object.getOwnPropertyNames(Ctor).sort(),
      instKeys: Object.keys(inst).sort(),
      scriptUrl: inst.scriptUrl(),
      loader: inst.loader(),
      pos: { x: holder.go.opts.position.x, y: holder.go.opts.position.y, z: holder.go.opts.position.z }
    };
  };

  const orig = await inspect(ORIG_PATH);
  const built = await inspect(BUILT_PATH);
  assert.deepStrictEqual(built, orig);
  assert.strictEqual(built.scriptUrl, 'https://player.example/yt-resolve.js?v=14');
  assert.deepStrictEqual(built.pos, { x: 1, y: -48, z: 3 });
});

test('built youtube-native.js globals do not clash with core.js (built or original) or companion scripts', () => {
  const ytNativeSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const nativeSrc = fs.readFileSync(path.join(ROOT, 'public', 'native-video.js'), 'utf8');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const mediaSourcesSrc = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');
  const tubiNativeSrc = fs.readFileSync(path.join(ROOT, 'public', 'tubi-native.js'), 'utf8');

  for (const corePath of [CORE_BUILT_PATH, CORE_ORIG_PATH]) {
    const coreSrc = fs.readFileSync(corePath, 'utf8').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');
    const sandbox = makeSandbox({
      window: { location: { search: '' } },
      URL,
      URLSearchParams,
      TextEncoder
    });
    vm.runInContext(commandsSrc, sandbox, { filename: 'commands.js' });
    vm.runInContext(mediaSourcesSrc, sandbox, { filename: 'media-sources.js' });
    vm.runInContext(coreSrc, sandbox, { filename: path.basename(corePath) });
    vm.runInContext(nativeSrc, sandbox, { filename: 'native-video.js' });
    vm.runInContext(ytNativeSrc, sandbox, { filename: 'youtube-native.js' });
    vm.runInContext(tubiNativeSrc, sandbox, { filename: 'tubi-native.js' });
    assert.strictEqual(typeof vm.runInContext('FireYouTubeResolver', sandbox), 'function');
    vm.runInContext(ytNativeSrc, sandbox, { filename: 'youtube-native.js' });
  }
});

test('built youtube-native.js uses no newer JavaScript syntax than original youtube-native.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
