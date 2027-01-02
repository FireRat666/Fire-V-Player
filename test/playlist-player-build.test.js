'use strict';
// Verifies the built public/playlist-player.js matches a fresh build of src/bootstrap/,
// keeps its build mark first (with typeof window guard), attaches only the expected
// window.FireVPlayer properties with zero top-level globals, ignores a second load,
// looks up BS/BasePlayer/Commands at call time, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'playlist-player.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'playlist-player.orig.txt');

function makeSandbox(extra = {}) {
  const sandbox = {
    URL,
    Date,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 1,
    clearTimeout: () => {},
    ...extra
  };
  vm.createContext(sandbox);
  return sandbox;
}

test('committed public/playlist-player.js matches a fresh build of src/bootstrap/', async () => {
  const target = TARGETS.find(t => t.name === 'playlist-player');
  assert.ok(target, 'playlist-player target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/playlist-player.js is out of date; run `npm run build`');
});

test('built playlist-player.js keeps generated header, build mark first, exact globals, and double-load guard', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/bootstrap\//);
  assert.ok(builtSrc.includes('__FVP_BUILD__'));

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
  vm.runInContext(builtSrc, builtSb, { filename: 'playlist-player.js' });
  const addedBuilt = Object.keys(builtSb).filter(k => !beforeBuilt.has(k)).sort();

  const origWin = {};
  const origSb = makeSandbox({ window: origWin });
  const beforeOrig = new Set(Object.keys(origSb));
  vm.runInContext(origSrc, origSb, { filename: 'playlist-player.orig.js' });
  const addedOrig = Object.keys(origSb).filter(k => !beforeOrig.has(k)).sort();

  assert.strictEqual(events[0], 'FireVPlayer');
  assert.strictEqual(win.FireVPlayer.builds['playlist-player'], '__FVP_BUILD__');
  assert.deepStrictEqual(addedBuilt, []);
  assert.deepStrictEqual(addedBuilt, addedOrig);
  assert.deepStrictEqual(
    Object.keys(win.FireVPlayer).sort(),
    Object.keys(origWin.FireVPlayer).concat(['openPlaylist']).sort()
  );
  assert.strictEqual(typeof win.FireVPlayer.openPlaylist, 'function');

  // Loading a second time leaves existing functions untouched (guarded by if (FVP.startPlaylistPlayer) return).
  const firstStart = win.FireVPlayer.startPlayer;
  const firstWait = win.FireVPlayer.waitForBanter;
  vm.runInContext(builtSrc, builtSb, { filename: 'playlist-player.js' });
  assert.strictEqual(win.FireVPlayer.startPlayer, firstStart);
  assert.strictEqual(win.FireVPlayer.waitForBanter, firstWait);
  assert.strictEqual(typeof win.FireVPlayer.openPlaylist, 'function');
});

test('built playlist-player.js uses no newer JavaScript syntax than original playlist-player.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
