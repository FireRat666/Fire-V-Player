'use strict';
// Verifies the built public/i18n.js matches a fresh build of src/i18n/, keeps its build
// mark first (with typeof window guard), exposes exact globals (FVP_LANGUAGES, FVP_STRINGS,
// FvpI18n) with zero extras, preserves pre-existing FVP_STRINGS entries (both before first load
// and across reloads), works with every real public/i18n/*.js file, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'i18n.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'i18n.orig.txt');

test('committed public/i18n.js matches a fresh build of src/i18n/', async () => {
  const target = TARGETS.find(t => t.name === 'i18n');
  assert.ok(target, 'i18n target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/i18n.js is out of date; run `npm run build`');
});

test('built i18n.js keeps generated header, build mark first, exact globals, FVP_STRINGS preservation, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/i18n\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

  const inspect = src => {
    const events = [];
    const win = {};
    Object.defineProperty(win, 'FireVPlayer', {
      configurable: true,
      enumerable: true,
      get() { return this._fvp; },
      set(v) { events.push('FireVPlayer'); this._fvp = v; }
    });
    const sb = { window: win, Map, console: { warn() {} } };
    const before = new Set(Object.keys(sb));
    vm.createContext(sb);
    vm.runInContext(src, sb, { filename: 'i18n.js' });
    const added = Object.keys(sb).filter(k => !before.has(k)).sort();
    const Ctor = vm.runInContext('FvpI18n', sb);
    const inst = new Ctor(() => Promise.resolve());
    return {
      events,
      added,
      buildMark: win.FireVPlayer.builds.i18n,
      languages: JSON.parse(JSON.stringify(vm.runInContext('FVP_LANGUAGES', sb))),
      proto: Object.getOwnPropertyNames(Ctor.prototype).sort(),
      stat: Object.getOwnPropertyNames(Ctor).sort(),
      instKeys: Object.keys(inst).sort(),
      sb,
      Ctor
    };
  };

  const orig = inspect(origSrc);
  const built = inspect(builtSrc);
  assert.deepStrictEqual(built.events, orig.events);
  assert.strictEqual(built.buildMark, '__FVP_BUILD__');
  assert.deepStrictEqual(built.added, ['FVP_LANGUAGES', 'FVP_STRINGS', 'FvpI18n']);
  assert.deepStrictEqual(built.added, orig.added);
  assert.deepStrictEqual(built.languages, orig.languages);
  assert.deepStrictEqual(built.proto, orig.proto);
  assert.deepStrictEqual(built.stat, orig.stat);
  assert.deepStrictEqual(built.instKeys, orig.instKeys);

  // Pre-populated FVP_STRINGS (e.g. from public/i18n/de.js loading first) is preserved on load AND reload!
  const deSrc = fs.readFileSync(path.join(ROOT, 'public', 'i18n', 'de.js'), 'utf8');
  const preSb = { window: {}, Map };
  vm.createContext(preSb);
  vm.runInContext(deSrc, preSb, { filename: 'i18n/de.js' });
  const preRef = vm.runInContext('FVP_STRINGS', preSb);
  assert.ok(preRef.de && preRef.de.Add);
  vm.runInContext(builtSrc, preSb, { filename: 'i18n.js' });
  assert.strictEqual(vm.runInContext('FVP_STRINGS', preSb), preRef);
  assert.strictEqual(vm.runInContext('FVP_STRINGS.de.Add', preSb), preRef.de.Add);

  // Loading i18n.js a second time preserves FVP_STRINGS and cleanly redefines FvpI18n.
  const firstCtor = vm.runInContext('FvpI18n', preSb);
  vm.runInContext(builtSrc, preSb, { filename: 'i18n.js' });
  assert.strictEqual(vm.runInContext('FVP_STRINGS', preSb), preRef);
  assert.notStrictEqual(vm.runInContext('FvpI18n', preSb), firstCtor);
});

test('built i18n.js works with all language files and uses no newer JS syntax', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const sb = { window: {}, Map };
  vm.createContext(sb);
  vm.runInContext(builtSrc, sb, { filename: 'i18n.js' });
  for (const code of ['ja', 'zh', 'fr', 'de', 'es', 'pt']) {
    const langSrc = fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${code}.js`), 'utf8');
    vm.runInContext(langSrc, sb, { filename: `i18n/${code}.js` });
    assert.strictEqual(typeof vm.runInContext(`FVP_STRINGS[${JSON.stringify(code)}]`, sb), 'object');
  }

  const stripped = builtSrc
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
