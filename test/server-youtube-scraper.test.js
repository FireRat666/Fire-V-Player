'use strict';
// Build verification and side-by-side behavioral parity tests for server/youtube/scraper.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'youtube/scraper';

test('committed server/youtube/scraper.js matches fresh build and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'youtube/scraper target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SCRAPER_PATH');
  if (!process.env.FVP_TEST_YT_SCRAPER_PATH) {
    assert.strictEqual(built, fresh, 'server/youtube/scraper.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/youtube/scraper.ts by `npm run build`.'));

  const fakeSvc = { getInnertube: async () => ({}) };
  const origMod = loadCjsModule(orig, { filename: virtualFilename, mocks: { './youtubeiService.js': fakeSvc } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, mocks: { './youtubeiService.js': fakeSvc } });
  assertExportParity(builtMod, origMod, 'server/youtube/scraper.js');
  assert.deepStrictEqual(builtMod.required, ['./util.js', './youtubeiService.js']);
});

test('parity: Scraper.search parses videos, compact videos, playlists, durations, thumbnails, and errors', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SCRAPER_PATH');

  async function runSearch(source) {
    const logs = createLogCapture();
    const responses = [
      {
        results: [
          {
            type: 'Video',
            id: 'vid00000001',
            title: { text: 'Full Video' },
            description: { text: 'Desc 1' },
            length_text: { text: '1:02:03' },
            thumbnails: [{ url: 'https://t/small.jpg' }, { url: 'https://t/big.jpg' }],
            author: { name: 'Auth1', id: 'UC1', is_verified_artist: true },
            published: { text: '1 day ago' },
            view_count: { text: '9,876 views' }
          },
          {
            type: 'CompactVideo',
            videoId: 'vid00000002',
            title: 'String Title',
            description_snippet: { text: 'Snippet 2' },
            duration: { seconds: 3665 },
            thumbnail: { url: 'https://t/single.jpg' },
            author: { name: 'Auth2', url: 'https://www.youtube.com/@a2', is_artist: true },
            published: '3 days ago'
          },
          {
            type: 'Video',
            video_id: 'vid00000003',
            duration: { seconds: 125 }
          },
          {
            type: 'Video',
            id: 'vid00000004',
            duration: { text: '4:05' }
          },
          { type: 'Video' }, // missing id -> skipped
          {
            type: 'Playlist',
            playlistId: 'PL123',
            title: { text: 'Mix 1' },
            thumbnails: [{ url: 'https://t/pl.jpg' }],
            video_count: 12
          },
          { type: 'Playlist', playlist_id: 'PL456', title: 'Plain PL' },
          { type: 'Playlist' }, // missing id -> skipped
          { type: 'Channel', id: 'UC_IGN' }
        ]
      },
      {
        contents: [
          { type: 'Video', id: 'vid00000005', title: { text: 'From contents' } }
        ]
      },
      'THROW'
    ];
    let idx = 0;
    const fakeSvc = {
      async getInnertube() {
        return {
          async search() {
            const r = responses[idx++];
            if (r === 'THROW') throw new Error('search-down');
            return r;
          }
        };
      }
    };
    const { exports: Scraper } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { './youtubeiService.js': fakeSvc },
      globals: { console: logs.console }
    });
    const s = new Scraper('fr');
    const r1 = await s.search('q1');
    const r2 = await s.search('q2');
    const r3 = await s.search('q3');
    return { lang: s._lang, r1, r2, r3, logs: logs.entries };
  }

  assert.deepStrictEqual(await runSearch(built), await runSearch(orig));
});

test('parity: Scraper.getVideoByUrl fallbacks, search backfill, live duration=0, and 403/429 refusal pauses', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SCRAPER_PATH');

  async function runLookups(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const calls = [];
    const fetchCalls = [];
    let infoHandler;
    let basicHandler;
    let searchHandler;
    let oembedHandler;

    const fakeSvc = {
      async getInnertube() {
        calls.push(['getInnertube']);
        return {
          async getInfo(id) { calls.push(['getInfo', id]); return await infoHandler(id); },
          async getBasicInfo(id) { calls.push(['getBasicInfo', id]); return await basicHandler(id); },
          async search(q) { calls.push(['search', q]); return await searchHandler(q); }
        };
      }
    };
    const fakeAbortSignal = {
      timeout(ms) {
        return { timeoutMs: ms };
      }
    };
    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init && init.signal && init.signal.timeoutMs });
      return await oembedHandler(url);
    };

    const { exports: Scraper } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { './youtubeiService.js': fakeSvc },
      globals: {
        Date: clock.Date,
        console: logs.console,
        fetch: fakeFetch,
        AbortSignal: fakeAbortSignal
      }
    });
    const scraper = new Scraper();
    const results = {};

    // 1. Invalid URL -> throws generic error
    try {
      await scraper.getVideoByUrl('https://example.com/nope');
    } catch (e) {
      results.invalidErr = e.message;
    }

    // 2. getInfo happy path with array thumbnail + search backfill for missing duration/channel/hqdefault
    infoHandler = async () => ({
      basic_info: { title: 'Unknown Title', duration: 0 },
      primary_info: { title: { toString: () => 'Unknown Title' } }
    });
    searchHandler = async () => ({
      videos: [{
        id: 'dQw4w9WgXcQ',
        title: { toString: () => 'Backfilled Title' },
        duration: { seconds: 212 },
        thumbnail: 'https://t/better.jpg',
        channel: { name: 'Backfilled Chan' }
      }]
    });
    results.backfill = await scraper.getVideoByUrl('https://youtu.be/dQw4w9WgXcQ');

    // 3. Live video forces duration = 0 even when basic_info and search have duration
    infoHandler = async () => ({
      basic_info: {
        title: 'Live Show',
        is_live: true,
        duration: 999,
        thumbnail: { thumbnails: [{ url: 'https://t/live.jpg' }] },
        channel: { name: 'LiveChan', id: 'UC_LIVE' }
      }
    });
    searchHandler = async () => ({ videos: [{ id: 'liv12345678', duration: 500 }] });
    results.live = await scraper.getVideoByUrl('liv12345678');

    // 4. getInfo refuses with 403 -> sets refused.next pause (10 min), falls back to getBasicInfo
    infoHandler = async () => { throw new Error('Request failed with status code 403'); };
    basicHandler = async () => ({
      basic_info: {
        title: 'From Basic',
        duration: 60,
        thumbnail: { url: 'https://t/basic.jpg' },
        channelId: 'UC_B'
      },
      secondary_info: { owner: { author: { name: { toString: () => 'BasicOwner' } } } }
    });
    results.after403 = await scraper.getVideoByUrl('bas12345678');

    // Within 10 min pause: skips getInfo, calls getBasicInfo directly
    clock.advance(9 * 60 * 1000 + 59_999);
    results.duringNextPause = await scraper.getVideoByUrl('bas22345678');

    // At 10 min: tries getInfo again; both getInfo and getBasicInfo fail with 429 -> sets refused.player + uses oEmbed!
    clock.advance(1);
    infoHandler = async () => { throw new Error('status code 429 too many'); };
    basicHandler = async () => { throw new Error('status code 429 too many'); };
    oembedHandler = async () => ({
      ok: true,
      async json() {
        return {
          title: 'OEmbed Title',
          author_name: 'OEmbed Author',
          author_url: 'https://www.youtube.com/channel/UC_OEMBED'
        };
      }
    });
    results.after429Oembed = await scraper.getVideoByUrl('oem12345678');

    // During refused.player pause: skips getInnertube() completely!
    clock.advance(5 * 60 * 1000);
    oembedHandler = async () => ({
      ok: true,
      async json() { return { title: 'Fast OEmbed', author_name: '' }; }
    });
    results.duringPlayerPause = await scraper.getVideoByUrl('oem22345678');

    // During refused.player pause, oEmbed returns 404 -> throws
    oembedHandler = async () => ({ ok: false, status: 404 });
    try {
      await scraper.getVideoByUrl('oem32345678');
    } catch (e) {
      results.oembedFail = e.message;
    }

    return {
      results,
      calls,
      fetchCalls,
      logMessages: logs.entries.map(([lvl, msg]) => [lvl, String(msg)])
    };
  }

  const b = await runLookups(built);
  const o = await runLookups(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.results.live.duration, 0);
  assert.strictEqual(b.results.live.live, true);
  assert.strictEqual(b.results.after429Oembed.channel.id, 'UC_OEMBED');
  assert.strictEqual(b.fetchCalls[0].timeoutMs, 10000);
});
