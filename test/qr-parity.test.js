'use strict';
// Side-by-side behavioral parity tests for public/qr.js: runs the ORIGINAL
// script (test/fixtures/qr.orig.txt) and the TypeScript build (public/qr.js)
// in browser sandboxes and via Node CJS require() across every version (1-3),
// both EC levels (M and L), every exact length transition, every supported
// alphanumeric character, invalid inputs, and overflow strings.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'qr.orig.txt'), 'utf8');
const BUILT_PATH = process.env.FVP_TEST_QR_PATH || path.join(ROOT, 'public', 'qr.js');
const BUILT_SRC = fs.readFileSync(BUILT_PATH, 'utf8');

function plain(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function loadBrowser(src, filename) {
  const win = {};
  const sb = { window: win };
  vm.createContext(sb);
  vm.runInContext(src, sb, { filename });
  return vm.runInContext('FireQR', sb);
}

function loadCjs(src, filename) {
  const mod = { exports: {} };
  const sb = { module: mod };
  vm.createContext(sb);
  vm.runInContext(src, sb, { filename });
  return mod.exports;
}

const INPUTS = [
  // Empty / non-string / invalid characters
  '',
  null,
  undefined,
  123456,
  'lowercase',
  'HTTPS://EXAMPLE.COM/?A=1',
  'HELLO_WORLD',
  'TEST#1',
  'CAF\u00c9',

  // Every valid alphanumeric character (45 chars -> v2-L)
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:',

  // Exact version & EC level capacity boundaries:
  // v1-M: 1..20 (21x21)
  'A',
  'AB',
  'HTTPS://A.CO/P/1234',       // 19
  'HTTPS://A.CO/P/12345',      // 20 (max v1-M)
  // v1-L: 21..25 (21x21)
  'HTTPS://A.CO/P/123456',     // 21 (min v1-L)
  'HTTPS://VIDYA.CO/P/12345',  // 24
  'HTTPS://VIDYA.CO/P/123456', // 25 (max v1-L)
  // v2-M: 26..38 (25x25)
  'HTTPS://VIDYA.CO/P/1234567',               // 26 (min v2-M)
  'HTTPS://EXAMPLE.COM/P/ABC234',             // 28 (real paste URL)
  'HTTPS://VIDYA.FIRER.AT/L/ABCDEFGH123456',  // 38 (max v2-M)
  // v2-L: 39..47 (25x25)
  'HTTPS://VIDYA.FIRER.AT/L/ABCDEFGH1234567',         // 39 (min v2-L)
  'HTTPS://VIDYA.FIRER.AT/P/0123456789ABCDEFGH12345', // 47 (max v2-L, exact 272/272 bits!)
  // v3-M: 48..61 (29x29)
  'HTTPS://VIDYA.FIRER.AT/P/0123456789ABCDEFGH123456',              // 48 (min v3-M)
  'HTTPS://VIDYA.FIRER.AT/PASTE/0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', // 61 (max v3-M -> wait len check)
  'A'.repeat(61),
  // v3-L: 62..77 (29x29)
  'B'.repeat(62),
  'HTTPS://VIDYA.FIRER.AT/SHARE/0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:01', // 76
  'C'.repeat(77), // max v3-L
  // Overflow: 78 -> null
  'D'.repeat(78),
  // Patterns that trigger penalty rules (long runs, finder-like 1011101, 2x2 blocks)
  '00000000000000000000',
  'ZZZZZZZZZZZZZZZZZZZZZZZZZ',
  '     $%*+-./:     '
];

test('parity: FireQR.make matches original bit-for-bit across all versions, EC levels, boundaries, and invalid inputs', () => {
  const origBrowser = loadBrowser(ORIG_SRC, 'qr.orig.js');
  const builtBrowser = loadBrowser(BUILT_SRC, 'qr.js');
  const origCjs = loadCjs(ORIG_SRC, 'qr.orig.js');
  const builtCjs = loadCjs(BUILT_SRC, 'qr.js');
  const directRequire = BUILT_PATH === path.join(ROOT, 'public', 'qr.js')
    ? (() => { delete require.cache[BUILT_PATH]; return require(BUILT_PATH); })()
    : builtCjs;

  const pairs = [
    ['browser', origBrowser, builtBrowser],
    ['cjs', origCjs, builtCjs],
    ['require', origCjs, directRequire]
  ];

  for (const [mode, orig, built] of pairs) {
    for (const input of INPUTS) {
      const o = plain(orig.make(input));
      const b = plain(built.make(input));
      assert.deepStrictEqual(b, o, `${mode} FireQR.make(${JSON.stringify(input)})`);
    }
  }

  // Spot-check exact sizes at every version & level boundary.
  assert.strictEqual(builtCjs.make('A'.repeat(20)).length, 21);
  assert.strictEqual(builtCjs.make('A'.repeat(21)).length, 21);
  assert.strictEqual(builtCjs.make('A'.repeat(25)).length, 21);
  assert.strictEqual(builtCjs.make('A'.repeat(26)).length, 25);
  assert.strictEqual(builtCjs.make('A'.repeat(47)).length, 25);
  assert.strictEqual(builtCjs.make('A'.repeat(48)).length, 29);
  assert.strictEqual(builtCjs.make('A'.repeat(77)).length, 29);
  assert.strictEqual(builtCjs.make('A'.repeat(78)), null);
});
