'use strict';
// Build verification and side-by-side behavioral parity tests for server/traffic.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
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

const REL = 'traffic';

test('committed server/traffic.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'traffic target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_TRAFFIC_PATH');
  if (!process.env.FVP_TEST_TRAFFIC_PATH) {
    assert.strictEqual(built, fresh, 'server/traffic.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/traffic.ts by `npm run build`.'));

  const clockO = createFakeClock(1_700_000_000_000);
  const clockB = createFakeClock(1_700_000_000_000);
  const origMod = loadCjsModule(orig, { filename: virtualFilename, globals: { Date: clockO.Date } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, globals: { Date: clockB.Date } });
  assertExportParity(builtMod, origMod, 'server/traffic.js');
});

test('parity: WebSocket tracking, messages, TOP=8 sorting, open streams, 80-char and 1000-key limits, and timers', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_TRAFFIC_PATH');

  function runScenario(source, envMinutes) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const { exports: traffic } = loadCjsModule(source, {
      filename: virtualFilename,
      globals: {
        Date: clock.Date,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval,
        console: logs.console,
        process: { env: envMinutes !== undefined ? { TRAFFIC_LOG_MINUTES: envMinutes } : {} }
      }
    });

    // 1. Idle report emits no log
    clock.advance(60_000);
    traffic.report();
    const afterIdleCount = logs.entries.length;

    // 2. Null socket ignored; real socket starts from pre-existing bytes
    traffic.track(null);
    traffic.track(undefined);
    const sock = new EventEmitter();
    sock.bytesWritten = 1000;
    sock.bytesRead = 500;
    traffic.track(sock);

    // Messages (10 distinct commands to verify TOP=8 truncation & UTF-8 byte length)
    for (let i = 0; i < 10; i++) {
      traffic.message(`cmd-${i}`, 'x'.repeat((i + 1) * 10000) + '\u00e9');
    }
    traffic.message('cmd-9', Buffer.alloc(50000));

    // Socket writes & reads before mid-period report
    sock.bytesWritten = 250_000;
    sock.bytesRead = 12_500;

    // Middleware: POST ignored, GET & HEAD tracked, open stream mid-report, 304, 404, 500, finish+close dedup
    const mw = traffic.middleware();

    function makeReqRes(method, reqPath, statusCode = 200) {
      const res = new EventEmitter();
      res.statusCode = statusCode;
      res.written = [];
      res.write = function (chunk, encoding, cb) {
        res.written.push(['write', typeof chunk === 'string' ? chunk.length : (chunk ? chunk.length : 0), typeof encoding, typeof cb]);
        return true;
      };
      res.end = function (chunk, encoding, cb) {
        res.written.push(['end', typeof chunk === 'string' ? chunk.length : (chunk && typeof chunk !== 'function' ? chunk.length : 0), typeof encoding, typeof cb]);
        return res;
      };
      const req = { method, path: reqPath };
      let nextCalled = 0;
      mw(req, res, () => { nextCalled++; });
      return { req, res, nextCalled };
    }

    const post = makeReqRes('POST', '/api/ignore', 200);
    post.res.write('ignored');
    post.res.end();

    // Open streaming response (0 bytes at first report -> skipped; later sends bytes -> counted; then closes without finish)
    const idleStream = makeReqRes('GET', '/stream/idle', 200);
    const activeStream = makeReqRes('GET', '/stream/radio', 200);
    activeStream.res.write(Buffer.alloc(1024 * 512));

    // 200 with string + encoding + callback + finish + close (dedup!)
    const okGet = makeReqRes('GET', '/core.js', 200);
    okGet.res.write('YWJjZA==', 'base64', () => {}); // 8 chars base64 = 6 bytes!
    okGet.res.write('hello', () => {});
    okGet.res.end('world');
    okGet.res.emit('finish');
    okGet.res.emit('close');

    // HEAD + end(cb) + 304
    const head304 = makeReqRes('HEAD', '/core.js', 304);
    head304.res.end(() => {});
    head304.res.emit('finish');

    // 404 and 500 folded
    const r404 = makeReqRes('GET', '/missing-1', 404);
    r404.res.end('not found');
    r404.res.emit('finish');
    const r500 = makeReqRes('GET', '/boom-1', 500);
    r500.res.end('err');
    r500.res.emit('finish');

    // 80-char path truncation boundary (80 vs 81)
    const p80 = '/' + 'a'.repeat(79);
    const p81 = '/' + 'a'.repeat(80);
    const r80 = makeReqRes('GET', p80, 200);
    r80.res.end('1234');
    r80.res.emit('finish');
    const r81 = makeReqRes('GET', p81, 200);
    r81.res.end('5678');
    r81.res.emit('finish');

    clock.advance(30 * 60 * 1000);
    traffic.report();
    const afterFirstReportOpenSize = traffic.open.size;

    // Now close socket and finish streams
    sock.bytesWritten = 300_000;
    sock.bytesRead = 20_000;
    sock.emit('close');
    activeStream.res.write(Buffer.alloc(256 * 1024));
    activeStream.res.emit('close');
    idleStream.res.end();
    idleStream.res.emit('finish');

    // Test MAX_FILE_KEYS = 1000 boundary (1000 distinct paths kept, 1001st goes to '(other)')
    for (let i = 0; i < 1001; i++) {
      const r = makeReqRes('GET', `/p/${i}`, 200);
      r.res.end('x');
      r.res.emit('finish');
    }
    const keysSnap = {
      hasP999: traffic.files.has('/p/999'),
      hasP1000: traffic.files.has('/p/1000'),
      otherEntry: traffic.files.get('(other)') || null,
      pathKeys: traffic.pathKeys
    };

    // Start interval timer, advance, stop
    traffic.start();
    const timersAfterStart = clock.pendingTimers();
    clock.advance(Number(envMinutes) > 0 ? Number(envMinutes) * 60_000 : 60 * 60_000);
    traffic.stop();
    const timersAfterStop = clock.pendingTimers();

    return {
      afterIdleCount,
      afterFirstReportOpenSize,
      keysSnap,
      timersAfterStart,
      timersAfterStop,
      socketsSize: traffic.sockets.size,
      openSize: traffic.open.size,
      logs: logs.entries
    };
  }

  for (const envVal of [undefined, '0', '-5', 'abc', '15']) {
    const b = runScenario(built, envVal);
    const o = runScenario(orig, envVal);
    assert.deepStrictEqual(b, o, `env=${envVal}`);
    assert.strictEqual(b.afterIdleCount, 0);
    assert.strictEqual(b.timersAfterStart.length, 1);
    assert.strictEqual(b.timersAfterStart[0].unrefCalled, true);
    assert.strictEqual(b.timersAfterStop.length, 0);
    assert.strictEqual(b.keysSnap.hasP999, false); // activeStream + idleStream took 2 keys before loop
    assert.ok(b.keysSnap.otherEntry !== null);
  }
});

test('parity: middleware works end-to-end with real Express server on 127.0.0.1', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_TRAFFIC_PATH');

  async function runHttp(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const { exports: traffic } = loadCjsModule(source, {
      filename: virtualFilename,
      globals: { Date: clock.Date, console: logs.console }
    });
    const app = express();
    app.use(traffic.middleware());
    app.get('/hello', (req, res) => res.send('hello world'));
    app.post('/post', (req, res) => res.send('posted'));
    app.get('/err', (req, res) => res.status(502).send('bad gateway'));
    const server = await new Promise(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const port = server.address().port;
      const req = (method, p) => new Promise((resolve, reject) => {
        http.request({ host: '127.0.0.1', port, method, path: p }, res => {
          let body = '';
          res.on('data', d => { body += d; });
          res.on('end', () => resolve({ status: res.statusCode, body }));
        }).on('error', reject).end();
      });
      const r1 = await req('GET', '/hello');
      const r2 = await req('POST', '/post');
      const r3 = await req('GET', '/missing');
      const r4 = await req('GET', '/err');
      clock.advance(60_000);
      const files = [...traffic.files.entries()];
      traffic.report();
      return { r1, r2, r3, r4, files, logs: logs.entries };
    } finally {
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  assert.deepStrictEqual(await runHttp(built), await runHttp(orig));
});
