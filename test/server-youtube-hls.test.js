'use strict';
// Build verification and side-by-side behavioral parity tests for server/youtube/hls.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');
const express = require('express');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'youtube/hls';

function packSpec(obj) {
  return zlib.deflateRawSync(Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64url');
}

function makeValidSpec(overrides = {}) {
  const base = {
    v: {
      u: 'https://rr1---sn.googlevideo.com/videoplayback?ip=2001%3Adb8%3A%3A1&id=v1',
      init: [0, 700],
      idx: [701, 1200],
      codecs: 'avc1.640028',
      bw: 2500000,
      first: 1201,
      refs: [[50000, 5000], [60000, 4000]],
      w: 1920,
      h: 1080
    },
    a: {
      u: 'https://googlevideo.com/videoplayback?ip=1.2.3.4&id=a1',
      init: [0, 500],
      idx: [501, 900],
      codecs: 'mp4a.40.2',
      bw: 128000,
      first: 901,
      refs: [[12000, 500]]
    }
  };
  return {
    v: { ...base.v, ...(overrides.v || {}) },
    a: { ...base.a, ...(overrides.a || {}) }
  };
}

test('committed server/youtube/hls.js matches fresh build and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'youtube/hls target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_HLS_PATH');
  if (!process.env.FVP_TEST_YT_HLS_PATH) {
    assert.strictEqual(built, fresh, 'server/youtube/hls.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/youtube/hls.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename, globals: { process: { env: {} } } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, globals: { process: { env: {} } } });
  assertExportParity(builtMod, origMod, 'server/youtube/hls.js');
  assert.deepStrictEqual(builtMod.required, ['crypto', 'zlib', 'express']);
});

test('parity: unpack security checks, limits, playlist generation, and familyOf', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_HLS_PATH');
  const o = loadCjsModule(orig, { filename: virtualFilename, globals: { process: { env: {} } } }).exports;
  const b = loadCjsModule(built, { filename: virtualFilename, globals: { process: { env: {} } } }).exports;

  // familyOf
  for (const ip of ['1.2.3.4', '::ffff:192.168.0.1', '2001:db8::1', '::1', 'not-an-ip', '', null]) {
    assert.strictEqual(b.familyOf(ip), o.familyOf(ip), `familyOf(${ip})`);
  }

  // Valid spec + playlists (including safeUri quoting edge case & sub-1s targetduration clamp)
  const validSpec = makeValidSpec();
  const validM = packSpec(validSpec);
  assert.deepStrictEqual(b.unpack(validM), o.unpack(validM));
  assert.strictEqual(b.masterPlaylist(validSpec, validM), o.masterPlaylist(validSpec, validM));
  assert.strictEqual(b.masterPlaylist(validSpec, validM, 'k=abc'), o.masterPlaylist(validSpec, validM, 'k=abc'));
  assert.strictEqual(b.mediaPlaylist(validSpec.v), o.mediaPlaylist(validSpec.v));
  assert.strictEqual(b.mediaPlaylist(validSpec.a), o.mediaPlaylist(validSpec.a));
  // Test safeUri escaping on direct mediaPlaylist call with quotes/newlines
  const quoteTrack = { ...validSpec.a, u: 'https://googlevideo.com/v?q="a"\r\nb' };
  assert.strictEqual(b.mediaPlaylist(quoteTrack), o.mediaPlaylist(quoteTrack));
  assert.ok(!b.mediaPlaylist(quoteTrack).includes('q="a"'));

  // Security & limit rejection matrix
  const hugeBomb = zlib.deflateRawSync(Buffer.alloc(200_001, 0x20)).toString('base64url');
  const badCases = [
    ['non-string', 123],
    ['empty', ''],
    ['too-long-param', 'a'.repeat(14001)],
    ['bad-chars', validM + '='],
    ['corrupt-deflate', 'AAAA'],
    ['inflate-bomb', hugeBomb],
    ['http-url', packSpec(makeValidSpec({ v: { u: 'http://googlevideo.com/v' } }))],
    ['creds-in-url', packSpec(makeValidSpec({ v: { u: 'https://u:p@googlevideo.com/v' } }))],
    ['evil-host-suffix', packSpec(makeValidSpec({ v: { u: 'https://evilgooglevideo.com/v' } }))],
    ['evil-host-prefix', packSpec(makeValidSpec({ v: { u: 'https://googlevideo.com.evil.com/v' } }))],
    ['url-over-4000', packSpec(makeValidSpec({ v: { u: 'https://googlevideo.com/' + 'a'.repeat(4000) } }))],
    ['bad-range-order', packSpec(makeValidSpec({ v: { init: [100, 99] } }))],
    ['bad-codecs', packSpec(makeValidSpec({ v: { codecs: 'avc1",BAD' } }))],
    ['empty-refs', packSpec(makeValidSpec({ v: { refs: [] } }))],
    ['refs-over-6000', packSpec(makeValidSpec({ v: { refs: Array.from({ length: 6001 }, () => [10, 1000]) } }))],
    ['non-positive-ref', packSpec(makeValidSpec({ v: { refs: [[0, 1000]] } }))],
    ['zero-height', packSpec(makeValidSpec({ v: { h: 0 } }))],
    ['offset-overflow', packSpec(makeValidSpec({ v: { first: Number.MAX_SAFE_INTEGER, refs: [[10, 1000]] } }))],
    ['playlist-over-16MB', packSpec(makeValidSpec({
      v: {
        u: 'https://googlevideo.com/' + 'a'.repeat(3900),
        refs: Array.from({ length: 4500 }, () => [100, 1000])
      }
    }))]
  ];
  for (const [label, input] of badCases) {
    assert.strictEqual(b.unpack(input), null, `built should reject ${label}`);
    assert.strictEqual(b.unpack(input), o.unpack(input), `parity for ${label}`);
  }
});

test('parity: HLS HTTP routes (master/video/audio, seen IPv4/IPv6 mismatch, keep GET/POST & expiry, DEBUG logs)', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_HLS_PATH');
  const validM = packSpec(makeValidSpec());

  async function runRoutes(source, debugFlag) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const { exports: hls } = loadCjsModule(source, {
      filename: virtualFilename,
      globals: {
        Date: clock.Date,
        console: logs.console,
        process: { env: debugFlag ? { FVP_HLS_DEBUG: '1' } : {} }
      }
    });

    const app = express();
    hls.setupRoutes(app);
    const server = await new Promise(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;

    const reqHttp = (method, p, headers = {}, body = undefined) => new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
        let data = '';
        res.on('data', d => { data += d; });
        res.on('end', () => resolve({
          status: res.statusCode,
          contentType: res.headers['content-type'] || null,
          cacheControl: res.headers['cache-control'] || null,
          cors: res.headers['access-control-allow-origin'] || null,
          body: data
        }));
      });
      r.on('error', reject);
      if (body !== undefined) r.write(body);
      r.end();
    });

    const res = {};
    try {
      res.seenInvalid = await reqHttp('GET', '/yt-hls/seen?m=bad');
      res.seenBefore = await reqHttp('GET', `/yt-hls/seen?m=${validM}`);
      res.otherFile = await reqHttp('GET', `/yt-hls/other.m3u8?m=${validM}`);
      res.badMaster = await reqHttp('GET', '/yt-hls/master.m3u8?m=bad', { 'User-Agent': 'TestPlayer/1' });

      // Fetch over IPv6 first (matches IPv6-bound video)
      res.masterV6 = await reqHttp('GET', `/yt-hls/master.m3u8?m=${validM}`, {
        'CF-Connecting-IP': '2001:db8::99',
        'User-Agent': 'UnityPlayer/2022'
      });
      res.seenAfterV6 = await reqHttp('GET', `/yt-hls/seen?m=${validM}`);

      // Fetch video over IPv4 -> mismatch becomes true and stays true even after another IPv6 fetch!
      res.videoV4 = await reqHttp('GET', `/yt-hls/video.m3u8?m=${validM}`, { 'CF-Connecting-IP': '203.0.113.5' });
      res.audioV6 = await reqHttp('GET', `/yt-hls/audio.m3u8?m=${validM}`, { 'CF-Connecting-IP': '2001:db8::99' });
      res.seenAfterV4 = await reqHttp('GET', `/yt-hls/seen?m=${validM}`);

      // Expire seen at 10 minutes
      clock.advance(10 * 60 * 1000);
      res.seenExpired = await reqHttp('GET', `/yt-hls/seen?m=${validM}`);

      // keep via POST & GET, oversized POST -> 413, bad k -> 400, valid k -> master references k=...
      res.keepGetBad = await reqHttp('GET', '/yt-hls/keep?m=bad');
      res.keepGetOk = await reqHttp('GET', `/yt-hls/keep?m=${validM}`);
      res.keepPostOk = await reqHttp('POST', '/yt-hls/keep', { 'Content-Type': 'text/plain' }, `  ${validM}  `);
      res.keepPostTooBig = await reqHttp('POST', '/yt-hls/keep', { 'Content-Type': 'text/plain' }, 'a'.repeat(16000));

      const k = JSON.parse(res.keepPostOk.body).k;
      res.masterViaK = await reqHttp('GET', `/yt-hls/master.m3u8?k=${k}`);
      res.badKFormat = await reqHttp('GET', '/yt-hls/master.m3u8?k=not-43-chars');

      // Advance 8h59m59s -> still valid and refreshes KEEP_MS!
      clock.advance(9 * 60 * 60 * 1000 - 1000);
      res.masterViaKRefreshed = await reqHttp('GET', `/yt-hls/master.m3u8?k=${k}`);
      // Advance 1h (now 10h - 1s past initial keep, 1h past refresh -> only valid if refreshed!)
      clock.advance(60 * 60 * 1000);
      res.masterViaKStillAliveAfterRefresh = await reqHttp('GET', `/yt-hls/master.m3u8?k=${k}`);
      // Advance 9h -> expired!
      clock.advance(9 * 60 * 60 * 1000);
      res.masterViaKExpired = await reqHttp('GET', `/yt-hls/master.m3u8?k=${k}`);

      return { res, logs: logs.entries };
    } finally {
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  for (const dbg of [false, true]) {
    const b = await runRoutes(built, dbg);
    const o = await runRoutes(orig, dbg);
    assert.deepStrictEqual(b, o, `debug=${dbg}`);
    assert.strictEqual(b.res.keepPostTooBig.status, 413);
    assert.strictEqual(b.res.keepPostTooBig.cors, '*');
    assert.strictEqual(JSON.parse(b.res.seenAfterV4.body).mismatch, true);
    assert.strictEqual(JSON.parse(b.res.seenExpired.body).seen, false);
    assert.strictEqual(b.res.masterViaKRefreshed.status, 200);
    assert.strictEqual(b.res.masterViaKStillAliveAfterRefresh.status, 200);
    assert.strictEqual(b.res.masterViaKExpired.status, 400);
    if (dbg) {
      // Never log raw client IPs!
      const allLogs = JSON.stringify(b.logs);
      assert.ok(!allLogs.includes('203.0.113.5'), 'must not log raw IPv4');
      assert.ok(!allLogs.includes('2001:db8::99'), 'must not log raw IPv6');
    }
  }
});
