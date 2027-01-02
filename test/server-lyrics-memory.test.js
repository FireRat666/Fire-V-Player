'use strict';
// Corrected lyrics kept for the next time (server/lyrics-memory.js). Who can correct them is in server-app.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const LyricsMemory = require('../server/lyrics-memory.js');

const DAY = 24 * 60 * 60 * 1000;
const getYoutubeId = url => (/[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})/.exec(url) || []).slice(1).find(Boolean) || false;
const LONG = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5';
const SHORT = 'https://youtu.be/dQw4w9WgXcQ';

test('the committed files match a fresh build', async () => {
  for (const name of ['lyrics-memory', 'models/lyricsFix']) {
    const fresh = await buildServerTarget(SERVER_TARGETS.find(t => t.name === name), { write: false });
    assert.equal(fs.readFileSync(path.join(__dirname, '..', 'server', `${name}.js`), 'utf8'), fresh, `server/${name}.js is out of date; run \`npm run build\``);
  }
});

test('a correction is kept a month, unless it is too far off, and setting it back forgets it', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_700_000_000_000 });
  const memory = new LyricsMemory({ getYoutubeId }, {});
  assert.equal(memory.get(LONG), null);
  await memory.keep(LONG, { id: 7, offset: -1.25 });
  assert.deepEqual(memory.get(SHORT), { id: 7, offset: -1.25 }); // any form of the link
  await memory.keep(LONG, { offset: 15.25 });
  await memory.keep(LONG, { id: 9, offset: -60 });
  assert.deepEqual(memory.get(SHORT), { id: 7, offset: -1.25 }); // what was there stays
  t.mock.timers.tick(30 * DAY - 1);
  assert.ok(memory.get(LONG));
  t.mock.timers.tick(1);
  assert.equal(memory.get(LONG), null);
  await memory.keep(LONG, { offset: 15 });
  assert.deepEqual(memory.get(LONG), { offset: 15 });
  await memory.keep(LONG, {});
  assert.equal(memory.get(LONG), null);
  await memory.keep(`https://x/${'a'.repeat(300)}.mp3`, { offset: 1 });
  assert.equal(memory.kept.size, 0);
});

test('only a correction left alone for 20 seconds of its song playing is kept', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 });
  const memory = new LyricsMemory({ getYoutubeId }, {});
  const room = { paused: false, sockets: [{}], lastStartTime: 0 };
  let there = true;
  const settle = (link, choice) => memory.settle('room', link, choice, () => there, room);
  const pass = s => { for (let i = 0; i < s; i++) t.mock.timers.tick(1000); };
  settle('https://x/1.mp3', { offset: 9 });
  pass(19);
  settle('https://x/1.mp3', { offset: 0.5 });
  pass(19);
  assert.equal(memory.get('https://x/1.mp3'), null);
  pass(1);
  assert.deepEqual(memory.get('https://x/1.mp3'), { offset: 0.5 });
  settle('https://x/2.mp3', { offset: 1 });
  there = false;
  pass(20);
  assert.equal(memory.get('https://x/2.mp3'), null);

  // Paused, counting down, or with nobody here: nobody hears whether it fits.
  there = true;
  settle('https://x/3.mp3', { offset: 2 });
  pass(10);
  room.paused = true;
  pass(60);
  room.paused = false;
  room.sockets = [];
  pass(60);
  room.sockets = [{}];
  room.lastStartTime = Date.now() / 1000 + 30;
  pass(29);
  assert.equal(memory.get('https://x/3.mp3'), null);
  room.lastStartTime = 0;
  pass(9);
  assert.equal(memory.get('https://x/3.mp3'), null);
  pass(1);
  assert.deepEqual(memory.get('https://x/3.mp3'), { offset: 2 });
  assert.equal(memory.settling.size, 0);
});

test('the database has them after a restart, and a failing one stops nothing', async () => {
  const rows = new Map();
  const LyricsFix = {
    async upsert(r) { rows.set(r.song, { ...r, updatedAt: new Date().toISOString() }); },
    async findAll() { return [...rows.values()].reverse(); },
    async destroy({ where }) { if (where.song) rows.delete(where.song); }
  };
  const app = { dbConnected: true, getYoutubeId };
  const first = new LyricsMemory(app, { LyricsFix });
  await first.keep(LONG, { id: -1, offset: 0.25 });
  await first.keep('https://x/1.mp3', { offset: 2 });
  await first.keep('https://x/1.mp3', {});
  assert.deepEqual([...rows.keys()], ['youtube:dQw4w9WgXcQ']);
  const again = new LyricsMemory(app, { LyricsFix });
  await again.load();
  assert.deepEqual(again.get(SHORT), { id: -1, offset: 0.25 });
  const warn = console.warn;
  console.warn = () => {};
  try {
    const fail = async () => { throw new Error('down'); };
    const bad = new LyricsMemory(app, { LyricsFix: { upsert: fail, findAll: fail, destroy: fail } });
    await bad.load();
    await bad.keep(LONG, { offset: 1 });
    assert.deepEqual(bad.get(LONG), { offset: 1 });
  } finally {
    console.warn = warn;
  }
});
