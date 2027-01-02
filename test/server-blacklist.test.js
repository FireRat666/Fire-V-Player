'use strict';
// Build verification and side-by-side behavioral parity tests for server/blacklist.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const express = require('express');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const { hashPassword } = require('../server/hash-password.js');
const Commands = require('../public/commands.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'blacklist';

test('committed server/blacklist.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'blacklist target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BLACKLIST_PATH');
  if (!process.env.FVP_TEST_BLACKLIST_PATH) {
    assert.strictEqual(built, fresh, 'server/blacklist.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/blacklist.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/blacklist.js');
  assert.deepStrictEqual([...builtMod.exports.ALLOWED_WHEN_BLOCKED], [...origMod.exports.ALLOWED_WHEN_BLOCKED]);
});

test('parity: Blacklist load, has, refuses, seen (300 cap), add/remove, and applyToConnected', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BLACKLIST_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const events = [];
    const { exports: { Blacklist, ALLOWED_WHEN_BLOCKED } } = loadCjsModule(source, {
      filename: virtualFilename,
      globals: { Date: clock.Date, console: logs.console, process: { env: {} } }
    });

    const dbRows = new Map([
      ['u-pre', { userId: 'u-pre', name: 'Pre', reason: 'initial', createdAt: new Date(clock.now - 5000) }]
    ]);
    let failLoad = false;
    const models = {
      BlockedUser: {
        async findAll(opts) {
          events.push(['findAll', opts]);
          if (failLoad) throw new Error('db-err');
          return [...dbRows.values()];
        },
        async upsert(row) {
          events.push(['upsert', row]);
          dbRows.set(row.userId, { ...row, createdAt: new Date(clock.now) });
        },
        async destroy(q) {
          events.push(['destroy', q]);
          dbRows.delete(q.where.userId);
        }
      }
    };
    const wsBad = { u: { id: 'u1', name: 'Bad' } };
    const wsGood = { u: { id: 'u2', name: 'Good' } };
    const app = {
      dbConnected: true,
      videoPlayers: {
        roomA: {
          sockets: [wsBad, wsGood, {}],
          host: { id: 'u1', name: 'Bad' },
          canTakeOver: false,
          votes: [{ u: { id: 'u1' } }, { u: { id: 'u2' } }],
          playlist: [{ link: 'https://a' }],
          currentTrack: 0,
          singers: [{ user: { id: 'u1' } }, { user: { id: 'u2' } }]
        }
      },
      send(ws, cmd, data) { events.push(['send', ws.u && ws.u.id, cmd, data]); },
      savePlayerState(id) { events.push(['savePlayerState', id]); },
      updateVotes(id) { events.push(['updateVotes', id]); },
      broadcastSingerList(id) { events.push(['broadcastSingerList', id]); }
    };

    const bl = new Blacklist(app, models);
    await bl.load();
    failLoad = true;
    await bl.load();
    failLoad = false;

    // seen() cap = 300, truncation of name/instance, reordering on repeat
    bl.seen(null, 'r');
    bl.seen({ id: '   ' }, 'r');
    bl.seen({ id: 'u1', name: 'n'.repeat(120) }, 'i'.repeat(350));
    for (let i = 0; i < 301; i++) {
      clock.advance(1);
      bl.seen({ id: `r-${i}`, name: `N${i}` }, 'inst');
    }
    // Re-add u1 so it's newest and known for add() name fallback
    bl.seen({ id: 'u1', name: 'KnownName' }, 'roomA');
    const recentSnap = {
      size: bl.recent.size,
      hasR0: bl.recent.has('r-0'),
      hasR1: bl.recent.has('r-1'),
      hasR2: bl.recent.has('r-2'),
      u1Entry: bl.recent.get('u1')
    };

    // add() with empty id throws
    let emptyAddErr = null;
    try { await bl.add('  '); } catch (e) { emptyAddErr = e.message; }

    // add() u1 with empty name inherits from recent, truncates reason to 300
    const added = await bl.add(' u1 ', '', 'r'.repeat(350));

    // refuses() checks
    const refusesChecks = {
      unblocked: bl.refuses({ path: Commands.ADD_TO_PLAYLIST }, wsGood),
      allowedList: [...ALLOWED_WHEN_BLOCKED].map(p => bl.refuses({ path: p }, wsBad)),
      instanceMsgUser: bl.refuses({ path: Commands.INSTANCE, u: { id: 'u1' } }, wsGood),
      fromPlayerInit: bl.refuses({ path: Commands.FROM_PLAYLIST, data: { fromPlayer: true, shouldClear: false } }, wsBad),
      fromPlayerClear: bl.refuses({ path: Commands.FROM_PLAYLIST, data: { fromPlayer: true, shouldClear: true } }, wsBad),
      fromUserPlaylist: bl.refuses({ path: Commands.FROM_PLAYLIST, data: { fromPlayer: false } }, wsBad),
      blockedAdd: bl.refuses({ path: Commands.ADD_TO_PLAYLIST }, wsBad),
      numericIdHas: bl.has(12345),
      longIdTrim: bl.has('x'.repeat(200))
    };

    // remove() present vs missing
    const remMissing = await bl.remove('nope');
    const remPresent = await bl.remove('u1');

    return {
      recentSnap,
      emptyAddErr,
      added,
      refusesChecks,
      remMissing,
      remPresent,
      roomAState: {
        canTakeOver: app.videoPlayers.roomA.canTakeOver,
        votes: app.videoPlayers.roomA.votes,
        singers: app.videoPlayers.roomA.singers
      },
      events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.recentSnap.size, 300);
  assert.strictEqual(b.added.name, 'KnownName');
  assert.strictEqual(b.added.reason.length, 300);
  assert.strictEqual(b.refusesChecks.fromPlayerInit, false);
  assert.strictEqual(b.refusesChecks.fromPlayerClear, true);
  assert.strictEqual(b.refusesChecks.blockedAdd, true);
});

test('parity: scrypt & plaintext password checks, bad hash bounds, rate limit window, busy 503, and HTTP routes', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BLACKLIST_PATH');
  const validHash = hashPassword('super-secret-admin-pass');

  async function runAuthAndRoutes(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const env = {};
    // Hook scrypt so we can hold one check in-flight to verify 503 busy concurrency protection
    let holdScrypt = false;
    const heldScryptCbs = [];
    const wrappedCrypto = {
      ...crypto,
      scrypt(pw, salt, keylen, opts, cb) {
        if (holdScrypt) {
          heldScryptCbs.push(() => crypto.scrypt(pw, salt, keylen, opts, cb));
          return;
        }
        return crypto.scrypt(pw, salt, keylen, opts, cb);
      }
    };

    const { exports: { Blacklist } } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { crypto: wrappedCrypto },
      globals: { Date: clock.Date, console: logs.console, process: { env } }
    });

    const app = {
      dbConnected: false,
      videoPlayers: {
        r1: { sockets: [{ u: { id: 'online-1' } }], votes: [], playlist: [], currentTrack: 0 }
      },
      send() {}, savePlayerState() {}, updateVotes() {}, broadcastSingerList() {}
    };
    const bl = new Blacklist(app, {});
    bl.seen({ id: 'online-1', name: 'Online' }, 'r1');
    bl.seen({ id: 'offline-1', name: 'Offline' }, 'r1');

    // 1. Bad hash validation cases (warns only once!)
    const badHashes = [
      'bad',
      'pbkdf2:16384:8:1:AAAA:BBBB',
      'scrypt:1:8:1:AAAA:BBBB',
      'scrypt:1048577:8:1:AAAA:BBBB',
      'scrypt:16384:0:1:AAAA:BBBB',
      'scrypt:16384:33:1:AAAA:BBBB',
      'scrypt:16384:8:0:AAAA:BBBB',
      'scrypt:16384:8:17:AAAA:BBBB',
      'scrypt:16384:8:1::BBBB',
      'scrypt:16384:8:1:AAAA:'
    ];
    const badResults = [];
    for (const h of badHashes) {
      env.ADMIN_PASSWORD_HASH = h;
      badResults.push(await bl.passwordMatches('any'));
    }

    // 2. Valid scrypt hash match & mismatch
    env.ADMIN_PASSWORD_HASH = validHash;
    const scryptOk = await bl.passwordMatches('super-secret-admin-pass');
    const scryptNo = await bl.passwordMatches('wrong-pass');

    // 3. Concurrency 503 busy protection: hold 5 in-flight checks, 6th gets 503 busy:true!
    holdScrypt = true;
    const reqA = { ip: '10.0.0.1' };
    const inFlight = [];
    for (let i = 0; i < 5; i++) inFlight.push(bl.refusal(reqA, 'super-secret-admin-pass'));
    const sixthPromise = bl.refusal(reqA, 'super-secret-admin-pass');
    await Promise.resolve();
    await Promise.resolve();
    holdScrypt = false;
    while (heldScryptCbs.length) heldScryptCbs.shift()();
    const sixth = await sixthPromise;
    const inFlightRes = await Promise.all(inFlight);
    const failedMapAfterOk = bl.failedLogins.has('10.0.0.1');

    // 4. Exact 10-minute window boundary (> FAILED_LOGIN_WINDOW_MS)
    delete env.ADMIN_PASSWORD_HASH;
    env.ADMIN_PASSWORD = 'plain-secret';
    const reqB = { ip: '10.0.0.2' };
    const wrongSequence = [];
    for (let i = 0; i < 6; i++) wrongSequence.push(await bl.refusal(reqB, 'nope'));
    clock.advance(10 * 60 * 1000); // exactly FAILED_LOGIN_WINDOW_MS -> NOT expired yet (> not >=)!
    const atExactBoundary = await bl.refusal(reqB, 'plain-secret');
    clock.advance(1); // 1ms past window -> resets and succeeds!
    const pastBoundary = await bl.refusal(reqB, 'plain-secret');

    // 5. Real Express routes (/admin/api/* and requireAdminLogin)
    const web = express();
    web.set('trust proxy', 1);
    bl.setupRoutes(web);
    web.get('/protected', bl.requireAdminLogin(), (req, res) => res.type('text/plain').send('secret-ok'));
    web.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.type || err.message }));

    const server = await new Promise(resolve => {
      const s = web.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;

    const reqHttp = (method, p, headers = {}, body = undefined) => new Promise((resolve, reject) => {
      const payload = body !== undefined ? JSON.stringify(body) : null;
      const h = { ...headers };
      if (payload !== null && !h['Content-Type']) h['Content-Type'] = 'application/json';
      const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: h }, res => {
        let data = '';
        res.on('data', d => { data += d; });
        res.on('end', () => resolve({
          status: res.statusCode,
          cacheControl: res.headers['cache-control'] || null,
          wwwAuth: res.headers['www-authenticate'] || null,
          retryAfter: res.headers['retry-after'] || null,
          body: data
        }));
      });
      r.on('error', reject);
      if (payload !== null) r.write(payload);
      r.end();
    });

    const httpRes = {};
    try {
      const bearer = { Authorization: 'Bearer plain-secret' };
      const basicNoColon = { Authorization: 'Basic ' + Buffer.from('plain-secret').toString('base64') };
      const basicColon = { Authorization: 'Basic ' + Buffer.from('user:plain-secret').toString('base64') };

      httpRes.listInit = await reqHttp('GET', '/admin/api/blacklist', bearer);
      httpRes.recent = await reqHttp('GET', '/admin/api/recent', bearer);
      httpRes.postMissingId = await reqHttp('POST', '/admin/api/blacklist', bearer, { name: 'NoId' });
      httpRes.postOk = await reqHttp('POST', '/admin/api/blacklist', bearer, { id: 'online-1', reason: 'spam' });
      httpRes.postTooBig = await reqHttp('POST', '/admin/api/blacklist', bearer, { id: 'u', reason: 'x'.repeat(11000) });
      httpRes.delOk = await reqHttp('DELETE', '/admin/api/blacklist/online-1', bearer);
      httpRes.delAgain = await reqHttp('DELETE', '/admin/api/blacklist/online-1', bearer);

      // requireAdminLogin: plain http remote -> 403, bearer over plain http -> 200, https Basic -> 200, no-colon Basic -> 200
      httpRes.protHttpRemote = await reqHttp('GET', '/protected', { Host: 'remote.example' });
      httpRes.protBearerHttpRemote = await reqHttp('GET', '/protected', { Host: 'remote.example', ...bearer });
      httpRes.protHttpsNoAuth = await reqHttp('GET', '/protected', { Host: 'remote.example', 'X-Forwarded-Proto': 'https' });
      httpRes.protHttpsBasic = await reqHttp('GET', '/protected', { Host: 'remote.example', 'X-Forwarded-Proto': 'https', ...basicColon });
      httpRes.protLocalBasicNoColon = await reqHttp('GET', '/protected', basicNoColon);

      return {
        badResults,
        scryptOk,
        scryptNo,
        sixth,
        inFlightRes,
        failedMapAfterOk,
        wrongSequence,
        atExactBoundary,
        pastBoundary,
        httpRes,
        logs: logs.entries
      };
    } finally {
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  const b = await runAuthAndRoutes(built);
  const o = await runAuthAndRoutes(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.scryptOk, true);
  assert.strictEqual(b.scryptNo, false);
  assert.strictEqual(b.sixth.status, 503);
  assert.strictEqual(b.sixth.busy, true);
  assert.strictEqual(b.atExactBoundary.status, 429);
  assert.strictEqual(b.pastBoundary, null);
  assert.strictEqual(b.httpRes.postTooBig.status, 413);
  assert.strictEqual(b.httpRes.protHttpRemote.status, 403);
  assert.strictEqual(b.httpRes.protBearerHttpRemote.status, 200);
  assert.strictEqual(b.httpRes.protHttpsBasic.status, 200);
  assert.strictEqual(b.httpRes.protLocalBasicNoColon.status, 200);
});
