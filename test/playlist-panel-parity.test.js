'use strict';
// Side-by-side behavioral parity tests: runs the ORIGINAL public/playlist-panel.js
// (test/fixtures/playlist-panel.orig.txt) and the TypeScript build (public/playlist-panel.js)
// against identical deterministic fakes for the BS SDK, Core, localStorage, timers, and clock,
// and asserts they produce identical UI trees, styles, SDK calls, messages, storage, and logs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = readSource(path.join(ROOT, 'test', 'fixtures', 'playlist-panel.orig.txt'));
const BUILT_SRC = readSource(path.join(ROOT, 'public', 'playlist-panel.js'));
const COMMANDS_SRC = readSource(path.join(ROOT, 'public', 'commands.js'));
const MEDIA_SRC = readSource(path.join(ROOT, 'public', 'media-sources.js'));
const I18N_SRC = readSource(path.join(ROOT, 'public', 'i18n.js'));
const FR_SRC = readSource(path.join(ROOT, 'public', 'i18n', 'fr.js'));
const QR_SRC = readSource(path.join(ROOT, 'public', 'qr.js'));

function roundNum(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return n;
  return Math.abs(n) < 1e-12 ? 0 : Number(n.toFixed(6));
}

function cleanVal(v) {
  if (v == null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return roundNum(v);
  if (Array.isArray(v)) return Array.from(v, cleanVal);
  if (typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (typeof v[k] === 'function') continue;
      out[k] = cleanVal(v[k]);
    }
    return out;
  }
  return String(v);
}

function cloneData(v) {
  return v == null ? v : JSON.parse(JSON.stringify(v));
}

// Creates a completely deterministic sandbox with fake timers, seeded Math.random, fake Date,
// fake localStorage, fake BS SDK, fake Core, fake FireLog, and optional FireSiteBrowser.
function createEnv(panelSrc, opts = {}) {
  let now = opts.startTime || 1700000000000;
  let randState = opts.seed || 123456789;
  const random = () => {
    randState = (1664525 * randState + 1013904223) >>> 0;
    return randState / 0x100000000;
  };

  // Fake deterministic timers
  let nextTimerId = 1;
  const timers = new Map();
  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    timers.set(id, { id, fn, at: now + Math.max(0, Number(ms) || 0), interval: null });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };
  const setIntervalFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const step = Math.max(1, Number(ms) || 1);
    timers.set(id, { id, fn, at: now + step, interval: step });
    return id;
  };
  const clearIntervalFake = id => { timers.delete(id); };

  const flushMicrotasks = async (rounds = 4) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };
  const tick = async ms => {
    const end = now + ms;
    await flushMicrotasks(2);
    while (true) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= end && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      now = earliest.at;
      if (earliest.interval != null) earliest.at = now + earliest.interval;
      else timers.delete(earliest.id);
      earliest.fn();
      await flushMicrotasks(2);
    }
    now = end;
    await flushMicrotasks(2);
  };

  // Fake Date constructor preserving Date.now()
  const RealDate = Date;
  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new RealDate(now).toString();
    if (args.length === 0) return new RealDate(now);
    return new RealDate(...args);
  }
  FakeDate.now = () => now;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  FakeDate.prototype = RealDate.prototype;

  // Fake Math with seeded random
  const FakeMath = Object.create(Math);
  FakeMath.random = random;

  // Fake localStorage
  const store = new Map(Object.entries(opts.storage || {}));
  const localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      if (opts.storageQuotaFail && k === opts.storageQuotaFail && String(v).length > 500) throw new Error('QuotaExceeded');
      store.set(String(k), String(v));
    },
    removeItem(k) { store.delete(String(k)); }
  };

  // Recorded logs, SDK calls, Core calls, Browser calls
  const logs = [];
  const sdkCalls = [];
  const coreCalls = [];
  const siteBrowserCalls = [];
  const elements = [];
  const gameObjects = [];
  let nextElId = 1;
  let nextGoId = 1;

  const fakeConsole = {
    log: (...a) => logs.push(['log', a.map(String).join(' ')]),
    warn: (...a) => logs.push(['warn', a.map(String).join(' ')]),
    error: (...a) => logs.push(['error', a.map(String).join(' ')])
  };

  // Fake UI element factory
  function makeElement(kind, parent) {
    const id = nextElId++;
    const handlers = {};
    const styles = {};
    const classes = new Set();
    const props = {};
    let focusCount = 0;

    const el = {
      __id: id,
      __kind: kind,
      __parentId: parent ? parent.__id : null,
      __handlers: handlers,
      SetStyles(s) { Object.assign(styles, s); },
      AddClass(c) { classes.add(c); },
      RemoveClass(c) { classes.delete(c); },
      OnClick(fn) { handlers.click = fn; },
      OnChange(fn) { handlers.change = fn; },
      OnMouseDown(fn) { handlers.mousedown = fn; },
      OnMouseMove(fn) { handlers.mousemove = fn; },
      OnMouseUp(fn) { handlers.mouseup = fn; },
      OnMouseEnter(fn) { handlers.mouseenter = fn; },
      OnMouseLeave(fn) { handlers.mouseleave = fn; },
      OnWheel(fn) { handlers.wheel = fn; },
      OnKeyDown(fn) { handlers.keydown = fn; },
      Focus() { focusCount++; },
      _value: '',
      __snapshot() {
        return {
          id,
          kind,
          parentId: this.__parentId,
          classes: [...classes].sort(),
          styles: cleanVal(styles),
          props: cleanVal(props),
          focusCount
        };
      }
    };
    const trackedProps = [
      'text', 'icon', 'iconPosition', 'variant', 'size', 'tone', 'image',
      'title', 'eyebrow', 'label', 'description', 'message',
      'choices', 'value', 'checked', 'count', 'interactive', 'placeholder',
      'minValue', 'maxValue', 'step', 'showValue', 'padding'
    ];
    for (const prop of trackedProps) {
      Object.defineProperty(el, prop, {
        configurable: true,
        enumerable: true,
        get() { return props[prop]; },
        set(v) {
          props[prop] = v;
          if (prop === 'value') el._value = v;
        }
      });
    }
    elements.push(el);
    return el;
  }

  // Fake BS SDK
  class Vector2 { constructor(x, y) { this.x = x; this.y = y; } }
  class Vector3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Vector4 { constructor(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } }

  class FakeUI {
    constructor(res, screenSpace) {
      this.res = res;
      this.screenSpace = screenSpace;
    }
    SetBackgroundColor(c) { sdkCalls.push(['ui.SetBackgroundColor', cleanVal(c)]); }
    CreateVisualElement(p) { return makeElement('VisualElement', p); }
    CreateLabel(text, p) { const el = makeElement('Label', p); if (text !== undefined) el.text = text; return el; }
    CreateButton(p) { return makeElement('Button', p); }
    CreateKitButton(p) { return makeElement('KitButton', p); }
    CreateKitIconButton(p) { return makeElement('KitIconButton', p); }
    CreateKitIcon(p) { return makeElement('KitIcon', p); }
    CreateKitScrollView(p) { return makeElement('KitScrollView', p); }
    CreateKitDropdown(p) { return makeElement('KitDropdown', p); }
    CreateKitSurface(p) { return makeElement('KitSurface', p); }
    CreateKitSectionHeader(p) { return makeElement('KitSectionHeader', p); }
    CreateKitOptionRow(p) { return makeElement('KitOptionRow', p); }
    CreateKitToggle(p) { return makeElement('KitToggle', p); }
    CreateKitChip(p) { return makeElement('KitChip', p); }
    CreateKitProgressBar(p) { return makeElement('KitProgressBar', p); }
    CreateKitSpinner(p) { return makeElement('KitSpinner', p); }
    CreateKitTabs(p) { return makeElement('KitTabs', p); }
    CreateKitSearchBar(p) { return makeElement('KitSearchBar', p); }
    CreateKitTextField(p) { return makeElement('KitTextField', p); }
    CreateKitEmptyState(p) { return makeElement('KitEmptyState', p); }
    CreateKitCountPill(p) { return makeElement('KitCountPill', p); }
  }
  if (opts.noSlider !== true) {
    FakeUI.prototype.CreateKitSlider = function (p) { return makeElement('KitSlider', p); };
  }
  if (opts.noUiKit) {
    FakeUI.prototype.CreateKitButton = undefined;
  }

  class FakeGameObject {
    constructor(cfg) {
      this.__id = nextGoId++;
      this.name = cfg.name;
      this.parentName = cfg.parent ? cfg.parent.name : null;
      this._events = {};
      this.transform = { localPosition: cfg.localPosition || null, localEulerAngles: cfg.localEulerAngles || null };
      sdkCalls.push(['GameObject', {
        name: cfg.name,
        parent: this.parentName,
        localPosition: cleanVal(cfg.localPosition),
        localEulerAngles: cleanVal(cfg.localEulerAngles),
        localScale: cleanVal(cfg.localScale)
      }]);
      gameObjects.push(this);
    }
    async Async() { return this; }
    async AddComponent(comp) {
      const kind = comp && comp.constructor ? comp.constructor.name : typeof comp;
      sdkCalls.push(['AddComponent', this.name, kind, cleanVal(comp && comp.__opts ? comp.__opts : {})]);
      return comp;
    }
    async SetLocalPosition(pos) {
      if (opts.failSetLocalPos && opts.failSetLocalPos(this.name, pos)) throw new Error('pos-fail');
      this.transform.localPosition = pos;
      sdkCalls.push(['SetLocalPosition', this.name, cleanVal(pos)]);
    }
    async SetLocalEulerAngles(e) {
      if (opts.failSetLocalEuler && opts.failSetLocalEuler(this.name, e)) throw new Error('euler-fail');
      this.transform.localEulerAngles = e;
      sdkCalls.push(['SetLocalEulerAngles', this.name, cleanVal(e)]);
    }
    async SetNetworkId(id) { sdkCalls.push(['SetNetworkId', this.name, id]); }
    async SetLayer(layer) { sdkCalls.push(['SetLayer', this.name, layer]); }
    async WatchTransform(props, cb) {
      this._watchCb = cb;
      if (/PlaylistHand_/.test(this.name)) return; // only while the panel is open: see lighter.test.js
      sdkCalls.push(['WatchTransform', this.name, cleanVal(props)]);
    }
    async ReleaseGrab() { sdkCalls.push(['ReleaseGrab', this.name]); return true; }
    On(ev, fn) { (this._events[ev] = this._events[ev] || []).push(fn); }
    emit(ev, detail) { (this._events[ev] || []).forEach(fn => fn({ detail })); }
    Destroy() { sdkCalls.push(['Destroy', this.name]); }
  }

  class Comp { constructor(o) { this.__opts = o; } }
  class Rigidbody extends Comp {
    constructor(o) {
      super(o);
      this._kinematic = o.isKinematic;
    }
    get isKinematic() { return this._kinematic; }
    set isKinematic(v) { this._kinematic = v; sdkCalls.push(['Rigidbody.isKinematic', v]); }
    set velocity(v) { sdkCalls.push(['Rigidbody.velocity', cleanVal(v)]); }
    set angularVelocity(v) { sdkCalls.push(['Rigidbody.angularVelocity', cleanVal(v)]); }
  }
  class Grababble extends Comp {}
  class GrabHandle extends Comp {}
  class Sphere extends Comp {}
  class Box extends Comp {}
  class Material extends Comp {}
  class SphereCollider extends Comp {}
  class BoxCollider extends Comp {}
  class Browser extends Comp {}

  const BS = {
    Vector2, Vector3, Vector4,
    GameObject: FakeGameObject,
    UI: FakeUI,
    Browser: opts.noBrowser ? undefined : Browser,
    Rigidbody: opts.noRigidbody ? undefined : Rigidbody,
    Grababble: opts.useGrabHandleFallback ? undefined : Grababble,
    GrabHandle,
    Sphere: opts.useBoxFallback ? undefined : Sphere,
    Box,
    Material,
    SphereCollider: opts.useBoxFallback ? undefined : SphereCollider,
    BoxCollider,
    PN: { position: 'position', rotation: 'rotation' },
    L: { Grabbable: 20 },
    BSGrabType: { Soft: 3 },
    LegacyAttachmentPosition: { LEFT_HAND: 2, RIGHT_HAND: 3 },
    HandSide: { LEFT: 0, RIGHT: 1 },
    ButtonType: { TRIGGER: 1 }
  };

  // Fake BanterScene
  const sceneEvents = {};
  const scene = {
    localUser: { uid: 'uid-local-1' },
    StartTTS: arg => { sdkCalls.push(['scene.StartTTS', cleanVal(arg)]); },
    StopTTS: id => { sdkCalls.push(['scene.StopTTS', id]); },
    LegacyAttachObject: async (go, uid, attach) => { sdkCalls.push(['scene.LegacyAttachObject', go.name, uid, attach]); },
    On(ev, fn) { (sceneEvents[ev] = sceneEvents[ev] || []).push(fn); },
    Off(ev, fn) { sceneEvents[ev] = (sceneEvents[ev] || []).filter(f => f !== fn); },
    emit(ev, detail) { (sceneEvents[ev] || []).slice().forEach(fn => fn({ detail })); }
  };

  // Fake FireLog
  const logLines = opts.logLines ? opts.logLines.slice() : ['10:00:01 [Core] Connected.', '10:00:02 [Core] Playing song.'];
  const logListeners = new Set();
  const FireLog = {
    lines(n) { return n ? logLines.slice(-n) : logLines.slice(); },
    listen(fn) { logListeners.add(fn); return () => logListeners.delete(fn); },
    async share(origin, about) {
      coreCalls.push(['FireLog.share', origin, cleanVal(about)]);
      if (opts.shareLogFail) return { ok: false, reason: 'server offline' };
      return { ok: true, code: 'ABC1234', url: `${origin}/log/ABC1234` };
    },
    pushLine(line) { logLines.push(line); logListeners.forEach(fn => fn()); }
  };

  // Fake FireSiteBrowser (installed on demand via setupScript('site-browser') or preinstalled)
  class FakeSiteBrowser {
    constructor(core, browserOpts) {
      this.core = core;
      this.opts = browserOpts;
      siteBrowserCalls.push(['new', { parent: browserOpts.parent && browserOpts.parent.name, position: cleanVal(browserOpts.position) }]);
    }
    static width() { return 1.6; }
    static height() { return 1.0; }
    async open(site, query) {
      siteBrowserCalls.push(query ? ['open', site, query] : ['open', site]);
      if (opts.failBrowseOpen) throw new Error('open failed');
    }
    async moveTo(pos) { siteBrowserCalls.push(['moveTo', cleanVal(pos)]); }
    offer(o) { siteBrowserCalls.push(['offer', cleanVal(o)]); }
    destroy() { siteBrowserCalls.push(['destroy']); }
  }

  // Build sandbox
  const window = {
    isBanter: opts.isBanter !== false,
    user: opts.user !== undefined ? cloneData(opts.user) : { id: 'u1', name: 'Alice' },
    location: { search: '' },
    FireVPlayer: opts.fireVPlayer
      ? cloneData(opts.fireVPlayer)
      : { build: '2026-12-27 (test)', builds: { core: '2026-12-27 (test)', 'playlist-panel': '2026-12-27 (test)' } }
  };

  const sandbox = {
    window,
    BS: opts.noBS ? undefined : BS,
    console: fakeConsole,
    localStorage,
    setTimeout: setTimeoutFake,
    fetch: opts.fetch || (() => new Promise(() => {})),
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: clearIntervalFake,
    Date: FakeDate,
    Math: FakeMath,
    URL,
    URLSearchParams,
    Intl,
    navigator: { language: 'en-US', languages: ['en-US', 'en'], userAgent: 'TestAgent/1.0' },
    location: { origin: 'https://space.example' },
    FireLog
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  vm.runInContext(COMMANDS_SRC, sandbox, { filename: 'commands.js' });
  vm.runInContext(MEDIA_SRC, sandbox, { filename: 'media-sources.js' });
  window.MediaSources = vm.runInContext('MediaSources', sandbox);
  if (opts.noI18n !== true) {
    vm.runInContext(I18N_SRC, sandbox, { filename: 'i18n.js' });
  }
  if (opts.preloadedSiteBrowser) {
    sandbox.FireSiteBrowser = FakeSiteBrowser;
  }

  // Load the panel script under test (stamped if opts.fireVPlayer.build set)
  const stampedPanelSrc = opts.stampBuild
    ? panelSrc.replace(/__FVP_BUILD__/g, opts.stampBuild)
    : panelSrc;
  vm.runInContext(stampedPanelSrc, sandbox, { filename: 'playlist-panel.js' });
  const Commands = vm.runInContext('Commands', sandbox);
  const FirePlaylistPanel = vm.runInContext('FirePlaylistPanel', sandbox);

  // Fake Core
  const listeners = new Set();
  let wsConnected = true;
  let headPose = opts.headPose ? cloneData(opts.headPose) : { source: 'marker', position: { x: 0, y: 1.6, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  let liveEndVal = 0;
  let audioModeVal = '3d';
  let fadeVal = true;
  let handPlaceIdx = 0;
  const handPlaces = ['Left hand', 'Right hand', 'Off'];
  let youtubeTracksVal = opts.youtubeTracks ? cloneData(opts.youtubeTracks) : null;
  let ytCaptionsMissing = !!opts.ytCaptionsMissing;

  const core = {
    params: Object.assign({
      position: '0 2 -3',
      rotation: '0 0 0',
      scale: '2 2 1',
      volume: 60,
      mute: 'false',
      instance: 'room-abc',
      playlist: opts.defaultPlaylist || 'PLdefault123',
      'hand-controls': opts.handControls ? 'true' : 'false',
      'youtube-native': 'true',
      'youtube-po-token': null
    }, cloneData(opts.params) || {}),
    isKaraoke: !!opts.karaoke,
    blocked: !!opts.blocked,
    allowMature: !!opts.allowMature,
    allowUntrusted: !!opts.allowUntrusted,
    autoSync: false,
    captions: true,
    defaultMode: opts.karaoke ? 'karaoke' : 'playlist',
    modeOverride: opts.modeOverride || null,
    serverVersion: '2026-12-27 (abc1234)',
    hostUrl: 'player.example',
    extraButtonRowNumbers: opts.extraButtonRowNumbers ? cloneData(opts.extraButtonRowNumbers) : [],
    karaokeSearchOptions: opts.karaokeSearchOptions ? cloneData(opts.karaokeSearchOptions) : undefined,
    nowPlaying: null,
    previewVideo: null,
    nativeScreen: opts.nativeScreen ? cloneData(opts.nativeScreen) : null,
    youtubeNativeOff: false,
    ytResolver: { isReady: true, failed: null },
    tubiLookup: null,
    currentScript: { attributes: [{ name: 'src', value: 'https://player.example/playlist.js' }, { name: 'instance', value: 'room-abc' }] },
    handPose: opts.handPose ? cloneData(opts.handPose) : null,
    singerPose: opts.singerPose ? cloneData(opts.singerPose) : null,
    singerLayout: opts.singerLayout ? cloneData(opts.singerLayout) : null,
    viewerResolution: null,
    ws: { id: 1 },
    player: opts.player !== undefined ? cloneData(opts.player) : {
      host: { id: 'u1', name: 'Alice' },
      playlist: [],
      waiting: [],
      players: [],
      lists: [],
      currentTrack: 0,
      currentTime: 0,
      lastStartTime: now / 1000,
      duration: 0,
      paused: false,
      locked: false,
      canTakeOver: true,
      canVote: false,
      autoAdvance: false
    },
    addMessageListener(fn) { listeners.add(fn); },
    removeMessageListener(fn) { listeners.delete(fn); },
    async setupScript(_cb, name) {
      coreCalls.push(['setupScript', name]);
      if (opts.failScripts && opts.failScripts.includes(name)) throw new Error(`failed to load ${name}`);
      if (name === 'i18n/fr') {
        vm.runInContext(FR_SRC, sandbox, { filename: 'i18n/fr.js' });
        return;
      }
      if (name === 'qr') {
        vm.runInContext(QR_SRC, sandbox, { filename: 'qr.js' });
        return;
      }
      if (name === 'site-browser') {
        sandbox.FireSiteBrowser = FakeSiteBrowser;
        return;
      }
    },
    assetUrl(file) { return `https://assets.example/${file}`; },
    getProtocol() { return 'https'; },
    sendMessage(msg) {
      coreCalls.push(['sendMessage', cleanVal(msg)]);
      return wsConnected;
    },
    sendBrowserMessage(msg) {
      coreCalls.push(['sendBrowserMessage', cleanVal(msg)]);
    },
    connected() { return wsConnected; },
    requestState() { coreCalls.push(['requestState']); return wsConnected; },
    openPage(url) { coreCalls.push(['openPage', url]); return opts.openPageFails !== true; },
    openPlaylistPage() { coreCalls.push(['openPlaylistPage']); },
    playlistUnavailable(reason) { coreCalls.push(['playlistUnavailable', reason]); },
    showToast(text, dur) { coreCalls.push(['showToast', text, dur]); },
    banterScene() { return scene; },
    async isVR() { return !!opts.vr; },
    headPose() { return headPose; },
    async freshHeadPose() { coreCalls.push(['freshHeadPose']); return headPose; },
    positionIsSet(attr) { return !!core.params[attr] && core.params[attr] !== '0 0 0'; },
    async makeObject(name, o) {
      coreCalls.push(['makeObject', name, cleanVal({ parent: o && o.parent && o.parent.name, position: o && o.position, rotation: o && o.rotation, scale: o && o.scale, layer: o && o.layer })]);
      if (opts.failDonateMake) throw new Error('makeObject failed');
      return new FakeGameObject({ name, parent: o && o.parent, localPosition: o && o.position });
    },
    destroyObject(go) { coreCalls.push(['destroyObject', go && go.name]); if (go && go.Destroy) go.Destroy(); },
    async addComponent(go, comp) {
      coreCalls.push(['addComponent', go && go.name, comp && comp.__name]);
      return comp;
    },
    bsComponent(name, settings, oldName, oldArgs) {
      coreCalls.push(['bsComponent', name, cleanVal(settings), oldName]);
      return {
        __name: name,
        ToggleInteraction(on) { coreCalls.push(['component.ToggleInteraction', on]); }
      };
    },
    back() { coreCalls.push(['back']); },
    forward() { coreCalls.push(['forward']); },
    reloadScreen() { coreCalls.push(['reloadScreen']); },
    volume(up) { core.params.volume = Math.max(0, Math.min(100, core.params.volume + (up ? 5 : -5))); coreCalls.push(['volume', up, core.params.volume]); },
    setOwnVolume(v) { core.params.volume = v; coreCalls.push(['setOwnVolume', v]); },
    mute() { core.params.mute = core.params.mute === 'true' ? 'false' : 'true'; coreCalls.push(['mute', core.params.mute]); },
    heardVolume() { return core.params.volume; },
    updateHandVolume() { coreCalls.push(['updateHandVolume']); },
    setCaptions(on) { core.captions = on; coreCalls.push(['setCaptions', on]); },
    setYouTubeAudio(id) { coreCalls.push(['setYouTubeAudio', id]); },
    setYouTubeCaptions(id, retry) { coreCalls.push(['setYouTubeCaptions', id, !!retry]); },
    youtubeTracks() { return youtubeTracksVal; },
    youtubeCaptionsMissing() { return ytCaptionsMissing; },
    screenLink() { return (core.player && core.player.playlist && core.player.playlist[core.player.currentTrack] && core.player.playlist[core.player.currentTrack].link) || ''; },
    screenResolution() { return core.viewerResolution || 1280; },
    defaultResolution() { return 1280; },
    screenResolutionChoices() { return [640, 960, 1920]; },
    setScreenResolution(w) { core.viewerResolution = w; coreCalls.push(['setScreenResolution', w]); },
    audioMode() { return audioModeVal; },
    setAudioMode(m) { audioModeVal = m; coreCalls.push(['setAudioMode', m]); },
    fadeOn() { return fadeVal; },
    setFade(f) { fadeVal = f === 'on'; coreCalls.push(['setFade', f]); },
    handPlaceLabel() { return handPlaces[handPlaceIdx]; },
    async nextHandPlace() { handPlaceIdx = (handPlaceIdx + 1) % handPlaces.length; coreCalls.push(['nextHandPlace', handPlaces[handPlaceIdx]]); },
    setModeOverride(m) { coreCalls.push(['setModeOverride', m]); return opts.modeOverrideReturn !== undefined ? opts.modeOverrideReturn : true; },
    adminTakeOver() { coreCalls.push(['adminTakeOver']); return opts.adminTakeOverReturn !== undefined ? opts.adminTakeOverReturn : true; },
    liveEnd(serverNow) { return liveEndVal > 0 ? liveEndVal : 0; },
    liveRange(serverNow) { return liveEndVal > 0 ? { start: Math.max(0, liveEndVal - 43200), end: liveEndVal } : null; },
    liveTimeText(t, range, tc) { const behind = range.end - t; return behind < 15 ? 'LIVE' : `-${tc(behind)} / LIVE`; },
    atLivePoint(t, range) { return !!range && range.end - t < 15; },
    getId(url) { return window.MediaSources.youtubeId(url) || null; },
    getPlaylistId(s) {
      const m = /[?&]list=([A-Za-z0-9_-]+)/.exec(String(s || ''));
      if (m) return m[1];
      return /^PL[A-Za-z0-9_-]{8,}$/.test(String(s || '')) ? String(s) : null;
    },
    getListLink(s) {
      const str = String(s || '');
      if (/\.(txt|m3u)(\?|$)/i.test(str)) return str;
      const m = window.MediaSources.detect(str);
      if (m && m.type === 'tubi' && m.kind === 'series') return str;
      return null;
    },
    getSavedLists() { return opts.savedLists ? opts.savedLists.map(x => Object.assign({}, x)) : [{ id: 'PLdefault123', label: 'Default List', isDefault: true }]; },
    listLabel(id) { return `List:${String(id).slice(0, 20)}`; },
    startPreview(v) { core.previewVideo = v; coreCalls.push(['startPreview', cleanVal(v)]); },
    stopPreview() { core.previewVideo = null; coreCalls.push(['stopPreview']); },
    tubiResolver: opts.tubiResolver ? async () => opts.tubiResolver : undefined
  };

  const panel = new FirePlaylistPanel(core);

  return {
    panel,
    core,
    window,
    BS,
    Commands,
    scene,
    FireLog,
    elements,
    gameObjects,
    tick,
    flushMicrotasks,
    setConnected(v) { wsConnected = v; },
    setHeadPose(h) { headPose = h; },
    setLiveEnd(v) { liveEndVal = v; },
    setYouTubeTracks(t, missing = false) { youtubeTracksVal = t; ytCaptionsMissing = missing; },
    advanceClock(ms) { now += ms; },
    dispatch(msg) { listeners.forEach(fn => fn(msg)); },
    click(el) { assert.ok(el && el.__handlers && el.__handlers.click, 'element has click handler'); el.__handlers.click(); },
    change(el, value) { assert.ok(el && el.__handlers && el.__handlers.change, 'element has change handler'); el.__handlers.change({ value }); },
    mouseDown(el, e) { el.__handlers.mousedown(e); },
    mouseMove(el, e) { el.__handlers.mousemove(e); },
    mouseUp(el, e) { el.__handlers.mouseup(e); },
    mouseEnter(el) { el.__handlers.mouseenter(); },
    mouseLeave(el) { el.__handlers.mouseleave(); },
    wheel(el, e) { el.__handlers.wheel(e); },
    keyDown(el, e) { el.__handlers.keydown(e); },
    findGo(name) { return gameObjects.find(g => g.name === name); },
    snapshot() {
      const storageObj = {};
      for (const k of [...store.keys()].sort()) storageObj[k] = store.get(k);
      return {
        sdkCalls,
        coreCalls,
        siteBrowserCalls,
        logs,
        storage: storageObj,
        elements: elements.map(e => e.__snapshot()),
        panelFields: cleanVal({
          visible: panel.visible,
          built: panel.built,
          failed: panel.failed,
          view: panel.view,
          tab: panel.tab,
          page: panel.page,
          searchPage: panel.searchPage,
          listsPage: panel.listsPage,
          theme: panel.theme,
          accent: panel.accent,
          placement: panel.placement,
          moverHidden: panel.moverHidden,
          searchQuery: panel.searchQuery,
          searchSource: panel.searchSource,
          searchResults: panel.searchResults,
          searchHidden: panel.searchHidden,
          recentSearches: panel.recentSearches,
          userLists: panel.userLists,
          clockSkew: panel.clockSkew,
          autoSync: panel.autoSync,
          pasteCode: panel.pasteCode || null,
          openListId: panel.openListId,
          logUrl: panel.logUrl || '',
          rootLocal: panel.rootLocal || null,
          moverLocal: panel.moverLocal || null,
          rowCount: panel.rows ? panel.rows.length : 0
        })
      };
    }
  };
}

// Runs `fn(env)` identically on the original and the TypeScript build and asserts exact parity.
async function runParity(opts, fn) {
  const orig = createEnv(ORIG_SRC, opts);
  await fn(orig);
  await orig.flushMicrotasks();
  const origSnap = orig.snapshot();

  const built = createEnv(BUILT_SRC, opts);
  await fn(built);
  await built.flushMicrotasks();
  const builtSnap = built.snapshot();

  assert.deepStrictEqual(builtSnap.panelFields, origSnap.panelFields, 'panelFields differ');
  assert.deepStrictEqual(builtSnap.storage, origSnap.storage, 'localStorage differs');
  assert.deepStrictEqual(builtSnap.coreCalls, origSnap.coreCalls, 'core calls differ');
  assert.deepStrictEqual(builtSnap.siteBrowserCalls, origSnap.siteBrowserCalls, 'siteBrowser calls differ');
  assert.deepStrictEqual(builtSnap.sdkCalls, origSnap.sdkCalls, 'SDK calls differ');
  assert.deepStrictEqual(builtSnap.logs, origSnap.logs, 'console logs differ');
  assert.deepStrictEqual(builtSnap.elements, origSnap.elements, 'UI elements and styles differ');
  return { orig, built, snap: builtSnap };
}

// ---------------------------------------------------------------- tests

test('parity: playlist mode build, row pool growth, open, close, and destroy', async () => {
  const { snap } = await runParity({
    handControls: true,
    allowUntrusted: true,
    extraButtonRowNumbers: [1],
    params: {
      'playlist-panel-1-position': '3 1.5 -2',
      'playlist-panel-1-rotation': '0 45 0',
      'button-1-rotation': '0 10 0',
      'singer-panel-position': '-2 1.2 -1'
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    // Let row pool finish growing from FIRST_ROWS (8) to LIST_WINDOW (20)
    await env.tick(500);
    await env.panel.close();
    env.panel.destroy();
  });
  assert.equal(snap.panelFields.rowCount, 20);
  assert.equal(snap.panelFields.built, false);
});

test('parity: build fallbacks (GrabHandle + Box, no slider, no UI Kit, destroy during build)', async () => {
  await runParity({ useGrabHandleFallback: true, useBoxFallback: true, noSlider: true }, async env => {
    await env.panel.build();
    await env.panel.open();
    await env.tick(150);
  });

  // Without UI Kit, the built panel marks itself failed and notifies Core instead of opening a 2D page.
  const failEnv = createEnv(BUILT_SRC, { noUiKit: true });
  await failEnv.panel.build();
  await failEnv.panel.toggle();
  await failEnv.flushMicrotasks();
  const failSnap = failEnv.snapshot();
  failEnv.panel.destroy();
  assert.equal(failSnap.panelFields.failed, true);
  assert.ok(failSnap.coreCalls.some(c => c[0] === 'playlistUnavailable' && c[1] === 'failed'));
  assert.ok(!failSnap.coreCalls.some(c => c[0] === 'openPlaylistPage' || c[0] === 'openPage'));

  await runParity({}, async env => {
    const p = env.panel.build();
    env.panel.destroy();
    await p;
  });
});

test('parity: karaoke mode build, singer queue, preview, sing, restart/stop, and host controls', async () => {
  const track = {
    link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    title: 'Never Gonna Give You Up',
    duration: 213000,
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hq720.jpg',
    user: { id: 'u2', name: 'Bob' }
  };
  await runParity({
    karaoke: true,
    karaokeSearchOptions: ['karaoke', 'lyrics', 'silence'],
    user: { id: 'u1', name: 'Alice' },
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist: [track],
      players: [
        { id: 'u2', name: 'Bob', v: { link: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', title: 'Song A', duration: 180000 }, a: true },
        { id: 'u3', name: 'Carol', v: { link: 'https://www.youtube.com/watch?v=bbbbbbbbbbb', title: 'Song B', duration: 200000 }, a: false }
      ],
      currentTrack: 0,
      currentTime: 30,
      lastStartTime: 1699999970,
      duration: 213,
      paused: false,
      locked: false,
      canTakeOver: false,
      autoAdvance: true
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    await env.tick(200);
    // Click restart & stop
    env.click(env.panel.restartBtn);
    env.advanceClock(400);
    env.click(env.panel.stopBtn);
    env.advanceClock(400);
    // Click singer queue actions (Sing on row 0, Approve on waiting row 1)
    env.click(env.panel.rows[0].buttons[0]);
    env.advanceClock(400);
    env.click(env.panel.rows[1].buttons[0]);
    env.advanceClock(400);
    // Open search, use karaoke option, receive results, preview & sing it
    env.panel.openSearch();
    env.panel.searchOption('lyrics');
    env.panel.searchOption('silence');
    env.dispatch({
      path: env.Commands.SEARCH_RESULTS,
      searchId: env.panel.searchId,
      data: [{ link: 'https://www.youtube.com/watch?v=ccccccccccc', title: 'Silent Track', duration: 60000, channel: { name: 'Ch' } }]
    });
    await env.tick(200);
    // Preview on search row 0, then Sing It from preview bar
    env.click(env.panel.rows[0].buttons[0]);
    env.advanceClock(400);
    env.click(env.panel.previewSingBtn);
    await env.tick(200);
    // More view Auto Advance toggle
    env.panel.setView('more');
    env.change(env.panel.autoAdvanceBtn, false);
    await env.tick(100);
  });
});

test('parity: playlist rendering, pagination, voting, waiting videos, progress seek, live stream, and replacement prompt', async () => {
  const playlist = Array.from({ length: 25 }, (_, i) => ({
    link: `https://www.youtube.com/watch?v=vid${String(i).padStart(8, '0')}`,
    title: `Video ${i + 1}`,
    duration: (120 + i * 10) * 1000,
    thumbnail: `https://i.ytimg.com/vi/vid${String(i).padStart(8, '0')}/hqdefault.jpg`,
    user: { id: i % 2 ? 'u2' : 'u1', name: i % 2 ? 'Bob' : 'Alice' },
    votes: i
  }));
  await runParity({
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist,
      waiting: [{ id: 'u2', name: 'Bob', v: { link: 'https://www.youtube.com/watch?v=wait0000001', title: 'Waiting Song', duration: 90000 } }],
      currentTrack: 0,
      currentTime: 45,
      lastStartTime: 1699999955,
      duration: 120,
      paused: false,
      locked: false,
      canTakeOver: false,
      canVote: false
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    await env.tick(500); // grow all 20 rows + scroll reset
    // Paginate forward, last, back, first, Now
    env.click(env.panel.nextPageBtn);
    env.advanceClock(400);
    env.click(env.panel.lastPageBtn);
    env.advanceClock(400);
    // Waiting video row is at the end (index 25 -> visible on last page)
    const waitSlot = env.panel.rows.find(s => s.title.text === 'Waiting Song');
    assert.ok(waitSlot, 'waiting row rendered');
    env.click(waitSlot.buttons[0]); // Approve
    env.advanceClock(400);
    env.click(env.panel.firstPageBtn);
    env.advanceClock(400);
    env.click(env.panel.nowBtn);
    await env.tick(200);
    // Radio nowPlaying banner
    env.core.nowPlaying = { link: playlist[0].link, text: 'DJ Mix', start: env.core.player.lastStartTime };
    env.panel.render();
    // Enable voting and re-render
    env.core.player.canVote = true;
    env.panel.render();
    env.click(env.panel.rows[1].buttons[1]); // Up vote
    env.advanceClock(400);
    env.click(env.panel.rows[1].buttons[2]); // Down vote
    env.advanceClock(400);
    // Progress bar drag seek (VOD)
    env.mouseDown(env.panel.progHit, { button: 0, clientX: 400 });
    env.mouseMove(env.panel.progHit, { clientX: 600 });
    env.mouseUp(env.panel.progHit, { clientX: 600 });
    // Live stream mode + Go Live + live drag seek
    env.setLiveEnd(100000);
    env.core.player.lastStartTime = (Date.now() / 1000) - 99900;
    env.panel.updateTime();
    env.mouseDown(env.panel.progHit, { button: 0, clientX: 200 });
    env.mouseUp(env.panel.progHit, { clientX: 200 });
    env.click(env.panel.goLiveBtn);
    env.advanceClock(400);
    // Replacement suggestion prompt
    env.dispatch({
      path: env.Commands.SHOW_REPLACE_PROMPT,
      data: { original: playlist[0], alternative: { link: 'https://www.youtube.com/watch?v=alt00000001', title: 'Alt Video' } }
    });
    await env.tick(150);
    env.click(env.panel.replaceConfirmBtn);
    // Trigger thumb reapply timers
    await env.tick(6000);
  });
});

test('parity: search, cache hit/restore/clear, mature filtering, stale searchId, timeout, error, and Tubi local search', async () => {
  const tubiResolver = {
    async search(q) {
      if (q === 'fallback') return [];
      return [
        { link: 'https://tubitv.com/movies/12345', title: 'Family Film', duration: 5400000, thumbnail: 'https://canvas-lb.tubitv.com/pic.jpg', mature: false },
        { link: 'https://tubitv.com/movies/99999', title: 'Adult Film', duration: 5400000, mature: true },
        { link: 'https://tubitv.com/series/55555', title: 'Cool Series' }
      ];
    },
    async stream(link) {
      return { ok: true, title: 'Resolved Film', duration: 5000000, thumbnail: 'https://canvas-lb.tubitv.com/p2.jpg', mature: false };
    },
    async series() { return null; }
  };
  await runParity({ allowUntrusted: true, tubiResolver }, async env => {
    await env.panel.build();
    await env.panel.open();
    // Search nudge pulsing before opening search
    await env.tick(1100);
    env.click(env.panel.searchNudgeBtn);
    env.advanceClock(400);
    // Short query error
    env.panel.setSearchText('a');
    env.panel.doSearch();
    // Normal YouTube search + stale reply ignored + real reply cached
    env.panel.setSearchText('synthwave');
    env.panel.doSearch();
    const id1 = env.panel.searchId;
    env.dispatch({ path: env.Commands.SEARCH_RESULTS, searchId: id1 - 1, data: [{ link: 'https://youtu.be/stale000001', title: 'Stale' }] });
    await env.tick(2000); // Searching... 1s, 2s
    env.dispatch({
      path: env.Commands.SEARCH_RESULTS,
      searchId: id1,
      hidden: 2,
      data: [{ link: 'https://www.youtube.com/watch?v=synth000001', title: 'Synthwave Mix', duration: 300000, channel: { name: 'Retro' } }]
    });
    await env.tick(200);
    // Add video & Play Next from search row
    env.click(env.panel.rows[0].buttons[1]); // + Add
    env.advanceClock(400);
    env.click(env.panel.rows[0].buttons[2]); // Next
    env.advanceClock(400);
    // Repeat same search -> instant cache hit!
    env.panel.doSearch();
    // Tubi local search (with mature filter + series row button + tubi picture proxy thumbUrl)
    env.panel.pickSource('tubi');
    env.panel.setSearchText('comedy');
    env.panel.doSearch();
    await env.flushMicrotasks();
    await env.tick(200);
    // Tubi local fallback to server + server ERROR
    env.panel.setSearchText('fallback');
    env.panel.doSearch();
    await env.flushMicrotasks();
    env.dispatch({ path: env.Commands.ERROR, searchId: env.panel.searchId, data: { message: 'Search busy' } });
    await env.tick(200);
    // Search timeout at 120s
    env.panel.pickSource('youtube');
    env.panel.setSearchText('never answers');
    env.panel.doSearch();
    await env.tick(121000);
    // Screen Share empty state
    env.panel.clearResults();
    env.panel.pickSource('screen');
    env.panel.render();
    // Clear recent & cache
    env.panel.clearRecent();
  });
});

test('parity: saved lists, preview queue cap, socket reset, expiry timeout, pasted playlist prompt, and Tubi series', async () => {
  const tubiResolver = {
    async search() { return null; },
    async stream() { return null; },
    async series(id) {
      if (id.includes('adult')) return { title: 'Adult Show', mature: true, items: [{ link: 'https://tubitv.com/tv-shows/1', title: 'Ep 1', mature: true }] };
      return {
        title: 'Space Show',
        partial: true,
        truncated: true,
        items: [
          { link: 'https://tubitv.com/tv-shows/101', title: 'Episode 1', duration: 1500000 },
          { link: 'https://tubitv.com/tv-shows/102', title: 'Episode 2', duration: 1500000, mature: true }
        ]
      };
    }
  };
  await runParity({
    tubiResolver,
    params: { 'legacy-instance': 'old-room' },
    storage: { 'fvpSavedLists:old-room': JSON.stringify([{ id: 'PLlegacy0001', label: 'Legacy Saved' }]) },
    savedLists: [
      { id: 'PLdef1', label: 'Def 1', isDefault: true },
      { id: 'PLdef2', label: 'Def 2' },
      { id: 'PLdef3', label: 'Def 3' },
      { id: 'PLdef4', label: 'Def 4' }
    ],
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist: [],
      lists: [{ id: 'sh1', link: 'PLshared001', title: 'Shared Tunes', by: { id: 'u2', name: 'Bob' } }],
      currentTrack: 0,
      locked: false,
      canTakeOver: false
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    // Open Lists tab -> queues previews, max 3 in flight
    env.panel.setTab('lists');
    // Answer one preview -> pumps next waiting one
    env.dispatch({
      path: env.Commands.LIST_PREVIEW_RESULT,
      data: {
        id: 'PLdef1',
        title: 'Default Hits',
        items: [
          { link: 'https://drive.google.com/file/d/1234567890ab/view', title: 'Drive Clip', duration: 60000 },
          { link: 'https://www.dropbox.com/s/abc/clip.mp4', title: 'Dropbox Clip', duration: 60000 },
          { link: 'https://archive.org/details/classicfilm', title: 'Archive Film', duration: 60000 }
        ],
        skipped: 1
      }
    });
    await env.tick(150);
    // Expand PLdef1 and verify item rows
    env.panel.toggleList('PLdef1');
    await env.tick(200);
    // Socket reconnect re-queues in-flight previews
    env.core.ws = { id: 2 };
    env.dispatch({ path: env.Commands.PLAYBACK_UPDATE, data: { type: 'initial-sync' } });
    // Let remaining previews time out after 120s
    await env.tick(121000);
    // Paste a YouTube watch+list URL -> prompt -> answer 'save', 'video', 'append', 'replace', 'share'
    env.panel.linkQuery = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLpasted12345';
    env.panel.addLink();
    env.dispatch({
      path: env.Commands.LIST_PREVIEW_RESULT,
      data: { id: 'PLpasted12345', title: 'Pasted Mix', items: [{ link: 'https://youtu.be/dQw4w9WgXcQ', title: 'Track' }] }
    });
    await env.tick(150);
    env.panel.answerListPrompt('save');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLpasted12345');
    env.panel.answerListPrompt('video');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLpasted12345');
    env.panel.answerListPrompt('share');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLpasted12345');
    env.panel.answerListPrompt('append');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLpasted12345');
    env.panel.answerListPrompt('replace');
    // Station redirect from .m3u list preview
    env.panel.askAboutList('https://radio.example/station.m3u');
    env.dispatch({
      path: env.Commands.LIST_PREVIEW_RESULT,
      data: { id: 'https://radio.example/station.m3u', station: true, title: 'Cool FM', items: [{ link: 'https://radio.example/stream#radio', title: 'Cool FM' }] }
    });
    await env.tick(150);
    // Tubi local series (partial + adult-only)
    env.panel.browseList('https://tubitv.com/series/77777');
    await env.flushMicrotasks();
    await env.tick(150);
    env.panel.appendList('https://tubitv.com/series/77777');
    env.panel.replaceWithList('https://tubitv.com/series/77777');
    env.panel.browseList('https://tubitv.com/series/adult999');
    await env.flushMicrotasks();
    await env.tick(150);
    // Unshare and remove user list
    env.panel.unshareList(env.panel.sharedLists()[0]);
    env.panel.removeList('PLpasted12345');
    env.panel.removeExtraList('https://tubitv.com/series/77777');
  });
});

test('parity: Browse window, radio checks, Tubi offers, and Donate window', async () => {
  const tubiResolver = {
    async search() { return null; },
    async stream() { return { ok: true, title: 'Tubi Hit', duration: 4800000, thumbnail: 'https://canvas-lb.tubitv.com/t.jpg', mature: false }; },
    async series() { return null; }
  };
  await runParity({ tubiResolver }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.openSearch();
    // A source with no site: a screen share
    env.panel.pickSource('screen');
    await env.panel.toggleBrowse();
    // Switch to Shoutcast and open Browse (loads site-browser script)
    env.panel.pickSource('shoutcast');
    await env.panel.toggleBrowse();
    // Move browser through right -> left -> front -> right
    env.panel.moveBrowse();
    env.panel.moveBrowse();
    env.panel.moveBrowse();
    // Shoutcast station played -> radio check -> retry at 15s -> ok -> add from bar
    env.panel.onBrowseMessage({ type: 'station', id: '98765', name: 'Synth Radio' });
    await env.tick(15500); // triggers RADIO_CHECK retry
    env.dispatch({
      path: env.Commands.RADIO_CHECK_RESULT,
      data: { link: 'https://directory.shoutcast.com/sbin/tunein-station.m3u?id=98765', ok: true }
    });
    await env.tick(150);
    // Stale token rejected
    env.panel.onBrowseMessage({ type: 'add', link: env.panel.browseOffer.link, token: 'wrong' });
    // Valid token adds and closes browser
    env.panel.onBrowseMessage({ type: 'now', link: env.panel.browseOffer.link, token: env.panel.browseOffer.token });
    await env.flushMicrotasks();
    // Re-open on Tubi, navigate to movie & series season pages
    env.panel.pickSource('tubi');
    await env.panel.toggleBrowse();
    env.panel.onBrowseMessage({ type: 'page', url: 'https://tubitv.com/series/12345/my-show/season-2', title: 'Watch My Show Streaming Online | Tubi Free TV' });
    env.panel.onBrowseMessage({ type: 'page', url: 'https://tubitv.com/movies/54321/cool-movie', title: 'Cool Movie (2020) - Stream Free | Tubi' });
    await env.panel.addBrowseOffer(false);
    // Donate window open, safe link, unsafe link ignored, close message
    env.panel.setView('info');
    await env.panel.toggleDonate();
    const donateGo = env.findGo('FireVPlayer_DonateWindow');
    assert.ok(donateGo, 'donate window created');
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://ko-fi.com/firerat' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://evil.example/phish' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'close' }));
  });
});

// New since the conversion, so there's no original to compare with.
test('the resolution setting says 4K can be slow, only where 4K can be picked or is the world\'s own', async () => {
  for (const [choices, world, says] of [[[1280, 2560], 1600, false], [[1280, 2560, 3840], 1600, true], [[1280, 2560], 3840, true]]) {
    const env = createEnv(BUILT_SRC, {});
    env.core.screenResolutionChoices = () => choices;
    env.core.defaultResolution = () => world;
    await env.panel.build();
    await env.panel.open();
    env.panel.setView('more');
    assert.equal(env.panel.cache.get(env.panel.resolutionNote).display !== 'none', says);
  }
});

// New since the conversion, so there's no original to compare with.
test('repeat left on can be turned off while a live video plays, and is hidden there otherwise', async () => {
  const env = createEnv(BUILT_SRC, {});
  await env.panel.build();
  await env.panel.open();
  const player = env.core.player;
  const shown = (live, repeat, host = true) => {
    player.playlist = [{ link: 'https://www.youtube.com/watch?v=live0000001', title: 'A', user: 'u', votes: 0, duration: 1000, live }];
    player.currentTrack = 0;
    player.repeat = repeat;
    player.host = { id: host ? env.window.user.id : 'someone-else', name: 'H' };
    env.panel.render();
    return env.panel.cache.get(env.panel.repeatBtn).display !== 'none';
  };
  assert.equal(shown(false, false), true);
  assert.equal(shown(true, false), false);
  assert.equal(shown(true, true), true);
  assert.equal(shown(true, true, false), false);
});

test('the button beside the search box opens a grid of the sites, and one is picked from it', async () => {
  for (const [opts, count, lines] of [[{}, 27, 5], [{ allowUntrusted: true }, 28, 5], [{ allowUntrusted: true, allowMature: true }, 29, 6], [{ karaoke: true }, 8, 3]]) {
    const env = createEnv(BUILT_SRC, opts);
    const { panel } = env;
    const shown = el => panel.cache.get(el).display !== 'none';
    await panel.build();
    await panel.open();
    panel.openSearch();
    assert.ok(!panel.sourceGrid, 'made only when first opened');
    env.click(panel.sourceBtn);
    await env.flushMicrotasks(10);
    assert.equal(Object.keys(panel.sourceTiles).length, count);
    // In sections, each by name after YouTube.
    const names = el => env.elements.filter(e => e.__parentId === el.__id);
    const heads = names(panel.sourceGrid).filter(e => e.__kind === 'Label').map(e => e.text);
    assert.deepEqual(cloneData(heads), opts.karaoke ? ['Video', 'Music'] : ['Video', 'Music', 'Radio']);
    // All of it fits: six lines of tiles take no more room than five did.
    const rows = names(panel.sourceGrid).filter(e => e.__kind !== 'Label');
    const height = parseInt(panel.sourceTiles.youtube.__snapshot().styles.height, 10) + 8;
    assert.equal(rows.length, lines);
    assert.ok(rows.length * height <= 504, `${rows.length} lines of ${height}px`);
    const radio = ['internetradio', 'ondacast', 'radiobrowser', 'rcast', 'shoutcast', 'somafm'];
    if (!opts.karaoke) assert.deepEqual(cloneData(Object.keys(panel.sourceTiles).slice(-6)), radio);
    assert.deepEqual([shown(panel.sourceGrid), shown(panel.scroller), shown(panel.searchToolsRow)], [true, false, false]);
    env.click(panel.sourceTiles.audius);
    assert.equal(panel.searchSource, 'audius');
    assert.deepEqual([shown(panel.sourceGrid), shown(panel.scroller), shown(panel.searchToolsRow)], [false, true, true]);
    // Opened again it's the same grid; searching or leaving Search closes it.
    env.advanceClock(400);
    const made = panel.sourceGrid;
    env.click(panel.sourceBtn);
    await env.flushMicrotasks(10);
    assert.deepEqual([panel.sourceGrid === made, shown(made)], [true, true]);
    panel.searchQuery = 'a song';
    panel.doSearch();
    assert.equal(shown(made), false);
    env.advanceClock(400);
    env.click(panel.sourceBtn);
    await env.flushMicrotasks(10);
    panel.setTab('playlist');
    assert.equal(shown(made), false);
    assert.equal(shown(panel.scroller), true);
    panel.destroy();
  }
});

test('the singer has a bar to move the lyrics for everyone; the host only has them outside karaoke', async () => {
  const song = { link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Artist - Song', duration: 200000 };
  const run = async (me, karaoke, singer, title = song.title) => {
    const env = createEnv(BUILT_SRC, {
      karaoke, user: { id: me, name: me },
      player: { host: { id: 'host', name: 'host' }, playlist: [{ ...song, title, user: { id: singer, name: singer }, lyrics: { offset: 0.25 } }], players: [], currentTrack: 0, currentTime: 5, lastStartTime: 1699999995 }
    });
    const { panel } = env;
    panel.core.lyrics = 'auto';
    await panel.build();
    await panel.open();
    await env.tick(200);
    const shown = el => !!el && panel.cache.get(el).display !== 'none';
    const got = { bar: shown(panel.lyricsBar), section: shown(panel.lyricsSection) };
    const sent = [];
    panel.core.sendMessage = m => sent.push(m);
    return { env, panel, got, sent };
  };
  const singing = await run('singer', true, 'singer');
  assert.deepEqual([singing.got.bar, singing.got.section], [true, true]);
  assert.match(singing.panel.lyricsBarLabel.text, /\+0\.25s$/);
  for (const b of singing.env.elements.filter(e => e.__parentId === singing.panel.lyricsBar.__id && e.__kind === 'KitButton')) {
    singing.env.click(b);
    await singing.env.tick(20);
    singing.env.advanceClock(400);
  }
  assert.deepEqual(cloneData(singing.sent), [{ shift: -0.25 }, { shift: 0.25 }, { next: true }, { list: true }].map(c => ({ path: 'set-lyrics', data: { link: song.link, ...c } })));
  assert.deepEqual((await run('host', true, 'singer')).got.section, false);
  assert.deepEqual((await run('host', true, 'host')).got.bar, true);
  assert.deepEqual((await run('viewer', true, 'singer')).got.bar, false);
  // A video with the words in its picture shows no lyrics to move.
  assert.deepEqual((await run('singer', true, 'singer', 'Artist - Song (Karaoke)')).got.bar, false);
  const list = await run('host', false, 'viewer');
  assert.deepEqual([list.got.bar, list.got.section], [false, true]);
  assert.equal((await run('viewer', false, 'viewer')).got.section, false);
});

test('the singer picks the lyrics from a list, which follows the song', async () => {
  const song = (n, id) => ({ link: `https://www.youtube.com/watch?v=aaaaaaaaaa${n}`, title: `Artist - Song ${n}`, duration: 200000, user: { id, name: id } });
  const env = createEnv(BUILT_SRC, {
    karaoke: true, user: { id: 'singer', name: 'singer' },
    player: { host: { id: 'host', name: 'host' }, playlist: [song(1, 'singer')], players: [], currentTrack: 0, currentTime: 5, lastStartTime: 1699999995 }
  });
  const { panel } = env;
  const sent = [];
  panel.core.sendMessage = m => sent.push(cloneData(m));
  await panel.build();
  await panel.open();
  await env.tick(200);
  const shown = el => !!el && panel.cache.get(el).display !== 'none';
  const press = [...env.elements].filter(e => e.__parentId === panel.lyricsBar.__id && e.__kind === 'KitButton').pop();
  env.click(press);
  await env.tick(50);
  assert.deepEqual([panel.view, shown(panel.lyricsView), shown(panel.mainView), shown(panel.backBtn)], ['lyrics', true, false, true]);
  assert.equal(panel.lyricsListNote.text, 'Looking for lyrics...');
  const list = [{ id: 5, track: 'Song', artist: 'Artist', duration: 200, first: 'hello there', from: 'LRCLIB' }, { id: -1, track: 'Song', artist: '', duration: 0, first: 'hi', from: 'lrcmux' }];
  const answer = async (link, data) => { panel.onMessage({ path: 'lyrics-list', data: { link, ...data } }); await env.tick(200); };
  await answer('https://x/another', { list });
  assert.equal(panel.lyricsListNote.text, 'Looking for lyrics...'); // another song's
  await answer(song(1).link, { list });
  assert.match(panel.lyricsListNote.text, /3:20/);
  assert.deepEqual(cloneData(panel.lyricsRows.map(r => [r.name.text, r.about.text])), [['Artist - Song', '3:20  ·  LRCLIB  ·  "hello there"'], ['Song', 'lrcmux  ·  "hi"']]);
  const marked = () => cloneData(panel.lyricsRows.map(r => panel.cache.get(r.row).borderColor !== 'rgba(0,0,0,0)'));
  assert.deepEqual(marked(), [true, false]); // the best match until one is picked
  env.advanceClock(400);
  env.click(panel.lyricsRows[1].row);
  assert.deepEqual(sent.at(-1), { path: 'set-lyrics', data: { link: song(1).link, id: -1 } });
  panel.core.player.playlist[0].lyrics = { id: -1 };
  panel.render();
  assert.deepEqual(marked(), [false, true]);
  // The singer's next song: its own lyrics are asked for.
  panel.core.player.playlist = [song(2, 'singer')];
  panel.render();
  assert.deepEqual(sent.at(-1), { path: 'set-lyrics', data: { link: song(2).link, list: true } });
  assert.deepEqual(cloneData(panel.lyricsRows.map(r => shown(r.row))), [false, false]);
  await answer(song(2).link, { list: [] });
  assert.equal(panel.lyricsListNote.text, 'No timed lyrics were found for this song.');
  // Someone else's turn.
  panel.core.player.playlist = [song(3, 'other')];
  panel.render();
  assert.deepEqual([panel.view, shown(panel.lyricsView), shown(panel.mainView)], ['main', false, true]);
});

test('whoever previews a song sets its lyrics on their own screen, and sings it with them', async () => {
  const song = { link: 'https://www.youtube.com/watch?v=aaaaaaaaaa1', title: 'Artist - Song', duration: 200000 };
  const other = { link: 'https://www.youtube.com/watch?v=aaaaaaaaaa2', title: 'Artist - Other', duration: 100000, user: { id: 'host', name: 'host' } };
  const asked = [];
  const env = createEnv(BUILT_SRC, {
    karaoke: true, user: { id: 'me', name: 'me' },
    fetch: async url => {
      asked.push(url);
      const id = Number((/&id=(-?\d+)/.exec(url) || [])[1]) || 5;
      return { ok: true, json: async () => (/Nothing/.test(url) ? { found: false } : { found: true, id, track: 'Song', artist: 'Artist', from: id < 0 ? 'lrcmux' : 'LRCLIB', lines: [[0, 1, 'x']] }) };
    },
    player: { host: { id: 'host', name: 'host' }, playlist: [other], players: [], currentTrack: 0, currentTime: 5, lastStartTime: 1699999995 }
  });
  const { panel } = env;
  panel.core.lyrics = 'auto';
  const sent = [];
  const page = [];
  panel.core.sendMessage = m => { sent.push(cloneData(m)); return true; };
  panel.core.sendBrowserMessage = m => { page.push(cloneData(m)); };
  await panel.build();
  await panel.open();
  await env.tick(200);
  const shown = el => !!el && panel.cache.get(el).display !== 'none';
  const buttons = row => env.elements.filter(e => e.__parentId === row.__id && e.__kind === 'KitButton');
  const press = async b => { env.click(b); await env.tick(200); env.advanceClock(400); };
  assert.deepEqual([shown(panel.lyricsBar), shown(panel.previewLyricsRow)], [false, false]); // someone else sings
  sent.length = 0;
  const start = async v => { panel.previewSong(v); await env.tick(200); };
  const v = { ...song };
  await start(v);
  assert.deepEqual(sent, [{ path: 'set-lyrics', data: { link: song.link, preview: { title: song.title, duration: song.duration, lyrics: {}, rev: 1 }, kept: true } }]);
  assert.deepEqual([shown(panel.lyricsBar), shown(panel.previewLyricsRow)], [true, true]);
  assert.match(panel.lyricsBarLabel.text, /^♪ LRCLIB  ·  .*: 0s$/);
  // How it was last corrected, unless they've changed it since.
  panel.onMessage({ path: 'lyrics-changed', data: { link: song.link, lyrics: { offset: 1 }, preview: true, kept: true } });
  panel.onMessage({ path: 'lyrics-changed', data: { link: song.link, lyrics: { offset: 9 }, preview: true, kept: true } });
  assert.deepEqual(cloneData(v.lyrics), { offset: 1 });
  sent.length = 0;
  page.length = 0;
  const [sooner, later, next] = buttons(panel.lyricsBar);
  await press(later);
  await press(sooner);
  await press(sooner);
  await press(buttons(panel.previewLyricsRow)[1]);
  assert.deepEqual(cloneData(v.lyrics), { offset: 2.75 });
  assert.match(panel.lyricsBarLabel.text, /\+2\.75s$/);
  assert.deepEqual(page.at(-1), { path: 'lyrics-changed', data: { link: song.link, lyrics: { offset: 2.75 }, preview: true } });
  assert.deepEqual(sent, []); // nobody else's
  await press(next);
  assert.deepEqual(sent.at(-1).data.preview.lyrics, { offset: 2.75, id: 5 }); // the one after the one showing
  panel.onMessage({ path: 'lyrics-changed', data: { link: song.link, lyrics: { id: -1 }, preview: true } });
  await env.tick(200);
  assert.match(panel.lyricsBarLabel.text, /^♪ lrcmux/);
  assert.match(asked.at(-1), /^\w+:\/\/player\.example\/api\/lyrics\?.*&id=-1$/);
  // An answer that comes after they've changed something else since asking is too late.
  await press(next);
  const { rev } = sent.at(-1).data.preview;
  await press(later);
  panel.onMessage({ path: 'lyrics-changed', data: { link: song.link, lyrics: { id: 77 }, preview: true, rev } });
  assert.deepEqual(cloneData(v.lyrics), { id: -1, offset: 0.25 });
  await press(next);
  panel.onMessage({ path: 'lyrics-changed', data: { link: song.link, lyrics: { id: 78 }, preview: true, rev: sent.at(-1).data.preview.rev } });
  assert.deepEqual(cloneData(v.lyrics), { id: 78 });
  // Picked from the list.
  await press(buttons(panel.lyricsBar)[3]);
  assert.equal(panel.view, 'lyrics');
  assert.equal(sent.at(-1).data.list, true);
  panel.onMessage({ path: 'lyrics-list', data: { link: song.link, list: [{ id: 5, track: 'Song', artist: 'A', duration: 1, first: 'x', from: 'LRCLIB' }] } });
  await env.tick(200);
  await press(panel.lyricsRows[0].row);
  assert.deepEqual(cloneData(v.lyrics), { id: 5 });
  await press(sooner);
  assert.equal(panel.core.player.playlist[0].lyrics, undefined);
  panel.singIt(v);
  await env.tick(200);
  assert.deepEqual(sent.at(-1), { path: 'add-to-players', data: { ...song, lyrics: { id: 5, offset: -0.25 } } });
  assert.deepEqual([shown(panel.lyricsBar), shown(panel.previewLyricsRow)], [false, false]);
  // Left as they came: the match that showed goes with the song, but not as a correction.
  await start({ ...song });
  panel.singIt(panel.core.previewVideo);
  assert.deepEqual(sent.at(-1).data.lyrics, { id: 5, auto: true });
  // Put back: an earlier correction isn't used.
  await start({ ...song, lyrics: { offset: 1 } });
  await press(buttons(panel.previewLyricsRow)[2]);
  panel.singIt(panel.core.previewVideo);
  assert.deepEqual(sent.at(-1).data.lyrics, {});
  await start({ ...song, title: 'Artist - Nothing' });
  assert.equal(panel.lyricsBarLabel.text, '♪ No timed lyrics were found for this song.');
  panel.singIt(panel.core.previewVideo);
  assert.equal('lyrics' in sent.at(-1).data, false);
  // The words are in this one's picture.
  await start({ ...song, title: 'Artist - Song (Karaoke)' });
  assert.deepEqual([shown(panel.lyricsBar), shown(panel.previewLyricsRow)], [false, false]);
});

test('a karaoke channel among the quick options takes the place of another, and keeps the song', async () => {
  const env = createEnv(BUILT_SRC, { karaoke: true });
  const { panel } = env;
  await panel.build();
  await panel.open();
  panel.openSearch();
  panel.searchQuery = 'Zombie';
  const after = ['zoom karaoke', 'edkara', 'edkara', 'lyrics', 'zoom karaoke'].map(o => { panel.searchOption(o); return panel.searchQuery; });
  assert.deepEqual(after, ['Zombie zoom karaoke', 'Zombie edkara', 'Zombie edkara', 'Zombie edkara lyrics', 'Zombie lyrics zoom karaoke']);
  panel.destroy();
});

test('SoundCloud and Audiomack are searched on their own sites, and offer the song that is open', async () => {
  for (const karaoke of [false, true]) {
    const env = createEnv(BUILT_SRC, { karaoke });
    const { panel } = env;
    await panel.build();
    await panel.open();
    panel.openSearch();
    panel.pickSource('soundcloud');
    panel.searchQuery = 'bad guy';
    panel.doSearch();
    await env.flushMicrotasks();
    await env.tick(150);
    const snap = env.snapshot();
    assert.deepEqual(snap.siteBrowserCalls.filter(c => c[0] === 'open'), [['open', 'soundcloud', 'bad guy']]);
    assert.ok(!JSON.stringify(snap.coreCalls).includes('"term":"bad guy"'), 'the server is not asked');

    panel.onBrowseMessage({ type: 'page', url: 'https://soundcloud.com/search/sounds?q=bad%20guy', title: 'x' });
    assert.ok(!panel.browseOffer);
    panel.onBrowseMessage({ type: 'page', url: 'https://soundcloud.com/billieeilish/bad-guy?in=x', title: 'Stream bad guy by Billie Eilish | Listen online for free on SoundCloud' });
    assert.deepEqual([panel.browseOffer.link, panel.browseOffer.title], ['https://soundcloud.com/billieeilish/bad-guy', 'bad guy by Billie Eilish']);

    // Another search goes to the window that's open.
    panel.pickSource('audiomack');
    panel.searchQuery = 'ophelia';
    panel.doSearch();
    await env.flushMicrotasks();
    assert.deepEqual(env.snapshot().siteBrowserCalls.filter(c => c[0] === 'open' || c[0] === 'new').map(c => c[0]), ['new', 'open', 'open']);
    panel.onBrowseMessage({ type: 'page', url: 'https://audiomack.com/singer/song/tune', title: 'Tune by Singer: Listen on Audiomack' });
    assert.equal(panel.browseOffer.title, 'Tune by Singer');
    await panel.addBrowseOffer(false);
    await env.flushMicrotasks();
    const calls = JSON.stringify(env.snapshot().coreCalls);
    // In karaoke it becomes Search's result, to preview or sing; otherwise it's added.
    if (karaoke) assert.match(calls, /"term":"https:\/\/audiomack\.com\/singer\/song\/tune"/);
    else assert.match(calls, /audiomack\.com\/singer\/song\/tune/);
    panel.destroy();
  }
});

test('parity: settings (More view), host controls, YouTube tracks, language, and theme/accent changes', async () => {
  await runParity({
    handControls: true,
    youtubeTracks: {
      audioTracks: [{ id: 'en', name: 'English' }, { id: 'es', name: 'Spanish' }, { id: 'es-2', name: 'Spanish' }],
      audio: 'en',
      captionTracks: [{ id: 'en', name: 'English' }],
      caption: 'en',
      translated: false,
      embed: false
    },
    ytCaptionsMissing: true,
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist: [{ link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Track 1', duration: 200000 }],
      currentTrack: 0,
      currentTime: 50,
      lastStartTime: 1699999950,
      duration: 200,
      paused: false,
      locked: false,
      canTakeOver: true,
      canVote: false
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.setView('more');
    // Control levels: host, everyone, takeover
    env.panel.setControl('host');
    env.core.player.locked = true;
    env.core.player.canTakeOver = false;
    env.panel.render();
    env.panel.setControl('everyone');
    // Seek & seekBy
    env.panel.seekQuery = '1:35';
    env.panel.doSeek();
    env.panel.seekBy(30);
    env.panel.seekBy(-30);
    // Shuffle (connected and disconnected) + Clear
    env.click(env.panel.shuffleBtn);
    env.advanceClock(400);
    env.setConnected(false);
    env.click(env.panel.shuffleBtn);
    env.advanceClock(400);
    // Voting toggle reverts when disconnected
    env.change(env.panel.votingBtn, true);
    env.setConnected(true);
    // Just for you controls
    env.change(env.panel.autoSyncBtn, true);
    env.change(env.panel.captionsBtn, false);
    env.change(env.panel.captionsBtn, true);
    env.change(env.panel.ytAudioDropdown, 'Spanish (es)');
    env.change(env.panel.ytCaptionDropdown, 'Try loading the captions again');
    env.change(env.panel.resolutionDropdown, '1920 × 1080');
    env.change(env.panel.audioDropdown, '2D');
    env.change(env.panel.fadeToggle, false);
    env.click(env.panel.handBtn);
    await env.flushMicrotasks();
    // Mode switching
    env.panel.switchMode();
    env.core.modeOverride = 'playlist';
    env.panel.render();
    env.panel.useDefaultMode();
    // Theme & accent changes (kit accent + custom own accent + light theme + back to dark/teal)
    env.panel.setTheme('light');
    env.panel.setAccent('red');
    env.panel.setAccent('violet');
    env.panel.setTheme('dark');
    env.panel.setAccent('teal');
    // Language switch to French (real public/i18n/fr.js) and back to English
    await env.panel.setLanguage('fr');
    await env.panel.setLanguage('en');
    // Non-host trying host actions + Take Over / Admin Take Over
    env.core.player.host = { id: 'u9', name: 'OtherHost' };
    env.core.player.canTakeOver = true;
    env.panel.render();
    env.panel.setControl('host');
    env.panel.doSeek();
    env.panel.goLive();
    env.click(env.panel.takeOverBtn);
    env.advanceClock(400);
    env.core.player.canTakeOver = false;
    env.panel.render();
    env.click(env.panel.adminTakeOverBtn);
  });
});

test('parity: Info view, QR drawing, FireLog, Share Log, phone paste, speech-to-text, and language load error', async () => {
  await runParity({ failScripts: ['i18n/de'] }, async env => {
    await env.panel.build();
    await env.panel.open();
    // Open Info -> draws Setup Guide QR + shows FireLog
    env.panel.setView('info');
    await env.flushMicrotasks();
    env.FireLog.pushLine('10:00:05 [Core] New event');
    await env.tick(1100); // showLogSoon fires
    await env.panel.shareLog();
    // Language load failure rolls back dropdown cleanly
    await env.panel.setLanguage('de');
    // Phone paste flow
    env.panel.askPasteCode();
    env.dispatch({ path: env.Commands.PASTE_CODE, data: { code: 'ABC123', expiresIn: 300000 } });
    await env.flushMicrotasks();
    env.dispatch({ path: env.Commands.PASTE_RECEIVED, data: { text: 'daft punk' } });
    await env.tick(200);
    // Speech-to-text flow (even though SPEAK_ENABLED is false, toggleSpeech itself stays callable)
    env.panel.toggleSpeech();
    env.panel.toggleSpeech();
    env.scene.emit('transcription', { id: env.panel.speechId, message: 'vocal query' });
    await env.tick(200);
    // Speech timeout path
    env.panel.toggleSpeech();
    env.panel.toggleSpeech();
    await env.tick(16000);
    // Icon text helper on plain label
    const lbl = await env.panel.label(env.panel.mainView, '♛ Host Label', { color: '#ffd54f', fontSize: '22px' });
    await env.flushMicrotasks();
    env.panel.setText(lbl, 'Plain text now');
  });
});

test('parity: placement (front, singer, fixed row, lookedAway, grab/drop) and dragging (desktop & VR)', async () => {
  // Desktop drag + placement
  await runParity({
    vr: false,
    extraButtonRowNumbers: [2],
    params: {
      'playlist-panel-2-position': '4 2 -1',
      'playlist-panel-front-height': '1.35',
      'screen-debug': 'true'
    },
    singerLayout: {
      position: { x: 0, y: 1, z: -2 },
      rotation: { x: 0, y: 0, z: 0 },
      world: false,
      parent: { position: { x: 1, y: 0, z: 0 }, rotation: { x: 0, y: 90, z: 0 }, scale: { x: 1, y: 1, z: 1 } }
    }
  }, async env => {
    await env.panel.build();
    await env.flushMicrotasks();
    // Toggle to fixed row2, then singer, then front (marker + pose-update + lookedAway)
    await env.panel.toggle('row2');
    await env.panel.toggle('singer');
    await env.panel.toggle('front');
    // Look away by 90 deg -> toggle('front') repositions instead of closing
    env.setHeadPose({ source: 'pose-update', position: { x: 1, y: 0, z: 1 }, rotation: { x: 0, y: 0.7071068, z: 0, w: 0.7071068 } });
    env.core.handPose = { position: { x: 2, y: 1.2, z: 1 } };
    await env.panel.toggle('front');
    // Start desktop drag by bar, tick, move mouse on catch plane, wheel zoom, click catch plane to end
    env.panel.startPanelDrag({ button: 0, clientX: 220 });
    await env.flushMicrotasks();
    await env.tick(100);
    const catchEl = env.elements.find(e => e.__handlers && e.__handlers.wheel);
    assert.ok(catchEl, 'catch plane element created');
    env.mouseMove(catchEl, { clientX: 300, clientY: 200 });
    env.wheel(catchEl, { deltaY: -120 });
    await env.tick(100);
    env.advanceClock(400);
    env.mouseDown(catchEl, { button: 0 });
    await env.flushMicrotasks();
    // Grab & drop ball handle
    const moverGo = env.findGo('FireVPlayer_PlaylistMover');
    moverGo._watchCb({ position: { x: 2, y: 1.5, z: -1 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    moverGo.emit('grab', {});
    moverGo.emit('drop', {});
    await env.panel.close();
  });

  // VR drag with hand markers + trigger press + user-left/user-joined + beginPanelDrag rollback
  await runParity({ vr: true }, async env => {
    await env.panel.build();
    await env.panel.open();
    // Let setupHandMarkers finish its 1000ms delay
    await env.tick(1200);
    const rightHand = env.findGo('FireVPlayer_PlaylistHand_right');
    assert.ok(rightHand, 'right hand marker created');
    rightHand._watchCb({ position: { x: 0.3, y: 1.3, z: -0.4 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    env.scene.emit('button-pressed', { side: env.BS.HandSide.RIGHT, button: env.BS.ButtonType.TRIGGER });
    env.panel.startPanelDrag({ button: 0, clientX: 220 });
    await env.flushMicrotasks();
    rightHand._watchCb({ position: { x: 0.6, y: 1.4, z: -0.6 }, rotation: { x: 0, y: 0.1, z: 0, w: 0.995 } });
    await env.tick(100);
    env.advanceClock(500);
    // Second trigger press ends hand drag
    env.scene.emit('button-pressed', { side: env.BS.HandSide.RIGHT, button: env.BS.ButtonType.TRIGGER });
    await env.flushMicrotasks();
    // Local user leaves and rejoins
    env.scene.emit('user-left', { isLocal: true });
    env.scene.emit('user-joined', { isLocal: true });
    await env.tick(6500);
  });

  // Failed beginPanelDrag rollback parity
  let failRootEuler = false;
  await runParity({
    vr: false,
    failSetLocalEuler: name => failRootEuler && name === 'FireVPlayer_PlaylistRoot'
  }, async env => {
    failRootEuler = false;
    await env.panel.build();
    await env.panel.open();
    failRootEuler = true;
    env.panel.startPanelDrag({ button: 0, clientX: 220 });
    await env.flushMicrotasks(12);
    failRootEuler = false;
  });
});

test('parity: search cache restore, cleared timestamp, quota trim, and direct links', async () => {
  const cachedEntry = {
    source: 'youtube',
    query: 'lofi beats',
    results: [{ link: 'https://www.youtube.com/watch?v=lofi0000001', title: 'Lofi Stream', duration: 3600000 }],
    hidden: 1,
    at: 1699999000000
  };
  const cacheObj = { 'youtube|lofi beats': cachedEntry };
  // 1) Startup restores last search when cache is fresh and not cleared
  await runParity({
    storage: {
      'fvpSearchCache:safe': JSON.stringify(cacheObj),
      'fvpLastSearch:safe': JSON.stringify({ source: 'youtube', query: 'lofi beats', at: 1699999000000 }),
      'fvpRecentSearches': JSON.stringify(['lofi beats', 'ambient'])
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.setTab('search');
    await env.tick(150);
    // Repeat cached query hits cache directly
    env.panel.doSearch();
    // Clicking recent chip re-runs search
    env.click(env.panel.recentBtns[1]);
    await env.tick(150);
  });

  // 2) :cleared timestamp newer than cache suppresses restore, and storage quota trims cache
  await runParity({
    storageQuotaFail: 'fvpSearchCache:safe',
    storage: {
      'fvpSearchCache:safe': JSON.stringify(cacheObj),
      'fvpLastSearch:safe': JSON.stringify({ source: 'youtube', query: 'lofi beats', at: 1699999000000 }),
      'fvpLastSearch:safe:cleared': String(1699999500000)
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.openSearch();
    env.panel.setSearchText('big result set');
    env.panel.doSearch();
    env.dispatch({
      path: env.Commands.SEARCH_RESULTS,
      searchId: env.panel.searchId,
      data: Array.from({ length: 12 }, (_, i) => ({
        link: `https://www.youtube.com/watch?v=big${String(i).padStart(8, '0')}`,
        title: `Long Video Title Number ${i} With Extra Padding Text`,
        duration: 180000
      }))
    });
    await env.tick(150);
    // Direct links: plain YouTube, untrusted URL rejected, empty query ignored, disconnected send
    env.panel.linkQuery = '';
    env.panel.addLink();
    env.panel.linkQuery = 'https://www.youtube.com/watch?v=direct00001';
    env.panel.addLink();
    env.panel.linkQuery = 'https://untrusted.example/video.mp4';
    env.panel.addLink();
    env.setConnected(false);
    env.panel.linkQuery = 'https://www.youtube.com/watch?v=offline0001';
    env.panel.addLink();
  });
});

test('parity: locked non-host waiting videos, list prompt locks, and karaoke viewer queue', async () => {
  // 1) Playlist mode: non-host with locked player (waiting queue + cancel own waiting + locked list prompt)
  await runParity({
    user: { id: 'u2', name: 'Bob' },
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist: [{ link: 'https://www.youtube.com/watch?v=play0000001', title: 'Now Playing', duration: 180000 }],
      waiting: [
        { id: 'u2', name: 'Bob', v: { link: 'https://www.youtube.com/watch?v=mine0000001', title: 'My Waiting', duration: 90000 } },
        { id: 'u3', name: 'Carol', v: { link: 'https://www.youtube.com/watch?v=hers0000001', title: 'Her Waiting', duration: 90000 } }
      ],
      lists: [{ id: 'sh1', link: 'PLshared001', title: 'Shared', by: { id: 'u1', name: 'Alice' } }],
      currentTrack: 0,
      locked: true,
      canTakeOver: false,
      canVote: false
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    await env.tick(300);
    // Adder can cancel their own waiting video
    const myWait = env.panel.rows.find(r => r.title.text === 'My Waiting');
    assert.ok(myWait, 'own waiting row shown');
    env.click(myWait.buttons[0]);
    env.advanceClock(400);
    // Non-host adding link when locked queues as waiting
    env.panel.linkQuery = 'https://www.youtube.com/watch?v=wait0000009';
    env.panel.addLink();
    // Pasted list prompt when locked: save works, share/append/replace blocked
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLlocked12345');
    env.panel.answerListPrompt('share');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLlocked12345');
    env.panel.answerListPrompt('append');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLlocked12345');
    env.panel.answerListPrompt('replace');
    env.panel.askAboutList('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLlocked12345');
    env.panel.answerListPrompt('save');
    // Unshare another user's list when locked
    env.panel.unshareList(env.panel.sharedLists()[0]);
    await env.tick(150);
  });

  // 2) Karaoke mode: non-host singer who is next in queue (Sing, Leave, preview toggle stop)
  await runParity({
    karaoke: true,
    user: { id: 'u2', name: 'Bob' },
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist: [],
      players: [
        { id: 'u2', name: 'Bob', v: { link: 'https://www.youtube.com/watch?v=sing0000001', title: 'My Song', duration: 180000 }, a: true }
      ],
      currentTrack: 0,
      locked: false,
      canTakeOver: false,
      autoAdvance: false
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    await env.tick(200);
    // Next singer sees Sing & Leave buttons
    env.click(env.panel.rows[0].buttons[0]); // Sing
    env.advanceClock(400);
    env.click(env.panel.rows[0].buttons[1]); // Leave
    env.advanceClock(400);
    // Preview toggle on then off on same song
    const v = { link: 'https://www.youtube.com/watch?v=prev0000001', title: 'Preview Song' };
    env.panel.previewSong(v);
    env.panel.previewSong(v);
    // singIt while already in queue
    env.panel.singIt(v);
    await env.tick(150);
  });
});

test('parity: YouTube embed captions, stale track guard, blocked mode, and open() modes', async () => {
  await runParity({
    youtubeTracks: {
      audioTracks: [{ id: 'en', name: 'English' }],
      audio: 'en',
      captionTracks: [{ id: 'ja', name: 'Japanese' }],
      caption: 'ja',
      translated: true,
      embed: true
    },
    player: {
      host: { id: 'u1', name: 'Alice' },
      playlist: [{ link: 'https://www.youtube.com/watch?v=embed000001', title: 'Embed Track', duration: 180000 }],
      currentTrack: 0,
      locked: false
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.setView('more');
    await env.tick(150);
    // Select translated English captions on embed
    env.change(env.panel.ytCaptionDropdown, 'English (translated)');
    // Single caption track with captions off -> shown in dropdown
    env.core.captions = false;
    env.setYouTubeTracks({
      audioTracks: [],
      captionTracks: [{ id: 'en', name: 'English' }],
      caption: 'en',
      translated: false,
      embed: false
    });
    env.panel.render();
    // Stale ytChoicesFor: track changes before dropdown fires -> ignored
    env.core.player.playlist[0] = { link: 'https://www.youtube.com/watch?v=other000002', title: 'Other Track', duration: 180000 };
    env.change(env.panel.ytCaptionDropdown, 'English');
    // open(true) preserves view ('more') and ('info'); searchWhileClosed opens on search tab
    await env.panel.close();
    await env.panel.open(true);
    env.panel.setView('info');
    await env.panel.close();
    await env.panel.open(true);
    await env.panel.close();
    env.panel.searchWhileClosed = true;
    await env.panel.open();
    // kitTabs switching when unblocked, then core.blocked suppressing interactions
    env.change(env.panel.kitTabs, 'lists');
    env.change(env.panel.kitTabs, 'playlist');
    env.core.blocked = true;
    env.click(env.panel.pauseBtn);
    env.change(env.panel.kitTabs, 'lists');
    env.change(env.panel.volSlider, 80);
    env.change(env.panel.autoSyncBtn, true);
    env.mouseDown(env.panel.progHit, { button: 0, clientX: 300 });
    env.panel.startPanelDrag({ button: 0, clientX: 200 });
    await env.tick(150);
  });
});

test('parity: Browse/Donate failures, internet-radio stations, bad radio checks, icon tints, and misc messages', async () => {
  // 1) Browse script failure, Donate without BS.Browser fallback
  await runParity({ failScripts: ['site-browser'], noBrowser: true }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.openSearch();
    env.panel.pickSource('tubi');
    await env.panel.toggleBrowse();
    env.panel.setView('info');
    await env.panel.toggleDonate();
  });

  // 2) Browse open failure, internet-radio hosted/stream/page + bad radio check, Donate makeObject failure + cancel while opening
  await runParity({ failBrowseOpen: true, failDonateMake: true }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.openSearch();
    env.panel.pickSource('internetradio');
    await env.panel.toggleBrowse();
    env.panel.setView('info');
    await env.panel.toggleDonate();
  });

  // 3) internet-radio station variants, bad radio check, message paths (clockSkew, ERROR, TOAST, KARAOKE_UPDATE, LIST_PREVIEW_RESULT error), icon tints, and noRigidbody grab/drop
  await runParity({ preloadedSiteBrowser: true, noRigidbody: true, params: { 'panel-height': '1.4' } }, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.openSearch();
    env.panel.pickSource('internetradio');
    await env.panel.toggleBrowse();
    // Hosted station
    env.panel.onBrowseMessage({ type: 'station', site: 'internetradio', id: 'chill_fm-1', name: 'Chill FM' });
    // Attempt to add while still checking
    await env.panel.addBrowseOffer(false);
    // Server says station cannot play here
    env.dispatch({
      path: env.Commands.RADIO_CHECK_RESULT,
      data: { link: 'https://www.internet-radio.com/station/chill_fm-1/', ok: false, error: 'HTTP only' }
    });
    await env.panel.addBrowseOffer(false);
    // Stream-only station
    env.panel.onBrowseMessage({ type: 'station', site: 'internetradio', stream: 'https://stream.example:8000/live#frag', name: 'Stream FM' });
    // Station page navigation
    env.panel.onBrowseMessage({ type: 'page', url: 'https://www.internet-radio.com/station/jazz_radio/', title: 'Jazz Radio - Internet Radio' });
    // Moving to unrelated page leaves station offer up
    env.panel.onBrowseMessage({ type: 'page', url: 'https://www.internet-radio.com/stations/jazz/', title: 'Jazz Stations' });
    env.panel.closeBrowse();
    // Server messages: PLAYBACK_UPDATE with serverTime, TOAST, non-search ERROR, LIST_PREVIEW_RESULT error
    env.dispatch({ path: env.Commands.PLAYBACK_UPDATE, serverTime: (Date.now() / 1000) - 2.5, data: { type: 'tick' } });
    env.dispatch({ path: env.Commands.TOAST, data: { text: 'Hello room' } });
    env.dispatch({ path: env.Commands.ERROR, data: { message: 'Room error' } });
    env.dispatch({ path: env.Commands.LIST_PREVIEW_RESULT, data: { id: 'PLbad', error: 'Not found' } });
    // Icon tints (#80deea and #ffd54f) + switching icon <-> plain text
    const l1 = await env.panel.label(env.panel.mainView, '♛ Cyan Icon', { color: '#80deea', fontSize: '20px' });
    const l2 = await env.panel.label(env.panel.mainView, '⏳ Gold Icon', { color: '#ffd54f', fontSize: '20px' });
    await env.flushMicrotasks();
    env.panel.setText(l1, 'No icon');
    env.panel.setText(l1, '♛ Back to icon');
    env.panel.setText(l2, '');
    // Volume mute & buttons + slider
    const volBtns = env.elements.filter(e => e.__parentId === env.panel.controlsRow.__id && e.__kind === 'KitButton');
    const volDown = volBtns[volBtns.length - 3];
    const volUp = volBtns[volBtns.length - 2];
    env.click(env.panel.muteBtn);
    env.advanceClock(400);
    env.click(volUp);
    env.advanceClock(400);
    env.click(volDown);
    env.advanceClock(400);
    env.change(env.panel.volSlider, 45);
    // No-rigidbody grab/drop & no headPose fallback
    const moverGo = env.findGo('FireVPlayer_PlaylistMover');
    moverGo.emit('grab', {});
    moverGo.emit('drop', {});
    env.setHeadPose(null);
    await env.panel.place('front');
    await env.tick(200);
  });
});

test('parity: search timeout boundary (120s), search cache expiry (6h), and donate safe-host boundary', async () => {
  // 1) Search timeout: still searching at 119s, timed out at 120s
  const { snap: at119 } = await runParity({}, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.setSearchText('slow query');
    env.panel.doSearch();
    await env.tick(119000);
    assert.notStrictEqual(env.panel.searchTimer, null, 'search should still be active at 119s');
    assert.strictEqual(env.panel.statusLabel.text, 'Searching... 119s');
  });
  assert.ok(!at119.logs.some(l => l[0] === 'warn' && l[1].includes('120s')), 'no timeout warning at 119s');

  const { snap: at120 } = await runParity({}, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.setSearchText('slow query');
    env.panel.doSearch();
    await env.tick(120000);
    assert.strictEqual(env.panel.searchTimer, null, 'search timer should stop at 120s');
    assert.strictEqual(env.panel.statusLabel.text, 'No reply from the server for that search. Try again.');
  });
  assert.ok(at120.logs.some(l => l[0] === 'warn' && l[1].includes('120s')), 'timeout warning logged at 120s');

  // 2) Search cache age: fresh at exact 6h (hit), expired at 6h + 1ms (miss)
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
  const startTime = 1700000000000;
  const cachedResult = { link: 'https://www.youtube.com/watch?v=lofi0000001', title: 'Lofi Stream', duration: 3600000 };

  const { snap: freshSnap } = await runParity({
    startTime,
    storage: {
      fvpSearchCache2: JSON.stringify({
        'youtube:safe:lofi beats': { query: 'lofi beats', at: startTime - SIX_HOURS_MS, results: [cachedResult], hidden: 0 }
      })
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    assert.strictEqual(env.panel.searchResults.length, 1, 'exact 6h cache entry should restore on startup');
    env.panel.setSearchText('lofi beats');
    env.panel.doSearch();
  });
  assert.ok(!freshSnap.coreCalls.some(c => c[0] === 'sendMessage' && c[1].path === 'search'), 'exact 6h cache should hit without searching server');

  const { snap: expiredSnap } = await runParity({
    startTime,
    storage: {
      fvpSearchCache2: JSON.stringify({
        'youtube:safe:lofi beats': { query: 'lofi beats', at: startTime - SIX_HOURS_MS - 1, results: [cachedResult], hidden: 0 }
      })
    }
  }, async env => {
    await env.panel.build();
    await env.panel.open();
    assert.strictEqual(env.panel.searchResults.length, 0, 'expired (>6h) cache entry should not restore on startup');
    env.panel.setSearchText('lofi beats');
    env.panel.doSearch();
  });
  assert.ok(expiredSnap.coreCalls.some(c => c[0] === 'sendMessage' && c[1].path === 'search'), 'expired (>6h) cache should send search to server');

  // 3) Donate link host check: reject suffix/prefix lookalikes and non-https, allow apex & subdomains
  const { snap: donateSnap } = await runParity({}, async env => {
    await env.panel.build();
    await env.panel.open();
    env.panel.setView('info');
    await env.panel.toggleDonate();
    const donateGo = env.findGo('FireVPlayer_DonateWindow');
    assert.ok(donateGo, 'donate window created');
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://ko-fi.com.example.org/firerat' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://firer.at.evil.test/donate' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://notko-fi.com/firerat' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'http://ko-fi.com/firerat' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://www.ko-fi.com/firerat' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'open', url: 'https://ko-fi.com/firerat' }));
    donateGo.emit('browser-message', JSON.stringify({ from: 'donate-panel', action: 'close' }));
  });
  const openedUrls = donateSnap.coreCalls.filter(c => c[0] === 'openPage').map(c => c[1]);
  assert.deepStrictEqual(openedUrls, ['https://www.ko-fi.com/firerat', 'https://ko-fi.com/firerat']);
});

test("Pick Songs on an album searches for its songs, and doesn't ask about it as a list", async () => {
  const link = 'https://archive.org/details/some_album';
  for (const karaoke of [false, true]) {
    const env = createEnv(BUILT_SRC, { karaoke });
    const { panel } = env;
    panel.core.getListLink = q => (q === link ? q : null);
    await panel.build();
    await panel.open();
    const sent = [];
    panel.core.sendMessage = m => { sent.push(cloneData(m)); return true; };
    panel.browseOffer = { link, title: 'Some Album', kind: 'album' };
    await panel.addBrowseOffer(false);
    assert.equal(panel.pendingList, null);
    assert.deepEqual(sent.map(m => [m.path, m.data.term]), [['search', link]]);
    // The same link pasted in Search is still asked about.
    panel.doSearch();
    assert.equal(!!panel.pendingList, !karaoke);
    panel.destroy();
  }
});

test('the panel shows Auto Sync as it was left, also after an update', async () => {
  const env = createEnv(BUILT_SRC, {});
  const { core, constructor: Panel } = env.panel;
  assert.equal(env.panel.autoSync, false);
  core.autoSync = true;
  assert.equal(new Panel(core).autoSync, true);
});
