'use strict';
// Removing a video takes off the one the host pressed, wherever it is by the time the server hears.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const handler = require('../server/handlers/playlistHandler.js');

function room(links, currentTrack) {
  const host = { i: 'r', sent: [] };
  const player = { playlist: links.map(link => ({ link })), currentTrack, currentTime: 50, lastStartTime: 1, paused: false, sockets: [host], votes: [], singers: [] };
  const app = {
    videoPlayers: { r: player }, calls: [],
    onlyIfHost: (ws, fn) => fn(),
    send: (ws, path_, data) => ws.sent.push([path_, data]),
    savePlayerState: async () => app.calls.push('save'),
    updateClients: (i, type) => app.calls.push(type),
    holdForReady: () => app.calls.push('hold'),
    resetBrowserIfNeedBe: () => {}
  };
  return { app, host, player, left: () => player.playlist.map(v => v.link).join('') };
}

test('the video named is removed, though the list moved since', async () => {
  const r = room(['a', 'b', 'c', 'd'], 2);
  await handler.removePlaylistItem(r.app, r.host, { index: 0, link: 'b' });
  assert.equal(r.left(), 'acd');
  assert.equal(r.player.currentTrack, 1);
  assert.deepEqual(r.host.sent, [['item-removed', { index: 1, newCurrentTrack: 1 }]]);
});

test('one that is already gone removes nothing', async () => {
  const r = room(['a', 'b'], 0);
  await handler.removePlaylistItem(r.app, r.host, { index: 1, link: 'z' });
  assert.equal(r.left(), 'ab');
  assert.equal(r.host.sent[0][0], 'does-not-exist');
});

test('of two with one link, the one pressed goes', async () => {
  const r = room(['a', 'b', 'a'], 1);
  await handler.removePlaylistItem(r.app, r.host, { index: 2, link: 'a' });
  assert.equal(r.left(), 'ab');
});

test('an older panel sends only the place; anything else is ignored', async () => {
  const r = room(['a', 'b', 'c'], 0);
  for (const bad of [null, undefined, '1', 1.5, NaN, -1, 3]) await handler.removePlaylistItem(r.app, r.host, bad);
  assert.equal(r.left(), 'abc');
  await handler.removePlaylistItem(r.app, r.host, 1);
  assert.equal(r.left(), 'ac');
});

test('the playing one: the next plays from its start, and after the last one the first', async () => {
  const r = room(['a', 'b', 'c'], 1);
  await handler.removePlaylistItem(r.app, r.host, { index: 1, link: 'b' });
  assert.equal(r.player.currentTrack, 1);
  const [name, data] = r.host.sent[0];
  assert.equal(name, 'track-changed');
  assert.equal(data.track.link, 'c');
  assert.equal(data.newCurrentTime, 0);
  assert.equal(data.playlist.length, 2);
  assert.ok(Math.abs(r.player.lastStartTime - Date.now() / 1000) < 5);
  await handler.removePlaylistItem(r.app, r.host, { index: 1, link: 'c' });
  assert.equal(r.player.currentTrack, 0);
  await handler.removePlaylistItem(r.app, r.host, { index: 0, link: 'a' });
  assert.ok(r.app.calls.includes('stop'), 'nothing left stops it');
});

test('a message may be at most 1 MiB', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '../server/app.js'), 'utf8'), /maxPayload: 1024 \* 1024/);
});

test('skipping past the end stops at it, so the next video starts from its beginning', async () => {
  const r = room(['a', 'b'], 0);
  const now = Date.now() / 1000;
  Object.assign(r.player.playlist[0], { duration: 60000 });
  r.player.lastStartTime = now - 58;
  await require('../server/handlers/hostHandler.js').hostSkip(r.app, r.host, true);
  const [name, data] = r.host.sent[0];
  assert.equal(name, 'host-seek');
  assert.equal(data.newCurrentTime, 60);
  assert.ok(Math.abs(data.skipped - 2) < 0.5);
  assert.ok(Math.abs(r.player.lastStartTime - (now - 60)) < 0.5);
});
