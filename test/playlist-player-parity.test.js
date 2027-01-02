'use strict';
// Side-by-side behavioral parity tests for public/playlist-player.js: runs the ORIGINAL
// script (test/fixtures/playlist-player.orig.txt) and the TypeScript build (public/playlist-player.js)
// against identical deterministic fakes for Banter SDK, BasePlayer, Core, Commands, document,
// timers, and Date.now across Playlist and Karaoke modes, mode overrides, timeouts, and errors.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'playlist-player.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_PLAYLIST_PLAYER_PATH || path.join(ROOT, 'public', 'playlist-player.js'),
  'utf8'
);

function createEnv(src, opts = {}) {
  let now = opts.startTime !== undefined ? opts.startTime : 1_700_000_000_000;
  let nextTimerId = 1;
  const timers = new Map();
  const events = [];
  const logs = [];
  const warns = [];
  const errors = [];
  const appendedScripts = [];
  const winListeners = {};
  const sceneListeners = {};
  let wsConnectedCb = null;
  let wsMsgCb = null;
  let ytNativeDeferred = null;

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    if (args.length === 0) return new Date(now);
    return new Date(...args);
  }
  FakeDate.now = () => now;
  FakeDate.prototype = Date.prototype;

  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: now + delay, delay });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };

  const flushMicrotasks = async (rounds = 10) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };

  const advance = async ms => {
    const target = now + ms;
    await flushMicrotasks(6);
    for (let guard = 0; guard < 2000; guard++) {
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
      await flushMicrotasks(6);
    }
    now = target;
    await flushMicrotasks(6);
  };

  const fakeCore = {
    hostUrl: opts.hostUrl || 'vidya.firer.at',
    hostProtocol: opts.hostProtocol,
    tempVolume: opts.tempVolume !== undefined ? opts.tempVolume : 50,
    allowUntrusted: opts.allowUntrusted,
    allowMature: opts.allowMature,
    instanceRoomUnknown: !!opts.instanceRoomUnknown,
    modeStateRead: opts.modeStateRead !== undefined ? opts.modeStateRead : true,
    params: {
      youtube: 'dQw4w9WgXcQ',
      start: '10',
      playlist: 'PL123',
      mute: 'false',
      instance: 'room-1',
      'legacy-instance': opts.legacyInstance || '',
      'ready-delay': opts.readyDelay || '2',
      'playlist-reset-after': opts.resetAfter || '',
      'screen-debug': opts.screenDebug || 'false',
      'spatial-toasts': opts.spatialToasts !== undefined ? opts.spatialToasts : 'true',
      'youtube-native': opts.youtubeNative || 'false',
      ...(opts.params || {})
    },
    async loadModeOverride() {
      events.push(['core.loadModeOverride']);
      return opts.modeOverride || null;
    },
    async setupWebsocket(type, msgCb, connCb) {
      events.push(['core.setupWebsocket', type]);
      wsMsgCb = msgCb;
      wsConnectedCb = connCb;
      if (opts.autoConnectWs !== false && connCb) connCb();
    },
    parseMessage(d) {
      events.push(['core.parseMessage', d]);
    },
    sendMessage(m) {
      events.push(['core.sendMessage', JSON.parse(JSON.stringify(m))]);
      return true;
    },
    getMode() {
      return fakeCore.isKaraoke ? 'karaoke' : 'playlist';
    },
    worldRoomQuery() {
      return opts.worldRoomQuery || '&world-instance=w1';
    },
    loadCaptionsPref() {
      return opts.captionsPref !== undefined ? opts.captionsPref : true;
    },
    loadResolutionPref() {
      events.push(['core.loadResolutionPref']);
    },
    setupScript(cb, name) {
      events.push(['core.setupScript', cb, name]);
      if (name === 'youtube-native' && opts.hangYoutubeNative) {
        return new Promise(resolve => { ytNativeDeferred = resolve; });
      }
      return Promise.resolve(true);
    },
    inWorld() {
      return opts.inWorld !== undefined ? opts.inWorld : true;
    },
    async setupBrowserElement(url) {
      events.push(['core.setupBrowserElement', url]);
    },
    async setupJoinLeaveButton() {
      events.push(['core.setupJoinLeaveButton']);
      if (opts.failJoinButton) throw new Error('singers button failed');
    },
    shouldUsePlaylistPanel() {
      events.push(['core.shouldUsePlaylistPanel']);
      return opts.usePlaylistPanel !== undefined ? opts.usePlaylistPanel : true;
    },
    async setupPlaylistPanel() {
      events.push(['core.setupPlaylistPanel']);
    },
    watchModeOverride() {
      events.push(['core.watchModeOverride']);
    },
    readModeOverride() {
      events.push(['core.readModeOverride']);
      return opts.lateModeOverride || null;
    },
    async switchMode(m) {
      events.push(['core.switchMode', m]);
    },
    retryModeOverride() {
      events.push(['core.retryModeOverride']);
      return opts.failRetryMode ? Promise.reject(new Error('retry fail')) : Promise.resolve();
    }
  };

  class FakeBasePlayer {
    constructor(script) {
      this.currentScript = script;
      events.push(['BasePlayer.ctor', script && script.src]);
    }
    async init() {
      events.push(['BasePlayer.init']);
      if (opts.initError) throw opts.initError;
      this.core = fakeCore;
    }
  }

  const win = {
    user: { id: 'u1', name: 'Alice Smith' },
    addEventListener(type, fn) {
      events.push(['win.addEventListener', type]);
      (winListeners[type] = winListeners[type] || []).push(fn);
    }
  };

  const banterScene = {
    unityLoaded: opts.unityLoaded !== undefined ? opts.unityLoaded : true,
    On(ev, fn) {
      events.push(['scene.On', ev]);
      (sceneListeners[ev] = sceneListeners[ev] || []).push(fn);
    }
  };

  const makeBS = () => {
    const getInst = () => {
      if (opts.bsThrows) throw new Error('BS broken');
      return banterScene;
    };
    return opts.legacyBS
      ? { BanterScene: { GetInstance: getInst } }
      : { Scene: { GetInstance: getInst } };
  };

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
        appendedScripts.push(el);
        events.push(['script.append', el.attrs.src]);
        if (opts.onScriptAppend) opts.onScriptAppend(el, sandbox, FakeBasePlayer);
        return el;
      }
    }
  };

  const sandbox = {
    window: win,
    document: doc,
    URL,
    Date: FakeDate,
    Commands: { SET_INSTANCE_MODE: 'set-instance-mode' },
    console: {
      log: (...a) => logs.push(a.map(String).join(' ')),
      warn: (...a) => warns.push(a.map(String).join(' ')),
      error: (...a) => errors.push(a.map(x => x instanceof Error ? x.message : String(x)).join(' '))
    },
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    Promise,
    String,
    encodeURIComponent
  };

  if (!opts.noBSAtStart) {
    sandbox.BS = win.BS = makeBS();
  }
  if (!opts.noBasePlayerAtStart) {
    sandbox.BasePlayer = FakeBasePlayer;
  }

  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'playlist-player.js' });

  return {
    win,
    sandbox,
    fakeCore,
    FakeBasePlayer,
    events,
    logs,
    warns,
    errors,
    appendedScripts,
    installBSAndFireLoaded() {
      sandbox.BS = win.BS = makeBS();
      (winListeners['bs-loaded'] || []).slice().forEach(fn => fn());
    },
    fireUnityLoaded() {
      (sceneListeners['unity-loaded'] || []).slice().forEach(fn => fn());
    },
    fireWsMessage: d => { if (wsMsgCb) wsMsgCb(d); },
    fireWsConnected: () => { if (wsConnectedCb) wsConnectedCb(); },
    resolveYtNative: () => { if (ytNativeDeferred) ytNativeDeferred(true); },
    activeTimerCount: () => timers.size,
    advance,
    flushMicrotasks,
    snapshot(extra = {}) {
      return JSON.parse(JSON.stringify({
        events,
        logs,
        warns,
        errors,
        activeTimers: timers.size,
        playerStarting: !!win.FireVPlayer.playerStarting,
        hasPlaylistInst: !!win.playlistPlayerInstance,
        hasKaraokeInst: !!win.karaokePlayerInstance,
        coreFlags: {
          defaultMode: fakeCore.defaultMode,
          modeOverride: fakeCore.modeOverride,
          isKaraoke: fakeCore.isKaraoke
        },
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

test('parity: waitForBanter (immediate, unity-loaded, bs-loaded, BS error, and exact 30s timeout boundary)', async () => {
  // 1) Immediate when BS.Scene unityLoaded=true
  await runBoth({ unityLoaded: true }, async env => {
    await env.win.FireVPlayer.waitForBanter('playlist');
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 2) Legacy BS.BanterScene with unityLoaded=false -> waits for unity-loaded event
  await runBoth({ legacyBS: true, unityLoaded: false }, async env => {
    let resolved = false;
    const p = env.win.FireVPlayer.waitForBanter('karaoke').then(() => { resolved = true; });
    await env.flushMicrotasks();
    const beforeEvent = resolved;
    assert.strictEqual(env.activeTimerCount(), 0, 'fallbackTimeout cleared as soon as BS scene is read');
    env.fireUnityLoaded();
    await p;
    return { beforeEvent, afterEvent: resolved };
  });

  // 3) No BS at start -> waits for bs-loaded, then unity-loaded
  await runBoth({ noBSAtStart: true, unityLoaded: false }, async env => {
    let resolved = false;
    const p = env.win.FireVPlayer.waitForBanter('playlist').then(() => { resolved = true; });
    await env.advance(5000);
    const beforeBs = resolved;
    env.installBSAndFireLoaded();
    await env.flushMicrotasks();
    const afterBsBeforeUnity = resolved;
    env.fireUnityLoaded();
    await p;
    return { beforeBs, afterBsBeforeUnity, afterUnity: resolved };
  });

  // 4) Exact 30000ms timeout boundary (29999ms not resolved, 30000ms resolves and warns)
  const { builtExtra } = await runBoth({ noBSAtStart: true }, async env => {
    let resolved = false;
    env.win.FireVPlayer.waitForBanter('playlist').then(() => { resolved = true; });
    await env.advance(29999);
    const at29999 = resolved;
    await env.advance(1);
    const at30000 = resolved;
    return { at29999, at30000 };
  });
  assert.strictEqual(builtExtra.at29999, false);
  assert.strictEqual(builtExtra.at30000, true);

  // 5) BS.Scene.GetInstance throws -> logs error, clears timeout, resolves immediately
  await runBoth({ bsThrows: true }, async env => {
    await env.win.FireVPlayer.waitForBanter('playlist');
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

test('parity: playlist & karaoke startup, BasePlayer loading, mode overrides, URL params, and concurrency guard', async () => {
  // 1) Playlist mode with dynamic BasePlayer load, admin karaoke override, late override switch, retryModeOverride
  await runBoth({
    noBasePlayerAtStart: true,
    modeOverride: 'karaoke',
    lateModeOverride: 'playlist',
    modeStateRead: false,
    failRetryMode: true,
    failJoinButton: true,
    allowUntrusted: true,
    allowMature: true,
    legacyInstance: 'old-room',
    resetAfter: '30m',
    screenDebug: 'true',
    spatialToasts: 'false',
    hostUrl: 'localhost:3000',
    onScriptAppend(el, sb, FakeBP) {
      sb.BasePlayer = FakeBP;
      el.listeners.load.fn();
    }
  }, async env => {
    const inst = await env.win.FireVPlayer.startPlaylistPlayer({ src: 'https://vidya.firer.at/playlist.js' });
    await inst.ready;
    env.fireWsMessage('{"path":"ping"}');
    // Second start while running is blocked and warns
    const second = await env.win.FireVPlayer.startKaraokePlayer({ src: 'https://vidya.firer.at/karaoke.js' });
    return { gotInst: !!inst, secondUndef: second === undefined };
  });

  // 2) Karaoke mode with instanceRoomUnknown, localhost fallback vs https, no playlist panel, unknown mode fallback
  await runBoth({
    instanceRoomUnknown: true,
    usePlaylistPanel: false,
    hostUrl: 'vidya.firer.at',
    onScriptAppend(el) { el.listeners.load.fn(); }
  }, async env => {
    const inst = await env.win.FireVPlayer.startKaraokePlayer({ src: 'https://vidya.firer.at/karaoke.js' });
    await inst.ready;
    return { gotInst: !!inst };
  });

  // 3) Failed BasePlayer script load resets playerStarting so a retry succeeds
  await runBoth({
    noBasePlayerAtStart: true,
    onScriptAppend(el, sb, FakeBP) {
      if (el.attrs.src.includes('1700000000000')) {
        el.listeners.error.fn();
      } else {
        sb.BasePlayer = FakeBP;
        el.listeners.load.fn();
      }
    }
  }, async env => {
    const first = await env.win.FireVPlayer.startPlayer({ src: 'https://vidya.firer.at/playlist.js' }, 'weird');
    await env.advance(10);
    const second = await env.win.FireVPlayer.startPlayer({ src: 'https://vidya.firer.at/playlist.js' }, 'playlist');
    await second.ready;
    return { firstUndef: first === undefined, secondOk: !!second };
  });

  // 4) Script loads but leaves BasePlayer undefined -> logs error and returns undefined
  await runBoth({
    noBasePlayerAtStart: true,
    onScriptAppend(el) { el.listeners.load.fn(); }
  }, async env => {
    const res = await env.win.FireVPlayer.startPlaylistPlayer({ src: 'https://vidya.firer.at/playlist.js' });
    return { resUndef: res === undefined };
  });
});

test('parity: youtube-native exact 20s timeout boundary, fast cleanup, non-world skip, and init errors/cancellation', async () => {
  // 1) youtube-native hangs -> waits until exact 20000ms (19999ms still waiting, 20000ms calls setupBrowserElement)
  const { builtExtra } = await runBoth({
    youtubeNative: 'TRUE',
    inWorld: true,
    hangYoutubeNative: true
  }, async env => {
    const inst = await env.win.FireVPlayer.startPlaylistPlayer({ src: 'https://vidya.firer.at/playlist.js' });
    await env.advance(19999);
    const hasScreenAt19999 = env.events.some(e => e[0] === 'core.setupBrowserElement');
    await env.advance(1);
    const hasScreenAt20000 = env.events.some(e => e[0] === 'core.setupBrowserElement');
    env.resolveYtNative();
    await inst.ready;
    return { hasScreenAt19999, hasScreenAt20000 };
  });
  assert.strictEqual(builtExtra.hasScreenAt19999, false);
  assert.strictEqual(builtExtra.hasScreenAt20000, true);

  // 2) youtube-native finishes fast -> clears 20s timer immediately (0 active timers)
  await runBoth({ youtubeNative: 'true', inWorld: true }, async env => {
    const inst = await env.win.FireVPlayer.startPlaylistPlayer({ src: 'https://vidya.firer.at/playlist.js' });
    await inst.ready;
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 3) youtube-native skipped when inWorld() is false
  await runBoth({ youtubeNative: 'true', inWorld: false }, async env => {
    const inst = await env.win.FireVPlayer.startPlaylistPlayer({ src: 'https://vidya.firer.at/playlist.js' });
    await inst.ready;
    assert.ok(!env.events.some(e => e[0] === 'core.setupScript' && e[2] === 'youtube-native'));
  });

  // 4) Cancelled init vs real init error
  await runBoth({ initError: Object.assign(new Error('cancelled'), { cancelled: true }) }, async env => {
    const inst = await env.win.FireVPlayer.startPlaylistPlayer({ src: 'https://vidya.firer.at/playlist.js' });
    await inst.ready;
  });

  await runBoth({ initError: new Error('core crashed') }, async env => {
    const inst = await env.win.FireVPlayer.startKaraokePlayer({ src: 'https://vidya.firer.at/karaoke.js' });
    await inst.ready;
  });
});
