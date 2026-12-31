'use strict';
// When lyrics show, which line shows (src/lyrics/feed.ts), and the player page taking the host's changes.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');
const { loadPlayer } = require('./browser-scripts.js');

function loadFeed(fetchFake) {
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'src', 'lyrics', 'feed.ts')], bundle: true, format: 'cjs', write: false
  });
  const module = { exports: {} };
  const timers = [];
  vm.runInNewContext(outputFiles[0].text, {
    module, exports: module.exports, window: { MediaSources }, console: { log() {}, warn() {} }, fetch: fetchFake,
    setTimeout: f => timers.push(f), clearTimeout() {}
  });
  return { ...module.exports, timers };
}
const settle = () => new Promise(r => setImmediate(r));
const plain = v => JSON.parse(JSON.stringify(v));

test('lyrics show by themselves in karaoke, but not where the words or no song are in the picture', () => {
  const { wantsLyrics } = loadFeed();
  const yt = title => ({ link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title });
  const beat = { link: 'https://beatsaver.com/maps/3b1ff', title: 'Artist - Song' };
  assert.equal(wantsLyrics(yt('Artist - Song'), 'auto', true), true);
  assert.equal(wantsLyrics(yt('Artist - Song'), 'auto', false), false);
  assert.equal(wantsLyrics(yt('Artist - Song'), 'on', false), true);
  assert.equal(wantsLyrics(yt('Artist - Song'), 'off', true), false);
  assert.equal(wantsLyrics(yt('Artist - Song'), undefined, true), false);
  for (const words of ['(Karaoke Version)', 'Lyrics', 'カラオケ', 'con letra']) {
    assert.equal(wantsLyrics(yt(`Song ${words}`), 'auto', true), false, words);
    assert.equal(wantsLyrics(yt(`Song ${words}`), 'on', true), true, words);
  }
  assert.equal(wantsLyrics(beat, 'auto', false), true);
  assert.equal(wantsLyrics(beat, 'off', false), false);
  assert.equal(wantsLyrics({ ...yt('Song'), live: true }, 'on', true), false);
  assert.equal(wantsLyrics({ link: 'https://somafm.com/groovesalad/', title: 'Radio' }, 'on', true), false);
  assert.equal(wantsLyrics(null, 'on', true), false);
});

test('the line, its sung words and the next line follow the time', () => {
  const { lyricsAt } = loadFeed();
  const song = { track: 'Song', artist: 'Artist', lines: [
    [10000, 12000, 'We are here', [[10000, 'We '], [10500, 'are '], [11000, 'here']]],
    [12000, 14000, 'Second'],
    [40000, 42000, 'Last']
  ] };
  const at = ms => plain(lyricsAt(song, ms));
  assert.deepEqual(at(0), { line: '', sung: -1, next: '', credit: '♪ Artist - Song (lyrics from LRCLIB)' });
  assert.equal(at(5000).next, 'We are here');
  assert.deepEqual(at(10600), { line: 'We are here', sung: 7, next: 'Second', credit: '' });
  assert.equal(at(11500).sung, 11);
  assert.deepEqual(at(12000), { line: 'Second', sung: -1, next: 'Last', credit: '' });
  assert.equal(at(20000), null);
  assert.equal(at(35000).next, 'Last');
  assert.equal(at(50000), null);
});

test('a feed asks once a song, moves by the offset, takes another match and tries again after a failure', async () => {
  const asked = [];
  let fail = false;
  const { LyricsFeed, timers } = loadFeed(async url => {
    asked.push(url);
    if (fail) return { ok: false, status: 503 };
    return { ok: true, json: async () => ({ found: true, track: 'T', artist: 'A', lines: [[10000, 20000, /id=7/.test(url) ? 'other' : 'line']] }) };
  });
  const feed = new LyricsFeed('https://host');
  const video = { link: 'https://x/1.mp4', title: 'A & B', duration: 200000 };
  feed.follow(video);
  feed.follow(video);
  await settle();
  assert.deepEqual(asked, ['https://host/api/lyrics?title=A%20%26%20B&duration=200000']);
  assert.equal(feed.at(10).line, 'line');
  feed.follow({ ...video, lyrics: { offset: 5 } });
  assert.equal(feed.at(12).line, '');
  assert.equal(feed.at(15).line, 'line');
  assert.equal(asked.length, 1);
  feed.follow({ ...video, lyrics: { id: 7 } });
  assert.equal(feed.ready, true); // the old words stay until the new ones are here
  await settle();
  assert.equal(feed.at(10).line, 'other');
  fail = true;
  feed.follow({ ...video, link: 'https://x/2.mp4' });
  assert.equal(feed.ready, false);
  await settle();
  assert.equal(timers.length, 1);
  fail = false;
  timers[0]();
  await settle();
  assert.equal(feed.ready, true);
  feed.follow(null);
  assert.equal(feed.ready, false);
});

test('the player page takes the room\'s lyrics for the playing song and its viewer\'s choice', () => {
  const { Player, Commands } = loadPlayer();
  const p = Object.create(Player.prototype);
  p.core = { captions: true };
  p.playerData = { playlist: [{ link: 'a' }, { link: 'b' }] };
  p.parseMessage(JSON.stringify({ path: Commands.LYRICS_CHANGED, data: { link: 'b', lyrics: { id: 3, offset: -0.5 } } }));
  assert.deepEqual(plain(p.playerData.playlist), [{ link: 'a' }, { link: 'b', lyrics: { id: 3, offset: -0.5 } }]);
  // A previewed song's are its own, though the room plays the same one; and the other way round.
  p.previewVideo = { link: 'b' };
  p.parseMessage(JSON.stringify({ path: Commands.LYRICS_CHANGED, data: { link: 'b', lyrics: { id: 9 }, preview: true } }));
  assert.deepEqual([plain(p.previewVideo.lyrics), plain(p.playerData.playlist[1].lyrics)], [{ id: 9 }, { id: 3, offset: -0.5 }]);
  p.parseMessage(JSON.stringify({ path: Commands.LYRICS_CHANGED, data: { link: 'b', lyrics: {} } }));
  assert.deepEqual([plain(p.previewVideo.lyrics), plain(p.playerData.playlist[1].lyrics)], [{ id: 9 }, {}]);
  p.parseMessage(JSON.stringify({ path: Commands.LYRICS_MODE, data: 'off' }));
  assert.equal(p.core.lyrics, 'off');
  p.parseMessage(JSON.stringify({ path: Commands.LYRICS_MODE, data: 'nonsense' }));
  assert.equal(p.core.lyrics, 'auto');
});

test('the world\'s own video player shows the line on a panel, in place of captions, and hides it between lines', async () => {
  const { outputFiles } = esbuild.buildSync({
    stdin: { contents: "export * from './lyrics'; export { currentCaption } from './captions';", resolveDir: path.join(__dirname, '..', 'src', 'native-video'), loader: 'ts' },
    bundle: true, format: 'cjs', write: false
  });
  const module = { exports: {} };
  const labels = [];
  const el = () => ({ SetStyles() {}, text: '' });
  class UI { SetBackgroundColor() {} async CreateVisualElement() { return el(); } async CreateLabel() { labels.push(el()); return labels.at(-1); } }
  class V { constructor(...a) { this.a = a; } }
  vm.runInNewContext(outputFiles[0].text, {
    module, exports: module.exports, window: { MediaSources }, console: { log() {}, warn() {} }, setTimeout, clearTimeout,
    BS: { UI, Vector2: V, Vector3: V, Vector4: V },
    fetch: async url => { assert.match(url, /^https:\/\/host\/api\/lyrics\?title=Artist%20-%20Song&duration=0$/); return { ok: true, json: async () => ({ found: true, track: 'Song', artist: 'Artist', lines: [[1000, 2000, 'one'], [9000, 10000, 'two']] }) }; }
  });
  const { updateLyrics, currentCaption } = module.exports;
  let t = 1.5;
  let shown = null;
  const s = {
    go: {}, prepared: true, cues: [[0, 99999, 'caption']], size: () => [3.2, 1.8], localTime: () => t, overlayState: () => null, isPreview: () => false,
    currentTrack: () => ({ link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Artist - Song' }),
    core: { isKaraoke: true, lyrics: 'auto', captions: true, hostUrl: 'host', getProtocol: () => 'https', makeObject: async () => ({ AddComponent: async c => c, SetActive: on => { shown = on; } }) }
  };
  const tick = async () => { updateLyrics(s); await settle(); await settle(); };
  assert.equal(currentCaption(s), 'caption');
  await tick(); // looks them up
  await tick();
  assert.deepEqual([labels[0].text, labels[1].text, shown], ['one', 'two', true]);
  assert.equal(currentCaption(s), '');
  t = 2.5;
  await tick();
  assert.equal(shown, false);
  t = 9.5;
  await tick();
  assert.deepEqual([labels[0].text, shown, labels.length], ['two', true, 2]);
  s.core.lyrics = 'off';
  await tick();
  assert.equal(shown, false);
  assert.equal(currentCaption(s), 'caption');
});
