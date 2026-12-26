'use strict';
// The host's Shuffle Playlist: a random order after the playing video, which plays on.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Commands = require('../public/commands.js');
const playlists = require('../server/handlers/playlistHandler.js');

// A room of `count` videos playing number `currentTrack`, with the host's and a guest's sockets.
function room(count, currentTrack, fields) {
  const sent = [];
  const host = { i: 'room', u: { id: 'host' } }, guest = { i: 'room', u: { id: 'guest' } };
  const player = {
    host: host.u, locked: false, canVote: false, votes: [], sockets: [host, guest], currentTrack,
    currentTime: 42, lastStartTime: 1000, paused: false,
    playlist: Array.from({ length: count }, (_, i) => ({ link: `v${i}`, votes: 0 })), ...fields
  };
  const app = {
    videoPlayers: { room: player }, saves: 0,
    send: (ws, command, data) => sent.push({ ws, command, data }),
    updateVotes: id => playlists.updateVotes(app, id),
    async savePlayerState() { app.saves++; },
    // As App.onlyIfHost is for an action that passes no lock.
    onlyIfHost(ws, action, locked) {
      if (ws.u.id === player.host.id || locked === false) return action();
      app.send(ws, Commands.ERROR);
    }
  };
  return { app, player, host, guest, sent, links: () => player.playlist.map(v => v.link) };
}

test('the playing video goes to the top and plays on, with every other video after it', async () => {
  const r = room(30, 12);
  const before = r.links();
  await playlists.shufflePlaylist(r.app, r.host);
  assert.equal(r.player.currentTrack, 0);
  assert.equal(r.links()[0], 'v12');
  assert.deepEqual(r.links().sort(), before.slice().sort());
  assert.notDeepEqual(r.links().slice(1), before.filter(l => l !== 'v12'));
  assert.deepEqual([r.player.currentTime, r.player.lastStartTime, r.player.paused], [42, 1000, false]);
  // Everyone gets the new order, not a track change, which would start the video again.
  assert.deepEqual(r.sent.map(s => [s.ws, s.command]), [[r.host, Commands.PLAYLIST_UPDATED], [r.guest, Commands.PLAYLIST_UPDATED]]);
  assert.equal(r.sent[0].data.playlist, r.player.playlist);
  assert.equal(r.sent[0].data.currentTrack, 0);
  assert.equal(r.app.saves, 1);
});

test('only the host can shuffle, even while everyone may add', async () => {
  const r = room(10, 0);
  const before = r.links();
  await playlists.shufflePlaylist(r.app, r.guest);
  assert.deepEqual(r.links(), before);
  assert.deepEqual(r.sent.map(s => [s.ws, s.command]), [[r.guest, Commands.ERROR]]);
  assert.equal(r.app.saves, 0);
});

test('a short playlist always plays on in another order', async () => {
  // By the video playing: what follows it plays in the other order than it would have.
  const expected = [['v0', 'v2', 'v1'], ['v1', 'v0', 'v2'], ['v2', 'v1', 'v0']];
  for (let n = 0; n < 60; n++) {
    const r = room(3, n % 3);
    await playlists.shufflePlaylist(r.app, r.host);
    assert.deepEqual(r.links(), expected[n % 3]);
  }
});

test('the playing video was last and just removed: the rest is shuffled, and none of it is made current', async () => {
  for (const canVote of [false, true]) {
    const r = room(5, 5, { canVote });
    await playlists.shufflePlaylist(r.app, r.host);
    assert.deepEqual(r.links().sort(), ['v0', 'v1', 'v2', 'v3', 'v4']);
    assert.equal(r.player.currentTrack, 5);
    assert.equal(r.sent[0].data.currentTrack, 5);
  }
});

test('too few videos to shuffle: the host is told and nothing moves', async () => {
  for (const count of [0, 1, 2]) {
    const r = room(count, count ? count - 1 : 0);
    const before = r.links(), track = r.player.currentTrack;
    await playlists.shufflePlaylist(r.app, r.host);
    assert.deepEqual(r.links(), before);
    assert.equal(r.player.currentTrack, track);
    assert.deepEqual(r.sent.map(s => s.command), [Commands.ERROR]);
    assert.ok(r.sent[0].data.message);
  }
});

test('with voting on, the most votes still play first', async () => {
  const r = room(12, 0, { canVote: true });
  const vote = (i, isDown) => ({ u: { id: `u${i}` }, isDown, video: r.player.playlist[i] });
  r.player.votes = [vote(7, false), vote(3, true)];
  await playlists.shufflePlaylist(r.app, r.host);
  const links = r.links();
  assert.equal(links[0], 'v0');
  assert.equal(links[1], 'v7');
  assert.equal(links[11], 'v3');
});

test('every panel language has the button', () => {
  const sandbox = {};
  vm.createContext(sandbox);
  const run = f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8'), sandbox);
  run('i18n.js');
  const codes = vm.runInContext('FVP_LANGUAGES.map(l => l[0])', sandbox).filter(c => c !== 'en');
  for (const code of codes) {
    run(`i18n/${code}.js`);
    assert.ok(vm.runInContext('FVP_STRINGS', sandbox)[code]['Shuffle Playlist'], code);
  }
});
