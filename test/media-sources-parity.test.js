'use strict';
// Side-by-side behavioral parity tests for public/media-sources.js: runs the ORIGINAL
// script (test/fixtures/media-sources.orig.txt) and the TypeScript build (public/media-sources.js)
// both in classic browser sandboxes and via Node CJS require() against a thorough table of
// real-looking valid, edge-case, and broken URLs across every supported site and helper.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'media-sources.orig.txt');
const BUILT_PATH = process.env.FVP_TEST_MEDIA_SOURCES_PATH || path.join(ROOT, 'public', 'media-sources.js');
const ORIG_SRC = readSource(ORIG_PATH);
const BUILT_SRC = readSource(BUILT_PATH);

function plain(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function loadBrowser(src, filename) {
  const win = {};
  const sandbox = { window: win, URL, URLSearchParams, console };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename });
  return { api: vm.runInContext('MediaSources', sandbox), win };
}

function loadNodeCjs(src, filename) {
  const mod = { exports: {} };
  const sandbox = { module: mod, exports: mod.exports, process, URL, URLSearchParams, console };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename });
  return mod.exports;
}

const URL_TABLE = [
  // Empty / non-string / broken / non-HTTP
  '',
  '   ',
  null,
  undefined,
  12345,
  'not a url',
  'ftp://files.example/video.mp4',
  'javascript:alert(1)',
  'data:video/mp4;base64,AAAA',
  'http://',
  'https://example.com/page.html',
  'https://example.com/',

  // VRCDN RTSP / RTSPT
  'rtsp://stream.vrcdn.live/live/my_show-1',
  'rtspt://stream.vrcdn.live/live/MyShow/',
  'RTSPT://EU.VRCDN.VIDEO:554/live/stage_2',
  'rtsp://vrcdn.cloud/live/a',
  '  rtspt://edge.sub.vrcdn.live/live/room_99  ',
  'rtsp://stream.vrcdn.live/live/' + 'a'.repeat(100),
  'rtsp://stream.vrcdn.live/live/' + 'a'.repeat(101), // >100 chars -> null
  'rtsp://stream.vrcdn.live/other/show',
  'rtsp://evilvrcdn.live/live/show',
  'rtsp://other.example/live/show',

  // YouTube
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=30s',
  'https://music.youtube.com/watch?v=abc_123-XYZ',
  'https://youtu.be/dQw4w9WgXcQ?si=xyz',
  'https://www.youtube.com/embed/dQw4w9WgXcQ',
  'https://www.youtube.com/shorts/dQw4w9WgXcQ',
  'https://www.youtube.com/live/dQw4w9WgXcQ',
  'https://www.youtube.com/v/dQw4w9WgXcQ',
  'https://www.youtube.com/e/dQw4w9WgXcQ',
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  'https://www.youtube.com/watch?v=short',
  'https://www.youtube.com/watch?v=toolong123456',
  'https://www.youtube.com/redirect?q=https://youtu.be/dQw4w9WgXcQ',
  'https://www.youtube.com/channel/UC12345',
  'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
  'dQw4w9WgXcQ',
  'youtu.be/dQw4w9WgXcQ',
  'youtube.com/watch?v=dQw4w9WgXcQ',
  'www.youtube.com/shorts/dQw4w9WgXcQ',
  'https://www.twitch.tv/quarterjade', // "tv/" + 11 chars must NOT be YouTube

  // Twitch clips
  'https://clips.twitch.tv/AwkwardHelplessSalamanderSwiftRage',
  'https://clips.twitch.tv/embed?clip=AwkwardHelplessSalamanderSwiftRage&parent=x',
  'https://clips.twitch.tv/ab', // 2 chars < 3
  'https://clips.twitch.tv/' + 'c'.repeat(100),
  'https://clips.twitch.tv/' + 'c'.repeat(101),
  'https://clips.twitch.tv/embed',
  'https://www.twitch.tv/Shroud/clip/FunnyClip_123',
  'https://m.twitch.tv/a/clip/FunnyClip_123', // 1-char channel invalid
  'https://www.twitch.tv/' + 'a'.repeat(25) + '/clip/FunnyClip_123',
  'https://www.twitch.tv/' + 'a'.repeat(26) + '/clip/FunnyClip_123',
  'https://www.twitch.tv/clip/StandaloneClip-99',
  'https://www.twitch.tv/clip/no',

  // Twitch live & VOD
  'https://player.twitch.tv/?video=v123456789&parent=example.com',
  'https://player.twitch.tv/?video=987654321',
  'https://player.twitch.tv/?channel=Some_Channel',
  'https://player.twitch.tv/?channel=x',
  'https://player.twitch.tv/?channel=bad-name',
  'https://player.twitch.tv/',
  'https://www.twitch.tv/videos/1234567890',
  'https://www.twitch.tv/videos/notdigits',
  'https://www.twitch.tv/Some_Streamer_99',
  'https://www.twitch.tv/Some_Streamer_99/about',
  'https://www.twitch.tv/ab',
  'https://www.twitch.tv/a',
  // Every TWITCH_PAGES non-channel segment
  ...['videos', 'directory', 'p', 'downloads', 'jobs', 'settings', 'subscriptions',
    'inventory', 'wallet', 'search', 'friends', 'messages', 'drops', 'turbo', 'prime',
    'store', 'login', 'signup'].map(p => `https://www.twitch.tv/${p}`),
  'https://www.twitch.tv/DIRECTORY',

  // Vimeo
  'https://vimeo.com/123456789',
  'https://vimeo.com/123456789/abcdef0123',
  'https://vimeo.com/123456789/12345', // 5 hex chars < 6
  'https://vimeo.com/123456789/nothexvalue',
  'https://vimeo.com/channels/staffpicks/987654321',
  'https://player.vimeo.com/video/123456789?h=a1b2c3d4',
  'https://vimeo.com/categories/animation',

  // Bilibili & proxy services
  'https://www.bilibili.com/video/BV1xx411c7mD/',
  'https://m.bilibili.com/video/BV1xx411c7mD?p=3',
  'https://www.bilibili.com/en/video/BV1xx411c7mD?page=1000',
  'https://www.bilibili.com/zh-cn/video/AV170001?p=0',
  'https://www.bilibili.com/zh-cn/video/av123456789012?p=-5',
  'https://www.bilibili.com/zh-cn/video/av1234567890123', // 13 digits -> null
  'https://www.bilibili.com/english/video/BV1xx411c7mD', // invalid locale prefix
  'https://www.bilibili.com/video/bv1xx411c7mD/', // lowercase bv -> null
  'https://www.bilibili.com/video/BVshort/',
  'https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&p=2',
  'https://player.bilibili.com/player.html?aid=170001&page=4',
  'https://player.bilibili.com/player.html?aid=notnum',
  'https://biliplayer.91vrchat.com/player/?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1xx411c7mD%2F%3Fp%3D2',
  'https://biliplayer.91vrchat.com/player?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FAV170001%2F',
  'https://biliplayer.91vrchat.com/player/?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ',
  'https://biliplayer.91vrchat.com/other/?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1xx411c7mD%2F',
  'https://btv.rspark.cn/BV1xx411c7mD',
  'https://btv.rspark.cn/AV170001',
  'https://btv.rspark.cn/bv1xx411c7mD',
  'https://btv.rspark.cn/?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1xx411c7mD%2F%3Fp%3D5',
  'https://btv.rspark.cn/extra/path?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1xx411c7mD%2F',
  'https://btv.rspark.cn/?url=https%3A%2F%2Fvimeo.com%2F123',

  // VDO.Ninja / OBS.Ninja
  'https://vdo.ninja/?view=MyStream123',
  'https://obs.ninja/?v=AltStream',
  'https://alpha.vdo.ninja/?room=MyRoom&scene',
  'https://vdo.ninja/?r=ShortRoom&s=1',
  'https://vdo.ninja/?room=CameraOnlyRoom', // no scene -> null
  'https://vdo.ninja/?view=' + 'x'.repeat(120),
  'https://vdo.ninja/',

  // screen.sdq.st
  'https://screen.sdq.st:8443/?room=watch-room-1',
  'https://screen.sdq.st/?room=%20trimmed%20',
  'https://screen.sdq.st/?room=' + 'r'.repeat(120),
  'https://screen.sdq.st/?room=%20%20',
  'http://screen.sdq.st:8443/?room=insecure',
  'http://screen.sdq.st/video.mp4',

  // Internet Archive & publicdomainmovie.net
  'https://archive.org/details/night_of_the_living_dead',
  'https://archive.org/details/night_of_the_living_dead/night_of_the_living_dead_512kb.mp4',
  'https://archive.org/embed/night_of_the_living_dead',
  'https://archive.org/download/night_of_the_living_dead',
  'https://archive.org/download/night_of_the_living_dead/sub%20dir/film%201.mp4',
  'https://archive.org/download/night_of_the_living_dead/metadata.xml',
  'https://archive.org/download/night_of_the_living_dead/%E0%A4%A.mp4',
  'https://ia800100.us.archive.org/12/items/my_item.1/movie.mp4',
  'https://ia800100.us.archive.org/12/items/my_item.1/readme.txt',
  'https://ia800100.us.archive.org/other/my_item.1/movie.mp4',
  'https://archive.org/about/terms',
  'https://archive.org/details/' + 'a'.repeat(201),
  'https://publicdomainmovie.net/movie.php?id=night_of_the_living_dead',
  'https://publicdomainmovie.net/movie.php?id=bad/id',
  'https://publicdomainmovie.net/movie/charade-1963',
  'https://publicdomainmovie.net/index.php',

  // Library of Congress
  'https://www.loc.gov/item/2018600123/',
  'https://www.loc.gov/item/mbrs00012345/',
  'https://www.loc.gov/item/too_long_prefix1234567/',
  'https://lccn.loc.gov/99123456',
  'https://lccn.loc.gov/99123456/extra',
  'https://hdl.loc.gov/loc.mbrsmi/ntscrm.00012345',
  'https://www.loc.gov/resource/mbrsmi.ntscrm.00012345/',
  'https://www.loc.gov/resource/other.ntscrm.00012345/',
  'https://www.loc.gov/files/sample.mp4',
  'https://tile.loc.gov/storage-services/service/mbrs/film.mp4',
  'https://tile.loc.gov/storage-services/service/mbrs/poster.jpg',

  // Tubi
  'https://tubitv.com/movies/123456/some-movie',
  'https://www.tubitv.com/tv-shows/789012/s01-e01',
  'https://tubitv.com/series/345678/cool-show',
  'https://tubitv.com/series/345678/cool-show/season-2',
  'https://tubitv.com/series/345678/season-12',
  'https://tubitv.com/series/345678/cool-show/season-1234',
  'https://tubitv.com/movies/notanumber',
  'https://tubitv.com/movies/1234567890123',
  'https://tubitv.com/live/123456',

  // ESO & ESA/Hubble
  'https://www.eso.org/public/videos/eso2401a/',
  'https://www.eso.org/public/germany/videos/eso2401a/',
  'https://www.eso.org/public/a/b/videos/eso2401a/', // at=3 > 2 -> null
  'https://www.eso.org/public/videos/eso2401a/extra/',
  'https://esahubble.org/videos/heic2001a/',
  'https://www.esahubble.org/videos/archive/',
  ...['archive', 'search', 'feed', 'list', 'category', 'viewall'].map(w => `https://www.eso.org/public/videos/${w}/`),
  'https://cdn.eso.org/videos/medium_podcast/eso2401a.mp4',
  'https://cdn.esahubble.org/videos/hd/heic2001a.mov',
  'https://cdn.eso.org/images/screen/eso2401a.jpg',

  // NASA+
  'https://plus.nasa.gov/video/artemis-ii-launch/',
  'https://plus.nasa.gov/video/BadCase/',
  'https://plus.nasa.gov/series/cosmos/',

  // Google Drive & Dropbox
  'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing',
  'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp',
  'https://drive.google.com/uc?id=1AbCdEfGhIjKlMnOp&export=download',
  'https://drive.google.com/file/d/short999/view',
  'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOp&export=download&confirm=t',
  'https://drive.usercontent.google.com/other?id=1AbCdEfGhIjKlMnOp',
  'https://www.dropbox.com/s/xyz123/my_video.mp4?dl=0',
  'https://dropbox.com/scl/fi/abc/track.flac?rlkey=foo&dl=1',
  'https://www.dropbox.com/s/xyz123/notes.pdf?dl=0',

  // Internet radio directories & playlists
  'http://yp.shoutcast.com/sbin/tunein-station.pls?id=123456',
  'https://directory.shoutcast.com/sbin/tunein-station.m3u?id=999',
  'https://yp.shoutcast.com/sbin/tunein-station.xspf?id=42',
  'https://yp.shoutcast.com/sbin/tunein-station.pls?id=abc',
  'https://www.radio-browser.info/history/01234567-89AB-CDEF-0123-456789ABCDEF',
  'https://www.radio-browser.info/history/not-a-uuid',
  'https://somafm.com/groovesalad/',
  'https://somafm.com/7soul',
  'https://somafm.com/sf1033',
  'https://somafm.com/a', // <2 chars
  ...['about', 'support', 'contact', 'faq', 'news', 'listen', 'player', 'player24', 'merch', 'store',
    'donate', 'privacy', 'legal', 'playlists', 'recent', 'songhistory', 'shop', 'app', 'apps',
    'login', 'search', 'popular', 'archive'].map(p => `https://somafm.com/${p}/`),
  'https://api.somafm.com/groovesalad130.pls',
  'https://api.somafm.com/7soul128.pls',
  'https://api.somafm.com/sf1033.pls',
  'https://api.somafm.com/dronezone256.pls',
  'https://api.somafm.com/sub/groovesalad.pls',
  'http://ice1.example.com:8000/stream#internet-radio',
  'http://example.com/' + 'a'.repeat(481) + '#internet-radio', // exact 500 chars -> accepted
  'http://example.com/' + 'a'.repeat(482) + '#internet-radio', // exact 501 chars -> null
  'https://somafm.com/groovesalad#internet-radio', // somafm precedes #internet-radio
  'https://www.rcast.net/dir/12345#internet-radio', // #internet-radio precedes rcast
  'https://www.internet-radio.com/station/My_Cool.Station-1/',
  'https://www.internet-radio.com/station/.leadingdot/',
  'https://www.internet-radio.com/station/one/two/',
  'https://www.rcast.net/dir/12345/smooth-jazz',
  'https://www.rcast.net/dir/999',
  'https://www.rcast.net/dir/1234567890/ten-digits',
  'https://www.rcast.net/dir/12345/a/b',
  'https://www.radiomontecarlo.net/web-radio/rmc-80/',
  'https://www.radiomontecarlo.net/playlist/buddha-bar/',
  'https://www.radiomontecarlo.net/radio-onair/',
  'https://www.radiomontecarlo.net/radio-onair/extra/',
  'https://www.radiomontecarlo.net/web-radio/BadCase/',
  'https://ondacast.com/station/chill-lounge',
  'https://ondacast.com/fr/station/chill-lounge',
  'https://ondacast.com/fra/station/chill-lounge',
  'https://stream.example.com/live#radio',
  'https://radio.example.com/listen.pls',
  'https://radio.example.com/playlist.XSPF',

  // HLS, DASH, MPEG-TS, direct files, images
  'https://cdn.example.com/live/index.m3u8',
  'https://cdn.example.com/vod/master.M3U8?token=1',
  'https://cdn.example.com/vod/manifest.mpd',
  'https://cdn.example.com/live/stream.live.ts',
  'https://cdn.example.com/vod/recording.ts',
  ...['mp4', 'webm', 'ogv', 'ogg', 'mov', 'm4v', 'mp3', 'm4a', 'wav', 'flac', 'aac', 'opus']
    .map(ext => `https://files.example.com/media/My_Song+Title.${ext}`),
  'https://files.example.com/media/CLIP.MP4',
  ...['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'svg']
    .map(ext => `https://pics.example.com/gallery/photo.${ext}`),
  'https://files.example.com/media/' + 'long_name_'.repeat(20) + '.mp4',
  'https://files.example.com/media/playlist.mp4',
  'https://files.example.com/media/chunklist.m3u8',
  'https://files.example.com/media/dash.mpd',
  'https://files.example.com/media/%E0%A4%A.mp4',
  'https://files.example.com/'
];

const RATINGS_TABLE = [
  null,
  undefined,
  '',
  [],
  'G',
  'pg',
  ' PG-13 ',
  'TV-Y',
  'TV-Y7',
  'TV-Y7-FV',
  'TV-G',
  'TV-PG',
  'TV-14',
  'R',
  'NC-17',
  'TV-MA',
  'NR',
  'UNRATED',
  ['G', 'PG'],
  ['PG-13', 'R'],
  [{ value: 'PG' }],
  [{ code: 'TV-14' }],
  [{ value: 'TV-MA' }],
  [{ value: '', code: 'PG-13' }],
  [{ value: '', code: '' }],
  [{}],
  [{ value: 'G' }, { code: 'R' }],
  { value: 'TV-G' },
  { code: 'NC-17' },
  [null, undefined, '']
];

test('parity: browser and Node CJS require() match original across full URL and ratings tables', () => {
  const origBrowser = loadBrowser(ORIG_SRC, 'media-sources.orig.js').api;
  const builtBrowser = loadBrowser(BUILT_SRC, 'media-sources.js').api;
  const origCjs = loadNodeCjs(ORIG_SRC, 'media-sources.orig.js');
  const builtCjs = loadNodeCjs(BUILT_SRC, 'media-sources.js');

  // Also test actual Node require() of the committed built file (unless overridden by scratch path).
  const directRequire = BUILT_PATH === path.join(ROOT, 'public', 'media-sources.js')
    ? (() => { delete require.cache[BUILT_PATH]; return require(BUILT_PATH); })()
    : builtCjs;

  assert.strictEqual(builtBrowser.UNTRUSTED_MESSAGE, origBrowser.UNTRUSTED_MESSAGE);
  assert.strictEqual(builtBrowser.MATURE_MESSAGE, origBrowser.MATURE_MESSAGE);
  assert.strictEqual(builtCjs.UNTRUSTED_MESSAGE, origCjs.UNTRUSTED_MESSAGE);
  assert.strictEqual(builtCjs.MATURE_MESSAGE, origCjs.MATURE_MESSAGE);
  assert.strictEqual(directRequire.UNTRUSTED_MESSAGE, origCjs.UNTRUSTED_MESSAGE);
  assert.strictEqual(directRequire.MATURE_MESSAGE, origCjs.MATURE_MESSAGE);

  const pairs = [
    ['browser', origBrowser, builtBrowser],
    ['cjs', origCjs, builtCjs],
    ['require', origCjs, directRequire]
  ];

  for (const [mode, orig, built] of pairs) {
    // Also verify detached function calls work identically (server/media.js re-exports methods directly).
    const { detect: bDetect, matureMessage: bMatureMsg, nameFromLink: bName, youtubeId: bYt } = built;

    for (const input of URL_TABLE) {
      const origUrl = orig.parseUrl(input);
      const builtUrl = built.parseUrl(input);
      assert.strictEqual(builtUrl ? builtUrl.href : null, origUrl ? origUrl.href : null, `${mode} parseUrl(${String(input)})`);

      const origDet = orig.detect(input);
      const builtDet = bDetect(input);
      assert.deepStrictEqual(plain(builtDet), plain(origDet), `${mode} detect(${String(input)})`);

      assert.strictEqual(bName(input), orig.nameFromLink(input), `${mode} nameFromLink(${String(input)})`);
      assert.strictEqual(bYt(input), orig.youtubeId(input), `${mode} youtubeId(${String(input)})`);
      assert.strictEqual(built.isTrusted(builtDet), orig.isTrusted(origDet), `${mode} isTrusted(${String(input)})`);
      assert.strictEqual(built.needsRating(builtDet), orig.needsRating(origDet), `${mode} needsRating(${String(input)})`);
      assert.strictEqual(bMatureMsg(builtDet), orig.matureMessage(origDet), `${mode} matureMessage(obj, ${String(input)})`);
      assert.strictEqual(bMatureMsg(input), orig.matureMessage(input), `${mode} matureMessage(str, ${String(input)})`);
    }

    assert.strictEqual(built.isTrusted(null), orig.isTrusted(null));
    assert.strictEqual(built.needsRating(null), orig.needsRating(null));
    assert.strictEqual(built.matureMessage(null), orig.matureMessage(null));

    for (const r of RATINGS_TABLE) {
      assert.strictEqual(built.tubiMature(r), orig.tubiMature(r), `${mode} tubiMature(${JSON.stringify(r)})`);
    }
  }
});
