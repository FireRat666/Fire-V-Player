'use strict';
// Verifies the built public/site-browser.js matches a fresh build of src/site-browser/,
// keeps its build mark first (with typeof window guard), exposes `var FireSiteBrowser` and
// `window.FireSiteBrowser` (reload-safe, zero extra globals), looks up BS at call time,
// emits character-for-character identical PAGE_SCRIPT and volume check scripts, does not
// clash with companion scripts, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'site-browser.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'site-browser.orig.txt');

function makeSandbox(extra = {}) {
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {} },
    setTimeout: () => 1,
    clearTimeout: () => {},
    JSON,
    Math,
    Number,
    String,
    Object,
    Promise,
    ...extra
  };
  vm.createContext(sandbox);
  return sandbox;
}

test('committed public/site-browser.js matches a fresh build of src/site-browser/', async () => {
  const target = TARGETS.find(t => t.name === 'site-browser');
  assert.ok(target, 'site-browser target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/site-browser.js is out of date; run `npm run build`');
});

test('built site-browser.js keeps generated header, build mark first, exact globals, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = readSource(ORIG_PATH);
  assert.match(builtSrc, /^\/\/ Generated from src\/site-browser\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

  const events = [];
  const win = {};
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    enumerable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  Object.defineProperty(win, 'FireSiteBrowser', {
    configurable: true,
    enumerable: true,
    get() { return this._fsb; },
    set(v) { events.push('window.FireSiteBrowser'); this._fsb = v; }
  });
  const builtSb = makeSandbox({ window: win });
  const beforeBuilt = new Set(Object.keys(builtSb));
  vm.runInContext(builtSrc, builtSb, { filename: 'site-browser.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !beforeBuilt.has(k)).sort();

  const origWin = {};
  const origSb = makeSandbox({ window: origWin });
  const beforeOrig = new Set(Object.keys(origSb));
  vm.runInContext(origSrc, origSb, { filename: 'site-browser.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !beforeOrig.has(k)).sort();

  assert.deepStrictEqual(events, ['FireVPlayer', 'window.FireSiteBrowser']);
  assert.strictEqual(win.FireVPlayer.builds['site-browser'], '__FVP_BUILD__');
  assert.strictEqual(win.FireSiteBrowser, vm.runInContext('FireSiteBrowser', builtSb));
  assert.deepStrictEqual(addedBuilt, ['FireSiteBrowser']);
  assert.deepStrictEqual(addedBuilt, addedOrig);

  // Reloading a second time works cleanly.
  const first = vm.runInContext('FireSiteBrowser', builtSb);
  vm.runInContext(builtSrc, builtSb, { filename: 'site-browser.js' });
  const second = vm.runInContext('FireSiteBrowser', builtSb);
  assert.notStrictEqual(second, first);
  assert.strictEqual(win.FireSiteBrowser, second);
});

test('built FireSiteBrowser looks up BS at call time, matches members, and injects byte-identical PAGE_SCRIPT', async () => {
  const inspect = async file => {
    const raw = readSource(file);
    const win = {};
    const sandbox = makeSandbox({ window: win });
    // Load WITHOUT BS defined.
    vm.runInContext(raw, sandbox, { filename: path.basename(file) });
    const Ctor = vm.runInContext('FireSiteBrowser', sandbox);

    // Define BS only at call time.
    sandbox.BS = {
      Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
    };

    const actions = [];
    const core = {
      makeObject: async (name, opts) => ({ name, opts, On() {} }),
      destroyObject() {},
      bsComponent: (_, settings) => ({ settings, RunActions(j) { actions.push(JSON.parse(j)); } }),
      addComponent: async (g, c) => c
    };
    const inst = new Ctor(core, {
      parent: { name: 'mover' },
      position: new sandbox.BS.Vector3(1, 2, 3),
      onMessage() {},
      getVolume: () => 50
    });
    await inst.ready;
    inst.destroy();
    return {
      proto: Object.getOwnPropertyNames(Ctor.prototype).sort(),
      stat: Object.getOwnPropertyNames(Ctor).sort(),
      sites: JSON.parse(JSON.stringify(Ctor.sites())),
      width: Ctor.width(),
      height: Ctor.height(),
      pageScript: actions[0].actions[0].strParam1,
      checkScript: actions[0].actions[1].strParam1
    };
  };

  const orig = await inspect(ORIG_PATH);
  const built = await inspect(BUILT_PATH);
  assert.deepStrictEqual(built.proto, orig.proto);
  assert.deepStrictEqual(built.stat, orig.stat);
  assert.deepStrictEqual(built.sites, orig.sites);
  assert.strictEqual(built.width, orig.width);
  assert.strictEqual(built.height, orig.height);
  assert.strictEqual(built.pageScript, orig.pageScript, 'injected PAGE_SCRIPT must match character-for-character');
  assert.strictEqual(built.checkScript, orig.checkScript, 'injected volume check script must match character-for-character');
});

test('built site-browser.js does not clash with companion scripts and uses no newer syntax', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const mediaSourcesSrc = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'public', 'playlist-panel.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'public', 'core.js'), 'utf8')
    .replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');

  const win = { location: { search: '' } };
  const sb = makeSandbox({
    window: win,
    URL,
    URLSearchParams,
    TextEncoder,
    AbortController,
    Map,
    Set,
    Date,
    performance
  });
  vm.runInContext(commandsSrc, sb, { filename: 'commands.js' });
  vm.runInContext(mediaSourcesSrc, sb, { filename: 'media-sources.js' });
  vm.runInContext(coreSrc, sb, { filename: 'core.js' });
  vm.runInContext(panelSrc, sb, { filename: 'playlist-panel.js' });
  vm.runInContext(builtSrc, sb, { filename: 'site-browser.js' });
  assert.strictEqual(typeof win.FireSiteBrowser, 'function');

  const stripped = builtSrc
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
