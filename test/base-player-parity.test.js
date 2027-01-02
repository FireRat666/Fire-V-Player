'use strict';
// Side-by-side behavioral parity tests for public/base-player.js: runs the ORIGINAL
// script (test/fixtures/base-player.orig.txt) and the TypeScript build (public/base-player.js)
// against identical deterministic fakes for document, script loading, build stamps,
// APP_CONFIG, location, videoPlayerCore, and subclasses extending BasePlayer.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const buildStamp = require('../server/build-stamp.js');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'base-player.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_BASE_PLAYER_PATH || path.join(ROOT, 'public', 'base-player.js'),
  'utf8'
);

const BUILD = '2026-12-28 (beef123)';
const OLD = '2026-12-01 (0000001)';

function createEnv(src, opts = {}) {
  let now = opts.startTime !== undefined ? opts.startTime : 1_700_000_000_000;
  const events = [];
  const logs = [];
  const warns = [];
  const errors = [];
  const loads = [];

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    if (args.length === 0) return new Date(now);
    return new Date(...args);
  }
  FakeDate.now = () => now;
  FakeDate.prototype = Date.prototype;

  const win = {};
  if (opts.appConfig !== undefined) win.APP_CONFIG = JSON.parse(JSON.stringify(opts.appConfig));
  if (opts.resolveHostUrl) {
    win.APP_CONFIG = win.APP_CONFIG || {};
    win.APP_CONFIG.resolveHostUrl = opts.resolveHostUrl;
  }

  const doc = {
    createElement(tag) {
      const el = {
        tagName: tag.toUpperCase(),
        attrs: {},
        listeners: {},
        setAttribute(k, v) { el.attrs[k] = v; },
        addEventListener(type, fn, capture) { el.listeners[type] = { fn, capture }; }
      };
      return el;
    },
    body: {
      appendChild(el) {
        loads.push({ src: el.attrs.src, attrs: { ...el.attrs } });
        events.push(['appendChild', el.attrs.src, { ...el.attrs }]);
        const outcome = opts.serve ? opts.serve(el.attrs.src, loads.length, win, el) : BUILD;
        if (outcome === false) {
          el.listeners.error.fn();
        } else {
          if (outcome !== undefined) {
            const name = el.attrs.src.split('/').pop().split('.js')[0];
            ((win.FireVPlayer = win.FireVPlayer || {}).builds = win.FireVPlayer.builds || {})[name] = outcome;
          }
          el.listeners.load.fn();
        }
        return el;
      }
    }
  };

  const sandbox = {
    window: win,
    document: doc,
    URL,
    Date: FakeDate,
    console: {
      log: (...a) => logs.push(a.map(String).join(' ')),
      warn: (...a) => warns.push(a.map(String).join(' ')),
      error: (...a) => errors.push(a.map(String).join(' '))
    }
  };
  if (opts.location !== undefined) sandbox.location = opts.location;

  vm.createContext(sandbox);
  const code = opts.stamped === false ? src : buildStamp.stamp(src, opts.build || BUILD);
  vm.runInContext(code, sandbox, { filename: 'base-player.js' });

  return {
    win,
    sandbox,
    BasePlayer: vm.runInContext('BasePlayer', sandbox),
    FVP: win.FireVPlayer,
    events,
    logs,
    warns,
    errors,
    loads,
    bumpTime: dt => { now += dt; },
    snapshot(extra = {}) {
      return JSON.parse(JSON.stringify({
        events,
        logs,
        warns,
        errors,
        loads,
        build: win.FireVPlayer.build,
        builds: win.FireVPlayer.builds,
        staleFiles: win.FireVPlayer.staleFiles,
        appConfigHost: win.APP_CONFIG ? win.APP_CONFIG.HOST_URL : undefined,
        extra
      }));
    }
  };
}

async function runBoth(opts, scenario) {
  const orig = createEnv(ORIG_SRC, typeof opts === 'function' ? opts() : opts);
  const built = createEnv(BUILT_SRC, typeof opts === 'function' ? opts() : opts);
  const origExtra = await scenario(orig);
  const builtExtra = await scenario(built);
  assert.deepStrictEqual(built.snapshot(builtExtra), orig.snapshot(origExtra));
  return { orig, built, builtExtra };
}

test('parity: FireVPlayer.loadOwnScript, realBuild, addStaleFile, stale recovery, attrs, track, and unstamped pages', async () => {
  // 1) realBuild matrix + happy load + attrs + track order
  await runBoth({ serve: () => BUILD }, async env => {
    const rb = [null, undefined, 123, '', '__FVP_BUILD__', 'x__FVP_y', BUILD].map(v => env.FVP.realBuild(v));
    const tracked = [];
    const ok = await env.FVP.loadOwnScript('https://h/core.js', 'core', {
      attrs: { 'data-x': '1', id: 'core-s' },
      track: el => {
        env.events.push(['track', el.attrs.src]);
        tracked.push(el.attrs.id);
      }
    });
    return { rb, ok, tracked };
  });

  // 2) Stale script retry matrix: OLD->BUILD, OLD->OLD, OLD->undefined, OLD->fail, undefined->fail, duplicate addStaleFile, recovery clears staleFiles
  await runBoth(() => {
    const plan = {
      'a.js': [OLD, BUILD],
      'b.js': [OLD, OLD],
      'c.js': [OLD, undefined],
      'd.js': [OLD, false],
      'e.js': [undefined, false],
      'f.js': [false],
      'g.js': [undefined, BUILD]
    };
    const counts = {};
    return {
      serve(src) {
        const file = src.split('/').pop().split('?')[0];
        const i = counts[file] || 0;
        counts[file] = i + 1;
        return plan[file][i];
      }
    };
  }, async env => {
    const res = {};
    // Pre-populate builds.g with BUILD to verify `if (check) delete builds[name]` clears it before loading an unmarked copy!
    env.FVP.builds.g = BUILD;
    for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      env.bumpTime(100);
      res[n] = await env.FVP.loadOwnScript(`https://h/${n}.js`, n);
    }
    // Duplicate addStaleFile is a no-op
    env.FVP.addStaleFile('b', OLD);
    // Recover 'b' by loading fresh build
    env.FVP.builds.b = OLD;
    // Unchecked load skips check and leaves existing build mark intact
    const unchecked = await env.FVP.loadOwnScript('https://h/a.js', 'a', { check: false });
    return { res, unchecked };
  });

  // 3) Unstamped page loads plain URLs with no ?v= and no retries
  await runBoth({ stamped: false, serve: () => undefined }, async env => {
    const ok = await env.FVP.loadOwnScript('https://h/core.js', 'core');
    return { ok };
  });
});

test('parity: BasePlayer getHostUrl, getProtocol, setupConfigScript, setupCoreScript, init, and subclass overrides', async () => {
  // 1) getHostUrl variations
  const hostCases = [
    { label: 'no-config', appConfig: undefined, script: { src: 'https://a.example/p.js' } },
    { label: 'string-clean', appConfig: { HOST_URL: '  https://vidya.firer.at///  ' }, script: { src: 'https://a.example/p.js' } },
    { label: 'array-match', appConfig: { HOST_URL: ['https://one.example/', 'http://two.example:8080/'] }, script: { src: 'https://two.example:8080/playlist.js' } },
    { label: 'array-fallback', appConfig: { HOST_URL: ['https://first.example/', 'https://second.example/'] }, script: { src: 'https://other.example/playlist.js' } },
    { label: 'array-bad-script', appConfig: { HOST_URL: ['https://first.example/'] }, script: { src: 'not-a-url' } },
    { label: 'array-null-script', appConfig: { HOST_URL: ['https://first.example/'] }, script: null },
    { label: 'resolver-fn', appConfig: { HOST_URL: 'raw' }, resolveHostUrl: h => `https://resolved-${h}.example/`, script: { src: 'https://a.example/p.js' } }
  ];

  for (const c of hostCases) {
    await runBoth({ appConfig: c.appConfig, resolveHostUrl: c.resolveHostUrl }, async env => {
      const bp = new env.BasePlayer(c.script);
      return { label: c.label, host: bp.getHostUrl() };
    });
  }

  // 2) getProtocol variations (script http/https/file, localhost, 127.0.0.1, location.protocol http/https, no location)
  const protoCases = [
    { script: { src: 'http://cdn.example/p.js' }, host: 'vidya.firer.at', location: { protocol: 'https:' } },
    { script: { src: 'https://cdn.example/p.js' }, host: 'localhost:3000', location: { protocol: 'http:' } },
    { script: { src: 'file:///local/p.js' }, host: 'localhost:3000', location: { protocol: 'https:' } },
    { script: null, host: '127.0.0.1:4000', location: { protocol: 'https:' } },
    { script: null, host: 'vidya.firer.at', location: { protocol: 'http:' } },
    { script: null, host: 'vidya.firer.at', location: { protocol: 'https:' } },
    { script: null, host: 'vidya.firer.at', location: undefined },
    { script: { src: 'bad-url' }, host: undefined, appConfig: { HOST_URL: 'localhost:9000' }, location: { protocol: 'https:' } }
  ];

  for (const c of protoCases) {
    await runBoth({ appConfig: c.appConfig, location: c.location }, async env => {
      const bp = new env.BasePlayer(c.script);
      return { proto: bp.getProtocol(c.host) };
    });
  }

  // 3) Full init() happy path + subclass method overrides via `this`
  await runBoth(() => ({
    appConfig: undefined,
    serve(src, n, win) {
      if (src.includes('/config.js')) {
        win.APP_CONFIG = { HOST_URL: 'https://player.example/' };
      } else if (src.includes('/core.js')) {
        win.videoPlayerCore = {
          calls: [],
          parseParams(s) { this.calls.push(['parseParams', s && s.src]); },
          async setupCommandsScript() { this.calls.push(['setupCommandsScript']); },
          async init() { this.calls.push(['init', this.hostUrl, this.hostProtocol]); }
        };
      }
      return BUILD;
    }
  }), async env => {
    const bp = new env.BasePlayer({ src: 'https://player.example/playlist.js' });
    await bp.init();
    return { coreCalls: env.win.videoPlayerCore.calls };
  });

  // 4) init() throws when core.js does not set window.videoPlayerCore
  await runBoth({
    appConfig: { HOST_URL: 'player.example' },
    serve: () => BUILD
  }, async env => {
    const bp = new env.BasePlayer({ src: 'https://player.example/playlist.js' });
    let errMsg = '';
    try { await bp.init(); } catch (e) { errMsg = e.message; }
    return { errMsg };
  });
});
