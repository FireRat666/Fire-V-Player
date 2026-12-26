'use strict';
// Anyone can share a log, but reading one needs the admin page's password.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { Blacklist } = require('../server/blacklist.js');
const SharedLogs = require('../server/logs.js');

const PASSWORD = 'p\u00e4ss:word with colon';
const TEXT = 'Fire-V-Player log\nPlaying: 1 of 1, https://h/v.mp4?token=abc&signature=def';
const basic = (password, user = 'any') => ({ Authorization: 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64') });

// The server's log and admin routes on a port of their own, without a database.
async function server(t, password = PASSWORD) {
  const was = { hash: process.env.ADMIN_PASSWORD_HASH, plain: process.env.ADMIN_PASSWORD };
  const put = (name, value) => { if (value == null) delete process.env[name]; else process.env[name] = value; };
  put('ADMIN_PASSWORD_HASH', null);
  put('ADMIN_PASSWORD', password);
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  const app = { dbConnected: false, videoPlayers: {} };
  app.blacklist = new Blacklist(app, {});
  const logs = new SharedLogs(app, {});
  const web = express();
  web.set('trust proxy', 1); // as app.js
  app.blacklist.setupRoutes(web);
  logs.setupRoutes(web);
  logs.setupAdminRoutes(app.blacklist.adminRouter);
  const listening = await new Promise(resolve => { const s = web.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => {
    clearInterval(logs.sweeper);
    listening.closeAllConnections();
    listening.close();
    put('ADMIN_PASSWORD_HASH', was.hash);
    put('ADMIN_PASSWORD', was.plain);
  });
  const url = `http://127.0.0.1:${listening.address().port}`;
  const shared = await fetch(`${url}/api/locked-logs`, { method: 'POST', body: TEXT, headers: { 'Content-Type': 'text/plain' } });
  assert.equal(shared.status, 200); // with no password
  const { code } = await shared.json();
  return { url, log: `${url}/log/${code}` };
}

test('a shared log is read with the admin password, whole', async t => {
  const { log } = await server(t);
  const asked = await fetch(log);
  assert.equal(asked.status, 401);
  assert.match(asked.headers.get('www-authenticate'), /^Basic /);
  assert.doesNotMatch(await asked.text(), /token=abc/);
  for (const headers of [basic(PASSWORD), basic(PASSWORD, '')]) {
    const r = await fetch(log, { headers });
    assert.equal(r.status, 200);
    assert.equal(await r.text(), TEXT);
  }
});

test('a page open since before the address changed can still share', async t => {
  const { url } = await server(t);
  const r = await fetch(`${url}/api/logs`, { method: 'POST', body: TEXT, headers: { 'Content-Type': 'text/plain' } });
  assert.equal(r.status, 200);
  assert.equal((await fetch(`${url}/log/${(await r.json()).code}`)).status, 401);
});

test('opening a log without a password is no wrong guess, but wrong ones are limited', async t => {
  const { log } = await server(t);
  for (let k = 0; k < 8; k++) assert.equal((await fetch(log)).status, 401);
  assert.equal((await fetch(log, { headers: basic(PASSWORD) })).status, 200);
  for (let k = 0; k < 5; k++) assert.equal((await fetch(log, { headers: basic('wrong') })).status, 401);
  assert.equal((await fetch(log, { headers: basic(PASSWORD) })).status, 429);
});

test("the admin page's own header reads a log, and the admin API takes only that one", async t => {
  const { url, log } = await server(t, 'plain password');
  const bearer = { Authorization: 'Bearer plain password' };
  assert.equal(await (await fetch(log, { headers: bearer })).text(), TEXT);
  assert.equal((await fetch(`${url}/admin/api/logs`, { headers: bearer })).status, 200);
  assert.equal((await fetch(`${url}/admin/api/logs`, { headers: basic('plain password') })).status, 401);
});

test('with no admin password set, logs can be shared but not read', async t => {
  const { log } = await server(t, null);
  const r = await fetch(log);
  assert.equal(r.status, 404);
  assert.doesNotMatch(await r.text(), /token=abc/);
});

test('a log kept in the database is not under its bare code, which servers without the password look up', async t => {
  const rows = new Map();
  const SharedLog = {
    async findOrCreate({ where, defaults }) {
      const created = !rows.has(where.code);
      if (created) rows.set(where.code, { ...defaults, createdAt: new Date() });
      return [rows.get(where.code), created];
    },
    async findByPk(code) { return rows.get(code) || null; },
    async findAll() { return [...rows.values()].map(r => ({ code: r.code, createdAt: r.createdAt, bytes: r.text.length, head: r.text })); }
  };
  const logs = new SharedLogs({ dbConnected: true }, { SharedLog });
  t.after(() => clearInterval(logs.sweeper));
  const code = await logs.save(TEXT);
  assert.match(code, /^[A-Z0-9]{7}$/);
  assert.equal(await SharedLog.findByPk(code), null);
  assert.equal(await logs.load(code), TEXT);
  assert.deepEqual((await logs.list()).map(l => l.code), [code]);
  rows.set('OLD234', { code: 'OLD234', text: 'older', createdAt: new Date() }); // shared before this
  assert.equal(await logs.load('OLD234'), 'older');
  // Older servers' codes are 6 long, so neither a new log nor one of theirs takes the other's address.
  assert.notEqual(code.length, 'OLD234'.length);
});

test('the password is only asked for and taken over https, or on this computer', async t => {
  const { log } = await server(t);
  const get = headers => new Promise((resolve, reject) => http.get(log, { headers }, res => {
    let body = '';
    res.on('data', d => { body += d; }).on('end', () => resolve({ status: res.statusCode, ask: res.headers['www-authenticate'], body }));
  }).on('error', reject));
  for (const headers of [{}, basic(PASSWORD)]) {
    const r = await get({ Host: 'player.test', ...headers });
    assert.equal(r.status, 403);
    assert.equal(r.ask, undefined);
    assert.doesNotMatch(r.body, /token=abc/);
  }
  const https = { Host: 'player.test', 'X-Forwarded-Proto': 'https' };
  assert.match((await get(https)).ask, /^Basic /);
  assert.equal((await get({ ...https, ...basic(PASSWORD) })).body, TEXT);
});
