'use strict';
// Build verification and side-by-side behavioral parity tests for server/youtube/search.js.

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
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'youtube/search';

test('committed server/youtube/search.js matches fresh build, keeps lazy scraper require, and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'youtube/search target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SEARCH_PATH');
  if (!process.env.FVP_TEST_YT_SEARCH_PATH) {
    assert.strictEqual(built, fresh, 'server/youtube/search.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/youtube/search.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/youtube/search.js');
  // ./scraper.js must NOT be loaded at top level!
  assert.deepStrictEqual(builtMod.required, ['../cache.js']);
});

test('parity: parseVideoRenderer, directSearch pagination, searchVideos caching & fallback, and videoById', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SEARCH_PATH');

  function makeVideoRenderer(id, extra = {}) {
    return {
      videoRenderer: {
        videoId: id,
        title: { runs: [{ text: `Title ${id}` }] },
        lengthText: { simpleText: '3:45' },
        publishedTimeText: { simpleText: '1 week ago' },
        viewCountText: { simpleText: '12,345 views' },
        thumbnail: { thumbnails: [{ url: `https://t/${id}-s.jpg` }, { url: `https://t/${id}-h.jpg` }] },
        ownerText: {
          runs: [{
            text: 'Chan',
            navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: '/@chan' } } }
          }]
        },
        ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED' } }],
        descriptionSnippet: { runs: [{ text: 'desc' }] },
        ...extra
      }
    };
  }

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const fetchCalls = [];
    const scraperCalls = [];
    let fetchResponder;
    let scraperSearchResult = { videos: [{ id: 'fb000000001', title: 'Fallback' }] };
    let scraperVideoResult = { id: 'fb000000002', title: 'Fallback Video', duration: 90000 };

    class FakeScraper {
      async search(q) {
        scraperCalls.push(['search', q]);
        return scraperSearchResult;
      }
      async getVideoByUrl(url) {
        scraperCalls.push(['getVideoByUrl', url]);
        return scraperVideoResult;
      }
    }

    const fakeFetch = async (url, init) => {
      const parsedBody = JSON.parse(init.body);
      fetchCalls.push({
        url,
        method: init.method,
        timeoutMs: init.signal && init.signal.timeoutMs,
        headers: init.headers,
        body: parsedBody
      });
      return await fetchResponder(parsedBody);
    };

    const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
      filename: path.join(ROOT, 'server', 'cache.js'),
      globals: { Date: clock.Date }
    }).exports;

    const mod = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { '../cache.js': cacheMod, './scraper.js': FakeScraper },
      globals: {
        Date: clock.Date,
        console: logs.console,
        fetch: fakeFetch,
        AbortSignal: { timeout: ms => ({ timeoutMs: ms }) }
      }
    });
    const { searchVideos, videoById, parseVideoRenderer, directSearch } = mod.exports;
    const out = {};

    // 1. parseVideoRenderer edge cases
    out.parseNull = parseVideoRenderer(null);
    out.parseNoId = parseVideoRenderer({ title: 'x' });
    out.parseLiveLongByline = parseVideoRenderer({
      videoId: 'liv12345678',
      title: { simpleText: 'Live Stream' },
      lengthText: { simpleText: 'LIVE' },
      longBylineText: { runs: [{ text: 'LongOwner' }] },
      detailedMetadataSnippets: [{ snippetText: { runs: [{ text: 'Detailed' }] } }],
      badges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_LIVE_NOW' } }],
      ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED_ARTIST' } }]
    });
    out.parseSparse = parseVideoRenderer({ videoId: 'spr12345678' });

    // 2. directSearch pagination (2 pages max, dedup, slice to max, page-2 failure tolerance)
    let pageCalls = 0;
    fetchResponder = async body => {
      pageCalls++;
      if (body.continuation === 'tok-page-2') {
        return {
          ok: true,
          async json() {
            return {
              contents: [
                makeVideoRenderer('v0000000001'), // duplicate from page 1 -> deduped
                makeVideoRenderer('v0000000003'),
                makeVideoRenderer('v0000000004'),
                { continuationCommand: { token: 'tok-page-3-ignored' } }
              ]
            };
          }
        };
      }
      return {
        ok: true,
        async json() {
          return {
            contents: [
              makeVideoRenderer('v0000000001'),
              makeVideoRenderer('v0000000002'),
              { continuationCommand: { token: 'tok-page-2' } }
            ]
          };
        }
      };
    };
    out.directPaged = await directSearch('cats', { max: 3 });

    // Page 2 fails -> keeps page 1 results cleanly
    fetchResponder = async body => {
      if (body.continuation) return { ok: false, status: 503 };
      return {
        ok: true,
        async json() {
          return {
            contents: [makeVideoRenderer('p1only00001'), { continuationCommand: { token: 'tok-fail' } }]
          };
        }
      };
    };
    out.directPage2Fail = await directSearch('dogs', { max: 10 });

    // 3. searchVideos: empty term, direct + case-insensitive cache + TTL expiry + youtubei fallback + empty not cached
    out.searchBlank = await searchVideos('   ');

    fetchResponder = async () => ({
      ok: true,
      async json() { return { contents: [makeVideoRenderer('cached00001')] }; }
    });
    out.searchDirect = await searchVideos('  Lofi Beats  ');
    out.searchCached = await searchVideos('lofi beats');
    const requiredBeforeFallback = [...mod.required];

    // Expire cache (10 min), fail direct -> falls back to lazy scraper!
    clock.advance(10 * 60 * 1000);
    fetchResponder = async () => ({ ok: false, status: 500 });
    out.searchFallback = await searchVideos('lofi beats');
    const requiredAfterFallback = [...mod.required];

    // Both direct and fallback empty -> returns empty, does NOT cache!
    scraperSearchResult = { videos: [] };
    out.searchBothEmpty = await searchVideos('nothing-here');
    scraperSearchResult = { videos: [{ id: 'recovered01', title: 'Recovered' }] };
    out.searchAfterEmpty = await searchVideos('nothing-here');

    // 4. videoById: normal video, live video (duration 0 + live true), non-live duration 0 fallback
    fetchResponder = async body => {
      if (body.query === 'okvid000001') {
        return { ok: true, async json() { return { contents: [makeVideoRenderer('okvid000001')] }; } };
      }
      if (body.query === 'livev000001') {
        return {
          ok: true,
          async json() {
            return {
              contents: [makeVideoRenderer('livev000001', {
                lengthText: null,
                badges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_LIVE_NOW' } }]
              })]
            };
          }
        };
      }
      if (body.query === 'noleng00001') {
        return { ok: true, async json() { return { contents: [makeVideoRenderer('noleng00001', { lengthText: null })] }; } };
      }
      return { ok: true, async json() { return { contents: [] }; } };
    };
    out.byIdOk = await videoById('okvid000001');
    out.byIdOkCached = await videoById('okvid000001');
    out.byIdLive = await videoById('livev000001');
    out.byIdNoLenFallback = await videoById('noleng00001');

    return {
      out,
      requiredBeforeFallback,
      requiredAfterFallback,
      fetchCalls,
      scraperCalls,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.requiredBeforeFallback, ['../cache.js']);
  assert.deepStrictEqual(b.requiredAfterFallback, ['../cache.js', './scraper.js']);
  assert.strictEqual(b.out.directPaged.length, 3);
  assert.strictEqual(b.out.searchDirect.via, 'direct');
  assert.strictEqual(b.out.searchCached.via, 'cache');
  assert.strictEqual(b.out.searchFallback.via, 'youtubei');
  assert.strictEqual(b.out.byIdLive.live, true);
  assert.strictEqual(b.out.byIdNoLenFallback.id, 'fb000000002');
});
