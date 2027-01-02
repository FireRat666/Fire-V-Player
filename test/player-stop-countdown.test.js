'use strict';
// A song stopped while it counts down to its start: the numbers go, and nothing plays at 0.
const test = require('node:test');
const assert = require('node:assert');
const { loadPlayer } = require('./browser-scripts.js');

test('stopping a song during its countdown ends the countdown', async () => {
  const { Player, YT } = loadPlayer();
  const shown = [];
  const did = [];
  const song = { link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Song' };
  const p = Object.create(Player.prototype);
  Object.assign(p, {
    player: {
      loadVideoById: () => did.push('load'), playVideo: () => did.push('play'), pauseVideo() {}, seekTo() {},
      getCurrentTime: () => 0, getPlayerState: () => YT.PlayerState.PLAYING, getVideoData: () => ({})
    },
    readyToPlay: true,
    currentVideo: song,
    playerData: { paused: false, currentTrack: 0, lastStartTime: Date.now() / 1000 + 1, playlist: [song] },
    core: { getId: () => 'x', isKaraoke: true, params: {}, showToast() {}, sendMessage() {} },
    showCountdown: n => shown.push(n), hideCountdown: () => shown.push('hidden'), syncAfterLoad: () => did.push('sync'), isLiveTrack: () => false
  });
  p.holdStart(1);
  await new Promise(resolve => setTimeout(resolve, 200));
  p.parseMessage(JSON.stringify({ path: 'playback-update', data: { type: 'stop', video: { playlist: [], currentTrack: 0, currentTime: 0, paused: false } } }));
  assert.equal(p.holdTimer, null);
  assert.equal(shown[shown.length - 1], 'hidden');
  shown.length = did.length = 0;
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.deepEqual(shown, []);
  assert.deepEqual(did, []);
});

for (const [how, type] of [['stopped', 'stop'], ['found stopped on connecting again', 'initial-sync']]) test(`a song ${how} is loaded again when the room plays it after a dropped connection`, () => {
  const { Player } = loadPlayer();
  const song = { link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Song' };
  const p = Object.create(Player.prototype);
  let synced = 0;
  Object.assign(p, {
    player: { loadVideoById() {} }, readyToPlay: true, initialSyncComplete: true, currentVideo: song, lastUrl: song.link,
    playerData: { paused: false, currentTrack: 0, lastStartTime: 1, playlist: [song] },
    core: { getId: () => 'x', params: {} }, playInitialSync: () => synced++
  });
  const state = (type, playlist) => p.parseMessage(JSON.stringify({ path: 'playback-update', data: { type, video: { playlist, currentTrack: 0, currentTime: 0, paused: false } } }));
  state(type, []);
  assert.equal(p.currentVideo, null);
  assert.equal(p.lastUrl, null);
  state('initial-sync', [song]);
  assert.equal(synced, 1);
});

test('turning Auto Sync off puts a speed it had changed back to normal', () => {
  const { Player } = loadPlayer();
  const p = Object.create(Player.prototype);
  let rate = 1.05;
  Object.assign(p, {
    autoSync: true, player: { getPlaybackRate: () => rate, setPlaybackRate: r => { rate = r; } },
    core: { showToast() {}, sendMessage() {} }
  });
  p.disableAutoSync();
  assert.equal(rate, 1);
});
