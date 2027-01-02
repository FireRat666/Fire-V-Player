'use strict';
// Build verification and side-by-side behavioral parity tests for server/streaming.js.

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

const REL = 'streaming';

function tubiHtml(data, queryState) {
  let html = `<html><head><title>Tubi</title></head><body><script>window.__data=${data};</script>`;
  if (queryState !== undefined) {
    html += `<script>window.__REACT_QUERY_STATE__=${queryState};</script>`;
  }
  return html + '</body></html>';
}

function makeFakeRes({ ok = true, status = 200, url = '', headers = {}, text = '', json = null, chunks = null }) {
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers)) lowerHeaders[k.toLowerCase()] = v;
  let cancelled = false;
  return {
    ok,
    status,
    url,
    headers: { get: name => lowerHeaders[String(name).toLowerCase()] || null },
    async text() { return text; },
    async json() { return json; },
    body: chunks ? {
      getReader() {
        let i = 0;
        return {
          async read() {
            if (cancelled || i >= chunks.length) return { done: true, value: undefined };
            return { done: false, value: chunks[i++] };
          },
          async cancel() { cancelled = true; }
        };
      }
    } : null,
    wasCancelled: () => cancelled
  };
}

function makeStreamingEnv(source, { clock, logs, fakeFetch }) {
  const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
    filename: path.join(ROOT, 'server', 'cache.js'),
    globals: { Date: clock.Date }
  }).exports;
  const virtualFilename = path.join(ROOT, 'server', 'streaming.js');
  const mod = loadCjsModule(source, {
    filename: virtualFilename,
    mocks: { './cache.js': cacheMod },
    globals: {
      Date: clock.Date,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      console: logs.console,
      fetch: fakeFetch,
      AbortSignal: { timeout: ms => ({ timeoutMs: ms }) }
    }
  });
  return mod.exports;
}

test('committed server/streaming.js matches fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'streaming target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_STREAMING_PATH');
  if (!process.env.FVP_TEST_STREAMING_PATH) {
    assert.strictEqual(built, fresh, 'server/streaming.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/streaming.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/streaming.js');
  assert.deepStrictEqual(builtMod.required, ['./cache.js', '../public/media-sources.js']);
});

test('parity: parseTubiData, listSource, and tubiPictureFile security and size limits', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_STREAMING_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const fetchCalls = [];
    const cancelledFlags = [];
    let picCount = 0;

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, headers: init.headers, timeoutMs: init.signal && init.signal.timeoutMs });
      if (url.includes('404.jpg')) return makeFakeRes({ ok: false, status: 404 });
      if (url.includes('webp.img')) return makeFakeRes({ ok: true, status: 200, headers: { 'content-type': 'image/webp' }, chunks: [Buffer.from('webp')] });
      if (url.includes('noct.img')) return makeFakeRes({ ok: true, status: 200, headers: {}, chunks: [Buffer.from('x')] });
      if (url.includes('exact3mb.jpg')) {
        const half = Buffer.alloc(1.5 * 1024 * 1024, 0x41);
        return makeFakeRes({ ok: true, status: 200, headers: { 'content-type': 'image/jpeg; charset=binary' }, chunks: [half, half] });
      }
      if (url.includes('over3mb.png')) {
        const c1 = Buffer.alloc(2 * 1024 * 1024, 0x42);
        const c2 = Buffer.alloc(1 * 1024 * 1024 + 1, 0x43);
        const res = makeFakeRes({ ok: true, status: 200, headers: { 'content-type': 'image/png' }, chunks: [c1, c2] });
        cancelledFlags.push(res.wasCancelled);
        return res;
      }
      picCount++;
      return makeFakeRes({ ok: true, status: 200, headers: { 'content-type': 'image/png' }, chunks: [Buffer.from(`img-${picCount}`)] });
    };

    const st = makeStreamingEnv(source, { clock, logs, fakeFetch });

    // parseTubiData
    const parsedOk = st.parseTubiData('<script>window.__data={"a":undefined,"b":[1,{"c":undefined}]}; </script>');
    let parseMissingErr = null;
    try { st.parseTubiData('<html>no data</html>'); } catch (e) { parseMissingErr = e.message; }

    // listSource
    const listSources = [
      'https://tubitv.com/category/sci_fi',
      'https://www.tubitv.com/category/bad!slug',
      'https://tubitv.com/series/300001/my-show',
      'https://www.tubitv.com/series/300001/my-show/season-2',
      'https://tubitv.com/series/notdigits',
      'https://plus.nasa.gov/video_series/apollo-era/',
      'https://plus.nasa.gov/video_series/BAD_UPPER',
      'https://example.com/category/foo'
    ].map(u => st.listSource(new URL(u)));

    // tubiPictureFile URL validation (including exact 400 vs 401 char boundary)
    const exact400 = `https://canvas-lb.tubitv.com/${'a'.repeat(396)}.jpg`;
    const over400 = `https://canvas-lb.tubitv.com/${'a'.repeat(397)}.jpg`;
    const picResults = {};
    const tryPic = async u => {
      try {
        const r = await st.tubiPictureFile(u);
        return { ok: true, type: r.type, len: r.body.length, text: r.body.length < 32 ? r.body.toString() : null };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    };
    picResults.empty = await tryPic('');
    picResults.http = await tryPic('http://canvas-lb.tubitv.com/a.jpg');
    picResults.evilHost = await tryPic('https://canvas-lb.tubitv.com.evil.com/a.jpg');
    picResults.withQuery = await tryPic('https://canvas-lb.tubitv.com/a.jpg?x=1');
    picResults.over400 = await tryPic(over400);
    picResults.exact400First = await tryPic(exact400);
    picResults.exact400Cached = await tryPic(exact400);
    clock.advance(3 * 60 * 60 * 1000);
    picResults.exact400Expired = await tryPic(exact400);
    picResults.http404 = await tryPic('https://canvas-lb.tubitv.com/404.jpg');
    picResults.webp = await tryPic('https://canvas-lb.tubitv.com/webp.img');
    picResults.noct = await tryPic('https://canvas-lb.tubitv.com/noct.img');
    picResults.exact3mb = await tryPic('https://canvas-lb.tubitv.com/exact3mb.jpg');
    picResults.over3mb = await tryPic('https://canvas-lb.tubitv.com/over3mb.png');

    return {
      parsedOk,
      parseMissingErr,
      listSources,
      picResults,
      cancelled: cancelledFlags.map(fn => fn()),
      fetchCalls,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.picResults.over400.ok, false);
  assert.strictEqual(b.picResults.exact400First.text, 'img-1');
  assert.strictEqual(b.picResults.exact400Cached.text, 'img-1');
  assert.strictEqual(b.picResults.exact400Expired.text, 'img-2');
  assert.strictEqual(b.picResults.exact3mb.ok, true);
  assert.strictEqual(b.picResults.exact3mb.len, 3 * 1024 * 1024);
  assert.strictEqual(b.picResults.over3mb.error, 'That picture is too big.');
  assert.deepStrictEqual(b.cancelled, [true]);
});

test('parity: Tubi movies, episodes, streams, maturity, geo-blocks, and series (including partial, deadline, MAX_EPISODES)', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_STREAMING_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const fetchCalls = [];
    let slowResolvers = [];

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init.signal && init.signal.timeoutMs });

      // Movies
      if (url === 'https://tubitv.com/movies/101') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            video: {
              byId: {
                101: {
                  id: '101',
                  type: 'v',
                  title: '  Space\tMovie  ',
                  year: 2021,
                  duration: 5400.4,
                  description: 'A cool movie',
                  thumbnails: ['//canvas-lb.tubitv.com/m101.jpg'],
                  ratings: [{ value: 'PG-13' }],
                  video_resources: [
                    { type: 'hlsv6_widevine', codec: 'H264', manifest: { url: 'https://cdn.tubi/drm.m3u8' } },
                    { type: 'hlsv6', codec: 'H265', manifest: { url: 'https://cdn.tubi/hevc.m3u8' } },
                    { type: 'hlsv6', codec: 'H264', license_server: 'https://lic', manifest: { url: 'https://cdn.tubi/lic.m3u8' } },
                    { type: 'hlsv3', codec: 'avc1', manifest: { url: 'https://cdn.tubi/avc.m3u8' } }
                  ]
                }
              }
            }
          }))
        });
      }
      if (url === 'https://tubitv.com/movies/102') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            video: {
              byId: {
                102: {
                  id: '102',
                  title: 'Login Only',
                  needs_login: true,
                  ratings: [{ value: 'PG' }],
                  video_resources: []
                }
              }
            }
          }))
        });
      }
      if (url === 'https://tubitv.com/movies/103') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            video: {
              byId: {
                103: {
                  id: '103',
                  title: 'DRM Only',
                  ratings: [{ value: 'R' }],
                  video_resources: [{ type: 'hlsv6_fairplay', manifest: { url: 'https://cdn.tubi/fp.m3u8' } }]
                }
              }
            }
          }))
        });
      }
      if (url === 'https://tubitv.com/movies/404') {
        return makeFakeRes({ ok: false, status: 404, url });
      }
      if (url === 'https://tubitv.com/movies/geo') {
        return makeFakeRes({
          url: 'https://tubitv.com/unavailable',
          text: '<html><head><title>Blocked</title></head><body><script>ignore()</script><p>Sorry, Tubi is not available in your country.</p></body></html>'
        });
      }
      if (url === 'https://tubitv.com/movies/weird') {
        return makeFakeRes({
          url,
          text: '<html><head><title>Challenge</title></head><body>Please verify browser.</body></html>'
        });
      }

      // Episode whose series fails to load (tests mature fail-safe on streamFor vs deleted on resolveLink)
      if (url === 'https://tubitv.com/tv-shows/201') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            video: {
              byId: {
                201: {
                  id: '201',
                  title: 'Pilot',
                  duration: 1800,
                  series_id: '0999',
                  ratings: [{ value: 'TV-PG' }],
                  video_resources: [{ type: 'hlsv6', codec: 'vp9', manifest: { url: 'https://cdn.tubi/ep201.m3u8' } }]
                }
              }
            }
          }))
        });
      }
      if (url === 'https://tubitv.com/series/999') {
        return makeFakeRes({ ok: false, status: 500, url });
      }

      // Multi-season series with Season 0 (specials), Season 1 (in byId), Season 2 (1 ok + 1 fails)
      if (url === 'https://tubitv.com/series/500') {
        const data = {
          video: {
            byId: {
              '0500': { id: '0500', type: 's', title: 'Galaxy Show', ratings: [{ value: 'TV-PG' }] },
              501: { id: '501', title: 'S01:E01 - Already Tagged', duration: 1200, ratings: [{ value: 'TV-PG' }] },
              502: { id: '502', title: 'Second Ep', duration: 1300, ratings: [{ value: 'TV-MA' }] }
            }
          }
        };
        const rq = '{"queries":[{"queryKey":["seriesPaginationInfo"],"state":{"data":{"seasons":[' +
          '{"number":2,"episodes":[{"id":"503","num":1},{"id":"504","num":2}]},' +
          '{"number":0,"episodes":[{"id":"5000","num":1}]},' +
          '{"number":1,"episodes":[{"id":"502","num":2},{"id":"501","num":1}]}' +
          ']}}},{"queryKey":[undefined]}]}';
        return makeFakeRes({ url, text: tubiHtml(JSON.stringify(data), rq) });
      }
      if (url === 'https://tubitv.com/tv-shows/5000') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({ video: { byId: { 5000: { id: '5000', title: 'Holiday Special', duration: 600, ratings: [{ value: 'TV-G' }] } } } }))
        });
      }
      if (url === 'https://tubitv.com/tv-shows/503') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({ video: { byId: { 503: { id: '503', title: 'Season Two Start', duration: 1400, ratings: [{ value: 'TV-PG' }] } } } }))
        });
      }
      if (url === 'https://tubitv.com/tv-shows/504') {
        return makeFakeRes({ ok: false, status: 500, url });
      }

      // Fallback series (no __REACT_QUERY_STATE__, adult series marks all episodes mature)
      if (url === 'https://tubitv.com/series/600') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            video: {
              byId: {
                '0600': {
                  id: '0600',
                  type: 's',
                  title: 'Dark Show',
                  ratings: [{ value: 'TV-MA' }],
                  seasons: [{ number: 1, episodes: [{ id: '601', episode_number: 1 }] }]
                },
                601: { id: '601', title: 'Ep One', duration: 1000, ratings: [{ value: 'TV-G' }] }
              }
            }
          }))
        });
      }

      // Slow series (hits SERIES_DEADLINE_MS = 60000)
      if (url === 'https://tubitv.com/series/700') {
        const data = { video: { byId: { 700: { id: '700', type: 's', title: 'Slow Show', ratings: [{ value: 'TV-PG' }] } } } };
        const rq = JSON.stringify({
          queries: [{
            queryKey: ['seriesPaginationInfo'],
            state: { data: { seasons: [{ number: 1, episodes: [{ id: '701', num: 1 }, { id: '702', num: 2 }] }] } }
          }]
        });
        return makeFakeRes({ url, text: tubiHtml(JSON.stringify(data), rq) });
      }
      if (url === 'https://tubitv.com/tv-shows/701' || url === 'https://tubitv.com/tv-shows/702') {
        return new Promise(resolve => {
          slowResolvers.push(() => resolve(makeFakeRes({ ok: false, status: 504, url })));
        });
      }

      // 301-episode series (tests exact MAX_EPISODES = 300 truncation boundary)
      if (url === 'https://tubitv.com/series/800') {
        const byId = { '0800': { id: '0800', type: 's', title: 'Huge Show', ratings: [{ value: 'TV-G' }] } };
        const eps = [];
        for (let i = 1; i <= 301; i++) {
          const eid = String(80000 + i);
          byId[eid] = { id: eid, title: `Ep ${i}`, duration: 100, ratings: [{ value: 'TV-G' }] };
          eps.push({ id: eid, num: i });
        }
        const rq = JSON.stringify({
          queries: [{ queryKey: ['seriesPaginationInfo'], state: { data: { seasons: [{ number: 1, episodes: eps }] } } }]
        });
        return makeFakeRes({ url, text: tubiHtml(JSON.stringify({ video: { byId } }), rq) });
      }

      return makeFakeRes({ ok: false, status: 404, url });
    };

    const st = makeStreamingEnv(source, { clock, logs, fakeFetch });
    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, error: e.message }; }
    };

    const out = {};
    out.movieResolve = await tryCall(() => st.resolveLink('https://tubitv.com/movies/101'));
    out.movieStream = await tryCall(() => st.streamFor('https://tubitv.com/movies/101'));
    out.movieMature = await tryCall(() => st.isMature('https://tubitv.com/movies/101'));
    out.loginStream = await tryCall(() => st.streamFor('https://tubitv.com/movies/102'));
    out.drmStream = await tryCall(() => st.streamFor('https://tubitv.com/movies/103'));
    out.drmMature = await tryCall(() => st.isMature('https://tubitv.com/movies/103'));
    out.err404 = await tryCall(() => st.resolveLink('https://tubitv.com/movies/404'));
    out.errGeo = await tryCall(() => st.resolveLink('https://tubitv.com/movies/geo'));
    out.errWeird = await tryCall(() => st.resolveLink('https://tubitv.com/movies/weird'));
    out.unknownResolve = await st.resolveLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    out.unknownResolveLinks = await st.resolveLinks('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    out.unknownMature = await tryCall(() => st.isMature('https://plus.nasa.gov/video/foo/'));
    out.seriesStreamErr = await tryCall(() => st.streamFor('https://tubitv.com/series/500'));

    // Episode whose series fails -> resolveLink deletes mature, streamFor sets mature: true
    out.epFailSeriesResolve = await tryCall(() => st.resolveLink('https://tubitv.com/tv-shows/201'));
    out.epFailSeriesStream = await tryCall(() => st.streamFor('https://tubitv.com/tv-shows/201'));

    // Multi-season series: first episode via resolveLink, season 0, missing season, full list + PARTIAL_TTL_MS check
    out.seriesFirstEp = await tryCall(() => st.resolveLink('https://tubitv.com/series/500'));
    out.seriesSeason0 = await tryCall(() => st.loadList({ kind: 'streaming', site: 'tubi-series', id: '500', season: 0, name: 'Tubi series' }));
    out.seriesSeason9 = await tryCall(() => st.loadList({ kind: 'streaming', site: 'tubi-series', id: '500', season: 9, name: 'Tubi series' }));
    const callsBeforeFull = fetchCalls.length;
    out.seriesFull1 = await tryCall(() => st.loadList({ kind: 'streaming', site: 'tubi-series', id: '500', name: 'Tubi series' }));
    out.pendingTimersAfterFast = clock.pendingTimers();
    // Within 60s -> cached
    clock.advance(30 * 1000);
    out.seriesFullCached = await tryCall(() => st.loadList({ kind: 'streaming', site: 'tubi-series', id: '500', name: 'Tubi series' }));
    out.callsWhileCached = fetchCalls.length - callsBeforeFull;
    // Past 60s PARTIAL_TTL_MS -> re-reads failing ep 504!
    clock.advance(31 * 1000);
    const callsBeforeReRead = fetchCalls.length;
    out.seriesFullAfterPartialTtl = await tryCall(() => st.loadList({ kind: 'streaming', site: 'tubi-series', id: '500', name: 'Tubi series' }));
    out.callsAfterPartialTtl = fetchCalls.length - callsBeforeReRead;

    // Fallback series (adult series -> episode forced mature: true)
    out.fallbackSeries = await tryCall(() => st.loadList({ kind: 'streaming', site: 'tubi-series', id: '600', name: 'Tubi series' }));

    // Slow series hits SERIES_DEADLINE_MS (60s)
    const timersBeforeSlow = clock.pendingTimers().length;
    const slowPromise = st.loadList({ kind: 'streaming', site: 'tubi-series', id: '700', name: 'Tubi series' });
    for (let i = 0; i < 50 && clock.pendingTimers().length <= timersBeforeSlow; i++) {
      await new Promise(r => setImmediate(r));
    }
    out.slowDeadlineTimer = clock.pendingTimers();
    clock.advance(60000);
    out.slowSeries = await slowPromise;
    out.pendingTimersAfterSlow = clock.pendingTimers();
    for (const r of slowResolvers) r();

    // MAX_EPISODES = 300 truncation
    const huge = await st.loadList({ kind: 'streaming', site: 'tubi-series', id: '800', name: 'Tubi series' });
    out.hugeSummary = { count: huge.items.length, truncated: huge.truncated, partial: huge.partial, first: huge.items[0].title, last: huge.items[299].title };

    return { out, fetchCallsCount: fetchCalls.length, logs: logs.entries };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.movieStream.value.url, 'https://cdn.tubi/avc.m3u8');
  assert.strictEqual(b.out.epFailSeriesResolve.value.mature, undefined);
  assert.strictEqual(b.out.epFailSeriesStream.value.mature, true);
  assert.strictEqual(b.out.seriesFirstEp.value.link, 'https://tubitv.com/tv-shows/5000');
  assert.strictEqual(b.out.seriesSeason0.value.title, 'Galaxy Show, Season 0');
  assert.strictEqual(b.out.seriesFull1.value.partial, true);
  assert.strictEqual(b.out.callsAfterPartialTtl > 0, true);
  assert.strictEqual(b.out.fallbackSeries.value.items[0].mature, true);
  assert.strictEqual(b.out.slowSeries.partial, true);
  assert.deepStrictEqual(b.out.pendingTimersAfterFast, []);
  assert.deepStrictEqual(b.out.pendingTimersAfterSlow, []);
  assert.strictEqual(b.out.hugeSummary.count, 300);
  assert.strictEqual(b.out.hugeSummary.truncated, true);
});

test('parity: Tubi categories/search (MENU_PAGES, SKIP_CATEGORIES, scoring, MAX_RESULTS, CATALOG_RETRY_MS) and NASA+', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_STREAMING_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const fetchCalls = [];
    let failActionCat = true;

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init.signal && init.signal.timeoutMs });

      // MENU_PAGES: featured fails, most_popular succeeds
      if (url === 'https://tubitv.com/category/featured') {
        return makeFakeRes({ ok: false, status: 503, url });
      }
      if (url === 'https://tubitv.com/category/most_popular') {
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            container: {
              containerMenuList: ['recommended_for_you', 'continue_watching', 'queue', 'weekly_watchlist', 'bad!slug', 'scifi', 'action'],
              containerIdMap: {
                scifi: { title: 'Sci-Fi' },
                action: { title: 'Action' }
              }
            }
          }))
        });
      }
      if (url === 'https://tubitv.com/category/scifi') {
        const byId = {};
        const ids = [];
        for (let i = 1; i <= 42; i++) {
          const id = String(1000 + i);
          ids.push(id);
          byId[id] = {
            id,
            type: 'v',
            title: i === 42 ? 'Alpha Star' : `Star Movie ${i}`,
            year: 2020,
            duration: 3600,
            ratings: [{ value: 'PG' }]
          };
        }
        // Also include a series item in the category (filtered out by loadList!)
        ids.push('0900');
        byId['900'] = { id: '900', type: 's', title: 'Star Trekker', ratings: [{ value: 'PG' }] };
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            container: {
              containerChildrenIdMap: { scifi: ids },
              containerIdMap: { scifi: { title: 'Sci-Fi' } }
            },
            video: { byId }
          }))
        });
      }
      if (url === 'https://tubitv.com/category/action') {
        if (failActionCat) return makeFakeRes({ ok: false, status: 500, url });
        return makeFakeRes({
          url,
          text: tubiHtml(JSON.stringify({
            container: {
              containerChildrenIdMap: { action: ['1042', '2001'] },
              containerIdMap: { action: { title: 'Action' } }
            },
            video: {
              byId: {
                1042: { id: '1042', type: 'v', title: 'Alpha Star', year: 2020, duration: 3600, ratings: [{ value: 'PG' }] },
                2001: { id: '2001', type: 'v', title: 'Hidden Gem', year: 2022, duration: 3000, ratings: [{ value: 'PG' }] }
              }
            }
          }))
        });
      }

      // NASA+ endpoints
      if (url.startsWith('https://plus.nasa.gov/wp-json/wp/v2/video?slug=apollo-11')) {
        return makeFakeRes({
          url,
          json: [{
            id: 42,
            link: 'https://plus.nasa.gov/video/apollo-11/',
            title: { rendered: 'Apollo&#8217;s &#x2605; &amp; &#99999999; Journey' },
            meta: { 'video-url': 'https://vod.nasa.gov/hls/apollo/master.m3u8', runtime: '3600' },
            featured_image: 'https://plus.nasa.gov/img/a11.jpg',
            date: '2024-07-20T00:00:00'
          }]
        });
      }
      if (url.startsWith('https://plus.nasa.gov/wp-json/wp/v2/video?slug=yt-only')) {
        return makeFakeRes({
          url,
          json: [{
            id: 43,
            link: 'https://plus.nasa.gov/video/yt-only/',
            title: { rendered: 'YouTube Copy' },
            meta: { 'video-url': 'http://insecure.nasa.gov/bad.m3u8', 'youtube-url': 'https://youtu.be/dQw4w9WgXcQ', runtime: 120 },
            featured_image: null,
            date: ''
          }]
        });
      }
      if (url.startsWith('https://plus.nasa.gov/wp-json/wp/v2/video?slug=missing')) {
        return makeFakeRes({ url, json: [] });
      }
      if (url.startsWith('https://plus.nasa.gov/wp-json/wp/v2/video?search=mars')) {
        return makeFakeRes({
          url,
          json: [
            {
              id: 50,
              link: 'https://plus.nasa.gov/video/mars-hls/',
              title: { rendered: 'Mars HLS' },
              meta: { 'video-url': 'https://edge.akamaized.net/mars/index.m3u8', runtime: 600 },
              featured_image: 'https://plus.nasa.gov/mars.jpg',
              date: '2025-01-01'
            },
            {
              id: 51,
              link: 'https://plus.nasa.gov/video/mars-unplayable/',
              title: { rendered: 'No Stream' },
              meta: { 'video-url': 'https://evil.example.com/bad.m3u8' }
            }
          ]
        });
      }
      if (url.startsWith('https://plus.nasa.gov/wp-json/wp/v2/series?slug=missions')) {
        return makeFakeRes({ url, json: [{ id: 9, name: 'Deep &amp; Space' }] });
      }
      if (url.startsWith('https://plus.nasa.gov/wp-json/wp/v2/video?series=9&per_page=100')) {
        return makeFakeRes({
          url,
          json: [
            { id: 62, link: 'https://plus.nasa.gov/video/ep2/', title: { rendered: 'Ep 2' }, meta: { 'video-url': 'https://cdn.nasa.gov/2.m3u8', runtime: 60 } },
            { id: 61, link: 'https://plus.nasa.gov/video/ep1/', title: { rendered: 'Ep 1' }, meta: { 'video-url': 'https://cdn.nasa.gov/1.m3u8', runtime: 60 } }
          ]
        });
      }
      return makeFakeRes({ ok: false, status: 500, url });
    };

    const st = makeStreamingEnv(source, { clock, logs, fakeFetch });
    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, error: e.message }; }
    };

    const out = {};
    out.emptyTubiSearch = await st.searchTubi('   ');
    out.cats = await st.tubiCategories();
    // First search: action fails -> partial catalog (retry after 5 min)
    const starRes = await st.searchTubi('star');
    out.starSearchCount = starRes.length;
    out.starFirstTitle = starRes[0].title;
    // Matches by category name too
    out.catMatchBeforeRetry = (await st.searchTubi('action gem')).length;
    // Advance 5 min (CATALOG_RETRY_MS) -> action succeeds now!
    failActionCat = false;
    clock.advance(5 * 60 * 1000);
    out.catMatchAfterRetry = await st.searchTubi('action gem');
    // loadList on tubi-category filters out the series item!
    const scifiList = await st.loadList({ kind: 'streaming', site: 'tubi-category', id: 'scifi', name: 'Tubi category' });
    out.scifiListSummary = { title: scifiList.title, count: scifiList.items.length, hasSeries: scifiList.items.some(i => i.link.includes('/series/')) };

    // NASA+
    out.nasaEmptySearch = await st.searchNasa('');
    out.nasaResolve = await st.resolveLink('https://plus.nasa.gov/video/apollo-11/');
    out.nasaStream = await st.streamFor('https://plus.nasa.gov/video/apollo-11/');
    out.nasaYtResolve = await st.resolveLink('https://plus.nasa.gov/video/yt-only/');
    out.nasaYtStreamErr = await tryCall(() => st.streamFor('https://plus.nasa.gov/video/yt-only/'));
    out.nasaMissing = await tryCall(() => st.resolveLink('https://plus.nasa.gov/video/missing/'));
    out.nasaSearch = await st.searchNasa('mars');
    out.nasaSeries = await st.loadList({ kind: 'streaming', site: 'nasa-series', id: 'missions', name: 'NASA+ series' });

    return { out, logs: logs.entries };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.out.cats, [{ slug: 'scifi', title: 'Sci-Fi' }, { slug: 'action', title: 'Action' }]);
  assert.strictEqual(b.out.starSearchCount, 40);
  assert.strictEqual(b.out.catMatchBeforeRetry, 0);
  assert.strictEqual(b.out.catMatchAfterRetry.length, 1);
  assert.strictEqual(b.out.scifiListSummary.count, 42);
  assert.strictEqual(b.out.scifiListSummary.hasSeries, false);
  assert.strictEqual(b.out.nasaStream.noReferrer, true);
  assert.strictEqual(b.out.nasaYtResolve.link, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.strictEqual(b.out.nasaSearch.length, 1);
  assert.deepStrictEqual(b.out.nasaSeries.items.map(i => i.title), ['Ep 1', 'Ep 2']);
});
