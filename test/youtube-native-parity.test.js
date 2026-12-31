'use strict';
// Side-by-side behavioral parity tests for public/youtube-native.js: runs the ORIGINAL
// script (test/fixtures/youtube-native.orig.txt) and the TypeScript build (public/youtube-native.js)
// against identical deterministic fakes for BS SDK, core, hidden browsers, fetch, timers,
// Date.now, and performance.now, plus paired end-to-end integration tests with yt-resolve.js
// and yt-potoken.js in all orig/built combinations.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

// The lookup page's idle timer isn't in the original (see lighter.test.js).
const withoutIdle = set => (fn, ms, ...rest) => (ms === 10 * 60 * 1000 ? 0 : set(fn, ms, ...rest));
const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = readSource(path.join(ROOT, 'test', 'fixtures', 'youtube-native.orig.txt'));
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_YOUTUBE_NATIVE_PATH || path.join(ROOT, 'public', 'youtube-native.js'),
  'utf8'
);
const RESOLVE_ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'yt-resolve.orig.txt'), 'utf8');
const RESOLVE_BUILT_SRC = fs.readFileSync(path.join(ROOT, 'public', 'yt-resolve.js'), 'utf8');
const POT_ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'yt-potoken.orig.txt'), 'utf8');
const POT_BUILT_SRC = fs.readFileSync(path.join(ROOT, 'public', 'yt-potoken.js'), 'utf8');

const VID = 'dQw4w9WgXcQ';
const VALID_K = 'A'.repeat(43);

// Normalize values across vm realms (different Object.prototype / Array.prototype) while preserving undefined.
function plain(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return Array.from(v, plain);
  const out = {};
  for (const k of Object.keys(v)) out[k] = plain(v[k]);
  return out;
}

function createWorld(src, opts = {}) {
  let now = opts.startDate !== undefined ? opts.startDate : 1_700_000_000_000;
  let perf = opts.startPerf !== undefined ? opts.startPerf : 1000;
  let nextTimerId = 1;
  const timers = new Map();
  const logs = [];
  const warns = [];
  const fetches = [];
  const made = [];
  const destroyed = [];
  const chosenTracks = [];
  let panelRenders = 0;

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    if (args.length === 0) return new Date(now);
    return new Date(...args);
  }
  FakeDate.now = () => now;

  function fakeSetTimeout(fn, ms = 0) {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: perf + delay });
    return id;
  }
  function fakeClearTimeout(id) {
    timers.delete(id);
  }
  async function flush(rounds = 15) {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  }
  async function advance(ms) {
    const targetPerf = perf + ms;
    const baseDiff = now - perf;
    for (let g = 0; g < 2000; g++) {
      await flush(8);
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= targetPerf && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      perf = earliest.at;
      now = perf + baseDiff;
      earliest.fn();
    }
    perf = targetPerf;
    now = perf + baseDiff;
    await flush(10);
  }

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
    if (opts.fetch) return opts.fetch(url, init, rec, { now: () => now, perf: () => perf });
    return Promise.reject(new Error('unexpected fetch ' + url));
  };

  const sandbox = {
    window: {},
    BS: {
      Vector3: class {
        constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
      }
    },
    console: {
      log(m) { logs.push(String(m)); },
      warn(m) { warns.push(String(m)); }
    },
    performance: { now: () => perf },
    Date: FakeDate,
    setTimeout: withoutIdle(fakeSetTimeout),
    clearTimeout: fakeClearTimeout,
    fetch: fakeFetch,
    AbortController,
    encodeURIComponent,
    Number,
    String,
    Math,
    Object,
    Array,
    JSON,
    Map,
    Set,
    Promise,
    Error,
    RegExp
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'youtube-native.js' });
  const Resolver = vm.runInContext('FireYouTubeResolver', sandbox);

  const core = {
    params: Object.assign({}, opts.params || {}),
    hostUrl: opts.hostUrl || 'player.test',
    nativeScreen: opts.nativeScreen || null,
    ytCapsCarry: opts.ytCapsCarry || null,
    playlistPanel: { renderSoon() { panelRenders++; } },
    getProtocol: () => opts.protocol || 'https',
    screenTransform: () => ({ position: { x: 2, y: 10, z: -3 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } }),
    chooseYouTubeTrack(id, kind, trackId) { chosenTracks.push({ id, kind, trackId }); },
    makeObject: async (name, goOpts) => {
      if (opts.makeObject) return opts.makeObject(name, goOpts, made);
      const go = {
        name,
        position: { x: goOpts.position.x, y: goOpts.position.y, z: goOpts.position.z },
        scale: { x: goOpts.scale.x, y: goOpts.scale.y, z: goOpts.scale.z },
        handlers: {},
        On(ev, fn) { this.handlers[ev] = fn; }
      };
      made.push({ name, go, actions: [], component: null });
      return go;
    },
    destroyObject(go) { destroyed.push(go.name); },
    bsComponent(type, settings, oldName, oldArgs) {
      return {
        type,
        settings: { ...settings },
        oldName,
        oldArgs: [...oldArgs],
        volume: 1,
        interaction: true,
        ToggleInteraction(on) { this.interaction = on; }
      };
    },
    addComponent: async (go, comp) => {
      const entry = made.find(m => m.go === go);
      comp.RunActions = json => {
        const parsed = JSON.parse(json);
        if (entry) entry.actions.push(parsed);
        if (opts.onAction) return opts.onAction(entry, parsed, { emit: msg => go.handlers['browser-message']({ detail: JSON.stringify({ from: 'yt-resolve', ...msg }) }), advance, timers });
      };
      if (entry) entry.component = comp;
      if (opts.addComponent) return opts.addComponent(go, comp, entry);
      return comp;
    }
  };

  const resolver = new Resolver(core);

  return {
    resolver,
    core,
    made,
    destroyed,
    logs,
    warns,
    fetches,
    chosenTracks,
    timers,
    flush,
    advance,
    getPerf: () => perf,
    getNow: () => now,
    emit(entryIndex, raw) {
      const entry = made[entryIndex];
      const detail = typeof raw === 'string' ? raw : JSON.stringify(raw);
      entry.go.handlers['browser-message']({ detail });
    },
    emitObj(entryIndex, obj) {
      made[entryIndex].go.handlers['browser-message']({ detail: obj });
    },
    snapshot() {
      return {
        isReady: resolver.isReady,
        failed: resolver.failed,
        destroyed: !!resolver.destroyed,
        n: resolver.n,
        cacheKeys: Array.from(resolver.cache.keys()),
        freshIds: Array.from(resolver.freshIds),
        generations: Array.from(resolver.generations.entries()),
        made: made.map(m => ({
          name: m.name,
          position: m.go.position,
          scale: m.go.scale,
          settings: m.component ? m.component.settings : null,
          volume: m.component ? m.component.volume : null,
          interaction: m.component ? m.component.interaction : null,
          actions: m.actions
        })),
        destroyedObjects: destroyed,
        logs,
        warns,
        fetches: fetches.map(f => ({
          url: f.url,
          method: f.method,
          credentials: f.credentials,
          headers: f.headers,
          body: f.body,
          hasSignal: f.hasSignal,
          aborted: f.aborted
        })),
        chosenTracks,
        panelRenders,
        pendingTimers: timers.size
      };
    }
  };
}

async function runBoth(makeOpts, scenario) {
  const orig = createWorld(ORIG_SRC, makeOpts('orig'));
  const built = createWorld(BUILT_SRC, makeOpts('built'));
  let origOut, builtOut;
  try {
    origOut = plain(await scenario(orig));
    builtOut = plain(await scenario(built));
  } finally {
    if (!orig.resolver.destroyed) orig.resolver.destroy();
    if (!built.resolver.destroyed) built.resolver.destroy();
  }
  assert.deepStrictEqual(plain(built.snapshot()), plain(orig.snapshot()));
  assert.deepStrictEqual(builtOut, origOut);
  assert.strictEqual(built.timers.size, 0, 'no timers leaked after scenario');
  return { orig, built, builtOut };
}

test('parity: startup injection, READY_TIMEOUT_MS giveUp, late ready recovery, handshake on timeout, and destroy', async () => {
  // 1) Page fails to start in 20s -> giveUp, resolve fails, then late ready recovers!
  await runBoth(
    () => ({}),
    async w => {
      await w.flush();
      const waitP = w.resolver.whenReady();
      await w.advance(19999);
      assert.strictEqual(w.resolver.failed, null);
      await w.advance(1); // 20000ms -> giveUp
      assert.ok(w.resolver.failed, 'must give up at exact 20000ms READY_TIMEOUT_MS');
      assert.strictEqual(await waitP, false);
      const failRes = await w.resolver.resolve(VID, 1080);
      // Late ready arrives -> recovers!
      w.emit(0, { from: 'yt-resolve', type: 'ready' });
      // Duplicate ready ignored, non-yt-resolve / invalid JSON ignored
      w.emit(0, { from: 'yt-resolve', type: 'ready' });
      w.emit(0, 'not-json');
      w.emitObj(0, { from: 'other', type: 'ready' });
      assert.strictEqual(await w.resolver.whenReady(), true);
      // Lookup hangs: still pending at 14999ms, times out at 15000ms -> triggers handshake()
      const timeoutP = w.resolver.resolve(VID, 720);
      await w.advance(14999);
      assert.strictEqual(w.resolver.pending.size, 1, 'still pending at 14999ms');
      assert.strictEqual(w.resolver.isReady, true, 'not yet handshaking at 14999ms');
      await w.advance(1);
      assert.strictEqual(w.resolver.pending.size, 0, 'timed out at 15000ms');
      assert.strictEqual(w.resolver.isReady, false);
      const tRes = await timeoutP;
      await w.advance(19999);
      assert.strictEqual(w.resolver.failed, null);
      await w.advance(1);
      assert.ok(w.resolver.failed, 'handshake gives up at 20000ms');
      w.resolver.destroy();
      return { failRes, tRes };
    }
  );

  // 1b) destroy() and giveUp() while injectTimer is active (mid-interval) clear all timers immediately
  await runBoth(
    () => ({}),
    async w => {
      await w.flush();
      assert.ok(w.timers.size >= 2, 'readyTimer + injectTimer both active');
      w.resolver.destroy();
      assert.strictEqual(w.timers.size, 0, 'destroy must clear injectTimer and readyTimer');
    }
  );
  await runBoth(
    () => ({}),
    async w => {
      await w.flush();
      await w.advance(100);
      w.resolver.giveUp('early fail');
      assert.strictEqual(w.timers.size, 0, 'giveUp must clear injectTimer and readyTimer immediately');
      w.resolver.destroy();
    }
  );

  // 2) create() throws -> giveUp immediately; destroy during makeObject removes late GameObject
  const lateMake = {};
  await runBoth(
    which => ({
      makeObject: (name, goOpts) => new Promise(res => {
        lateMake[which] = () => res({ name, position: goOpts.position, scale: goOpts.scale, On() {} });
      })
    }),
    async w => {
      const k = Object.keys(lateMake)[0];
      w.resolver.destroy();
      lateMake[k]();
      delete lateMake[k];
      await w.flush();
    }
  );

  await runBoth(
    () => ({
      makeObject: () => Promise.reject(new Error('scene gone'))
    }),
    async w => {
      await w.flush();
      const res = await w.resolver.captions(VID, '.en');
      w.resolver.destroy();
      return res;
    }
  );
});

test('parity: resolve, caching (CACHE_MS & CACHE_MAX=40), cleanTracks/cleanCues, audioFallback, and forget/generation races', async () => {
  const { builtOut } = await runBoth(
    () => {
      let respondCalls = 0;
      const heldResponses = [];
      return {
        onAction: (entry, parsed, api) => {
          const act = parsed.actions[0];
          if (act.actionType === 'runscript') {
            api.emit({ type: 'ready' });
            return;
          }
          const msg = JSON.parse(act.strParam1);
          if (msg.type === 'resolve') {
            respondCalls++;
            if (msg.id === 'FORGET00001' && respondCalls === 1) {
              // Hold first response so scenario can call forget() while in flight
              heldResponses.push(() => api.emit({
                type: 'result', n: msg.n, ok: true, m: 'M_STALE', title: 'Stale', height: 1080, ipv: 4, cues: [], capsLate: false
              }));
              return;
            }
            if (msg.id === 'AUDIO000001') {
              api.emit({
                type: 'result', n: msg.n, ok: true, m: 'M_AUD', title: 'Dubbed', height: 720, ipv: 6,
                cues: [[2000, 500, 'second'], ['bad', 100, 'skip'], [500, 300, 'first ' + 'x'.repeat(320)]],
                capsLate: false,
                audioTracks: [{ id: 'en.4', name: 'English', original: true }, { id: 'es.4', name: 'Spanish' }, { id: '' }],
                audio: 'en.4',
                audioFallback: msg.audio === 'es.4',
                captionTracks: [{ id: '.en', name: 'English' }],
                caption: '.en'
              });
              return;
            }
            api.emit({
              type: 'result', n: msg.n, ok: true, m: 'M_' + msg.id + '_' + respondCalls,
              title: 'T ' + msg.id, height: msg.maxHeight, ipv: 4, cues: [], capsLate: false
            });
          }
        },
        _releaseHeld: () => heldResponses.splice(0).forEach(f => f())
      };
    },
    async w => {
      await w.flush();
      // 1) Multi-audio: missing audio log, audioFallback log (not cached), normal cached
      const aMissing = await w.resolver.resolve('AUDIO000001', 720, undefined, { audio: 'fr.4' });
      const aFallback = await w.resolver.resolve('AUDIO000001', 720, undefined, { audio: 'es.4' });
      const aNormal = await w.resolver.resolve('AUDIO000001', 720, undefined, { audio: 'en.4', caps: '.en' });
      const aCached = await w.resolver.resolve('AUDIO000001', 720, undefined, { audio: 'en.4', caps: '.en' });

      // 2) Fill 41 distinct entries to test CACHE_MAX = 40 eviction & CACHE_MS (60 min) expiry
      for (let i = 0; i < 41; i++) {
        await w.resolver.resolve('CACHE0000' + String(i).padStart(2, '0'), 1080);
      }
      const evictMiss = await w.resolver.resolve('CACHE000000', 1080); // was evicted
      const stillCached = await w.resolver.resolve('CACHE000040', 1080); // still in cache
      await w.advance(60 * 60 * 1000); // CACHE_MS expiry
      const afterExpire = await w.resolver.resolve('CACHE000040', 1080);

      // 3) forget() drops cache and sets fresh: true on next lookup
      w.resolver.forget('CACHE000040');
      const afterForget = await w.resolver.resolve('CACHE000040', 1080);
      w.resolver.destroy();
      return { aMissing, aFallback, aNormal, aCached, evictMiss, stillCached, afterExpire, afterForget };
    }
  );
  assert.strictEqual(builtOut.aNormal.cues.length, 2);
  assert.strictEqual(builtOut.aNormal.cues[0][0], 500);
  assert.strictEqual(builtOut.aNormal.cues[0][2].length, 300);
  assert.strictEqual(builtOut.aCached.n, builtOut.aNormal.n, 'cached answer reused');
});

test('parity: shortName (>4000 URL, 4xx stop, 5xx retry, deadline reserve, <=4096 direct fallback, lateCaptions during shortName)', async () => {
  const longM4050 = 'x'.repeat(4020); // https://player.test/yt-hls/master.m3u8?m=... = 4062 (>4000, <=4096)
  const longM4200 = 'y'.repeat(4200); // >4096

  await runBoth(
    () => {
      let keepCalls = 0;
      let emitLate;
      return {
        onAction: (entry, parsed, api) => {
          const act = parsed.actions[0];
          if (act.actionType === 'runscript') { api.emit({ type: 'ready' }); return; }
          const msg = JSON.parse(act.strParam1);
          if (msg.type === 'resolve') {
            emitLate = () => api.emit({ type: 'captions', n: msg.n, id: msg.id, cues: [[100, 200, 'During shortName']] });
            const m = msg.id === 'LONG4050001' ? longM4050 : longM4200;
            api.emit({ type: 'result', n: msg.n, ok: true, m, title: msg.id, height: 1080, cues: [], capsLate: true });
          }
        },
        fetch: (url, init) => {
          keepCalls++;
          if (url.includes('/yt-hls/keep')) {
            if (init.body === longM4050) {
              // 1st attempt 500 -> retries, 2nd attempt succeeds while late captions arrive!
              if (keepCalls === 1) return Promise.resolve({ ok: false, status: 502 });
              if (keepCalls === 2) {
                emitLate();
                return Promise.resolve({ ok: true, json: () => Promise.resolve({ k: VALID_K }) });
              }
              // Cached re-shortening fails with 400 -> stops without retry and falls back to fresh ask
              return Promise.resolve({ ok: false, status: 400 });
            }
            // longM4200: hangs until abort
            return new Promise((_, reject) => {
              init.signal.addEventListener('abort', () => reject(new Error('aborted')));
            });
          }
          return Promise.reject(new Error('unexpected ' + url));
        }
      };
    },
    async w => {
      await w.flush();
      // 1) Long4050: 502 then VALID_K; late captions arrive during shortName -> capsLate becomes false!
      const r1 = await w.resolver.resolve('LONG4050001', 1080);
      // 2) Cached ?k= lookup with tight deadline (left < 1000ms) -> direct URL <= 4096 returned!
      const r2 = await w.resolver.resolve('LONG4050001', 1080, w.getPerf() + 4500);
      // 3) Long4200 with tight deadline (no time to shorten) -> noTimeToShorten() without fetching /yt-hls/keep!
      const keepBefore = w.fetches.filter(f => f.url.includes('/yt-hls/keep')).length;
      const p3 = w.resolver.resolve('LONG4200001', 1080, w.getPerf() + 4500);
      await w.flush();
      assert.strictEqual(w.fetches.filter(f => f.url.includes('/yt-hls/keep')).length, keepBefore, 'must not call /yt-hls/keep when under SHORT_NAME_LOAD_RESERVE_MS + SHORT_NAME_MIN_WAIT_MS');
      const r3 = await p3;
      // 4) Long4200 with full deadline -> retries 4s + 6s, warns, returns long URL uncached
      const p4 = w.resolver.resolve('LONG4200001', 1080);
      await w.advance(10500);
      const r4 = await p4;
      w.resolver.destroy();
      return { r1, r2, r3, r4 };
    }
  );
});

test('parity: lateCaptions on nativeScreen (ytCapsCarry, capsHeldN), capsLate retry fallback, captions(), seen(), and RunActions throw', async () => {
  await runBoth(
    () => {
      let resolveCount = 0;
      return {
        nativeScreen: {
          destroyed: false,
          youtubeId: VID,
          lookupN: 1,
          cues: [],
          capsReady: false,
          tracks: { caption: '.en' },
          capsHeldN: null,
          capsHeldCues: null
        },
        ytCapsCarry: { id: VID, trackId: '.en' },
        params: { 'youtube-po-token': 'false' },
        onAction: (entry, parsed, api) => {
          const act = parsed.actions[0];
          if (act.actionType === 'runscript') { api.emit({ type: 'ready' }); return; }
          const msg = JSON.parse(act.strParam1);
          if (msg.type === 'resolve') {
            resolveCount++;
            if (resolveCount === 1) {
              api.emit({ type: 'result', n: msg.n, ok: true, m: 'M_LATE', title: 'Late', height: 720, cues: [], capsLate: true });
            } else {
              api.emit({ type: 'result', n: msg.n, ok: false, reason: 'temporary fail' });
            }
          } else if (msg.type === 'captions-for') {
            if (msg.caps === '.ok') api.emit({ type: 'result', n: msg.n, ok: true, cues: [[10, 20, 'Hi']], caption: '.ok' });
            else api.emit({ type: 'result', n: msg.n, ok: false, reason: 'missing' });
          }
        },
        fetch: (url, init) => {
          if (url.includes('/yt-hls/seen?m=M_OK')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ seen: true, mismatch: false }) });
          if (url.includes('/yt-hls/seen?m=M_500')) return Promise.resolve({ ok: false, status: 500 });
          if (url.includes('/yt-hls/seen?m=M_SLOW')) {
            return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
          }
          return Promise.reject(new Error('unexpected ' + url));
        }
      };
    },
    async w => {
      await w.flush();
      const r1 = await w.resolver.resolve(VID, 720);
      // Second resolve retries because r1.capsLate is true; fails, so returns cached r1!
      const r2 = await w.resolver.resolve(VID, 720);
      // Late captions arrive -> updates cache, nativeScreen, consumes ytCapsCarry, triggers panel render
      w.emit(0, { from: 'yt-resolve', type: 'captions', n: r1.n, id: VID, cues: [[300, 100, 'Late'], [100, 50, 'Early']] });
      // Also test capsHeldN branch
      w.core.nativeScreen.lookupN = 999;
      w.core.nativeScreen.capsHeldN = r1.n;
      w.emit(0, { from: 'yt-resolve', type: 'captions', n: r1.n, id: VID, cues: [[50, 50, 'Held']] });

      const cOk = await w.resolver.captions(VID, '.ok');
      const cFail = await w.resolver.captions(VID, '.bad');
      const sOk = await w.resolver.seen('M_OK');
      const s500 = await w.resolver.seen('M_500');
      const sSlowP = w.resolver.seen('M_SLOW');
      await w.advance(4500);
      const sSlow = await sSlowP;

      // RunActions throw restores freshIds mark
      w.resolver.forget(VID);
      w.made[0].component.RunActions = () => { throw new Error('bridge dead'); };
      const rThrow = await w.resolver.resolve(VID, 720);
      const cThrow = await w.resolver.captions(VID, '.ok');
      const screenSnap = {
        cues: w.core.nativeScreen.cues,
        capsReady: w.core.nativeScreen.capsReady,
        capsHeldCues: w.core.nativeScreen.capsHeldCues,
        carry: w.core.ytCapsCarry
      };
      w.resolver.destroy();
      return { r1, r2, cOk, cFail, sOk, s500, sSlow, rThrow, cThrow, screenSnap };
    }
  );
});

test('paired end-to-end: youtube-native.js + yt-resolve.js + yt-potoken.js in all orig/built directions', async () => {
  const sidx = (() => {
    const buf = new ArrayBuffer(44);
    const dv = new DataView(buf);
    dv.setUint32(0, 44);
    new Uint8Array(buf).set(Buffer.from('sidx'), 4);
    dv.setUint32(16, 1000);
    dv.setUint16(30, 1);
    dv.setUint32(32, 800);
    dv.setUint32(36, 2000);
    return buf;
  })();

  const runPair = async (nativeSrc, resolveSrc, potSrc) => {
    const nativeLogs = [];
    // Build a realistic hidden browser running yt-resolve.js inside youtube.com!
    const pageListeners = {};
    let worldHandler = null;
    const pageSandbox = {
      location: { hostname: 'www.youtube.com' },
      console: { log() {} },
      setTimeout: withoutIdle(setTimeout),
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
      localStorage: { getItem: k => (k === 'fvpYtVisitor' ? 'VIS_E2E' : null), setItem() {} },
      navigator: { userAgent: 'PairAgent' }
    };
    pageSandbox.window = pageSandbox;
    pageSandbox.self = pageSandbox;
    pageSandbox.addEventListener = (t, fn) => { (pageListeners[t] = pageListeners[t] || []).push(fn); };
    pageSandbox.O = {
      sendMessage(_, json) {
        if (worldHandler) setTimeout(() => worldHandler({ detail: json }), 0);
      }
    };
    pageSandbox.document = {
      currentScript: null,
      cookie: '',
      createElement: () => ({ src: '', onload: null, onerror: null, remove() {} }),
      head: {
        appendChild(el) {
          if (el.src.includes('/yt-resolve.js')) {
            pageSandbox.document.currentScript = { src: el.src };
            vm.runInContext(resolveSrc, pageSandbox, { filename: 'yt-resolve.js' });
            pageSandbox.document.currentScript = null;
          } else if (el.src.includes('/yt-potoken.js')) {
            vm.runInContext(potSrc, pageSandbox, { filename: 'yt-potoken.js' });
            setTimeout(() => el.onload(), 0);
          } else if (el.src.includes('google.com/js/th/')) {
            pageSandbox.e2eVm = {
              a(_, cb) {
                setTimeout(() => cb((done, args) => {
                  args[2][0] = () => id => Uint8Array.from([3, 4, ...id]);
                  done('BG-E2E');
                }), 0);
              }
            };
            setTimeout(() => el.onload(), 0);
          }
          return el;
        }
      }
    };
    let playerCalls = 0;
    pageSandbox.fetch = (url, init) => {
      if (url.startsWith('/watch')) return Promise.resolve({ ok: true, text: () => Promise.resolve('"VISITOR_DATA":"VIS_E2E2"') });
      if (url.startsWith('/youtubei/v1/att/get')) {
        return Promise.resolve({
          ok: true, status: 200,
          json: () => Promise.resolve({
            bgChallenge: {
              interpreterUrl: { privateDoNotAccessOrElseTrustedResourceUrlWrappedValue: '//www.google.com/js/th/e2eBg.js' },
              program: 'P', globalName: 'e2eVm'
            }
          })
        });
      }
      if (url.endsWith('/api/jnn/v1/GenerateIT')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([Buffer.from('it').toString('base64url'), 3600]) });
      }
      if (url.startsWith('/youtubei/v1/player')) {
        playerCalls++;
        const body = JSON.parse(init.body);
        if (body.videoId === 'BOTCHECK001' && !(body.serviceIntegrityDimensions && body.serviceIntegrityDimensions.poToken)) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you\u2019re not a bot' } }) });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            playabilityStatus: { status: 'OK' },
            videoDetails: { title: 'Title ' + body.videoId + ' #' + playerCalls },
            streamingData: {
              adaptiveFormats: [
                {
                  itag: 137, url: 'https://rr1---sn-a.googlevideo.com/videoplayback?ip=1.2.3.4&id=v',
                  mimeType: 'video/mp4; codecs="avc1.640028"', qualityLabel: '720p', width: 1280, height: 720,
                  fps: 30, bitrate: 500000, approxDurationMs: '4000',
                  initRange: { start: '0', end: '100' }, indexRange: { start: '101', end: '144' }
                },
                {
                  itag: 140, url: 'https://rr1---sn-a.googlevideo.com/videoplayback?ip=1.2.3.4&id=a',
                  mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000, approxDurationMs: '4000',
                  initRange: { start: '0', end: '100' }, indexRange: { start: '101', end: '144' }
                }
              ]
            },
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  { baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en', vssId: '.en', languageCode: 'en', name: { simpleText: 'English' } },
                  { baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=es', vssId: '.es', languageCode: 'es', name: { simpleText: 'Spanish' } }
                ]
              }
            }
          })
        });
      }
      if (url.includes('/api/timedtext?v=1&lang=en')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ events: [{ tStartMs: 100, dDurationMs: 900, segs: [{ utf8: 'Hello' }] }] }) });
      }
      if (url.includes('/api/timedtext?v=1&lang=es')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ events: [{ tStartMs: 200, dDurationMs: 800, segs: [{ utf8: 'Hola' }] }] }) });
      }
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(sidx.slice(0)) });
    };
    vm.createContext(pageSandbox);

    const worldSandbox = {
      window: {},
      BS: { Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } } },
      console: { log: m => nativeLogs.push(m), warn: m => nativeLogs.push(m) },
      setTimeout: withoutIdle(setTimeout),
      clearTimeout,
      performance,
      AbortController,
      Date,
      Math,
      JSON,
      Map,
      Set,
      Promise
    };
    vm.createContext(worldSandbox);
    vm.runInContext(nativeSrc, worldSandbox, { filename: 'youtube-native.js' });
    const Resolver = vm.runInContext('FireYouTubeResolver', worldSandbox);

    const core = {
      params: {},
      hostUrl: 'player.test',
      getProtocol: () => 'https',
      screenTransform: () => ({ position: { x: 0, y: 0, z: 0 } }),
      makeObject: async name => ({ name, On(_, fn) { worldHandler = fn; } }),
      destroyObject() {},
      bsComponent: () => ({
        RunActions(json) {
          const act = JSON.parse(json).actions[0];
          if (act.actionType === 'runscript') vm.runInContext(act.strParam1, pageSandbox);
          else if (act.actionType === 'postmessage') {
            (pageListeners.bsmessage || []).forEach(fn => fn({ detail: { message: act.strParam1 } }));
          }
        }
      }),
      addComponent: async (g, c) => c
    };

    const r = new Resolver(core);
    try {
      const first = await r.resolve(VID, 720);
      const esCaps = await r.captions(VID, '.es');
      r.forget(VID);
      const refreshed = await r.resolve(VID, 720);
      const viaPot = await r.resolve('BOTCHECK001', 720);
      return plain({
        first: { ok: first.ok, height: first.height, title: first.title, cues: first.cues, caption: first.caption, url: first.url },
        esCaps,
        refreshedTitle: refreshed.title,
        viaPot: { ok: viaPot.ok, height: viaPot.height, url: viaPot.url }
      });
    } finally {
      r.destroy();
    }
  };

  const base = await runPair(ORIG_SRC, RESOLVE_ORIG_SRC, POT_ORIG_SRC);
  assert.strictEqual(base.first.ok, true);
  assert.deepStrictEqual(base.esCaps, { ok: true, cues: [[200, 800, 'Hola']], caption: '.es' });
  assert.strictEqual(base.viaPot.ok, true);
  assert.deepStrictEqual(await runPair(BUILT_SRC, RESOLVE_BUILT_SRC, POT_BUILT_SRC), base);
  assert.deepStrictEqual(await runPair(BUILT_SRC, RESOLVE_ORIG_SRC, POT_ORIG_SRC), base);
  assert.deepStrictEqual(await runPair(ORIG_SRC, RESOLVE_BUILT_SRC, POT_BUILT_SRC), base);
});

test('parity: in-flight forget retry & double-forget cutoff, cleanTracks 60-cap, and testBlock timeouts/second browser', async () => {
  // 1) In-flight forget after lookup msg (retries once with fresh:true), and double-forget -> 'The lookup was out of date.'
  await runBoth(
    () => {
      const held = [];
      let nSeen = 0;
      return {
        onAction: (entry, parsed, api) => {
          const act = parsed.actions[0];
          if (act.actionType === 'runscript') { api.emit({ type: 'ready' }); return; }
          const msg = JSON.parse(act.strParam1);
          if (msg.type === 'resolve') {
            nSeen++;
            const count = nSeen;
            held.push(() => api.emit({
              type: 'result', n: msg.n, ok: true, m: 'M_' + count, title: 'T' + count, height: 1080, cues: [], capsLate: false,
              audioTracks: Array.from({ length: 65 }, (_, i) => ({ id: 't' + i + '_' + 'x'.repeat(90), name: 'Name ' + i + ' ' + 'y'.repeat(90), original: i === 0 }))
            }));
          }
        },
        _held: held
      };
    },
    async w => {
      await w.flush();
      // Start lookup #1; forget before response -> triggers automatic retry #2
      const p1 = w.resolver.resolve('INFLIGHT001', 1080);
      await w.flush();
      w.resolver.forget('INFLIGHT001');
      // Release first response manually via emit:
      w.emit(0, { from: 'yt-resolve', type: 'result', n: 1, ok: true, m: 'M1', title: 'Old', height: 1080, cues: [], capsLate: false });
      await w.flush();
      // Release retry #2 cleanly (65 tracks -> capped to 60, id/name sliced to 80)
      const tracks65 = Array.from({ length: 65 }, (_, i) => ({ id: 't' + i + '_' + 'x'.repeat(90), name: 'Name ' + i + ' ' + 'y'.repeat(90), original: i === 0 }));
      w.emit(0, { from: 'yt-resolve', type: 'result', n: 2, ok: true, m: 'M2', title: 'New', height: 1080, cues: [], capsLate: false, audioTracks: tracks65 });
      const r1 = await p1;

      // Double forget: forgotten during #3 AND during retry #4 -> 'The lookup was out of date.'
      const p2 = w.resolver.resolve('INFLIGHT002', 1080);
      await w.flush();
      w.resolver.forget('INFLIGHT002');
      w.emit(0, { from: 'yt-resolve', type: 'result', n: 3, ok: true, m: 'M3', title: 'Old3', height: 1080, cues: [], capsLate: false });
      await w.flush();
      w.resolver.forget('INFLIGHT002');
      w.emit(0, { from: 'yt-resolve', type: 'result', n: 4, ok: true, m: 'M4', title: 'Old4', height: 1080, cues: [], capsLate: false });
      const r2 = await p2;
      w.resolver.destroy();
      return { r1TrackCount: r1.audioTracks.length, r1FirstIdLen: r1.audioTracks[0].id.length, r1FirstNameLen: r1.audioTracks[0].name.length, r2 };
    }
  );

  // 2) testBlock with youtube-block-test='true': first browser times out at 30s, second browser succeeds & logs
  await runBoth(
    () => ({
      params: { 'youtube-block-test': 'true' },
      onAction: (entry, parsed, api) => {
        const act = parsed.actions[0];
        if (act.actionType === 'runscript') { api.emit({ type: 'ready' }); return; }
        const msg = JSON.parse(act.strParam1);
        if (msg.type === 'resolve') {
          api.emit({ type: 'result', n: msg.n, ok: false, reason: 'Sign in to confirm you\u2019re not a bot', unplayable: true, botCheck: true, pot: 'off' });
        } else if (msg.type === 'test-block' && entry.name === 'FireVPlayer_YouTubeBlockTest') {
          api.emit({ type: 'log', text: 'Block test: ok on second' });
          api.emit({ type: 'block-tested' });
        }
      }
    }),
    async w => {
      await w.flush();
      const res = await w.resolver.resolve(VID, 1080);
      await w.advance(31000); // first browser times out at 30s -> second browser runs & finishes
      w.resolver.destroy();
      return res;
    }
  );
});
