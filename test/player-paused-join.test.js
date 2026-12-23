'use strict';
// A YouTube track loaded while the host has it paused (joining a paused room): paused straight
// after loading, YouTube never loads it and the screen stays black, so it plays muted until its
// first frame is up, then pauses where the room is.
const test = require('node:test');
const assert = require('node:assert');
const { loadPlayer } = require('./browser-scripts.js');

const LINK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const ID = 'dQw4w9WgXcQ';

function page({ paused = true, mute = 'false' } = {}) {
  const { Player, YT, Commands } = loadPlayer();
  const did = [];
  let videoId = 'default';
  const p = Object.create(Player.prototype);
  Object.assign(p, {
    player: {
      loadVideoById: (id, t) => { videoId = id; did.push(`load ${t}`); },
      playVideo: () => did.push('play'), pauseVideo: () => did.push('pause'),
      seekTo: t => did.push(`seek ${t}`), mute: () => did.push('mute'), unMute: () => did.push('unmute'),
      getVideoData: () => ({ video_id: videoId }), getCurrentTime: () => 0, getPlayerState: () => YT.PlayerState.PLAYING
    },
    playerData: { paused, currentTrack: 0, playlist: [{ link: LINK, title: 'Song', duration: 200 }] },
    readyToPlay: true,
    core: { getId: () => ID, params: { mute, volume: 100 }, showToast() {}, sendMessage() {} },
    restartLoading() {}, setVolume() {}, applyCaptions() {}, reportLivePosition() {}, isLiveTrack: () => false
  });
  p.yt = p.player;
  const playing = () => p.onYouTubeState({ data: YT.PlayerState.PLAYING });
  return { p, did, playing, Commands, clear: () => did.splice(0) };
}

test('joining a paused room plays the track muted, then pauses at the room\'s point once its frame is up', () => {
  const { p, did, playing, clear } = page();
  p.playVidya(0, 42, true);
  assert.deepEqual(did, ['load 42', 'mute', 'play']);
  clear();
  playing();
  assert.deepEqual(did, ['pause', 'seek 42', 'unmute']);
  assert.equal(p.pausedFrame, null);
  clear();
  playing(); // played again later (the host resumed): left alone
  assert.deepEqual(did, []);
  clearTimeout(p.pausedFrameTimer);
});

test('a viewer who has muted stays muted after the frame', () => {
  const { p, did, playing, clear } = page({ mute: 'true' });
  p.playVidya(0, 10, true);
  clear();
  playing();
  assert.deepEqual(did, ['pause', 'seek 10', 'mute']);
});

test('the host resuming before the frame is up lets it play on, with its sound', () => {
  const { p, did, clear } = page();
  p.playVidya(0, 42, true);
  clear();
  p.parseMessage(JSON.stringify({ path: 'pause-state-changed', data: { paused: false, currentTime: 42, lastStartTime: 0 } }));
  assert.equal(p.pausedFrame, null);
  assert.ok(did.includes('unmute'));
  assert.ok(!did.includes('pause'));
  clearTimeout(p.resumeSyncTimer);
});

test('a host seek while the frame loads moves where it pauses, without pausing it early', () => {
  const { p, did, playing, clear } = page();
  p.playVidya(0, 42, true);
  clear();
  p.holdPausedAt(90);
  assert.deepEqual(did, []);
  playing();
  assert.deepEqual(did, ['pause', 'seek 90', 'unmute']);
});

test('a paused live video opening at its live point pauses there, moved by skips made while it loads', () => {
  for (const [skips, expected] of [[[], ['pause', 'unmute']], [['SKIP_FORWARD', 'SKIP_BACK', 'SKIP_BACK'], null]]) {
    const { p, did, playing, clear, Commands } = page();
    p.startAt = () => undefined; // its live point isn't known yet
    p.playVidya(0, 42, true);
    assert.equal(did[0], 'load undefined'); // YouTube opens it at the live point
    p.player.getCurrentTime = () => 9000;
    skips.forEach(s => p.parseMessage(JSON.stringify({ path: Commands[s] })));
    const by = p.pausedFrame.skip;
    assert.equal(by < 0, skips.length > 0);
    clear();
    playing();
    assert.deepEqual(did, expected || ['pause', `seek ${9000 + by}`, 'unmute']);
    clearTimeout(p.pausedFrameTimer);
  }
});

test('a playing room still just plays', () => {
  const { p, did } = page({ paused: false });
  p.playVidya(0, 5, true);
  assert.deepEqual(did, ['load 5', 'play']);
  assert.equal(p.pausedFrame, undefined);
});

test('no frame within the limit: it pauses at the room\'s point anyway', () => {
  const { p, did, clear } = page();
  p.playVidya(0, 42, true);
  clear();
  p.endPausedFrame(true); // what the timer does
  assert.deepEqual(did, ['pause', 'seek 42', 'unmute']);
});
