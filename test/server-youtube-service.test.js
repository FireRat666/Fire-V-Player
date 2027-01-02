'use strict';
// Build verification and side-by-side behavioral parity tests for server/youtube/youtubeiService.js.
// Mocks dynamic import('youtubei.js') via node:module registerHooks; never contacts YouTube.

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const vm = require('node:vm');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'youtube/youtubeiService';

function loadWithDynamicImport(source, opts) {
  const filename = opts.filename;
  const dirname = path.dirname(filename);
  const globals = opts.globals || {};
  const globalNames = Object.keys(globals);
  const globalValues = globalNames.map(k => globals[k]);
  const params = ['exports', 'require', 'module', '__filename', '__dirname', ...globalNames];
  const wrapper = `(function(${params.join(', ')}) {\n${source}\n})`;
  const script = new vm.Script(wrapper, {
    filename,
    importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER
  });
  const mod = { id: filename, filename, exports: {} };
  script.runInThisContext()(mod.exports, require, mod, filename, dirname, ...globalValues);
  return mod.exports;
}

function createFakeYouTubeiLibrary(opts = {}) {
  const events = [];
  const parsers = new Map();
  let createCount = 0;

  class YTNode {}
  class NavigationEndpoint {
    constructor(data) {
      this.raw = data;
    }
  }
  class BaseFeed {
    get has_continuation() {
      events.push(['super.has_continuation']);
      return true;
    }
    async getContinuationData() {
      events.push(['super.getContinuationData']);
      return { fromSuper: true };
    }
  }
  class Playlist extends BaseFeed {
    constructor(memo, actions) {
      super();
      this.memo = memo;
      this.actions = actions;
    }
  }
  class InnertubeError extends Error {
    constructor(msg) {
      super(msg);
      this.name = 'InnertubeError';
    }
  }
  const observe = arr => {
    arr.as = (..._types) => arr;
    return arr;
  };

  const lib = {
    Innertube: {
      async create(cfg) {
        createCount++;
        events.push(['Innertube.create', createCount, cfg]);
        if (opts.onCreate) return await opts.onCreate(createCount, cfg);
        return { clientId: createCount, cfg };
      }
    },
    Parser: {
      hasParser: name => parsers.has(name),
      addRuntimeParser: (name, ctor) => {
        events.push(['addRuntimeParser', name]);
        parsers.set(name, ctor);
      }
    },
    Helpers: { YTNode, observe },
    YTNodes: {
      NavigationEndpoint,
      Video: class Video {},
      GridVideo: class GridVideo {},
      ReelItem: class ReelItem {},
      ShortsLockupView: class ShortsLockupView {},
      CompactVideo: class CompactVideo {},
      LockupView: class LockupView {},
      PlaylistVideo: class PlaylistVideo {},
      PlaylistPanelVideo: class PlaylistPanelVideo {},
      WatchCardCompactVideo: class WatchCardCompactVideo {},
      SectionList: class SectionList {},
      ContinuationItem: class ContinuationItem {}
    },
    YT: { Playlist },
    InnertubeError,
    Log: {
      Level: { ERROR: 1 },
      setLevel: level => events.push(['Log.setLevel', level])
    },
    Misc: {
      Thumbnail: {
        fromResponse: raw => ({ thumbFrom: raw })
      }
    }
  };

  return { lib, events, parsers, Playlist };
}

test('committed server/youtube/youtubeiService.js matches fresh build and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'youtube/youtubeiService target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SERVICE_PATH');
  if (!process.env.FVP_TEST_YT_SERVICE_PATH) {
    assert.strictEqual(built, fresh, 'server/youtube/youtubeiService.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/youtube/youtubeiService.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/youtube/youtubeiService.js');
  assert.deepStrictEqual(builtMod.required, []);
});

test('parity: getLibrary retry, custom parsers, YT.Playlist patches, cookies, joined retry, and 20s timeout', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_SERVICE_PATH');
  let mockId = 0;

  async function withMockedImport(factory, fn) {
    const id = ++mockId;
    const store = (globalThis.__fvpTestYtMocks = globalThis.__fvpTestYtMocks || new Map());
    let attempt = 0;
    const hook = Module.registerHooks({
      resolve(spec, ctx, next) {
        if (spec === 'youtubei.js') return { shortCircuit: true, url: `mock://fvp-yt/${id}/${++attempt}` };
        return next(spec, ctx);
      },
      load(url, ctx, next) {
        if (url.startsWith(`mock://fvp-yt/${id}/`)) {
          const n = Number(url.split('/').pop());
          const result = factory(n);
          if (result && result.fail) {
            return { shortCircuit: true, format: 'module', source: `throw new Error(${JSON.stringify(result.fail)});` };
          }
          store.set(url, result);
          const keys = Object.keys(result);
          const code = [
            `const m = globalThis.__fvpTestYtMocks.get(${JSON.stringify(url)});`,
            ...keys.map(k => `export const ${k} = m[${JSON.stringify(k)}];`)
          ].join('\n');
          return { shortCircuit: true, format: 'module', source: code };
        }
        return next(url, ctx);
      }
    });
    try {
      return await fn();
    } finally {
      hook.deregister();
      for (const k of [...store.keys()]) if (k.startsWith(`mock://fvp-yt/${id}/`)) store.delete(k);
    }
  }

  async function runScenario(source) {
    const out = {};

    // 1. getLibrary failure resets cache and next call succeeds
    {
      const clock = createFakeClock(1000);
      const logs = createLogCapture();
      const fake = createFakeYouTubeiLibrary();
      const svc = loadWithDynamicImport(source, {
        filename: virtualFilename,
        globals: {
          Date: clock.Date,
          setTimeout: clock.setTimeout,
          clearTimeout: clock.clearTimeout,
          console: logs.console,
          process: { env: {} }
        }
      });
      await withMockedImport(n => (n === 1 ? { fail: 'import-boom' } : fake.lib), async () => {
        let err1 = null;
        try { await svc.getLibrary(); } catch (e) { err1 = e.message; }
        const lib2 = await svc.getLibrary();
        const lib3 = await svc.getLibrary();
        out.libRetry = { err1, sameInstance: lib2 === lib3, hasInnertube: !!lib2.Innertube };
      });
    }

    // 2. Full init with cookies, custom parsers, YT.Playlist patches, and singleton sharing
    {
      const clock = createFakeClock(5000);
      const logs = createLogCapture();
      const fake = createFakeYouTubeiLibrary({
        async onCreate(count, cfg) {
          clock.advance(250);
          return { clientId: count, cfg };
        }
      });
      const svc = loadWithDynamicImport(source, {
        filename: virtualFilename,
        globals: {
          Date: clock.Date,
          setTimeout: clock.setTimeout,
          clearTimeout: clock.clearTimeout,
          console: logs.console,
          process: { env: { YOUTUBE_COOKIE_STRING: 'SID=abc; HSID=xyz' } }
        }
      });
      await withMockedImport(() => fake.lib, async () => {
        const [yt1, yt2] = await Promise.all([svc.getInnertube(), svc.getInnertube()]);
        const yt3 = await svc.getInnertube();

        // Exercise custom parsers
        const CIV = fake.parsers.get('ContinuationItemView');
        const civInst = new CIV({ trigger: 'ON_VISIBLE', continuationCommand: { token: 'tok1' } });
        const VPC = fake.parsers.get('VerticalProductCard');
        const vpc1 = new VPC({
          title: 'Item',
          thumbnail: { url: 't.jpg' },
          navigationEndpoint: { url: '/p' },
          price: '$9',
          accessibilityTitle: 'A',
          merchantName: 'M',
          fromMerchantText: 'From M',
          showOpenInNewIcon: true,
          useNewStyle: false,
          dealsData: { currentPrice: '$7' },
          priceReplacementText: 'Sale'
        });
        const vpc2 = new VPC({ title: 'Minimal' });

        // Exercise YT.Playlist prototype patches
        class LockupView { constructor(ct, style) { this.content_type = ct; this.style = style; } }
        const validLockup = new LockupView('VIDEO', 'NORMAL');
        const badLockup = new LockupView('PLAYLIST', 'NORMAL');
        const recVideo = { style: 'PLAYLIST_VIDEO_RENDERER_STYLE_RECOMMENDED_VIDEO' };
        const normalVideo = { style: 'NORMAL' };
        const secCont = { id: 'in-sec' };
        const plCont = { id: 'pl-cont', endpoint: { call: async (act, opts) => ({ act, opts }) } };
        const noEpCont = { id: 'no-ep' };

        // Case A: no SectionList -> falls back to super
        const plNoSec = new fake.Playlist({ getType: () => [], get: () => [] }, { act: 1 });
        const noSecHas = plNoSec.has_continuation;
        const noSecData = await plNoSec.getContinuationData();

        // Case B: SectionList present, videos/items filtering, continuation with endpoint
        const plMain = new fake.Playlist({
          getType(first) {
            if (first === fake.lib.YTNodes.SectionList) return [{ contents: [secCont] }];
            if (first === fake.lib.YTNodes.ContinuationItem) return [secCont];
            return [validLockup, badLockup, recVideo, normalVideo];
          },
          get(name) {
            return name === 'ContinuationItemView' ? [plCont] : [];
          }
        }, { act: 'actions-obj' });
        const videosLen = plMain.videos.length;
        const itemsLen = plMain.items.length;
        const mainHas = plMain.has_continuation;
        const mainContRes = await plMain.getContinuationData();

        // Case C: no continuation outside section_list -> throws InnertubeError
        const plNone = new fake.Playlist({
          getType(first) {
            if (first === fake.lib.YTNodes.SectionList) return [{ contents: [secCont] }];
            if (first === fake.lib.YTNodes.ContinuationItem) return [secCont];
            return [];
          },
          get: () => []
        }, {});
        let noContErr = null;
        try { await plNone.getContinuationData(); } catch (e) { noContErr = `${e.name}:${e.message}`; }

        // Case D: continuation without endpoint -> throws InnertubeError
        const plNoEp = new fake.Playlist({
          getType(first) {
            if (first === fake.lib.YTNodes.SectionList) return [{ contents: [] }];
            if (first === fake.lib.YTNodes.ContinuationItem) return [];
            return [];
          },
          get: () => [noEpCont]
        }, {});
        let noEpErr = null;
        try { await plNoEp.getContinuationData(); } catch (e) { noEpErr = `${e.name}:${e.message}`; }

        out.initAndPatches = {
          sameClient: yt1 === yt2 && yt2 === yt3,
          yt1,
          pendingTimers: clock.pendingTimers(),
          civ: { type: CIV.type, trigger: civInst.trigger, endpoint: civInst.endpoint.raw },
          vpc1: {
            type: VPC.type,
            title: vpc1.title,
            thumbnail: vpc1.thumbnail,
            endpoint: vpc1.endpoint.raw,
            deals: vpc1.deals_data,
            prt: vpc1.price_replacement_text
          },
          vpc2: {
            deals: vpc2.deals_data,
            prt: vpc2.price_replacement_text
          },
          isPatched: !!fake.Playlist.prototype._isPatched,
          noSecHas,
          noSecData,
          videosLen,
          itemsLen,
          mainHas,
          mainContRes,
          noContErr,
          noEpErr,
          events: fake.events,
          logs: logs.entries
        };
      });
    }

    // 3. Joined caller retries once when in-flight warmup fails; 20s timeout clears timer & retries
    {
      const clock = createFakeClock(10_000);
      const logs = createLogCapture();
      let rejectFirst;
      let markFirstStarted;
      const firstStarted = new Promise(r => { markFirstStarted = r; });
      const fake = createFakeYouTubeiLibrary({
        onCreate(count) {
          if (count === 1) return new Promise((_, rej) => { rejectFirst = rej; markFirstStarted(); });
          if (count === 2) return Promise.resolve({ clientId: 2 });
          return new Promise(() => {}); // hangs for timeout test
        }
      });
      const svc = loadWithDynamicImport(source, {
        filename: virtualFilename,
        globals: {
          Date: clock.Date,
          setTimeout: clock.setTimeout,
          clearTimeout: clock.clearTimeout,
          console: logs.console,
          process: { env: {} }
        }
      });
      await withMockedImport(() => fake.lib, async () => {
        const p1 = svc.getInnertube();
        const p2 = svc.getInnertube(); // joins p1
        await firstStarted;
        rejectFirst(new Error('warmup-fail'));
        const [r1, r2] = await Promise.allSettled([p1, p2]);
        out.joinedRetry = {
          p1Status: r1.status,
          p1Err: r1.status === 'rejected' ? r1.reason.message : null,
          p2Status: r2.status,
          p2Val: r2.status === 'fulfilled' ? r2.value : null,
          pendingTimers: clock.pendingTimers()
        };
      });

      // Separate instance for 20s timeout boundary (19999ms still pending, 20000ms rejects!)
      const clock2 = createFakeClock(20_000);
      const logs2 = createLogCapture();
      let markHangStarted;
      const hangStarted = new Promise(r => { markHangStarted = r; });
      const hangFake = createFakeYouTubeiLibrary({
        onCreate: () => { markHangStarted(); return new Promise(() => {}); }
      });
      const svc2 = loadWithDynamicImport(source, {
        filename: virtualFilename,
        globals: {
          Date: clock2.Date,
          setTimeout: clock2.setTimeout,
          clearTimeout: clock2.clearTimeout,
          console: logs2.console,
          process: { env: {} }
        }
      });
      await withMockedImport(() => hangFake.lib, async () => {
        let settled = false;
        let timeoutErr = null;
        const p = svc2.getInnertube().catch(e => { settled = true; timeoutErr = e.message; });
        await hangStarted;
        await Promise.resolve();
        clock2.advance(19_999);
        await new Promise(r => setImmediate(r));
        const settledAt19999 = settled;
        clock2.advance(1);
        await p;
        out.timeout = {
          settledAt19999,
          timeoutErr,
          pendingTimers: clock2.pendingTimers()
        };
      });
    }

    return out;
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.libRetry.err1, 'import-boom');
  assert.strictEqual(b.libRetry.sameInstance, true);
  assert.strictEqual(b.initAndPatches.videosLen, 3);
  assert.strictEqual(b.initAndPatches.itemsLen, 2);
  assert.strictEqual(b.joinedRetry.p1Status, 'rejected');
  assert.strictEqual(b.joinedRetry.p2Status, 'fulfilled');
  assert.strictEqual(b.timeout.settledAt19999, false);
  assert.strictEqual(b.timeout.timeoutErr, 'Innertube.create() timed out after 20s');
  assert.deepStrictEqual(b.timeout.pendingTimers, []);
});
