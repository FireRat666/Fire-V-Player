'use strict';
// Links to music sites (public/media-sources.js), SoundCloud's and Mixcloud's players
// (src/media-players/music-widgets.ts), Audiomack's page as the screen (src/native-video), and the
// panel's search of SoundCloud and Audiomack on their own sites. What the server does is in
// server-music.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');
const { load } = require('./browser-scripts.js');

const plain = v => JSON.parse(JSON.stringify(v));
const source = p => path.join(__dirname, '..', 'src', p);

test('songs are told from the sites\' other pages', () => {
  for (const [link, type, id] of [
    ['https://soundcloud.com/billieeilish/bad-guy?si=abc&utm_source=clipboard', 'soundcloud', 'billieeilish/bad-guy'],
    ['https://m.soundcloud.com/a/b/s-AbC123xyz', 'soundcloud', 'a/b/s-AbC123xyz'],
    ['https://audiomack.com/taylor-swift/song/the-fate-of-ophelia-9374726', 'audiomack', 'taylor-swift/the-fate-of-ophelia-9374726'],
    ['https://audiomack.com/embed/a/song/b', 'audiomack', 'a/b'],
    ['https://audiomack.com/song/a/b', 'audiomack', 'a/b'],
    ['https://www.mixcloud.com/dj/a-show/', 'mixcloud', 'dj/a-show'],
    ['https://audius.co/dj/a-song-1', 'audius', 'dj/a-song-1'],
    ['https://www.jiosaavn.com/song/demons/Qw9edk1hY0Y', 'hayasaka', 'Qw9edk1hY0Y'],
    ['https://m.jiosaavn.com/song/demons/Qw9edk1hY0Y', 'hayasaka', 'Qw9edk1hY0Y'],
    ['https://www.monochrome.st/track/154150918357520384', 'monochrome', '154150918357520384'],
    ['https://monochrome.tf/track/154150918357520384', 'monochrome', '154150918357520384']
  ]) {
    const m = MediaSources.detect(link);
    assert.deepEqual([m && m.type, m && m.id], [type, id], link);
    assert.equal(MediaSources.isTrusted(m), true, link);
  }
  for (const link of [
    'https://soundcloud.com/billieeilish', 'https://soundcloud.com/billieeilish/sets/album', 'https://soundcloud.com/search/sounds?q=x',
    'https://soundcloud.com/billieeilish/likes', 'https://soundcloud.com/a/b/c', 'https://audiomack.com/a/album/b', 'https://audiomack.com/a',
    'https://audiomack.com/search?q=x', 'https://www.mixcloud.com/dj/', 'https://www.mixcloud.com/discover/house/', 'https://audius.co/dj/playlist/x',
    'https://soundcloud.com.evil.test/a/b', 'https://www.jiosaavn.com/', 'https://www.jiosaavn.com/album/some-album/a',
    'https://www.jiosaavn.com/song/a', 'https://www.jiosaavn.com/song/a/b/c', 'https://jiosaavn.com.evil.test/song/a/b',
    'https://www.jiosaavn.com.evil.test/song/a/b', 'https://monochrome.st/', 'https://monochrome.st/track/a',
    'https://monochrome.st/track/123', 'https://monochrome.st/track/154150918357520384/x',
    'https://monochrome.st.evil.test/track/154150918357520384'
  ]) {
    const m = MediaSources.detect(link);
    assert.ok(!m || !['soundcloud', 'audiomack', 'mixcloud', 'audius', 'hayasaka', 'monochrome'].includes(m.type), link);
  }
});

test('lyrics show on songs, and in karaoke on any sound file', () => {
  const out = esbuild.buildSync({ entryPoints: [source('lyrics/feed.ts')], bundle: true, format: 'cjs', write: false }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(out, { module, exports: module.exports, window: { MediaSources }, console });
  const { wantsLyrics } = module.exports;
  const v = (link, title = 'A - B (Karaoke Version)') => ({ link, title });
  assert.equal(wantsLyrics(v('https://soundcloud.com/some-user/a-song'), 'auto', false), true);
  assert.equal(wantsLyrics(v('https://www.jiosaavn.com/song/demons/Qw9edk1hY0Y'), 'auto', false), true);
  assert.equal(wantsLyrics(v('https://monochrome.st/track/154150918357520384'), 'auto', false), true);
  assert.equal(wantsLyrics(v('https://audiomack.com/a/song/b'), 'auto', true), true);
  assert.equal(wantsLyrics(v('https://archive.org/download/x/a%20b.mp3'), 'auto', true), true);
  assert.equal(wantsLyrics(v('https://archive.org/download/x/a%20b.mp3'), 'auto', false), false);
  assert.equal(wantsLyrics(v('https://www.mixcloud.com/a/b/'), 'on', true), false);
  assert.equal(wantsLyrics(v('https://soundcloud.com/a/b'), 'off', true), false);
});

/** The two players, with a made-up page, clock and widgets. `calls` is what the widget was told. */
function widgets(canUnlock = false) {
  const out = esbuild.buildSync({ entryPoints: [source('media-players/music-widgets.ts')], bundle: true, format: 'cjs', write: false }).outputFiles[0].text;
  const calls = [];
  const on = {};
  const clock = { now: 0 };
  const timers = [];
  let sound = { policy: 'ALLOW' };
  let seekOk = true;
  let paused = false;
  let at = 0;
  const event = name => ({ on: f => { on[name] = f; } });
  const element = () => ({ style: {}, addEventListener(n, f) { this[`on${n}`] = f; }, remove() { this.gone = true; }, set src(v) { this._src = v; if (this.onload) this.onload(); }, get src() { return this._src; } });
  const window = {
    SC: { Widget: () => ({
      bind: (n, f) => { on[n] = f; }, play: () => calls.push('play'), pause: () => calls.push('pause'), seekTo: ms => calls.push(['seek', ms]),
      setVolume: v => calls.push(['volume', v]), getDuration: f => f(200000), getPosition: f => f(at), isPaused: f => f(paused), getCurrentSound: f => f(sound)
    }) },
    Mixcloud: { PlayerWidget: () => ({
      ready: Promise.resolve(), events: { progress: event('progress'), play: event('play'), pause: event('pause'), ended: event('ended'), error: event('error') },
      play: async () => calls.push('play'), pause: async () => calls.push('pause'), seek: async s => { calls.push(['seek', s]); return seekOk; },
      getPosition: async () => 5, getDuration: async () => 3600, setVolume: v => calls.push(['volume', v])
    }) }
  };
  const module = { exports: {} };
  vm.runInNewContext(out, {
    module, exports: module.exports, window, console, performance: { now: () => clock.now }, URL,
    navigator: { requestMediaKeySystemAccess: async () => { if (!canUnlock) throw new Error('no'); } }, encodeURIComponent,
    document: { createElement: element, head: { appendChild(s) { if (s.onload) s.onload(); } }, querySelector: () => null },
    setInterval: (f, ms) => { timers.push([f, ms]); return 1; }, clearInterval() {}, setTimeout: (f, ms) => { if (ms < 1000) setImmediate(f); else timers.push([f, ms]); return 1; }, clearTimeout() {}
  });
  const said = [];
  const opts = (extra = {}) => ({
    container: { appendChild() {} }, start: 0, volume: 40, muted: false, link: 'x',
    onError: (m, notice) => said.push([m, !!notice]), onDuration: () => {}, onStateChange() {}, ...extra
  });
  return { ...module.exports, calls, on, clock, timers, said, opts, setSound: s => { sound = s; }, setPlace: (p, ms) => { paused = p; at = ms; }, refuseSeeks: () => { seekOk = false; } };
}
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };

test('SoundCloud follows the room, and says when a song is only a preview', async () => {
  const w = widgets();
  w.setSound({ policy: 'SNIP' });
  const s = new w.SoundCloudSource(w.opts({ start: 30 }), { type: 'soundcloud', id: 'a/b' });
  await settle();
  assert.match(s.frame.src, /^https:\/\/w\.soundcloud\.com\/player\/\?url=https%3A%2F%2Fsoundcloud\.com%2Fa%2Fb&/);
  assert.deepEqual(w.calls, []); // nothing until it's ready
  w.on.ready();
  assert.deepEqual(plain(w.calls), [['volume', 40], ['seek', 30000], 'play']);
  assert.match(w.said[0][0], /30 second preview/);
  assert.equal(w.said[0][1], true); // it plays on
  w.on.play();
  w.on.playProgress({ currentPosition: 31000 });
  w.clock.now += 2000;
  assert.equal(s.time(), 33); // between its reports
  s.setMuted(true);
  s.seek(60);
  s.pause();
  assert.deepEqual(plain(w.calls.slice(3)), [['volume', 0], ['seek', 60000], 'pause']);
  w.setPlace(true, 60000); // its pause event didn't come
  s.poll();
  assert.equal(s.state(), 2);
  w.setPlace(false, 90000);
  s.poll();
  assert.deepEqual([s.state(), s.time()], [1, 90]);
  w.on.finish();
  assert.equal(s.state(), 0);
  s.destroy();
  assert.ok(s.frame.gone && s.cover.gone);
});

test("a player that won't start is left to the viewer to click, and covered again once it plays", async () => {
  const w = widgets();
  let clicks = 0;
  let shown = 0;
  const s = new w.SoundCloudSource(w.opts({ requestClick: () => clicks++, showPage: () => shown++ }), { type: 'soundcloud', id: 'a/b' });
  await settle();
  // It never says it's ready: a check in its place ("are you a robot?") can be clicked, before it's given up on.
  const [wait] = w.timers.find(([, ms]) => ms === 15000);
  const [, giveUp] = w.timers.find(([, ms]) => ms > 15000);
  assert.equal(giveUp, 60000);
  wait();
  assert.deepEqual([shown, s.cover.style.display, w.said.length], [1, 'none', 0]);
  w.on.ready();
  w.on.play();
  assert.equal(s.cover.style.display, '');
  // Ready, but not playing: three clicks for it, then none, as they'd spoil what the viewer is doing.
  w.on.pause();
  const [tick] = w.timers.find(([, ms]) => ms === 4000);
  for (let i = 0; i < 9; i++) tick();
  assert.deepEqual([clicks, shown, s.cover.style.display], [3, 2, 'none']);
  s.pause();
  tick();
  assert.equal(clicks, 3);
});

test('a copy-protected SoundCloud song says so where the browser cannot play it, and plays where it can', async () => {
  for (const can of [false, true]) {
    const w = widgets(can);
    w.setSound({ policy: 'MONETIZE', media: { transcodings: [{ format: { protocol: 'ctr-encrypted-hls' } }, { format: { protocol: 'cbc-encrypted-hls' } }] } });
    new w.SoundCloudSource(w.opts(), { type: 'soundcloud', id: 'a/b' });
    await settle();
    w.on.ready();
    await settle();
    assert.equal(w.said.length, can ? 0 : 1);
    if (!can) assert.match(w.said[0][0], /copy-protects/);
  }
});

test('Mixcloud goes back to where it is when it refuses to move', async () => {
  const w = widgets();
  w.refuseSeeks();
  const s = new w.MixcloudSource(w.opts(), { type: 'mixcloud', id: 'dj/show' });
  s.pause(); // as MediaSwitch does for a paused room
  await settle();
  assert.match(s.frame.src, /feed=%2Fdj%2Fshow%2F/);
  s.seek(100);
  await settle();
  assert.equal(s.time(), 5);
  assert.ok(!w.calls.includes('play'));
  // A move made before it played, which it ignored, is made again once.
  const moves = () => w.calls.filter(c => c[0] === 'seek').length;
  const n = moves();
  s.seek(100);
  s.play();
  w.on.play();
  w.on.progress(1);
  w.on.progress(2);
  assert.equal(moves(), n + 2);
  assert.deepEqual(plain(w.calls[0]), ['volume', 0.4]); // its volume is 0 to 1
});

test('an Audiomack song is the screen\'s own page in a world', () => {
  const s = load();
  const link = 'https://audiomack.com/a/song/b';
  const core = Object.assign(Object.create(s.Core.prototype), { inWorld: () => true, params: {}, allowMature: false, allowUntrusted: false });
  s.sandbox.window.isBanter = true;
  s.sandbox.BS = { Browser: class {} };
  assert.equal(core.wantsNativeScreen(link), true); // whatever the world allows, unlike Bilibili
  assert.equal(core.wantsNativeScreen('https://www.bilibili.com/video/BV1xx411c7mD'), false);
  core.browserFiles = new Map([[link, 'setup failed']]);
  assert.equal(core.wantsNativeScreen(link), false);
});

test('Audiomack\'s page: its sound is caught as it starts, and follows the room', () => {
  const out = esbuild.buildSync({ entryPoints: [source('native-video/constants.ts')], bundle: true, format: 'cjs', write: false }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(out, { module, exports: module.exports });
  const sent = [];
  let tick = null;
  let audio = null;
  class HTMLMediaElement {
    constructor() { Object.assign(this, { id: 'audiomack-player-1', paused: true, ended: false, readyState: 4, currentTime: 0, duration: 226, volume: 1 }); }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const window = { O: { sendMessage: (_, m) => sent.push(JSON.parse(m)) } };
  const cover = { style: {}, addEventListener() {} };
  vm.runInNewContext(module.exports.AUDIOMACK_SCRIPT, {
    window, HTMLMediaElement, Date, isFinite, JSON,
    document: { body: { appendChild() {} }, createElement: () => cover, querySelector: () => ({ click() { audio = audio || new HTMLMediaElement(); audio.play(); } }) },
    setInterval: f => { tick = f; }
  });
  assert.equal(sent[0].type, 'hello');
  window.__fvpBili.set({ play: false, volume: 0.5, seek: 0, seekN: 0 });
  assert.equal(audio.volume, 0); // loading it makes no sound
  tick();
  assert.equal(audio.paused, true); // and the room is paused
  window.__fvpBili.set({ play: true, volume: 0.5, seek: 120, seekN: 1 });
  assert.deepEqual([audio.paused, audio.volume, audio.currentTime], [false, 0.5, 120]);
  assert.deepEqual([sent.at(-1).ready, sent.at(-1).t, sent.at(-1).dur, sent.at(-1).seekN], [true, 120, 226, 1]);
  window.__fvpBili.set({ play: false, volume: 0.5, seek: 120, seekN: 1 });
  assert.equal(audio.paused, true);
});
