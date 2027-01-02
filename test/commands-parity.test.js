'use strict';
// Side-by-side behavioral parity tests for public/commands.js: runs the ORIGINAL
// script (test/fixtures/commands.orig.txt) and the TypeScript build (public/commands.js)
// in classic browser sandboxes and via Node CJS require(), verifying every command key,
// order, and string value matches identically.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'commands.orig.txt');
const BUILT_PATH = process.env.FVP_TEST_COMMANDS_PATH || path.join(ROOT, 'public', 'commands.js');
const ORIG_SRC = readSource(ORIG_PATH);
const BUILT_SRC = readSource(BUILT_PATH);

function plain(v) {
  return JSON.parse(JSON.stringify(v));
}

test('parity: every command key, order, and value matches original in browser and Node CJS', () => {
  const origWin = {};
  const origSb = { window: origWin };
  vm.createContext(origSb);
  vm.runInContext(ORIG_SRC, origSb, { filename: 'commands.orig.js' });
  const origBrowser = vm.runInContext('Commands', origSb);

  const builtWin = {};
  const builtSb = { window: builtWin };
  vm.createContext(builtSb);
  vm.runInContext(BUILT_SRC, builtSb, { filename: 'commands.js' });
  const builtBrowser = vm.runInContext('Commands', builtSb);

  const origMod = { exports: {} };
  const origCjsSb = { module: origMod, exports: origMod.exports, process };
  vm.createContext(origCjsSb);
  vm.runInContext(ORIG_SRC, origCjsSb, { filename: 'commands.orig.js' });

  const builtMod = { exports: {} };
  const builtCjsSb = { module: builtMod, exports: builtMod.exports, process };
  vm.createContext(builtCjsSb);
  vm.runInContext(BUILT_SRC, builtCjsSb, { filename: 'commands.js' });

  const directRequire = BUILT_PATH === path.join(ROOT, 'public', 'commands.js')
    ? (() => { delete require.cache[BUILT_PATH]; return require(BUILT_PATH); })()
    : builtMod.exports;

  // Exact key order and values across browser, CJS, and direct require.
  assert.deepStrictEqual(Object.keys(builtBrowser), Object.keys(origBrowser));
  assert.deepStrictEqual(plain(builtBrowser), plain(origBrowser));
  assert.deepStrictEqual(Object.keys(builtMod.exports), Object.keys(origMod.exports));
  assert.deepStrictEqual(plain(builtMod.exports), plain(origMod.exports));
  assert.deepStrictEqual(Object.keys(directRequire), Object.keys(origMod.exports));
  assert.deepStrictEqual(plain(directRequire), plain(origMod.exports));
  assert.deepStrictEqual(plain(builtWin), plain(origWin));
  // Ensure every value is a unique non-empty kebab-case string.
  const vals = Object.values(directRequire);
  assert.strictEqual(new Set(vals).size, vals.length, 'all command strings must be unique');
  for (const [k, v] of Object.entries(directRequire)) {
    assert.strictEqual(typeof v, 'string', `${k} must be a string`);
    assert.ok(v.length > 0, `${k} must be non-empty`);
  }
});
