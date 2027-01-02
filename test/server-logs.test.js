'use strict';
// Build verification and side-by-side behavioral parity tests for server/logs.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'logs';

test('committed server/logs.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'logs target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_LOGS_PATH');
  if (!process.env.FVP_TEST_LOGS_PATH) {
    assert.strictEqual(built, fresh, 'server/logs.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/logs.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/logs.js');
});

test('parity: SharedLogs memory & DB modes (caps, collisions, LOCKED prefix, expiry boundaries, headers, sweep)', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_LOGS_PATH');

  async function runCore(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    let seq = 0;
    let forceSame = false;
    const fakeCrypto = {
      randomInt(max) {
        if (forceSame) return 0;
        const v = seq % max;
        seq++;
        return v;
      }
    };
    const Op = { gte: Symbol.for('fvp.logs.gte'), lt: Symbol.for('fvp.logs.lt') };
    const fakeSeq = {
      Op,
      fn: (name, ...args) => ({ fn: name, args }),
      col: name => ({ col: name })
    };

    const { exports: SharedLogs } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { crypto: fakeCrypto, sequelize: fakeSeq },
      globals: {
        Date: clock.Date,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval,
        console: logs.console
      }
    });

    // --- Memory mode ---
    const mem = new SharedLogs({ dbConnected: false }, {});
    const timers = clock.pendingTimers();
    const headerLog = [
      'Fire-V-Player log',
      `Version: ${'v'.repeat(350)}`,
      'Mode: karaoke',
      'Space: https://space.test',
      'Viewer: Alice (u1)',
      ...Array.from({ length: 30 }, (_, i) => `Line ${i}`),
      'Mode: ignored-past-line-30'
    ].join('\n');
    const c1 = await mem.save(headerLog);
    clock.advance(1000);
    const c2 = await mem.save('second \u00e9 log');

    const memListBeforeExpiry = await mem.list();
    // 7-day boundary: KEEP_MS - 1 hits, KEEP_MS expires
    const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
    clock.setNow(1_700_000_000_000 + KEEP_MS - 1);
    const c1AtEdge = await mem.load(c1);
    clock.setNow(1_700_000_000_000 + KEEP_MS);
    const c1Expired = await mem.load(c1);
    const c2StillAlive = await mem.load(c2);
    const memListAtEdge = await mem.list();

    await mem.sweep();
    const memKeysAfterSweep = [...mem.memory.keys()];

    // 5-try collision error
    forceSame = true;
    await mem.save('occupied');
    let collisionErr = null;
    try { await mem.save('collides'); } catch (e) { collisionErr = e.message; }
    forceSame = false;

    // MAX_IN_MEMORY = 500 cap
    const cap = new SharedLogs({ dbConnected: false }, {});
    seq = 0;
    const savedCodes = [];
    for (let i = 0; i < 501; i++) {
      // produce distinct codes deterministically
      const prev = cap.makeCode;
      cap.makeCode = () => `C${String(i).padStart(6, '0')}`;
      savedCodes.push(await cap.save(`log-${i}`));
      cap.makeCode = prev;
    }
    const capCheck = {
      size: cap.memory.size,
      hasFirst: cap.memory.has(savedCodes[0]),
      hasSecond: cap.memory.has(savedCodes[1]),
      hasLast: cap.memory.has(savedCodes[500])
    };

    // --- DB mode ---
    const dbCalls = [];
    const rows = new Map();
    const SharedLog = {
      async findOrCreate({ where, defaults }) {
        dbCalls.push(['findOrCreate', where.code]);
        if (rows.has(where.code)) return [rows.get(where.code), false];
        const row = { ...defaults, createdAt: new Date(clock.now) };
        rows.set(where.code, row);
        return [row, true];
      },
      async findByPk(code, opts) {
        dbCalls.push(['findByPk', code, !!(opts && opts.raw)]);
        return rows.get(code) || null;
      },
      async findAll(query) {
        dbCalls.push(['findAll', query.attributes, query.where.createdAt[Op.gte].getTime(), query.order, query.raw]);
        return [...rows.values()]
          .filter(r => r.createdAt.getTime() >= query.where.createdAt[Op.gte].getTime())
          .map(r => ({
            code: r.code,
            createdAt: r.createdAt,
            bytes: Buffer.byteLength(r.text),
            head: r.text.slice(0, 3000)
          }));
      },
      async destroy(query) {
        dbCalls.push(['destroy', query.where.createdAt[Op.lt].getTime()]);
      }
    };
    const dbLogs = new SharedLogs({ dbConnected: true }, { SharedLog });
    const dbCode = await dbLogs.save('Version: 1.0\nMode: playlist\nhello db');
    rows.set('OLD234', { code: 'OLD234', text: 'legacy bare code log', createdAt: new Date(clock.now) });
    const dbLoadLocked = await dbLogs.load(dbCode);
    const dbLoadLegacy = await dbLogs.load('OLD234');
    const dbList = await dbLogs.list();
    await dbLogs.sweep();

    clock.clearAll();
    return {
      timers,
      codes: [c1, c2],
      memListBeforeExpiry,
      c1AtEdge: c1AtEdge !== null,
      c1Expired,
      c2StillAlive,
      memListAtEdge,
      memKeysAfterSweep,
      collisionErr,
      capCheck,
      dbCode,
      dbLoadLocked,
      dbLoadLegacy,
      dbList,
      dbCalls
    };
  }

  const b = await runCore(built);
  const o = await runCore(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.timers.length, 1);
  assert.strictEqual(b.timers[0].unrefCalled, true);
  assert.strictEqual(b.c1AtEdge, true);
  assert.strictEqual(b.c1Expired, null);
  assert.strictEqual(b.capCheck.size, 500);
  assert.strictEqual(b.capCheck.hasFirst, false);
  assert.strictEqual(b.capCheck.hasSecond, true);
});

test('parity: SharedLogs HTTP routes (CORS, limits, UTF-8 expansion 413, rate limit, /log/:code, admin /logs)', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_LOGS_PATH');

  async function runRoutes(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    let seq = 0;
    const fakeCrypto = { randomInt: max => (seq++ % max) };
    const { exports: SharedLogs } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { crypto: fakeCrypto },
      globals: {
        Date: clock.Date,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval,
        console: logs.console
      }
    });

    let adminAllowed = true;
    const app = {
      dbConnected: false,
      blacklist: {
        requireAdminLogin() {
          return (req, res, next) => {
            if (!adminAllowed) return res.status(401).type('text/plain').send('denied');
            next();
          };
        }
      }
    };
    const shared = new SharedLogs(app, {});
    const web = express();
    const adminRouter = express.Router();
    shared.setupRoutes(web);
    shared.setupAdminRoutes(adminRouter);
    web.use('/admin/api', adminRouter);

    const server = await new Promise(resolve => {
      const s = web.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;

    const reqHttp = (method, p, body, headers = {}) => new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
        let data = '';
        res.on('data', d => { data += d; });
        res.on('end', () => resolve({
          status: res.statusCode,
          cors: res.headers['access-control-allow-origin'] || null,
          corsMethods: res.headers['access-control-allow-methods'] || null,
          corsHeaders: res.headers['access-control-allow-headers'] || null,
          cacheControl: res.headers['cache-control'] || null,
          nosniff: res.headers['x-content-type-options'] || null,
          contentType: res.headers['content-type'] || null,
          body: data
        }));
      });
      r.on('error', reject);
      if (body !== undefined) r.write(body);
      r.end();
    });

    const out = {};
    try {
      // 1. OPTIONS preflight on both endpoints
      out.optLocked = await reqHttp('OPTIONS', '/api/locked-logs');
      out.optLegacy = await reqHttp('OPTIONS', '/api/logs');

      // 2. Empty body -> 400 (attempt #1)
      out.empty = await reqHttp('POST', '/api/locked-logs', '   \n ', { 'Content-Type': 'text/plain' });

      // 3. Exact 300 KiB accepted (attempt #2)
      const exact300k = 'a'.repeat(300 * 1024);
      out.exact300k = await reqHttp('POST', '/api/locked-logs', exact300k, { 'Content-Type': 'text/plain' });
      const code300k = JSON.parse(out.exact300k.body).code;

      // 4. 300 KiB + 1 byte refused by body parser with 413 + CORS (attempt #3)
      out.over300k = await reqHttp('POST', '/api/locked-logs', 'a'.repeat(300 * 1024 + 1), { 'Content-Type': 'text/plain' });

      // 5. Latin-1 body under 300 KiB that expands > 300 KiB in UTF-8 -> 413 (attempt #4)
      const latin1Buf = Buffer.alloc(200 * 1024, 0xe9); // 200 KiB latin1 -> 400 KiB UTF-8!
      out.latin1Expand = await reqHttp('POST', '/api/locked-logs', latin1Buf, { 'Content-Type': 'text/plain; charset=latin1' });

      // 6. Legacy /api/logs works (attempt #5)
      out.legacyShare = await reqHttp('POST', '/api/logs', 'Version: 2.0\nhello legacy', { 'Content-Type': 'text/plain' });
      const legacyCode = JSON.parse(out.legacyShare.body).code;

      // 7. Read /log/:code (lowercase + symbols, missing, all-symbols, auth denied)
      out.readExact = {
        ...(await reqHttp('GET', `/log/${code300k.toLowerCase()}!`)),
        bodyLen: undefined
      };
      out.readExact.bodyLen = out.readExact.body.length;
      out.readExact.body = out.readExact.body.slice(0, 16);
      out.readLegacy = await reqHttp('GET', `/log/${legacyCode}`);
      out.readMissing = await reqHttp('GET', '/log/NOPE999');
      out.readSymbolsOnly = await reqHttp('GET', '/log/---');
      adminAllowed = false;
      out.readDenied = await reqHttp('GET', `/log/${legacyCode}`);
      adminAllowed = true;

      // 8. Admin list route (normal + error)
      out.adminList = await reqHttp('GET', '/admin/api/logs');
      const origList = shared.list.bind(shared);
      shared.list = async () => { throw new Error('db down'); };
      out.adminListErr = await reqHttp('GET', '/admin/api/logs');
      shared.list = origList;

      // 9. GET /log/:code load error -> 500
      const origLoad = shared.load.bind(shared);
      shared.load = async () => { throw new Error('read err'); };
      out.readErr = await reqHttp('GET', `/log/${legacyCode}`);
      shared.load = origLoad;

      // 10. Exhaust remaining 5 attempts (total 10), then 11th -> 429!
      const limitStatuses = [];
      for (let i = 0; i < 6; i++) {
        const r = await reqHttp('POST', '/api/locked-logs', `log-${i}`, { 'Content-Type': 'text/plain' });
        limitStatuses.push(r.status);
      }
      out.limitStatuses = limitStatuses;

      // 11. Advance 1 hour -> rate limit resets; test save error -> 500
      clock.advance(60 * 60 * 1000);
      shared.save = async () => { throw new Error('disk full'); };
      out.saveErr = await reqHttp('POST', '/api/locked-logs', 'after-reset', { 'Content-Type': 'text/plain' });

      return { out, logs: logs.entries };
    } finally {
      clock.clearAll();
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  const b = await runRoutes(built);
  const o = await runRoutes(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.exact300k.status, 200);
  assert.strictEqual(b.out.over300k.status, 413);
  assert.strictEqual(b.out.over300k.cors, '*');
  assert.strictEqual(b.out.latin1Expand.status, 413);
  assert.deepStrictEqual(b.out.limitStatuses, [200, 200, 200, 200, 200, 429]);
});
