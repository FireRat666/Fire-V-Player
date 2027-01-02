'use strict';
// Build verification and side-by-side behavioral parity tests for server/radio.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'radio';

function makeFakeRes({ ok = true, status = 200, url = '', finalUrl = '', headers = {}, chunks = [], json = null }) {
  const map = new Map();
  for (const [k, v] of Object.entries(headers)) map.set(k.toLowerCase(), String(v));
  let cancelled = false;
  let idx = 0;
  return {
    ok,
    status,
    url,
    finalUrl: finalUrl || url,
    headers: {
      get: name => map.get(String(name).toLowerCase()) || null,
      keys: () => map.keys()
    },
    async json() { return json; },
    body: {
      async cancel() { cancelled = true; },
      getReader() {
        return {
          async read() {
            if (cancelled || idx >= chunks.length) return { done: true, value: undefined };
            const item = chunks[idx++];
            if (typeof item === 'function') return item();
            return { done: false, value: Buffer.isBuffer(item) ? item : Buffer.from(item) };
          },
          async cancel() { cancelled = true; }
        };
      }
    },
    wasCancelled: () => cancelled
  };
}

class FakeListError extends Error {}

function makeRadioEnv(source, { clock, logs, env = {}, fetchPublic, listSource, fakeFetch, fakeHttpsGet }) {
  const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
    filename: path.join(ROOT, 'server', 'cache.js'),
    globals: { Date: clock.Date }
  }).exports;
  const virtualFilename = path.join(ROOT, 'server', 'radio.js');
  const listsMock = {
    ListError: FakeListError,
    listSource: listSource || (() => null),
    fetchPublic: fetchPublic || (async () => makeFakeRes({ ok: false, status: 404 }))
  };
  const mocks = {
    './cache.js': cacheMod,
    './lists.js': listsMock
  };
  if (fakeHttpsGet) mocks.https = { get: fakeHttpsGet };
  const mod = loadCjsModule(source, {
    filename: virtualFilename,
    mocks,
    globals: {
      Date: clock.Date,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      console: logs.console,
      process: { env },
      fetch: fakeFetch || (async () => makeFakeRes({ ok: false, status: 404 })),
      AbortSignal: { timeout: ms => ({ timeoutMs: ms }) }
    }
  });
  return mod.exports;
}

test('committed server/radio.js matches fresh build and preserves exact export shape and lazy lists require', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'radio target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_RADIO_PATH');
  if (!process.env.FVP_TEST_RADIO_PATH) {
    assert.strictEqual(built, fresh, 'server/radio.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/radio.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename, globals: { process: { env: {} } } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, globals: { process: { env: {} } } });
  assertExportParity(builtMod, origMod, 'server/radio.js');
  assert.deepStrictEqual(builtMod.required, ['stream', 'https', './cache.js', '../public/media-sources.js']);
  assert.strictEqual(builtMod.exports.REFUSED_NOTE, origMod.exports.REFUSED_NOTE);
  assert.strictEqual(builtMod.exports.stationLink(42), origMod.exports.stationLink(42));
});

test('parity: parsePlaylist, looksLikeRadio, songText, and nowPlayingKind', () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_RADIO_PATH');

  function run(source) {
    const clock = createFakeClock(Date.UTC(2026, 5, 1, 12, 0, 0));
    const logs = createLogCapture();
    const r = makeRadioEnv(source, {
      clock,
      logs,
      listSource: u => (u.includes('tubitv.com/category/') ? { kind: 'streaming' } : u.includes('.txt') ? { kind: 'file' } : null)
    });

    const parsed = {
      xspf: r.parsePlaylist('\ufeff<?xml version="1.0"?><playlist><title>Root &amp; Radio</title><trackList>' +
        '<track><title>Track &#8217; 1</title><location>http://stream.example.com/a?x=1&amp;y=2</location></track>' +
        '<track><title>Bad</title><location>ftp://ignored</location></track></trackList></playlist>'),
      pls: r.parsePlaylist('[playlist]\nFile10=http://s.example/10\nTitle10=Ten\nFile2=http://s.example/2\nTitle2=Two\nFile1=http://s.example/1\nTitle1=One\nFile3=not-a-url'),
      m3u: r.parsePlaylist('#EXTM3U\n#EXTINF:-1,My Station\nhttp://s.example:8000/\n# comment\nhttp://s.example:8001/'),
      empty: r.parsePlaylist('')
    };

    const looks = {
      empty: r.looksLikeRadio(''),
      pls: r.looksLikeRadio('[playlist]\nFile1=http://s.example:8000/'),
      xspf: r.looksLikeRadio('<playlist><track><location>http://s.example:8000/</location></track></playlist>'),
      m3uSameName: r.looksLikeRadio('#EXTINF:-1,Radio\nhttp://s1:8000/\n#EXTINF:-1,Radio\nhttp://s2:8000/'),
      m3uMultiNamed: r.looksLikeRadio('#EXTINF:-1,Radio A\nhttp://s1:8000/\n#EXTINF:-1,Radio B\nhttp://s2:8000/'),
      m3uWithMp3: r.looksLikeRadio('http://example.com/song.mp3'),
      m3uWithTubiList: r.looksLikeRadio('https://tubitv.com/category/action'),
      m3uWith11Plain: r.looksLikeRadio(Array.from({ length: 11 }, (_, i) => `http://s${i}:8000/`).join('\n'), 'text/plain'),
      m3uWith11Mime: r.looksLikeRadio(Array.from({ length: 11 }, (_, i) => `http://s${i}:8000/`).join('\n'), 'audio/x-mpegurl'),
      m3uWith10Plain: r.looksLikeRadio(Array.from({ length: 10 }, (_, i) => `http://s${i}:8000/`).join('\n'), 'text/plain')
    };

    const songs = {
      normal: r.songText('  Artist - Song Name  '),
      long: r.songText('x'.repeat(200)),
      placeholders: ['-', 'Unknown', 'N/A', 'null', 'undefined', '  -  '].map(x => r.songText(x)),
      rmcFresh: r.songText('Song Title~The Band~Album~2026~ISRC~180~2026-06-01T11:58:00~extra'),
      rmcJustInsidePast: r.songText('Song~Band~A~2026~I~180~2026-06-01T08:59:00'),
      rmcTooOld: r.songText('Song~Band~A~2026~I~180~2026-06-01T08:50:00'),
      rmcTooFuture: r.songText('Song~Band~A~2026~I~180~2026-06-01T15:01:00')
    };

    const kinds = [
      'https://directory.shoutcast.com/sbin/tunein-station.m3u?id=123',
      'https://stream.example.com/live.mp3',
      'https://stream.example.com/video.mp4',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'not-a-url'
    ].map(u => r.nowPlayingKind(u));

    return { parsed, looks, songs, kinds };
  }

  const b = run(built);
  const o = run(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.parsed.pls.streams.map(s => s.url), ['http://s.example/1', 'http://s.example/2', 'http://s.example/10']);
  assert.strictEqual(b.looks.m3uMultiNamed, false);
  assert.strictEqual(b.looks.m3uWith11Plain, false);
  assert.strictEqual(b.looks.m3uWith11Mime, true);
  assert.strictEqual(b.looks.m3uWith10Plain, true);
  assert.strictEqual(b.songs.rmcFresh, 'Song Title - The Band');
  assert.strictEqual(b.songs.rmcJustInsidePast, 'Song - Band');
  assert.strictEqual(b.songs.rmcTooOld, null);
  assert.strictEqual(b.songs.rmcTooFuture, null);
  assert.deepStrictEqual(b.kinds, ['radio', 'file', null, null, null]);
});

test('parity: resolveLink across all radio sites, readStation limits/retries, soundStation, and sniff', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_RADIO_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const publicCalls = [];
    const fetchCalls = [];
    const httpsCalls = [];

    const fetchPublic = async (url, opts = {}) => {
      publicCalls.push({ url, ua: opts.headers && opts.headers['User-Agent'], range: opts.headers && opts.headers.Range });

      // Shoutcast XSPF
      if (url === 'https://directory.shoutcast.com/sbin/tunein-station.xspf?id=777') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'application/xspf+xml' },
          chunks: ['<playlist><title>(#1 - 10/100) Cool Jazz</title><trackList><track><location>http://jazz.example:8000/</location></track></trackList></playlist>']
        });
      }
      // SomaFM PLS
      if (url === 'https://api.somafm.com/groovesalad.pls') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/x-scpls' },
          chunks: ['[playlist]\nFile1=https://ice.somafm.com/groovesalad\nTitle1=SomaFM: Groove Salad (#1): Chilled beats\n']
        });
      }
      // rcast
      if (url === 'https://stream.rcast.net/999') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg', 'icy-name': 'RCast Rock' },
          chunks: [Buffer.from('audio')]
        });
      }
      // internet-radio listed stream (HTML to browser, audio to RELAY_UA!)
      if (url === 'http://listed.example:8000/') {
        if ((opts.headers && opts.headers['User-Agent'] || '').includes('Mozilla')) {
          return makeFakeRes({ url, headers: { 'content-type': 'text/html' }, chunks: ['<html>Shoutcast Status</html>'] });
        }
        return makeFakeRes({ url, headers: { 'content-type': 'audio/mpeg', 'icy-name': 'Listed Station' }, chunks: [Buffer.from('mp3')] });
      }
      // application/octet-stream split playlist (exact 64 KB vs 64 KB + 1)
      if (url === 'https://pls.example/exact64k.pls') {
        const prefix = '[playlist]\nFile1=http://s.example:8000/\nTitle1=Exact64K\n';
        const pad = ' '.repeat(64 * 1024 - prefix.length);
        return makeFakeRes({
          url,
          headers: { 'content-type': 'application/octet-stream' },
          chunks: ['[', 'playlist]\nFile1=http://s.example:8000/\nTitle1=Exact64K\n', pad]
        });
      }
      if (url === 'https://pls.example/over64k.pls') {
        const prefix = '[playlist]\nFile1=http://s.example:8000/\n';
        const pad = ' '.repeat(64 * 1024 - prefix.length + 1);
        return makeFakeRes({
          url,
          headers: { 'content-type': 'application/octet-stream' },
          chunks: [prefix, pad]
        });
      }
      // application/octet-stream raw binary audio (not a playlist)
      if (url === 'https://bin.example/raw') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'application/octet-stream', 'icy-name': 'Raw Bin Audio' },
          chunks: [Buffer.alloc(600, 0xaa)]
        });
      }
      // ISO-8859-1 PLS decoding
      if (url === 'https://latin.example/st.pls') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/x-scpls; charset=iso-8859-1' },
          chunks: [Buffer.from('[playlist]\nFile1=http://s.example:8000/\nTitle1=Caf\xe9 Radio\n', 'latin1')]
        });
      }
      // soundStation cases
      if (url === 'https://icy.example/live.mp3') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/mpeg', 'icy-name': 'FM_RMC_aac_segrate' } });
      }
      if (url === 'https://icy.example/named.aac') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/aac', 'icy-name': 'Spoon Acoustic Rock' } });
      }
      if (url === 'https://rec.example/song.mp3') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/mpeg', 'content-length': '5000000', 'accept-ranges': 'bytes' } });
      }
      if (url === 'https://probe.example/live200.mp3') {
        return makeFakeRes({ url, status: 200, headers: { 'content-type': 'audio/mpeg' } });
      }
      if (url === 'https://probe.example/file206.mp3') {
        if (opts.headers && opts.headers.Range === 'bytes=0-0') {
          return makeFakeRes({ url, status: 206, headers: { 'content-type': 'audio/mpeg' } });
        }
        return makeFakeRes({ url, status: 200, headers: { 'content-type': 'audio/mpeg' } });
      }
      if (url === 'http://geo.example/live.mp3') {
        return makeFakeRes({ url, ok: false, status: 403, headers: { 'content-type': 'text/plain' } });
      }
      if (url === 'https://geo.example/live.mp3') {
        return makeFakeRes({ url, ok: false, status: 403, headers: { 'content-type': 'text/plain' } });
      }
      if (url === 'http://s3.example/private.mp3') {
        return makeFakeRes({ url, ok: false, status: 403, headers: { 'content-type': 'application/xml' } });
      }
      // sniff cases
      if (url === 'https://unknown.example/listen') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/mpeg', 'icy-name': 'Sniffed Station' } });
      }
      if (url === 'https://unknown.example/recordings.m3u') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/x-mpegurl' },
          chunks: ['https://rec.example/song.mp3\n']
        });
      }
      if (url === 'https://unknown.example/named.m3u') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/x-mpegurl' },
          chunks: ['#EXTINF:-1,Station A\nhttp://a:8000/\n#EXTINF:-1,Station B\nhttp://b:8000/\n']
        });
      }
      return makeFakeRes({ ok: false, status: 404, url });
    };

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init && init.signal && init.signal.timeoutMs });
      // internet-radio.com hosted station
      if (url === 'https://www.internet-radio.com/station/cooljazz/') {
        return makeFakeRes({
          url,
          chunks: ['<section class="station-band"><h1>Cool <b>Jazz</b></h1><button data-stream-url="https://proxy.ir/1" data-fallback-url="http://orig.ir:8000/" data-title="Cool Jazz FM"></button></section><section><button data-stream-url="http://related"></button></section>']
        });
      }
      // Radio Monte Carlo web-radio, playlist fallback, and redirect rejection
      if (url === 'https://www.radiomontecarlo.net/web-radio/rmc-buddha/') {
        return makeFakeRes({
          url,
          chunks: ['<meta property="og:title" content="Buddha Bar - Radio Monte Carlo"><script>var u="https:\\/\\/icy.unitedradio.it\\/rmc_buddha.aac";</script>']
        });
      }
      if (url === 'https://www.radiomontecarlo.net/web-radio/morning-show/') {
        // Redirected to another page -> exact check rejects!
        return makeFakeRes({ url: 'https://www.radiomontecarlo.net/web-radio/other/', chunks: ['<html>redirected</html>'] });
      }
      if (url === 'https://www.radiomontecarlo.net/radio-onair/') {
        return makeFakeRes({ url, chunks: ['<script>"https://icy.unitedradio.it/RMC_main.aac"</script>'] });
      }
      // OndaCast
      if (url === 'https://ondacast.com/api/v2/stations/onda-fm') {
        return makeFakeRes({ url, chunks: [JSON.stringify({ data: { name: 'Onda FM', stream_url: 'https://stream.onda/live' } })] });
      }
      return makeFakeRes({ ok: false, status: 404, url });
    };

    // Fake https.get for Radio Browser (first server fails, second succeeds!)
    const fakeHttpsGet = (url, opts, cb) => {
      httpsCalls.push({ url, autoSelectFamily: opts.autoSelectFamily, attemptTimeout: opts.autoSelectFamilyAttemptTimeout, timeout: opts.timeout });
      const req = new EventEmitter();
      req.destroy = err => { if (err) queueMicrotask(() => req.emit('error', err)); };
      queueMicrotask(() => {
        if (url === 'https://all.api.radio-browser.info/json/servers') {
          const res = new EventEmitter();
          res.statusCode = 200;
          res.resume = () => {};
          cb(res);
          res.emit('data', Buffer.from(JSON.stringify([{ name: 'bad.example.com' }, { name: 's1.api.radio-browser.info' }, { name: 's2.api.radio-browser.info' }])));
          res.emit('end');
          return;
        }
        if (url.startsWith('https://s1.api.radio-browser.info/')) {
          const res = new EventEmitter();
          res.statusCode = 503;
          res.resume = () => {};
          cb(res);
          return;
        }
        if (url.startsWith('https://s2.api.radio-browser.info/json/stations/byuuid/')) {
          const res = new EventEmitter();
          res.statusCode = 200;
          res.resume = () => {};
          cb(res);
          res.emit('data', Buffer.from(JSON.stringify([{
            name: 'RB Station',
            url_resolved: 'https://rb.example/live',
            url: 'http://rb.example/fallback'
          }])));
          res.emit('end');
          return;
        }
        req.emit('error', new Error('unexpected https url ' + url));
      });
      return req;
    };

    const r = makeRadioEnv(source, { clock, logs, fetchPublic, fakeFetch, fakeHttpsGet });
    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, error: e.message }; }
    };

    const out = {};
    out.shoutcast = await r.resolveLink('https://directory.shoutcast.com/sbin/tunein-station.pls?id=777');
    out.radiobrowser = await r.resolveLink('https://www.radio-browser.info/history/12345678-1234-1234-1234-123456789abc');
    out.somafm = await r.resolveLink('https://somafm.com/groovesalad/');
    out.rcast = await r.resolveLink('https://www.rcast.net/dir/999');
    out.irHosted = await r.resolveLink('https://www.internet-radio.com/station/cooljazz/');
    out.irListed = await r.resolveLink('http://listed.example:8000/#internet-radio');
    out.rmcWeb = await r.resolveLink('https://www.radiomontecarlo.net/web-radio/rmc-buddha/');
    out.rmcPlaylistFallback = await r.resolveLink('https://www.radiomontecarlo.net/playlist/morning-show/');
    out.rmcWebRedirected = await tryCall(() => r.resolveLink('https://www.radiomontecarlo.net/web-radio/morning-show/'));
    out.ondacast = await r.resolveLink('https://ondacast.com/station/onda-fm');
    out.exact64k = await tryCall(() => r.resolveLink('https://pls.example/exact64k.pls#radio'));
    out.over64k = await tryCall(() => r.resolveLink('https://pls.example/over64k.pls#radio'));
    out.rawBin = await r.resolveLink('https://bin.example/raw#radio');
    out.latinPls = await r.resolveLink('https://latin.example/st.pls#radio');
    out.nonRadio = await r.resolveLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    // soundStation
    out.soundUnderscoreLabel = await r.soundStation('https://icy.example/live.mp3');
    out.soundNamed = await r.soundStation('https://icy.example/named.aac');
    out.soundRecording = await r.soundStation('https://rec.example/song.mp3');
    out.soundProbeLive = await r.soundStation('https://probe.example/live200.mp3');
    out.soundProbe206 = await r.soundStation('https://probe.example/file206.mp3');
    out.soundHttpRefused = await r.soundStation('http://geo.example/live.mp3');
    out.soundHttpsRefused = await r.soundStation('https://geo.example/live.mp3');
    out.soundS3Xml = await r.soundStation('http://s3.example/private.mp3');
    out.soundTooLong = await r.soundStation(`https://icy.example/${'a'.repeat(980)}.mp3`);

    // sniff
    out.sniffAudio = await r.sniff('https://unknown.example/listen');
    out.sniffRecordings = await r.sniff('https://unknown.example/recordings.m3u');
    out.sniffNamed = await r.sniff('https://unknown.example/named.m3u');

    return { out, httpsCalls, pendingTimers: clock.pendingTimers(), logs: logs.entries };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.shoutcast.title, 'Cool Jazz (radio)');
  assert.strictEqual(b.out.shoutcast.link, 'https://directory.shoutcast.com/sbin/tunein-station.m3u?id=777');
  assert.strictEqual(b.out.somafm.title, 'SomaFM: Groove Salad (radio)');
  assert.strictEqual(b.out.irListed.title, 'Listed Station (radio)');
  assert.strictEqual(b.out.exact64k.ok, true);
  assert.strictEqual(b.out.over64k.ok, false);
  assert.strictEqual(b.out.latinPls.title, 'Caf\u00e9 Radio (radio)');
  assert.strictEqual(b.out.soundUnderscoreLabel.title, 'Stream from icy.example (radio)');
  assert.strictEqual(b.out.soundNamed.title, 'Spoon Acoustic Rock (radio)');
  assert.strictEqual(b.out.soundRecording, null);
  assert.strictEqual(b.out.soundProbeLive.link, 'https://probe.example/live200.mp3#radio');
  assert.strictEqual(b.out.soundProbe206, null);
  assert.strictEqual(b.out.soundHttpRefused.refused, true);
  assert.strictEqual(b.out.soundHttpsRefused, null);
  assert.strictEqual(b.out.soundS3Xml, null);
  assert.strictEqual(b.out.soundTooLong, null);
  assert.strictEqual(b.out.sniffAudio.title, 'Sniffed Station (radio)');
  assert.strictEqual(b.out.sniffRecordings, null);
  assert.strictEqual(b.out.sniffNamed, null);
  assert.deepStrictEqual(b.pendingTimers, []);
});

test('parity: streamFor and Express relay (direct HTTPS, MPEG-TS, HLS, relay limits, aacp rewrite, cleanup)', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_RADIO_PATH');

  async function runScenario(source, relayEnv) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const openUpstreams = [];

    const fetchPublic = async (url, opts = {}) => {
      const ua = (opts.headers && opts.headers['User-Agent']) || '';
      const isRelay = ua.includes('radio relay');

      // Station playlists
      if (url === 'https://st.example/shout.pls') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/x-scpls' }, chunks: ['[playlist]\nFile1=http://shout.example:80/\n'] });
      }
      if (url === 'https://st.example/ts.pls') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/x-scpls' }, chunks: ['[playlist]\nFile1=https://ts.example/stream\n'] });
      }
      if (url === 'https://st.example/hls.pls') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/x-scpls' }, chunks: ['[playlist]\nFile1=https://hls.example/live\n'] });
      }
      if (url === 'https://st.example/http-only.pls') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/x-scpls' }, chunks: ['[playlist]\nFile1=http://plain.example:8000/bad\nFile2=http://plain.example:8000/aacp\n'] });
      }
      if (url === 'https://st.example/refused.pls') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/x-scpls' }, chunks: ['[playlist]\nFile1=https://refused.example/stream.mp3\n'] });
      }
      if (url === 'https://st.example/hold.pls') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/x-scpls' }, chunks: ['[playlist]\nFile1=http://hold.example:8000/live\n'] });
      }

      // Shoutcast root -> HTML, /; -> audio/mpeg
      if (url === 'https://shout.example/') {
        return makeFakeRes({ url, headers: { 'content-type': 'text/html' }, chunks: ['<html>status</html>'] });
      }
      if (url === 'https://shout.example/;') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/mpeg' }, chunks: [Buffer.from('SHOUT')] });
      }
      // MPEG-TS
      if (url === 'https://ts.example/stream') {
        return makeFakeRes({ url, headers: { 'content-type': 'video/mp2t' }, chunks: [Buffer.from('TSDATA')] });
      }
      // HLS disguised as application/octet-stream
      if (url === 'https://hls.example/live') {
        return makeFakeRes({ url, headers: { 'content-type': 'application/octet-stream' }, chunks: ['#EXTM3U\n#EXT-X-VERSION:3\n'] });
      }
      // HTTP-only station: https fails, http #1 is octet-stream HLS playlist (rejected!), http #2 is audio/aacp!
      if (url.startsWith('https://plain.example:8000/')) {
        throw new Error('ECONNREFUSED');
      }
      if (url === 'http://plain.example:8000/bad') {
        return makeFakeRes({ url, headers: { 'content-type': 'application/octet-stream' }, chunks: ['#EXTM3U\n#EXT-X-TARGETDURATION:4\n'] });
      }
      if (url === 'http://plain.example:8000/aacp') {
        return makeFakeRes({ url, headers: { 'content-type': 'audio/aacp; charset=utf-8' }, chunks: [Buffer.from('CHUNK1'), Buffer.from('CHUNK2')] });
      }
      // Refused HTTPS (403)
      if (url === 'https://refused.example/stream.mp3') {
        return makeFakeRes({ url, ok: false, status: 403, headers: { 'content-type': 'text/plain' } });
      }
      // Hold stream (stays open until released, for concurrency limit testing!)
      if (url === 'https://hold.example:8000/live') throw new Error('ECONNREFUSED');
      if (url === 'http://hold.example:8000/live') {
        if (!isRelay) return makeFakeRes({ ok: false, status: 404, url });
        let releaseSecond;
        const secondChunk = new Promise(resolve => { releaseSecond = resolve; });
        openUpstreams.push(() => releaseSecond({ done: true, value: undefined }));
        if (opts.signal) {
          opts.signal.addEventListener('abort', () => releaseSecond({ done: true, value: undefined }), { once: true });
        }
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg' },
          chunks: [Buffer.from('FIRST'), () => secondChunk]
        });
      }
      return makeFakeRes({ ok: false, status: 404, url });
    };

    const r = makeRadioEnv(source, { clock, logs, env: relayEnv, fetchPublic });
    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, error: e.message }; }
    };

    const out = {};
    out.shout = await tryCall(() => r.streamFor('https://st.example/shout.pls#radio'));
    out.ts = await tryCall(() => r.streamFor('https://st.example/ts.pls#radio'));
    out.hls = await tryCall(() => r.streamFor('https://st.example/hls.pls#radio'));
    out.httpOnly = await tryCall(() => r.streamFor('https://st.example/http-only.pls#radio'));
    out.refused = await tryCall(() => r.streamFor('https://st.example/refused.pls#radio'));

    if (relayEnv.RADIO_RELAY === 'on') {
      const app = express();
      app.set('trust proxy', true);
      let activeServerRes = 0;
      const onResClosedWaiters = [];
      app.get('/api/radio', (req, res) => {
        activeServerRes++;
        res.on('close', () => {
          activeServerRes--;
          if (activeServerRes === 0) while (onResClosedWaiters.length) onResClosedWaiters.shift()();
        });
        return r.relay(req, res, l => !l.includes('forbidden'));
      });
      const waitServerDrained = () => activeServerRes === 0
        ? Promise.resolve()
        : new Promise(resolve => onResClosedWaiters.push(resolve));
      const server = await new Promise(resolve => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      const port = server.address().port;

      const reqHttp = (p, headers = {}) => new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: p, headers, agent: false }, res => {
          const bufs = [];
          res.on('data', d => bufs.push(d));
          res.on('end', () => resolve({
            status: res.statusCode,
            contentType: res.headers['content-type'] || null,
            cacheControl: res.headers['cache-control'] || null,
            body: Buffer.concat(bufs).toString('utf8')
          }));
        });
        req.on('error', reject);
        req.end();
      });

      const opened = [];
      const openRelay = (p, headers = {}) => new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: p, headers, agent: false }, res => {
          const entry = { status: res.statusCode, req, res };
          opened.push(entry);
          if (res.statusCode !== 200) {
            let b = '';
            res.on('data', d => { b += d; });
            res.on('end', () => resolve({ ...entry, body: b }));
            return;
          }
          res.once('data', first => resolve({ ...entry, first: first.toString('utf8') }));
        });
        req.on('error', reject);
        req.end();
      });

      try {
        out.relayTooLong = await reqHttp(`/api/radio?link=${encodeURIComponent('https://a.example/' + 'x'.repeat(1000))}`);
        out.relayForbidden = await reqHttp(`/api/radio?link=${encodeURIComponent('https://forbidden.example/a.pls#radio')}`);
        out.relayWrongU = await reqHttp(`/api/radio?link=${encodeURIComponent('https://st.example/http-only.pls#radio')}&u=${encodeURIComponent('http://other.example/x')}`);
        out.relayWrongKind = await reqHttp(`/api/radio?link=${encodeURIComponent('https://st.example/http-only.pls#radio')}&kind=ts`);
        // Relay actual stream: skips bad octet-stream HLS, rewrites audio/aacp -> audio/aac!
        out.relayOk = await reqHttp(`/api/radio?link=${encodeURIComponent('https://st.example/http-only.pls#radio')}&u=${encodeURIComponent('http://plain.example:8000/aacp')}&kind=audio`);

        // Per-IP limit (MAX_RELAYS_PER_IP = 3): open 3 streams on same IP -> 4th gets 429!
        const holdPath = `/api/radio?link=${encodeURIComponent('https://st.example/hold.pls#radio')}`;
        const h1 = await openRelay(holdPath, { 'X-Forwarded-For': '198.51.100.1' });
        const h2 = await openRelay(holdPath, { 'X-Forwarded-For': '198.51.100.1' });
        const h3 = await openRelay(holdPath, { 'X-Forwarded-For': '198.51.100.1' });
        const h4 = await openRelay(holdPath, { 'X-Forwarded-For': '198.51.100.1' });
        // Different IP succeeds (global MAX_RELAYS = 4)!
        const hOtherIp = await openRelay(holdPath, { 'X-Forwarded-For': '198.51.100.2' });
        // 5th stream hits global MAX_RELAYS = 4 -> 429!
        const hGlobalCap = await openRelay(holdPath, { 'X-Forwarded-For': '198.51.100.3' });
        out.limits = {
          h1: h1.status, h2: h2.status, h3: h3.status,
          h4PerIp: h4.status,
          hOtherIp: hOtherIp.status,
          hGlobalCap: hGlobalCap.status
        };
        // Finish all held streams cleanly and verify timers are cleared!
        for (const fn of openUpstreams) fn();
        await Promise.all(opened.map(h => new Promise(res => {
          if (h.res.complete || h.res.destroyed) return res();
          h.res.resume();
          h.res.on('end', res);
          h.res.on('close', res);
        })));
        // Wait deterministically until every server-side response has emitted 'close'.
        await waitServerDrained();
        out.timersAfterRelayClose = clock.pendingTimers();
      } finally {
        for (const fn of openUpstreams) fn();
        for (const h of opened) h.req.destroy();
        server.closeAllConnections();
        await new Promise(res => server.close(res));
      }
    }

    return { out, logs: logs.entries };
  }

  for (const relayEnv of [{}, { RADIO_RELAY: 'on', RADIO_RELAY_MAX: '4' }]) {
    const b = await runScenario(built, relayEnv);
    const o = await runScenario(orig, relayEnv);
    assert.deepStrictEqual(b, o, `relayEnv=${JSON.stringify(relayEnv)}`);
    assert.deepStrictEqual(b.out.shout.value, { url: 'https://shout.example/;', live: true, audio: true });
    assert.deepStrictEqual(b.out.ts.value, { url: 'https://ts.example/stream', live: true, type: 'mpegts' });
    assert.deepStrictEqual(b.out.hls.value, { url: 'https://hls.example/live', live: true });
    assert.deepStrictEqual(b.out.refused.value, { url: 'https://refused.example/stream.mp3', live: true, audio: true });
    if (relayEnv.RADIO_RELAY === 'on') {
      assert.strictEqual(b.out.relayTooLong.status, 422);
      assert.strictEqual(b.out.relayForbidden.status, 403);
      assert.strictEqual(b.out.relayWrongU.status, 409);
      assert.strictEqual(b.out.relayWrongKind.status, 502);
      assert.strictEqual(b.out.relayOk.status, 200);
      assert.strictEqual(b.out.relayOk.contentType, 'audio/aac');
      assert.strictEqual(b.out.relayOk.cacheControl, 'no-store');
      assert.strictEqual(b.out.relayOk.body, 'CHUNK1CHUNK2');
      assert.deepStrictEqual(b.out.limits, { h1: 200, h2: 200, h3: 200, h4PerIp: 429, hOtherIp: 200, hGlobalCap: 429 });
      assert.deepStrictEqual(b.out.timersAfterRelayClose, []);
    } else {
      assert.strictEqual(b.out.httpOnly.ok, false);
    }
  }
});

test('parity: directory searches (Shoutcast, Radio Browser, SomaFM, internet-radio.com) and nowPlaying (ICY + Spoon Radio)', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_RADIO_PATH');

  function makeIcyStreamBytes(metaint, metaStr, encoding = 'utf8') {
    const audio = Buffer.alloc(metaint, 0x55);
    const metaBuf = Buffer.from(metaStr, encoding);
    const blocks = Math.ceil(metaBuf.length / 16);
    const padded = Buffer.alloc(blocks * 16, 0);
    metaBuf.copy(padded);
    return Buffer.concat([audio, Buffer.from([blocks]), padded]);
  }

  async function runScenario(source, relayEnv) {
    const clock = createFakeClock(Date.UTC(2026, 5, 1, 12, 0, 0));
    const logs = createLogCapture();
    const fetchCalls = [];
    const rbUrls = [];
    let icyReads = 0;

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, method: init && init.method, headers: init && init.headers, body: init && init.body });
      if (url === 'https://directory.shoutcast.com/Search/UpdateSearch') {
        return makeFakeRes({
          url,
          json: [
            { ID: 101, Name: 'Rock FM', Genre: 'Rock', Bitrate: 128, Listeners: 500, CurrentTrack: 'A - B' },
            { ID: 'bad', Name: 'Skip Me' }
          ]
        });
      }
      if (url === 'https://api.somafm.com/channels.json') {
        return makeFakeRes({
          url,
          json: {
            channels: [
              { id: 'groovesalad', title: 'Groove Salad', genre: 'ambient|chill', description: 'Chilled beats', dj: 'Rusty', listeners: '900', largeimage: 'https://somafm.com/gs.png' },
              { id: 'dronezone', title: 'Drone Zone', genre: 'ambient', description: 'Space', dj: 'Rusty', listeners: '400', image: 'https://somafm.com/dz.png' },
              { id: 'BAD!', title: 'Invalid' }
            ]
          }
        });
      }
      if (url === 'https://www.internet-radio.com/search/?radio=jazz&size=50') {
        // Redirected to genre page -> triggers second fetch with ?size=50!
        return makeFakeRes({ url: 'https://www.internet-radio.com/stations/jazz/', chunks: ['<html>redirected</html>'] });
      }
      if (url === 'https://www.internet-radio.com/stations/jazz/?size=50') {
        return makeFakeRes({
          url,
          chunks: [
            '<table>' +
            '<tr class="station-row"><td><a href="/station/jazzfm/"><strong>Jazz FM</strong></a><button data-stream-url="https://j.ir/1" data-title="Jazz FM" data-meta="Miles Davis"></button><div>Genres: jazz smooth</div>128 kbps 50 listeners</td></tr>' +
            '<tr class="station-row"><td><button data-stream-url="http://direct.ir:8000/" data-title="Direct Jazz"></button>64 kbps 10 listeners</td></tr>' +
            '</table>'
          ]
        });
      }
      if (url === 'https://www.spoonradio.com/fetchPlayers.php/?playerid=5fc8fa038291380019741fc3') {
        return makeFakeRes({
          url,
          chunks: [JSON.stringify({
            data: {
              channel: {
                playingnow: {
                  current: {
                    metadata: { artist: 'Pink Floyd', title: 'Time' },
                    start_time: new Date(clock.now - 10_000).toISOString(),
                    duration_ms: 40_000
                  }
                }
              }
            }
          })]
        });
      }
      return makeFakeRes({ ok: false, status: 404, url });
    };

    const fakeHttpsGet = (url, opts, cb) => {
      rbUrls.push(url);
      const req = new EventEmitter();
      req.destroy = err => { if (err) queueMicrotask(() => req.emit('error', err)); };
      queueMicrotask(() => {
        const res = new EventEmitter();
        res.statusCode = 200;
        res.resume = () => {};
        cb(res);
        if (url === 'https://all.api.radio-browser.info/json/servers') {
          res.emit('data', Buffer.from(JSON.stringify([{ name: 'de1.api.radio-browser.info' }])));
        } else if (url.includes('name=')) {
          res.emit('data', Buffer.from(JSON.stringify([
            { stationuuid: '11111111-1111-1111-1111-111111111111', name: 'Clean SSL', tags: 'rock,classic,80s,extra', countrycode: 'US', bitrate: 128, clickcount: 50, ssl_error: 0, favicon: 'https://img/a.png' },
            { stationuuid: '22222222-2222-2222-2222-222222222222', name: 'Bad SSL', tags: 'rock', countrycode: 'DE', bitrate: 128, clickcount: 99, ssl_error: 1, favicon: 'http://insecure.png' }
          ])));
        } else {
          res.emit('data', Buffer.from(JSON.stringify([
            { stationuuid: '33333333-3333-3333-3333-333333333333', name: 'Tag Match', tags: 'rock', countrycode: 'GB', bitrate: 192, clickcount: 80, ssl_error: 0 }
          ])));
        }
        res.emit('end');
      });
      return req;
    };

    const fetchPublic = async url => {
      if (url === 'https://np.example/utf8.mp3') {
        icyReads++;
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg', 'icy-metaint': '16' },
          chunks: [makeIcyStreamBytes(16, "StreamTitle='Daft Punk - One More Time';")]
        });
      }
      if (url === 'https://np.example/latin1.mp3') {
        icyReads++;
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg', 'icy-metaint': '16' },
          chunks: [makeIcyStreamBytes(16, "StreamTitle='Caf\xe9 - \xc9t\xe9';", 'latin1')]
        });
      }
      if (url === 'https://np.example/nometaint.mp3') {
        icyReads++;
        return makeFakeRes({ url, headers: { 'content-type': 'audio/mpeg' }, chunks: [Buffer.alloc(32)] });
      }
      if (url === 'https://np.example/exactmetaint.mp3') {
        icyReads++;
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg', 'icy-metaint': String(128 * 1024) },
          chunks: [makeIcyStreamBytes(128 * 1024, "StreamTitle='Exact Limit Song';")]
        });
      }
      if (url === 'https://np.example/toobigmetaint.mp3') {
        icyReads++;
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg', 'icy-metaint': String(128 * 1024 + 1) },
          chunks: [makeIcyStreamBytes(128 * 1024 + 1, "StreamTitle='Over Limit Song';")]
        });
      }
      return makeFakeRes({ ok: false, status: 404, url });
    };

    const r = makeRadioEnv(source, { clock, logs, env: relayEnv, fetchPublic, fakeFetch, fakeHttpsGet });

    const out = {};
    out.shoutEmpty = await r.searchShoutcast('  ');
    out.shout = await r.searchShoutcast('rock');
    out.rb = await r.searchRadioBrowser('rock');
    out.somaAll = await r.searchSomaFM('somafm');
    out.somaFilter = await r.searchSomaFM('space');
    out.irShort = await r.searchInternetRadio('ab');
    out.irJazz = await r.searchInternetRadio('jazz');

    // nowPlaying: concurrent dedup + UTF-8 + latin1 fallback + NO_SONG_TTL_MS + Spoon Radio
    const [npUtf1, npUtf2] = await Promise.all([
      r.nowPlaying('https://np.example/utf8.mp3'),
      r.nowPlaying('https://np.example/utf8.mp3')
    ]);
    out.npUtf1 = npUtf1;
    out.npUtf2 = npUtf2;
    out.npLatin = await r.nowPlaying('https://np.example/latin1.mp3');
    out.npNoMeta = await r.nowPlaying('https://np.example/nometaint.mp3');
    out.npExactMeta = await r.nowPlaying('https://np.example/exactmetaint.mp3');
    out.npTooBigMeta = await r.nowPlaying('https://np.example/toobigmetaint.mp3');
    const readsBeforeAdvance = icyReads;
    // Advance 60s (< 5 min NO_SONG_TTL_MS) -> still cached null!
    clock.advance(60 * 1000);
    await r.nowPlaying('https://np.example/nometaint.mp3');
    out.readsWhileNoSongCached = icyReads - readsBeforeAdvance;
    // Advance past 5 min -> re-reads!
    clock.advance(4 * 60 * 1000 + 1);
    await r.nowPlaying('https://np.example/nometaint.mp3');
    out.readsAfterNoSongExpired = icyReads - readsBeforeAdvance;

    // Spoon Radio now playing (with endsAt)
    out.npSpoon = await r.nowPlaying('https://spoonradioacousticrock.ice.infomaniak.ch/spoonradioacousticrock-hd.aac');
    out.npNonRadio = await r.nowPlaying('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    return { out, rbUrls, icyReads, pendingTimers: clock.pendingTimers() };
  }

  for (const relayEnv of [{}, { RADIO_RELAY: 'on' }]) {
    const b = await runScenario(built, relayEnv);
    const o = await runScenario(orig, relayEnv);
    assert.deepStrictEqual(b, o, `relayEnv=${JSON.stringify(relayEnv)}`);
    assert.strictEqual(b.out.shout.length, 1);
    assert.strictEqual(b.out.rb.length, relayEnv.RADIO_RELAY === 'on' ? 3 : 2);
    assert.strictEqual(b.out.somaAll.length, 2);
    assert.strictEqual(b.out.somaFilter.length, 1);
    assert.deepStrictEqual(b.out.irShort, []);
    assert.strictEqual(b.out.irJazz.length, 2);
    assert.deepStrictEqual(b.out.npUtf1, { text: 'Daft Punk - One More Time' });
    assert.deepStrictEqual(b.out.npLatin, { text: 'Caf\u00e9 - \u00c9t\u00e9' });
    assert.strictEqual(b.out.npNoMeta, null);
    assert.deepStrictEqual(b.out.npExactMeta, { text: 'Exact Limit Song' });
    assert.strictEqual(b.out.npTooBigMeta, null);
    assert.strictEqual(b.out.readsWhileNoSongCached, 0);
    assert.strictEqual(b.out.readsAfterNoSongExpired, 1);
    assert.strictEqual(b.out.npSpoon.text, 'Pink Floyd - Time');
    assert.strictEqual(typeof b.out.npSpoon.endsAt, 'number');
    assert.deepStrictEqual(b.pendingTimers, []);
  }
});


test('parity: relay total and per-address limits at limit and one over, with and without RADIO_RELAY_MAX', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_RADIO_PATH');

  async function runLimitScenario(source, relayEnv, expectedTotal) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const openUpstreams = [];

    const fetchPublic = async (url, opts = {}) => {
      if (url === 'https://st.example/cap.pls') {
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/x-scpls' },
          chunks: ['[playlist]\nFile1=http://cap.example:8000/live\n']
        });
      }
      if (url === 'https://cap.example:8000/live') throw new Error('ECONNREFUSED');
      if (url === 'http://cap.example:8000/live') {
        let release;
        const hold = new Promise(resolve => { release = resolve; });
        const entry = { release: () => release({ done: true, value: undefined }) };
        openUpstreams.push(entry);
        if (opts.signal) {
          opts.signal.addEventListener('abort', entry.release, { once: true });
        }
        return makeFakeRes({
          url,
          headers: { 'content-type': 'audio/mpeg' },
          chunks: [Buffer.from('OK'), () => hold]
        });
      }
      return makeFakeRes({ ok: false, status: 404, url });
    };

    const r = makeRadioEnv(source, { clock, logs, env: relayEnv, fetchPublic });
    const app = express();
    app.set('trust proxy', true);
    let activeServerRes = 0;
    const closeWaiters = [];
    app.get('/api/radio', (req, res) => {
      activeServerRes++;
      res.on('close', () => {
        activeServerRes--;
        for (let i = closeWaiters.length - 1; i >= 0; i--) {
          if (activeServerRes <= closeWaiters[i].target) {
            const w = closeWaiters.splice(i, 1)[0];
            w.resolve();
          }
        }
      });
      return r.relay(req, res, () => true);
    });
    const waitActiveAtMost = target => activeServerRes <= target
      ? Promise.resolve()
      : new Promise(resolve => closeWaiters.push({ target, resolve }));

    const server = await new Promise(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;
    const opened = [];

    const openRelay = (p, ip) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: p, headers: { 'X-Forwarded-For': ip }, agent: false }, res => {
        const entry = { status: res.statusCode, req, res };
        opened.push(entry);
        if (res.statusCode !== 200) {
          let b = '';
          res.on('data', d => { b += d; });
          res.on('end', () => resolve({ status: res.statusCode, body: b }));
          return;
        }
        res.once('data', () => resolve({ status: res.statusCode, entry }));
      });
      req.on('error', reject);
      req.end();
    });

    try {
      const relayPath = `/api/radio?link=${encodeURIComponent('https://st.example/cap.pls#radio')}`;

      // 1. Per-IP limit (3): 3 streams on .0 succeed, 4th on .0 gets 429
      const perIp = [];
      for (let i = 0; i < 4; i++) {
        perIp.push((await openRelay(relayPath, '198.51.100.0')).status);
      }

      // 2. Fill remaining global slots across distinct IPs (at most 3 per IP) up to expectedTotal
      const fillStatuses = [];
      for (let n = 3; n < expectedTotal; n++) {
        const ip = `198.51.100.${Math.floor(n / 3)}`;
        fillStatuses.push((await openRelay(relayPath, ip)).status);
      }

      // 3. One over global limit from a brand-new IP -> 429!
      const overTotal = await openRelay(relayPath, '198.51.100.99');

      // 4. Release one active stream -> slot opens for 1 new stream (200), next gets 429!
      const closedTarget = activeServerRes - 1;
      openUpstreams[0].release();
      await waitActiveAtMost(closedTarget);
      const afterFreeOk = (await openRelay(relayPath, '198.51.100.99')).status;
      const afterRefill429 = (await openRelay(relayPath, '198.51.100.100')).status;

      // 5. Release all streams and verify every timer is cleared
      for (const u of openUpstreams) u.release();
      await Promise.all(opened.map(h => new Promise(res => {
        if (h.res.complete || h.res.destroyed) return res();
        h.res.resume();
        h.res.on('end', res);
        h.res.on('close', res);
      })));
      await waitActiveAtMost(0);

      return {
        perIp,
        allFilledOk: fillStatuses.every(s => s === 200),
        filledCount: fillStatuses.length,
        overTotalStatus: overTotal.status,
        overTotalBody: overTotal.body,
        afterFreeOk,
        afterRefill429,
        timersAfterClose: clock.pendingTimers()
      };
    } finally {
      for (const u of openUpstreams) u.release();
      for (const h of opened) h.req.destroy();
      server.closeAllConnections();
      await new Promise(res => server.close(res));
    }
  }

  for (const [relayEnv, expectedTotal] of [
    [{ RADIO_RELAY: 'on' }, 40],
    [{ RADIO_RELAY: 'on', RADIO_RELAY_MAX: '5' }, 5]
  ]) {
    const b = await runLimitScenario(built, relayEnv, expectedTotal);
    const o = await runLimitScenario(orig, relayEnv, expectedTotal);
    assert.deepStrictEqual(b, o, `relayEnv=${JSON.stringify(relayEnv)}`);
    assert.deepStrictEqual(b.perIp, [200, 200, 200, 429]);
    assert.strictEqual(b.allFilledOk, true);
    assert.strictEqual(b.filledCount, expectedTotal - 3);
    assert.strictEqual(b.overTotalStatus, 429);
    assert.strictEqual(b.afterFreeOk, 200);
    assert.strictEqual(b.afterRefill429, 429);
    assert.deepStrictEqual(b.timersAfterClose, []);
  }
});
