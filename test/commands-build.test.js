'use strict';
// Verifies the built public/commands.js matches a fresh build of src/commands/,
// keeps its build mark first (with typeof window guard), exposes `var Commands` cleanly
// (reloadable, zero extra globals), exports via `module.exports` in Node without `window`
// using the exact process.release check, does not clash with companion scripts, and uses
// pure ES5 syntax matching the original.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'commands.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'commands.orig.txt');

test('committed public/commands.js matches a fresh build of src/commands/', async () => {
  const target = TARGETS.find(t => t.name === 'commands');
  assert.ok(target, 'commands target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/commands.js is out of date; run `npm run build`');
});

test('built commands.js keeps generated header, build mark first, exact globals, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/commands\//);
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
  vm.runInContext(builtSrc, builtSb, { filename: 'commands.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !beforeBuilt.has(k)).sort();

  const origWin = {};
  const origSb = { window: origWin };
  const beforeOrig = new Set(Object.keys(origSb));
  vm.createContext(origSb);
  vm.runInContext(origSrc, origSb, { filename: 'commands.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !beforeOrig.has(k)).sort();

  assert.deepStrictEqual(events, ['FireVPlayer']);
  assert.strictEqual(win.FireVPlayer.builds.commands, '__FVP_BUILD__');
  assert.deepStrictEqual(addedBuilt, ['Commands']);
  assert.deepStrictEqual(addedBuilt, addedOrig);
  assert.deepStrictEqual(Object.keys(win).filter(k => k !== '_fvp').sort(), Object.keys(origWin).sort());

  // Reloading a second time works cleanly.
  const first = vm.runInContext('Commands', builtSb);
  vm.runInContext(builtSrc, builtSb, { filename: 'commands.js' });
  const second = vm.runInContext('Commands', builtSb);
  assert.notStrictEqual(second, first);
  assert.deepStrictEqual(Object.keys(second), Object.keys(first));
});

test('built commands.js exports via require without window and uses the exact process check', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');

  delete require.cache[BUILT_PATH];
  const required = require(BUILT_PATH);
  assert.strictEqual(required.INSTANCE, 'instance');
  assert.strictEqual(required.ADMIN_TAKE_OVER, 'admin-take-over');

  // Node and io.js export without window.
  for (const name of ['node', 'io.js']) {
    const mod = { exports: {} };
    const sb = { module: mod, process: { release: { name } } };
    vm.createContext(sb);
    vm.runInContext(builtSrc, sb, { filename: 'commands.js' });
    assert.strictEqual(mod.exports, vm.runInContext('Commands', sb));
  }

  // Missing process or non-node release name leaves module.exports untouched.
  for (const fakeProc of [undefined, { release: { name: 'browser' } }]) {
    const sentinel = { untouched: true };
    const mod = { exports: sentinel };
    const sb = { module: mod, process: fakeProc };
    vm.createContext(sb);
    vm.runInContext(builtSrc, sb, { filename: 'commands.js' });
    assert.strictEqual(mod.exports, sentinel);
  }
});

test('built commands.js uses pure ES5 syntax matching original commands.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
  assert.ok(!/\bconst\b/.test(stripped), 'must not emit const');
  assert.ok(!/\blet\b/.test(stripped), 'must not emit let');
  assert.ok(!/=>/.test(stripped), 'must not emit arrow functions');
  assert.ok(!/\bclass\b/.test(stripped), 'must not emit class');
  assert.ok(!/`/.test(stripped), 'must not emit template literals');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing');
});
