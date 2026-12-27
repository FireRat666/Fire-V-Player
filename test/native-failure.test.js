'use strict';
// The SDK's player stopping for good: its reason reaches the log and the viewer, the browser takes
// over at once, and that video stays there until the room's next video or Reload Screen.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./browser-scripts.js');

const LINK = 'https://www.youtube.com/watch?v=31crA53Dgu0';
const OTHER = 'https://www.youtube.com/watch?v=uo35R9zQsAI';
const REASON = 'rr3.googlevideo.com answered 403';

// A loaded screen that polls Unity, whose answers are `said`.
function screen(said, pushed) {
  const { sandbox, FireNativeScreen } = load();
  const lines = [], went = [], keep = (...a) => lines.push(a.join(' '));
  sandbox.console = { log: keep, warn: keep };
  sandbox.BS = { PN: { isPlaying: 'isPlaying', isPrepared: 'isPrepared', duration: 'duration', failure: 'failure' } };
  const vp = { time: 3.4, failure: pushed, GetProperty: async n => said[n], PlayToggle() { went.push('toggle'); } };
  const s = Object.assign(Object.create(FireNativeScreen.prototype), {
    core: { playFileInBrowser: (link, why, reason) => went.push([link, why, reason]), isKaraoke: false },
    vp, link: LINK, youtubeId: '31crA53Dgu0', height: 720, prepared: true, durationReported: true, lastRaw: 3.4,
    state: { isPrepared: true, isPlaying: false, duration: 217 }, lastToggleAt: -Infinity, holdUntil: 0,
    baseTime: 3.4, baseAt: performance.now(), wantPaused: false, isPreview: () => false
  });
  return { s, lines, went };
}

test('a failure Unity answers with sends the video to the browser at once, with the reason logged', async () => {
  const { s, lines, went } = screen({ isPlaying: false, failure: REASON });
  await s.poll();
  assert.deepEqual(went, [[LINK, 'player failed', REASON]]);
  assert.ok(lines.some(l => l.includes(REASON) && l.includes('loaded, at 3.4s') && l.includes('720p')), lines.join('\n'));
  await s.poll();
  assert.equal(went.filter(Array.isArray).length, 1); // once
});

test('one the SDK sent by itself counts too, even while Unity is still said to play', async () => {
  const { s, went } = screen({ isPlaying: true }, REASON);
  s.state.isPlaying = true;
  await s.poll();
  assert.deepEqual(went, [[LINK, 'player failed', REASON]]);
});

test('no reason (or an SDK that can\'t say) changes nothing', async () => {
  for (const none of [undefined, '', new String()]) {
    const { s, went } = screen({ isPlaying: false, failure: none }, none);
    await s.poll();
    assert.deepEqual(went, ['toggle']); // only asked to play, as before
  }
});

function core() {
  const s = load();
  const notices = [], forgotten = [], made = [];
  s.sandbox.BS = { Browser() {}, VideoPlayer() {} };
  s.sandbox.FireYouTubeResolver = class {};
  s.setScreenClass(class { constructor(c, link) { this.link = link; made.push(link); } destroy() {} hasPlayed() { return false; } resync() {} });
  s.sandbox.window.isBanter = true;
  const c = Object.create(s.Core.prototype);
  Object.assign(c, {
    params: { 'youtube-native': 'true' }, screenReady: true, browser: null, ytResolver: { forget: id => forgotten.push(id) },
    player: { playlist: [{ link: LINK }, { link: OTHER }], currentTrack: 0 },
    inWorld: () => true, notice: t => notices.push(t), syncSecondScreens() {}, handOver: () => ({}),
    createBrowser() { this.browser = {}; }, browserUrl: () => '', removeBrowser() { this.browser = null; }, wantsRealAudio: () => false
  });
  return { c, notices, forgotten, made, Commands: s.Commands };
}

test('a failed video stays in the browser; the next one tries the world\'s player first', () => {
  const { c, notices, forgotten, made, Commands } = core();
  c.updateScreen();
  assert.deepEqual(made, [LINK]);
  c.playFileInBrowser(LINK, 'player failed', REASON);
  assert.equal(c.nativeScreen, null);
  c.updateScreen({ path: Commands.HOST_SEEK });
  c.browserYouTubeStuck(LINK); // stuck in the browser too: still no way back
  assert.deepEqual(made, [LINK]);
  c.player.currentTrack = 1;
  c.updateScreen({ path: Commands.TRACK_CHANGED });
  assert.deepEqual(made, [LINK, OTHER]);
  assert.ok(notices[0].includes(REASON));
  assert.ok(!/rest of your visit/.test(notices[0]));
  assert.deepEqual(forgotten, ['31crA53Dgu0']); // looked up afresh the next time it's played
});

test('two failures, even with smooth play between, keep YouTube in the browser for the visit, until Reload Screen', () => {
  const { c, notices, made } = core();
  c.updateScreen();
  c.playFileInBrowser(LINK, 'never started');
  c.player.currentTrack = 1;
  c.updateScreen();
  c.youtubeNativePlayed();
  c.playFileInBrowser(OTHER, 'player failed', REASON);
  assert.equal(c.youtubeNativeOff, true);
  assert.match(notices[1], /rest of your visit/);
  c.player.currentTrack = 0;
  c.updateScreen();
  c.browserYouTubeStuck(LINK);
  assert.deepEqual(made, [LINK, OTHER]);
  c.reloadScreen();
  assert.deepEqual(made, [LINK, OTHER, LINK]);
  c.playFileInBrowser(LINK, 'player failed', REASON); // once more is enough after that
  assert.equal(c.youtubeNativeOff, true);
});

test('a preview in between doesn\'t give the failed video another go, Reload Screen does', () => {
  const { c, made } = core();
  c.updateScreen();
  c.playFileInBrowser(LINK, 'cut off');
  c.previewVideo = { link: OTHER };
  c.updateScreen();
  c.previewVideo = null;
  c.updateScreen();
  assert.equal(c.nativeScreen, null);
  assert.deepEqual(made, [LINK, OTHER]);
  c.reloadScreen();
  assert.equal(c.nativeScreen.link, LINK);
});

test('a video the world\'s player can\'t play (live) stays in the browser when it comes up again', () => {
  const { c, made } = core();
  c.updateScreen();
  c.playFileInBrowser(LINK, 'live');
  c.player.currentTrack = 1;
  c.updateScreen();
  c.player.currentTrack = 0;
  c.updateScreen();
  assert.deepEqual(made, [LINK, OTHER]);
});
