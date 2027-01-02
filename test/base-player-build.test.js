'use strict';
// Verifies the built public/base-player.js matches a fresh build of src/bootstrap/,
// keeps its build mark first (with typeof window guard), exposes `var BasePlayer` as an
// extendable class and the exact window.FireVPlayer helpers, reloads cleanly, does not
// clash with companion scripts, and uses no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const buildStamp = require('../server/build-stamp.js');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'base-player.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'base-player.orig.txt');

test('committed public/base-player.js matches a fresh build of src/bootstrap/', async () => {
  const target = TARGETS.find(t => t.name === 'base-player');
  assert.ok(target, 'base-player target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/base-player.js is out of date; run `npm run build`');
});

test('built base-player.js keeps generated header, build mark first, extendable BasePlayer class, and reloadability', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/bootstrap\//);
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
    const sb = {
      window: win,
      URL,
      Date,
      console: { log() {}, warn() {}, error() {} }
    };
    const before = new Set(Object.keys(sb));
    vm.createContext(sb);
    vm.runInContext(buildStamp.stamp(src, '2026-12-28 (abc1234)'), sb, { filename: 'base-player.js' });
    const added = Object.keys(sb).filter(k => !before.has(k)).sort();
    const BP = vm.runInContext('BasePlayer', sb);
    const Sub = vm.runInContext('class Sub extends BasePlayer { constructor(s) { super(s); this.sub = true; } }; Sub', sb);
    const inst = new Sub({ src: 'https://h/p.js' });
    return {
      events,
      added,
      fvpKeys: Object.keys(win.FireVPlayer).sort(),
      build: win.FireVPlayer.build,
      proto: Object.getOwnPropertyNames(BP.prototype).sort(),
      instKeys: Object.keys(new BP({ src: 'https://h/p.js' })).sort(),
      isInstance: inst instanceof BP,
      subFlag: inst.sub,
      sb,
      BP
    };
  };

  const orig = inspect(origSrc);
  const built = inspect(builtSrc);
  assert.deepStrictEqual(built.events, orig.events);
  assert.deepStrictEqual(built.added, ['BasePlayer']);
  assert.deepStrictEqual(built.added, orig.added);
  assert.deepStrictEqual(built.fvpKeys, orig.fvpKeys.concat(['openPlaylist', 'preloadScripts']).sort());
  assert.strictEqual(typeof built.sb.window.FireVPlayer.openPlaylist, 'function');
  assert.strictEqual(built.build, '2026-12-28 (abc1234)');
  assert.deepStrictEqual(built.proto, orig.proto);
  assert.deepStrictEqual(built.instKeys, orig.instKeys);
  assert.strictEqual(built.isInstance, true);
  assert.strictEqual(built.subFlag, true);

  // Reloading a second time works cleanly.
  vm.runInContext(builtSrc, built.sb, { filename: 'base-player.js' });
  const reloaded = vm.runInContext('BasePlayer', built.sb);
  assert.notStrictEqual(reloaded, built.BP);
  assert.strictEqual(typeof built.sb.window.FireVPlayer.openPlaylist, 'function');
});

test('built base-player.js does not clash with companion scripts and uses no newer syntax', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const ppSrc = fs.readFileSync(path.join(ROOT, 'public', 'playlist-player.js'), 'utf8');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const win = {};
  const sb = {
    window: win,
    URL,
    Date,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 1,
    clearTimeout: () => {}
  };
  vm.createContext(sb);
  vm.runInContext(ppSrc, sb, { filename: 'playlist-player.js' });
  vm.runInContext(builtSrc, sb, { filename: 'base-player.js' });
  vm.runInContext(commandsSrc, sb, { filename: 'commands.js' });
  assert.strictEqual(typeof vm.runInContext('BasePlayer', sb), 'function');
  assert.strictEqual(typeof win.FireVPlayer.startPlayer, 'function');
  assert.strictEqual(typeof win.FireVPlayer.loadOwnScript, 'function');

  const stripped = builtSrc
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
  assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), 'must not emit logical assignment operators');
});
