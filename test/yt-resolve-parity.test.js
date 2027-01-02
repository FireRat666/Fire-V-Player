'use strict';
// Side-by-side behavioral parity tests for public/yt-resolve.js: runs the ORIGINAL
// script (test/fixtures/yt-resolve.orig.txt) and the TypeScript build (public/yt-resolve.js)
// against identical deterministic fakes for fetch, localStorage, document, navigator,
// window.O, CompressionStream, timers, and Date.now, comparing every request, message,
// storage write, log line, loaded script, and packed stream spec.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'yt-resolve.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_YT_RESOLVE_PATH || path.join(ROOT, 'public', 'yt-resolve.js'),
  'utf8'
);

const VID = 'dQw4w9WgXcQ';

function makeSidxBuf({
  version = 0,
  timescale = 1000,
  firstOffset = 0,
  refs = [[1000, 5000], [1200, 5000]],
  prefixBox = null,
  truncateBytes = 0,
  subSidxIndex = -1,
  countOverride = null
} = {}) {
  const headerLen = 8 + 8 + 4 + (version === 0 ? 8 : 16) + 4;
  const sidxSize = headerLen + refs.length * 12;
  const prefixLen = prefixBox ? prefixBox.byteLength : 0;
  const total = Math.max(0, prefixLen + sidxSize - truncateBytes);
  const full = new ArrayBuffer(prefixLen + sidxSize);
  const u8 = new Uint8Array(full);
  if (prefixBox) u8.set(new Uint8Array(prefixBox), 0);
  const dv = new DataView(full);
  let q = prefixLen;
  dv.setUint32(q, sidxSize);
  u8.set(Buffer.from('sidx'), q + 4);
  q += 8;
  dv.setUint8(q, version);
  q += 8;
  dv.setUint32(q, timescale);
  q += 4;
  if (version === 0) {
    dv.setUint32(q, 0);
    q += 4;
    dv.setUint32(q, firstOffset);
    q += 4;
  } else {
    dv.setBigUint64(q, 0n);
    q += 8;
    dv.setBigUint64(q, BigInt(firstOffset));
    q += 8;
  }
  dv.setUint16(q, 0);
  q += 2;
  dv.setUint16(q, countOverride !== null ? countOverride : refs.length);
  q += 2;
  refs.forEach(([size, dur], idx) => {
    const word0 = idx === subSidxIndex ? (0x80000000 | (size & 0x7fffffff)) >>> 0 : (size & 0x7fffffff) >>> 0;
    dv.setUint32(q, word0);
    dv.setUint32(q + 4, dur);
    dv.setUint32(q + 8, 0);
    q += 12;
  });
  return full.slice(0, total);
}

function makeDummyBox(type = 'ftyp', size = 16) {
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  dv.setUint32(0, size);
  new Uint8Array(buf).set(Buffer.from(type), 4);
  return buf;
}

function unpackM(m) {
  const b64 = m.replace(/-/g, '+').replace(/_/g, '/');
  const raw = Buffer.from(b64, 'base64');
  return JSON.parse(zlib.inflateRawSync(raw).toString('utf8'));
}

function makeVideoFormat(overrides = {}) {
  return {
    itag: 137,
    url: 'https://rr1---sn-a.googlevideo.com/videoplayback?expire=1&ip=203.0.113.5&mn=sn-a,sn-b&fvip=2&id=v1',
    mimeType: 'video/mp4; codecs="avc1.640028"',
    qualityLabel: '1080p',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrate: 2000000,
    approxDurationMs: '10000',
    initRange: { start: '0', end: '700' },
    indexRange: { start: '701', end: '1100' },
    ...overrides
  };
}

function makeAudioFormat(overrides = {}) {
  return {
    itag: 140,
    url: 'https://rr1---sn-a.googlevideo.com/videoplayback?expire=1&ip=203.0.113.5&mn=sn-a,sn-b&fvip=2&id=a1',
    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
    bitrate: 128000,
    approxDurationMs: '10000',
    initRange: { start: '0', end: '600' },
    indexRange: { start: '601', end: '900' },
    ...overrides
  };
}

function createHarness(src, opts = {}) {
  let now = opts.startTime !== undefined ? opts.startTime : 1_700_000_000_000;
  let nextTimerId = 1;
  const timers = new Map();
  const fetches = [];
  const sent = [];
  const rawSent = [];
  const consoleLogs = [];
  const scripts = [];
  const storage = Object.assign({}, opts.storage || {});
  const storageOps = [];
  const listeners = {};

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    if (args.length === 0) return new Date(now);
    return new Date(...args);
  }
  FakeDate.now = () => now;
  FakeDate.UTC = Date.UTC;
  FakeDate.parse = Date.parse;
  FakeDate.prototype = Date.prototype;

  function fakeSetTimeout(fn, ms = 0) {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: now + delay, delay });
    return id;
  }
  function fakeClearTimeout(id) {
    timers.delete(id);
  }

  async function flushMicrotasks(rounds = 15) {
    for (let i = 0; i < rounds; i++) {
      await new Promise(r => setImmediate(r));
    }
  }

  async function waitFor(predicate, label = 'condition', maxSteps = 200) {
    for (let i = 0; i < maxSteps; i++) {
      if (predicate()) return;
      await new Promise(r => setTimeout(r, 2));
    }
    throw new Error('Timed out waiting for ' + label);
  }

  async function advance(ms) {
    const target = now + ms;
    for (let guard = 0; guard < 2000; guard++) {
      await flushMicrotasks(8);
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= target && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      now = earliest.at;
      earliest.fn();
    }
    now = target;
    await flushMicrotasks(10);
  }

  const win = {
    addEventListener(type, fn) {
      (listeners[type] = listeners[type] || []).push(fn);
    }
  };
  if (opts.noBridgeAtStart !== true) {
    win.O = {
      sendMessage(ch, json) {
        if (opts.sendThrows) throw new Error(opts.sendThrows);
        rawSent.push({ ch, json });
        sent.push(JSON.parse(json));
      }
    };
  }
  if (opts.preloadedPoTokens) {
    win.FvpPoTokens = opts.preloadedPoTokens;
  }

  const doc = {
    currentScript: opts.selfSrc === null ? null : { src: opts.selfSrc !== undefined ? opts.selfSrc : 'https://player.test/yt-resolve.js?v=14' },
    cookie: opts.cookie || '',
    createElement(tag) {
      const el = {
        tagName: tag.toUpperCase(),
        src: '',
        removed: false,
        onload: null,
        onerror: null,
        remove() { el.removed = true; }
      };
      return el;
    },
    head: {
      appendChild(el) {
        scripts.push({ src: el.src, el });
        if (opts.onScript) {
          opts.onScript(el, win, { advance, setTimeout: fakeSetTimeout });
        }
        return el;
      }
    }
  };

  const nav = {
    userAgent: opts.userAgent || 'TestAgent/1.0'
  };
  if (opts.userAgentData) nav.userAgentData = opts.userAgentData;

  const localStorageObj = {
    getItem(k) {
      if (opts.storageThrows) throw new Error('storage disabled');
      return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null;
    },
    setItem(k, v) {
      if (opts.storageThrows) throw new Error('storage disabled');
      storageOps.push([k, String(v)]);
      storage[k] = String(v);
    }
  };

  const fakeFetch = (url, init = {}) => {
    const rec = {
      url,
      method: init.method || 'GET',
      credentials: init.credentials,
      headers: init.headers ? { ...init.headers } : undefined,
      body: init.body,
      hasSignal: !!init.signal,
      aborted: false
    };
    fetches.push(rec);
    if (init.signal) {
      if (init.signal.aborted) rec.aborted = true;
      else init.signal.addEventListener('abort', () => { rec.aborted = true; });
    }
    return opts.fetch(url, init, { now: () => now, advanceTime: dt => { now += dt; }, rec });
  };

  const sandbox = {
    window: win,
    document: doc,
    navigator: nav,
    localStorage: localStorageObj,
    console: {
      log(msg) { consoleLogs.push(String(msg)); }
    },
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    Date: FakeDate,
    fetch: fakeFetch,
    URL,
    TextEncoder,
    TextDecoder,
    AbortController,
    Blob,
    Response,
    CompressionStream: opts.noCompressionStream ? undefined : CompressionStream,
    btoa,
    atob,
    Uint8Array,
    DataView,
    ArrayBuffer,
    Math,
    Number,
    String,
    Object,
    Array,
    JSON,
    Promise,
    Error,
    RegExp,
    parseInt
  };

  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'yt-resolve.js' });

  function post(msg) {
    const raw = typeof msg === 'string' ? msg : JSON.stringify(msg);
    (listeners.bsmessage || []).forEach(fn => fn({ detail: { message: raw } }));
  }
  function emitError(ev) {
    (listeners.error || []).forEach(fn => fn(ev));
  }
  function emitRejection(ev) {
    (listeners.unhandledrejection || []).forEach(fn => fn(ev));
  }

  return {
    win,
    doc,
    sandbox,
    fetches,
    sent,
    rawSent,
    consoleLogs,
    scripts,
    storage,
    storageOps,
    timers,
    post,
    emitError,
    emitRejection,
    advance,
    flushMicrotasks,
    waitFor,
    getNow: () => now,
    setNow: t => { now = t; },
    attachBridge() {
      win.O = {
        sendMessage(ch, json) {
          rawSent.push({ ch, json });
          sent.push(JSON.parse(json));
        }
      };
    },
    snapshot() {
      return {
        fetches: fetches.map(f => ({
          url: f.url,
          method: f.method,
          credentials: f.credentials,
          headers: f.headers,
          body: f.body,
          hasSignal: f.hasSignal,
          aborted: f.aborted
        })),
        rawSent,
        sent,
        consoleLogs,
        scripts: scripts.map(s => ({ src: s.src, removed: s.el.removed })),
        storage: { ...storage },
        storageOps,
        pendingTimers: timers.size,
        hasHello: typeof win.__fvpYtHello === 'function'
      };
    }
  };
}

async function runBoth(makeOpts, scenario) {
  const origEnv = createHarness(ORIG_SRC, makeOpts('orig'));
  const builtEnv = createHarness(BUILT_SRC, makeOpts('built'));
  const origRes = await scenario(origEnv);
  const builtRes = await scenario(builtEnv);
  assert.deepStrictEqual(builtEnv.snapshot(), origEnv.snapshot());
  assert.deepStrictEqual(builtRes, origRes);
  return { origEnv, builtEnv, builtRes };
}

test('parity: startup visitor fetching, storage, age buckets, __fvpYtHello, bridge retry, and 20-error cap', async () => {
  // 1) No stored visitor -> watch page with visitorData fallback, web version, STS
  await runBoth(
    () => ({
      startTime: 1_700_000_000_000,
      fetch: url => {
        if (url.startsWith('/watch')) {
          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve('..."visitorData":"V_NEW","INNERTUBE_CLIENT_VERSION":"2.20261225.01.02","STS":20455...')
          });
        }
        return Promise.reject(new Error('unexpected ' + url));
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.win.__fvpYtHello();
      await env.flushMicrotasks();
      // Emit 22 errors across unhandledrejection then error: 21st hits error listener (tests >20 on both listeners)
      for (let i = 1; i <= 11; i++) {
        env.emitRejection({ reason: i === 1 ? new Error('rej1') : i === 2 ? 'plain-rej' : { message: '' } });
      }
      for (let i = 1; i <= 11; i++) {
        env.emitError({ message: i === 1 ? '' : 'err' + i, filename: i % 2 ? 'https://h/a.js?q=1' : '', lineno: i });
      }
      // Malformed bsmessage JSON ignored
      env.post('{not-json');
      await env.flushMicrotasks();
    }
  );

  // 2) Watch page missing VISITOR_DATA -> still becomes ready and installs __fvpYtHello
  await runBoth(
    () => ({
      fetch: () => Promise.resolve({ ok: true, text: () => Promise.resolve('<html>nothing</html>') })
    }),
    async env => {
      await env.flushMicrotasks();
    }
  );

  // 3) Stored visitor age buckets: unknown age, <1h (min), <48h (h), >=48h (days)
  const base = 1_700_000_000_000;
  for (const [label, visitorAt] of [
    ['missing-at', ''],
    ['30m', String(base - 30 * 60 * 1000)],
    ['5h', String(base - 5 * 3600 * 1000)],
    ['72h', String(base - 72 * 3600 * 1000)]
  ]) {
    const { builtEnv } = await runBoth(
      () => ({
        startTime: base,
        storage: { fvpYtVisitor: 'V_' + label, fvpYtVisitorAt: visitorAt, fvpYtWebVersion: '2.20261210.00.00' },
        fetch: () => Promise.reject(new Error('should not fetch watch page'))
      }),
      async env => {
        await env.flushMicrotasks();
      }
    );
    assert.strictEqual(builtEnv.fetches.length, 0);
  }

  // 4) window.O delayed -> retries every 50ms and delivers once attached; also exhausted after 400 tries
  await runBoth(
    () => ({
      noBridgeAtStart: true,
      storage: { fvpYtVisitor: 'V_KEEP', fvpYtVisitorAt: String(base - 60_000) },
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      await env.advance(150);
      env.attachBridge();
      await env.advance(100);
    }
  );

  const { builtEnv: exhausted } = await runBoth(
    () => ({
      noBridgeAtStart: true,
      storage: { fvpYtVisitor: 'V_KEEP' },
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      await env.advance(25000);
    }
  );
  assert.strictEqual(exhausted.timers.size, 0, 'send retry stops at 400 attempts with no timers left');
});

test('parity: resolve happy path, invalid id, unplayable/subreason, live/upcoming, shorts, and LOGIN_REQUIRED refresh', async () => {
  const vSidx = makeSidxBuf({ version: 0, timescale: 1000, firstOffset: 10, refs: [[5000, 2000], [6000, 3000]] });
  const aSidx = makeSidxBuf({ version: 1, timescale: 48000, firstOffset: 24, refs: [[1500, 96000], [1600, 144000]], prefixBox: makeDummyBox('ftyp', 16) });
  let playerCalls = 0;

  const { builtEnv } = await runBoth(
    () => {
      playerCalls = 0;
      return {
        storage: { fvpYtVisitor: 'V_OLD', fvpYtVisitorAt: '1699900000000' },
        fetch: (url, init) => {
          if (url.startsWith('/watch')) {
            return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V_FRESH"') });
          }
          if (url.startsWith('/youtubei/v1/player')) {
            const body = JSON.parse(init.body);
            playerCalls++;
            if (body.videoId === 'LOGIN000001') {
              if (body.context.client.visitorData === 'V_OLD') {
                return Promise.resolve({
                  ok: true,
                  json: () => Promise.resolve({
                    playabilityStatus: {
                      status: 'LOGIN_REQUIRED',
                      reason: 'Sign in required',
                      errorScreen: { playerErrorMessageRenderer: { subreason: { runs: [{ text: 'Try ' }, { text: 'again' }] } } }
                    }
                  })
                });
              }
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                  playabilityStatus: { status: 'OK' },
                  videoDetails: { title: 'Recovered Video' },
                  streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
                })
              });
            }
            if (body.videoId === 'UNPLAY00001') {
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                  playabilityStatus: {
                    status: 'UNPLAYABLE',
                    reason: 'Blocked here',
                    errorScreen: { playerErrorMessageRenderer: { subreason: { simpleText: 'Region lock' } } }
                  }
                })
              });
            }
            if (body.videoId === 'LIVE0000001') {
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({ playabilityStatus: { status: 'OK' }, videoDetails: { isLive: true } })
              });
            }
            if (body.videoId === 'UPCOM000001') {
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({ playabilityStatus: { status: 'OK' }, videoDetails: { isUpcoming: true } })
              });
            }
            if (body.videoId === 'SHORT000001') {
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                  playabilityStatus: { status: 'OK' },
                  videoDetails: { title: 'Short' },
                  streamingData: {
                    adaptiveFormats: [
                      makeVideoFormat({ width: 720, height: 1280 }),
                      makeAudioFormat()
                    ]
                  }
                })
              });
            }
            if (body.videoId === 'NOFMT000001') {
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                  playabilityStatus: { status: 'OK' },
                  videoDetails: { title: 'VP9 Only' },
                  streamingData: {
                    adaptiveFormats: [
                      makeVideoFormat({ mimeType: 'video/webm; codecs="vp9"' }),
                      makeAudioFormat()
                    ]
                  }
                })
              });
            }
            return Promise.resolve({ ok: false, status: 503 });
          }
          if (url.includes('id=v1')) {
            return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(vSidx.slice(0)) });
          }
          if (url.includes('id=a1')) {
            return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(aSidx.slice(0)) });
          }
          return Promise.reject(new Error('unexpected ' + url));
        }
      };
    },
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: 'bad', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 2, id: 'UNPLAY00001', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 3, id: 'LIVE0000001', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 4, id: 'UPCOM000001', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 5, id: 'SHORT000001', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 6, id: 'NOFMT000001', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 7, id: 'HTTP5030001', maxHeight: 1080 });
      env.post({ type: 'resolve', n: 8, id: 'LOGIN000001', maxHeight: 1080 });
      await env.waitFor(() => env.sent.filter(m => m.type === 'result').length === 8, 'all 8 resolve results');
      await env.advance(100);
      const okMsg = env.sent.find(m => m.type === 'result' && m.n === 8);
      return unpackM(okMsg.m);
    }
  );
  const okMsg = builtEnv.sent.find(m => m.type === 'result' && m.n === 8);
  assert.strictEqual(okMsg.ok, true);
  assert.strictEqual(okMsg.ipv, 4);
  assert.strictEqual(okMsg.height, 1080);
  const spec = unpackM(okMsg.m);
  assert.strictEqual(spec.v.first, 701 + vSidx.byteLength + 10);
  assert.strictEqual(spec.a.first, 601 + aSidx.byteLength + 24);
  assert.deepStrictEqual(spec.a.refs, [[1500, 2000], [1600, 3000]]);
});

test('parity: bot check with PO token (off, success, no help, script fail, missing global, timeout, no time left)', async () => {
  const BOT = { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you\u2019re not a bot' } };
  const OK = {
    playabilityStatus: { status: 'OK' },
    videoDetails: { title: 'Unblocked' },
    streamingData: {
      adaptiveFormats: [
        makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?ip=2001:db8::1&id=v1' }),
        makeAudioFormat()
      ]
    }
  };
  const sidx = makeSidxBuf();

  // 1) pot: false -> off
  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1', fvpYtVisitorAt: '1699990000000' },
      fetch: url => {
        if (url.startsWith('/watch')) return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V2"') });
        return Promise.resolve({ ok: true, json: () => Promise.resolve(BOT) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 720, pot: false });
      await env.advance(100);
    }
  );

  // 2) pot: true -> script loads yt-potoken.js, mints token, succeeds with cookies:'include' and same visitor
  const { builtEnv: potOk } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1', fvpYtVisitorAt: '1699990000000' },
      onScript: (el, win) => {
        win.FvpPoTokens = {
          create(envCfg) {
            return {
              token(videoId, visitor, deadline) {
                assert.strictEqual(envCfg.clientVersion, '2.20261209.09.00');
                assert.strictEqual(visitor, 'V2');
                assert.ok(deadline > 0);
                return Promise.resolve('POT_' + videoId);
              }
            };
          }
        };
        el.onload();
      },
      fetch: (url, init) => {
        if (url.startsWith('/watch')) return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V2"') });
        if (url.startsWith('/youtubei/v1/player')) {
          const body = JSON.parse(init.body);
          if (body.serviceIntegrityDimensions && body.serviceIntegrityDimensions.poToken === 'POT_' + VID) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve(OK) });
          }
          return Promise.resolve({ ok: true, json: () => Promise.resolve(BOT) });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080, pot: true });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'pot ok result');
      await env.advance(100);
    }
  );
  const resPot = potOk.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(resPot.ok, true);
  assert.strictEqual(resPot.ipv, 6);

  // 3) pot: true -> didn't help turns potOff for subsequent video in same visit
  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1', fvpYtVisitorAt: '1699990000000' },
      preloadedPoTokens: { create: () => ({ token: () => Promise.resolve('TOK') }) },
      fetch: url => {
        if (url.startsWith('/watch')) return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V2"') });
        return Promise.resolve({ ok: true, json: () => Promise.resolve(BOT) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: 'BOT00000001', maxHeight: 1080, pot: true });
      await env.advance(50);
      env.post({ type: 'resolve', n: 2, id: 'BOT00000002', maxHeight: 1080, pot: true });
      await env.advance(50);
    }
  );

  // 4) pot: true -> script load error, missing FvpPoTokens, missing SELF_SRC, timeout (4000ms), and < POT_MIN_MS left
  for (const mode of ['scriptError', 'noGlobal', 'noSelfSrc', 'timeout', 'noTimeLeft']) {
    await runBoth(
      () => ({
        storage: { fvpYtVisitor: 'V1', fvpYtVisitorAt: '1699990000000' },
        selfSrc: mode === 'noSelfSrc' ? null : 'https://player.test/yt-resolve.js?v=14',
        onScript: (el, win) => {
          if (mode === 'scriptError') el.onerror();
          else if (mode === 'noGlobal') el.onload();
          else if (mode === 'timeout') {
            win.FvpPoTokens = { create: () => ({ token: () => new Promise(() => {}) }) };
            el.onload();
          }
        },
        fetch: (url, init, ctx) => {
          if (url.startsWith('/watch')) {
            if (mode === 'noTimeLeft') ctx.advanceTime(6000); // leaves 12000 - 5000 - 6000 = 1000 < 1500
            return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V2"') });
          }
          return Promise.resolve({ ok: true, json: () => Promise.resolve(BOT) });
        }
      }),
      async env => {
        await env.flushMicrotasks();
        env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080, pot: true });
        await env.advance(5000);
      }
    );
  }
});

test('parity: quality ladder, widescreen labels, fps/bitrate tiebreak, video fallback, dubbed/chosen audio, and USUAL_RESERVE_MS', async () => {
  const sidx = makeSidxBuf();

  // 1) Quality selection across heights (1080, 720, 480, 360, 240, 144->240), widescreen, fps & bitrate tiebreak
  const formats = [
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v1080_60', qualityLabel: '1080p60', width: 1920, height: 804, fps: 60, bitrate: 3000000 }),
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v1080_30hi', qualityLabel: '1080p', width: 1920, height: 804, fps: 30, bitrate: 2500000 }),
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v1080_30lo', qualityLabel: '1080p', width: 1920, height: 804, fps: 30, bitrate: 1800000 }),
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v720', qualityLabel: '720p', width: 1280, height: 720, fps: 30, bitrate: 1000000 }),
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v480', qualityLabel: '', width: 854, height: 480, fps: 30, bitrate: 500000 }),
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v240', qualityLabel: '240p', width: 426, height: 240, fps: 30, bitrate: 200000 }),
    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=vtall', qualityLabel: '1080p', width: 608, height: 1080, fps: 30, bitrate: 100000 }),
    // Dubbed audio tracks: dubbed default listed first, unlabelled original, Spanish dub, DRC variant of original
    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=dubbed&id=a_fr', audioTrack: { id: 'fr.4', displayName: 'French', audioIsDefault: true } }),
    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=original&id=a_orig_drc', isDrc: true, audioTrack: { id: 'en.4', displayName: 'English' } }),
    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=original&id=a_orig', isDrc: false, audioTrack: { id: 'en.4', displayName: 'English' } }),
    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=dubbed-auto&id=a_es', audioTrack: { id: 'es.4', displayName: 'Spanish' } }),
    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=a_unlabelled' })
  ];

  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Multi-track' },
              streamingData: { adaptiveFormats: formats }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'res 1');
      await env.advance(50);
      env.post({ type: 'resolve', n: 2, id: VID, maxHeight: 720, audio: 'es.4' });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 2), 'res 2');
      await env.advance(50);
      env.post({ type: 'resolve', n: 3, id: VID, maxHeight: 480, audio: '-' });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 3), 'res 3');
      await env.advance(50);
      env.post({ type: 'resolve', n: 4, id: VID, maxHeight: 144, audio: 'missing.9' });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 4), 'res 4');
      await env.advance(50);
      return env.sent.filter(m => m.type === 'result').map(m => ({ n: m.n, height: m.height, audio: m.audio, audioFallback: m.audioFallback, spec: unpackM(m.m) }));
    }
  );

  // 2) Chosen audio hangs until USUAL_RESERVE_MS before deadline -> falls back to usual sound with audioFallback: true
  const { builtEnv: fallbackEnv } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: (url, init) => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Audio Fallback' },
              streamingData: {
                adaptiveFormats: [
                  makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v_fail' }),
                  makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v_ok', qualityLabel: '720p', width: 1280, height: 720 }),
                  makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=original&id=a_orig', audioTrack: { id: 'en.4', displayName: 'English' } }),
                  makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=dubbed&id=a_es_hang', audioTrack: { id: 'es.4', displayName: 'Spanish' } })
                ]
              }
            })
          });
        }
        if (url.includes('id=v_fail')) return Promise.resolve({ ok: false, status: 403 });
        if (url.includes('id=a_es_hang')) {
          return new Promise((_, reject) => {
            init.signal.addEventListener('abort', () => {
              const err = new Error('aborted');
              err.name = 'AbortError';
              reject(err);
            });
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080, audio: 'es.4' });
      await env.advance(5000);
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'audio fallback result');
    }
  );
  const fbRes = fallbackEnv.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(fbRes.ok, true);
  assert.strictEqual(fbRes.height, 720);
  assert.strictEqual(fbRes.audio, 'en.4');
  assert.strictEqual(fbRes.audioFallback, true);
});

test('parity: sidx edge cases, alr=yes redirects (hops, range mismatch), fallbackUrl retry, and non-retry on AbortError', async () => {
  const goodSidx = makeSidxBuf({ refs: [[500, 1000], [600, 1000]] });
  const badZeroTimescale = makeSidxBuf({ timescale: 0 });
  const badSubSidx = makeSidxBuf({ subSidxIndex: 0 });
  const badTruncated = makeSidxBuf({ truncateBytes: 6 });
  const badCount = makeSidxBuf({ countOverride: 5 });

  // 1) alr=yes 2 hops (one missing range filled in), plus fallbackUrl on quick error mutates f.url
  const { builtEnv: hopEnv } = await runBoth(
    () => {
      let aCalls = 0;
      return {
        storage: { fvpYtVisitor: 'V1' },
        fetch: url => {
          if (url.startsWith('/youtubei/v1/player')) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({
                playabilityStatus: { status: 'OK' },
                videoDetails: { title: 'Redirects' },
                streamingData: {
                  adaptiveFormats: [
                    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=3&id=v1' }),
                    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=4&id=a1' })
                  ]
                }
              })
            });
          }
          if (url.includes('id=v1')) {
            if (url.includes('rr1---sn-a')) {
              return Promise.resolve({
                ok: true,
                arrayBuffer: () => Promise.resolve(new TextEncoder().encode('https://rr2---sn-hop1.googlevideo.com/videoplayback?id=v1_hop1').buffer)
              });
            }
            if (url.includes('id=v1_hop1')) {
              return Promise.resolve({
                ok: true,
                arrayBuffer: () => Promise.resolve(new TextEncoder().encode('https://rr3---sn-hop2.googlevideo.com/videoplayback?id=v1_hop2&range=701-1100&alr=yes').buffer)
              });
            }
            return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(goodSidx.slice(0)) });
          }
          if (url.includes('id=a1')) {
            aCalls++;
            if (aCalls === 1) return Promise.reject(new Error('Failed to fetch'));
            return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(goodSidx.slice(0)) });
          }
          return Promise.reject(new Error('unexpected ' + url));
        }
      };
    },
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.advance(1000);
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'hop/fallback result');
      const res = env.sent.find(m => m.type === 'result' && m.n === 1);
      return unpackM(res.m);
    }
  );
  const hopRes = hopEnv.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(hopRes.ok, true);
  assert.match(unpackM(hopRes.m).a.u, /^https:\/\/rr4---sn-b\.googlevideo\.com\/videoplayback.*fallback_count=1/);

  // 2) Broken sidx payloads, > MAX_HOPS redirects, and byte-range mismatch
  for (const [label, vResp] of [
    ['zero-timescale', () => ({ ok: true, arrayBuffer: () => Promise.resolve(badZeroTimescale.slice(0)) })],
    ['sub-sidx', () => ({ ok: true, arrayBuffer: () => Promise.resolve(badSubSidx.slice(0)) })],
    ['truncated', () => ({ ok: true, arrayBuffer: () => Promise.resolve(badTruncated.slice(0)) })],
    ['partial-count', () => ({ ok: true, arrayBuffer: () => Promise.resolve(badCount.slice(0)) })],
    ['too-many-hops', () => ({ ok: true, arrayBuffer: () => Promise.resolve(new TextEncoder().encode('https://rr9---sn-loop.googlevideo.com/videoplayback?range=701-1100').buffer) })],
    ['wrong-range', () => ({ ok: true, arrayBuffer: () => Promise.resolve(new TextEncoder().encode('https://rr9---sn-x.googlevideo.com/videoplayback?range=0-10').buffer) })]
  ]) {
    await runBoth(
      () => ({
        storage: { fvpYtVisitor: 'V1' },
        fetch: url => {
          if (url.startsWith('/youtubei/v1/player')) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({
                playabilityStatus: { status: 'OK' },
                videoDetails: { title: label },
                streamingData: {
                  adaptiveFormats: [
                    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v_bad' }),
                    makeAudioFormat()
                  ]
                }
              })
            });
          }
          if (url.includes('id=v_bad') || url.includes('sn-loop') || url.includes('sn-x')) return Promise.resolve(vResp());
          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(goodSidx.slice(0)) });
        }
      }),
      async env => {
        await env.flushMicrotasks();
        env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
        await env.advance(1000);
      }
    );
  }
});

test('parity: captions picking, json3 parsing/limits, late captions, timeout, cache, and captions-for', async () => {
  const sidx = makeSidxBuf();
  const captionTracks = [
    { baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=es', languageCode: 'es', name: { runs: [{ text: 'Spanish' }] } },
    { baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en&kind=asr', vssId: 'a.en', languageCode: 'en', kind: 'asr', name: { simpleText: 'English (auto)' } },
    { baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en', vssId: '.en', languageCode: 'en', name: { simpleText: 'English' } },
    { baseUrl: 'https://evil.example/api/timedtext?v=1', vssId: '.bad', languageCode: 'de', name: { simpleText: 'Bad Host' } }
  ];

  // 1) Late captions (arrives after 500ms grace, before 6000ms timeout) + cached captions-for + missing/bad/failed tracks
  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: (url, init) => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Captioned' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] },
              captions: { playerCaptionsTracklistRenderer: { captionTracks } }
            })
          });
        }
        if (url.includes('/api/timedtext?v=1&lang=en&fmt=json3')) {
          // Resolves after 700ms (past 500ms CAPTIONS_GRACE_MS)
          return new Promise(resolve => {
            setTimeout(() => resolve({
              ok: true,
              json: () => Promise.resolve({
                events: [
                  { tStartMs: 1000, dDurationMs: 2500, segs: [{ utf8: 'Hello  \n  world ' }] },
                  { tStartMs: 4000, dDurationMs: 1000, segs: [{ utf8: '   ' }] },
                  { tStartMs: -5, dDurationMs: -1, segs: [{ utf8: 'x'.repeat(350) }] }
                ]
              })
            }), 0);
          });
        }
        if (url.includes('/api/timedtext?v=1&lang=es&fmt=json3')) {
          return Promise.resolve({ ok: false, status: 500 });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      // Swap timedtext fetch to use env's fake timer for deterministic 700ms delay:
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'caps resolve');
      await env.advance(1000);
      // captions-for: invalid id, missing track, bad host, failed track, cached English track
      env.post({ type: 'captions-for', n: 2, id: 'bad', caps: '.en' });
      env.post({ type: 'captions-for', n: 3, id: VID, caps: '.fr' });
      env.post({ type: 'captions-for', n: 4, id: VID, caps: '.bad' });
      env.post({ type: 'captions-for', n: 5, id: VID, caps: '.es' });
      env.post({ type: 'captions-for', n: 6, id: VID, caps: '.en' });
      await env.waitFor(() => env.sent.filter(m => m.type === 'result').length === 6, 'all caps-for results');
      await env.advance(100);
    }
  );

  // 2) Deterministic late captions using fake timer (arrives at 700ms, after 500ms CAPTIONS_GRACE_MS)
  await runBoth(
    () => {
      let releaseCaps;
      return {
        storage: { fvpYtVisitor: 'V1' },
        fetch: url => {
          if (url.startsWith('/youtubei/v1/player')) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({
                playabilityStatus: { status: 'OK' },
                videoDetails: { title: 'Late Caps' },
                streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] },
                captions: { playerCaptionsTracklistRenderer: { captionTracks: [captionTracks[2]] } }
              })
            });
          }
          if (url.includes('/api/timedtext')) {
            return new Promise(resolve => { releaseCaps = resolve; });
          }
          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
        },
        _getRelease: () => releaseCaps
      };
    },
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.advance(600); // triggers 500ms grace -> capsLate: true
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'late caps result');
      // Now let timedtext timeout at 6000ms (abort) -> no late captions message, cache evicted
      await env.advance(6000);
    }
  );
});

test('parity: packing/joining long videos up to limits, CompressionStream missing, cache LRU & Reload Screen epoch', async () => {
  // 1) Long video requiring fragment joining (6500 refs > MAX_REFS 6000 -> joins by k=2)
  const longRefs = [];
  for (let i = 0; i < 6500; i++) longRefs.push([1000 + (i % 97), 2000 + (i % 13)]);
  const longSidx = makeSidxBuf({ refs: longRefs });
  const shortSidx = makeSidxBuf({ refs: [[1000, 2000], [1000, 2000]] });

  const { builtEnv: joinEnv } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Long Video' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(longSidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'joined result');
      await env.advance(500);
    }
  );
  const joinRes = joinEnv.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(joinRes.ok, true);
  assert.ok(joinEnv.consoleLogs.some(l => l.includes('Joined each 2 fragments to fit.')));

  // 2) Impossibly long video (50000 refs -> even k=8 gives 6250 > MAX_REFS 6000) -> fails
  const hugeRefs = [];
  for (let i = 0; i < 50000; i++) hugeRefs.push([1000, 1000]);
  const hugeSidx = makeSidxBuf({ refs: hugeRefs });
  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Huge' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(hugeSidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'joined result');
      await env.advance(500);
    }
  );

  // 3) Missing CompressionStream
  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      noCompressionStream: true,
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'No CS' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(shortSidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.advance(100);
    }
  );

  // 4) Player cache (10-entry cap, 5-min expiry) and fresh:true epoch race
  await runBoth(
    () => {
      let v1Calls = 0;
      const resolvers = [];
      return {
        storage: { fvpYtVisitor: 'V1' },
        fetch: (url, init) => {
          if (url.startsWith('/youtubei/v1/player')) {
            const body = JSON.parse(init.body);
            if (body.videoId === 'EPOCH000001') {
              v1Calls++;
              const callNo = v1Calls;
              if (callNo === 1) {
                return new Promise(res => resolvers.push(() => res({
                  ok: true,
                  json: () => Promise.resolve({
                    playabilityStatus: { status: 'OK' },
                    videoDetails: { title: 'Stale Old' },
                    streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
                  })
                })));
              }
              return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({
                  playabilityStatus: { status: 'OK' },
                  videoDetails: { title: 'Fresh New ' + callNo },
                  streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
                })
              });
            }
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({
                playabilityStatus: { status: 'OK' },
                videoDetails: { title: 'Video ' + body.videoId },
                streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
              })
            });
          }
          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(shortSidx.slice(0)) });
        },
        onScript: null,
        _releaseFirst: () => resolvers.splice(0).forEach(f => f())
      };
    },
    async env => {
      await env.flushMicrotasks();
      // Fill 11 distinct videos to evict oldest past PLAYER_CACHE_MAX (10)
      for (let i = 0; i < 11; i++) {
        const id = 'CACHE0000' + String(i).padStart(2, '0');
        env.post({ type: 'resolve', n: i + 1, id, maxHeight: 1080 });
        await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === i + 1), 'cache fill ' + i);
        await env.advance(10);
      }
      // Query video 0 again -> evicted, must refetch; query video 10 again -> cached, no player fetch!
      env.post({ type: 'resolve', n: 20, id: 'CACHE000010', maxHeight: 720 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 20), 'cache hit 10');
      await env.advance(10);
      env.post({ type: 'resolve', n: 21, id: 'CACHE000000', maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 21), 'cache evicted 0');
      await env.advance(10);
      // Advance past 5 min -> video 10 expires and refetches
      await env.advance(5 * 60 * 1000);
      env.post({ type: 'resolve', n: 22, id: 'CACHE000010', maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 22), 'cache expired 10');
      await env.advance(10);
      // fresh: true invalidates cache
      env.post({ type: 'resolve', n: 23, id: 'CACHE000010', maxHeight: 1080, fresh: true });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 23), 'fresh 10');
      await env.advance(10);
    }
  );
});

test('parity: test-block signed-in detection, client hints, watch timeout, and all 3 client outcomes', async () => {
  await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V_KEEP' },
      cookie: 'foo=1; __Secure-3PAPISID=abc/def',
      userAgent: 'SafariTest/26',
      userAgentData: { platform: 'macOS' },
      fetch: (url, init) => {
        if (url.startsWith('/watch')) {
          return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V_BT","INNERTUBE_CLIENT_VERSION":"2.20261228.00.00","STS":20500') });
        }
        const body = JSON.parse(init.body);
        const cname = body.context.client.clientName;
        if (cname === 'VISIONOS') {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you\u2019re not a bot' } })
          });
        }
        if (cname === 'WEB_EMBEDDED_PLAYER') {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              streamingData: {
                adaptiveFormats: [{ url: 'https://u1' }, { signatureCipher: 's1' }],
                formats: [{ cipher: 'c1' }],
                hlsManifestUrl: 'https://hls.m3u8'
              }
            })
          });
        }
        // WEB hangs until 5000ms abort
        return new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'test-block', id: 'bad-id' });
      await env.advance(10);
      env.post({ type: 'test-block', id: VID });
      await env.advance(6000);
    }
  );
});

test('parity: late captions delivery, epoch race, 400ms plain retry, budget cutoff, otherAt reserve, and caption cue limits', async () => {
  const sidx = makeSidxBuf();

  // 1) Late captions arrive AFTER 500ms grace and BEFORE 6000ms timeout -> sends separate { type: 'captions' }
  const lateResolvers = {};
  await runBoth(
    which => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Late Deliver' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] },
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en', vssId: '.en', languageCode: 'en', name: { simpleText: 'English' } }]
                }
              }
            })
          });
        }
        if (url.includes('/api/timedtext')) {
          return new Promise(res => { lateResolvers[which] = res; });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.advance(600);
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'capsLate result');
      const rKey = Object.keys(lateResolvers)[0];
      const fn = lateResolvers[rKey];
      delete lateResolvers[rKey];
      fn({
        ok: true,
        json: () => Promise.resolve({ events: [{ tStartMs: 500, dDurationMs: 1200, segs: [{ utf8: 'Arrived late' }] }] })
      });
      await env.waitFor(() => env.sent.some(m => m.type === 'captions' && m.n === 1), 'late captions msg');
      await env.advance(10);
    }
  );

  // 2) Reload Screen epoch race: slow lookup #1 finishes AFTER fresh:true lookup #2 and must NOT overwrite cache
  const slowPlayer = {};
  await runBoth(
    which => {
      let calls = 0;
      return {
        storage: { fvpYtVisitor: 'V1' },
        fetch: url => {
          if (url.startsWith('/youtubei/v1/player')) {
            calls++;
            const c = calls;
            if (c === 1) {
              return new Promise(res => {
                slowPlayer[which] = () => res({
                  ok: true,
                  json: () => Promise.resolve({
                    playabilityStatus: { status: 'OK' },
                    videoDetails: { title: 'Stale-1' },
                    streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
                  })
                });
              });
            }
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({
                playabilityStatus: { status: 'OK' },
                videoDetails: { title: 'Fresh-' + c },
                streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
              })
            });
          }
          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
        }
      };
    },
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 2, id: VID, maxHeight: 1080, fresh: true });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 2), 'fresh res 2');
      // Release stale lookup #1; it should NOT replace Fresh-2 in cache
      const k = Object.keys(slowPlayer)[0];
      slowPlayer[k]();
      delete slowPlayer[k];
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'stale res 1');
      // Lookup #3 should hit cache and get 'Fresh-2', NOT 'Stale-1'
      env.post({ type: 'resolve', n: 3, id: VID, maxHeight: 720 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 3), 'cached res 3');
      await env.advance(10);
    }
  );

  // 3) Plain 400ms retry when no fallbackUrl (no mn/fvip), AbortError no-retry, and INDEX_BUDGET_MS exceeded
  await runBoth(
    () => {
      let vTries = 0;
      return {
        storage: { fvpYtVisitor: 'V1' },
        fetch: (url, init, ctx) => {
          if (url.startsWith('/youtubei/v1/player')) {
            const body = JSON.parse(init.body);
            if (body.videoId === 'SLOW0000001') {
              ctx.advanceTime(11500); // leaves 500ms < INDEX_MIN_MS (1000ms)
            }
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({
                playabilityStatus: { status: 'OK' },
                videoDetails: { title: body.videoId },
                streamingData: {
                  adaptiveFormats: [
                    makeVideoFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?id=v_nomn' }),
                    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=original&id=a_hang', audioTrack: { id: 'en.4', displayName: 'English' } }),
                    makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=dubbed&id=a_alt', audioTrack: { id: 'es.4', displayName: 'Spanish' } })
                  ]
                }
              })
            });
          }
          if (url.includes('id=v_nomn')) {
            vTries++;
            if (vTries === 1) return Promise.resolve({ ok: false, status: 500 });
            return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
          }
          if (url.includes('id=a_hang')) {
            return new Promise((_, reject) => {
              init.signal.addEventListener('abort', () => {
                const err = new Error('aborted');
                err.name = 'AbortError';
                reject(err);
              });
            });
          }
          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
        }
      };
    },
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: 'SLOW0000001', maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'slow cutoff');
      // Normal video: v_nomn fails once (400ms plain retry succeeds), a_hang aborts at 3000ms (no retry) and falls over to a_alt
      env.post({ type: 'resolve', n: 2, id: 'RETRY000001', maxHeight: 1080 });
      await env.advance(4000);
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 2), 'retry+otherAt');
    }
  );

  // 4) Caption MAX_CUE_CHARS (300000) and MAX_CUES (4000) truncation boundaries
  const bigEvents = [];
  for (let i = 0; i < 1050; i++) {
    bigEvents.push({ tStartMs: i * 1000, dDurationMs: 500, segs: [{ utf8: 'a'.repeat(300) }] });
  }
  const { builtEnv: cueCapEnv } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Big Caps' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] },
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [{ baseUrl: '/api/timedtext?v=1&lang=en', vssId: '.en', languageCode: 'en', name: { simpleText: 'English' } }]
                }
              }
            })
          });
        }
        if (url.includes('/api/timedtext')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ events: bigEvents }) });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'big caps result');
      await env.advance(10);
    }
  );
  const bigRes = cueCapEnv.sent.find(m => m.type === 'result' && m.n === 1);
  // 1001 cues of 300 chars = 300300 (> 300000), because chars > 300000 stops BEFORE cue 1002!
  assert.strictEqual(bigRes.cues.length, 1001);

  // 5) USUAL_RESERVE_MS (1500ms) exact skip-to-usual boundary: with 2400ms left of 12000ms budget,
  //    until(0) - now = 2400 - 1500 = 900 < 1000 (INDEX_MIN_MS), so chosen track is skipped straight to usual!
  const { builtEnv: reserveEnv } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: (url, init, ctx) => {
        if (url.startsWith('/youtubei/v1/player')) {
          ctx.advanceTime(9600); // 2400ms left before 12000ms deadline
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Tight Reserve' },
              streamingData: {
                adaptiveFormats: [
                  makeVideoFormat(),
                  makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=original&id=a_usual', audioTrack: { id: 'en.4', displayName: 'English' } }),
                  makeAudioFormat({ url: 'https://rr1---sn-a.googlevideo.com/videoplayback?xtags=acont=dubbed&id=a_chosen', audioTrack: { id: 'es.4', displayName: 'Spanish' } })
                ]
              }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080, audio: 'es.4' });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'reserve skip result');
      await env.advance(10);
    }
  );
  assert.ok(!reserveEnv.fetches.some(f => f.url.includes('id=a_chosen')), 'chosen track skipped when under USUAL_RESERVE_MS + INDEX_MIN_MS');
  assert.ok(reserveEnv.fetches.some(f => f.url.includes('id=a_usual')), 'jumped straight to usual sound');
});

test('parity: MAX_PARAM (14000), POT_MIN_MS (1500), and send retry cap (400) boundaries', async () => {
  // 1) MAX_PARAM (14000 vs 14500): distinct pseudo-random refs with refs <= 6000 and unpacked <= 200000
  //    whose deflated base64url length at k=1 is > 14000 and < 14500 (so 14000 joins by 2, while 14500 would not),
  //    plus a just-under-14000 case that must stay unjoined.
  function makeEntropyRefs(count) {
    let s = 1234567;
    const next = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
    const refs = [];
    for (let i = 0; i < count; i++) refs.push([10000 + (next() % 90000), 1000 + (next() % 9000)]);
    return refs;
  }
  const overParamSidx = makeSidxBuf({ refs: makeEntropyRefs(1780) });
  const underParamSidx = makeSidxBuf({ refs: makeEntropyRefs(1730) });

  const { builtEnv: overParamEnv } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Over MAX_PARAM' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(overParamSidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'over MAX_PARAM result');
      await env.advance(10);
      const res = env.sent.find(m => m.type === 'result' && m.n === 1);
      return { ok: res.ok, mLen: res.m.length, refCount: unpackM(res.m).v.refs.length };
    }
  );
  assert.ok(overParamEnv.consoleLogs.some(l => l.includes('Joined each 2 fragments to fit.')));
  const overRes = overParamEnv.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(unpackM(overRes.m).v.refs.length, 890);

  const { builtEnv: underParamEnv } = await runBoth(
    () => ({
      storage: { fvpYtVisitor: 'V1' },
      fetch: url => {
        if (url.startsWith('/youtubei/v1/player')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Under MAX_PARAM' },
              streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
            })
          });
        }
        return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(underParamSidx.slice(0)) });
      }
    }),
    async env => {
      await env.flushMicrotasks();
      env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080 });
      await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'under MAX_PARAM result');
      await env.advance(10);
      const res = env.sent.find(m => m.type === 'result' && m.n === 1);
      return { ok: res.ok, mLen: res.m.length, refCount: unpackM(res.m).v.refs.length };
    }
  );
  assert.ok(!underParamEnv.consoleLogs.some(l => l.includes('Joined each')));
  const underRes = underParamEnv.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(unpackM(underRes.m).v.refs.length, 1730);

  // 2) POT_MIN_MS (1500 vs 1700): deadline = min(now + 4000, began + 12000 - 5000 = began + 7000).
  //    - Advancing 5500ms leaves exactly 1500ms (>= POT_MIN_MS -> tries PO token).
  //    - Advancing 5501ms leaves 1499ms (< POT_MIN_MS -> 'no time left to try one').
  const BOT = { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you\u2019re not a bot' } };
  const OK = {
    playabilityStatus: { status: 'OK' },
    videoDetails: { title: 'PO Boundary' },
    streamingData: { adaptiveFormats: [makeVideoFormat(), makeAudioFormat()] }
  };
  const sidx = makeSidxBuf();

  for (const [elapsed, expectTried] of [[5500, true], [5501, false]]) {
    const { builtEnv } = await runBoth(
      () => ({
        storage: { fvpYtVisitor: 'V1', fvpYtVisitorAt: '1699990000000' },
        preloadedPoTokens: { create: () => ({ token: () => Promise.resolve('POT_BOUND') }) },
        fetch: (url, init, ctx) => {
          if (url.startsWith('/watch')) {
            ctx.advanceTime(elapsed);
            return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"V2"') });
          }
          if (url.startsWith('/youtubei/v1/player')) {
            const body = JSON.parse(init.body);
            if (body.serviceIntegrityDimensions && body.serviceIntegrityDimensions.poToken === 'POT_BOUND') {
              return Promise.resolve({ ok: true, json: () => Promise.resolve(OK) });
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve(BOT) });
          }
          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
        }
      }),
      async env => {
        await env.flushMicrotasks();
        env.post({ type: 'resolve', n: 1, id: VID, maxHeight: 1080, pot: true });
        await env.waitFor(() => env.sent.some(m => m.type === 'result' && m.n === 1), 'pot boundary ' + elapsed);
        await env.advance(10);
      }
    );
    const res = builtEnv.sent.find(m => m.type === 'result' && m.n === 1);
    assert.strictEqual(res.ok, expectTried, `elapsed=${elapsed}ms should ${expectTried ? 'try' : 'skip'} PO token`);
  }

  // 3) send() 400-attempt cap (400 vs 420):
  //    Attempt #1 runs at t=0, retries every 50ms up to attempt #400 at t=19950ms.
  //    - Bridge attached at t=19949ms: attempt #400 at t=19950ms delivers queued messages.
  //    - Bridge attached at t=19950ms (after attempt #400 already ran without bridge): no timers left and nothing sent.
  const { builtEnv: deliveredAt400 } = await runBoth(
    () => ({
      noBridgeAtStart: true,
      storage: { fvpYtVisitor: 'V_KEEP' },
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      await env.advance(19949);
      const timersBefore400 = env.timers.size;
      env.attachBridge();
      await env.advance(50);
      return { timersBefore400, sentCount: env.sent.length };
    }
  );
  assert.strictEqual(deliveredAt400.sent.length, 2, 'attempt #400 at 19950ms must still deliver when bridge attaches at 19949ms');

  const { builtEnv: stoppedAt400 } = await runBoth(
    () => ({
      noBridgeAtStart: true,
      storage: { fvpYtVisitor: 'V_KEEP' },
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      await env.advance(19950);
      const timersAt19950 = env.timers.size;
      env.attachBridge();
      await env.advance(2000);
      return { timersAt19950, sentCount: env.sent.length };
    }
  );
  assert.strictEqual(stoppedAt400.timers.size, 0);
  assert.strictEqual(stoppedAt400.sent.length, 0, 'send retry must stop after 400 attempts at 19950ms');
});
