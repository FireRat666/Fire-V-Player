'use strict';
// Side-by-side behavioral parity tests for public/yt-potoken.js: runs the ORIGINAL
// script (test/fixtures/yt-potoken.orig.txt) and the TypeScript build (public/yt-potoken.js)
// against identical deterministic fakes for fetch, loadScript, BotGuard VM, AbortController,
// timers, and clock, plus paired integration tests with original and built yt-resolve.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'yt-potoken.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_YT_POTOKEN_PATH || path.join(ROOT, 'public', 'yt-potoken.js'),
  'utf8'
);
const RESOLVE_ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'yt-resolve.orig.txt'), 'utf8');
const RESOLVE_BUILT_SRC = fs.readFileSync(path.join(ROOT, 'public', 'yt-resolve.js'), 'utf8');

function loadModule(src, opts = {}) {
  let now = opts.startTime !== undefined ? opts.startTime : 1_000_000;
  let nextId = 1;
  const timers = new Map();

  function fakeSetTimeout(fn, ms = 0) {
    const id = nextId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: now + delay });
    return id;
  }
  function fakeClearTimeout(id) {
    timers.delete(id);
  }
  async function flush(rounds = 15) {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  }
  async function advance(ms) {
    const target = now + ms;
    for (let g = 0; g < 1000; g++) {
      await flush(8);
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
    await flush(10);
  }

  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    AbortController: opts.noAbortController ? undefined : AbortController,
    TextEncoder,
    atob,
    btoa,
    Uint8Array,
    Date: Object.assign(function (...args) { return new Date(...args); }, { now: () => now }),
    Promise,
    Object,
    Array,
    Number,
    String,
    Math,
    JSON,
    Error,
    RegExp
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'yt-potoken.js' });
  return {
    api: mod.exports,
    timers,
    getNow: () => now,
    setNow: t => { now = t; },
    advance,
    flush
  };
}

function makeEnv(harness, opts = {}) {
  const calls = [];
  const globalObj = {};
  const env = {
    global: globalObj,
    clientVersion: opts.clientVersion || '2.20261209.09.00',
    now: () => harness.getNow(),
    loadScript(url) {
      calls.push({ kind: 'script', url });
      if (opts.onLoadScript) return opts.onLoadScript(url, globalObj, harness);
      globalObj[opts.globalName || 'bgVm'] = {
        a(program, cb) {
          calls.push({ kind: 'vm.a', program });
          if (opts.onVm) return opts.onVm(program, cb, harness);
          cb((done, args) => {
            args[2][0] = itBytes => {
              calls.push({ kind: 'getMinter', itBytes: Array.from(itBytes) });
              if (opts.onGetMinter) return opts.onGetMinter(itBytes);
              return idBytes => Uint8Array.from([7, 8, ...idBytes]);
            };
            done(opts.bgResponse !== undefined ? opts.bgResponse : 'BG-RESP');
          });
        }
      };
      return Promise.resolve();
    },
    fetch(url, init = {}) {
      const rec = {
        kind: 'fetch',
        url,
        method: init.method,
        credentials: init.credentials,
        headers: init.headers ? { ...init.headers } : undefined,
        body: init.body,
        hasSignal: !!init.signal,
        aborted: false
      };
      calls.push(rec);
      if (init.signal) {
        if (init.signal.aborted) rec.aborted = true;
        else init.signal.addEventListener('abort', () => { rec.aborted = true; });
      }
      if (opts.onFetch) return opts.onFetch(url, init, rec, harness);
      if (url.startsWith('/youtubei/v1/att/get')) {
        if (opts.attStatus) return Promise.resolve({ ok: false, status: opts.attStatus, json: () => Promise.resolve({}) });
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(opts.attBody !== undefined ? opts.attBody : {
            bgChallenge: {
              interpreterUrl: {
                privateDoNotAccessOrElseTrustedResourceUrlWrappedValue: opts.interpreter !== undefined
                  ? opts.interpreter
                  : '//www.google.com/js/th/abcDEF123_-.js'
              },
              program: opts.program !== undefined ? opts.program : 'PROG',
              globalName: opts.globalName !== undefined ? opts.globalName : 'bgVm'
            }
          })
        });
      }
      if (url.endsWith('/api/jnn/v1/GenerateIT')) {
        if (opts.itStatus) return Promise.resolve({ ok: false, status: opts.itStatus, json: () => Promise.resolve({}) });
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(opts.itBody !== undefined ? opts.itBody : [
            Buffer.from('integrity?').toString('base64url') + '..',
            opts.ttl !== undefined ? opts.ttl : 3600
          ])
        });
      }
      return Promise.reject(new Error('unexpected ' + url));
    }
  };
  return { env, calls };
}

async function runBoth(optsFn, scenario) {
  const origH = loadModule(ORIG_SRC, optsFn('orig'));
  const builtH = loadModule(BUILT_SRC, optsFn('built'));
  const origOut = await scenario(origH);
  const builtOut = await scenario(builtH);
  assert.deepStrictEqual(builtOut, origOut);
  assert.strictEqual(builtH.timers.size, origH.timers.size);
  assert.strictEqual(builtH.timers.size, 0, 'no timers leaked');
  return builtOut;
}

async function settle(p) {
  try {
    return { ok: true, value: await p };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : String(e) };
  }
}

test('parity: full mint flow, base64 helpers (large >32KB chunking, dot padding), and protocol-relative vs https URL', async () => {
  await runBoth(
    () => ({}),
    async h => {
      // Base64 helpers including >32KB buffer (tests 0x8000 chunk loop) and dot padding / unpadded inputs
      const big = new Uint8Array(40000);
      for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff;
      const b64Big = h.api.bytesToB64url(big);
      const backBig = h.api.b64ToBytes(b64Big);
      assert.strictEqual(backBig.length, big.length);
      assert.strictEqual(backBig[39999], big[39999]);
      const samples = ['-_.', '-_8.', 'AQI', 'AQ', 'AQID'].map(s => Array.from(h.api.b64ToBytes(s)));
      const encSamples = [[1], [1, 2], [1, 2, 3], [251, 255, 0, 62, 63]].map(a => h.api.bytesToB64url(Uint8Array.from(a)));

      const { env, calls } = makeEnv(h, {
        interpreter: 'https://www.google.com/js/th/Valid_123-.js',
        onGetMinter: () => async id => Array.from(id).map(b => b ^ 1) // plain Array + Promise
      });
      const pt = h.api.create(env);
      const t1 = await pt.token('dQw4w9WgXcQ', 'V_ALPHA', h.getNow() + 5000);
      const t2 = await pt.token('dQw4w9WgXcQ', 'V_ALPHA', h.getNow() + 5000);
      const t3 = await pt.token('abcdefghijk', 'V_ALPHA', h.getNow() + 5000);
      return { samples, encSamples, b64BigLen: b64Big.length, t1, t2, t3, calls };
    }
  );
});

test('parity: every challenge, BotGuard, GenerateIT, and mint failure mode', async () => {
  const cases = [
    { name: 'att-http-500', envOpts: { attStatus: 500 } },
    { name: 'att-empty-body', envOpts: { attBody: {} } },
    { name: 'bad-interpreter-host', envOpts: { interpreter: 'https://evil.example/js/th/x.js' } },
    { name: 'bad-interpreter-query', envOpts: { interpreter: '//www.google.com/js/th/x.js?1' } },
    { name: 'bad-global-name', envOpts: { globalName: '1bad' } },
    { name: 'missing-program', envOpts: { program: '' } },
    { name: 'script-reject', envOpts: { onLoadScript: () => Promise.reject(new Error('script blocked')) } },
    { name: 'vm-missing', envOpts: { onLoadScript: () => Promise.resolve() } },
    { name: 'vm-no-a', envOpts: { onLoadScript: (_, g) => { g.bgVm = {}; return Promise.resolve(); } } },
    { name: 'snapshot-not-fn', envOpts: { onVm: (_, cb) => { cb(123); cb(456); } } },
    { name: 'snapshot-throws', envOpts: { onVm: (_, cb) => cb(() => { throw new Error('snap boom'); }) } },
    { name: 'no-response', envOpts: { onVm: (_, cb) => cb((done, args) => { args[2][0] = () => () => Uint8Array.from([1]); done(''); }) } },
    { name: 'no-getMinter-fn', envOpts: { onVm: (_, cb) => cb((done) => done('RESP')) } },
    { name: 'it-http-403', envOpts: { itStatus: 403 } },
    { name: 'it-not-array', envOpts: { itBody: { bad: true } } },
    { name: 'it-empty-token', envOpts: { itBody: ['', 3600] } },
    { name: 'getMinter-not-fn', envOpts: { onGetMinter: () => 'not-a-fn' } },
    { name: 'mint-empty-bytes', envOpts: { onGetMinter: () => () => new Uint8Array(0) } },
    { name: 'mint-null', envOpts: { onGetMinter: () => () => null } },
    { name: 'no-abort-controller', harnessOpts: { noAbortController: true }, envOpts: {} }
  ];

  for (const c of cases) {
    await runBoth(
      () => c.harnessOpts || {},
      async h => {
        const { env, calls } = makeEnv(h, c.envOpts);
        const pt = h.api.create(env);
        const res = await settle(pt.token('dQw4w9WgXcQ', 'VIS', h.getNow() + 4000));
        return { name: c.name, res, calls };
      }
    );
  }
});

test('parity: timeouts, AbortController abort, TTL default/margin boundaries, MAX_VISITORS (4), and MAX_TOKENS (50)', async () => {
  // 1) Hanging /att/get aborts at deadline; hanging VM rejects at deadline and isn't cached
  await runBoth(
    () => ({}),
    async h => {
      const { env, calls } = makeEnv(h, {
        onFetch: (url, init) => new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('fetch aborted')));
        })
      });
      const pt = h.api.create(env);
      const p = settle(pt.token('vid00000001', 'V1', h.getNow() + 500));
      await h.advance(500);
      const r1 = await p;
      const r2 = await settle(pt.token('vid00000001', 'V1', h.getNow())); // 0ms left -> immediate No time left
      await h.advance(0);
      return { r1, r2, calls };
    }
  );

  // 2) Default TTL (6 hours when it[1] is 0/missing) and exact REFRESH_MARGIN_MS (10 min) boundary
  await runBoth(
    () => ({}),
    async h => {
      const { env, calls } = makeEnv(h, { itBody: [Buffer.from('it').toString('base64url'), 0] });
      const pt = h.api.create(env);
      await pt.token('vid00000001', 'V1', h.getNow() + 4000);
      const after1 = calls.filter(c => c.kind === 'fetch').length;
      // 6h - 10min - 1ms = 350min - 1ms -> STILL valid!
      h.setNow(h.getNow() + (6 * 60 - 10) * 60 * 1000 - 1);
      await pt.token('vid00000002', 'V1', h.getNow() + 4000);
      const after2 = calls.filter(c => c.kind === 'fetch').length;
      // +1ms -> exact expiry boundary -> refreshes!
      h.setNow(h.getNow() + 1);
      await pt.token('vid00000003', 'V1', h.getNow() + 4000);
      const after3 = calls.filter(c => c.kind === 'fetch').length;
      return { after1, after2, after3 };
    }
  );

  // 3) MAX_VISITORS = 4 eviction and MAX_TOKENS = 50 eviction
  const res = await runBoth(
    () => ({}),
    async h => {
      let mintCount = 0;
      const { env, calls } = makeEnv(h, {
        onGetMinter: () => id => { mintCount++; return Uint8Array.from([mintCount & 255, ...id]); }
      });
      const pt = h.api.create(env);
      for (let i = 1; i <= 5; i++) {
        await pt.token('vid00000001', 'V' + i, h.getNow() + 4000);
      }
      // V1 was evicted when V5 arrived; V2..V5 remain cached
      const beforeV2 = calls.filter(c => c.kind === 'fetch').length;
      await pt.token('vid00000002', 'V2', h.getNow() + 4000);
      const afterV2 = calls.filter(c => c.kind === 'fetch').length;
      await pt.token('vid00000002', 'V1', h.getNow() + 4000);
      const afterV1 = calls.filter(c => c.kind === 'fetch').length;

      // Mint 51 distinct videos for V1 -> first token evicted, 51st stays cached
      const m0 = mintCount;
      for (let i = 0; i < 51; i++) {
        await pt.token('tok' + String(i).padStart(8, '0'), 'V1', h.getNow() + 4000);
      }
      const after51 = mintCount - m0;
      // tok00000050 is cached (no new mint); tok00000000 was evicted (mints again)
      await pt.token('tok00000050', 'V1', h.getNow() + 4000);
      const afterHit50 = mintCount - m0;
      await pt.token('tok00000000', 'V1', h.getNow() + 4000);
      const afterMiss0 = mintCount - m0;
      return { beforeV2, afterV2, afterV1, after51, afterHit50, afterMiss0 };
    }
  );
  assert.strictEqual(res.afterV2, res.beforeV2, 'V2 stayed cached');
  assert.strictEqual(res.afterV1, res.afterV2 + 2, 'V1 was evicted past MAX_VISITORS=4');
  assert.strictEqual(res.afterHit50, res.after51, '51st token stayed cached');
  assert.strictEqual(res.afterMiss0, res.after51 + 1, '1st token was evicted past MAX_TOKENS=50');
});

test('paired integration: yt-resolve.js + yt-potoken.js work together in all 4 orig/built combinations', async () => {
  const BOT = { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you\u2019re not a bot' } };
  const sidx = (() => {
    const buf = new ArrayBuffer(44);
    const dv = new DataView(buf);
    dv.setUint32(0, 44);
    new Uint8Array(buf).set(Buffer.from('sidx'), 4);
    dv.setUint32(16, 1000);
    dv.setUint16(30, 1);
    dv.setUint32(32, 500);
    dv.setUint32(36, 1000);
    return buf;
  })();

  const runPair = async (resolveSrc, potSrc) => {
    const listeners = {};
    const sent = [];
    const seenTokens = [];
    const sandbox = {
      console: { log() {} },
      setTimeout,
      clearTimeout,
      URL,
      TextEncoder,
      TextDecoder,
      AbortController,
      Blob,
      Response,
      CompressionStream,
      btoa,
      atob,
      Uint8Array,
      DataView,
      ArrayBuffer,
      localStorage: { getItem: k => (k === 'fvpYtVisitor' ? 'VIS_PAIR' : null), setItem() {} },
      navigator: { userAgent: 'PairUA' }
    };
    const win = sandbox;
    win.window = win;
    win.self = win;
    win.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
    win.O = { sendMessage: (_, json) => sent.push(JSON.parse(json)) };
    win.document = {
      currentScript: { src: 'https://player.test/yt-resolve.js?v=14' },
      cookie: '',
      createElement: () => ({ src: '', onload: null, onerror: null, remove() {} }),
      head: {
        appendChild(el) {
          if (el.src === 'https://player.test/yt-potoken.js?v=14') {
            vm.runInContext(potSrc, sandbox, { filename: 'yt-potoken.js' });
            setTimeout(() => el.onload(), 0);
          } else if (el.src === 'https://www.google.com/js/th/pairBg.js') {
            sandbox.pairVm = {
              a(prog, cb) {
                setTimeout(() => cb((done, args) => {
                  args[2][0] = () => id => Uint8Array.from([9, 9, ...id]);
                  done('PAIR-BG-RESP');
                }), 0);
              }
            };
            setTimeout(() => el.onload(), 0);
          }
          return el;
        }
      }
    };
    win.fetch = url => {
      if (url.startsWith('/watch')) return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"VIS_PAIR2"') });
      if (url.startsWith('/youtubei/v1/att/get')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            bgChallenge: {
              interpreterUrl: { privateDoNotAccessOrElseTrustedResourceUrlWrappedValue: '//www.google.com/js/th/pairBg.js' },
              program: 'P',
              globalName: 'pairVm'
            }
          })
        });
      }
      if (url.endsWith('/api/jnn/v1/GenerateIT')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([Buffer.from('it').toString('base64url'), 3600]) });
      }
      if (url.startsWith('/youtubei/v1/player')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(BOT) });
      }
      return Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
    };
    const origFetch = win.fetch;
    win.fetch = (url, init) => {
      if (url.startsWith('/youtubei/v1/player')) {
        const body = JSON.parse(init.body);
        if (body.serviceIntegrityDimensions && body.serviceIntegrityDimensions.poToken) {
          seenTokens.push(body.serviceIntegrityDimensions.poToken);
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({
              playabilityStatus: { status: 'OK' },
              videoDetails: { title: 'Pair OK' },
              streamingData: {
                adaptiveFormats: [
                  {
                    itag: 137,
                    url: 'https://rr1---sn-a.googlevideo.com/videoplayback?ip=1.2.3.4&id=v',
                    mimeType: 'video/mp4; codecs="avc1.640028"',
                    qualityLabel: '720p',
                    width: 1280,
                    height: 720,
                    fps: 30,
                    bitrate: 500000,
                    approxDurationMs: '5000',
                    initRange: { start: '0', end: '100' },
                    indexRange: { start: '101', end: '144' }
                  },
                  {
                    itag: 140,
                    url: 'https://rr1---sn-a.googlevideo.com/videoplayback?ip=1.2.3.4&id=a',
                    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
                    bitrate: 128000,
                    approxDurationMs: '5000',
                    initRange: { start: '0', end: '100' },
                    indexRange: { start: '101', end: '144' }
                  }
                ]
              }
            })
          });
        }
      }
      return origFetch(url, init);
    };

    vm.createContext(sandbox);
    vm.runInContext(resolveSrc, sandbox, { filename: 'yt-resolve.js' });
    await new Promise(r => setImmediate(r));
    listeners.bsmessage[0]({ detail: { message: JSON.stringify({ type: 'resolve', n: 1, id: 'dQw4w9WgXcQ', maxHeight: 720, pot: true }) } });
    for (let i = 0; i < 200 && !sent.some(m => m.type === 'result'); i++) {
      await new Promise(r => setTimeout(r, 2));
    }
    const res = sent.find(m => m.type === 'result');
    return { ok: res.ok, title: res.title, height: res.height, m: res.m, seenTokens };
  };

  const base = await runPair(RESOLVE_ORIG_SRC, ORIG_SRC);
  assert.strictEqual(base.ok, true);
  assert.strictEqual(base.seenTokens.length, 1);
  assert.deepStrictEqual(await runPair(RESOLVE_BUILT_SRC, BUILT_SRC), base);
  assert.deepStrictEqual(await runPair(RESOLVE_BUILT_SRC, ORIG_SRC), base);
  assert.deepStrictEqual(await runPair(RESOLVE_ORIG_SRC, BUILT_SRC), base);
});
