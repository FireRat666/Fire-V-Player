'use strict';
// Verifies the built public/media-sources.js matches a fresh build of src/media-sources/,
// keeps its build mark first (with typeof window guard), exposes `var MediaSources` cleanly
// (reloadable, zero extra globals), exports via `module.exports` in Node without `window`
// using the exact process.release check, does not clash with companion scripts, and uses no
// newer JavaScript syntax than the original.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'media-sources.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'media-sources.orig.txt');

function makeSandbox(extra = {}) {
  const sandbox = {
    URL,
    URLSearchParams,
    console: { log() {}, warn() {}, error() {} },
    ...extra
  };
  vm.createContext(sandbox);
  return sandbox;
}

test('committed public/media-sources.js matches a fresh build of src/media-sources/', async () => {
  const target = TARGETS.find(t => t.name === 'media-sources');
  assert.ok(target, 'media-sources target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/media-sources.js is out of date; run `npm run build`');
});

test('built media-sources.js keeps generated header, build mark first, exact globals, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/media-sources\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

  // Verify build mark runs first on window before any global is defined.
  const events = [];
  const win = {};
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    enumerable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  const builtSb = makeSandbox({ window: win });
  const beforeBuilt = new Set(Object.keys(builtSb));
  vm.runInContext(builtSrc, builtSb, { filename: 'media-sources.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !beforeBuilt.has(k)).sort();

  const origWin = {};
  const origSb = makeSandbox({ window: origWin });
  const beforeOrig = new Set(Object.keys(origSb));
  vm.runInContext(origSrc, origSb, { filename: 'media-sources.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !beforeOrig.has(k)).sort();

  assert.deepStrictEqual(events, ['FireVPlayer']);
  assert.strictEqual(win.FireVPlayer.builds['media-sources'], '__FVP_BUILD__');
  assert.deepStrictEqual(addedBuilt, ['MediaSources']);
  assert.deepStrictEqual(addedBuilt, addedOrig);
  assert.deepStrictEqual(Object.keys(win).filter(k => k !== '_fvp').sort(), Object.keys(origWin).sort());

  // Exact exported keys and types match original.
  const origApi = vm.runInContext('MediaSources', origSb);
  const builtApi = vm.runInContext('MediaSources', builtSb);
  assert.deepStrictEqual(Object.keys(builtApi).sort(), Object.keys(origApi).sort());
  for (const k of Object.keys(origApi)) {
    assert.strictEqual(typeof builtApi[k], typeof origApi[k], `typeof MediaSources.${k}`);
  }

  // Reloading a second time works cleanly.
  vm.runInContext(builtSrc, builtSb, { filename: 'media-sources.js' });
  const reloadedApi = vm.runInContext('MediaSources', builtSb);
  assert.notStrictEqual(reloadedApi, builtApi);
  assert.deepStrictEqual(Object.keys(reloadedApi).sort(), Object.keys(origApi).sort());
});

test('built media-sources.js exports via require without window and skips module.exports in non-Node runtimes', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');

  // Direct Node require() works with no window global.
  delete require.cache[BUILT_PATH];
  const required = require(BUILT_PATH);
  assert.strictEqual(typeof required.detect, 'function');
  assert.strictEqual(typeof required.youtubeId, 'function');
  assert.strictEqual(required.detect('https://youtu.be/dQw4w9WgXcQ').type, 'youtube');

  // Sandbox with Node-like process and no window exports to module.exports.
  const modNode = { exports: {} };
  const sbNode = makeSandbox({ module: modNode, process: { release: { name: 'node' } } });
  vm.runInContext(builtSrc, sbNode, { filename: 'media-sources.js' });
  assert.strictEqual(modNode.exports, vm.runInContext('MediaSources', sbNode));

  // Sandbox with io.js process also exports (exact /node|io.js/ check).
  const modIo = { exports: {} };
  const sbIo = makeSandbox({ module: modIo, process: { release: { name: 'io.js' } } });
  vm.runInContext(builtSrc, sbIo, { filename: 'media-sources.js' });
  assert.strictEqual(modIo.exports, vm.runInContext('MediaSources', sbIo));

  // Sandbox with browser-like process (no release or non-node name) does NOT touch module.exports.
  for (const fakeProc of [undefined, {}, { release: { name: 'browser' } }]) {
    const sentinel = { untouched: true };
    const mod = { exports: sentinel };
    const sb = makeSandbox({ module: mod, process: fakeProc });
    vm.runInContext(builtSrc, sb, { filename: 'media-sources.js' });
    assert.strictEqual(mod.exports, sentinel);
  }
});

test('built media-sources.js does not clash with companion scripts and uses no newer syntax', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'public', 'core.js'), 'utf8')
    .replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');

  const win = { location: { search: '' } };
  const sb = makeSandbox({
    window: win,
    setTimeout,
    clearTimeout,
    performance,
    Date,
    Math,
    JSON,
    Promise,
    Map,
    Set,
    TextEncoder,
    AbortController
  });
  vm.runInContext(commandsSrc, sb, { filename: 'commands.js' });
  vm.runInContext(builtSrc, sb, { filename: 'media-sources.js' });
  vm.runInContext(coreSrc, sb, { filename: 'core.js' });
  assert.strictEqual(typeof vm.runInContext('MediaSources', sb).detect, 'function');

  // Syntax check: original uses ES2017 (no optional chaining, nullish coalescing, logical assignment).
  const stripped = builtSrc
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
