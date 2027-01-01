'use strict';
// A cleared playlist stays empty for those who were there, until they join again; whoever joins an
// empty room still gets the world's default playlist. With the whole server app, its database and
// YouTube stubbed.

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const at = p => path.join(__dirname, '..', 'server', p);
const stub = (file, exports) => {
  const m = new Module(file);
  m.exports = exports;
  m.loaded = true;
  require.cache[require.resolve(file)] = m;
};
const saved = new Map();
stub(at('db.js'), { initializeDatabase: () => new Promise(() => {}) }); // never starts listening
stub(at('models/index.js'), { PlayerState: { findByPk: async id => saved.get(id) || null, upsert: async r => { saved.set(r.instanceId, JSON.parse(JSON.stringify(r))); } }, sequelize: { query: async () => [] } });
const lists = require(at('lists.js'));
const items = ['a', 'b', 'c'].map(k => ({ link: `https://www.youtube.com/watch?v=${k.repeat(11)}`, title: k, duration: 60000 }));
lists.youtubePlaylist = lists.loadList = lists.loadAny = async () => ({ title: 'Default', items, skipped: 0 });
const app = require(at('app.js'));
app.dbConnected = true;

const quiet = {};
test.before(() => { for (const k of ['log', 'warn', 'error']) { quiet[k] = console[k]; console[k] = () => {}; } });
test.after(() => {
  Object.assign(console, quiet);
  for (const p of Object.values(app.videoPlayers)) [p.takeoverTimeout, p.deleteTimeout, p.saveStateTimeout].forEach(clearTimeout);
});

const LIST = 'PL' + 'x'.repeat(32);
const say = (ws, path, data) => app.parseMessage({ path, data, u: ws.who }, ws);
async function join(room, id, again) {
  const ws = { sent: [], readyState: 1, who: { id, name: id }, send(p) { this.sent.push(JSON.parse(p)); } };
  await say(ws, 'instance', room);
  await app.parseMessage({ path: 'set-ws-type', data: 'space', u: ws.who, ...(again ? { again } : {}) }, ws);
  return ws;
}
const leave = ws => { ws.readyState = 3; app.handleClose(ws, 1000, ''); };
const settle = () => new Promise(r => setTimeout(r, 20));
/** What a screen does by itself when it finds the room empty. */
const ask = async ws => { await say(ws, 'from-playlist', { id: LIST, fromPlayer: true }); await settle(); };
const count = room => app.videoPlayers[room].playlist.length;

test('cleared, it stays empty for those here, and the button or joining again loads the default', async () => {
  const host = await join('one', 'host');
  await ask(host);
  assert.equal(count('one'), 3, 'an empty room loads it on joining');
  await say(host, 'clear-playlist');
  assert.equal(count('one'), 0);
  await ask(host);
  assert.equal(count('one'), 0, 'their screen goes back to idle, and asks');

  await say(host, 'from-playlist', { id: LIST, shouldClear: true, fromPlaylist: true });
  await settle();
  assert.equal(count('one'), 3, 'the button');

  await say(host, 'clear-playlist');
  // The old connection may close only after the new one is there.
  const again = await join('one', 'host');
  leave(host);
  await ask(again);
  assert.equal(count('one'), 3, 'joining again');
});

test('once something has been added, an empty playlist is like any other', async () => {
  const host = await join('two', 'host');
  await say(host, 'clear-playlist');
  app.videoPlayers.two.playlist.push({ ...items[0] });
  await app.savePlayerState('two');
  await say(host, 'remove-playlist-item', { index: 0, link: items[0].link });
  assert.equal(count('two'), 0);
  await ask(host);
  assert.equal(count('two'), 3);
});

test('someone joining a cleared room loads it when the host has gone, and not while they are here', async () => {
  const host = await join('three', 'host');
  const there = await join('three', 'there');
  await say(host, 'clear-playlist');
  const guest = await join('three', 'guest');
  await ask(guest);
  assert.equal(count('three'), 0, 'the host is here');
  leave(host);
  await ask(there);
  assert.equal(count('three'), 0, 'was here when it was cleared');
  Object.assign(app.videoPlayers.three, { locked: true, canTakeOver: false });
  await ask(guest);
  assert.equal(count('three'), 0, 'locked, and not theirs to take over');
  app.videoPlayers.three.canTakeOver = true;
  await ask(guest);
  assert.equal(count('three'), 3);
  // Not a way to replace what's there.
  app.videoPlayers.three.playlist[0].title = 'kept';
  await say(guest, 'from-playlist', { id: LIST, fromPlayer: true, shouldClear: true });
  await settle();
  assert.equal(app.videoPlayers.three.playlist[0].title, 'kept');
});

test('a dropped connection is not a new visit, nor is a server restart', async () => {
  let host = await join('four', 'host');
  await say(host, 'clear-playlist');
  leave(host);
  host = await join('four', 'host', true);
  await ask(host);
  assert.equal(count('four'), 0, 'connected again');
  // The server starts again with the room as it was saved.
  await app._performSave('four');
  for (const t of ['takeoverTimeout', 'deleteTimeout', 'saveStateTimeout']) clearTimeout(app.videoPlayers.four[t]);
  delete app.videoPlayers.four;
  host = await join('four', 'host', true);
  await ask(host);
  assert.equal(count('four'), 0, 'after a restart');
  leave(host);
  host = await join('four', 'host');
  await ask(host);
  assert.equal(count('four'), 3, 'a new visit');
});

test('clearing stops the video on every screen, and what is added next plays', async () => {
  const host = await join('five', 'host');
  await ask(host);
  await say(host, 'toggle-pause');
  host.sent.length = 0;
  await say(host, 'clear-playlist');
  const told = host.sent.find(m => m.path === 'playback-update');
  assert.deepEqual([told.data.type, told.data.video.playlist, told.data.video.paused], ['stop', [], false]);
  // Play Next with nothing playing starts it, from its beginning.
  app.videoPlayers.five.lastStartTime -= 500;
  await say(host, 'add-and-play-next', items[0]);
  await settle();
  const started = host.sent.find(m => m.path === 'track-changed');
  assert.deepEqual([started.data.track.title, started.data.paused], ['a', false]);
  assert.ok(Date.now() / 1000 - app.videoPlayers.five.lastStartTime < 1);
});

test('only in karaoke does leaving the singer queue stop the song, or its singer restart it', async () => {
  const host = await join('six', 'host');
  const other = await join('six', 'other');
  await say(other, 'add-to-playlist', items[0]);
  await say(host, 'add-to-playlist', items[1]);
  await settle();
  assert.equal(app.videoPlayers.six.playlist[0].user.id, 'other');
  const start = app.videoPlayers.six.lastStartTime;
  await say(other, 'remove-from-players', 'other');
  await say(other, 'restart-song');
  assert.deepEqual([count('six'), app.videoPlayers.six.lastStartTime], [2, start]);
  await app.parseMessage({ path: 'set-instance-mode', data: 'karaoke', switch: true, u: host.who }, host);
  await say(other, 'add-to-players', items[2]);
  await say(host, 'play-karaoke-track');
  assert.equal(count('six'), 1);
  await say(other, 'remove-from-players', 'other');
  assert.equal(count('six'), 0);
});

test('something with no link is not added', async () => {
  const host = await join('seven', 'host');
  for (const v of [{}, { title: 'x' }, { link: 5, title: 'x' }, null]) await say(host, 'add-to-playlist', v);
  await settle();
  assert.equal(count('seven'), 0);
});

test('blocking someone takes the videos they have waiting for the host off the list', async () => {
  const host = await join('blocked-room', 'host9');
  await ask(host);
  const player = app.videoPlayers['blocked-room'];
  const video = k => ({ link: `https://www.youtube.com/watch?v=${k.repeat(11)}`, title: k });
  player.waiting = [
    { video: video('x'), user: { id: 'bad', name: 'Bad' }, timestamp: 1 },
    { video: video('y'), user: { id: 'good', name: 'Good' }, timestamp: 2 }
  ];
  host.sent.length = 0;
  app.blacklist.applyToConnected('bad', true);
  assert.deepEqual(player.waiting.map(w => w.user.id), ['good']);
  const told = host.sent.find(m => m.path === 'waiting-videos');
  assert.deepEqual(told.data.waiting.map(w => w.id), ['good']);
});

test('a video played now, or a new playlist, plays though the last one was paused', async () => {
  const host = await join('paused-room', 'host8');
  await ask(host);
  const player = app.videoPlayers['paused-room'];
  player.paused = true;
  await say(host, 'from-playlist', { id: LIST, shouldClear: true, fromPlaylist: true });
  await settle();
  assert.equal(player.paused, false, 'Replace');
  player.paused = true;
  app.getVideoDetails = async () => null;
  await say(host, 'add-and-play', { link: `https://www.youtube.com/watch?v=${'z'.repeat(11)}`, title: 'z', duration: 60000 });
  for (let k = 0; k < 20 && player.playlist.length < 4; k++) await settle();
  assert.equal(player.playlist[player.currentTrack].title, 'z');
  assert.equal(player.paused, false, 'Play Now');

  const at = player.currentTrack;
  await say(host, 'set-track', 1.5);
  assert.equal(player.currentTrack, at, 'there is no video at 1.5');
});
