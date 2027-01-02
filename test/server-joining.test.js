'use strict';
// Joining a room while it loads from the database, and messages that aren't messages: neither may
// lose a viewer or stop the server.

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const at = p => path.join(__dirname, '..', 'server', p);
const stub = (file, exports) => {
  const m = new Module(file);
  m.exports = exports;
  m.loaded = true;
  require.cache[require.resolve(file)] = m;
};
const video = (k) => ({ link: `https://www.youtube.com/watch?v=${k.repeat(11)}`, title: k, duration: 60000 });
const saved = () => ({ playerData: { playlist: [video('a')], userMap: { h: 'Host' }, hostId: 'h', canTakeOver: false, currentTrack: 0, lastStartTime: Date.now() / 1000, currentTime: 0 } });
stub(at('db.js'), { initializeDatabase: () => new Promise(() => {}) }); // never starts listening
stub(at('models/index.js'), {
  PlayerState: { findByPk: async () => { await new Promise(r => setTimeout(r, 20)); return saved(); }, upsert: async () => {} },
  sequelize: { query: async () => [] }
});
const app = require(at('app.js'));
app.dbConnected = true;

const quiet = {};
test.before(() => { for (const k of ['log', 'warn', 'error']) { quiet[k] = console[k]; console[k] = () => {}; } });
test.after(() => {
  Object.assign(console, quiet);
  for (const p of Object.values(app.videoPlayers)) [p.takeoverTimeout, p.deleteTimeout, p.saveStateTimeout].forEach(clearTimeout);
});
const socket = () => ({ sent: [], readyState: 1, send(p) { this.sent.push(JSON.parse(p)); } });
const join = (ws, room, id) => app.parseMessage({ path: 'instance', data: room, u: { id, name: id } }, ws);

test('viewers joining a room at the same time, as it loads, are all in it', async () => {
  const all = [socket(), socket(), socket()];
  await Promise.all(all.map((ws, k) => join(ws, 'together', `u${k}`)));
  assert.equal(app.videoPlayers.together.sockets.length, 3);
  all.forEach(ws => assert.ok(ws.sent.some(m => m.path === 'playback-update')));
  assert.equal(app.roomLoads.size, 0);
});

test("the host's space message waits for the room to load, so they don't count as away", async () => {
  const ws = socket();
  await Promise.all([join(ws, 'host-back', 'h'), app.parseMessage({ path: 'set-ws-type', data: 'space' }, ws)]);
  assert.equal(app.videoPlayers['host-back'].hostConnected, true);
  assert.ok(!app.videoPlayers['host-back'].takeoverTimeout);
});

test('a host who leaves while the room loads is not taken for back', async () => {
  const ws = socket();
  const all = [join(ws, 'host-gone', 'h'), app.parseMessage({ path: 'set-ws-type', data: 'space' }, ws)];
  ws.readyState = 3;
  app.handleClose(ws, 1006, '');
  await Promise.all(all);
  const player = app.videoPlayers['host-gone'];
  assert.equal(player.hostConnected, false);
  assert.ok(player.takeoverTimeout, 'others can still take over');
  assert.equal(player.sockets.length, 0);
});

test('a viewer who leaves while the room loads is not left in it', async () => {
  const ws = socket();
  const joining = join(ws, 'gone', 'x');
  ws.readyState = 3;
  app.handleClose(ws, 1006, '');
  await joining;
  assert.equal(app.videoPlayers.gone.sockets.length, 0);
  assert.ok(app.videoPlayers.gone.deleteTimeout, 'the empty room is cleaned up');
});

test('a room named as something every object has is refused', async () => {
  const ws = socket();
  await join(ws, '__proto__', 'x');
  assert.equal(ws.sent[0].path, 'error');
  assert.equal({}.sockets, undefined);
});

test("one room's failed tick doesn't stop the others", async () => {
  app.videoPlayers['1bad'] = { playlist: [null], currentTrack: 0, sockets: null, paused: false, lastStartTime: 0 };
  app.videoPlayers.together.currentTime = -1;
  app.videoPlayers.together.lastStartTime = Date.now() / 1000 - 5;
  await app.tickAllInstances();
  delete app.videoPlayers['1bad'];
  assert.ok(app.videoPlayers.together.currentTime >= 5);
});

test("what isn't a message, and a connection error, are ignored", async t => {
  app.wss = Object.assign(new EventEmitter(), { clients: new Set() });
  app.server = new EventEmitter();
  app.attachWebsocketListeners();
  t.after(() => app.server.emit('close'));
  const ws = Object.assign(new EventEmitter(), socket());
  app.wss.emit('connection', ws, { socket: new EventEmitter() });
  const failed = [];
  const note = e => failed.push(e);
  process.on('unhandledRejection', note);
  t.after(() => process.off('unhandledRejection', note));
  ['hello', 'keepalive', 'null', '5', '[]', '{}', '{"path":5}'].forEach(m => ws.emit('message', Buffer.from(m)));
  ws.emit('error', new Error('Invalid WebSocket frame'));
  ws.emit('message', Buffer.from('{"path":"heartbeat"}'));
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(failed, []);
  assert.deepEqual(ws.sent, [{ path: 'heartbeat' }]);
});

test('moving a video: a place that is not in the list is refused, and one works past the end', async () => {
  const ws = socket();
  await join(ws, 'moving', 'h');
  const p = app.videoPlayers.moving;
  p.playlist = [video('A'), video('B')];
  p.currentTrack = 2; // the playing last one was just removed
  const order = () => p.playlist.map(v => v.title).join('');
  for (const index of ['x', -1, 2, null + NaN]) await app.parseMessage({ path: 'move-playlist-item', data: { url: p.playlist[0].link, index } }, ws);
  assert.equal(order(), 'AB');
  await app.parseMessage({ path: 'move-playlist-item', data: { url: p.playlist[0].link, index: 1 } }, ws);
  assert.equal(order(), 'BA');
  assert.equal(p.currentTrack, 2);
});
