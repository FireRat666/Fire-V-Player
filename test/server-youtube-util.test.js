'use strict';
// Build verification and side-by-side behavioral parity tests for server/youtube/util.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const REL = 'youtube/util';

test('committed server/youtube/util.js matches fresh build, keeps lazy require, and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'youtube/util target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_UTIL_PATH');
  if (!process.env.FVP_TEST_YT_UTIL_PATH) {
    assert.strictEqual(built, fresh, 'server/youtube/util.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/youtube/util.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/youtube/util.js');
  // media-sources.js must be required lazily inside getYoutubeId(), not at module load time!
  assert.deepStrictEqual(builtMod.required, []);
  assert.strictEqual(builtMod.exports.getYoutubeId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.deepStrictEqual(builtMod.required, ['../../public/media-sources.js']);
});

test('parity: all youtube/util parsers and predicates across complete and sparse renderers', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_UTIL_PATH');
  const o = loadCjsModule(orig, { filename: virtualFilename }).exports;
  const b = loadCjsModule(built, { filename: virtualFilename }).exports;

  // getYoutubeId
  for (const u of [
    'dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?t=10',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://example.com/not-yt',
    ''
  ]) {
    assert.strictEqual(b.getYoutubeId(u), o.getYoutubeId(u), `id:${u}`);
  }

  // getVideoData: full, hh:mm:ss, mm:ss, single-segment ss, missing optional fields, verified artist
  const videoItems = [
    {
      videoRenderer: {
        videoId: 'abc12345678',
        title: { runs: [{ text: 'Hello ' }, { text: 'World' }] },
        descriptionSnippet: { runs: [{ text: 'Desc' }] },
        lengthText: { simpleText: '1:02:03' },
        publishedTimeText: { simpleText: '2 days ago' },
        viewCountText: { simpleText: '1,234,567 views' },
        ownerText: {
          runs: [{
            text: 'ChanA',
            navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: '/@chana' } } }
          }]
        },
        ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED_ARTIST' } }]
      }
    },
    {
      videoRenderer: {
        videoId: 'def12345678',
        lengthText: { simpleText: '45' },
        ownerText: { runs: [{ text: 'NoUrlChan' }] }
      }
    },
    {
      videoRenderer: {
        videoId: 'ghi12345678',
        title: { runs: [{ text: 'Sparse' }] }
      }
    }
  ];
  for (const item of videoItems) {
    assert.deepStrictEqual(b.getVideoData(item), o.getVideoData(item));
  }

  // getStreamData
  const streamItems = [
    {
      videoRenderer: {
        videoId: 'liv12345678',
        title: { runs: [{ text: 'Live Now' }] },
        viewCountText: { runs: [{ text: '4,321' }, { text: ' watching' }] },
        ownerText: { runs: [{ text: 'Streamer' }] },
        ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED' } }]
      }
    },
    { videoRenderer: { videoId: 'liv22345678' } }
  ];
  for (const item of streamItems) {
    assert.deepStrictEqual(b.getStreamData(item), o.getStreamData(item));
  }

  // getPlaylistData
  const playlistItem = {
    playlistRenderer: {
      playlistId: 'PL12345',
      title: { simpleText: 'My Mix' },
      videoCount: '42',
      ownerText: { runs: [{ text: 'Curator' }] },
      navigationEndpoint: { watchEndpoint: { videoId: 'vid00000001' } },
      videos: [
        { childVideoRenderer: { videoId: 'vid00000001', lengthText: { simpleText: '3:15' }, runs: [{ text: 'Track 1' }] } },
        { childVideoRenderer: { videoId: 'vid00000002' } }
      ]
    }
  };
  assert.deepStrictEqual(b.getPlaylistData(playlistItem), o.getPlaylistData(playlistItem));

  // getChannelData
  const channelItems = [
    {
      channelRenderer: {
        channelId: 'UC999',
        descriptionSnippet: { runs: [{ text: 'About us' }] },
        navigationEndpoint: { browseEndpoint: { canonicalBaseUrl: '/@about' } },
        thumbnail: { thumbnails: [{ url: 'https://t/1.jpg' }] },
        subscriptionButton: { subscribed: true },
        videoCountText: { runs: [{ text: '120' }] },
        ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED' } }]
      }
    },
    {
      channelRenderer: {
        channelId: 'UC000',
        navigationEndpoint: { browseEndpoint: { canonicalBaseUrl: '/@zero' } },
        thumbnail: { thumbnails: [] },
        subscriptionButton: { subscribed: false }
      }
    }
  ];
  for (const item of channelItems) {
    assert.deepStrictEqual(b.getChannelData(item), o.getChannelData(item));
  }

  // Predicates (including exact truthy/falsy return values of isStream and isVideo)
  const predItems = [
    {},
    { channelRenderer: {} },
    { playlistRenderer: {} },
    { videoRenderer: { videoId: 'a' } },
    { videoRenderer: { videoId: 'b', lengthText: { simpleText: '1:00' } } }
  ];
  for (const item of predItems) {
    assert.strictEqual(b.isChannel(item), o.isChannel(item));
    assert.strictEqual(b.isPlaylist(item), o.isPlaylist(item));
    assert.deepStrictEqual(b.isStream(item), o.isStream(item));
    assert.deepStrictEqual(b.isVideo(item), o.isVideo(item));
  }
});
