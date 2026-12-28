'use strict';
// Verifies the built public/tubi-resolve.js matches a fresh build of src/tubi/,
// has no build mark, keeps its run-twice guard before anything else, adds only
// window.__fvpTubiResolve (zero extra globals), and uses pure ES5 syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'tubi-resolve.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'tubi-resolve.orig.txt');

test('committed public/tubi-resolve.js matches a fresh build of src/tubi/', async () => {
  const target = TARGETS.find(t => t.name === 'tubi-resolve');
  assert.ok(target, 'tubi-resolve target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/tubi-resolve.js is out of date; run `npm run build`');
});

test('built tubi-resolve.js has generated header, no build mark, exact load order, and adds only __fvpTubiResolve', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/tubi\//);
  assert.ok(!builtSrc.includes('__FVP_BUILD__'), 'tubi-resolve.js must not have a build mark');
  assert.ok(!builtSrc.includes('FireVPlayer'), 'tubi-resolve.js must not touch FireVPlayer');

  const inspect = (src, filename) => {
    const sent = [];
    const listeners = {};
    const win = {
      addEventListener(type, fn) { listeners[type] = fn; },
      O: { sendMessage(ch, json) { sent.push({ ch, msg: JSON.parse(json) }); } }
    };
    const winBefore = new Set(Object.keys(win));
    const sandbox = {
      window: win,
      document: { createElement: () => ({}), body: { appendChild() {} } },
      console: { log() {} },
      setTimeout,
      clearTimeout,
      Date,
      Math,
      JSON,
      Promise
    };
    const sbBefore = new Set(Object.keys(sandbox));
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename });
    return {
      winAdded: Object.keys(win).filter(k => !winBefore.has(k)).sort(),
      sbAdded: Object.keys(sandbox).filter(k => !sbBefore.has(k)).sort(),
      listenerTypes: Object.keys(listeners).sort(),
      sent
    };
  };

  const orig = inspect(origSrc, 'tubi-resolve.orig.js');
  const built = inspect(builtSrc, 'tubi-resolve.js');
  assert.deepStrictEqual(built.winAdded, ['__fvpTubiResolve']);
  assert.deepStrictEqual(built.winAdded, orig.winAdded);
  assert.deepStrictEqual(built.sbAdded, [], 'tubi-resolve.js must not add any global to globalThis');
  assert.deepStrictEqual(built.listenerTypes, orig.listenerTypes);
  assert.deepStrictEqual(built.sent, orig.sent);
  assert.deepStrictEqual(built.sent.map(s => s.msg.type), ['ready', 'log']);
});

test('built tubi-resolve.js guards against running twice before anything else', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');

  for (const [label, src] of [['orig', origSrc], ['built', builtSrc]]) {
    const touched = [];
    const win = {
      __fvpTubiResolve: true,
      addEventListener(t) { touched.push('addEventListener:' + t); },
      O: { sendMessage() { touched.push('sendMessage'); } }
    };
    const sandbox = {
      window: win,
      document: { createElement() { touched.push('createElement'); } },
      console: { log() { touched.push('console.log'); } },
      fetch() { touched.push('fetch'); },
      setTimeout() { touched.push('setTimeout'); return 1; }
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: label });
    assert.deepStrictEqual(touched, [], `${label}: second load must touch nothing`);
  }
});

test('built tubi-resolve.js uses pure ES5 syntax matching original tubi-resolve.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""')
    .replace(/\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n])+\/[gimsuy]*/g, '/r/');
  assert.ok(!/\bconst\b/.test(stripped), 'must not emit const');
  assert.ok(!/\blet\b/.test(stripped), 'must not emit let');
  assert.ok(!/=>/.test(stripped), 'must not emit arrow functions');
  assert.ok(!/\bclass\b/.test(stripped), 'must not emit class');
  assert.ok(!/\basync\b/.test(stripped), 'must not emit async');
  assert.ok(!/\bawait\b/.test(stripped), 'must not emit await');
  assert.ok(!/`/.test(stripped), 'must not emit template literals');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing');
  assert.ok(!/\.\.\./.test(stripped), 'must not emit spread/rest');
});
