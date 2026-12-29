'use strict';
// Build verification and side-by-side behavioral parity tests for server/cache.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock
} = require('./server-harness.js');

const REL = 'cache';

test('committed server/cache.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'cache target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_CACHE_PATH');
  if (!process.env.FVP_TEST_CACHE_PATH) {
    assert.strictEqual(built, fresh, 'server/cache.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/cache.ts by `npm run build`.'), 'missing generated header');

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/cache.js');

  // Also loads directly via Node require().
  const directPath = path.join(ROOT, 'server', 'cache.js');
  delete require.cache[directPath];
  const required = require(directPath);
  assert.strictEqual(typeof required.TtlCache, 'function');
  assert.strictEqual(new required.TtlCache().maxEntries, 500);
});

test('parity: TtlCache get/set/delete, TTL expiry boundaries, LRU eviction, and falsy values', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_CACHE_PATH');

  function runScenario(source) {
    const clock = createFakeClock(10_000);
    const { exports: { TtlCache } } = loadCjsModule(source, {
      filename: virtualFilename,
      globals: { Date: clock.Date }
    });
    const out = {};

    // Default maxEntries = 500
    const def = new TtlCache();
    out.defaultMax = def.maxEntries;
    for (let i = 0; i < 501; i++) def.set(`k${i}`, i, 1000);
    out.defaultCapSize = def.map.size;
    out.defaultEvicted0 = def.get('k0');
    out.defaultKept1 = def.get('k1');
    out.defaultKept500 = def.get('k500');

    // TTL exact boundary: expires <= Date.now()
    const c = new TtlCache({ maxEntries: 2 });
    out.setReturn = c.set('a', 'val-a', 100);
    clock.advance(99);
    out.at99 = c.get('a');
    out.sizeAt99 = c.map.size;
    clock.advance(1); // now === expires
    out.at100 = c.get('a');
    out.sizeAt100 = c.map.size;

    // LRU refresh on get() and set()
    c.set('x', 1, 1000);
    c.set('y', 2, 1000);
    // Touch 'x' so 'y' becomes LRU
    out.touchX = c.get('x');
    c.set('z', 3, 1000);
    out.afterEvictKeys = [...c.map.keys()];
    out.yGone = c.get('y');

    // Overwriting existing key updates recency and value
    c.set('x', 10, 1000);
    c.set('w', 4, 1000);
    out.afterOverwriteKeys = [...c.map.keys()];

    // Falsy values (0, '', false, null) are cached and returned
    const falsy = new TtlCache({ maxEntries: 10 });
    falsy.set('zero', 0, 500);
    falsy.set('empty', '', 500);
    falsy.set('bool', false, 500);
    falsy.set('nil', null, 500);
    out.falsy = [falsy.get('zero'), falsy.get('empty'), falsy.get('bool'), falsy.get('nil')];

    // delete() present and missing
    falsy.delete('zero');
    falsy.delete('missing');
    out.afterDelete = [falsy.get('zero'), falsy.map.size];

    // maxEntries = 0 evicts immediately
    const zeroCap = new TtlCache({ maxEntries: 0 });
    out.zeroCapReturn = zeroCap.set('only', 'v', 1000);
    out.zeroCapSize = zeroCap.map.size;

    return out;
  }

  assert.deepStrictEqual(runScenario(built), runScenario(orig));
});

test('parity: TtlCache.remember dedupes in-flight calls, refreshes TTL after resolve, and clears failures', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_CACHE_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(50_000);
    const { exports: { TtlCache } } = loadCjsModule(source, {
      filename: virtualFilename,
      globals: { Date: clock.Date }
    });
    const cache = new TtlCache({ maxEntries: 5 });
    const events = [];

    // 1. Concurrent calls share a single producer invocation
    let resolveFirst;
    const p1 = cache.remember('shared', 100, () => {
      events.push('produce-shared');
      return new Promise(r => { resolveFirst = r; });
    });
    const p2 = cache.remember('shared', 100, () => {
      events.push('should-not-run');
      return Promise.resolve('wrong');
    });
    await Promise.resolve();
    // Advance 60ms while in-flight, then resolve: TTL should refresh from resolution time (+100ms)
    clock.advance(60);
    resolveFirst('ok-val');
    const [r1, r2] = await Promise.all([p1, p2]);

    clock.advance(99); // 159ms from start, 99ms from resolve -> still cached!
    const r3 = await cache.remember('shared', 100, () => {
      events.push('should-not-run-at-99');
      return 'refreshed';
    });
    clock.advance(1); // 100ms from resolve -> expired!
    const r4 = await cache.remember('shared', 100, () => {
      events.push('produce-shared-2');
      return 'fresh-2';
    });

    // 2. Async rejection deletes entry and next caller retries
    let rejectFail;
    const f1 = cache.remember('fail', 500, () => {
      events.push('produce-fail-1');
      return new Promise((_, rej) => { rejectFail = rej; });
    });
    const f2 = cache.remember('fail', 500, () => {
      events.push('should-not-run-fail');
      return 'nope';
    });
    await Promise.resolve();
    rejectFail(new Error('upstream-down'));
    const failResults = await Promise.allSettled([f1, f2]);
    const sizeAfterFail = cache.map.has('fail');
    const recovered = await cache.remember('fail', 500, () => {
      events.push('produce-fail-2');
      return 'recovered';
    });

    // 3. Synchronous throw inside producer is caught via Promise.resolve().then(producer)
    let syncErr = null;
    try {
      await cache.remember('sync-throw', 500, () => {
        events.push('produce-sync-throw');
        throw new Error('sync-boom');
      });
    } catch (e) {
      syncErr = e.message;
    }
    const syncStillPresent = cache.map.has('sync-throw');

    // 4. Falsy resolved values (0, false, null) are cached; undefined is not treated as hit
    const zero1 = await cache.remember('zero', 500, () => { events.push('produce-zero'); return 0; });
    const zero2 = await cache.remember('zero', 500, () => { events.push('produce-zero-2'); return 99; });
    const undef1 = await cache.remember('undef', 500, () => { events.push('produce-undef-1'); return undefined; });
    const undef2 = await cache.remember('undef', 500, () => { events.push('produce-undef-2'); return 'defined-now'; });

    return {
      events,
      r1, r2, r3, r4,
      failMessages: failResults.map(r => r.status === 'rejected' ? r.reason.message : r.value),
      sizeAfterFail,
      recovered,
      syncErr,
      syncStillPresent,
      zero1, zero2, undef1, undef2
    };
  }

  assert.deepStrictEqual(await runScenario(built), await runScenario(orig));
});
