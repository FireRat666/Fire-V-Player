'use strict';
// Verifies the built public/yt-resolve.js matches a fresh build of src/youtube/,
// has no build mark, keeps its run-twice guard before anything else, adds only
// __fvpYtResolve and __fvpYtHello to window (zero extra globals), reads
// document.currentScript synchronously at load time, and uses pure ES5 syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'yt-resolve.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'yt-resolve.orig.txt');

test('committed public/yt-resolve.js matches a fresh build of src/youtube/', async () => {
  const target = TARGETS.find(t => t.name === 'yt-resolve');
  assert.ok(target, 'yt-resolve target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/yt-resolve.js is out of date; run `npm run build`');
});

test('built yt-resolve.js has generated header, no build mark, and adds only expected window globals', async () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/youtube\//);
  assert.ok(!builtSrc.includes('__FVP_BUILD__'), 'yt-resolve.js must not have a build mark');
  assert.ok(!builtSrc.includes('FireVPlayer'), 'yt-resolve.js must not touch FireVPlayer');

  const inspectGlobals = async (src, filename) => {
    const sent = [];
    const listeners = {};
    const win = {
      addEventListener(type, fn) { listeners[type] = fn; },
      O: { sendMessage(ch, json) { sent.push({ ch, msg: JSON.parse(json) }); } }
    };
    const winBefore = new Set(Object.keys(win));
    const sandbox = {
      window: win,
      document: { currentScript: { src: 'https://player.test/yt-resolve.js?v=14' }, cookie: '' },
      navigator: { userAgent: 'UA' },
      localStorage: { getItem: k => (k === 'fvpYtVisitor' ? 'VIS1' : null), setItem() {} },
      console: { log() {}, warn() {}, error() {} },
      setTimeout,
      clearTimeout,
      fetch: () => Promise.reject(new Error('unexpected fetch')),
      URL,
      TextEncoder,
      TextDecoder,
      AbortController,
      Date,
      Math,
      JSON,
      Promise
    };
    const sbBefore = new Set(Object.keys(sandbox));
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename });
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));
    return {
      winAdded: Object.keys(win).filter(k => !winBefore.has(k)).sort(),
      sbAdded: Object.keys(sandbox).filter(k => !sbBefore.has(k)).sort(),
      listenerTypes: Object.keys(listeners).sort(),
      helloType: typeof win.__fvpYtHello,
      readySent: sent.some(s => s.msg.type === 'ready' && s.msg.from === 'yt-resolve')
    };
  };

  const orig = await inspectGlobals(origSrc, 'yt-resolve.orig.js');
  const built = await inspectGlobals(builtSrc, 'yt-resolve.js');
  assert.deepStrictEqual(built.winAdded, ['__fvpYtHello', '__fvpYtResolve']);
  assert.deepStrictEqual(built.winAdded, orig.winAdded);
  assert.deepStrictEqual(built.sbAdded, [], 'yt-resolve.js must not add any global to globalThis');
  assert.deepStrictEqual(built.listenerTypes, orig.listenerTypes);
  assert.strictEqual(built.helloType, 'function');
  assert.strictEqual(built.readySent, true);
});

test('built yt-resolve.js guards against running twice before anything else', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');

  for (const [label, src] of [['orig', origSrc], ['built', builtSrc]]) {
    const touched = [];
    const win = {
      __fvpYtResolve: true,
      addEventListener(t) { touched.push('addEventListener:' + t); },
      O: { sendMessage() { touched.push('sendMessage'); } }
    };
    const doc = {};
    Object.defineProperty(doc, 'currentScript', {
      get() { touched.push('currentScript'); return null; }
    });
    const ls = {
      getItem(k) { touched.push('localStorage.getItem:' + k); return null; },
      setItem(k) { touched.push('localStorage.setItem:' + k); }
    };
    const sandbox = {
      window: win,
      document: doc,
      localStorage: ls,
      console: { log() { touched.push('console.log'); } },
      fetch() { touched.push('fetch'); },
      setTimeout() { touched.push('setTimeout'); return 1; }
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: label });
    assert.deepStrictEqual(touched, [], `${label}: second load must touch nothing`);
  }
});

test('built yt-resolve.js captures document.currentScript synchronously at load time', async () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const listeners = {};
  const appendedScripts = [];
  const doc = {
    currentScript: { src: 'https://cdn.example/sub/yt-resolve.js?v=14' },
    cookie: '',
    createElement(tag) {
      return { tag, src: '', remove() {} };
    },
    head: {
      appendChild(el) {
        appendedScripts.push(el);
        el.onerror();
      }
    }
  };
  const sent = [];
  const win = {
    addEventListener(t, fn) { listeners[t] = fn; },
    O: { sendMessage(_, json) { sent.push(JSON.parse(json)); } }
  };
  const sandbox = {
    window: win,
    document: doc,
    navigator: { userAgent: 'UA' },
    localStorage: { getItem: k => (k === 'fvpYtVisitor' ? 'VIS' : null), setItem() {} },
    console: { log() {} },
    setTimeout,
    clearTimeout,
    AbortController,
    URL,
    TextEncoder,
    TextDecoder,
    fetch: () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you\u2019re not a bot' }
      })
    })
  };
  vm.createContext(sandbox);
  vm.runInContext(builtSrc, sandbox, { filename: 'yt-resolve.js' });
  // Clear currentScript immediately after load, as browsers do once a script finishes evaluating.
  doc.currentScript = null;
  await new Promise(r => setImmediate(r));
  listeners.bsmessage({ detail: { message: JSON.stringify({ type: 'resolve', n: 1, id: 'dQw4w9WgXcQ', maxHeight: 1080, pot: true }) } });
  for (let i = 0; i < 50 && !sent.some(m => m.type === 'result'); i++) {
    await new Promise(r => setTimeout(r, 2));
  }
  assert.strictEqual(appendedScripts.length, 1);
  assert.strictEqual(appendedScripts[0].src, 'https://cdn.example/sub/yt-potoken.js?v=14');
});

test('built yt-resolve.js uses pure ES5 syntax matching original yt-resolve.js', () => {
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
