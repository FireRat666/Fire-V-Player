'use strict';
// Build verification and side-by-side behavioral parity tests for server/paste.js.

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

const REL = 'paste';

test('committed server/paste.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'paste target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_PASTE_PATH');
  if (!process.env.FVP_TEST_PASTE_PATH) {
    assert.strictEqual(built, fresh, 'server/paste.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/paste.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/paste.js');
});

test('parity: PasteCodes issue, collision retry, drop, sweep, rate limits, and routes', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_PASTE_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const sent = [];
    // Deterministic sequence that collides once: first 6 calls -> 0,0,0,0,0,0; next 6 -> 0,0,0,0,0,0 (collision!); next 6 -> 1,2,3,4,5,6; then incrementing
    const randSeq = [
      0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0,
      1, 2, 3, 4, 5, 6,
      7, 8, 9, 10, 11, 12,
      13, 14, 15, 16, 17, 18
    ];
    let randIdx = 0;
    const fakeCrypto = {
      randomInt(max) {
        const v = randSeq[randIdx % randSeq.length] % max;
        randIdx++;
        return v;
      }
    };

    const { exports: PasteCodes } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { crypto: fakeCrypto },
      globals: {
        Date: clock.Date,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval,
        console: logs.console
      }
    });

    const app = { send: (ws, cmd, data) => sent.push({ user: ws.u && ws.u.name, cmd, data }) };
    const paste = new PasteCodes(app);
    const timersOnInit = clock.pendingTimers();

    // Ignored invalid sockets
    paste.issue(null);
    paste.issue({ readyState: 1 });

    // Issue for ws1, then issue for ws2 (triggers collision retry!), then re-issue for ws1 (drops old code)
    const ws1 = { u: { id: 'u1', name: 'Alice' }, readyState: 1 };
    const ws2 = { u: { id: 'u2', name: 'Bob' }, readyState: 1 };
    paste.issue(ws1);
    const ws1Code1 = ws1.pasteCode;
    paste.issue(ws2);
    const ws2Code = ws2.pasteCode;
    paste.issue(ws1);
    const ws1Code2 = ws1.pasteCode;

    // Express server on 127.0.0.1:0
    const web = express();
    paste.setupRoutes(web);
    // Quiet error handler so intentional 413 test doesn't print stack trace to stderr
    web.use((err, req, res, next) => {
      res.status(err.status || 500).json({ error: err.type || err.message });
    });
    const server = await new Promise(resolve => {
      const s = web.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;

    const reqHttp = (method, p, body, headers = {}) => new Promise((resolve, reject) => {
      const payload = body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
      const reqHeaders = { ...headers };
      if (payload !== null && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
      const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: reqHeaders }, res => {
        let data = '';
        res.on('data', d => { data += d; });
        res.on('end', () => resolve({
          status: res.statusCode,
          cacheControl: res.headers['cache-control'],
          contentType: res.headers['content-type'],
          body: data
        }));
      });
      r.on('error', reject);
      if (payload !== null) r.write(payload);
      r.end();
    });

    const replies = {};
    try {
      // Pages (/paste, /p/code, /P/code)
      const p1 = await reqHttp('GET', '/paste');
      const p2 = await reqHttp('GET', `/p/${ws2Code}`);
      const p3 = await reqHttp('GET', `/P/${ws2Code}`);
      replies.pages = [p1, p2, p3].map(r => ({
        status: r.status,
        cacheControl: r.cacheControl,
        hasHtml: r.body.includes('<!DOCTYPE html>') || r.body.includes('<html')
      }));

      // Empty text -> 400 (does not count as wrong code)
      replies.emptyText = await reqHttp('POST', '/api/paste', { code: ws2Code, text: '   ' });

      // Valid paste with lowercase + dashes + >500 chars text (truncated to 500)
      clock.advance(5000);
      const longText = '  ' + 'a'.repeat(550) + '  ';
      replies.validLong = await reqHttp('POST', '/api/paste', {
        code: `${ws2Code.slice(0, 3).toLowerCase()}-${ws2Code.slice(3)}`,
        text: longText
      });

      // Body > 8kb -> 413
      const huge = await reqHttp('POST', '/api/paste', { code: ws2Code, text: 'x'.repeat(9000) });
      replies.hugeStatus = huge.status;

      // Closed socket -> 404 + fail (before sweep runs!)
      ws1.readyState = 3;
      replies.closedWs = await reqHttp('POST', '/api/paste', { code: ws1Code2, text: 'hi' });

      // Advance 60s: sweep removes closed ws1 (not yet expired!) while keeping open ws2
      clock.advance(60 * 1000);
      const afterMidSweep = {
        hasWs1: paste.codes.has(ws1Code2),
        hasWs2: paste.codes.has(ws2Code),
        ws1PasteCode: ws1.pasteCode
      };

      // 9 more wrong codes (total 10 = MAX_FAILS) -> still 404, 11th -> 429!
      const wrongStatuses = [];
      for (let i = 0; i < 10; i++) {
        const r = await reqHttp('POST', '/api/paste', { code: 'ZZZZZZ', text: 'x' });
        wrongStatuses.push(r.status);
      }
      replies.wrongStatuses = wrongStatuses;

      // Advance past FAIL_WINDOW_MS (10 min): expired codes swept too!
      clock.advance(10 * 60 * 1000);
      const afterSweep = {
        codesSize: paste.codes.size,
        failsSize: paste.fails.size,
        ws1PasteCode: ws1.pasteCode,
        ws2PasteCode: ws2.pasteCode
      };

      // After window reset, fresh code works again (even if ws.u becomes null after issue -> 'someone')
      const ws3 = { u: { id: 'u3', name: 'Cara' }, readyState: 1 };
      paste.issue(ws3);
      const ws3Code = ws3.pasteCode;
      ws3.u = null;
      replies.afterResetOk = await reqHttp('POST', '/api/paste', { code: ws3Code, text: 'hello' });

      // Explicit drop
      paste.drop(ws3);
      replies.afterDrop = await reqHttp('POST', '/api/paste', { code: ws3Code, text: 'hello' });

      clock.clearAll();
      return {
        timersOnInit,
        codes: [ws1Code1, ws2Code, ws1Code2],
        replies,
        afterMidSweep,
        afterSweep,
        sent,
        logs: logs.entries
      };
    } finally {
      clock.clearAll();
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.timersOnInit.length, 1);
  assert.strictEqual(b.timersOnInit[0].unrefCalled, true);
  assert.strictEqual(b.replies.hugeStatus, 413);
  assert.deepStrictEqual(b.replies.wrongStatuses, [404, 404, 404, 404, 404, 404, 404, 404, 404, 429]);
});

test('parity: paste codes containing digits keep digits while stripping other characters', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_PASTE_PATH');

  async function runDigitScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const sent = [];
    // ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' (indices 23..30 are '2'..'9').
    const randSeq = [
      0, 23, 5, 27, 10, 30,   // A2F6M9 (mixed letters and digits)
      23, 24, 25, 26, 27, 30  // 234569 (all digits)
    ];
    let randIdx = 0;
    const fakeCrypto = {
      randomInt(max) {
        const v = randSeq[randIdx % randSeq.length] % max;
        randIdx++;
        return v;
      }
    };

    const { exports: PasteCodes } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { crypto: fakeCrypto },
      globals: {
        Date: clock.Date,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval,
        console: logs.console
      }
    });

    const app = { send: (ws, cmd, data) => sent.push({ user: ws.u && ws.u.name, cmd, data }) };
    const paste = new PasteCodes(app);
    const wsMixed = { u: { id: 'u1', name: 'Alice' }, readyState: 1 };
    const wsDigits = { u: { id: 'u2', name: 'Bob' }, readyState: 1 };
    paste.issue(wsMixed);
    paste.issue(wsDigits);
    const mixedCode = wsMixed.pasteCode;
    const digitCode = wsDigits.pasteCode;

    const web = express();
    paste.setupRoutes(web);
    const server = await new Promise(resolve => {
      const s = web.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;

    const postPaste = body => new Promise((resolve, reject) => {
      const payload = JSON.stringify(body);
      const r = http.request({
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/api/paste',
        headers: { 'Content-Type': 'application/json' }
      }, res => {
        let data = '';
        res.on('data', d => { data += d; });
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      });
      r.on('error', reject);
      r.write(payload);
      r.end();
    });

    try {
      const mixedFormatted = `  ${mixedCode.slice(0, 2).toLowerCase()}-${mixedCode.slice(2, 4)} ${mixedCode.slice(4)}!  `;
      const mixedOk = await postPaste({ code: mixedFormatted, text: 'https://youtu.be/abc' });
      const digitsFormatted = `${digitCode.slice(0, 3)}-${digitCode.slice(3)}.`;
      const digitsOk = await postPaste({ code: digitsFormatted, text: 'https://example.com/v.mp4' });
      const numericCodeOk = await postPaste({ code: Number(digitCode), text: 'numeric' });
      const wrongDigit = await postPaste({ code: `${digitCode.slice(0, 5)}8`, text: 'nope' });

      return {
        codes: [mixedCode, digitCode],
        replies: { mixedOk, digitsOk, numericCodeOk, wrongDigit },
        sent,
        logs: logs.entries
      };
    } finally {
      clock.clearAll();
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  const b = await runDigitScenario(built);
  const o = await runDigitScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.match(b.codes[0], /[A-Z]/);
  assert.match(b.codes[0], /[2-9]/);
  assert.match(b.codes[1], /^[2-9]{6}$/);
  assert.strictEqual(b.replies.mixedOk.status, 200);
  assert.strictEqual(b.replies.digitsOk.status, 200);
  assert.strictEqual(b.replies.numericCodeOk.status, 200);
  assert.strictEqual(b.replies.wrongDigit.status, 404);
});
