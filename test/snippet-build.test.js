'use strict';
// Verifies the built public/snippet.js matches a fresh build of src/bootstrap/,
// has NO build mark, adds zero globals, captures document.currentScript synchronously
// at load time (never after DOMContentLoaded or await), and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'snippet.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'snippet.orig.txt');

test('committed public/snippet.js matches a fresh build of src/bootstrap/', async () => {
  const target = TARGETS.find(t => t.name === 'snippet');
  assert.ok(target, 'snippet target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/snippet.js is out of date; run `npm run build`');
});

test('built snippet.js has generated header, no build mark, zero globals, and synchronous currentScript capture', async () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/bootstrap\//);
  assert.ok(!builtSrc.includes('__FVP_BUILD__'), 'snippet.js must NOT have a build mark');

  const runCapture = async src => {
    let domReadyCb = null;
    const started = [];
    const snippetEl = {
      getAttribute: k => ({ name: 'Fire-V-Player' }[k] || null)
    };
    const doc = {
      readyState: 'loading',
      currentScript: { src: 'https://custom.origin/snippet.js' },
      querySelectorAll: sel => (sel === 'bs-snippet' ? [snippetEl] : []),
      addEventListener(type, fn) { if (type === 'DOMContentLoaded') domReadyCb = fn; }
    };
    const win = {
      FireVPlayer: {
        startPlayer(source, mode) { started.push({ src: source.src, mode }); }
      }
    };
    const sb = {
      window: win,
      document: doc,
      location: { href: 'https://world.example/', search: '' },
      URL,
      URLSearchParams,
      Date,
      console: { log() {}, warn() {}, error() {} }
    };
    const before = new Set(Object.keys(sb));
    vm.createContext(sb);
    vm.runInContext(src, sb, { filename: 'snippet.js' });
    const added = Object.keys(sb).filter(k => !before.has(k));
    // Clear document.currentScript BEFORE DOMContentLoaded fires to prove synchronous capture!
    doc.currentScript = null;
    await domReadyCb();
    return { added, started, hasBuilds: !!win.FireVPlayer.builds };
  };

  const orig = await runCapture(origSrc);
  const built = await runCapture(builtSrc);
  assert.deepStrictEqual(built, orig);
  assert.deepStrictEqual(built.added, []);
  assert.strictEqual(built.hasBuilds, false);
  assert.deepStrictEqual(built.started, [{ src: 'https://custom.origin/playlist.js', mode: 'playlist' }]);
});

test('built snippet.js uses no newer JavaScript syntax than original snippet.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
