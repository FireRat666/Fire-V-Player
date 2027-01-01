'use strict';
// Build verification and side-by-side behavioral parity tests for server/media.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock
} = require('./server-harness.js');

const REL = 'media';

function makeMediaEnv(source, { clock, fakeFetch, mocks = {} }) {
  const { virtualFilename } = readServerSources(REL, 'FVP_TEST_MEDIA_PATH');
  const defaultMocks = {
    './archive.js': {
      resolveLink: async l => ({ title: 'Archive One', thumbnail: '', duration: 1000, link: l, mature: false }),
      resolveLinkAll: async l => [{ title: 'Archive Ep1', thumbnail: '', duration: 1000, link: l }, { title: 'Archive Ep2', thumbnail: '', duration: 2000, link: l }],
      isMature: async () => false
    },
    './loc.js': {
      resolveLink: async l => ({ title: 'LOC Film', thumbnail: '', duration: 5000, link: l })
    },
    './eso.js': {
      resolveLink: async l => ({ title: 'ESO Clip', thumbnail: '', duration: 3000, link: l })
    },
    './streaming.js': {
      resolveLink: async l => ({ title: 'Streaming Item', thumbnail: '', duration: 4000, link: l, mature: false }),
      resolveLinks: async l => [{ title: 'Tubi Ep1', thumbnail: '', duration: 1000, link: l }],
      isMature: async () => false
    },
    './radio.js': {
      resolveLink: async l => ({ title: 'Radio Station (radio)', thumbnail: '', duration: 0, link: l }),
      soundStation: async () => null,
      sniff: async l => (l.includes('radio-sniff') ? { title: 'Sniffed (radio)', thumbnail: '', duration: 0, link: `${l}#radio` } : null)
    },
    './bilibili.js': {
      resolveLink: async l => ({ title: 'Bilibili Video', thumbnail: 'https://b/t.jpg', duration: 9000, link: l })
    }
  };
  return loadCjsModule(source, {
    filename: virtualFilename,
    mocks: { ...defaultMocks, ...mocks },
    globals: {
      Date: clock.Date,
      fetch: fakeFetch || (async () => ({ ok: false, status: 404, async text() { return ''; }, async json() { return {}; } })),
      AbortSignal: { timeout: ms => ({ timeoutMs: ms }) }
    }
  }).exports;
}

test('committed server/media.js matches fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'media target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_MEDIA_PATH');
  if (!process.env.FVP_TEST_MEDIA_PATH) {
    assert.strictEqual(built, fresh, 'server/media.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/media.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/media.js');
  assert.deepStrictEqual(builtMod.required, [
    '../public/media-sources.js',
    './archive.js',
    './loc.js',
    './eso.js',
    './streaming.js',
    './radio.js',
    './bilibili.js',
    './beatsaver.js',
    './music.js',
    './peertube.js',
    './owncast.js',
    './streamable.js'
  ]);
  assert.strictEqual(builtMod.exports.MAX_LINK_LENGTH, 1000);
  assert.strictEqual(builtMod.exports.UNTRUSTED_MESSAGE, origMod.exports.UNTRUSTED_MESSAGE);
  assert.strictEqual(builtMod.exports.MATURE_MESSAGE, origMod.exports.MATURE_MESSAGE);
});

test('parity: resolveMediaLink and resolveMediaLinks across every supported media source and fallback', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_MEDIA_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const fetchCalls = [];
    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init && init.signal && init.signal.timeoutMs, headers: init && init.headers });
      if (url === 'https://www.twitch.tv/shroud') {
        return {
          ok: true,
          status: 200,
          async text() {
            return '<html><head><meta property="og:title" content="Shroud &amp; Friends&#39;s Stream - Live on Twitch"></head></html>';
          }
        };
      }
      if (url === 'https://www.twitch.tv/generic') {
        return { ok: true, status: 200, async text() { return '<meta property="og:title" content="Twitch">'; } };
      }
      if (url === 'https://www.twitch.tv/videos/123456') {
        return {
          ok: true,
          status: 200,
          async text() { return '<meta content="Cool VOD &lt;1&gt; - Twitch" property="og:title">'; }
        };
      }
      if (url === 'https://www.twitch.tv/videos/999999') {
        return { ok: false, status: 500, async text() { return ''; } };
      }
      if (url.startsWith('https://vimeo.com/api/oembed.json?url=')) {
        if (url.includes('999')) return { ok: false, status: 403, async json() { return {}; } };
        return {
          ok: true,
          status: 200,
          async json() {
            return { title: 'V'.repeat(250), thumbnail_url: 'https://vimeocdn.com/t.jpg', duration: 95 };
          }
        };
      }
      return { ok: false, status: 404, async text() { return ''; }, async json() { return {}; } };
    };

    const m = makeMediaEnv(source, {
      clock,
      fakeFetch,
      mocks: {
        './archive.js': {
          resolveLink: async l => {
            if (l.includes('fail-file')) throw new Error('metadata down');
            return { title: 'Archive Resolved', thumbnail: '', duration: 1000, link: l };
          },
          resolveLinkAll: async l => [{ title: 'Arc 1', thumbnail: '', duration: 1000, link: l }, { title: 'Arc 2', thumbnail: '', duration: 2000, link: l }],
          isMature: async () => false
        },
        './eso.js': {
          resolveLink: async l => {
            if (l.includes('fail-eso')) throw new Error('eso down');
            return { title: 'ESO Resolved', thumbnail: '', duration: 2000, link: l };
          }
        },
        './radio.js': {
          resolveLink: async l => ({ title: 'Radio Resolved (radio)', thumbnail: '', duration: 0, link: l }),
          soundStation: async l => (l.includes('live-audio') ? { title: 'Live Audio (radio)', thumbnail: '', duration: 0, link: `${l}#radio` } : null),
          sniff: async l => (l === 'https://sniff.example/radio' ? { title: 'Sniffed (radio)', thumbnail: '', duration: 0, link: `${l}#radio` } : null)
        }
      }
    });

    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, error: e.message }; }
    };

    const out = {};
    out.yt = await m.resolveMediaLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    out.unknown = await m.resolveMediaLink('https://example.com/page');
    out.twitchClipChan = await m.resolveMediaLink('https://www.twitch.tv/shroud/clip/FastClip123');
    out.twitchClipBare = await m.resolveMediaLink('https://clips.twitch.tv/BareClip456');
    out.twitchLive = await m.resolveMediaLink('https://www.twitch.tv/shroud');
    out.twitchGeneric = await m.resolveMediaLink('https://www.twitch.tv/generic');
    out.twitchVod = await m.resolveMediaLink('https://www.twitch.tv/videos/123456');
    out.twitchVodErr = await m.resolveMediaLink('https://www.twitch.tv/videos/999999');
    out.vimeoOk = await m.resolveMediaLink('https://vimeo.com/12345678');
    out.vimeoErr = await tryCall(() => m.resolveMediaLink('https://vimeo.com/999'));
    out.archivePage = await m.resolveMediaLink('https://archive.org/details/night_dead');
    out.archiveFileOk = await m.resolveMediaLink('https://archive.org/download/night_dead/movie.mp4');
    out.archiveFileFallback = await m.resolveMediaLink('https://archive.org/download/fail-file/movie.mp4');
    out.locPage = await m.resolveMediaLink('https://www.loc.gov/item/00694112/');
    out.esoPage = await m.resolveMediaLink('https://www.eso.org/public/videos/eso2001a/');
    out.esoFileFallback = await m.resolveMediaLink('https://cdn.eso.org/videos/medium_podcast/fail-eso.mp4');
    out.tubiMovie = await m.resolveMediaLink('https://tubitv.com/movies/12345');
    out.nasaVideo = await m.resolveMediaLink('https://plus.nasa.gov/video/apollo-11/');
    out.bilibili = await m.resolveMediaLink('https://www.bilibili.com/video/BV1xx411c7mD');
    out.biliFile = await m.resolveMediaLink('https://biliplayer.91vrchat.com/player/?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1xx411c7mD');
    out.radio = await m.resolveMediaLink('https://directory.shoutcast.com/sbin/tunein-station.m3u?id=123');
    out.vdoninja = await m.resolveMediaLink('https://vdo.ninja/?view=testroom');
    out.image = await m.resolveMediaLink('https://example.com/photo.png');
    out.sdq = await m.resolveMediaLink('https://screen.sdq.st/room42');
    out.liveAudioFile = await m.resolveMediaLink('https://stream.example.com/live-audio.mp3');
    out.plainFile = await m.resolveMediaLink('https://example.com/movie.mp4');
    out.vrcdn = await m.resolveMediaLink('rtspt://stream.vrcdn.live/live/myshow');
    out.resolveLinksArchive = await m.resolveMediaLinks('https://archive.org/details/night_dead');
    out.resolveLinksTubi = await m.resolveMediaLinks('https://tubitv.com/series/500');
    out.resolveLinksOther = await m.resolveMediaLinks('https://example.com/photo.png');
    out.resolveLinksUnknown = await m.resolveMediaLinks('https://example.com/unknown');
    out.sniff = await m.sniffRadio('  https://sniff.example/radio  ');

    return { out, fetchCalls };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.twitchLive.title, "Shroud & Friends's Stream (live on Twitch)");
  assert.strictEqual(b.out.twitchGeneric.title, 'generic (live on Twitch)');
  assert.strictEqual(b.out.twitchVod.title, 'Cool VOD <1>');
  assert.strictEqual(b.out.vimeoOk.title.length, 200);
  assert.strictEqual(b.out.vimeoOk.duration, 95000);
  assert.strictEqual(b.out.vimeoErr.ok, false);
  assert.strictEqual(b.out.archiveFileFallback.link, 'https://archive.org/download/fail-file/movie.mp4');
  assert.strictEqual(b.out.esoFileFallback.link, 'https://cdn.eso.org/videos/medium_podcast/fail-eso.mp4');
  assert.strictEqual(b.out.biliFile.title, 'Bilibili Video');
  assert.strictEqual(b.out.biliFile.link.startsWith('https://biliplayer.91vrchat.com/'), true);
  assert.strictEqual(b.out.liveAudioFile.link, 'https://stream.example.com/live-audio.mp3#radio');
  assert.strictEqual(b.out.vrcdn.title.endsWith(' (live on VRCDN)'), true);
  assert.strictEqual(b.out.resolveLinksArchive.length, 2);
});

test('parity: allowedFor, isMature, needsRating, screenMature (cooldown + said), and filterMature', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_MEDIA_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    let tubiCalls = 0;
    let tubiMode = 'down';
    let archiveMode = 'fail';

    const m = makeMediaEnv(source, {
      clock,
      mocks: {
        './streaming.js': {
          resolveLink: async () => null,
          resolveLinks: async () => [],
          isMature: async link => {
            tubiCalls++;
            if (tubiMode === 'down') throw new Error("Couldn't reach Tubi. Try again in a moment.");
            if (tubiMode === 'missing') throw new Error("That Tubi video isn't available.");
            return link.includes('/999');
          }
        },
        './archive.js': {
          resolveLink: async () => null,
          resolveLinkAll: async () => [],
          isMature: async link => {
            if (archiveMode === 'fail') throw new Error('archive error');
            return link.includes('adult');
          }
        }
      }
    });

    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, error: e.message }; }
    };

    const wsRestricted = { allowUntrusted: false, allowMature: false };
    const wsOpen = { allowUntrusted: true, allowMature: true };

    const out = {};
    // allowedFor & allowsMature & needsRating
    out.allowedTrusted = m.allowedFor(wsRestricted, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    out.allowedUntrustedNo = m.allowedFor(wsRestricted, 'https://example.com/movie.mp4');
    out.allowedUntrustedYes = m.allowedFor(wsOpen, 'https://example.com/movie.mp4');
    out.allowsMature = [m.allowsMature(null), m.allowsMature(wsRestricted), m.allowsMature(wsOpen)];
    out.needsRating = [
      m.needsRating('https://tubitv.com/movies/123'),
      m.needsRating('https://archive.org/details/abc'),
      m.needsRating('https://www.bilibili.com/video/BV1xx411c7mD'),
      m.needsRating('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    ];

    // isMature direct
    out.isMatureYt = await m.isMature('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    out.isMatureBili = await m.isMature('https://www.bilibili.com/video/BV1xx411c7mD');
    out.isMatureBiliProxy = await m.isMature('https://biliplayer.91vrchat.com/player/?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1xx411c7mD');

    // screenMature: non-object, allowMature strips mark, pre-rated true/false
    out.screenNull = await m.screenMature(wsRestricted, null);
    out.screenAllowedWorld = await m.screenMature(wsOpen, { title: 'Adult', link: 'https://tubitv.com/movies/1', mature: true });
    out.screenPreRatedSafe = await m.screenMature(wsRestricted, { title: 'PG', link: 'https://tubitv.com/movies/1', mature: false });
    out.screenPreRatedAdult = await tryCall(() => m.screenMature(wsRestricted, { title: 'R', link: 'https://tubitv.com/movies/1', mature: true }));

    // Tubi down -> triggers 60s cooldown (tubiDownUntil), falls back to `said`
    const tubiItem = { title: 'Unrated', link: 'https://tubitv.com/movies/555' };
    out.tubiDownSaidFalse = await tryCall(() => m.screenMature(wsRestricted, tubiItem, false));
    // During 60s cooldown -> must NOT call streaming.isMature again!
    clock.advance(30 * 1000);
    out.tubiCooldownSaidTrue = await tryCall(() => m.screenMature(wsRestricted, tubiItem, true));
    out.tubiCooldownNoSaid = await tryCall(() => m.screenMature(wsRestricted, tubiItem));
    const callsDuringCooldown = tubiCalls;

    // Past 60s cooldown -> calls streaming.isMature again!
    clock.advance(30 * 1000);
    tubiMode = 'missing'; // title-only error must NOT set cooldown!
    out.tubiMissingErr = await tryCall(() => m.screenMature(wsRestricted, tubiItem));
    tubiMode = 'ok';
    out.tubiAfterMissingOk = await tryCall(() => m.screenMature(wsRestricted, tubiItem));
    out.tubiAdultLookup = await tryCall(() => m.screenMature(wsRestricted, { title: 'Adult', link: 'https://tubitv.com/movies/999' }));

    // Archive lookup failure: `said = false` MUST NOT bypass UNRATED_MESSAGE!
    out.archiveFailWithSaid = await tryCall(() => m.screenMature(wsRestricted, { title: 'Arc', link: 'https://archive.org/details/x' }, false));
    archiveMode = 'ok';
    out.archiveOkSafe = await tryCall(() => m.screenMature(wsRestricted, { title: 'Arc', link: 'https://archive.org/details/safe' }));
    out.archiveOkAdult = await tryCall(() => m.screenMature(wsRestricted, { title: 'Arc', link: 'https://archive.org/details/adult' }));

    // filterMature
    const list = [
      { title: 'Safe', link: 'a', mature: false },
      { title: 'Adult', link: 'b', mature: true },
      { title: 'Unknown', link: 'c' },
      null
    ];
    out.filterRestricted = m.filterMature(wsRestricted, list);
    out.filterOpen = m.filterMature(wsOpen, list);

    return { out, callsDuringCooldown, totalTubiCalls: tubiCalls };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.callsDuringCooldown, 1);
  assert.strictEqual(b.totalTubiCalls, 4);
  assert.strictEqual(b.out.tubiDownSaidFalse.ok, true);
  assert.strictEqual(b.out.tubiCooldownSaidTrue.ok, false);
  assert.strictEqual(b.out.tubiCooldownNoSaid.ok, false);
  assert.strictEqual(b.out.tubiAfterMissingOk.ok, true);
  assert.strictEqual(b.out.archiveFailWithSaid.ok, false);
  assert.strictEqual(b.out.filterRestricted.items.length, 2);
  assert.strictEqual(b.out.filterRestricted.skipped, 2);
  assert.strictEqual(b.out.filterOpen.items.length, 3);
  assert.strictEqual(b.out.filterOpen.skipped, 1);
  assert.strictEqual('mature' in b.out.filterOpen.items[1], false);
});
