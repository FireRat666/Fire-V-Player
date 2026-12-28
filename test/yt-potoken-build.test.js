'use strict';
// Verifies the built public/yt-potoken.js matches a fresh build of src/youtube/,
// has no build mark, exports exact UMD API (module.exports in Node, self/this.FvpPoTokens
// in browsers) with zero extra globals, reloads cleanly, and uses pure ES5 syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'yt-potoken.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'yt-potoken.orig.txt');

test('committed public/yt-potoken.js matches a fresh build of src/youtube/', async () => {
  const target = TARGETS.find(t => t.name === 'yt-potoken');
  assert.ok(target, 'yt-potoken target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/yt-potoken.js is out of date; run `npm run build`');
});

test('built yt-potoken.js has generated header, no build mark, exact UMD exports, and zero extra globals', () => {
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origSrc = fs.readFileSync(ORIG_PATH, 'utf8');
  assert.match(builtSrc, /^\/\/ Generated from src\/youtube\//);
  assert.ok(!builtSrc.includes('__FVP_BUILD__'), 'yt-potoken.js must not have a build mark');
  assert.ok(!builtSrc.includes('FireVPlayer'), 'yt-potoken.js must not touch FireVPlayer');

  const inspect = (src, mode) => {
    if (mode === 'cjs') {
      const mod = { exports: {} };
      const sandbox = { module: mod, exports: mod.exports };
      const before = new Set(Object.keys(sandbox));
      vm.createContext(sandbox);
      vm.runInContext(src, sandbox);
      return {
        apiKeys: Object.keys(mod.exports).sort(),
        sbAdded: Object.keys(sandbox).filter(k => !before.has(k)).sort()
      };
    }
    if (mode === 'self') {
      const selfObj = {};
      const sandbox = { self: selfObj };
      const before = new Set(Object.keys(sandbox));
      vm.createContext(sandbox);
      vm.runInContext(src, sandbox);
      // Load a second time to verify clean reloadability.
      const first = selfObj.FvpPoTokens;
      vm.runInContext(src, sandbox);
      assert.notStrictEqual(selfObj.FvpPoTokens, first);
      return {
        apiKeys: Object.keys(selfObj.FvpPoTokens).sort(),
        selfAdded: Object.keys(selfObj).sort(),
        sbAdded: Object.keys(sandbox).filter(k => !before.has(k)).sort()
      };
    }
    // Bare global `this` with neither module nor self
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    return {
      apiKeys: Object.keys(sandbox.FvpPoTokens).sort(),
      sbAdded: Object.keys(sandbox).sort()
    };
  };

  for (const mode of ['cjs', 'self', 'bare']) {
    const orig = inspect(origSrc, mode);
    const built = inspect(builtSrc, mode);
    assert.deepStrictEqual(built, orig, `mode=${mode}`);
    assert.deepStrictEqual(built.apiKeys, ['b64ToBytes', 'bytesToB64url', 'create']);
  }
});

test('built yt-potoken.js uses pure ES5 syntax matching original yt-potoken.js', () => {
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
