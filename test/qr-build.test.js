'use strict';
// Verifies the built public/qr.js matches a fresh build of src/qr/, keeps its build
// mark first (with typeof window guard), exposes `var FireQR` cleanly (reloadable, zero
// extra globals), exports via `module.exports` in Node without `window` using the exact
// `typeof module !== 'undefined' && module.exports` check, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'qr.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'qr.orig.txt');

test('committed public/qr.js matches a fresh build of src/qr/', async () => {
  const target = TARGETS.find(t => t.name === 'qr');
  assert.ok(target, 'qr target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/qr.js is out of date; run `npm run build`');
});

test('built qr.js keeps generated header, build mark first, exact globals, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/qr\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

  const events = [];
  const win = {};
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    enumerable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  const builtSb = { window: win };
  const beforeBuilt = new Set(Object.keys(builtSb));
  vm.createContext(builtSb);
  vm.runInContext(builtSrc, builtSb, { filename: 'qr.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !beforeBuilt.has(k)).sort();

  const origWin = {};
  const origSb = { window: origWin };
  const beforeOrig = new Set(Object.keys(origSb));
  vm.createContext(origSb);
  vm.runInContext(origSrc, origSb, { filename: 'qr.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !beforeOrig.has(k)).sort();

  assert.deepStrictEqual(events, ['FireVPlayer']);
  assert.strictEqual(win.FireVPlayer.builds.qr, '__FVP_BUILD__');
  assert.deepStrictEqual(addedBuilt, ['FireQR']);
  assert.deepStrictEqual(addedBuilt, addedOrig);
  assert.deepStrictEqual(Object.keys(vm.runInContext('FireQR', builtSb)), ['make']);

  // Reloading a second time works cleanly.
  const first = vm.runInContext('FireQR', builtSb);
  vm.runInContext(builtSrc, builtSb, { filename: 'qr.js' });
  const second = vm.runInContext('FireQR', builtSb);
  assert.notStrictEqual(second, first);
  assert.strictEqual(typeof second.make, 'function');
});

test('built qr.js exports via require without window using the exact module.exports check', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');

  delete require.cache[BUILT_PATH];
  const required = require(BUILT_PATH);
  assert.strictEqual(typeof required.make, 'function');
  assert.strictEqual(required.make('HTTPS://EXAMPLE.COM/P/ABC234').length, 25);

  // Sandbox with module.exports and NO process/window still exports (unlike commands/media-sources).
  const mod = { exports: {} };
  const sb = { module: mod };
  vm.createContext(sb);
  vm.runInContext(builtSrc, sb, { filename: 'qr.js' });
  assert.strictEqual(mod.exports, vm.runInContext('FireQR', sb));

  // Sandbox with falsy module.exports does not export.
  const modNull = { exports: null };
  const sbNull = { module: modNull };
  vm.createContext(sbNull);
  vm.runInContext(builtSrc, sbNull, { filename: 'qr.js' });
  assert.strictEqual(modNull.exports, null);
});

test('built qr.js uses no newer JavaScript syntax than original qr.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
