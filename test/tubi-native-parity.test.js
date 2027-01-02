'use strict';
// Side-by-side behavioral parity tests for public/tubi-native.js: runs the ORIGINAL
// script (test/fixtures/tubi-native.orig.txt) and the TypeScript build (public/tubi-native.js)
// against identical deterministic fakes for BS SDK, core, real public/media-sources.js,
// hidden browser actions, timers, Date.now, and performance.now, plus paired end-to-end
// integration tests with original and built tubi-resolve.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

// The lookup page's idle timer isn't in the original (see lighter.test.js).
const withoutIdle = set => (fn, ms, ...rest) => (ms === 10 * 60 * 1000 ? 0 : set(fn, ms, ...rest));
const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = readSource(path.join(ROOT, 'test', 'fixtures', 'tubi-native.orig.txt'));
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_TUBI_NATIVE_PATH || path.join(ROOT, 'public', 'tubi-native.js'),
  'utf8'
);
const RESOLVE_ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'tubi-resolve.orig.txt'), 'utf8');
const RESOLVE_BUILT_SRC = fs.readFileSync(path.join(ROOT, 'public', 'tubi-resolve.js'), 'utf8');
const MEDIA_SOURCES_SRC = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');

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
  const made = [];
  const destroyed = [];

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

  const win = { isBanter: true };
  const sandbox = {
    window: win,
    BS: {
      Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      Browser: class {}
    },
    console: {
      log(m) { logs.push(String(m)); },
      warn(m) { warns.push(String(m)); }
    },
    performance: { now: () => perf },
    Date: FakeDate,
    setTimeout: withoutIdle(fakeSetTimeout),
    clearTimeout: fakeClearTimeout,
    URL,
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
  if (!opts.noMediaSources) {
    vm.runInContext(MEDIA_SOURCES_SRC, sandbox, { filename: 'media-sources.js' });
    win.MediaSources = sandbox.MediaSources;
  }
  vm.runInContext(src, sandbox, { filename: 'tubi-native.js' });
  const Resolver = vm.runInContext('FireTubiResolver', sandbox);

  const core = {
    hostUrl: opts.hostUrl || 'player.test',
    getProtocol: () => opts.protocol || 'https',
    screenTransform: () => ({ position: { x: 4, y: 12, z: -1 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } }),
    makeObject: async (name, goOpts) => {
      if (opts.makeObject) return opts.makeObject(name, goOpts);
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
        if (opts.onAction) {
          return opts.onAction(entry, parsed, {
            emit: msg => go.handlers['browser-message']({ detail: JSON.stringify({ from: 'tubi-resolve', ...msg }) })
          });
        }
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
    timers,
    flush,
    advance,
    emit(raw) {
      const detail = typeof raw === 'string' ? raw : JSON.stringify(raw);
      made[0].go.handlers['browser-message']({ detail });
    },
    emitObj(obj) {
      made[0].go.handlers['browser-message']({ detail: obj });
    },
    snapshot() {
      return plain({
        isReady: resolver.isReady,
        failed: resolver.failed,
        failedAt: resolver.failedAt,
        destroyed: !!resolver.destroyed,
        n: resolver.n,
        cacheKeys: Array.from(resolver.cache.keys()),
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
        pendingTimers: timers.size
      });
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
  assert.deepStrictEqual(built.snapshot(), orig.snapshot());
  assert.deepStrictEqual(builtOut, origOut);
  assert.strictEqual(built.timers.size, 0, 'no timers leaked');
  return { orig, built, builtOut };
}

test('parity: startup injection, READY_TIMEOUT_MS giveUp (destroys go & sets failedAt), create error, and destroy cleanup', async () => {
  // 1) Timeout at 20s -> giveUp destroys go, sets failedAt, resolves waiters false, asks return failure
  await runBoth(
    () => ({}),
    async w => {
      await w.flush();
      const readyP = w.resolver.whenReady();
      await w.advance(19999);
      assert.strictEqual(w.resolver.failed, null);
      await w.advance(1);
      assert.ok(w.resolver.failed, 'must give up at exact 20000ms READY_TIMEOUT_MS');
      assert.strictEqual(await readyP, false);
      const sFail = await w.resolver.search('batman');
      const stFail = await w.resolver.stream('https://tubitv.com/movies/123');
      w.resolver.destroy();
      return { sFail, stFail };
    }
  );

  // 1b) destroy() and giveUp() while injectTimer is active (mid-interval) clear both timers immediately
  await runBoth(
    () => ({}),
    async w => {
      await w.flush();
      assert.ok(w.timers.size >= 2, 'readyTimer + injectTimer both active');
      w.resolver.destroy();
      assert.strictEqual(w.timers.size, 0, 'destroy clears injectTimer and readyTimer');
    }
  );
  await runBoth(
    () => ({}),
    async w => {
      await w.flush();
      await w.advance(100);
      w.resolver.giveUp('early fail');
      assert.strictEqual(w.timers.size, 0, 'giveUp clears injectTimer and readyTimer immediately');
      w.resolver.destroy();
    }
  );

  // 2) makeObject resolves after destroy -> destroyed immediately; create error -> giveUp
  const lateObj = {};
  await runBoth(
    which => ({
      makeObject: (name, goOpts) => new Promise(res => {
        lateObj[which] = () => res({ name, position: goOpts.position, scale: goOpts.scale, On() {} });
      })
    }),
    async w => {
      const k = Object.keys(lateObj)[0];
      w.resolver.destroy();
      lateObj[k]();
      delete lateObj[k];
      await w.flush();
    }
  );

  await runBoth(
    () => ({ makeObject: () => Promise.reject(new Error('no world')) }),
    async w => {
      await w.flush();
      const r = await w.resolver.series('https://tubitv.com/series/500');
      w.resolver.destroy();
      return r;
    }
  );
});

test('parity: search, stream, series, maturity rules, caches (STREAM_CACHE_MS & SERIES_CACHE_MS), timeouts, and RunActions throw', async () => {
  await runBoth(
    () => {
      let calls = 0;
      return {
        onAction: (entry, parsed, api) => {
          const act = parsed.actions[0];
          if (act.actionType === 'runscript') {
            api.emit({ type: 'log', text: 'Ready.' });
            api.emit({ type: 'ready' });
            return;
          }
          const msg = JSON.parse(act.strParam1);
          calls++;
          if (msg.type === 'search') {
            if (msg.term === 'timeout') return; // let 25s SEARCH_TIMEOUT_MS fire
            if (msg.term === 'fail') { api.emit({ type: 'result', n: msg.n, ok: false, reason: 'no results page' }); return; }
            api.emit({
              type: 'result', n: msg.n, ok: true,
              items: [
                { kind: 'movie', id: '101', title: 'Good Film', year: '2020', duration: 5400000, tags: 'Action\u00a0Drama', rating: 'PG-13', thumbnail: 'https://img/101.jpg' },
                { kind: 'series', id: '202', title: 'Cool Show', year: 'bad', duration: 9999, tags: 'Comedy', rating: 'TV-MA', thumbnail: 'http://insecure/202.jpg' },
                { kind: 'episode', id: '303', title: '', year: '2021', duration: -50, tags: '', rating: 'TV-G', thumbnail: 'https://img/303.jpg' },
                { kind: 'movie', id: 'not-digits', title: 'Skip' }
              ]
            });
          } else if (msg.type === 'stream') {
            if (msg.id === '999') return; // let 15s REQUEST_TIMEOUT_MS fire
            if (msg.id === '101') {
              api.emit({ type: 'result', n: msg.n, ok: true, url: 'https://hls.tubi/101.m3u8?c=' + calls, title: 'Film 101', duration: 5400000, thumbnail: 'https://img/101.jpg', ratings: ['PG-13'] });
            } else if (msg.id === '201') {
              // Episode whose seriesRatings is null -> mature: true!
              api.emit({ type: 'result', n: msg.n, ok: true, url: 'https://hls.tubi/201.m3u8', title: 'Ep 201', duration: 1800000, thumbnail: 'http://bad', ratings: ['TV-G'], seriesRatings: null });
            } else if (msg.id === '202') {
              // Episode whose seriesRatings is TV-MA -> mature: true!
              api.emit({ type: 'result', n: msg.n, ok: true, url: 'https://hls.tubi/202.m3u8', title: 'Ep 202', duration: 1800000, thumbnail: 'https://img/202.jpg', ratings: ['TV-PG'], seriesRatings: ['TV-MA'] });
            } else if (msg.id === '203') {
              // Episode with clean ratings and clean seriesRatings -> mature: false!
              api.emit({ type: 'result', n: msg.n, ok: true, url: 'https://hls.tubi/203.m3u8', title: 'Ep 203', duration: 1800000, thumbnail: 'https://img/203.jpg', ratings: ['TV-PG'], seriesRatings: ['TV-14'] });
            } else if (msg.id === '400') {
              // Non-https url rejected
              api.emit({ type: 'result', n: msg.n, ok: true, url: 'http://insecure/x.m3u8', title: 'Bad', duration: 100, thumbnail: '', ratings: ['PG'] });
            }
          } else if (msg.type === 'series') {
            if (msg.id === '999') return; // let 90s SERIES_TIMEOUT_MS fire
            api.emit({
              type: 'result', n: msg.n, ok: true,
              title: 'Show ' + msg.id + (msg.season != null ? ' S' + msg.season : '') + ' #' + calls,
              ratings: msg.id === '500' ? ['TV-PG'] : ['TV-MA'],
              partial: msg.id === '501',
              truncated: msg.id === '500',
              items: [
                { title: 'S01:E01', thumbnail: 'https://img/e1.jpg', duration: 1200000, link: 'https://tubitv.com/tv-shows/1001', ratings: ['TV-PG'] },
                { title: 'S01:E02', thumbnail: 'http://bad', duration: 0, link: 'https://tubitv.com/tv-shows/1002', ratings: null }, // null ratings -> mature: true
                { title: 'Bad Link', thumbnail: '', duration: 100, link: 'https://evil.example/tv-shows/1003', ratings: ['TV-G'] }
              ]
            });
          }
        }
      };
    },
    async w => {
      await w.flush();
      // Duplicate ready, invalid JSON, wrong source ignored
      w.emit({ from: 'tubi-resolve', type: 'ready' });
      w.emit('{bad');
      w.emitObj({ from: 'other', type: 'log', text: 'ignore' });

      // Search: good, fail, timeout (exact 25000ms SEARCH_TIMEOUT_MS)
      const sGood = await w.resolver.search('action');
      const sFail = await w.resolver.search('fail');
      const sTimeP = w.resolver.search('timeout');
      await w.advance(24999);
      assert.strictEqual(w.resolver.pending.size, 1, 'search still pending at 24999ms');
      await w.advance(1);
      assert.strictEqual(w.resolver.pending.size, 0, 'search timed out at 25000ms');
      const sTime = await sTimeP;

      // Stream: invalid link, series link, good + cached + expired (60m), episode seriesRatings (null, TV-MA, TV-14), bad url, 15s timeout
      const stBad = await w.resolver.stream('https://youtube.com/watch?v=12345678901');
      const stSeries = await w.resolver.stream('https://tubitv.com/series/500');
      const st1 = await w.resolver.stream('https://tubitv.com/movies/101');
      const st1Hit = await w.resolver.stream('https://tubitv.com/movies/101');
      const stEpNull = await w.resolver.stream('https://tubitv.com/tv-shows/201');
      const stEpMa = await w.resolver.stream('https://tubitv.com/tv-shows/202');
      const stEpOk = await w.resolver.stream('https://tubitv.com/tv-shows/203');
      const stInsecure = await w.resolver.stream('https://tubitv.com/movies/400');
      const stTimeP = w.resolver.stream('https://tubitv.com/movies/999');
      await w.advance(14999);
      assert.strictEqual(w.resolver.pending.size, 1, 'stream still pending at 14999ms');
      await w.advance(1);
      assert.strictEqual(w.resolver.pending.size, 0, 'stream timed out at 15000ms');
      const stTime = await stTimeP;
      await w.advance(60 * 60 * 1000); // STREAM_CACHE_MS expires
      const st1Expired = await w.resolver.stream('https://tubitv.com/movies/101');

      // Series: non-series -> null, all seasons (cached 30m), season 0 (separate cache key), partial (NOT cached), 90s timeout
      const serBad = await w.resolver.series('https://tubitv.com/movies/101');
      const serAll1 = await w.resolver.series('https://tubitv.com/series/500');
      const serAllHit = await w.resolver.series('https://tubitv.com/series/500');
      const serS0 = await w.resolver.series('https://tubitv.com/series/500/show/season-0');
      const serPartial1 = await w.resolver.series('https://tubitv.com/series/501');
      const serPartial2 = await w.resolver.series('https://tubitv.com/series/501'); // not cached!
      await w.advance(30 * 60 * 1000); // SERIES_CACHE_MS expires
      const serAllExp = await w.resolver.series('https://tubitv.com/series/500');
      const serTimeP = w.resolver.series('https://tubitv.com/series/999');
      await w.advance(89999);
      assert.strictEqual(w.resolver.pending.size, 1, 'series still pending at 89999ms');
      await w.advance(1);
      assert.strictEqual(w.resolver.pending.size, 0, 'series timed out at 90000ms');
      const serTime = await serTimeP;

      // RunActions throw + destroy while pending
      w.made[0].component.RunActions = () => { throw new Error('closed'); };
      const stThrow = await w.resolver.stream('https://tubitv.com/movies/888');
      w.made[0].component.RunActions = () => {};
      const pendDestroyP = w.resolver.stream('https://tubitv.com/movies/889');
      await w.flush();
      w.resolver.destroy();
      const pendDestroy = await pendDestroyP;

      return {
        sGood, sFail, sTime,
        stBad, stSeries, st1, st1Hit, stEpNull, stEpMa, stEpOk, stInsecure, stTime, st1Expired,
        serBad, serAll1, serAllHit, serS0, serPartial1, serPartial2, serAllExp, serTime,
        stThrow, pendDestroy
      };
    }
  );
});

test('paired end-to-end: tubi-native.js + tubi-resolve.js in all 4 orig/built combinations', async () => {
  const wrapHtml = (data, rq) => {
    let s = `<html><script>window.__data=${JSON.stringify(data)};</script>`;
    if (rq) s += `<script>window.__REACT_QUERY_STATE__=${JSON.stringify(rq)};</script>`;
    return s + '</html>';
  };

  const runPair = async (nativeSrc, resolveSrc) => {
    const pageListeners = {};
    let worldHandler = null;
    const pageSandbox = {
      location: { hostname: 'tubitv.com' },
      console: { log() {} },
      setTimeout: withoutIdle(setTimeout),
      clearTimeout,
      AbortController,
      encodeURIComponent,
      isFinite,
      Date,
      Math,
      JSON,
      Promise
    };
    pageSandbox.window = pageSandbox;
    pageSandbox.addEventListener = (t, fn) => { (pageListeners[t] = pageListeners[t] || []).push(fn); };
    pageSandbox.O = {
      sendMessage(_, json) {
        if (worldHandler) setTimeout(() => worldHandler({ detail: json }), 0);
      }
    };
    pageSandbox.document = {
      createElement(tag) {
        if (tag === 'script') return { src: '', onerror: null, remove() {} };
        return {
          style: { cssText: '' },
          src: '',
          remove() {},
          contentDocument: {
            body: { innerText: 'Search' },
            querySelectorAll: () => [{
              querySelector(sel) {
                if (sel === 'a.web-content-tile__title') return { getAttribute: () => '/movies/42/space', textContent: 'Space Movie' };
                if (sel === 'img') return { currentSrc: 'https://img.tubi/42.jpg', src: '' };
                if (sel === '.web-content-tile__year') return { textContent: '2022' };
                if (sel === '.web-content-tile__duration') return { textContent: '1h 30m' };
                if (sel === '.web-content-tile__tags') return { textContent: 'Sci-Fi' };
                if (sel === '.web-content-tile__rating .web-rating') return { textContent: 'PG' };
                return null;
              }
            }]
          }
        };
      },
      head: {
        appendChild(el) {
          if (el.src && el.src.includes('/tubi-resolve.js')) {
            vm.runInContext(resolveSrc, pageSandbox, { filename: 'tubi-resolve.js' });
          }
          return el;
        }
      },
      body: { appendChild(el) { return el; } }
    };
    pageSandbox.fetch = url => {
      if (url === '/movies/42') {
        return Promise.resolve({
          ok: true, status: 200,
          text: () => Promise.resolve(wrapHtml({
            video: {
              byId: {
                '42': {
                  title: 'Space Movie', duration: 5400, thumbnails: ['//img.tubi/42.jpg'],
                  ratings: [{ value: 'PG' }],
                  video_resources: [{ type: 'hls', codec: 'H264', manifest: { url: 'https://hls.tubi/42.m3u8' } }]
                }
              }
            }
          }))
        });
      }
      if (url === '/series/70') {
        return Promise.resolve({
          ok: true, status: 200,
          text: () => Promise.resolve(wrapHtml(
            {
              video: {
                byId: {
                  '070': { title: 'Mini Show', ratings: [{ value: 'TV-PG' }] },
                  '701': { title: 'Pilot', duration: 1200, thumbnails: ['https://img.tubi/701.jpg'], ratings: [{ value: 'TV-PG' }] }
                }
              }
            },
            { queries: [{ queryKey: ['seriesPaginationInfo', '70'], state: { data: { seasons: [{ number: 1, episodes: [{ id: '701', num: 1 }, { id: '702', num: 2 }] }] } } }] }
          ))
        });
      }
      if (url === '/tv-shows/702') {
        return Promise.resolve({
          ok: true, status: 200,
          text: () => Promise.resolve(wrapHtml({
            video: { byId: { '702': { title: 'Second', duration: 1300, thumbnails: ['https://img.tubi/702.jpg'], ratings: [{ value: 'TV-14' }] } } }
          }))
        });
      }
      return Promise.resolve({ ok: false, status: 404 });
    };
    // Speed up search poll timers in e2e test so it completes in milliseconds
    pageSandbox.setTimeout = (fn, ms) => setTimeout(fn, ms >= 400 ? 5 : ms);
    vm.createContext(pageSandbox);

    const win = { isBanter: true };
    const worldSandbox = {
      window: win,
      BS: { Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }, Browser: class {} },
      console: { log() {}, warn() {} },
      setTimeout: withoutIdle(setTimeout),
      clearTimeout,
      performance,
      URL,
      Date,
      Math,
      JSON,
      Map,
      Set,
      Promise
    };
    vm.createContext(worldSandbox);
    vm.runInContext(MEDIA_SOURCES_SRC, worldSandbox, { filename: 'media-sources.js' });
    win.MediaSources = worldSandbox.MediaSources;
    vm.runInContext(nativeSrc, worldSandbox, { filename: 'tubi-native.js' });
    const Resolver = vm.runInContext('FireTubiResolver', worldSandbox);

    const core = {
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
      const searchRes = await r.search('space');
      const streamRes = await r.stream('https://tubitv.com/movies/42');
      const seriesRes = await r.series('https://tubitv.com/series/70');
      return plain({ searchRes, streamRes, seriesRes });
    } finally {
      r.destroy();
    }
  };

  const base = await runPair(ORIG_SRC, RESOLVE_ORIG_SRC);
  assert.strictEqual(base.searchRes.length, 1);
  assert.strictEqual(base.streamRes.ok, true);
  assert.strictEqual(base.seriesRes.items.length, 2);
  assert.deepStrictEqual(await runPair(BUILT_SRC, RESOLVE_BUILT_SRC), base);
  assert.deepStrictEqual(await runPair(BUILT_SRC, RESOLVE_ORIG_SRC), base);
  assert.deepStrictEqual(await runPair(ORIG_SRC, RESOLVE_BUILT_SRC), base);
});
