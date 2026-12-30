'use strict';
// Side-by-side behavioral parity tests: runs the ORIGINAL public/native-video.js
// (test/fixtures/native-video.orig.txt) and the TypeScript build (public/native-video.js)
// against identical deterministic fakes for the BS SDK, Core, YouTube resolver, PageVideo
// browser bridge, DOM video element, timers, and clocks, and asserts exact parity across
// events, component properties and order, messages, objects, logs, fields, and cleanup.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = readSource(path.join(ROOT, 'test', 'fixtures', 'native-video.orig.txt'));
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_NATIVE_VIDEO_PATH || path.join(ROOT, 'public', 'native-video.js'),
  'utf8'
);
const COMMANDS_SRC = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
const MEDIA_SRC = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');

function roundNum(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return n;
  return Math.abs(n) < 1e-12 ? 0 : Number(n.toFixed(6));
}

function cleanVal(v, seen = new WeakSet()) {
  if (v == null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return roundNum(v);
  if (v instanceof String) return String(v);
  if (v instanceof Set) return Array.from(v, item => cleanVal(item, seen));
  if (v instanceof Map) return Array.from(v.entries(), ([k, val]) => [cleanVal(k, seen), cleanVal(val, seen)]);
  if (Array.isArray(v)) return Array.from(v, item => cleanVal(item, seen));
  if (typeof v === 'object') {
    if (seen.has(v)) return '[Circular]';
    seen.add(v);
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (typeof v[k] === 'function') continue;
      if (k === 'core' || k === 'ready' || k === '_handlers' || k === '_props' || k === '_propResponder') continue;
      out[k] = cleanVal(v[k], seen);
    }
    return out;
  }
  return String(v);
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function awaitSettled(promise, label = 'promise') {
  let settled = false;
  let value;
  let error;
  let rejected = false;
  promise.then(
    v => { settled = true; value = v; },
    e => { settled = true; rejected = true; error = e; }
  );
  for (let i = 0; i < 30 && !settled; i++) {
    await new Promise(r => setImmediate(r));
  }
  if (!settled) throw new assert.AssertionError({ message: `${label} did not settle` });
  if (rejected) throw error;
  return value;
}

function createEnv(nativeSrc, opts = {}) {
  let perfNow = opts.startPerf !== undefined ? opts.startPerf : 10000;
  let dateNow = opts.startDate !== undefined ? opts.startDate : 1700000000000;
  let nextTimerId = 1;
  const timers = new Map();

  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: perfNow + delay, interval: null });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };
  const setIntervalFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const step = Math.max(1, Number(ms) || 1);
    timers.set(id, { id, fn, at: perfNow + step, interval: step });
    return id;
  };
  const clearIntervalFake = id => { timers.delete(id); };

  const flushMicrotasks = async (rounds = 6) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };

  const advanceClock = ms => {
    perfNow += ms;
    dateNow += ms;
  };

  const tick = async ms => {
    const end = perfNow + ms;
    await flushMicrotasks(3);
    let steps = 0;
    while (true) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= end && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      if (++steps > 20000) throw new Error('fake timer tick exceeded 20000 steps');
      const delta = earliest.at - perfNow;
      if (delta > 0) {
        perfNow += delta;
        dateNow += delta;
      }
      if (earliest.interval != null) earliest.at = perfNow + earliest.interval;
      else timers.delete(earliest.id);
      earliest.fn();
      await flushMicrotasks(3);
    }
    if (end > perfNow) {
      const rem = end - perfNow;
      perfNow += rem;
      dateNow += rem;
    }
    await flushMicrotasks(3);
  };

  const RealDate = Date;
  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new RealDate(dateNow).toString();
    if (args.length === 0) return new RealDate(dateNow);
    return new RealDate(...args);
  }
  FakeDate.now = () => dateNow;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  FakeDate.prototype = RealDate.prototype;

  const fakePerformance = { now: () => perfNow };

  // Recorded traces
  const events = [];
  const logs = [];
  const sentMessages = [];
  const coreCalls = [];
  const toasts = [];
  const toBrowserCalls = [];
  const videoElements = [];
  const gameObjects = [];
  const videoPlayers = [];
  const browsers = [];
  const uiPanels = [];

  const fakeConsole = {
    log: (...a) => logs.push(['log', a.map(String).join(' ')]),
    info: (...a) => logs.push(['info', a.map(String).join(' ')]),
    warn: (...a) => logs.push(['warn', a.map(String).join(' ')]),
    error: (...a) => logs.push(['error', a.map(x => (x && x.message ? x.message : String(x))).join(' ')])
  };

  // Fake DOM document for checkSize()
  const fakeDocument = opts.noDocument ? undefined : {
    createElement(tag) {
      const idx = videoElements.length + 1;
      const el = {
        __id: idx,
        tagName: tag.toUpperCase(),
        _src: '',
        preload: '',
        muted: false,
        videoWidth: 0,
        videoHeight: 0,
        onloadedmetadata: null,
        onerror: null,
        get src() { return this._src; },
        set src(v) { this._src = String(v); events.push(['videoEl.src', idx, this._src]); },
        removeAttribute(attr) {
          if (attr === 'src') this._src = '';
          events.push(['videoEl.removeAttribute', idx, attr]);
        },
        load() { events.push(['videoEl.load', idx]); }
      };
      videoElements.push(el);
      events.push(['document.createElement', tag, idx]);
      return el;
    }
  };

  // Fake BS SDK
  class Vector2 { constructor(x, y) { this.x = x; this.y = y; } }
  class Vector3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Vector4 { constructor(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } }

  const makeUiElement = (panelId, kind) => {
    let textVal = undefined;
    return {
      __kind: kind,
      get text() { return textVal; },
      set text(v) { textVal = v; events.push(['ui.text', panelId, kind, v]); },
      SetStyles(styles) { events.push(['ui.SetStyles', panelId, kind, cleanVal(styles)]); }
    };
  };

  class FakeUI {
    constructor(res, screenSpace) {
      this.__id = uiPanels.length + 1;
      this.res = res;
      this.screenSpace = screenSpace;
      this.labels = [];
      uiPanels.push(this);
      events.push(['BS.UI.new', this.__id, cleanVal(res), screenSpace]);
    }
    SetBackgroundColor(c) {
      events.push(['ui.SetBackgroundColor', this.__id, cleanVal(c)]);
    }
    async CreateVisualElement() {
      if (opts.throwUi) throw new Error('UI failed');
      const el = makeUiElement(this.__id, 'root');
      events.push(['ui.CreateVisualElement', this.__id]);
      this.root = el;
      return el;
    }
    async CreateLabel(initial, parent) {
      if (opts.gateUiLabel) await opts.gateUiLabel(this.__id, this.labels.length);
      const kind = `label#${this.labels.length + 1}`;
      const el = makeUiElement(this.__id, kind);
      this.labels.push(el);
      events.push(['ui.CreateLabel', this.__id, kind, initial === undefined ? null : initial, parent && parent.__kind]);
      return el;
    }
  }

  const propNames = opts.noPropertyNames ? undefined : Object.assign(
    { time: 'PN.time', isPlaying: 'PN.isPlaying', isPrepared: 'PN.isPrepared', duration: 'PN.duration' },
    opts.noFailureProp ? {} : { failure: 'PN.failure' }
  );

  const BS = {
    Vector2,
    Vector3,
    Vector4
  };
  if (opts.legacySdk) {
    if (!opts.noVideoPlayer) BS.BanterVideoPlayer = function BanterVideoPlayer(...args) { this.__type = 'BanterVideoPlayer'; this.args = args; };
    if (!opts.noBrowser) BS.BanterBrowser = function BanterBrowser(...args) { this.__type = 'BanterBrowser'; this.args = args; };
    if (!opts.noUI) BS.BanterUI = FakeUI;
    if (propNames) BS.PropertyName = propNames;
  } else {
    if (!opts.noVideoPlayer) BS.VideoPlayer = function VideoPlayer(settings) { this.__type = 'VideoPlayer'; this.settings = settings; };
    if (!opts.noBrowser) BS.Browser = function Browser(settings) { this.__type = 'Browser'; this.settings = settings; };
    if (!opts.noUI) BS.UI = FakeUI;
    if (propNames) BS.PN = propNames;
  }

  let nextGoId = 1;
  function makeFakeGo(name, goOpts = {}) {
    const id = nextGoId++;
    const handlers = {};
    const go = {
      __id: id,
      name,
      destroyed: false,
      _handlers: handlers,
      On(ev, fn) {
        events.push(['go.On', id, name, ev]);
        (handlers[ev] = handlers[ev] || []).push(fn);
      },
      emit(ev, payload) {
        (handlers[ev] || []).slice().forEach(fn => fn(payload));
      },
      async AddComponent(comp) {
        events.push(['go.AddComponent', id, name, comp && comp.__type ? comp.__type : 'UI']);
        if (opts.gateUiAddComponent && comp instanceof FakeUI) await opts.gateUiAddComponent(go, comp);
        return comp;
      },
      SetLocalScale(vec) {
        events.push(['go.SetLocalScale', id, name, cleanVal(vec)]);
      }
    };
    if (!opts.noSetActive) {
      go.SetActive = on => { events.push(['go.SetActive', id, name, on]); };
    }
    gameObjects.push(go);
    return go;
  }

  function makeFakeVideoPlayer(settings, oldArgs) {
    const id = videoPlayers.length + 1;
    let timeVal = 0;
    let volVal = settings ? settings.volume : oldArgs[1];
    const vp = {
      __id: id,
      unityId: opts.vpUnityId !== undefined ? opts.vpUnityId : `vp-${id}`,
      failure: opts.initialFailure,
      isPlaying: false,
      isPrepared: false,
      duration: 0,
      _props: {
        'PN.isPlaying': false,
        'PN.isPrepared': false,
        'PN.duration': 0,
        'PN.failure': opts.initialFailure
      },
      _propResponder: opts.propResponder || null,
      get time() { return timeVal; },
      set time(v) {
        timeVal = v;
        events.push(['vp.setTime', id, roundNum(v)]);
      },
      _setTimeRaw(v) { timeVal = v; },
      get volume() { return volVal; },
      set volume(v) {
        volVal = v;
        events.push(['vp.setVolume', id, roundNum(v)]);
      },
      PlayToggle() {
        events.push(['vp.PlayToggle', id]);
      },
      WatchProperties(props) {
        events.push(['vp.WatchProperties', id, cleanVal(props)]);
      }
    };
    if (!opts.noGetProperty) {
      vp.GetProperty = prop => {
        if (vp._propResponder) return vp._propResponder(prop, vp);
        return Promise.resolve(vp._props[prop]);
      };
    }
    videoPlayers.push(vp);
    return vp;
  }

  function makeFakeBrowser(settings, oldArgs) {
    const id = browsers.length + 1;
    let pageW = settings ? settings.pageWidth : oldArgs[3];
    let pageH = settings ? settings.pageHeight : oldArgs[4];
    let rolloff = opts.noRolloffProp ? undefined : -1;
    const comp = {
      __id: id,
      unityId: opts.browserUnityId !== undefined ? opts.browserUnityId : `br-${id}`,
      url: settings ? settings.url : oldArgs[0],
      actions: [],
      get pageWidth() { return pageW; },
      set pageWidth(v) { pageW = v; events.push(['browser.pageWidth', id, v]); },
      get pageHeight() { return pageH; },
      set pageHeight(v) { pageH = v; events.push(['browser.pageHeight', id, v]); },
      RunActions(json) {
        const parsed = JSON.parse(json);
        comp.actions.push(parsed);
        events.push(['browser.RunActions', id, parsed]);
        if (opts.throwRunActions) throw new Error('RunActions failed');
      }
    };
    if (!opts.noRolloffProp) {
      Object.defineProperty(comp, 'rolloffMode', {
        enumerable: true,
        configurable: true,
        get() { return rolloff; },
        set(v) { rolloff = v; events.push(['browser.rolloffMode', id, v]); }
      });
    }
    browsers.push(comp);
    return comp;
  }

  // Fake YouTube resolver
  const ytResolveCalls = [];
  const ytSeenCalls = [];
  let ytResolveHandler = opts.ytResolve || (async () => ({
    ok: true,
    n: 1,
    url: 'https://server.test/yt-hls/master.m3u8?k=abc',
    m: 'packed-m-1',
    height: 720,
    cues: [],
    capsLate: false,
    audioTracks: [{ id: 'en', name: 'English', original: true }],
    audio: 'en',
    captionTracks: [{ id: '.en', name: 'English' }],
    caption: '.en'
  }));
  let ytSeenHandler = opts.ytSeen || (async () => ({ seen: true, mismatch: false, client: 4, bound: 4 }));

  const fakeYtResolver = {
    resolve(id, maxHeight, deadline, choice) {
      ytResolveCalls.push([id, maxHeight, roundNum(deadline), cleanVal(choice)]);
      events.push(['ytResolver.resolve', id, maxHeight, roundNum(deadline), cleanVal(choice)]);
      return ytResolveHandler(id, maxHeight, deadline, choice);
    },
    seen(m) {
      ytSeenCalls.push(m);
      events.push(['ytResolver.seen', m]);
      return ytSeenHandler(m);
    }
  };

  // Scene objects (for findHome)
  const sceneObjects = opts.sceneObjects ? Object.assign({}, opts.sceneObjects) : {};

  // Fake Core
  let sendMessageResult = opts.sendMessageResult !== undefined ? opts.sendMessageResult : true;
  let dropQualityResult = opts.dropQualityResult !== undefined ? opts.dropQualityResult : true;
  let pageSize = opts.pageSize ? opts.pageSize.slice() : [1280, 720];
  let currentNoticeText = opts.noticeText || '';
  let standaloneFlag = !!opts.standalone;
  let soundTrialValue = opts.soundTrial !== undefined ? (opts.soundTrial ? Object.assign({}, opts.soundTrial) : opts.soundTrial) : null;
  let trackChoiceValue = opts.trackChoice ? Object.assign({}, opts.trackChoice) : {};

  const core = {
    params: Object.assign({
      volume: 60,
      mute: 'false',
      'native-screen-size': '',
      'mip-maps': 1
    }, opts.params || {}),
    tempVolume: opts.tempVolume !== undefined ? opts.tempVolume : 60,
    autoSync: !!opts.autoSync,
    captions: opts.captions !== undefined ? opts.captions : true,
    isKaraoke: !!opts.isKaraoke,
    countdownUntil: opts.countdownUntil || 0,
    nativeSeekLead: opts.nativeSeekLead || 0,
    player: opts.player !== undefined ? (opts.player ? JSON.parse(JSON.stringify(opts.player)) : opts.player) : {
      playlist: [{ link: 'https://files.test/clip.mp4', title: 'Test Clip', duration: 0 }],
      currentTrack: 0,
      paused: false,
      currentTime: 0,
      lastStartTime: dateNow / 1000
    },
    previewVideo: opts.previewVideo ? JSON.parse(JSON.stringify(opts.previewVideo)) : null,
    nativeScreen: null,
    playlistPanel: opts.noPanel ? null : {
      renderSoon() { coreCalls.push(['playlistPanel.renderSoon']); }
    },
    ytResolver: opts.noYtResolverProp ? null : fakeYtResolver,
    ytCapsCarry: opts.ytCapsCarry ? Object.assign({}, opts.ytCapsCarry) : null,
    ytSoundNoticed: opts.ytSoundNoticed ? new Map(opts.ytSoundNoticed) : undefined,
    ytAudioPlayed: opts.ytAudioPlayed ? new Map(opts.ytAudioPlayed) : undefined,

    inWorld() { return opts.inWorld !== false; },
    modernSdk() { return !opts.legacySdk; },
    banterScene() {
      if (opts.throwScene) throw new Error('scene unavailable');
      return opts.noScene ? null : { objects: sceneObjects };
    },
    screenTransform() {
      return {
        position: new Vector3(1, 2, 3),
        rotation: new Vector3(0, 90, 0),
        scale: new Vector3(2, 2, 1)
      };
    },
    screenPageSize() { return pageSize.slice(); },
    async makeObject(name, moOpts = {}) {
      events.push(['core.makeObject', name, moOpts.parent ? moOpts.parent.name : null, cleanVal(moOpts.position), cleanVal(moOpts.rotation), cleanVal(moOpts.scale), moOpts.layer === undefined ? null : moOpts.layer]);
      if (opts.gateMakeObject) await opts.gateMakeObject(name, moOpts);
      if (opts.throwMakeObject) throw new Error('makeObject failed');
      return makeFakeGo(name, moOpts);
    },
    destroyObject(go) {
      if (go) go.destroyed = true;
      events.push(['core.destroyObject', go ? go.__id : null, go ? go.name : null]);
    },
    forgetObjects(list) {
      events.push(['core.forgetObjects', list.map(o => (o ? [o.__id, o.name] : null))]);
    },
    bsComponent(name, settings, oldName, oldArgs) {
      events.push(['core.bsComponent', name, cleanVal(settings), oldName, cleanVal(oldArgs)]);
      if (name === 'VideoPlayer') return makeFakeVideoPlayer(settings, oldArgs);
      if (name === 'Browser') return makeFakeBrowser(settings, oldArgs);
      return { __type: name, settings, oldName, oldArgs };
    },
    async addComponent(go, comp) {
      const label = comp && comp.__type ? comp.__type : (comp && comp.url ? 'Browser' : 'VideoPlayer');
      events.push(['core.addComponent', go.__id, go.name, label]);
      if (opts.gateAddComponent) await opts.gateAddComponent(go, label, comp);
      return comp;
    },
    sendMessage(msg) {
      sentMessages.push(cleanVal(msg));
      events.push(['core.sendMessage', cleanVal(msg), sendMessageResult]);
      return sendMessageResult;
    },
    showToast(text, dur) {
      toasts.push([String(text), dur === undefined ? null : dur]);
      events.push(['core.showToast', String(text), dur === undefined ? null : dur]);
    },
    syncSecondScreens() {
      coreCalls.push(['syncSecondScreens']);
      events.push(['core.syncSecondScreens']);
    },
    applyAudio(force) {
      coreCalls.push(['applyAudio', !!force]);
      events.push(['core.applyAudio', !!force]);
    },
    youtubeMaxHeight() { return opts.maxHeight || 720; },
    youtubeResolver() { return fakeYtResolver; },
    dropYouTubeQuality(height) {
      coreCalls.push(['dropYouTubeQuality', height]);
      events.push(['core.dropYouTubeQuality', height, dropQualityResult]);
      return dropQualityResult;
    },
    setYouTubeCaptions(trackId, retry, carried) {
      coreCalls.push(['setYouTubeCaptions', trackId, !!retry, !!carried]);
      events.push(['core.setYouTubeCaptions', trackId, !!retry, !!carried]);
    },
    chooseYouTubeTrack(id, kind, trackId) {
      coreCalls.push(['chooseYouTubeTrack', id, kind, trackId]);
      events.push(['core.chooseYouTubeTrack', id, kind, trackId]);
    }
  };

  if (!opts.noPlayFileInBrowser) {
    core.playFileInBrowser = (link, why, reason) => {
      toBrowserCalls.push([link, why === undefined ? null : why, reason === undefined ? null : reason]);
      events.push(['core.playFileInBrowser', link, why === undefined ? null : why, reason === undefined ? null : reason]);
    };
  }
  if (!opts.oldCore) {
    core.youtubeSoundTrial = id => {
      coreCalls.push(['youtubeSoundTrial', id]);
      return soundTrialValue;
    };
    core.youtubeTrackChoice = id => {
      coreCalls.push(['youtubeTrackChoice', id]);
      return Object.assign({}, trackChoiceValue);
    };
    core.youtubeSoundSettled = (id, ok, trial) => {
      coreCalls.push(['youtubeSoundSettled', id, !!ok, cleanVal(trial)]);
      events.push(['core.youtubeSoundSettled', id, !!ok, cleanVal(trial)]);
    };
    core.youtubeNativePlayed = () => {
      coreCalls.push(['youtubeNativePlayed']);
      events.push(['core.youtubeNativePlayed']);
    };
    core.rebuildNativeScreen = (audioOnce, observed) => {
      coreCalls.push(['rebuildNativeScreen', audioOnce === undefined ? null : audioOnce, !!observed]);
      events.push(['core.rebuildNativeScreen', audioOnce === undefined ? null : audioOnce, !!observed]);
    };
    core.isStandaloneDevice = () => standaloneFlag;
    core.currentNotice = () => currentNoticeText;
    core.notifyListeners = msg => {
      coreCalls.push(['notifyListeners', cleanVal(msg)]);
      events.push(['core.notifyListeners', cleanVal(msg)]);
    };
  }

  const sandbox = {
    window: {},
    document: fakeDocument,
    console: fakeConsole,
    performance: fakePerformance,
    Date: FakeDate,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: clearIntervalFake,
    URL,
    URLSearchParams,
    Math,
    JSON,
    Promise,
    Map,
    Set,
    BS,
    LAYER_UI: opts.layerUi !== undefined ? opts.layerUi : 5,
    SCREEN_PIXELS_PER_M: opts.pixelsPerM !== undefined ? opts.pixelsPerM : 1300,
    SCREEN_WIDTH_M: opts.screenWidthM !== undefined ? opts.screenWidthM : 1
  };
  vm.createContext(sandbox);
  vm.runInContext(COMMANDS_SRC, sandbox, { filename: 'commands.js' });
  if (!opts.noMediaSources) {
    vm.runInContext(MEDIA_SRC, sandbox, { filename: 'media-sources.js' });
  }
  vm.runInContext(nativeSrc, sandbox, { filename: 'native-video.js' });

  const FireNativeScreen = vm.runInContext('FireNativeScreen', sandbox);
  const Commands = vm.runInContext('Commands', sandbox);
  const MediaSources = opts.noMediaSources ? undefined : vm.runInContext('MediaSources', sandbox);

  let activeScreen = null;
  function makeScreen(link, screenOpts) {
    const s = new FireNativeScreen(core, link, screenOpts);
    core.nativeScreen = s;
    activeScreen = s;
    return s;
  }

  function snapshot() {
    return {
      events: cleanVal(events),
      logs: cleanVal(logs),
      sentMessages: cleanVal(sentMessages),
      coreCalls: cleanVal(coreCalls),
      toasts: cleanVal(toasts),
      toBrowserCalls: cleanVal(toBrowserCalls),
      screenFields: activeScreen ? cleanVal(activeScreen) : null,
      coreState: cleanVal({
        autoSync: core.autoSync,
        nativeSeekLead: core.nativeSeekLead,
        ytCapsCarry: core.ytCapsCarry,
        ytSoundNoticed: core.ytSoundNoticed,
        ytAudioPlayed: core.ytAudioPlayed
      }),
      remainingTimers: Array.from(timers.values())
        .map(t => ({ at: roundNum(t.at), interval: t.interval }))
        .sort((a, b) => a.at - b.at || (a.interval || 0) - (b.interval || 0))
    };
  }

  return {
    sandbox,
    FireNativeScreen,
    Commands,
    MediaSources,
    BS,
    core,
    fakeYtResolver,
    makeScreen,
    events,
    logs,
    sentMessages,
    coreCalls,
    toasts,
    toBrowserCalls,
    videoElements,
    gameObjects,
    videoPlayers,
    browsers,
    uiPanels,
    ytResolveCalls,
    ytSeenCalls,
    setYtResolve(fn) { ytResolveHandler = fn; },
    setYtSeen(fn) { ytSeenHandler = fn; },
    setSendMessageResult(v) { sendMessageResult = v; },
    setDropQualityResult(v) { dropQualityResult = v; },
    setPageSize(w, h) { pageSize = [w, h]; },
    setNoticeText(t) { currentNoticeText = t; },
    setStandalone(v) { standaloneFlag = !!v; },
    setSoundTrial(v) { soundTrialValue = v; },
    setTrackChoice(v) { trackChoiceValue = v; },
    activeTimerCount() { return timers.size; },
    nowPerf() { return perfNow; },
    nowDate() { return dateNow; },
    advanceClock,
    tick,
    flushMicrotasks,
    snapshot,
    cleanup() { timers.clear(); }
  };
}

async function runParity(optsOrFn, maybeFn) {
  const opts = maybeFn === undefined ? {} : optsOrFn;
  const fn = maybeFn === undefined ? optsOrFn : maybeFn;
  const runOne = async src => {
    const resolvedOpts = typeof opts === 'function' ? opts() : opts;
    const env = createEnv(src, resolvedOpts);
    try {
      await fn(env);
      return env.snapshot();
    } finally {
      env.cleanup();
    }
  };
  const origSnap = await runOne(ORIG_SRC);
  const builtSnap = await runOne(BUILT_SRC);
  assert.deepStrictEqual(builtSnap, origSnap);
  return builtSnap;
}

// =========================================================================
// 1. Setup for file, WebM, YouTube, Tubi stream, live stream, Bilibili page,
//    HOME_NAME present/missing, legacy SDK, and setup error fallbacks
// =========================================================================
test('parity: setup for file, WebM, YouTube, Tubi stream, live stream, Bilibili page, HOME_NAME, and setup errors', async () => {
  // 1a) Direct file with HOME_NAME present (mixed case + whitespace) and custom native-screen-size
  await runParity({
    sceneObjects: {
      other: { name: 'RoomFloor' },
      home: { name: '  Fire-V-Player World Video  ' }
    },
    params: { 'native-screen-size': '2.4 1.35', volume: 75, mute: 'false' },
    tempVolume: 75
  }, async env => {
    const s = env.makeScreen('https://files.test/movie.mp4');
    await awaitSettled(s.ready, 'file setup');
    assert.strictEqual(env.videoPlayers.length, 1);
    assert.strictEqual(env.videoPlayers[0].volume, 0.75);
    assert.deepStrictEqual(Array.from(s.size()), [2.4, 1.35]);
    assert.ok(env.logs.some(([, m]) => m.includes("world's video home")));
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 1b) Direct file with HOME_NAME missing, invalid size fallback to DEFAULT_SIZE, scene throwing
  await runParity({
    throwScene: true,
    params: { 'native-screen-size': '2 0', volume: 40, mute: true },
    tempVolume: NaN
  }, async env => {
    const s = env.makeScreen('https://files.test/clip.mp4');
    await awaitSettled(s.ready, 'file setup missing home');
    assert.deepStrictEqual(Array.from(s.size()), [1, 0.5625]);
    assert.strictEqual(env.videoPlayers[0].volume, 0);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 1c) WebM (10s deadline) vs query-only .webm (20s deadline), plus Tubi HLS stream & live stream (15 duration tries)
  await runParity({}, async env => {
    // WebM prepare timeout at exactly 10000ms vs 10001ms
    const webm = env.makeScreen('https://files.test/video.webm?v=1');
    await awaitSettled(webm.ready, 'webm setup');
    await env.tick(10000);
    assert.strictEqual(env.toBrowserCalls.length, 0, 'WebM does not time out at exact 10000ms');
    await env.tick(1000); // poll at 11000ms (> 10000ms)
    assert.deepStrictEqual(env.toBrowserCalls, [['https://files.test/video.webm?v=1', 'not loaded in time', null]]);
    webm.destroy();

    // Non-WebM whose query ends in .webm gets full 20000ms deadline
    env.toBrowserCalls.length = 0;
    const mp4q = env.makeScreen('https://files.test/video.mp4?ref=fake.webm');
    await awaitSettled(mp4q.ready, 'mp4 query webm');
    await env.tick(11000);
    assert.strictEqual(env.toBrowserCalls.length, 0, 'query .webm must not trigger 10s WebM timeout');
    await env.tick(10000); // 21000ms (> 20000ms)
    assert.strictEqual(env.toBrowserCalls.length, 1);
    mp4q.destroy();

    // Tubi direct stream & live stream (prepared with duration 0 -> stops asking duration after DURATION_TRIES = 15)
    let durationGets = 0;
    const live = env.makeScreen('https://cdn.tubi.test/live/master.m3u8');
    await awaitSettled(live.ready, 'tubi/live setup');
    const vp = env.videoPlayers[env.videoPlayers.length - 1];
    vp._propResponder = prop => {
      if (prop === 'PN.duration') durationGets++;
      if (prop === 'PN.isPrepared') return Promise.resolve(true);
      if (prop === 'PN.isPlaying') return Promise.resolve(true);
      return Promise.resolve(0);
    };
    await env.tick(1000); // poll 1: becomes prepared (durationTries still 0 because !prepared when names built)
    assert.strictEqual(live.prepared, true);
    assert.strictEqual(live.durationTries, undefined);
    await env.tick(15000); // polls 2..16: asks duration 15 times (durationTries 1..15)
    assert.strictEqual(live.durationTries, 15);
    const getsAt15 = durationGets;
    await env.tick(5000); // polls 17..21: must NOT ask duration again
    assert.strictEqual(durationGets, getsAt15);
    live.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 1d) YouTube setup: lookup + tracks + cues + capsReady + panel render + startedAt preserved for deadline
  await runParity({
    maxHeight: 1080,
    player: { playlist: [{ link: 'https://www.youtube.com/watch?v=ytsetup0001', title: 'YT Song' }], currentTrack: 0, paused: false, lastStartTime: 1700000000 }
  }, async env => {
    env.setYtResolve(async () => {
      await new Promise(r => env.sandbox.setTimeout(r, 3000));
      return {
        ok: true,
        n: 7,
        url: 'https://server.test/yt-hls/master.m3u8?k=short',
        m: 'm-token-7',
        height: 1080,
        cues: [[1000, 2000, 'Hello']],
        capsLate: false,
        audioTracks: [{ id: 'en', name: 'English', original: true }, { id: 'es', name: 'Spanish' }],
        audio: 'en',
        captionTracks: [{ id: '.en', name: 'English' }],
        caption: '.en'
      };
    });
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytsetup0001');
    await env.tick(3000);
    await awaitSettled(s.ready, 'youtube setup');
    assert.strictEqual(s.height, 1080);
    assert.strictEqual(s.m, 'm-token-7');
    assert.strictEqual(s.lookupN, 7);
    assert.strictEqual(s.capsReady, true);
    // Deadline counts from original startedAt (3s already elapsed during lookup): 17s more = 20s total (still ok), +1s = 21s (times out!)
    await env.tick(16999);
    assert.strictEqual(env.toBrowserCalls.length, 0);
    await env.tick(1001);
    assert.strictEqual(env.toBrowserCalls.length, 1);
    assert.strictEqual(env.toBrowserCalls[0][1], 'not loaded in time');
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 1e) Bilibili page (BV id with part & av id): PageVideo lifecycle, resolution change, reload, blocked click2d, textureId
  await runParity({
    player: { playlist: [{ link: 'https://www.bilibili.com/video/BV1xx411c7mD?p=3', title: 'Bili Vid' }], currentTrack: 0, paused: false, lastStartTime: 1700000000 }
  }, async env => {
    const s = env.makeScreen('https://www.bilibili.com/video/BV1xx411c7mD?p=3');
    await awaitSettled(s.ready, 'bili setup');
    assert.strictEqual(env.browsers.length, 1);
    assert.strictEqual(env.browsers[0].url, 'https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&p=3&autoplay=0&danmaku=0&high_quality=1');
    assert.strictEqual(s.textureId(), null, 'null before prepared');

    const pageGo = env.gameObjects.find(g => g.name === 'FireVPlayer_ScreenPage');
    // Unrelated / malformed messages ignored
    pageGo.emit('browser-message', { detail: 'not-json' });
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'other', type: 'hello' }) });
    // First hello marks scriptIn = true
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'hello' }) });
    // State with dur > 0 but ready: false must NOT mark PageVideo prepared!
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: false, t: 5, dur: 120, paused: true, ended: false, seekN: 0, blocked: '' }) });
    await env.tick(1000);
    assert.strictEqual(s.prepared, false, 'PageVideo only prepares when ready: true');

    // Ready state + blocked autoplay triggers click2d once, then throttled for 4000ms
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 1.5, dur: 120, paused: true, ended: false, seekN: 0, blocked: 'NotAllowedError' }) });
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 1.5, dur: 120, paused: true, ended: false, seekN: 0, blocked: 'NotAllowedError' }) });
    await env.tick(1000);
    assert.strictEqual(s.prepared, true);
    assert.strictEqual(s.textureId(), 'asset_browser_br-1');

    // After 4001ms, blocked triggers another click2d
    env.advanceClock(3001);
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 1.5, dur: 120, paused: true, ended: false, seekN: 0, blocked: 'NotAllowedError' }) });

    // PageVideo PlayToggle, time seek echo suppression (< 1500ms), volume clamp, ended with seekN guard
    s.vp.PlayToggle(); // not playing -> setPlaying(true)
    s.vp.volume = 1.5; // clamped to 1
    s.vp.volume = -0.2; // clamped to 0
    s.vp.time = 30; // seekN becomes 1
    // Stale time report right after seek (far from 30 and within 1500ms) is ignored, stale seekN ended ignored!
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 2, dur: 120, paused: false, ended: true, seekN: 0, blocked: '' }) });
    assert.strictEqual(s.vp.time, 30);
    assert.strictEqual(s.vp.reported.ended, false);
    // Near-target report accepted
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 30.8, dur: 120, paused: false, ended: false, seekN: 1, blocked: '' }) });
    assert.strictEqual(s.vp.time, 30.8);

    // Resolution change updates pageWidth, pageHeight, SetLocalScale; same width is a no-op
    env.setPageSize(1920, 1080);
    s.applyResolution();
    s.applyResolution();

    // 'gone' clears scriptIn; second 'hello' (reload) calls onFresh -> requestSync(true)
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'gone' }) });
    assert.strictEqual(s.vp.scriptIn, false);
    await env.tick(2000); // re-injects BILIBILI_SCRIPT
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'hello' }) });

    // Ended with matching seekN marks endedAt on poll
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 120, dur: 120, paused: true, ended: true, seekN: 1, blocked: '' }) });
    await env.tick(1000);
    assert.ok(s.endedAt != null);
    s.destroy();

    // Bilibili av id URL format
    const av = env.makeScreen('https://www.bilibili.com/video/av170001');
    await awaitSettled(av.ready, 'bili av setup');
    assert.strictEqual(env.browsers[1].url, 'https://player.bilibili.com/player.html?aid=170001&p=1&autoplay=0&danmaku=0&high_quality=1');
    av.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 1f) Legacy SDK + no GetProperty + no playFileInBrowser + setup error cases
  await runParity({ legacySdk: true, noGetProperty: true, noPlayFileInBrowser: true, noSetActive: true }, async env => {
    const s = env.makeScreen('https://files.test/legacy.mp4');
    await awaitSettled(s.ready, 'legacy setup');
    const vp = env.videoPlayers[0];
    vp.isPrepared = 'true';
    vp.isPlaying = 1;
    vp.duration = 90;
    await env.tick(1000);
    assert.strictEqual(s.prepared, true);
    assert.strictEqual(s.playing(), true);
    assert.strictEqual(s.duration(), 90);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // Setup error: !inWorld(), missing BS.VideoPlayer, missing BS.Browser, makeObject rejects (with & without playFileInBrowser)
  for (const cfg of [
    { inWorld: false },
    { noVideoPlayer: true },
    { noBrowser: true, link: 'https://www.bilibili.com/video/BV1xx411c7mD' },
    { throwMakeObject: true },
    { throwMakeObject: true, noPlayFileInBrowser: true }
  ]) {
    await runParity(cfg, async env => {
      const s = env.makeScreen(cfg.link || 'https://files.test/err.mp4');
      await awaitSettled(s.ready, 'setup error');
      assert.strictEqual(s.wentToBrowser, true);
      assert.strictEqual(s.overlayDone, true);
      s.destroy();
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }
});

// =========================================================================
// 2. Destroyed / replaced / timed-out at EVERY await of setup (file, YT, Bili, overlay, captions)
// =========================================================================
test('parity: destroyed, warned, or timed out at every await of setup, YouTube lookup, Bilibili page, overlay, and captions', async () => {
  // 2a) File setup: destroy during makeObject, Plane, Material, VideoPlayer
  for (const stage of ['makeObject', 'Plane', 'Material', 'VideoPlayer']) {
    let release;
    await runParity(() => {
      const g = deferred();
      release = g.resolve;
      return {
        gateMakeObject: stage === 'makeObject' ? () => g.promise : null,
        gateAddComponent: stage !== 'makeObject' ? (go, label) => (label === stage ? g.promise : null) : null
      };
    }, async env => {
      const s = env.makeScreen('https://files.test/cancel.mp4');
      await env.flushMicrotasks();
      s.destroy();
      release();
      await awaitSettled(s.ready, `destroy at ${stage}`);
      assert.strictEqual(s.vp, null);
      assert.strictEqual(s.go, null);
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }

  // 2b) File setup: setupTimer expires during makeObject (warned=true) -> destroys go when makeObject resolves
  {
    let release;
    await runParity(() => {
      const g = deferred();
      release = g.resolve;
      return { gateMakeObject: () => g.promise };
    }, async env => {
      const s = env.makeScreen('https://files.test/hang.mp4');
      await env.tick(20000);
      assert.strictEqual(s.warned, true);
      assert.deepStrictEqual(env.toBrowserCalls, [['https://files.test/hang.mp4', 'setup failed', null]]);
      release();
      await awaitSettled(s.ready, 'warned during makeObject');
      assert.strictEqual(s.go, null);
      s.destroy();
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }

  // 2c) YouTube lookup: destroyed during resolve, setupTimer deadline during resolve, Promise.race timeout, failure reasons
  for (const mode of ['destroy', 'timeout', 'live', 'shorts', 'unplayable', 'passing']) {
    await runParity({
      soundTrial: mode === 'passing' ? { was: 'en', playing: 'en' } : null
    }, async env => {
      const g = deferred();
      env.setYtResolve(() => g.promise);
      const s = env.makeScreen('https://www.youtube.com/watch?v=ytgate00001');
      await env.flushMicrotasks();
      if (mode === 'destroy') {
        s.destroy();
        g.resolve({ ok: true, n: 1, url: 'https://x', m: 'm', height: 720 });
      } else if (mode === 'timeout') {
        await env.tick(20000);
        g.resolve({ ok: true, n: 1, url: 'https://x', m: 'm', height: 720 });
      } else if (mode === 'live') {
        g.resolve({ ok: false, live: true, reason: 'Live stream' });
      } else if (mode === 'shorts') {
        g.resolve({ ok: false, shorts: true, reason: 'Shorts' });
      } else if (mode === 'unplayable') {
        g.resolve({ ok: false, unplayable: true, reason: 'Private video' });
      } else if (mode === 'passing') {
        g.resolve({ ok: false, reason: 'Lookup timed out' });
      }
      await awaitSettled(s.ready, `yt ${mode}`);
      s.destroy();
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }

  // 2d) Bilibili setup: destroy during FireVPlayer_ScreenPage makeObject, destroy during Browser addComponent, warn during Browser addComponent
  for (const mode of ['destroy-page-go', 'destroy-browser', 'warn-browser']) {
    let release;
    await runParity(() => {
      const g = deferred();
      release = g.resolve;
      return {
        gateMakeObject: mode === 'destroy-page-go' ? name => (name === 'FireVPlayer_ScreenPage' ? g.promise : null) : null,
        gateAddComponent: mode !== 'destroy-page-go' ? (go, label) => (label === 'Browser' ? g.promise : null) : null
      };
    }, async env => {
      const s = env.makeScreen('https://www.bilibili.com/video/BV1xx411c7mD');
      await env.flushMicrotasks();
      if (mode === 'warn-browser') {
        await env.tick(20000);
      } else {
        s.destroy();
      }
      release();
      await awaitSettled(s.ready, `bili ${mode}`);
      assert.strictEqual(s.vp || null, null);
      s.destroy();
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }

  // 2e) Overlay & captions build races: destroy mid-build, overlayDone mid-build, state change mid-build
  for (const mode of ['destroy-overlay', 'done-overlay', 'state-change-overlay', 'destroy-captions']) {
    let release;
    await runParity(() => {
      const g = deferred();
      release = g.resolve;
      return {
        gateMakeObject: name =>
          (mode.endsWith('overlay') && name === 'FireVPlayer_VideoScreenWords') ||
          (mode === 'destroy-captions' && name === 'FireVPlayer_VideoScreenCaptions')
            ? g.promise
            : null
      };
    }, async env => {
      const s = env.makeScreen('https://files.test/ov.mp4');
      await env.flushMicrotasks();
      if (mode === 'destroy-overlay') {
        s.destroy();
        release();
      } else if (mode === 'done-overlay') {
        s.overlayDone = true;
        release();
      } else if (mode === 'state-change-overlay') {
        s.prepared = true; // state changes from loading to null while building
        release();
      } else if (mode === 'destroy-captions') {
        await awaitSettled(s.ready, 'ready for captions race');
        s.prepared = true;
        s.cues = [[0, 5000, 'Line 1']];
        s.updateCaptions();
        await env.flushMicrotasks();
        s.destroy();
        release();
      }
      await env.flushMicrotasks();
      s.destroy();
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }
});

// =========================================================================
// 3. Polling, GET_TIMEOUT_MS, readState, ended detection, SDK failures, logSeen
// =========================================================================
test('parity: polling, GetProperty timeout/error, ended detection, SDK failure, and logSeen branches', async () => {
  // 3a) GetProperty hangs past GET_TIMEOUT_MS (3000ms), throws synchronously, and rejects; plus re-entrant poll guard
  await runParity({}, async env => {
    const s = env.makeScreen('https://files.test/poll.mp4');
    await awaitSettled(s.ready, 'poll setup');
    const vp = env.videoPlayers[0];
    let mode = 'hang';
    vp._propResponder = prop => {
      if (mode === 'hang') return new Promise(() => {}); // never settles -> 3000ms timeout
      if (mode === 'throw') throw new Error('sync boom');
      if (mode === 'reject') return Promise.reject(new Error('async boom'));
      return Promise.resolve(prop === 'PN.isPrepared' ? true : prop === 'PN.isPlaying' ? true : prop === 'PN.duration' ? 60 : '');
    };
    const p1 = s.poll();
    await env.flushMicrotasks();
    // Re-entrant poll while first is still awaiting must return immediately!
    await s.poll();
    await env.tick(2999);
    assert.strictEqual(s.polling, true, 'still waiting before 3000ms GET_TIMEOUT_MS');
    await env.tick(1);
    await awaitSettled(p1, 'poll hang timeout');
    assert.strictEqual(s.polling, false);

    mode = 'throw';
    await s.poll();
    mode = 'reject';
    await s.poll();
    mode = 'ok';
    await s.poll();
    assert.strictEqual(s.prepared, true);
    assert.strictEqual(s.duration(), 60);

    // Direct file stops playing after seenPlaying -> endedAt set; seek >= endedAt ignored, seek < endedAt clears endedAt
    vp._setTimeRaw(55);
    await s.poll();
    vp._propResponder = prop => Promise.resolve(prop === 'PN.isPlaying' ? false : prop === 'PN.duration' ? 60 : '');
    await s.poll();
    assert.ok(s.endedAt != null);
    const wasEnded = s.endedAt;
    s.seek(wasEnded + 2);
    assert.strictEqual(s.endedAt, wasEnded, 'seeking past endedAt stays ended');
    s.seek(10);
    assert.strictEqual(s.endedAt, null, 'seeking back clears endedAt');
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 3b) YouTube ended detection (only within 3s of known duration) + SDK failure + all 3 logSeen branches
  for (const seenAnswer of [null, { seen: false }, { seen: true, client: 4, bound: 6 }, { seen: true, client: 0, bound: 4 }]) {
    await runParity({}, async env => {
      env.setYtSeen(async () => seenAnswer);
      const s = env.makeScreen('https://www.youtube.com/watch?v=ytfail00001');
      await awaitSettled(s.ready, 'yt fail setup');
      const vp = env.videoPlayers[0];
      vp._props['PN.isPrepared'] = true;
      vp._props['PN.isPlaying'] = true;
      vp._props['PN.duration'] = 100;
      await env.tick(1000);
      assert.strictEqual(s.prepared, true);

      // Mid-video stop (t=50, >3s before 100): NOT ended for YouTube
      vp._setTimeRaw(50);
      vp._props['PN.isPlaying'] = false;
      await env.tick(1000);
      assert.strictEqual(s.endedAt, undefined);

      // Near-end stop (t=97.5, within 3s of 100): IS ended for YouTube
      vp._props['PN.isPlaying'] = true;
      vp._setTimeRaw(97.5);
      await env.tick(1000);
      vp._props['PN.isPlaying'] = false;
      await env.tick(1000);
      assert.ok(s.endedAt != null);

      // SDK failure arrives -> playerFailed -> logSeen -> toBrowser('player failed', reason)
      vp._props['PN.failure'] = 'googlevideo answered 403';
      await env.tick(1000);
      await env.flushMicrotasks();
      assert.deepStrictEqual(env.toBrowserCalls, [['https://www.youtube.com/watch?v=ytfail00001', 'player failed', 'googlevideo answered 403']]);
      s.destroy();
      assert.strictEqual(env.activeTimerCount(), 0);
    });
  }

  // 3c) Pushed vp.failure with new String() empty ignored, non-empty triggers playerFailed; noFailureProp logs "this SDK can't say"
  await runParity({ noFailureProp: true, initialFailure: undefined }, async env => {
    const s = env.makeScreen('https://files.test/nosdkfail.mp4');
    await awaitSettled(s.ready, 'noFailureProp setup');
    const vp = env.videoPlayers[0];
    vp.failure = new String('');
    assert.strictEqual(s.sdkFailure(), '');
    vp.failure = undefined;
    s.toBrowser('not loaded in time');
    assert.ok(env.logs.some(([, m]) => m.includes("this SDK can't say")));
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

// =========================================================================
// 4. Sync, drift, seekLead, settle checks, pause/resume, seeks, skips, volume/mute, Auto Sync
// =========================================================================
test('parity: sync, drift, seekLead, settle checks, pause/resume, seeks, skips, volume, mute, and Auto Sync', async () => {
  await runParity({
    player: { playlist: [{ link: 'https://files.test/sync.mp4', title: 'Sync', duration: 200000 }], currentTrack: 0, paused: false, currentTime: 10, lastStartTime: 1699999990 }
  }, async env => {
    const C = env.Commands;
    const s = env.makeScreen('https://files.test/sync.mp4');
    await awaitSettled(s.ready, 'sync setup');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._props['PN.duration'] = 200;
    await env.tick(1000); // prepared -> requestSync(true)
    assert.strictEqual(s.prepared, true);

    // Stale track index ignored; non-finite time clears pendingSync and returns
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 99, currentTime: 50, clientTimestamp: env.nowDate() } });
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: 'bad', clientTimestamp: env.nowDate() } });
    assert.strictEqual(s.pendingSync, null);

    // Hard sync with 200ms RTT -> latency +0.1s -> seeks to 20.1, schedules settle check 1 at +5000ms (settleLeft=1)
    s.requestSync(true);
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: 20, clientTimestamp: env.nowDate() - 200 } });
    assert.strictEqual(vp.time, 20.1);
    assert.strictEqual(s.settleLeft, 1);

    // Settle check 1 fires at +5000ms with autoSync OFF: drift = +2.0s (> MAX_DRIFT_S 1.0) -> learns seekLead = 2.0, jumps to serverTime + 2.0, schedules settle check 2
    await env.tick(5000);
    assert.strictEqual(s.settling, true);
    const localNow = s.localTime();
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: localNow + 2.0, clientTimestamp: env.nowDate() } });
    assert.strictEqual(s.seekLead, 2.0);
    assert.strictEqual(env.core.nativeSeekLead, 2.0);
    assert.strictEqual(s.settleLeft, 0);

    // Settle check 2 fires at +5000ms: drift = -0.5s (<= 1.0) -> no jump, no 3rd settle check
    await env.tick(5000);
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: s.localTime() - 0.5, clientTimestamp: env.nowDate() } });

    // Enable Auto Sync: requests sync right away and polls every SYNC_EVERY_MS (5000ms)
    s.handle({ path: C.AUTO_SYNC, data: 'true' });
    assert.strictEqual(s.autoSync, true);
    assert.strictEqual(env.core.autoSync, true);
    // Drift > MAX_SEEK_LEAD_S (7s) does NOT alter seekLead
    const leadBefore = s.seekLead;
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: s.localTime() + 7, clientTimestamp: env.nowDate() } });
    assert.strictEqual(s.seekLead, leadBefore);

    // Skip forward disables Auto Sync, notifies listeners, clears settle/start/resume timers
    s.handle({ path: C.SKIP_FORWARD });
    assert.strictEqual(s.autoSync, false);
    assert.strictEqual(env.core.autoSync, false);
    assert.ok(env.coreCalls.some(([fn, arg]) => fn === 'notifyListeners' && arg.path === C.AUTO_SYNC_STATE_CHANGED));

    // Pause while Unity time advanced since last poll (even when Unity reports isPlaying=false!):
    // movedSinceRead stamps lastAdvancedAt, allowing applyPaused to toggle pause!
    vp._props['PN.isPlaying'] = false;
    s.state.isPlaying = false;
    s.lastToggleAt = -Infinity;
    s.lastRaw = 30;
    s.lastTimeAt = env.nowPerf() - 1000;
    vp._setTimeRaw(31); // +1s in 1s -> movedSinceRead true
    s.handle({ path: C.PAUSE_STATE_CHANGED, data: { paused: true, currentTime: 31 } });
    assert.strictEqual(s.wantPaused, true);
    assert.strictEqual(s.lastAdvancedAt, null, 'cleared after pause uses it');

    // Resume with positive currentTime: seeks at + seekLead, schedules 1500ms resumeSyncTimer
    s.handle({ path: C.PAUSE_STATE_CHANGED, data: { paused: false, currentTime: 40 } });
    assert.strictEqual(s.wantPaused, false);
    assert.strictEqual(vp.time, 40 + s.seekLead);
    await env.tick(1499);
    assert.strictEqual(s.resumeSyncPending, false);
    await env.tick(1);
    assert.strictEqual(s.resumeSyncPending, true);

    // Skip back while resumeSyncPending cancels pendingSync (unless hostSyncPending)
    s.handle({ path: C.SKIP_BACK });
    assert.strictEqual(s.resumeSyncPending, false);
    assert.strictEqual(s.pendingSync, null);

    // Resume with negative currentTime starts countdown hold
    s.handle({ path: C.PAUSE_STATE_CHANGED, data: { paused: false, currentTime: -4 } });
    assert.strictEqual(s.holding(), true);

    // resync(true) resets stalls/playedMs/runs/localOffset and re-reports ready when holding
    s.playedMs = 15000;
    s.smoothMs = 12000;
    s.stalls = [1000];
    s.stallsDone = true;
    s.localOffset = 15;
    s.resync(true);
    assert.strictEqual(s.playedMs, 0);
    assert.strictEqual(s.smoothMs, 0);
    assert.deepStrictEqual(Array.from(s.stalls), []);
    assert.strictEqual(s.stallsDone, false);
    assert.strictEqual(s.localOffset, null);
    assert.strictEqual(s.runs, 1);

    // Volume & mute boundaries
    s.clearHold();
    s.handle({ path: C.SET_VOLUME, data: 0 });
    assert.strictEqual(vp.volume, 0);
    s.handle({ path: C.SET_VOLUME, data: 100 });
    assert.strictEqual(vp.volume, 1);
    s.handle({ path: C.SET_VOLUME, data: -1 }); // ignored
    s.handle({ path: C.SET_VOLUME, data: 101 }); // ignored
    s.handle({ path: C.SET_VOLUME, data: 'bad' }); // ignored
    assert.strictEqual(s.volume, 100);
    s.handle({ path: C.MUTE, data: true });
    assert.strictEqual(vp.volume, 0);
    s.handle({ path: C.MUTE, data: 'false' });
    assert.strictEqual(vp.volume, 1);

    // Toggle cooldown (1500ms) & ADVANCING_MS (2500ms)
    s.lastToggleAt = env.nowPerf();
    s.state.isPlaying = false;
    s.wantPaused = false;
    s.applyPaused(); // inside 1500ms cooldown -> no toggle
    env.advanceClock(1499);
    s.applyPaused(); // still inside cooldown
    env.advanceClock(1); // 1500ms -> advancing check
    s.lastAdvancedAt = env.nowPerf() - 2499; // within ADVANCING_MS 2500ms -> treated as playing, no toggle!
    s.applyPaused();
    env.advanceClock(2); // 2501ms -> no longer advancing -> toggles!
    s.applyPaused();

    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // Karaoke skip (0.25s) & default video startPending & preview skips
  await runParity({
    isKaraoke: true,
    player: { playlist: [{ link: 'https://files.test/k.mp4', title: 'Karaoke', duration: 100000 }], currentTrack: 0, paused: false, lastStartTime: 1700000000 }
  }, async env => {
    const C = env.Commands;
    const s = env.makeScreen('https://files.test/k.mp4');
    await awaitSettled(s.ready, 'karaoke setup');
    // Skip before prepared -> 0.25s offset
    s.handle({ path: C.SKIP_FORWARD });
    assert.strictEqual(s.localOffset, 0.25);
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.duration'] = 100;
    await env.tick(1000);
    s.handle({ path: C.SKIP_BACK });
    s.destroy();

    // Default video with start: 0 sets startPending=true and seeks to 0 on prepare; skips move defaultStart before prepared
    const def = env.makeScreen('https://files.test/def.mp4', { isDefault: true, start: 0 });
    assert.strictEqual(def.startPending, true);
    def.handle({ path: C.SKIP_FORWARD }); // +5s
    assert.strictEqual(def.defaultStart, 5);
    def.handle({ path: C.PAUSE_STATE_CHANGED, data: { paused: true } }); // ignored for default/preview
    assert.strictEqual(def.wantPaused, false);
    await awaitSettled(def.ready, 'def setup');
    const dvp = env.videoPlayers[env.videoPlayers.length - 1];
    dvp._props['PN.isPrepared'] = true;
    dvp._props['PN.duration'] = 60;
    await env.tick(1000);
    assert.strictEqual(dvp.time, 5);
    assert.strictEqual(def.startPending, false);
    def.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

// =========================================================================
// 5. Warming, countdown, late loads, watchStart, watchRecovery, hasPlayed, ready reports
// =========================================================================
test('parity: warming, countdown, late loads, watchStart kicks, watchRecovery, hasPlayed, and ready reports', async () => {
  // 5a) Normal countdown (3s) -> warmUp -> rewind at 1.5s before end to 0.1s -> unmute at end -> watchStart kicks -> YT never started
  await runParity({
    isKaraoke: true,
    countdownUntil: 10000 + 3000,
    player: { playlist: [{ link: 'https://www.youtube.com/watch?v=ytwarm00001', title: 'Warm Song', user: { name: 'Ada' } }], currentTrack: 0, paused: false, lastStartTime: 1700000003 }
  }, async env => {
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytwarm00001');
    await awaitSettled(s.ready, 'warm setup');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.duration'] = 180;
    await env.tick(1000); // prepared at t=11000 (2s left) -> warms up muted, schedules rewind for t=11500
    assert.strictEqual(s.warming, true);
    assert.strictEqual(vp.volume, 0);
    assert.strictEqual(s.hasPlayed(), false, 'warming is not hasPlayed');
    await env.tick(500); // t=11500: rewinds to 0.1
    assert.strictEqual(vp.time, 0.1);
    // Moving holdUntil by < 500ms does NOT schedule a second rewind
    s.setHold(1.7); // +200ms
    await env.tick(1700); // countdown ends -> unmutes, watchStart(0) starts!
    assert.strictEqual(s.warming, false);
    assert.strictEqual(vp.volume, 0.6);

    // Report ready fired at SETTLE_MS (1500ms after prepared at t=11000 -> t=12500)
    assert.ok(env.sentMessages.some(m => m.path === env.Commands.TRACK_READY));

    // Stay frozen for 3 * START_CHECK_MS (3000ms each) -> kicks 0 -> 1 -> 2 -> toBrowser('never started')
    await env.tick(3000); // kick 1
    assert.strictEqual(env.toBrowserCalls.length, 0);
    await env.tick(3000); // kick 2
    assert.strictEqual(env.toBrowserCalls.length, 0);
    await env.tick(3000); // kicks >= 2 -> toBrowser('never started')
    assert.deepStrictEqual(env.toBrowserCalls, [['https://www.youtube.com/watch?v=ytwarm00001', 'never started', null]]);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 5b) Late load countdown (0.6s left) + skip cancelling rewind + audioOnce failing watchStart on first check + preview watchRecovery
  await runParity({
    standalone: true,
    sendMessageResult: false, // triggers 1000ms TRACK_READY retry!
    player: { playlist: [{ link: 'https://www.youtube.com/watch?v=ytlate00001', title: 'Late Song' }], currentTrack: 0, paused: false, lastStartTime: 1700000001 }
  }, async env => {
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytlate00001', { audioOnce: 'en' });
    await awaitSettled(s.ready, 'late setup');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.duration'] = 120;
    s.setHold(0.6);
    await env.tick(100);
    s.prepared = true;
    s.warmUp(); // warmedAt = 10100, rewindAt = 10500 (WARM_RUN_MS=400), countdown ends at 10600 -> rewindLeft = 1400ms!
    await env.tick(500); // t=10600: countdown ends, stays muted waiting 1400ms
    assert.strictEqual(s.warming, true);
    assert.strictEqual(vp.volume, 0);
    await env.tick(1400); // t=12000: sound comes on!
    assert.strictEqual(s.warming, false);
    assert.strictEqual(vp.volume, 0.6);

    // audioOnce without soundTrial fails on FIRST watchStart check (3000ms), no kicks!
    await env.tick(3000);
    assert.deepStrictEqual(env.toBrowserCalls, [['https://www.youtube.com/watch?v=ytlate00001', 'never started', null]]);

    // Standalone SETTLE_STANDALONE_MS (3000ms) + retry every 1000ms when sendMessage fails
    env.core.player.playlist[0].link = 'https://files.test/ready.mp4';
    const s2 = env.makeScreen('https://files.test/ready.mp4');
    await awaitSettled(s2.ready, 'ready retry setup');
    const vp2 = env.videoPlayers[env.videoPlayers.length - 1];
    vp2._props['PN.isPrepared'] = true;
    await env.tick(1000); // prepared
    await env.tick(2999);
    assert.strictEqual(env.sentMessages.filter(m => m.path === env.Commands.TRACK_READY).length, 0, 'not sent before 3000ms on standalone');
    await env.tick(1); // 3000ms -> attempted, failed -> retries in 1000ms
    assert.strictEqual(env.sentMessages.filter(m => m.path === env.Commands.TRACK_READY).length, 1);
    env.setSendMessageResult(true);
    await env.tick(1000); // retry succeeds!
    assert.strictEqual(env.sentMessages.filter(m => m.path === env.Commands.TRACK_READY).length, 2);
    await env.tick(2000); // stops retrying once sent
    assert.strictEqual(env.sentMessages.filter(m => m.path === env.Commands.TRACK_READY).length, 2);

    // hasPlayed becomes true past 0.5s
    vp2._setTimeRaw(0.6);
    await env.tick(1000);
    assert.strictEqual(s2.hasPlayed(), true);
    s.destroy();
    s2.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 5c) watchRecovery after skip for preview with soundTrial
  await runParity({
    soundTrial: { was: 'en', playing: 'en' },
    previewVideo: { link: 'https://www.youtube.com/watch?v=ytprev00001', title: 'Preview' }
  }, async env => {
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytprev00001');
    await awaitSettled(s.ready, 'preview trial setup');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.duration'] = 100;
    await env.tick(1000);
    s.handle({ path: env.Commands.SKIP_FORWARD }); // triggers watchRecovery -> watchStart(..., START_KICKS)
    await env.tick(3000); // frozen -> preview calls retryEarlierSound()!
    assert.ok(env.coreCalls.some(([fn]) => fn === 'rebuildNativeScreen'));
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

// =========================================================================
// 6. Stalls, quality drops, IP address checks, smooth play, sound & caption tracks
// =========================================================================
test('parity: stalls, quality drops, IP checks, smooth play credit, sound trials, and carried captions', async () => {
  // 6a) IP_CHECKS_MS ([4000, 9000]) while not prepared: 1st false, 2nd true -> ip mismatch
  await runParity({}, async env => {
    let seenCall = 0;
    env.setYtSeen(async () => (++seenCall === 1 ? { seen: true, mismatch: false } : { seen: true, mismatch: true }));
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytipchk0001');
    await awaitSettled(s.ready, 'ip check setup');
    await env.tick(4000); // poll at +4000ms: not > 4000 yet
    assert.strictEqual(env.ytSeenCalls.length, 0);
    await env.tick(1000); // +5000ms (> 4000): check #1 (false)
    assert.strictEqual(env.ytSeenCalls.length, 1);
    assert.strictEqual(env.toBrowserCalls.length, 0);
    await env.tick(4000); // +9000ms: not > 9000 yet
    assert.strictEqual(env.ytSeenCalls.length, 1);
    await env.tick(1000); // +10000ms (> 9000): check #2 (true -> ip mismatch!)
    await env.flushMicrotasks();
    assert.strictEqual(env.ytSeenCalls.length, 2);
    assert.deepStrictEqual(env.toBrowserCalls, [['https://www.youtube.com/watch?v=ytipchk0001', 'ip mismatch', null]]);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 6b) Smooth play (10s -> youtubeNativePlayed), late-poll stall reset, 3 short stalls -> dropYouTubeQuality & kept stalling,
  //     1 long stall before/after 10s -> quality drop vs cut off, afterStalls moving-again recovery
  await runParity({}, async env => {
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytstall0001');
    await awaitSettled(s.ready, 'stall setup');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._props['PN.duration'] = 300;
    await env.tick(1000); // prepared at t=11000

    // Advance 1s per second for 10s -> crosses SMOOTH_PLAY_MS (10000ms) -> youtubeNativePlayed() once!
    for (let i = 1; i <= 10; i++) {
      vp._setTimeRaw(i);
      await env.tick(1000);
    }
    assert.strictEqual(env.coreCalls.filter(([fn]) => fn === 'youtubeNativePlayed').length, 1);

    // Freeze for 8s (LONG_STALL_MS = 8000) AFTER smooth play -> afterStalls(deadStop=true),
    // but move vp.time while checkAddresses is pending -> recovers ("Moving again")!
    const g = deferred();
    env.setYtSeen(() => g.promise);
    await env.tick(8000); // 11000 + 10000 + 8000: stuck for 8000ms -> afterStalls(true)
    assert.strictEqual(s.stallsDone, true);
    vp._setTimeRaw(12); // moved while checkAddresses pending!
    g.resolve({ seen: true, mismatch: false });
    await env.flushMicrotasks();
    assert.strictEqual(s.stallsDone, false, 'moving during checkAddresses cancels fallback');

    // Next poll reads the move to 12, updating lastMovedAt; then 8s frozen triggers stall #2 (count=2 -> drops quality!).
    env.setYtSeen(async () => ({ seen: true, mismatch: false }));
    await env.tick(9000);
    await env.flushMicrotasks();
    assert.ok(env.coreCalls.some(([fn, h]) => fn === 'dropYouTubeQuality' && h === 720));
    s.destroy();

    // Fresh screen: 1 long stall AFTER 10s smooth play -> deadStop -> toBrowser('cut off')!
    const sCut = env.makeScreen('https://www.youtube.com/watch?v=ytcutof0001');
    await awaitSettled(sCut.ready, 'cutoff setup');
    const vpCut = env.videoPlayers[env.videoPlayers.length - 1];
    vpCut._props['PN.isPrepared'] = true;
    vpCut._props['PN.isPlaying'] = true;
    vpCut._props['PN.duration'] = 300;
    await env.tick(1000);
    for (let i = 1; i <= 10; i++) {
      vpCut._setTimeRaw(i);
      await env.tick(1000);
    }
    await env.tick(8000);
    await env.flushMicrotasks();
    assert.ok(env.toBrowserCalls.some(([, why]) => why === 'cut off'));
    sCut.destroy();

    // Fresh screen: 3 short stalls within 60s when dropYouTubeQuality returns false -> toBrowser('kept stalling')!
    env.setDropQualityResult(false);
    const s3 = env.makeScreen('https://www.youtube.com/watch?v=yt3stal0001');
    await awaitSettled(s3.ready, '3 stalls setup');
    const vp3 = env.videoPlayers[env.videoPlayers.length - 1];
    vp3._props['PN.isPrepared'] = true;
    vp3._props['PN.isPlaying'] = true;
    vp3._props['PN.duration'] = 300;
    await env.tick(1000);
    // Move past STALL_GRACE_MS (6s)
    for (let i = 1; i <= 7; i++) { vp3._setTimeRaw(i); await env.tick(1000); }
    // Stall 1 (3s) -> resume -> Stall 2 (3s) -> resume -> Stall 3 (3s) -> kept stalling!
    await env.tick(3000);
    vp3._setTimeRaw(8); await env.tick(1000);
    await env.tick(3000);
    vp3._setTimeRaw(9); await env.tick(1000);
    await env.tick(3000);
    await env.flushMicrotasks();
    assert.ok(env.toBrowserCalls.some(([, why]) => why === 'kept stalling'));
    s3.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 6c) Sound tracks, sound trials (rollback vs settled vs kept-choice toast once & 50-entry cap, UNLABELLED_AUDIO '-'), and ytCapsCarry
  await runParity({
    soundTrial: { was: 'en', playing: 'fr' },
    trackChoice: { audio: 'de' }
  }, async env => {
    // 1) Asked 'de', lookup got 'en' (different from playing 'fr') -> retryEarlierSound!
    env.setYtResolve(async () => ({
      ok: true, n: 1, url: 'https://s/m.m3u8', m: 'm1', height: 720,
      audioTracks: [{ id: 'en', name: 'English' }, { id: 'fr', name: 'French' }], audio: 'en',
      captionTracks: [{ id: '.en', name: 'English' }], caption: '.en'
    }));
    const s1 = env.makeScreen('https://www.youtube.com/watch?v=ytsnd000001');
    await awaitSettled(s1.ready, 'sound trial retry');
    assert.ok(env.coreCalls.some(([fn, ao, obs]) => fn === 'rebuildNativeScreen' && ao === 'fr' && obs === true));
    s1.destroy();

    // 2) Asked 'de', no soundTrial (kept choice) -> toast once, not repeated on second screen!
    env.setSoundTrial(null);
    const s2 = env.makeScreen('https://www.youtube.com/watch?v=ytsnd000002');
    await awaitSettled(s2.ready, 'kept choice toast');
    assert.strictEqual(env.toasts.filter(([t]) => t === "That sound didn't load").length, 1);
    s2.destroy();
    const s2b = env.makeScreen('https://www.youtube.com/watch?v=ytsnd000002');
    await awaitSettled(s2b.ready, 'kept choice no repeat toast');
    assert.strictEqual(env.toasts.filter(([t]) => t === "That sound didn't load").length, 1);
    s2b.destroy();

    // 3) Sound trial plays smoothly -> settled true + ytAudioPlayed records UNLABELLED_AUDIO '-' when audio='' and audioTracks non-empty
    env.setSoundTrial({ was: 'en', playing: 'en' });
    env.setTrackChoice({ audio: '' });
    env.setYtResolve(async () => ({
      ok: true, n: 2, url: 'https://s/m.m3u8', m: 'm2', height: 720,
      audioTracks: [{ id: 'en', name: 'English' }], audio: '',
      captionTracks: [{ id: '.en', name: 'English' }, { id: '.es', name: 'Spanish' }], caption: '.en'
    }));
    // Also test ytCapsCarry requesting a different track ('.es')
    env.core.ytCapsCarry = { id: 'ytsnd000003', trackId: '.es' };
    const s3 = env.makeScreen('https://www.youtube.com/watch?v=ytsnd000003');
    await awaitSettled(s3.ready, 'sound settled + carry');
    assert.ok(env.coreCalls.some(([fn, id, retry, carried]) => fn === 'setYouTubeCaptions' && id === '.es' && !retry && carried));
    const vp3 = env.videoPlayers[env.videoPlayers.length - 1];
    vp3._props['PN.isPrepared'] = true;
    vp3._props['PN.isPlaying'] = true;
    vp3._setTimeRaw(1);
    await env.tick(1000);
    vp3._setTimeRaw(2);
    await env.tick(1000);
    assert.strictEqual(env.core.ytAudioPlayed.get('ytsnd000003'), '-');
    assert.ok(env.coreCalls.some(([fn, id, ok]) => fn === 'youtubeSoundSettled' && id === 'ytsnd000003' && ok === true));
    s3.destroy();

    // 4) ytCapsCarry matching tracks.caption with capsReady=true commits via chooseYouTubeTrack; missing track clears carry
    env.setSoundTrial(null);
    env.core.ytCapsCarry = { id: 'ytsnd000004', trackId: '.en' };
    const s4 = env.makeScreen('https://www.youtube.com/watch?v=ytsnd000004');
    await awaitSettled(s4.ready, 'carry match');
    assert.strictEqual(env.core.ytCapsCarry, null);
    assert.ok(env.coreCalls.some(([fn, id, kind, tid]) => fn === 'chooseYouTubeTrack' && id === 'ytsnd000004' && kind === 'caps' && tid === '.en'));
    s4.destroy();

    env.core.ytCapsCarry = { id: 'ytsnd000005', trackId: '.missing' };
    const s5 = env.makeScreen('https://www.youtube.com/watch?v=ytsnd000005');
    await awaitSettled(s5.ready, 'carry missing');
    assert.strictEqual(env.core.ytCapsCarry, null);
    s5.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

// =========================================================================
// 7. Picture size limits, overlay states, captions, picture sharing, second screens, cleanup
// =========================================================================
test('parity: picture size limits, overlay states, captions, texture/second-screen sharing, and full cleanup', async () => {
  // 7a) checkSize exact boundary (1920x1088 fits; 1921x1088 and 1920x1089 go to browser; 20s timeout releases element)
  await runParity({}, async env => {
    const sFit = env.makeScreen('https://files.test/fit.mp4');
    await awaitSettled(sFit.ready, 'fit setup');
    const el1 = env.videoElements[0];
    el1.videoWidth = 1920; el1.videoHeight = 1088;
    el1.onloadedmetadata();
    assert.strictEqual(env.toBrowserCalls.length, 0);
    sFit.destroy();

    const sTall = env.makeScreen('https://files.test/tall.mp4');
    await awaitSettled(sTall.ready, 'tall setup');
    const el2 = env.videoElements[1];
    el2.videoWidth = 1920; el2.videoHeight = 1089;
    el2.onloadedmetadata();
    assert.deepStrictEqual(env.toBrowserCalls, [['https://files.test/tall.mp4', 'too big', null]]);
    sTall.destroy();

    // Timeout releases video element at 20000ms
    const sSlow = env.makeScreen('https://files.test/slowmeta.mp4');
    await awaitSettled(sSlow.ready, 'slow meta setup');
    const el3 = env.videoElements[2];
    assert.strictEqual(el3.src, 'https://files.test/slowmeta.mp4');
    await env.tick(20000);
    assert.strictEqual(el3.src, '');
    sSlow.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 7b) Overlay states (loading + notice, waiting for room, karaoke Get ready & 3-2-1, hidden) + secondScreenPicture + captions
  await runParity({
    isKaraoke: true,
    noticeText: 'Dropping to 720p',
    player: {
      playlist: [{ link: 'https://www.youtube.com/watch?v=ytovcap0001', title: 'Showtime', user: { name: 'Grace' } }],
      currentTrack: 0,
      paused: false,
      lastStartTime: 1700000005
    }
  }, async env => {
    env.setYtResolve(async () => ({
      ok: true,
      n: 1,
      url: 'https://s/m.m3u8',
      m: 'm-ov',
      height: 720,
      cues: [
        [1000, 200, 'Short cue (min 500ms)'],
        [2000, 3000, 'Main line'],
        [3000, 1000, 'Overlap line']
      ],
      audioTracks: [],
      audio: '',
      captionTracks: [],
      caption: ''
    }));
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytovcap0001');
    await awaitSettled(s.ready, 'overlay/caption setup');
    await env.flushMicrotasks();

    // Loading state with notice
    assert.strictEqual(s.secondScreenPicture(), 'SecondScreenLoading.png');
    assert.strictEqual(s.overlayState().top, 'Dropping to 720p');
    assert.strictEqual(s.overlayState().big, 'Loading...');

    // Prepared + karaoke countdown (5s -> Get ready -> 3 -> 2 -> 1 -> playing!)
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._props['PN.duration'] = 120;
    s.setHold(5);
    await env.tick(1000); // t+1s: prepared, 4s left -> Get ready
    assert.strictEqual(s.secondScreenPicture(), 'SecondScreenGetReady.png');
    assert.strictEqual(s.textureId(), 'asset_video_vp-1');
    // Minimal vp stub with textureId() method (without read()) still delegates to vp.textureId()
    const savedVp = s.vp;
    s.vp = { textureId: () => 'custom_tex_9' };
    assert.strictEqual(s.textureId(), 'custom_tex_9');
    s.vp = savedVp;
    assert.strictEqual(s.currentCaption(), '', 'captions hidden while overlay active');

    await env.tick(1000); // 3s left -> Count3
    assert.strictEqual(s.secondScreenPicture(), 'SecondScreenCount3.png');
    await env.tick(1000); // 2s left -> Count2
    assert.strictEqual(s.secondScreenPicture(), 'SecondScreenCount2.png');
    await env.tick(1000); // 1s left -> Count1
    assert.strictEqual(s.secondScreenPicture(), 'SecondScreenCount1.png');
    await env.tick(1200); // countdown over -> overlay hidden, secondScreenPicture null!
    assert.strictEqual(s.secondScreenPicture(), null);
    assert.strictEqual(s.overlay.shown, false);

    // Non-karaoke waiting for room ('Starting soon')
    env.core.isKaraoke = false;
    s.setHold(2);
    assert.strictEqual(s.secondScreenPicture(), 'SecondScreenStarting.png');
    assert.strictEqual(s.overlayState().big, 'Starting soon');
    s.clearHold();

    // Captions: min 500ms duration (1000..1500), gap (1600), main line (2500), overlap (3500), back to main line (4200), captions off
    s.state.isPlaying = false;
    s.baseTime = 1.4;
    assert.strictEqual(s.currentCaption(), 'Short cue (min 500ms)');
    await env.tick(200); // builds caption panel and shows line
    s.baseTime = 1.5;
    assert.strictEqual(s.currentCaption(), '');
    s.baseTime = 2.5;
    assert.strictEqual(s.currentCaption(), 'Main line');
    s.baseTime = 3.5;
    assert.strictEqual(s.currentCaption(), 'Overlap line');
    s.baseTime = 4.2;
    assert.strictEqual(s.currentCaption(), 'Main line');
    await env.tick(200);
    env.core.captions = false;
    assert.strictEqual(s.currentCaption(), '');
    await env.tick(200); // hides caption panel

    // Destroy forgets overlay & captionPanel & destroys go, leaves zero timers
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 7c) Overlay & caption build error sets overlayFailed / captionsFailed; no BS.UI returns null cleanly
  await runParity({ throwUi: true }, async env => {
    const s = env.makeScreen('https://files.test/uifail.mp4');
    await awaitSettled(s.ready, 'ui fail setup');
    await env.flushMicrotasks();
    assert.strictEqual(s.overlayFailed, true);
    s.prepared = true;
    s.cues = [[0, 5000, 'Hi']];
    s.updateCaptions();
    await env.flushMicrotasks();
    assert.strictEqual(s.captionsFailed, true);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  await runParity({ noUI: true }, async env => {
    const s = env.makeScreen('https://files.test/noui.mp4');
    await awaitSettled(s.ready, 'no ui setup');
    assert.strictEqual(await s.buildOverlay(), null);
    assert.strictEqual(await s.buildCaptions(), null);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

// =========================================================================
// 8. Tight boundaries, 50-entry caps, late-poll stall reset, runs guard,
//    and destroy() clearing every single timer while active
// =========================================================================
test('parity: tight boundaries, 50-entry caps, late-poll stall reset, afterStalls runs guard, and all destroy timer cleanups', async () => {
  // 8a) MAX_DRIFT_S (1.0s), seek clamp (d - 0.25), onSync near-end (d - 0.5), ADVANCING_MS (2500ms),
  //     movedSinceRead min (0.5s), rewindLeft threshold (100ms), setHold seek(0) threshold (0.2s), PageVideo seekAt (1500ms)
  await runParity({
    player: { playlist: [{ link: 'https://files.test/bound.mp4', title: 'Bound' }], currentTrack: 0, paused: false, lastStartTime: 1700000000 }
  }, async env => {
    const C = env.Commands;
    const s = env.makeScreen('https://files.test/bound.mp4');
    await awaitSettled(s.ready, 'bound setup');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._props['PN.duration'] = 100;
    await env.tick(1000);

    // seek clamp: d - 0.25 = 99.75
    s.seek(105);
    assert.strictEqual(vp.time, 99.75);

    // onSync near-end: 97 (< 99.5) syncs, 99.6 (>= 99.5) ignored
    s.autoSync = true;
    s.seek(10);
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: 97, clientTimestamp: env.nowDate() } });
    assert.strictEqual(vp.time, 97);
    s.seek(10);
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: 99.6, clientTimestamp: env.nowDate() } });
    assert.strictEqual(vp.time, 10);

    // MAX_DRIFT_S = 1.0: drift 0.9s does NOT jump, drift 1.2s DOES jump!
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: 10.9, clientTimestamp: env.nowDate() } });
    assert.strictEqual(vp.time, 10);
    s.handle({ path: C.SYNC_TIME, data: { currentTrack: 0, currentTime: 11.2, clientTimestamp: env.nowDate() } });
    assert.ok(Math.abs(vp.time - 12.4) < 1e-6, '1.2s drift > MAX_DRIFT_S jumps (plus learnt 1.2s seekLead)');

    // movedSinceRead min 0.5s: 0.2s -> false, 0.5s -> true
    s.lastRaw = 10;
    s.lastTimeAt = env.nowPerf() - 1000;
    vp._setTimeRaw(10.2);
    assert.strictEqual(s.movedSinceRead(env.nowPerf()), false);
    vp._setTimeRaw(10.5);
    assert.strictEqual(s.movedSinceRead(env.nowPerf()), true);

    // ADVANCING_MS = 2500ms: lastAdvancedAt > lastToggleAt & within 2500ms -> advancing (no toggle); at 2600ms -> toggles!
    const t0 = env.nowPerf();
    s.state.isPlaying = false;
    s.wantPaused = false;
    s.lastToggleAt = t0 - 3000;
    s.lastAdvancedAt = t0 - 2400; // > lastToggleAt AND < 2500ms ago -> advancing=true -> no toggle
    const togglesBefore = env.events.filter(([e]) => e === 'vp.PlayToggle').length;
    s.applyPaused();
    assert.strictEqual(env.events.filter(([e]) => e === 'vp.PlayToggle').length, togglesBefore);
    env.advanceClock(200); // now - lastAdvancedAt = 2600ms >= 2500ms -> not advancing -> toggles!
    s.applyPaused();
    assert.strictEqual(env.events.filter(([e]) => e === 'vp.PlayToggle').length, togglesBefore + 1);

    // rewindLeft 100ms exact threshold: 250ms returns 250, 80ms returns 0
    s.warming = true;
    s.rewindCancelled = false;
    s.rewindAt = env.nowPerf() - 1250; // rewindAt + 1500 - now = 250ms (> 100)
    assert.strictEqual(s.rewindLeft(), 250);
    s.rewindAt = env.nowPerf() - 1420; // rewindAt + 1500 - now = 80ms (<= 100)
    assert.strictEqual(s.rewindLeft(), 0);
    s.warming = false;

    // setHold seek(0) when localTime() > 0.2 (0.5s seeks to 0)
    s.seek(0.5);
    s.wantPaused = true; // prevent warmUp from seeking to 0.1
    s.setHold(3);
    assert.strictEqual(vp.time, 0);
    s.clearHold();
    s.destroy();

    // PageVideo seekAt 1500ms guard: at +800ms stale report still suppressed; at +1600ms accepted!
    const bili = env.makeScreen('https://www.bilibili.com/video/BV1xx411c7mD');
    await awaitSettled(bili.ready, 'bili seekAt bound');
    const pageGo = env.gameObjects.find(g => g.name === 'FireVPlayer_ScreenPage');
    bili.vp.time = 30;
    env.advanceClock(800); // < 1500ms -> far report (t=2) ignored!
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 2, dur: 120, paused: false, ended: false, seekN: 1, blocked: '' }) });
    assert.strictEqual(bili.vp.time, 30);
    env.advanceClock(800); // 1600ms > 1500ms -> accepted!
    pageGo.emit('browser-message', { detail: JSON.stringify({ from: 'fvp-bili', type: 'state', ready: true, t: 2, dur: 120, paused: false, ended: false, seekN: 1, blocked: '' }) });
    assert.strictEqual(bili.vp.time, 2);
    bili.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 8b) STALL_WINDOW_MS (60s vs 30s), stuckFor near-end (d - 2 vs d - 10), YT end detection (d - 3 vs d - 10),
  //     late-poll stall reset of smoothMs, afterStalls runs guard, and MAX_PICTURE_W (1921x1080)
  await runParity({}, async env => {
    // MAX_PICTURE_W = 1920 boundary (1921x1080 -> too big)
    const sWide = env.makeScreen('https://files.test/wide.mp4');
    await awaitSettled(sWide.ready, 'wide setup');
    const elW = env.videoElements[0];
    elW.videoWidth = 1921; elW.videoHeight = 1080;
    elW.onloadedmetadata();
    assert.deepStrictEqual(env.toBrowserCalls, [['https://files.test/wide.mp4', 'too big', null]]);
    sWide.destroy();
    env.toBrowserCalls.length = 0;

    const s = env.makeScreen('https://www.youtube.com/watch?v=ytbnds00001');
    await awaitSettled(s.ready, 'yt bounds setup');
    const vp = env.videoPlayers[env.videoPlayers.length - 1];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._props['PN.duration'] = 100;
    await env.tick(1000); // prepared

    // Late-poll stall reset: play 5s smoothly (smoothMs = 5000), then late poll 5s later advancing only 2s -> smoothMs resets to 0!
    for (let i = 1; i <= 5; i++) { vp._setTimeRaw(i); await env.tick(1000); }
    assert.strictEqual(s.smoothMs, 5000);
    // Simulate a late poll (advance clock 5000ms without ticking poll, then move vp.time +2 and poll)
    env.advanceClock(5000);
    vp._setTimeRaw(7);
    await s.poll();
    assert.strictEqual(s.smoothMs, 0, 'late poll with >= 2500ms gap resets smoothMs');
    assert.strictEqual(s.playedMs, 7000, 'playedMs still keeps the 2s played');
    // 5 more seconds of smooth play reaches only 5000ms -> still no youtubeNativePlayed!
    for (let i = 8; i <= 12; i++) { vp._setTimeRaw(i); await env.tick(1000); }
    assert.strictEqual(env.coreCalls.filter(([fn]) => fn === 'youtubeNativePlayed').length, 0);

    // YT end detection: stopping at t=94 (< 100 - 3) must NOT set endedAt!
    vp._setTimeRaw(94);
    await env.tick(1000);
    vp._props['PN.isPlaying'] = false;
    await env.tick(1000);
    assert.strictEqual(s.endedAt, undefined, 'YT stop at d-6 is not ended');

    // stuckFor near-end boundary: at t=95 (< d - 2) stuckFor > 0; at t=98.5 (>= d - 2) stuckFor === 0
    s.preparedAt = env.nowPerf() - 20000;
    s.lastMovedAt = env.nowPerf() - 4000;
    s.lastPlayPauseAt = undefined;
    s.lastSeekAt = undefined;
    s.baseTime = 95;
    assert.ok(s.stuckFor(env.nowPerf()) > 0, 'stuckFor > 0 at d-5');
    s.baseTime = 98.5;
    assert.strictEqual(s.stuckFor(env.nowPerf()), 0, 'stuckFor === 0 within 2s of end');

    // STALL_WINDOW_MS (60s): 3 stalls spaced at t, t+40s, t+50s (span 50s < 60s, > 30s) -> triggers afterStalls!
    s.baseTime = 20;
    s.stalls = [];
    s.stallsDone = false;
    s.inStall = false;
    const baseT = env.nowPerf();
    s.lastMovedAt = baseT - 3000;
    s.watchStalls(baseT); // stall 1
    assert.strictEqual(s.stalls.length, 1);
    s.inStall = false;
    s.lastMovedAt = baseT + 40000 - 3000;
    s.watchStalls(baseT + 40000); // stall 2 (40s later: inside 60s window!)
    assert.strictEqual(s.stalls.length, 2);
    s.inStall = false;
    // Also test afterStalls runs guard: hold checkAddresses, call resync(true) incrementing runs, then resolve -> ignored!
    const g = deferred();
    env.setYtSeen(() => g.promise);
    s.lastMovedAt = baseT + 50000 - 3000;
    s.watchStalls(baseT + 50000); // stall 3 -> calls afterStalls(false)!
    assert.strictEqual(s.stallsDone, true);
    s.resync(true); // increments runs!
    const dropsBefore = env.coreCalls.filter(([fn]) => fn === 'dropYouTubeQuality').length;
    g.resolve({ seen: true, mismatch: true });
    await env.flushMicrotasks();
    assert.strictEqual(env.coreCalls.filter(([fn]) => fn === 'dropYouTubeQuality').length, dropsBefore);
    assert.strictEqual(env.toBrowserCalls.length, 0, 'stale afterStalls from earlier run ignored');
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 8c) 50-entry eviction caps for ytSoundNoticed (setup + retryEarlierSound) and ytAudioPlayed,
  //     plus capsReady===false carry guard and soundTrial same('-','') check
  await runParity(() => {
    const noticed = new Map();
    const played = new Map();
    for (let i = 0; i < 50; i++) {
      noticed.set(`oldn_${String(i).padStart(6, '0')}`, 'de');
      played.set(`oldp_${String(i).padStart(6, '0')}`, 'en');
    }
    return {
      ytSoundNoticed: noticed,
      ytAudioPlayed: played,
      trackChoice: { audio: 'de' }
    };
  }, async env => {
    env.setYtResolve(async () => ({
      ok: true, n: 1, url: 'https://s/m.m3u8', m: 'm50', height: 720,
      audioTracks: [{ id: 'en', name: 'English' }], audio: 'en',
      captionTracks: [{ id: '.en', name: 'English' }], caption: '.en',
      capsLate: true
    }));
    // Carry matches tracks.caption, but capsLate=true -> capsReady=false -> carry MUST stay and NOT commit yet!
    env.core.ytCapsCarry = { id: 'ytcap500001', trackId: '.en' };
    const s = env.makeScreen('https://www.youtube.com/watch?v=ytcap500001');
    await awaitSettled(s.ready, 'cap 50 setup');
    assert.deepStrictEqual(env.core.ytCapsCarry, { id: 'ytcap500001', trackId: '.en' }, 'carry stays while capsReady is false');
    assert.strictEqual(env.coreCalls.filter(([fn]) => fn === 'chooseYouTubeTrack').length, 0);
    assert.strictEqual(env.core.ytSoundNoticed.size, 50);
    assert.strictEqual(env.core.ytSoundNoticed.has('oldn_000000'), false, 'ytSoundNoticed evicts oldest past 50');
    const vp = env.videoPlayers[0];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._setTimeRaw(1);
    await env.tick(1000);
    vp._setTimeRaw(2);
    await env.tick(1000);
    assert.strictEqual(env.core.ytAudioPlayed.size, 50);
    assert.strictEqual(env.core.ytAudioPlayed.has('oldp_000000'), false, 'ytAudioPlayed evicts oldest past 50');
    s.destroy();

    // retryEarlierSound also enforces 50-entry cap on ytSoundNoticed
    env.setSoundTrial({ was: 'es', playing: 'fr' });
    env.setTrackChoice({ audio: 'de' });
    const sRetry = env.makeScreen('https://www.youtube.com/watch?v=ytcap500002');
    await awaitSettled(sRetry.ready, 'retry cap 50');
    assert.strictEqual(env.core.ytSoundNoticed.size, 50);
    assert.strictEqual(env.core.ytSoundNoticed.has('oldn_000001'), false, 'retryEarlierSound evicts oldest past 50');
    sRetry.destroy();

    // soundTrial.playing === '-' treated as same as tracks.audio === '' -> soundFailed, NO rebuildNativeScreen!
    env.setSoundTrial({ was: 'de', playing: '-' });
    env.setTrackChoice({ audio: 'de' });
    env.setYtResolve(async () => ({
      ok: true, n: 3, url: 'https://s/m.m3u8', m: 'm51', height: 720,
      audioTracks: [{ id: 'en', name: 'English' }], audio: '',
      captionTracks: [], caption: ''
    }));
    const rebuildsBefore = env.coreCalls.filter(([fn]) => fn === 'rebuildNativeScreen').length;
    const sSame = env.makeScreen('https://www.youtube.com/watch?v=ytcap500003');
    await awaitSettled(sSame.ready, 'same unlabelled audio');
    assert.strictEqual(env.coreCalls.filter(([fn]) => fn === 'rebuildNativeScreen').length, rebuildsBefore, '"-" and "" are same unnamed stream');
    assert.ok(env.coreCalls.some(([fn, id, ok]) => fn === 'youtubeSoundSettled' && id === 'ytcap500003' && ok === false));
    sSame.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 8d) destroy() clears EVERY active timer (setupTimer, pollTimer, syncTimer, overlayTimer, countdownTimer,
  //     rewindTimer, readyTimer, settleTimer, resumeSyncTimer, startTimer) leaving 0 timers open!
  await runParity({}, async env => {
    // 1) setupTimer active during makeObject
    const sSetup = env.makeScreen('https://files.test/t-setup.mp4');
    assert.ok(sSetup.setupTimer != null);
    sSetup.destroy();
    assert.strictEqual(env.activeTimerCount(), 0, 'destroy clears setupTimer');

    // 2) All post-setup timers active simultaneously
    const s = env.makeScreen('https://files.test/t-all.mp4');
    await awaitSettled(s.ready, 'all timers setup');
    const vp = env.videoPlayers[env.videoPlayers.length - 1];
    vp._props['PN.isPrepared'] = true;
    vp._props['PN.isPlaying'] = true;
    vp._props['PN.duration'] = 200;
    await env.tick(1000); // prepared: pollTimer, syncTimer, overlayTimer, readyTimer active
    s.setHold(5); // countdownTimer + rewindTimer active
    s.clearHold(); // release to start settle/resume/start timers
    s.setHold(5); // re-arm countdownTimer + rewindTimer
    s.watchStart(env.nowPerf(), 0); // startTimer active
    s.handle({ path: env.Commands.PAUSE_STATE_CHANGED, data: { paused: false, currentTime: 10 } }); // resumeSyncTimer active
    s.requestSync(true);
    s.handle({ path: env.Commands.SYNC_TIME, data: { currentTrack: 0, currentTime: 10, clientTimestamp: env.nowDate() } }); // settleTimer active
    s.setHold(5); // re-arm countdownTimer + rewindTimer alongside everything else
    s.reportReadySoon(); // readyTimer active
    assert.ok(env.activeTimerCount() >= 8);
    s.destroy();
    assert.strictEqual(env.activeTimerCount(), 0, 'destroy clears every active timer');
  });
});

