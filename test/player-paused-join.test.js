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
  for (const [skips, expected] of [[[], ['pause', 'unmute']], [['SKIP_FORWARD', 'SKIP_BACK', 'SKIP_BACK'], ['pause', 'seek 8995', 'unmute']]]) {
    const { p, did, playing, clear, Commands } = page();
    p.startAt = () => undefined; // its live point isn't known yet
    p.playVidya(0, 42, true);
    assert.equal(did[0], 'load undefined'); // YouTube opens it at the live point
    p.player.getCurrentTime = () => 9000;
    skips.forEach(s => p.parseMessage(JSON.stringify({ path: Commands[s] })));
    assert.equal(p.pausedFrame.skip, skips.length ? -5 : 0);
    clear();
    playing();
    assert.deepEqual(did, expected);
    clearTimeout(p.pausedFrameTimer);
  }
});

test('a playlist shuffled before the player is ready: the waiting track change takes the new order, and its own times', () => {
  const { p, did, clear, Commands } = page({ paused: false });
  const other = { link: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', title: 'Other', duration: 200 };
  const song = p.playerData.playlist[0];
  p.readyToPlay = false;
  p.core.fixTrackMismatch = (state, data) => assert.equal(state.playlist[data.newTrackIndex].link, data.track.link);
  const send = (path, data) => p.parseMessage(JSON.stringify({ path, data }));
  send(Commands.TRACK_CHANGED, { newTrackIndex: 1, track: song, paused: false, newLastStartTime: 1000, newCurrentTime: 7, playlist: [other, song] });
  send(Commands.PLAYLIST_UPDATED, { playlist: [song, other], currentTrack: 0 });
  clear();
  p.startPlaying();
  clearInterval(p.holdTimer);
  clearTimeout(p.resumeSyncTimer);
  clearTimeout(p.syncTimeout);
  assert.equal(did[0], 'load 7');
  assert.equal(p.playerData.currentTrack, 0);
  assert.equal(p.playerData.lastStartTime, 1000);
  assert.equal(p.playerData.playlist.map(v => v.title).join(), 'Song,Other');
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

test('connected again, the page plays what the room does now', () => {
  const { p, did, clear } = page({ paused: false });
  const OTHER = { link: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', title: 'Next', duration: 200000 };
  const now = Date.now() / 1000;
  const sync = video => p.parseMessage(JSON.stringify({ path: 'playback-update', data: { type: 'initial-sync', video: { currentTrack: 0, paused: false, currentTime: 60, lastStartTime: now - 60, ...video } } }));
  const song = p.playerData.playlist[0];
  p.syncAfterLoad = () => did.push('sync');
  p.holdPausedAt = t => did.push(`hold ${t}`);
  p.playVidya(0, 5, true);
  p.initialSyncComplete = true;
  clear();
  sync({ playlist: [song] }); // nothing changed (Refresh): the viewer's screen is left alone
  assert.deepEqual(did, []);
  sync({ playlist: [OTHER] });
  assert.ok(did.includes('load 60') || did.some(d => /^load 60/.test(d)), did.join());
  assert.equal(p.currentVideo.link, OTHER.link);
  clear();
  sync({ playlist: [OTHER], paused: true });
  assert.deepEqual(did, ['hold 60']);
  clear();
  sync({ playlist: [OTHER] });
  assert.deepEqual(did, ['play', 'sync']);
  clear();
  sync({ playlist: [] });
  assert.deepEqual(did, ['load 0']);
});
