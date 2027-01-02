'use strict';
// Build verification and side-by-side behavioral parity tests for server/bilibili.js.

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

const REL = 'bilibili';

test('committed server/bilibili.js matches fresh build and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'bilibili target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BILIBILI_PATH');
  if (!process.env.FVP_TEST_BILIBILI_PATH) {
    assert.strictEqual(built, fresh, 'server/bilibili.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/bilibili.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/bilibili.js');
  assert.deepStrictEqual(builtMod.required, ['./cache.js', '../public/media-sources.js']);
});

test('parity: pageState and resolveLink across multi-part, hdslb https rewrite, caching, errors, and limits', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BILIBILI_PATH');

  function htmlWith(stateObj) {
    return `<html><script>window.__INITIAL_STATE__=${JSON.stringify(stateObj)};(function(){})();</script></html>`;
  }

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
      filename: path.join(ROOT, 'server', 'cache.js'),
      globals: { Date: clock.Date }
    }).exports;
    const fetchCalls = [];
    let responder;
    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, headers: init.headers, timeoutMs: init.signal && init.signal.timeoutMs });
      return await responder(url);
    };

    const { exports: bili } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { './cache.js': cacheMod },
      globals: { Date: clock.Date, fetch: fakeFetch, AbortSignal: { timeout: ms => ({ timeoutMs: ms }) } }
    });

    const out = {};
    // pageState edge cases
    out.stateValid = bili.pageState(htmlWith({ videoData: { bvid: 'BV1xx411c7mD' } }));
    out.stateNoStart = bili.pageState('<html>nothing</html>');
    out.stateNoEnd = bili.pageState('window.__INITIAL_STATE__={"a":1}');
    out.stateBadJson = bili.pageState('window.__INITIAL_STATE__={bad};(function');

    // Non-bilibili link
    try { await bili.resolveLink('https://example.com/v.mp4'); } catch (e) { out.notBili = e.message; }

    // Multi-part video: p=1, p=2 (cached!), missing p=3, http hdslb -> https
    responder = async () => ({
      ok: true,
      async text() {
        return htmlWith({
          videoData: {
            bvid: 'BV1xx411c7mD',
            title: 'My\n\tShow',
            pic: 'http://i0.hdslb.com/bfs/archive/pic.jpg',
            duration: 300,
            pages: [
              { page: 1, part: 'My Show', duration: 120.6 },
              { page: 2, part: 'Episode Two', duration: 180.2 }
            ]
          }
        });
      }
    });
    out.p1 = await bili.resolveLink('https://www.bilibili.com/video/BV1xx411c7mD/');
    out.p2 = await bili.resolveLink('https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
    try { await bili.resolveLink('https://www.bilibili.com/video/BV1xx411c7mD/?p=3'); } catch (e) { out.p3Err = e.message; }

    // Untrusted pic host dropped + fallback title + negative duration clamped to 0 + av->BV redirect link
    responder = async () => ({
      ok: true,
      async text() {
        return htmlWith({
          videoData: {
            bvid: 'BV1yy411c7mE',
            title: '   ',
            pic: 'https://evil.example/pic.jpg',
            duration: -10
          }
        });
      }
    });
    out.avResolved = await bili.resolveLink('https://www.bilibili.com/video/av170001/');

    // HTTP 502 error
    responder = async () => ({ ok: false, status: 502 });
    try { await bili.resolveLink('https://www.bilibili.com/video/BV1zz411c7mF/'); } catch (e) { out.httpErr = e.message; }

    // Missing videoData
    responder = async () => ({ ok: true, async text() { return htmlWith({}); } });
    try { await bili.resolveLink('https://www.bilibili.com/video/BV1aa411c7mG/'); } catch (e) { out.missingErr = e.message; }

    // Cache expiry after 6 hours
    clock.advance(6 * 60 * 60 * 1000);
    responder = async () => ({ ok: true, async text() { return htmlWith({ videoData: { bvid: 'BV1xx411c7mD', title: 'Fresh' } }); } });
    out.afterTtl = await bili.resolveLink('https://www.bilibili.com/video/BV1xx411c7mD/');

    return { out, fetchCalls };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.p1.mature, true);
  assert.strictEqual(b.out.p1.title, 'My Show');
  assert.strictEqual(b.out.p2.title, 'My Show (Episode Two)');
  assert.strictEqual(b.out.p1.thumbnail, 'https://i0.hdslb.com/bfs/archive/pic.jpg@320w_180h.jpg');
  assert.strictEqual(b.out.avResolved.thumbnail, '');
  assert.strictEqual(b.out.avResolved.duration, 0);
  assert.strictEqual(b.fetchCalls.length, 5);
});
