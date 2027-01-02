'use strict';
// Verifies the built public/tubi-native.js matches a fresh build of src/tubi/,
// preserves the build mark first (with its typeof window guard), exposes `var FireTubiResolver`
// and `window.FireTubiResolver` (reload-safe), looks up BS and MediaSources at call time,
// retains every prototype/static/constructor member and loader script character-for-character,
// and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'tubi-native.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'tubi-native.orig.txt');
const CORE_BUILT_PATH = path.join(ROOT, 'public', 'core.js');
const CORE_ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'core.orig.txt');

function makeSandbox(extra = {}) {
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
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

test('committed public/tubi-native.js matches a fresh build of src/tubi/', async () => {
  const target = TARGETS.find(t => t.name === 'tubi-native');
  assert.ok(target, 'tubi-native target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/tubi-native.js is out of date; run `npm run build`');
});

test('built tubi-native.js keeps generated header, build mark first, var + window global, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = readSource(ORIG_PATH);
  assert.match(builtSrc, /^\/\/ Generated from src\/tubi\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

  const events = [];
  const win = {};
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  Object.defineProperty(win, 'FireTubiResolver', {
    configurable: true,
    enumerable: true,
    get() { return this._ftr; },
    set(v) { events.push('window.FireTubiResolver'); this._ftr = v; }
  });
  const builtSb = makeSandbox({ window: win });
  const before = new Set(Object.keys(builtSb));
  vm.runInContext(builtSrc, builtSb, { filename: 'tubi-native.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !before.has(k)).sort();

  const origWin = {};
  const origSb = makeSandbox({ window: origWin });
  const origBefore = new Set(Object.keys(origSb));
  vm.runInContext(origSrc, origSb, { filename: 'tubi-native.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !origBefore.has(k)).sort();

  assert.deepStrictEqual(events, ['FireVPlayer', 'window.FireTubiResolver']);
  assert.strictEqual(win.FireVPlayer.builds['tubi-native'], '__FVP_BUILD__');
  assert.strictEqual(win.FireTubiResolver, vm.runInContext('FireTubiResolver', builtSb));
  assert.deepStrictEqual(addedBuilt, ['FireTubiResolver']);
  assert.deepStrictEqual(addedBuilt, addedOrig);

  // Reloading a second time works cleanly.
  const firstCtor = vm.runInContext('FireTubiResolver', builtSb);
  vm.runInContext(builtSrc, builtSb, { filename: 'tubi-native.js' });
  const secondCtor = vm.runInContext('FireTubiResolver', builtSb);
  assert.notStrictEqual(secondCtor, firstCtor);
  assert.strictEqual(win.FireTubiResolver, secondCtor);

  // Without `window`, loading still succeeds cleanly.
  const noWinSb = makeSandbox();
  vm.runInContext(builtSrc, noWinSb, { filename: 'tubi-native.js' });
  assert.strictEqual(typeof vm.runInContext('FireTubiResolver', noWinSb), 'function');
});

test('built FireTubiResolver looks up BS & MediaSources at call time and matches original members, keys, and loader script', async () => {
  const inspect = async file => {
    const raw = readSource(file);
    const win = { isBanter: false };
    const sandbox = makeSandbox({ window: win, setTimeout: () => 1, clearTimeout: () => {} });
    // Load WITHOUT BS or MediaSources defined.
    vm.runInContext(raw, sandbox, { filename: path.basename(file) });
    const Ctor = vm.runInContext('FireTubiResolver', sandbox);

    const possibleBefore = Ctor.possible();
    win.isBanter = true;
    const possibleNoBs = Ctor.possible();
    sandbox.BS = {
      Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      Browser: class {}
    };
    const possibleModern = Ctor.possible();
    sandbox.BS = {
      Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      BanterBrowser: class {}
    };
    const possibleLegacy = Ctor.possible();

    const actions = [];
    const savedCreate = Ctor.prototype.create;
    Ctor.prototype.create = () => Promise.resolve();
    const core = {
      hostUrl: 'player.example',
      getProtocol: () => 'https',
      screenTransform: () => ({ position: { x: 1, y: 2, z: 3 } }),
      makeObject: async (name, opts) => ({ name, opts, On() {} }),
      destroyObject() {},
      bsComponent: (_, settings) => ({ settings, RunActions(j) { actions.push(j); } }),
      addComponent: async (g, c) => c
    };
    const inst = new Ctor(core);
    Ctor.prototype.create = savedCreate;

    await inst.create();
    return {
      proto: Object.getOwnPropertyNames(Ctor.prototype).sort(),
      stat: Object.getOwnPropertyNames(Ctor).sort(),
      instKeys: Object.keys(inst).sort(),
      possible: [possibleBefore, possibleNoBs, possibleModern, possibleLegacy],
      scriptUrl: inst.scriptUrl(),
      loaderAction: actions[0],
      pos: { x: inst.go.opts.position.x, y: inst.go.opts.position.y, z: inst.go.opts.position.z }
    };
  };

  const orig = await inspect(ORIG_PATH);
  const built = await inspect(BUILT_PATH);
  assert.deepStrictEqual(built, orig);
  assert.strictEqual(built.scriptUrl, 'https://player.example/tubi-resolve.js?v=11');
  assert.deepStrictEqual(built.possible, [false, false, true, true]);
  assert.deepStrictEqual(built.pos, { x: 1, y: -50, z: 3 });
});

test('built tubi-native.js globals do not clash with core.js (built or original) or companion scripts', () => {
  const tubiNativeSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const ytNativeSrc = fs.readFileSync(path.join(ROOT, 'public', 'youtube-native.js'), 'utf8');
  const nativeSrc = fs.readFileSync(path.join(ROOT, 'public', 'native-video.js'), 'utf8');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const mediaSourcesSrc = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');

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
    assert.strictEqual(typeof win.FireTubiResolver, 'function');
    vm.runInContext(tubiNativeSrc, sandbox, { filename: 'tubi-native.js' });
  }
});

test('built tubi-native.js uses no newer JavaScript syntax than original tubi-native.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
