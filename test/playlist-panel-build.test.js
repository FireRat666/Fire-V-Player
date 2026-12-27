'use strict';
// Verifies the built public/playlist-panel.js matches a fresh build of src/playlist-panel/,
// preserves the build mark, classic-script globals, reload safety, and exact i18n string set.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'playlist-panel.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'playlist-panel.orig.txt');

function extractI18nStrings(source) {
  const scriptSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'translate-i18n.js'), 'utf8');
  const patched = scriptSrc.replace(/main\(\)\.catch[\s\S]*$/, 'module.exports = { trKeys, literals, isWords };');
  const sandbox = {
    require,
    process: { argv: [], env: {} },
    console,
    __dirname: path.join(ROOT, 'scripts'),
    module: { exports: {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(patched, sandbox);
  const { trKeys, literals, isWords } = sandbox.module.exports;
  const found = new Set();
  for (const text of trKeys(source)) found.add(text);
  for (let text of literals(source)) {
    text = text.replace(/^[^\p{L}\p{N}{]+?\s/u, '').trim();
    if (isWords(text)) found.add(text);
  }
  return [...found].sort();
}

test('committed public/playlist-panel.js matches a fresh build of src/playlist-panel/', async () => {
  const target = TARGETS.find(t => t.name === 'playlist-panel');
  assert.ok(target, 'playlist-panel target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/playlist-panel.js is out of date; run `npm run build`');
});

test('built playlist-panel.js keeps header comment, build mark, globals, and reloadability', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.match(src, /^\/\/ Generated from src\/playlist-panel\//);
  assert.ok(src.includes('__FVP_BUILD__'));

  const events = [];
  const window = {};
  Object.defineProperty(window, 'FireVPlayer', {
    configurable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  const sandbox = { window, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, performance };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'playlist-panel.js' });
  assert.strictEqual(events[0], 'FireVPlayer', 'build mark runs first');
  assert.strictEqual(window.FireVPlayer.builds['playlist-panel'], '__FVP_BUILD__');
  const firstClass = vm.runInContext('FirePlaylistPanel', sandbox);
  const firstAccents = vm.runInContext('ACCENTS', sandbox);
  assert.strictEqual(typeof firstClass, 'function');
  assert.strictEqual(window.FirePlaylistPanel, firstClass);
  assert.strictEqual(typeof firstAccents, 'object');
  assert.ok(firstAccents.teal && firstAccents.teal.bright);

  // Loading a second time on the same page must succeed without redeclaration errors.
  vm.runInContext(src, sandbox, { filename: 'playlist-panel.js' });
  const secondClass = vm.runInContext('FirePlaylistPanel', sandbox);
  assert.strictEqual(typeof secondClass, 'function');
  assert.strictEqual(window.FirePlaylistPanel, secondClass);
});

test('scripts/translate-i18n.js finds the exact same set of strings as in the original panel', () => {
  const origStrings = extractI18nStrings(fs.readFileSync(ORIG_PATH, 'utf8'));
  const builtStrings = extractI18nStrings(fs.readFileSync(BUILT_PATH, 'utf8'));
  assert.deepStrictEqual(builtStrings, origStrings);
});

test('built FirePlaylistPanel.prototype retains every method from the original class', () => {
  const getMethods = src => {
    const sandbox = { window: {} };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    return Object.getOwnPropertyNames(sandbox.FirePlaylistPanel.prototype).sort();
  };
  const origMethods = getMethods(fs.readFileSync(ORIG_PATH, 'utf8'));
  const builtMethods = getMethods(fs.readFileSync(BUILT_PATH, 'utf8'));
  assert.deepStrictEqual(builtMethods, origMethods);
});
