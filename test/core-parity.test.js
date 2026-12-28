'use strict';
// Side-by-side behavioral parity tests: runs the ORIGINAL public/core.js
// (test/fixtures/core.orig.txt) and the TypeScript build (public/core.js)
// against identical deterministic fakes for the BS SDK, page/DOM, WebSocket,
// localStorage, fetch, timers, and clock, and asserts exact parity across
// SDK calls, messages sent, storage, logs, elements, and Core fields.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'core.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(process.env.FVP_TEST_CORE_PATH || path.join(ROOT, 'public', 'core.js'), 'utf8');
const COMMANDS_SRC = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
const MEDIA_SRC = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');

async function awaitSettled(promise, label = 'promise') {
  let settled = false;
  let value;
  let error;
  let rejected = false;
  promise.then(
    v => { settled = true; value = v; },
    e => { settled = true; rejected = true; error = e; }
  );
  for (let i = 0; i < 20 && !settled; i++) {
    await new Promise(r => setImmediate(r));
  }
  if (!settled) {
    throw new assert.AssertionError({ message: `${label} did not settle` });
  }
  if (rejected) throw error;
  return value;
}

function roundNum(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return n;
  return Math.abs(n) < 1e-12 ? 0 : Number(n.toFixed(6));
}

function cleanVal(v, seen = new WeakSet()) {
  if (v == null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return roundNum(v);
  if (v instanceof Set) return Array.from(v, item => cleanVal(item, seen));
  if (v instanceof Map) return Array.from(v.entries(), ([k, val]) => [cleanVal(k, seen), cleanVal(val, seen)]);
  if (Array.isArray(v)) return Array.from(v, item => cleanVal(item, seen));
  if (typeof v === 'object') {
    if (seen.has(v)) return '[Circular]';
    seen.add(v);
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (typeof v[k] === 'function') continue;
      out[k] = cleanVal(v[k], seen);
    }
    return out;
  }
  return String(v);
}

function createEnv(coreSrc, opts = {}) {
  let now = opts.startTime || 1700000000000;
  let perf = opts.startPerf || 10000;
  let randState = opts.seed || 123456789;
  const random = () => {
    randState = (1664525 * randState + 1013904223) >>> 0;
    return randState / 0x100000000;
  };

  // Deterministic fake timers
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

  const flushMicrotasks = async (rounds = 5) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };
  const advanceClock = ms => {
    now += ms;
    perf += ms;
  };
  const tick = async ms => {
    const end = now + ms;
    await flushMicrotasks(2);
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
      const delta = earliest.at - now;
      now = earliest.at;
      perf += delta;
      if (earliest.interval != null) earliest.at = now + earliest.interval;
      else timers.delete(earliest.id);
      earliest.fn();
      await flushMicrotasks(2);
    }
    if (end > now) {
      perf += end - now;
      now = end;
    }
    await flushMicrotasks(2);
  };

  // Deterministic Date (fixed UTC timezone offset behavior via Date.now)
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

  const FakeMath = Object.create(Math);
  FakeMath.random = random;
  const fakePerformance = { now: () => perf };

  // Fake localStorage
  const store = new Map(Object.entries(opts.storage || {}));
  const localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(String(k), String(v)); },
    removeItem(k) { store.delete(String(k)); }
  };

  // Recorded observations
  const logs = [];
  const sdkCalls = [];
  const wsEvents = [];
  const browserActions = [];
  const nativeCalls = [];
  const toasts = [];
  const fetchCalls = [];
  const openPages = [];
  const domOps = [];
  const gameObjects = [];
  const sockets = [];
  const createdDom = [];
  let nextGoId = 1;
  let nextBrowserId = 1;
  let nextSocketId = 1;

  const fakeConsole = {
    log: (...a) => logs.push(['log', a.map(String).join(' ')]),
    info: (...a) => logs.push(['info', a.map(String).join(' ')]),
    warn: (...a) => logs.push(['warn', a.map(String).join(' ')]),
    error: (...a) => logs.push(['error', a.map(String).join(' ')])
  };

  // Fake location & navigator
  const loc = Object.assign({
    href: 'https://world.example/space',
    origin: 'https://world.example',
    host: 'world.example',
    hostname: 'world.example',
    protocol: 'https:',
    search: ''
  }, opts.location || {});

  const navigator = Object.assign({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    platform: 'Win32',
    userAgentData: undefined
  }, opts.navigator || {});

  // Fake DOM elements & document
  function makeDomEl(tag) {
    const attrs = {};
    const listeners = {};
    const children = [];
    const classes = new Set();
    let srcVal = '';
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      style: {},
      textContent: '',
      value: '',
      referrerPolicy: '',
      allow: '',
      rel: '',
      type: '',
      href: '',
      parentNode: null,
      parentElement: null,
      children,
      _listeners: listeners,
      _attrs: attrs,
      contentWindow: tag === 'iframe' ? {
        postMessage(data, origin) {
          browserActions.push(['iframe.postMessage', origin, data]);
        }
      } : null,
      classList: { add(c) { classes.add(c); el.className = [...classes].join(' '); } },
      set innerHTML(v) { children.length = 0; el._innerHTML = v; },
      get innerHTML() { return el._innerHTML || ''; },
      set src(v) { srcVal = v; attrs.src = v; domOps.push(['setSrc', tag, v]); },
      get src() { return srcVal; },
      setAttribute(k, v) { attrs[k] = String(v); if (k === 'src') srcVal = String(v); domOps.push(['setAttr', tag, k, String(v)]); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      emit(type, e = {}) { (listeners[type] || []).slice().forEach(fn => fn(e)); },
      focus() { domOps.push(['focus', tag, el.id]); },
      appendChild(child) {
        child.parentNode = el;
        child.parentElement = el;
        children.push(child);
        domOps.push(['append', tag, child.tagName, child._attrs.src || child.href || child.id || child.textContent || '']);
        if (child.tagName === 'SCRIPT' && opts.onScriptAppend) {
          opts.onScriptAppend(child, envApi);
        }
        return child;
      },
      removeChild(child) {
        const i = children.indexOf(child);
        if (i >= 0) children.splice(i, 1);
        child.parentNode = null;
        child.parentElement = null;
        domOps.push(['removeChild', tag, child.tagName, child._attrs.src || child.href || '']);
      },
      remove() {
        if (el.parentNode && el.parentNode.removeChild) el.parentNode.removeChild(el);
        else domOps.push(['remove', tag]);
      }
    };
    createdDom.push(el);
    return el;
  }

  const head = makeDomEl('head');
  const body = makeDomEl('body');
  const queryMap = new Map();
  const document = {
    head,
    body,
    documentElement: body,
    visibilityState: 'visible',
    createElement(tag) { return makeDomEl(tag); },
    querySelector(sel) { return queryMap.get(sel) || null; },
    elementsFromPoint() { return opts.elementsFromPoint ? opts.elementsFromPoint() : [body]; }
  };

  const getComputedStyle = () => ({ opacity: '1', transform: 'none', filter: 'none', visibility: 'visible' });

  // Fake window + listeners
  const winListeners = {};
  const win = {
    location: loc,
    innerWidth: opts.innerWidth || 1280,
    innerHeight: opts.innerHeight || 720,
    isBanter: opts.isBanter !== undefined ? opts.isBanter : true,
    user: opts.user !== undefined ? opts.user : { id: 'u1', name: 'Alice' },
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (winListeners[type]) winListeners[type] = winListeners[type].filter(f => f !== fn);
    },
    emit(type, e) { (winListeners[type] || []).slice().forEach(fn => fn(e)); }
  };
  if (opts.openPageMode === 'window') {
    win.openPage = url => openPages.push(['window.openPage', url]);
  } else if (opts.openPageMode === 'banter') {
    win.banter = { openPage: url => openPages.push(['banter.openPage', url]) };
  }
  if (opts.fireVPlayer) win.FireVPlayer = opts.fireVPlayer;

  // Fake Toastify
  const Toastify = opts.noToastify ? undefined : cfg => ({
    showToast() { toasts.push({ text: cfg.text, duration: cfg.duration }); }
  });

  // Fake BS SDK
  class Vector2 { constructor(x, y) { this.x = x; this.y = y; } }
  class Vector3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Vector4 { constructor(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } }

  class FakeGameObject {
    constructor(cfg) {
      this.__id = nextGoId++;
      this.name = cfg.name;
      this.parentName = cfg.parent ? cfg.parent.name : null;
      this.destroyed = false;
      this._events = {};
      this._components = [];
      this._audioSources = [];
      this._transforms = [];
      sdkCalls.push(['GameObject', {
        name: cfg.name,
        parent: this.parentName,
        localPosition: cleanVal(cfg.localPosition),
        localEulerAngles: cleanVal(cfg.localEulerAngles),
        localScale: cleanVal(cfg.localScale),
        layer: cfg.layer
      }]);
    }
    async Async() { return this; }
    async AddComponent(comp) {
      this._components.push(comp);
      sdkCalls.push(['AddComponent', this.name, comp.__kind || 'unknown', cleanVal(comp.__args || comp)]);
      return comp;
    }
    GetComponent(ct) { return this._byCt ? this._byCt[ct] || null : null; }
    async GetComponentAsync(type) {
      if (type === BS.Unity.Transform && this._unityTransform) return this._unityTransform;
      return null;
    }
    async GetComponentsInChildrenAsync(type) {
      if (type === BS.Unity.AudioSource) return this._audioSources;
      if (type === BS.Unity.Transform) return this._transforms;
      return [];
    }
    SetLocalScale(s) { sdkCalls.push(['SetLocalScale', this.name, cleanVal(s)]); }
    On(ev, fn) { (this._events[ev] = this._events[ev] || []).push(fn); }
    emit(ev, detail) { (this._events[ev] || []).slice().forEach(fn => fn({ detail })); }
    async WatchTransform(props, cb) { this._watchCb = cb; sdkCalls.push(['WatchTransform', this.name]); }
    Destroy() {
      this.destroyed = true;
      sdkCalls.push(['Destroy', this.name]);
    }
  }
  if (!opts.noSetActive) {
    FakeGameObject.prototype.SetActive = function (on) { sdkCalls.push(['SetActive', this.name, !!on]); };
  }

  const sceneListeners = {};
  const sceneOffCalls = [];
  const sceneObjects = {};
  const scene = {
    localUser: opts.sceneUser !== undefined ? opts.sceneUser : { uid: 'u1', name: 'Alice', isSpaceAdmin: !!opts.isSpaceAdmin },
    objects: sceneObjects,
    spaceState: opts.spaceState || { protected: {} },
    spaceStateJson: opts.spaceStateJson || { protected: {} },
    On(ev, fn) {
      (sceneListeners[ev] = sceneListeners[ev] || []).push(fn);
      sdkCalls.push(['scene.On', ev]);
      return () => { scene.Off(ev, fn); };
    },
    Off(ev, fn) {
      const list = sceneListeners[ev];
      const before = list ? list.length : 0;
      if (list) sceneListeners[ev] = list.filter(f => f !== fn);
      const removed = list ? sceneListeners[ev].length < before : false;
      sceneOffCalls.push([ev, fn, removed]);
      sdkCalls.push(['scene.Off', ev, removed]);
    },
    emit(ev, detail) { (sceneListeners[ev] || []).slice().forEach(fn => fn({ detail })); },
    async LegacyAttachObject(go, uid, attach) { sdkCalls.push(['LegacyAttachObject', go.name, uid, attach]); },
    SetProtectedSpaceProps(props) { sdkCalls.push(['SetProtectedSpaceProps', cleanVal(props)]); }
  };
  if (opts.openPageMode === 'scene') {
    scene.OpenPage = url => openPages.push(['scene.OpenPage', url]);
  }
  if (opts.spaceStateGetAll) {
    scene.SpaceStateGetAll = opts.spaceStateGetAll;
  }
  if (opts.getRoomInfo) {
    scene.GetRoomInfo = opts.getRoomInfo;
  }
  if (opts.isVR !== undefined) {
    scene.IsVR = typeof opts.isVR === 'function' ? opts.isVR : async () => opts.isVR;
  }
  if (opts.worldBrowserMode === 'named') {
    scene.SetWorldBrowserSize = (w, h) => {
      sdkCalls.push(['SetWorldBrowserSize', w, h]);
      if (opts.confirmSpaceSize !== false) {
        setTimeoutFake(() => {
          win.innerWidth = w;
          win.innerHeight = h;
          win.emit('resize', {});
        }, opts.spaceResizeDelay || 10);
      }
    };
  }
  if (opts.worldBrowserMode === 'prop' || opts.worldBrowserMode === 'named-and-prop') {
    scene.SetProp = (k, v) => {
      sdkCalls.push(['SetProp', k, cleanVal(v)]);
      if (opts.confirmSpaceSize !== false && v && v.w && v.h) {
        setTimeoutFake(() => {
          win.innerWidth = Number(v.w);
          win.innerHeight = Number(v.h);
          win.emit('resize', {});
        }, opts.spaceResizeDelay || 10);
      }
    };
  }
  if (!opts.noQueryComponents) {
    scene.QueryComponents = async query => {
      sdkCalls.push(['QueryComponents', query.items.length]);
      if (opts.onQueryComponents) opts.onQueryComponents(query.items);
    };
  }

  function makeCompClass(kind, extraProto) {
    class Comp {
      constructor(...args) {
        this.__kind = kind;
        this.__args = args.length === 1 ? args[0] : args;
        if (args.length === 1 && args[0] && typeof args[0] === 'object') Object.assign(this, args[0]);
      }
    }
    if (extraProto) Object.assign(Comp.prototype, extraProto);
    return Comp;
  }

  const BrowserProto = {
    ToggleInteraction(on) { browserActions.push(['ToggleInteraction', this.unityId, !!on]); },
    RunActions(json) { browserActions.push(['RunActions', this.unityId, json]); }
  };
  class FakeBrowser {
    constructor(settings) {
      this.__kind = 'Browser';
      this.__args = cleanVal(settings);
      this.unityId = String(nextBrowserId++);
      this._url = settings.url;
      this.pageWidth = settings.pageWidth;
      this.pageHeight = settings.pageHeight;
      this.rolloffMode = 1;
      this.minDistance = 1;
      this.maxDistance = 50;
    }
    set url(v) { this._url = v; browserActions.push(['browser.url', this.unityId, v]); }
    get url() { return this._url; }
  }
  Object.assign(FakeBrowser.prototype, BrowserProto);

  class FakeBanterBrowser {
    constructor(...args) {
      this.__kind = 'BanterBrowser';
      this.__args = cleanVal(args);
      this.unityId = String(nextBrowserId++);
      this._url = args[0];
    }
    set url(v) { this._url = v; browserActions.push(['banterBrowser.url', this.unityId, v]); }
    get url() { return this._url; }
  }
  Object.assign(FakeBanterBrowser.prototype, BrowserProto);

  class FakeMaterial {
    constructor(settings) {
      this.__kind = 'Material';
      this.__args = cleanVal(settings);
      this._texture = settings && settings.texture;
      this._color = settings && settings.color;
    }
    set texture(v) { this._texture = v; sdkCalls.push(['material.texture', v]); }
    get texture() { return this._texture; }
    set color(v) { this._color = v; sdkCalls.push(['material.color', cleanVal(v)]); }
    get color() { return this._color; }
  }

  class FakeComponentQuery {
    constructor() { this.items = []; }
    Add(comp, props) { this.items.push({ comp, props }); }
  }

  class FakeAttachedObject {
    constructor(cfg) { this.__kind = 'AttachedObject'; this.__args = cleanVal(cfg); }
    async Attach(uid) { sdkCalls.push(['AttachedObject.Attach', uid]); }
  }

  class FakeUI {}
  if (!opts.noUiKit) FakeUI.prototype.CreateKitButton = function () {};

  const BS = opts.noBS ? undefined : {
    Vector2,
    Vector3,
    Vector4,
    GameObject: class extends FakeGameObject {
      constructor(cfg) { super(cfg); gameObjects.push(this); }
    },
    Scene: opts.legacySdk ? undefined : { GetInstance: () => scene },
    BanterScene: { GetInstance: () => scene },
    Browser: opts.legacySdk ? undefined : FakeBrowser,
    BanterBrowser: FakeBanterBrowser,
    VideoPlayer: opts.noVideoPlayer ? undefined : makeCompClass('VideoPlayer'),
    BanterVideoPlayer: opts.noVideoPlayer ? undefined : makeCompClass('BanterVideoPlayer'),
    Plane: opts.legacySdk ? undefined : makeCompClass('Plane'),
    BanterPlane: makeCompClass('BanterPlane'),
    Material: opts.legacySdk ? undefined : FakeMaterial,
    BanterMaterial: makeCompClass('BanterMaterial'),
    BoxCollider: makeCompClass('BoxCollider'),
    Box: makeCompClass('Box'),
    Sphere: makeCompClass('Sphere'),
    Cylinder: makeCompClass('Cylinder'),
    ColliderEvents: opts.legacySdk ? undefined : makeCompClass('ColliderEvents'),
    BanterColliderEvents: makeCompClass('BanterColliderEvents'),
    AttachedObject: opts.noAttachedObject ? undefined : FakeAttachedObject,
    ComponentQuery: FakeComponentQuery,
    UI: opts.legacySdk ? undefined : FakeUI,
    BanterUI: FakeUI,
    CT: { Material: 7 },
    PN: { position: 'position', rotation: 'rotation', texture: 'texture' },
    AvatarBoneName: { HEAD: 0 },
    LegacyAttachmentPosition: { HEAD: 0, LEFT_HAND: 2, RIGHT_HAND: 3 },
    Unity: opts.noUnity ? undefined : {
      Transform: Symbol('Transform'),
      AudioSource: Symbol('AudioSource'),
      AudioRolloffMode: { Linear: 1 }
    }
  };
  if (BS) win.BS = BS;

  // Fake WebSocket
  class FakeWebSocket {
    constructor(url) {
      this.__id = nextSocketId++;
      this.url = url;
      this.readyState = FakeWebSocket.CONNECTING;
      this.sent = [];
      sockets.push(this);
      wsEvents.push(['connect', this.__id, url]);
    }
    send(data) {
      this.sent.push(data);
      wsEvents.push(['send', this.__id, data]);
    }
    close() {
      if (this.readyState === FakeWebSocket.CLOSED) return;
      this.readyState = FakeWebSocket.CLOSED;
      wsEvents.push(['close', this.__id]);
      if (this.onclose) this.onclose({});
    }
    _open() {
      this.readyState = FakeWebSocket.OPEN;
      wsEvents.push(['open', this.__id]);
      if (this.onopen) this.onopen({});
    }
    _receive(data) {
      if (this.onmessage) this.onmessage({ data });
    }
  }
  FakeWebSocket.CONNECTING = 0;
  FakeWebSocket.OPEN = 1;
  FakeWebSocket.CLOSED = 3;

  // Fake AbortController & fetch
  class FakeAbortController {
    constructor() {
      this.signal = { aborted: false, _listeners: [], addEventListener(t, f) { this._listeners.push(f); } };
    }
    abort() {
      this.signal.aborted = true;
      this.signal._listeners.forEach(f => f());
    }
  }
  const fakeFetch = async (url, init = {}) => {
    fetchCalls.push({ url, method: init.method, headers: cleanVal(init.headers), body: init.body });
    if (opts.onFetch) return opts.onFetch(url, init);
    return { ok: true, status: 200, json: async () => ({ code: 'LOG1234' }) };
  };

  // Fake external classes (FireNativeScreen, FireYouTubeResolver, FireTubiResolver, FirePlaylistPanel, ACCENTS)
  const nativeScreens = [];
  class FakeNativeScreen {
    constructor(coreRef, link, options = {}) {
      this.core = coreRef;
      this.link = link;
      this.opts = cleanVal(options);
      this.isDefault = !!options.isDefault;
      this.defaultStart = options.start;
      this.localStart = options.localStart;
      this.audioOnce = options.audioOnce;
      this.destroyed = false;
      this.prepared = true;
      this.offsetSynced = true;
      this.localOffset = null;
      this.playedOnce = false;
      this.youtubeId = win.MediaSources ? win.MediaSources.youtubeId(link) || null : null;
      this.maxHeight = this.youtubeId ? coreRef.youtubeMaxHeight() : null;
      this.tracks = this.youtubeId
        ? {
            audioTracks: [{ id: 'en', name: 'English' }, { id: 'ja', name: 'Japanese' }],
            audio: 'en',
            captionTracks: [{ id: '.en', name: 'English' }, { id: '.de', name: 'German' }],
            caption: '.en'
          }
        : null;
      this.go = opts.nativeGo || null;
      this._hasPlayed = false;
      this._picture = opts.nativePicture || null;
      this._textureId = 'asset_video_1';
      nativeScreens.push(this);
      nativeCalls.push(['NativeScreen.new', link, cleanVal(options)]);
    }
    destroy() { this.destroyed = true; nativeCalls.push(['NativeScreen.destroy', this.link]); }
    hasPlayed() { return this._hasPlayed; }
    isPreview() { return this.isDefault || !!(this.core.previewVideo && this.core.previewVideo.link === this.link); }
    localTime() { return 55; }
    localTimeAt() { return 50; }
    clearHold() { nativeCalls.push(['NativeScreen.clearHold', this.link]); }
    seek(t) { nativeCalls.push(['NativeScreen.seek', this.link, t]); }
    applyPaused() { nativeCalls.push(['NativeScreen.applyPaused', this.link]); }
    resync(force) { nativeCalls.push(['NativeScreen.resync', this.link, !!force]); }
    handle(msg) { nativeCalls.push(['NativeScreen.handle', this.link, msg.path, cleanVal(msg.data)]); }
    secondScreenPicture() { return this._picture; }
    textureId() { return this._textureId; }
    applyResolution() { nativeCalls.push(['NativeScreen.applyResolution', this.link]); }
  }

  class FakeYouTubeResolver {
    constructor() {
      this.isReady = true;
      this.failed = false;
      nativeCalls.push(['YouTubeResolver.new']);
    }
    async captions(id, trackId) {
      nativeCalls.push(['YouTubeResolver.captions', id, trackId]);
      if (opts.failCaptions) return { ok: false, cues: [] };
      return { ok: true, cues: [{ text: 'Hello' }], caption: trackId };
    }
    forget(id) { nativeCalls.push(['YouTubeResolver.forget', id]); }
    destroy() { nativeCalls.push(['YouTubeResolver.destroy']); }
  }

  class FakeTubiResolver {
    constructor() {
      this.isReady = !opts.failTubiStart;
      this.failed = !!opts.failTubiStart;
      this.failedAt = opts.failTubiStart ? now : 0;
      nativeCalls.push(['TubiResolver.new']);
    }
    static possible() { return opts.tubiPossible !== false; }
    async stream(link) {
      nativeCalls.push(['TubiResolver.stream', link]);
      if (opts.onTubiStream) return opts.onTubiStream(link);
      return { ok: true, url: 'https://cdn.tubi.test/stream.m3u8', mature: false };
    }
    destroy() { nativeCalls.push(['TubiResolver.destroy']); }
  }

  class FakePlaylistPanel {
    constructor(coreRef) {
      this.core = coreRef;
      this.visible = false;
      this.view = 'main';
      this.accent = 'teal';
      this.failed = false;
      nativeCalls.push(['PlaylistPanel.new', !!coreRef.isKaraoke]);
    }
    async build() { nativeCalls.push(['PlaylistPanel.build', !!this.core.isKaraoke]); }
    async open(keepView) { this.visible = true; nativeCalls.push(['PlaylistPanel.open', !!keepView]); }
    async close() { this.visible = false; nativeCalls.push(['PlaylistPanel.close']); }
    toggle(where) { this.visible = !this.visible; nativeCalls.push(['PlaylistPanel.toggle', where || null]); }
    destroy() { this.visible = false; nativeCalls.push(['PlaylistPanel.destroy']); }
    renderSoon() { nativeCalls.push(['PlaylistPanel.renderSoon']); }
    setStatus(text, ms) { nativeCalls.push(['PlaylistPanel.setStatus', text, ms]); }
  }

  const ACCENTS = {
    teal: { bright: 'rgb(120, 220, 222)' },
    violet: { bright: 'rgb(196, 181, 253)' }
  };

  const sandbox = {
    window: win,
    location: loc,
    navigator,
    document,
    getComputedStyle,
    localStorage,
    console: fakeConsole,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: clearIntervalFake,
    Date: FakeDate,
    Math: FakeMath,
    performance: fakePerformance,
    WebSocket: FakeWebSocket,
    AbortController: FakeAbortController,
    fetch: fakeFetch,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    JSON,
    Promise,
    Map,
    Set,
    BS,
    Toastify,
    ACCENTS,
    FireNativeScreen: opts.noNativeScreen ? undefined : FakeNativeScreen,
    FireYouTubeResolver: opts.noYouTubeResolver ? undefined : FakeYouTubeResolver,
    FireTubiResolver: opts.noTubiResolver ? undefined : FakeTubiResolver,
    FirePlaylistPanel: opts.noPlaylistPanel ? undefined : FakePlaylistPanel,
    FvpI18n: opts.noI18n ? undefined : class {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  vm.runInContext(COMMANDS_SRC, sandbox, { filename: 'commands.js' });
  vm.runInContext(MEDIA_SRC, sandbox, { filename: 'media-sources.js' });
  win.MediaSources = vm.runInContext('MediaSources', sandbox);
  vm.runInContext(coreSrc, sandbox, { filename: 'core.js' });

  const core = win.videoPlayerCore;
  core.hostUrl = opts.hostUrl !== undefined ? opts.hostUrl : 'vidya.test';
  if (opts.hostProtocol) core.hostProtocol = opts.hostProtocol;

  const makeScript = (attrs = {}, extra = {}) => ({
    ...extra,
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; }
  });

  const envApi = {
    sandbox,
    win,
    core,
    Core: vm.runInContext('Core', sandbox),
    FireLog: vm.runInContext('FireLog', sandbox),
    Commands: vm.runInContext('Commands', sandbox),
    MediaSources: win.MediaSources,
    BS,
    scene,
    sceneListeners,
    sceneOffCalls,
    winListeners,
    sceneObjects,
    sockets,
    gameObjects,
    nativeScreens,
    createdDom,
    queryMap,
    makeDomEl,
    makeScript,
    tick,
    advanceClock,
    flushMicrotasks,
    cleanup() { timers.clear(); },
    findGo(name) { return gameObjects.find(g => g.name === name); },
    findAllGo(prefix) { return gameObjects.filter(g => g.name && g.name.startsWith(prefix)); },
    FakeTubiResolver,
    FakePlaylistPanel,
    snapshot() {
      const storageObj = {};
      for (const k of [...store.keys()].sort()) storageObj[k] = store.get(k);
      return {
        sdkCalls,
        wsEvents,
        browserActions,
        nativeCalls,
        toasts,
        fetchCalls,
        openPages,
        domOps,
        storage: storageObj,
        logs,
        fireLogLines: cleanVal(envApi.FireLog.lines()),
        coreFields: cleanVal({
          isKaraoke: core.isKaraoke,
          destroyed: !!core.destroyed,
          blocked: !!core.blocked,
          allowUntrusted: core.allowUntrusted,
          allowMature: core.allowMature,
          captions: core.captions,
          autoSync: core.autoSync,
          defaultMode: core.defaultMode,
          modeOverride: core.modeOverride,
          modeStateRead: core.modeStateRead,
          serverVersion: core.serverVersion,
          roomFromAddress: core.roomFromAddress,
          instanceRoomJoined: core.instanceRoomJoined,
          instanceRoomUnknown: core.instanceRoomUnknown,
          extraButtonRowNumbers: core.extraButtonRowNumbers,
          karaokeSearchOptions: core.karaokeSearchOptions,
          params: core.params,
          player: core.player,
          nowPlaying: core.nowPlaying,
          tempVolume: core.tempVolume,
          spatialFade: core.spatialFade,
          viewerAudio: core.viewerAudio,
          viewerFade: core.viewerFade,
          realAudio: core.realAudio,
          viewerResolution: core.viewerResolution,
          chosenHandPlace: core.chosenHandPlace,
          currentHandPlace: core.currentHandPlace,
          youtubeNativeOff: core.youtubeNativeOff,
          youtubeRefusals: core.youtubeRefusals,
          youtubeHardFailures: core.youtubeHardFailures,
          youtubeQualityCap: core.youtubeQualityCap,
          youtubeNeedsClick: core.youtubeNeedsClick,
          browserFiles: core.browserFiles,
          ytTranslated: core.ytTranslated,
          ytTrackChoices: core.ytTrackChoices,
          ytSoundTrials: core.ytSoundTrials,
          ytCapsCarry: core.ytCapsCarry,
          embedCapsIntent: core.embedCapsIntent,
          embedCapsAsked: core.embedCapsAsked,
          defaultResume: core.defaultResume,
          previewResume: core.previewResume,
          previewVideo: core.previewVideo,
          unsentUnavailable: core.unsentUnavailable,
          roomJoined: core.roomJoined,
          screenReady: core.screenReady,
          staleWarned: core.staleWarned,
          worldObjectNames: core.worldObjects.map(g => g.name)
        })
      };
    }
  };
  return envApi;
}

async function runWithGuard(fn, env, label) {
  let timer;
  try {
    await Promise.race([
      (async () => {
        await fn(env);
        await env.flushMicrotasks();
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out (likely waiting on an unsettled promise)`)), 5000);
        if (timer.unref) timer.unref();
      })
    ]);
  } finally {
    clearTimeout(timer);
    env.cleanup();
  }
}

async function runParity(opts, fn) {
  const orig = createEnv(ORIG_SRC, typeof opts === 'function' ? opts() : opts);
  await runWithGuard(fn, orig, 'original core.js');
  const origSnap = orig.snapshot();

  const built = createEnv(BUILT_SRC, typeof opts === 'function' ? opts() : opts);
  await runWithGuard(fn, built, 'built core.js');
  const builtSnap = built.snapshot();

  assert.deepStrictEqual(builtSnap.coreFields, origSnap.coreFields, 'coreFields differ');
  assert.deepStrictEqual(builtSnap.storage, origSnap.storage, 'localStorage differs');
  assert.deepStrictEqual(builtSnap.wsEvents, origSnap.wsEvents, 'WebSocket events differ');
  assert.deepStrictEqual(builtSnap.browserActions, origSnap.browserActions, 'browser actions differ');
  assert.deepStrictEqual(builtSnap.nativeCalls, origSnap.nativeCalls, 'native/panel/resolver calls differ');
  assert.deepStrictEqual(builtSnap.sdkCalls, origSnap.sdkCalls, 'SDK calls differ');
  assert.deepStrictEqual(builtSnap.toasts, origSnap.toasts, 'toasts differ');
  assert.deepStrictEqual(builtSnap.fetchCalls, origSnap.fetchCalls, 'fetch calls differ');
  assert.deepStrictEqual(builtSnap.openPages, origSnap.openPages, 'openPage calls differ');
  assert.deepStrictEqual(builtSnap.domOps, origSnap.domOps, 'DOM operations differ');
  assert.deepStrictEqual(builtSnap.logs, origSnap.logs, 'console logs differ');
  assert.deepStrictEqual(builtSnap.fireLogLines, origSnap.fireLogLines, 'FireLog lines differ');
  return { orig, built, snap: builtSnap };
}

// ---------------------------------------------------------------- tests

test('parity: reading and defaulting settings, rooms, extra button rows, saved lists, and URL/ID helpers', async () => {
  // 1) World snippet with extra rows, unticked checkbox, shared/custom rooms, saved playlists
  await runParity({
    location: { href: 'https://world.example/club', host: 'world.example', hostname: 'world.example', search: '?volume=65' },
    user: { id: 'u1', name: 'Alice', instance: '-inst9' }
  }, async env => {
    const script = env.makeScript({
      scale: '2 2 2',
      instance: 'myroom',
      spatial: '', // unticked snippet checkbox -> 'false', NOT default 'true'
      'audio-3d': 'False',
      'untrusted-links': 'True',
      'one-for-each-instance': 'true',
      'button-2-position': '0 0 0',
      'button-2-position-is-set': 'true',
      'button-2-playlist': 'false',
      'button-3-position': '4 1 -2',
      'button-4-position': '0 0 0', // not set -> stops extra rows
      'karaoke-search-options': '  Acoustic , lyrics , ACOUSTIC , silence ',
      playlist: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1234567890abcd',
      playlists: [
        'PLabcdef1234567890',
        'https://docs.google.com/document/d/abc/edit',
        'https://drive.google.com/drive/folders/xyz',
        'https://drive.google.com/file/d/abc/view',
        'https://archive.org/details/classic_movie',
        'https://tubitv.com/series/12345',
        'https://plus.nasa.gov/series/cosmos',
        'https://www.eso.org/public/videos/',
        'https://esahubble.org/videos/',
        'https://example.org/lists/my%20songs.m3u',
        'https://www.twitch.tv/shroud' // 12th item -> capped at 10 total!
      ].join(', ')
    }, { snippet: {} });
    env.core.parseParams(script);
    assert.strictEqual(env.core.params.spatial, 'false');
    assert.strictEqual(env.core.allowMature, true);
    assert.deepStrictEqual(cleanVal(env.core.extraButtonRowNumbers), [2, 3]);
    assert.deepStrictEqual(cleanVal(env.core.karaokeSearchOptions), ['Acoustic', 'lyrics', 'silence']);
    const saved = env.core.getSavedLists();
    assert.strictEqual(saved.length, 10);
    // Test remaining helpers directly
    assert.strictEqual(env.core.listLabel('https://www.twitch.tv/shroud'), 'Twitch: shroud');
    assert.strictEqual(env.core.listLabel('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'YouTube video');
    assert.strictEqual(env.core.getId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.strictEqual(env.core.getId('https://notyoutube.example/watch?v=dQw4w9WgXcQ'), false);
    assert.strictEqual(env.core.getPlaylistId('RD1234567890abcd'), null);
    assert.strictEqual(env.core.roomForLog('https://w/s private:secret123'), 'https://w/s private:[redacted]');
    assert.strictEqual(
      env.core.urlForLog('https://vidya.test/playlist/?instance=https%3A%2F%2Fw%2Fs%20private%3Atopsecret&a=1'),
      'https://vidya.test/playlist/?instance=https%3A%2F%2Fw%2Fs+private%3A%5Bredacted%5D&a=1'
    );
    // shared: room and localhost placement-id
    env.core.setRoom('shared:global-party');
    assert.strictEqual(env.core.params.instance, 'global-party');
    assert.strictEqual(env.core.params['legacy-instance'], '');
    assert.deepStrictEqual(cleanVal(env.core.parseSearchOptions('none')), []);
    assert.deepStrictEqual(cleanVal(env.core.parseSearchOptions('')), ['karaoke', 'lyrics', 'zoom karaoke', 'silence']);
  });

  // 2) Own player page (?instance= in address), localhost placement-id, invalid playlist param
  await runParity({
    hostUrl: 'vidya.test',
    location: {
      href: 'https://vidya.test/playlist/?instance=https%3A%2F%2Fw%2Fs%20room%3Aabc%20private%3Akey1',
      host: 'vidya.test',
      hostname: 'vidya.test',
      search: '?instance=https%3A%2F%2Fw%2Fs%20room%3Aabc%20private%3Akey1'
    }
  }, async env => {
    env.core.parseParams(env.makeScript({ playlist: 'not-a-valid-playlist' }));
    assert.strictEqual(env.core.roomFromAddress, true);
    assert.strictEqual(env.core.params['world-instance'], 'https://w/s room:abc');
    assert.strictEqual(env.core.params['world-legacy-instance'], 'abc');
    assert.strictEqual(env.core.params.playlist, '');
  });

  // 3) Unity play mode localhost placement-id
  await runParity({
    location: { href: 'http://localhost:8080/index.html', host: 'localhost:8080', hostname: 'localhost', protocol: 'http:' }
  }, async env => {
    env.core.parseParams(env.makeScript({ instance: 'club', 'placement-id': 'snip-42' }));
    assert.strictEqual(env.core.params.instance, 'http://localhost:8080/index.html room:club snippet:snip-42');
    assert.strictEqual(env.core.params['legacy-instance'], '');
  });
});

test('parity: startup in playlist & karaoke modes, button rows, trigger box, 2D fallback, Toastify, and init cancel', async () => {
  // 1) Playlist mode in-world with 2 button rows, panel setup, openPlaylist debounce, pressLook
  await runParity({
    openPageMode: 'window',
    noI18n: true,
    noPlaylistPanel: true,
    onScriptAppend(el, env) {
      const src = el._attrs.src || '';
      if (src.includes('playlist-panel.js')) {
        env.sandbox.FirePlaylistPanel = env.FakePlaylistPanel;
        env.sandbox.setTimeout(() => el.emit('load'), 5);
      }
      // i18n.js intentionally stalls to exercise the 8s timeout!
    }
  }, async env => {
    env.core.parseParams(env.makeScript({
      'button-2-position': '3 1 -2',
      'button-2-playlist': 'false',
      'space-screen': 'false',
      'hand-controls': 'false'
    }));
    await env.core.init();
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    assert.strictEqual(env.core.shouldUsePlaylistPanel(), true);
    const panelP = env.core.setupPlaylistPanel();
    await env.tick(8100); // triggers 8s i18n timeout, then loads playlist-panel.js
    await awaitSettled(panelP, 'setupPlaylistPanel');
    assert.ok(env.core.playlistPanel, 'panel created');
    // Click playlist button twice within 600ms -> second debounced; after 600ms toggles again
    const plBtn = env.findGo('FireVPlayer_ButtonPlaylistIcon');
    assert.ok(plBtn, 'playlist button created');
    plBtn.emit('click');
    env.advanceClock(300);
    plBtn.emit('click'); // debounced!
    await env.tick(250); // pressLook restores white + scale 1 after 220ms
    env.advanceClock(400);
    plBtn.emit('click'); // toggles closed
  });

  // 2) Karaoke mode with legacy layout (no Reload/PlayPause), Singers button & box trigger enter/exit
  await runParity({
    location: { search: '?mode=karaoke' },
    openPageMode: 'scene',
    noUiKit: true
  }, async env => {
    env.core.parseParams(env.makeScript({
      'reload-button': 'false',
      'play-pause-button': 'false',
      'space-screen': 'false',
      'box-trigger-enter-enabled': 'true',
      'box-trigger-exit-enabled': 'true',
      'singer-button-space': 'world',
      'singer-button-position': '1 2 3'
    }));
    await env.core.init();
    assert.strictEqual(env.core.isKaraoke, true);
    assert.strictEqual(env.core.shouldUsePlaylistPanel(), false);
    await env.core.setupBrowserElement('https://vidya.test/?mode=karaoke&captions=true&mute=false&volume=40&start=0');
    await env.core.setupJoinLeaveButton();
    // Connect a websocket so trigger commands send
    const wsP = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await wsP;
    env.core.player = {
      host: { id: 'u9', name: 'Host' },
      playlist: [],
      players: [{ id: 'u1', name: 'Alice', a: true }],
      locked: false
    };
    const trigger = env.findGo('FireVPlayer_BoxTrigger');
    assert.ok(trigger, 'box trigger created');
    // Stepping in starts karaoke track
    trigger.emit('trigger-enter', { user: { isLocal: true, uid: 'u1' }, collider: { id: 'body' } });
    // Now song is playing for u1; stepping out waits 5s then sends REMOVE_FROM_PLAYERS
    env.core.player.playlist = [{ link: 'https://youtu.be/dQw4w9WgXcQ', user: { id: 'u1', name: 'Alice' } }];
    trigger.emit('trigger-exit', { user: { isLocal: true, uid: 'u1' }, collider: { id: 'body' } });
    await env.tick(4900);
    assert.ok(!env.sockets[0].sent.some(s => s.includes('remove-from-players')), 'not removed before 5s');
    await env.tick(200);
    assert.ok(env.sockets[0].sent.some(s => s.includes('remove-from-players')), 'removed at 5s');
    // Singers button click opens playlist page via scene.OpenPage
    const singerBtn = env.findGo('FireVPlayer_SingerButton');
    singerBtn.emit('click');
  });

  // 3) 2D fallback (non-Banter), guest user, URL ?user=, Toastify load timeout, and init cancellation
  await runParity({
    isBanter: false,
    user: null,
    noToastify: true,
    location: { search: '?user=u77-_-Bob%20Smith' }
  }, async env => {
    env.core.parseParams(env.makeScript({}));
    const initP = env.core.init();
    await env.tick(10100); // Toastify script timeout at 10s
    await awaitSettled(initP, 'init after Toastify timeout');
    assert.deepStrictEqual(cleanVal(env.win.user), { id: 'u77', name: 'Bob Smith' });
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist');
  });

  // Guest user when no ?user= param
  await runParity({ isBanter: false, user: null }, async env => {
    env.core.parseParams(env.makeScript({}));
    await env.core.init();
    assert.ok(env.win.user && env.win.user.name.startsWith('Guest '));
  });

  // Destroy during joinInstanceRoom cancels init() with e.cancelled === true
  await runParity({
    getRoomInfo: () => new Promise(() => {})
  }, async env => {
    env.core.parseParams(env.makeScript({}));
    let caught = null;
    const p = env.core.init().catch(e => { caught = e; });
    await env.flushMicrotasks();
    env.core.destroy();
    await env.tick(2000); // next GetRoomInfo poll sees destroyed and finishes
    await awaitSettled(p, 'cancelled init');
    assert.ok(caught && caught.cancelled === true, 'init rejected with cancelled=true');
  });
});

test('parity: websocket connect, heartbeat, silence watchdog (50s boundary), older server, and reconnect', async () => {
  // 1) Server answers heartbeat -> dies silently -> still alive at 49s, reconnects at 50s + 1s delay
  await runParity({}, async env => {
    let connects = 0;
    let closes = 0;
    const p = env.core.setupWebsocket('space', null, () => { connects++; }, () => { closes++; });
    env.sockets[0]._open();
    await p;
    assert.strictEqual(connects, 1);
    assert.strictEqual(env.core.connected(), true);
    // Heartbeat reply marks server as heartbeat-aware and is NOT parsed as a room message
    env.sockets[0]._receive('{"path":"heartbeat"}');
    await env.tick(20000); // periodic heartbeat sent at 20s
    await env.tick(29000); // 49s quiet: still connected!
    assert.strictEqual(env.sockets.length, 1);
    assert.strictEqual(env.sockets[0].readyState, 1);
    await env.tick(1000); // 50s quiet: closed and reconnect scheduled
    assert.strictEqual(env.sockets[0].readyState, 3);
    await env.tick(999);
    assert.strictEqual(env.sockets.length, 1, 'reconnect waits full 1000ms');
    await env.tick(1);
    assert.strictEqual(env.sockets.length, 2, 'new websocket opened after 1000ms');
    assert.strictEqual(closes, 1);
    env.sockets[1]._open();
    assert.strictEqual(connects, 2);
  });

  // 2) Older server (sends room message but no heartbeat reply) is NOT disconnected at 50s
  await runParity({}, async env => {
    const p = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await p;
    env.sockets[0]._receive(JSON.stringify({ path: env.Commands.LOCK_STATE_CHANGED, data: { locked: true } }));
    await env.tick(60000);
    assert.strictEqual(env.sockets.length, 1, 'older server without heartbeat replies stays connected');
    assert.strictEqual(env.sockets[0].readyState, 1);
  });

  // 3) Server that never sends anything at all IS disconnected at 50s
  await runParity({}, async env => {
    const p = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await p;
    await env.tick(49000);
    assert.strictEqual(env.sockets[0].readyState, 1);
    await env.tick(1000);
    assert.strictEqual(env.sockets[0].readyState, 3);
  });
});

test('parity: joining an instance room (public, private, event, host-ext, errors, and 15s timeout boundary)', async () => {
  // 1) Private instance with key (redacted in logs, sets world-instance & clears legacy-instance)
  await runParity({
    getRoomInfo: async () => ({ ok: true, roomKind: 'private', isPrivateInstance: true, key: 'sec ret 99' })
  }, async env => {
    env.core.parseParams(env.makeScript({ instance: 'club' }));
    await env.core.joinInstanceRoom();
    assert.strictEqual(env.core.params.instance, 'https://world.example/space room:club private:secret99');
    assert.strictEqual(env.core.params['legacy-instance'], '');
    assert.strictEqual(env.core.params['world-instance'], 'https://world.example/space room:club');
    assert.strictEqual(env.core.params['world-legacy-instance'], 'club');
    assert.match(env.core.worldRoomQuery(), /world-instance=.*world-legacy-instance=club/);
  });

  // 2) Event instance via host-ext event after initial 'loading' reply
  await runParity({
    getRoomInfo: async () => ({ ok: false, error: 'loading' })
  }, async env => {
    env.core.parseParams(env.makeScript({ instance: 'club' }));
    const p = env.core.joinInstanceRoom();
    await env.flushMicrotasks();
    env.scene.emit('host-ext', { command: 'instances', evt: 'room', data: { roomKind: 'event', isEventInstance: true, eventsV2Id: 7788 } });
    await p;
    assert.strictEqual(env.core.params.instance, 'https://world.example/space room:club event:7788');
  });

  // 3) app_unavailable keeps world room with instanceRoomUnknown=false; unknown error sets true
  await runParity({ getRoomInfo: async () => ({ ok: false, error: 'app_unavailable' }) }, async env => {
    env.core.parseParams(env.makeScript({ instance: 'club' }));
    await env.core.joinInstanceRoom();
    assert.strictEqual(env.core.instanceRoomUnknown, false);
  });
  await runParity({ getRoomInfo: async () => ({ ok: true, roomKind: 'private', isPrivateInstance: true, key: '' }) }, async env => {
    env.core.parseParams(env.makeScript({ instance: 'club' }));
    await env.core.joinInstanceRoom();
    assert.strictEqual(env.core.instanceRoomUnknown, true);
  });

  // 4) 15s timeout boundary (still pending at 14900ms, resolved as unknown at 15000ms)
  await runParity({ getRoomInfo: async () => ({ ok: false, error: 'loading' }) }, async env => {
    env.core.parseParams(env.makeScript({ instance: 'club' }));
    let done = false;
    const p = env.core.joinInstanceRoom().then(() => { done = true; });
    await env.tick(14900);
    assert.strictEqual(done, false, 'should still wait before 15s');
    await env.tick(100);
    await awaitSettled(p, 'joinInstanceRoom 15s timeout');
    assert.strictEqual(done, true);
    assert.strictEqual(env.core.instanceRoomUnknown, true);
  });
});

test('parity: playback updates, playlist & karaoke queue edits, sync, track mismatch, and live stream window', async () => {
  await runParity({}, async env => {
    env.core.parseParams(env.makeScript({ 'space-screen': 'false' }));
    const wsP = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await wsP;
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    const seen = [];
    const listener = m => seen.push(m.path);
    const badListener = () => { throw new Error('listener boom'); };
    env.core.addMessageListener(listener);
    env.core.addMessageListener(badListener);

    const send = obj => env.core.parseMessage(JSON.stringify(obj));
    const C = env.Commands;
    env.win.FireVPlayer = { build: '2026-12-20', realBuild: b => !!b && !b.includes('__FVP') };
    env.core.unsentUnavailable = new Set(['https://www.youtube.com/watch?v=unavail0001']);

    // initial-sync flushes unsentUnavailable, logs server version mismatch, sets countdown
    send({
      path: C.PLAYBACK_UPDATE,
      data: {
        type: 'initial-sync',
        version: '2026-12-28',
        video: {
          host: { id: 'u1', name: 'Alice' },
          playlist: [
            { link: 'https://www.youtube.com/watch?v=track000001', title: 'Track 1', duration: 200000 },
            { link: 'https://www.youtube.com/watch?v=track000002', title: 'Track 2', duration: 150000 }
          ],
          currentTrack: 0,
          currentTime: -3,
          lastStartTime: 1699999997,
          paused: false
        }
      }
    });
    assert.strictEqual(env.core.roomJoined, true);
    assert.strictEqual(env.core.unsentUnavailable.size, 0);

    // Playlist item mutations
    send({ path: C.ITEM_APPENDED, data: { video: { link: 'https://www.youtube.com/watch?v=track000003', title: 'Track 3', duration: 180000 } } });
    send({ path: C.ITEM_INSERTED, data: { index: 1, video: { link: 'https://www.youtube.com/watch?v=track000004', title: 'Track 4', duration: 120000 } } });
    send({ path: C.ITEM_MOVED, data: { oldIndex: 3, newIndex: 1, newCurrentTrack: 0 } });
    send({ path: C.ITEM_REPLACED, data: { index: 1, newVideo: { link: 'https://www.youtube.com/watch?v=track000005', title: 'Track 5', duration: 190000 } } });
    send({ path: C.ITEM_REMOVED, data: { index: 2, newCurrentTrack: 0 } });

    // Waiting videos toast for host, karaoke singer mutations (including out-of-bounds move -> requestState)
    send({ path: C.WAITING_VIDEOS, data: { waiting: [{ name: 'Bob', v: { link: 'https://youtu.be/wait0000001', title: 'Wait Song' } }] } });
    send({ path: C.SINGER_LIST_UPDATED, data: { players: [{ id: 'u2', name: 'Bob', a: true }] } });
    send({ path: C.SINGER_ADDED, data: { player: { id: 'u3', name: 'Carol', a: true } } });
    send({ path: C.SINGER_MOVED, data: { oldIndex: 1, newIndex: 0 } });
    send({ path: C.SINGER_MOVED, data: { oldIndex: 9, newIndex: 0 } }); // out of bounds -> requestState
    send({ path: C.SINGER_REMOVED, data: { userId: 'u2' } });
    send({ path: C.AUTO_ADVANCE_STATE_CHANGED, data: { autoAdvance: true } });

    // Sync, pause, browser commands, volume commands, metadata updates
    send({ path: C.SYNC_TIME, data: { t: 10 } });
    send({ path: C.SET_BROWSER_URL, data: { link: 'https://vidya.test/?custom=1' } });
    send({ path: C.CLICK_BROWSER, data: { x: 100, y: 200 } });
    send({ path: C.CLICK_BROWSER, data: { fx: 0.5, fy: 0.25 } });
    send({ path: C.SHOW_REPLACE_PROMPT });
    send({ path: C.SET_ABSOLUTE_VOLUME, data: 60 });
    send({ path: C.SET_VOLUME_INCREMENT, data: 10 });
    send({ path: 'pause-state-changed', data: { paused: true, currentTime: 25, lastStartTime: 1699999975 } });
    send({ path: C.NOW_PLAYING, data: { link: 'https://www.youtube.com/watch?v=track000001', text: 'DJ Live', start: 1699999975 } });
    send({ path: C.LISTS_UPDATED, data: { lists: [{ id: 'sh1', link: 'PL1234567890abcd' }] } });
    send({ path: C.LOCK_STATE_CHANGED, data: { locked: true } });
    send({ path: C.AUTO_SYNC_STATE_CHANGED, data: { enabled: true } });
    send({ path: C.CAN_TAKE_OVER_STATE_CHANGED, data: { canTakeOver: true } });
    send({ path: C.HOST_CHANGED, data: { host: { id: 'u2', name: 'Bob' } } });
    send({ path: C.VOTING_STATE_CHANGED, data: { canVote: true } });
    send({ path: C.HOST_SEEK, data: { newLastStartTime: 1699999950, newCurrentTime: 50, paused: false } });
    send({ path: C.RESET_BROWSER });
    send({ path: C.ERROR, data: { message: 'Room refused' } });

    // Track changed with mismatch triggers fixTrackMismatch + requestState
    send({
      path: C.TRACK_CHANGED,
      data: {
        newTrackIndex: 1,
        newLastStartTime: 1700000000,
        newCurrentTime: -2,
        track: { link: 'https://www.youtube.com/watch?v=mismatch001', title: 'Mismatch', duration: 240000 }
      }
    });
    send({
      path: C.READY_START,
      data: { link: 'https://www.youtube.com/watch?v=mismatch001', newLastStartTime: 1700000001, newCurrentTime: -1 }
    });

    // Live stream position & 12h window / 15s LIVE_NEAR_S boundary
    send({
      path: C.LIVE_POSITION,
      data: { link: 'https://www.youtube.com/watch?v=mismatch001', newLastStartTime: 1699900000, newCurrentTime: 50000, liveStart: 1699900000 }
    });
    const serverNow = 1699900000 + 50000;
    const range = env.core.liveRange(serverNow);
    assert.deepStrictEqual(cleanVal(range), { start: 50000 - 12 * 3600, end: 50000 });
    const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    assert.strictEqual(env.core.atLivePoint(50000 - 14.9, range), true);
    assert.strictEqual(env.core.liveTimeText(50000 - 14.9, range, fmt), 'LIVE');
    assert.strictEqual(env.core.atLivePoint(50000 - 15, range), false);
    assert.strictEqual(env.core.liveTimeText(50000 - 15, range, fmt), '-0:15 / LIVE');

    env.core.removeMessageListener(badListener);
    env.core.removeMessageListener(listener);
  });
});

test('parity: native screen handoff, failures, quality ladder, reload debounce, previews, YouTube tracks/captions, and Tubi', async () => {
  const YT1 = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const YT2 = 'https://www.youtube.com/watch?v=9bZkp7q19f0';
  const YT_SHORT = 'https://www.youtube.com/shorts/abcdefghijk';
  const MP4 = 'https://files.example/video.mp4';
  const MP3 = 'https://files.example/song.mp3';
  const WEBM_VP9 = 'https://files.example/video.vp9.webm';
  const BILI = 'https://www.bilibili.com/video/BV1xx411c7mD';

  // 1) wantsNativeScreen rules, browser <-> native transitions, default video, quality ladder, failures, reload debounce
  await runParity({}, async env => {
    env.core.parseParams(env.makeScript({
      'youtube-native': 'true',
      'untrusted-links': 'true',
      'space-screen': 'false',
      playlist: 'PL1234567890abcd',
      youtube: YT1
    }));
    await env.core.init();
    const wsP = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await wsP;
    env.core.player = { playlist: [], currentTrack: 0, paused: false, lastStartTime: 1699999990 };
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    // Default video starts on native screen and asks default playlist
    assert.ok(env.core.nativeScreen && env.core.nativeScreen.isDefault);
    assert.strictEqual(env.core.wantsNativeScreen(MP4), true);
    assert.strictEqual(env.core.wantsNativeScreen(MP3), false);
    assert.strictEqual(env.core.wantsNativeScreen(WEBM_VP9), false);
    assert.strictEqual(env.core.wantsNativeScreen(YT_SHORT), false);
    assert.strictEqual(env.core.wantsNativeScreen(BILI), true);

    // Default video fails -> browser resumes from native screen's time
    env.core.playFileInBrowser(YT1, 'cut off');
    assert.strictEqual(env.core.nativeScreen, null);
    assert.ok(env.core.defaultResume && env.core.defaultResume.link === YT1);

    // Room plays YT2 on native screen -> dropYouTubeQuality steps 1080 -> 720 -> 480 -> 360 (after youtubeNativePlayed clears refusal)
    env.core.youtubeNativePlayed();
    env.core.player.playlist = [{ link: YT2, title: 'Track 2', duration: 200000 }];
    env.core.updateScreen({ path: env.Commands.TRACK_CHANGED });
    assert.ok(env.core.nativeScreen && env.core.nativeScreen.link === YT2);
    assert.strictEqual(env.core.dropYouTubeQuality(1080), true);
    assert.strictEqual(env.core.youtubeQualityCap, 720);
    assert.strictEqual(env.core.dropYouTubeQuality(720), true);
    assert.strictEqual(env.core.youtubeQualityCap, 480);

    // YouTube audio trial -> failure reverts choice; captions load ok & fail
    env.core.youtubeResolver();
    env.core.setYouTubeAudio('ja');
    const trial = env.core.youtubeSoundTrial('9bZkp7q19f0');
    assert.ok(trial);
    env.core.youtubeSoundSettled('9bZkp7q19f0', false, trial);
    assert.strictEqual(env.core.youtubeTrackChoice('9bZkp7q19f0').audio, '');
    env.core.setYouTubeCaptions('.de');
    await env.flushMicrotasks();
    assert.strictEqual(env.core.youtubeTrackChoice('9bZkp7q19f0').caps, '.de');

    // Reload screen debounce: second press within 3s ignored, press after 3s runs
    env.core.reloadScreen();
    const countAfterFirst = env.nativeScreens.length;
    env.advanceClock(2900);
    env.core.reloadScreen();
    assert.strictEqual(env.nativeScreens.length, countAfterFirst, 'reload debounced within 3000ms');
    env.advanceClock(100);
    env.core.reloadScreen();
    assert.strictEqual(env.nativeScreens.length, countAfterFirst + 1, 'reload allowed at 3000ms');

    // Preview start/stop on native screen
    env.core.startPreview({ link: YT2, title: 'Preview Same' });
    env.core.stopPreview();

    // All failure notice strings
    env.core.playFileInBrowser(YT2, 'ip mismatch');
    env.core.playFileInBrowser(YT2, 'not loaded in time');
    env.core.playFileInBrowser(YT2, 'kept stalling');
    env.core.playFileInBrowser(YT2, 'other reason');
    env.core.playFileInBrowser(BILI, 'setup failed');
    env.core.playFileInBrowser(MP4, 'player failed', 'codec error');
  });

  // 2) Embed captions, NEEDS_CLICK, Tubi resolver restart after 60s up to 2 restarts, answerTubiStream
  await runParity({
    failTubiStart: true,
    worldBrowserMode: 'named'
  }, async env => {
    env.core.parseParams(env.makeScript({ 'youtube-native': 'false' }));
    env.core.player = { playlist: [{ link: YT1, title: 'YT1' }], currentTrack: 0 };
    const setupP = env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.tick(100);
    await setupP;
    assert.ok(env.core.browser && env.core.browser.surface, 'started on space surface');
    // NEEDS_CLICK moves YouTube off space surface onto a clickable BS Browser
    env.core.recieveBrowserMessage({ path: env.Commands.NEEDS_CLICK, data: { link: YT1 } });
    assert.strictEqual(env.core.youtubeNeedsClick, true);
    assert.strictEqual(env.core.browser.surface, null);

    // Embed caption tracks & switching captions on YouTube embed
    env.core.recieveBrowserMessage({
      path: env.Commands.CAPTION_TRACKS,
      data: { videoId: 'dQw4w9WgXcQ', tracks: [{ id: '.en', name: 'English' }, { id: '.fr', name: 'French' }], current: '.en', translated: true }
    });
    assert.ok(env.core.youtubeTracks().embed === true);
    env.core.setYouTubeCaptions('.fr');
    env.core.setYouTubeCaptions(''); // back to translated default

    // Tubi resolver restart policy: fails -> returns null before 60s -> restarts at 60s (max 2 restarts)
    assert.strictEqual(await env.core.tubiResolver(), null);
    env.advanceClock(59000);
    assert.strictEqual(await env.core.tubiResolver(), null);
    env.advanceClock(1000);
    assert.ok(await env.core.tubiResolver(), 'restart #1 returns fresh resolver');
    assert.strictEqual(env.core.tubiRestarts, 1);
    env.advanceClock(60000);
    assert.ok(await env.core.tubiResolver(), 'restart #2 returns fresh resolver');
    assert.strictEqual(env.core.tubiRestarts, 2);
    env.advanceClock(60000);
    assert.strictEqual(await env.core.tubiResolver(), null, 'capped at 2 restarts');
    assert.strictEqual(env.core.tubiRestarts, 2);

    // answerTubiStream with navigation guard
    await env.core.answerTubiStream({ n: 7, link: 'https://tubitv.com/movies/12345' });
  });

  // 3) Tubi script load timeout at 20s (TUBI_SCRIPT_MS)
  await runParity({ noTubiResolver: true }, async env => {
    env.core.parseParams(env.makeScript({}));
    let settled = false;
    const p = env.core.tubiResolver().then(v => { settled = true; return v; });
    await env.tick(19900);
    assert.strictEqual(settled, false, 'tubiResolver still waiting before 20s');
    await env.tick(100);
    assert.strictEqual(await awaitSettled(p, 'tubiResolver 20s timeout'), null);
    assert.strictEqual(env.core.tubiScript, null, 'timed-out tubiScript cleared');
  });
});

test('parity: space-page screen, second screens (8s wait & repoints), screen shape, and resolutions', async () => {
  // 1) SetProp space surface confirmation (already at size -> nudges down 16px -> back up), iframe messaging & cover log
  await runParity({
    worldBrowserMode: 'prop',
    innerWidth: 1600,
    innerHeight: 900
  }, async env => {
    env.core.parseParams(env.makeScript({ geometry: 'primitive: box; width: 1.1; height: 0.6; depth: 0.05' }));
    const p = env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.tick(200);
    await p;
    assert.ok(env.core.spaceSurface && env.core.browser && env.core.browser.iframe);
    // Queue message before iframe load, then load flushes & schedules 3s cover log
    env.core.sendBrowserMessage({ path: env.Commands.MUTE, data: 'true' }, true);
    env.core.browser.iframe.emit('load');
    await env.tick(3100);
    // Inbound postMessage from valid origin vs wrong origin
    env.win.emit('message', {
      source: env.core.browser.iframe.contentWindow,
      origin: 'https://evil.example',
      data: JSON.stringify({ path: env.Commands.SCREEN_LOG, data: { text: 'ignored' } })
    });
    env.win.emit('message', {
      source: env.core.browser.iframe.contentWindow,
      origin: 'https://vidya.test',
      data: JSON.stringify({ path: env.Commands.SCREEN_LOG, data: { text: 'hello from space', warn: true, notice: 'Heads up' } })
    });
    // Resolution change on space surface
    env.core.setScreenResolution(1920);
    await env.tick(100);
    assert.strictEqual(env.core.screenResolution(), 1920);
    env.core.releaseSpaceSurface();
  });

  // 2) Space surface timeout at 5s (SPACE_SIZE_CONFIRM_MS) falls back to BS Browser + second screens 8s wait & repoints
  await runParity({
    worldBrowserMode: 'named',
    confirmSpaceSize: false,
    onQueryComponents(items) {
      items.forEach(({ comp }) => { comp.texture = 'Fire-V-Player'; });
    }
  }, async env => {
    // Register a Unity scene object whose BS Material starts with empty texture (queried via QueryComponents)
    const mat = { texture: '', color: null, unityId: 'm9' };
    env.sceneObjects.wall1 = { name: 'CinemaWall', GetComponent: ct => (ct === env.BS.CT.Material ? mat : null) };
    env.core.parseParams(env.makeScript({}));
    const p = env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.tick(4900);
    assert.strictEqual(env.core.screenReady, undefined, 'space surface still waiting before 5s');
    await env.tick(200);
    await awaitSettled(p, 'setupBrowserElement space surface fallback');
    assert.strictEqual(env.core.spaceSurface, null, 'space surface released after 5s timeout');
    assert.ok(env.core.browser && env.core.browser.component);
    // Second screen shows loading url until 8s BROWSER_TEXTURE_WAIT_MS
    assert.ok(mat.texture.includes('SecondScreenLoading.png'));
    await env.tick(7800);
    assert.ok(mat.texture.includes('SecondScreenLoading.png'), 'still loading before 8s');
    await env.tick(200);
    assert.match(mat.texture, /^asset_browser_/);
    // Repoint timers fire at 5s, 15s, 40s
    await env.tick(41000);
    env.core.releaseSecondScreens();
    assert.strictEqual(mat.texture, 'fire-v-player');
  });

  // 3) Standalone Quest device resolution cap (2560 max) vs PC (3840 max)
  await runParity({
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Linux aarch64', userAgentData: { platform: 'Android' } },
    storage: { 'fire-v-player-resolution': '3840' }
  }, async env => {
    env.core.parseParams(env.makeScript({ resolution: '1600' }));
    assert.strictEqual(env.core.isStandaloneDevice(), true);
    assert.strictEqual(env.core.isStandaloneHeadset(), true);
    assert.strictEqual(env.core.loadResolutionPref(), 2560);
    assert.deepStrictEqual(cleanVal(env.core.screenResolutionChoices()), [1280, 1920, 2560]);
    env.core.setScreenResolution(null);
    assert.strictEqual(env.core.screenResolution(), 1600);
  });
});

test('parity: volume steps, spatial fade, 2D/3D Unity speakers, and head marker', async () => {
  await runParity({
    storage: { 'fire-v-player-audio': '3d', 'fire-v-player-fade': 'on' }
  }, async env => {
    env.core.parseParams(env.makeScript({
      volume: '40',
      spatial: 'true',
      'spatial-min-distance': '5',
      'spatial-max-distance': '20',
      'audio-position': '1 2 3',
      'audio-position-left': '-2 2 3',
      'audio-position-right': '4 2 3',
      'space-screen': 'false'
    }));
    await env.core.init();
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');

    // Volume streak up [1, 3, 5, 10] + dedup within 60ms + streak reset after 700ms
    env.core.params.mute = 'true';
    env.core.volume(true); // +1 -> 41, unmutes
    assert.strictEqual(env.core.params.volume, 41);
    assert.strictEqual(env.core.params.mute, 'false');
    env.advanceClock(59);
    env.core.volume(true); // ignored duplicate (<60ms)
    assert.strictEqual(env.core.params.volume, 41);
    env.advanceClock(1);
    env.core.volume(true); // +3 -> 44 (at 60ms, streak continues)
    assert.strictEqual(env.core.params.volume, 44);
    env.advanceClock(200);
    env.core.volume(true); // +5 -> 49
    env.advanceClock(200);
    env.core.volume(true); // +10 -> 59
    env.advanceClock(700);
    env.core.volume(true); // streak expired (>=700ms) -> +1 -> 60
    assert.strictEqual(env.core.params.volume, 60);

    // Down streak [3, 5, 10]
    env.core.volume(false); // -3 -> 57
    env.advanceClock(100);
    env.core.volume(false); // -5 -> 52
    env.advanceClock(100);
    env.core.volume(false); // -10 -> 42
    assert.strictEqual(env.core.params.volume, 42);

    // setOwnVolume & mute & back/forward (host vs non-host)
    env.core.setOwnVolume(50);
    env.core.mute();
    env.core.setOwnVolume(60); // up while muted -> unmutes
    env.core.vol(55);
    env.core.player = { host: { id: 'u1', name: 'Alice' } };
    const wsP = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await wsP;
    env.core.back(); // host in playlist mode -> WS HOST_SKIP_BACK
    env.core.forward();
    env.core.isKaraoke = true;
    env.core.back(); // host in karaoke mode -> browser SKIP_BACK
    env.core.forward();

    // Head marker + freshHeadPose + spatial fade (500ms throttle)
    const headGo = env.findGo('FireVPlayer_HeadMarker');
    assert.ok(headGo && headGo._watchCb);
    headGo._unityTransform = {
      async GetPosition() { return { x: 1, y: 2, z: -18 }; },
      async GetRotation() { return { x: 0, y: 0, z: 0, w: 1 }; }
    };
    const fresh = await env.core.freshHeadPose();
    assert.strictEqual(fresh.source, 'marker');
    env.advanceClock(600);
    headGo._watchCb({ position: { x: 1, y: 2, z: -18 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }); // dist 15 -> fade 0.5
    assert.strictEqual(env.core.spatialFade, 0.5);

    // Attach Unity AudioSources + Transforms to screen GO and test 3D/2D + left/right speaker placement
    const screenGo = env.core.browser.go;
    const speakerOps = [];
    const mkSpeaker = (handle, name) => ({
      handle,
      async SetSpatialBlend(v) { speakerOps.push(['blend', handle, v]); },
      async SetRolloffMode(v) { speakerOps.push(['rolloff', handle, v]); },
      async SetMinDistance(v) { speakerOps.push(['min', handle, v]); },
      async SetMaxDistance(v) { speakerOps.push(['max', handle, v]); },
      async GetName() { return name; }
    });
    const mkTransform = name => ({
      async GetName() { return name; },
      async SetPosition(p) { speakerOps.push(['pos', name, cleanVal(p)]); }
    });
    screenGo._audioSources = [mkSpeaker(1, 'Video Sound FrontLeft'), mkSpeaker(2, 'Video Sound FrontRight')];
    screenGo._transforms = [mkTransform('Video Sound FrontLeft'), mkTransform('Video Sound FrontRight')];
    await env.core.applyAudio(true);
    assert.strictEqual(env.core.realAudio, true);
    env.core.setAudioMode('2d');
    await env.flushMicrotasks();
    env.core.setFade('off');
    await env.flushMicrotasks();
    assert.strictEqual(env.core.audioModeLabel(), '2D');
    assert.strictEqual(env.core.fadeLabel(), 'Off');
  });
});

test('parity: hand controls (VR vs desktop, places, mirrored wrist, In Front, collapse, volume bar, rejoin)', async () => {
  // 1) VR mode: left wrist, step through places, right wrist mirrored, In Front, off, volume bar & collapse
  await runParity({
    isVR: true
  }, async env => {
    env.core.parseParams(env.makeScript({
      'hand-controls': 'true',
      'hand-controls-position': '0.1 0.05 0.08',
      'hand-controls-rotation': '10 20 30'
    }));
    await env.core.init();
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.tick(1200); // builds left wrist + 1s LegacyAttachObject delay
    assert.strictEqual(env.core.currentHandPlace, 'left');
    assert.strictEqual(env.core.handPlaceLabel(), 'Left Wrist');

    // Toggle collapse twice
    env.core.toggleHandControls();
    assert.strictEqual(env.core.handControlsCollapsed(), true);
    env.core.toggleHandControls();
    assert.strictEqual(env.core.handControlsCollapsed(), false);

    // Hand volume bar: block 5 -> 50, block 1 -> 10, block 1 within 60ms ignored, block 1 after 60ms -> 0
    env.core.handVolumeStep(5);
    assert.strictEqual(env.core.params.volume, 50);
    env.core.handVolumeStep(1);
    assert.strictEqual(env.core.params.volume, 10);
    env.advanceClock(50);
    env.core.handVolumeStep(1); // deduped (<60ms)
    assert.strictEqual(env.core.params.volume, 10);
    env.advanceClock(20);
    env.core.handVolumeStep(1); // turns down to 0
    assert.strictEqual(env.core.params.volume, 0);

    // Step to right wrist (mirrored), then view, then front (needs headPose), then off
    await env.core.nextHandPlace();
    await env.tick(1200);
    assert.strictEqual(env.core.currentHandPlace, 'right');

    env.core.lastHead = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
    env.core.setHandPlace('front');
    await env.tick(200);
    assert.strictEqual(env.core.currentHandPlace, 'front');

    // Local user leaves & rejoins -> 5s rejoin timer rebuilds hand controls
    env.scene.emit('user-left', { isLocal: true });
    assert.strictEqual(env.core.handControls, null);
    env.scene.emit('user-joined', { isLocal: true });
    await env.tick(4900);
    assert.strictEqual(env.core.handControls, null, 'rejoin waits 5s');
    await env.tick(200);
    assert.ok(env.core.handControls, 'rebuilt after 5s');

    env.core.setHandPlace('off');
    assert.strictEqual(env.core.handControls, null);
  });

  // 2) Desktop mode: IsVR() === false defaults to big-corner and filters out left/right wrist
  await runParity({ isVR: false }, async env => {
    env.core.parseParams(env.makeScript({ 'hand-controls': 'true' }));
    assert.deepStrictEqual(cleanVal(await env.core.handPlaces()), ['view', 'big-corner', 'corner', 'front', 'off']);
    assert.strictEqual(await env.core.handPlace(), 'big-corner');
  });
});

test('parity: captions, mode switches, admin take over, blacklist, notices, stale files, FireLog, search overlay, and cleanup', async () => {
  await runParity(() => ({
    storage: { 'fire-v-player-captions': 'false' },
    spaceState: { protected: { 'fire-v-player-mode': 'karaoke', 'fire-v-player-admin': 'u1:123' } },
    spaceStateGetAll: async () => ({ protected: { 'fire-v-player-mode': 'karaoke' } }),
    fireVPlayer: {
      build: '2026-12-28',
      builds: { core: '2026-12-28', 'native-video': '2026-12-01' },
      realBuild: b => typeof b === 'string' && b !== '' && !b.includes('__FVP'),
      addStaleFile(name, build) { (this.staleFiles = this.staleFiles || []).push({ name, build }); }
    }
  }), async env => {
    env.core.parseParams(env.makeScript({ 'space-screen': 'false', captions: 'true' }));
    await env.core.init(); // runs checkBuildMarks -> warnStaleFiles (60s notice)
    assert.strictEqual(env.core.loadCaptionsPref(), true);
    assert.strictEqual(env.sandbox.localStorage.getItem('fire-v-player-captions'), null);

    const wsP = env.core.setupWebsocket('space', null, () => {});
    env.sockets[0]._open();
    await wsP;
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.core.setupPlaylistPanel();
    await env.core.playlistPanel.open();

    // Captions toggle
    env.core.setCaptions(false);
    assert.strictEqual(env.core.captions, false);
    env.core.setCaptions(true);

    // Mode override read, watch, public ignored, protected switches mode & rebuilds open panel
    env.core.defaultMode = 'playlist';
    assert.strictEqual(await env.core.loadModeOverride(), 'karaoke');
    env.core.watchModeOverride();
    env.scene.emit('space-state-changed', [{ property: 'fire-v-player-mode', isPublic: true, newValue: 'karaoke' }]);
    assert.strictEqual(env.core.isKaraoke, false, 'public mode write ignored');
    env.scene.emit('space-state-changed', [{ property: 'fire-v-player-mode', isPublic: false, newValue: 'karaoke' }]);
    await env.core.modeSwitch;
    assert.strictEqual(env.core.isKaraoke, true);

    // setModeOverride timeout at 6s (MODE_WRITE_TIMEOUT_MS) & space-state-error refusal
    assert.strictEqual(env.core.setModeOverride('playlist'), true);
    await env.tick(5900);
    assert.notStrictEqual(env.core.modeWriteTimer, null, 'still waiting before 6s');
    await env.tick(100);
    assert.strictEqual(env.core.modeWriteTimer, null, 'timed out at 6s');
    env.scene.emit('space-state-error', { key: 'fire-v-player-mode', code: 'not_authorized' });

    // Admin take over: write -> protected change sends ADMIN_TAKE_OVER; unknown instance refuses with null
    assert.strictEqual(env.core.adminTakeOver(), true);
    env.scene.emit('space-state-changed', [{ property: 'fire-v-player-admin', isPublic: false, newValue: 'u1:999' }]);
    assert.ok(env.sockets[0].sent.some(s => s.includes('admin-take-over')));
    env.core.instanceRoomUnknown = true;
    assert.strictEqual(env.core.adminTakeOver(), null);
    assert.strictEqual(env.core.setModeOverride('playlist'), null);
    env.core.instanceRoomUnknown = false;

    // Blacklist enforcement: forces 100% volume, closes panel, repeats every 5s, unblocks cleanly
    env.core.setBlocked(true);
    assert.strictEqual(env.core.params.volume, 100);
    assert.strictEqual(env.core.playlistPanel.visible, false);
    await env.tick(5100);
    env.core.setBlocked(false);
    assert.strictEqual(env.core.blockedTimer, null);

    // Notice expiry boundary (12s NOTICE_MS)
    env.core.notice('Check this out');
    env.advanceClock(11999);
    assert.strictEqual(env.core.currentNotice(), 'Check this out');
    env.advanceClock(1);
    assert.strictEqual(env.core.currentNotice(), '');

    // FireLog redaction, prefix filtering, listener, and Share Log (https vs http, abort)
    const heard = [];
    const unlisten = env.FireLog.listen(line => heard.push(line));
    env.sandbox.console.log('[Core] Signed https://user:pw@cdn.test/v?token=secret123&ok=1 {"uid":"u99"}');
    env.sandbox.console.log('Unrelated third-party log');
    unlisten();
    assert.strictEqual(heard.length, 1);
    assert.ok(!heard[0].includes('pw') && !heard[0].includes('secret123') && !heard[0].includes('u99'));
    const badShare = await env.FireLog.share('http://vidya.test', ['info']);
    assert.strictEqual(badShare.ok, false);
    const okShare = await env.FireLog.share('https://vidya.test', ['info']);
    assert.strictEqual(okShare.ok, true);
    assert.strictEqual(okShare.url, 'https://vidya.test/log/LOG1234');

    // Search overlay UI
    const overlay = env.makeDomEl('div');
    const openBtn = env.makeDomEl('button');
    const input = env.makeDomEl('input');
    const clearBtn = env.makeDomEl('button');
    const closeBtn = env.makeDomEl('button');
    const submitBtn = env.makeDomEl('button');
    const recent = env.makeDomEl('div');
    env.queryMap.set('.search-overlay', overlay);
    env.queryMap.set('#open-search-overlay-btn', openBtn);
    env.queryMap.set('.search-overlay-box .searchInput', input);
    env.queryMap.set('#clear-search-btn', clearBtn);
    env.queryMap.set('#close-search-btn', closeBtn);
    env.queryMap.set('#submit-search-btn', submitBtn);
    env.queryMap.set('.recent-searches', recent);
    const searches = [];
    env.core.setupSearchOverlay(q => searches.push(q), 'Playlist');
    openBtn.emit('click');
    input.value = 'synthwave';
    input.emit('keydown', { key: 'Enter', preventDefault() {} });
    assert.deepStrictEqual(searches, ['synthwave']);
    openBtn.emit('click');
    clearBtn.emit('click');
    assert.strictEqual(input.value, '');
    overlay.emit('click', { target: overlay });
    assert.strictEqual(overlay.style.display, 'none');

    // Cleanup via window.cleanupVideoPlayer()
    env.win.playlistPlayerInstance = {};
    env.win.karaokePlayerInstance = {};
    env.win.playerInstance = {};
    env.win.playlistUiInstance = {};
    env.win.karaokeUiInstance = {};
    env.win.onYouTubeIframeAPIReady = () => {};
    env.win.cleanupVideoPlayer();
    assert.strictEqual(env.core.destroyed, true);
    assert.strictEqual(env.win.videoPlayerCore, null);
    assert.strictEqual(env.win.playlistPlayerInstance, null);
    assert.strictEqual(env.win.onYouTubeIframeAPIReady, null);
  });
});

test('parity: timeout, cap, and boundary conditions (clamps, streak, countdown, audio poll, FireLog, retries, embed caps)', async () => {
  // 1) Resolution min/max clamps (640 / 3840) and volume streak exact 699ms vs 700ms boundary
  await runParity({}, async env => {
    env.core.parseParams(env.makeScript({ 'space-screen': 'false', volume: '40' }));
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    assert.strictEqual(env.core.clampResolution(200), 640);
    assert.strictEqual(env.core.clampResolution(8000), 3840);
    env.core.volume(true); // +1 -> 41
    env.advanceClock(699);
    env.core.volume(true); // < 700ms -> streak continues (+3 -> 44)
    assert.strictEqual(env.core.params.volume, 44);
    env.advanceClock(700);
    env.core.volume(true); // >= 700ms -> streak resets (+1 -> 45)
    assert.strictEqual(env.core.params.volume, 45);
  });

  // 2) AUDIO_CHECK_MS (1500ms) polling discovers new speakers while audioBusyUntil is active
  await runParity({}, async env => {
    env.core.parseParams(env.makeScript({ 'space-screen': 'false' }));
    await env.core.init();
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.core.browser.ready;
    const screenGo = env.core.browser.go;
    let blended = 0;
    screenGo._audioSources = [{
      handle: 99,
      async SetSpatialBlend() { blended++; },
      async SetRolloffMode() {},
      async SetMinDistance() {},
      async SetMaxDistance() {},
      async GetName() { return 'OraSpeaker'; }
    }];
    env.core.audioBusyUntil = env.sandbox.Date.now() + 20000;
    await env.tick(1400);
    assert.strictEqual(blended, 0, 'audio poll has not fired before 1500ms');
    await env.tick(100);
    assert.strictEqual(blended, 1, 'audio poll fires at 1500ms');
  });

  // 3) COUNTDOWN_SAME_MS (1500ms) keeps native screen within 1500ms, rebuilds at >= 1500ms
  await runParity({}, async env => {
    const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    env.core.parseParams(env.makeScript({ 'youtube-native': 'true', 'space-screen': 'false' }));
    env.core.player = { playlist: [{ link: YT, title: 'Song' }], currentTrack: 0 };
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    const first = env.core.nativeScreen;
    first._hasPlayed = true;
    const base = env.sandbox.performance.now() + 5000;
    first.countdownFor = base;
    env.core.countdownUntil = base + 1000; // within 1500ms -> same countdown
    env.core.updateScreen();
    assert.strictEqual(env.core.nativeScreen, first, 'kept within COUNTDOWN_SAME_MS');
    env.core.countdownUntil = base + 1600; // past 1500ms -> fresh countdown
    env.core.updateScreen();
    assert.notStrictEqual(env.core.nativeScreen, first, 'rebuilt past COUNTDOWN_SAME_MS');
  });

  // 4) embedCaptionTracks 2-attempt cap (n >= 2)
  await runParity({}, async env => {
    env.core.parseParams(env.makeScript({ 'space-screen': 'false' }));
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    env.core.chooseYouTubeTrack('dQw4w9WgXcQ', 'caps', '.fr');
    const tracks = [{ id: '.en', name: 'English' }, { id: '.fr', name: 'French' }];
    env.core.embedCaptionTracks({ videoId: 'dQw4w9WgXcQ', tracks, current: '.en' });
    env.core.embedCaptionTracks({ videoId: 'dQw4w9WgXcQ', tracks, current: '.en' });
    env.core.embedCaptionTracks({ videoId: 'dQw4w9WgXcQ', tracks, current: '.en' });
    assert.strictEqual(env.core.embedCapsAsked.n, 2);
  });

  // 5) FireLog 400-line ring cap, 300KB share budget, localhost trailing-$ host check, and 15s share abort timeout
  await runParity({
    onFetch(url, init) {
      if (url.includes('hang.test')) {
        return new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => {
            const e = new Error('aborted');
            e.name = 'AbortError';
            reject(e);
          });
        });
      }
      return { ok: true, status: 200, json: async () => ({ code: 'BIG1234' }) };
    }
  }, async env => {
    // 450 lines of ~550 chars each -> capped to 400 lines, and total bytes (~220KB) + large about (>100KB) trims oldest on share!
    const pad = 'x'.repeat(540);
    for (let i = 0; i < 450; i++) env.sandbox.console.log(`[Core] line-${String(i).padStart(3, '0')} ${pad}`);
    assert.strictEqual(env.FireLog.lines().length, 400);
    assert.ok(env.FireLog.lines()[0].includes('line-050'));
    const spoofed = await env.FireLog.share('http://localhost.evil.test:3000', []);
    assert.strictEqual(spoofed.ok, false);
    const bigHeader = ['h'.repeat(120 * 1024)];
    const trimmed = await env.FireLog.share('https://vidya.test', bigHeader);
    assert.strictEqual(trimmed.ok, true);
    // 15s abort timeout boundary
    let shareRes = null;
    const shareP = env.FireLog.share('https://hang.test', []).then(r => { shareRes = r; });
    await env.tick(14900);
    assert.strictEqual(shareRes, null, 'share still waiting before 15s');
    await env.tick(100);
    await awaitSettled(shareP, 'FireLog.share 15s abort');
    assert.strictEqual(shareRes.ok, false);
    assert.match(shareRes.reason, /didn't answer in time/);
  });

  // 6) loadModeOverride 4s timeout, isVR 3s timeout, and retryModeOverride (6 tries * 5s)
  await runParity(() => {
    let calls = 0;
    return {
      isVR: () => new Promise(() => {}),
      spaceStateGetAll: () => {
        calls++;
        if (calls === 1) return new Promise(() => {}); // hangs past 4s
        if (calls < 7) return Promise.resolve({}); // 5 retries without protected key
        return Promise.resolve({ protected: { 'fire-v-player-mode': 'karaoke' } }); // 6th retry succeeds!
      }
    };
  }, async env => {
    env.core.parseParams(env.makeScript({ 'space-screen': 'false' }));
    env.core.defaultMode = 'playlist';
    // isVR 3s timeout
    let vrRes = null;
    const vrP = env.core.isVR().then(v => (vrRes = v));
    await env.tick(2900);
    assert.strictEqual(vrRes, null, 'isVR still waiting before 3s');
    await env.tick(100);
    assert.strictEqual(await awaitSettled(vrP, 'isVR 3s timeout'), true);
    // loadModeOverride 4s timeout
    let modeDone = false;
    const modeP = env.core.loadModeOverride().then(v => { modeDone = true; return v; });
    await env.tick(3900);
    assert.strictEqual(modeDone, false, 'loadModeOverride still waiting before 4s');
    await env.tick(100);
    assert.strictEqual(await awaitSettled(modeP, 'loadModeOverride 4s timeout'), null);
    assert.strictEqual(env.core.modeStateRead, false);
    // retryModeOverride succeeds on 6th try (after 30s)
    const retryP = env.core.retryModeOverride();
    await env.tick(29900);
    assert.strictEqual(env.core.isKaraoke, false, 'not switched before 6th try');
    await env.tick(200);
    await awaitSettled(retryP, 'retryModeOverride 6th try');
    assert.strictEqual(env.core.isKaraoke, true, 'switched on 6th try');
  });

  // 7) Legacy SDK (Banter* components, no SetActive, LegacyAttachObject head marker) & speakerTransform fallback
  await runParity({
    legacySdk: true,
    noSetActive: true,
    noAttachedObject: true,
    openPageMode: 'banter'
  }, async env => {
    env.core.parseParams(env.makeScript({ 'audio-position': '2 1 3', 'space-screen': 'false' }));
    await env.core.init();
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.core.browser.ready;
    env.core.openPage('https://vidya.test/playlist/');
    // speakerTransform fallback (no matching named transforms -> GetGameObject -> GetComponentAsync(Transform))
    const moved = [];
    const screenGo = env.core.browser.go;
    screenGo._transforms = [];
    screenGo._audioSources = [{
      handle: 7,
      async SetSpatialBlend() {},
      async SetRolloffMode() {},
      async SetMinDistance() {},
      async SetMaxDistance() {},
      async GetName() { return 'MonoSpeaker'; },
      async GetGameObject() {
        return {
          async GetComponentAsync() {
            return { async SetPosition(p) { moved.push(cleanVal(p)); } };
          }
        };
      }
    }];
    await env.core.applyAudio(true);
    assert.deepStrictEqual(moved, [{ x: 2, y: 1, z: -3 }]);
  });
});

test('parity: youtubeHardFailures threshold (2 not 3), 50-entry YouTube caches, and destroy listener removal', async () => {
  // 1) Two hard failures turn off native YouTube for the visit even when youtubeRefusals resets in between
  await runParity({}, async env => {
    const YT1 = 'https://www.youtube.com/watch?v=hardfail001';
    const YT2 = 'https://www.youtube.com/watch?v=hardfail002';
    const YT3 = 'https://www.youtube.com/watch?v=hardfail003';
    const YT4 = 'https://www.youtube.com/watch?v=hardfail004';
    env.core.parseParams(env.makeScript({ 'youtube-native': 'true', 'space-screen': 'false' }));
    await env.core.init();

    // First hard failure ('cut off'): 1 refusal, 1 hard failure -> still tries native YouTube
    env.core.playFileInBrowser(YT1, 'cut off');
    assert.strictEqual(env.core.youtubeRefusals, 1);
    assert.strictEqual(env.core.youtubeHardFailures, 1);
    assert.ok(!env.core.youtubeNativeOff, 'still on native YouTube after 1 hard failure');
    assert.strictEqual(env.core.wantsNativeYouTube(YT4), true);

    // Smooth play resets youtubeRefusals to 0, leaving youtubeHardFailures at 1
    env.core.youtubeNativePlayed();
    assert.strictEqual(env.core.youtubeRefusals, 0);
    assert.strictEqual(env.core.youtubeHardFailures, 1);

    // A passing (non-hard) failure raises refusals to 1, hard failures still 1 -> still tries native
    env.core.playFileInBrowser(YT2, 'not loaded in time');
    assert.strictEqual(env.core.youtubeRefusals, 1);
    assert.strictEqual(env.core.youtubeHardFailures, 1);
    assert.ok(!env.core.youtubeNativeOff, 'still on native YouTube after 1 hard + 1 soft failure');
    assert.strictEqual(env.core.wantsNativeYouTube(YT4), true);

    // Smooth play resets refusals to 0 again, then a second hard failure ('player failed') hits 2 hard failures
    // while youtubeRefusals is only 1 -> must switch YouTube to browser for the visit!
    env.core.youtubeNativePlayed();
    assert.strictEqual(env.core.youtubeRefusals, 0);
    env.core.playFileInBrowser(YT3, 'player failed', 'codec error');
    assert.strictEqual(env.core.youtubeRefusals, 1);
    assert.strictEqual(env.core.youtubeHardFailures, 2);
    assert.strictEqual(env.core.youtubeNativeOff, true, 'native YouTube turns off after 2 hard failures, not 3');
    assert.strictEqual(env.core.wantsNativeYouTube(YT4), false, 'wantsNativeYouTube returns false once youtubeNativeOff is set');
  });

  // 2) ytTranslated, ytTrackChoices, and ytSoundTrials are each capped at 50 entries, oldest evicted first
  await runParity({}, async env => {
    env.core.parseParams(env.makeScript({ 'youtube-native': 'true', 'space-screen': 'false' }));
    await env.core.init();
    await env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    const vid = i => `vid_${String(i).padStart(7, '0')}`; // 11 chars

    // 2a) ytTranslated (Set, LRU-refreshed, capped at 50)
    for (let i = 0; i < 50; i++) {
      env.core.embedCaptionTracks({ videoId: vid(i), tracks: [{ id: '.en', name: 'English' }], current: '.en', translated: true });
    }
    assert.strictEqual(env.core.ytTranslated.size, 50);
    assert.strictEqual(env.core.ytTranslated.has(vid(0)), true);
    env.core.embedCaptionTracks({ videoId: vid(50), tracks: [{ id: '.en', name: 'English' }], current: '.en', translated: true });
    assert.strictEqual(env.core.ytTranslated.size, 50);
    assert.strictEqual(env.core.ytTranslated.has(vid(0)), false, 'ytTranslated evicts oldest entry past 50');
    assert.strictEqual(env.core.ytTranslated.has(vid(1)), true);
    assert.strictEqual(env.core.ytTranslated.has(vid(50)), true);
    // Refreshing vid(1) makes vid(2) the oldest
    env.core.embedCaptionTracks({ videoId: vid(1), tracks: [{ id: '.en', name: 'English' }], current: '.en', translated: true });
    env.core.embedCaptionTracks({ videoId: vid(51), tracks: [{ id: '.en', name: 'English' }], current: '.en', translated: true });
    assert.strictEqual(env.core.ytTranslated.size, 50);
    assert.strictEqual(env.core.ytTranslated.has(vid(1)), true, 'ytTranslated keeps refreshed entry');
    assert.strictEqual(env.core.ytTranslated.has(vid(2)), false, 'ytTranslated evicts next oldest after refresh');

    // 2b) ytTrackChoices (Map, LRU-refreshed, capped at 50)
    for (let i = 0; i < 50; i++) {
      env.core.chooseYouTubeTrack(vid(i), 'caps', `.t${i}`);
    }
    assert.strictEqual(env.core.ytTrackChoices.size, 50);
    assert.strictEqual(env.core.ytTrackChoices.has(vid(0)), true);
    env.core.chooseYouTubeTrack(vid(50), 'caps', '.t50');
    assert.strictEqual(env.core.ytTrackChoices.size, 50);
    assert.strictEqual(env.core.ytTrackChoices.has(vid(0)), false, 'ytTrackChoices evicts oldest entry past 50');
    assert.strictEqual(env.core.ytTrackChoices.has(vid(1)), true);
    assert.strictEqual(env.core.ytTrackChoices.has(vid(50)), true);
    // Refreshing vid(1) makes vid(2) the oldest
    env.core.chooseYouTubeTrack(vid(1), 'audio', 'ja');
    env.core.chooseYouTubeTrack(vid(51), 'caps', '.t51');
    assert.strictEqual(env.core.ytTrackChoices.size, 50);
    assert.strictEqual(env.core.ytTrackChoices.has(vid(1)), true, 'ytTrackChoices keeps refreshed entry');
    assert.strictEqual(env.core.ytTrackChoices.has(vid(2)), false, 'ytTrackChoices evicts next oldest after refresh');

    // 2c) ytSoundTrials (Map, capped at 50, oldest evicted first)
    const firstLink = `https://www.youtube.com/watch?v=${vid(0)}`;
    env.core.player = { playlist: [{ link: firstLink, title: 'S0' }], currentTrack: 0 };
    env.core.updateScreen();
    assert.ok(env.core.nativeScreen, 'native screen active for sound trials');
    for (let i = 0; i < 50; i++) {
      const id = vid(i);
      env.core.nativeScreen.link = `https://www.youtube.com/watch?v=${id}`;
      env.core.nativeScreen.youtubeId = id;
      env.core.nativeScreen.tracks = {
        audioTracks: [{ id: 'en', name: 'English' }, { id: 'ja', name: 'Japanese' }],
        audio: 'en',
        captionTracks: [],
        caption: null
      };
      env.core.setYouTubeAudio('ja');
    }
    assert.strictEqual(env.core.ytSoundTrials.size, 50);
    assert.ok(env.core.youtubeSoundTrial(vid(0)), '50th sound trial keeps oldest entry');
    env.core.nativeScreen.link = `https://www.youtube.com/watch?v=${vid(50)}`;
    env.core.nativeScreen.youtubeId = vid(50);
    env.core.nativeScreen.tracks = {
      audioTracks: [{ id: 'en', name: 'English' }, { id: 'ja', name: 'Japanese' }],
      audio: 'en',
      captionTracks: [],
      caption: null
    };
    env.core.setYouTubeAudio('ja');
    assert.strictEqual(env.core.ytSoundTrials.size, 50);
    assert.strictEqual(env.core.youtubeSoundTrial(vid(0)), null, 'ytSoundTrials evicts oldest entry past 50');
    assert.ok(env.core.youtubeSoundTrial(vid(1)), 'ytSoundTrials keeps second entry');
    assert.ok(env.core.youtubeSoundTrial(vid(50)), 'ytSoundTrials keeps newest entry');
  });

  // 3) destroy() removes every scene and window listener it registered, passing the exact same function references
  await runParity({
    isVR: true,
    worldBrowserMode: 'named'
  }, async env => {
    env.core.parseParams(env.makeScript({
      spatial: 'true',
      'hand-controls': 'true'
    }));
    await env.core.init();
    const setupP = env.core.setupBrowserElement('https://vidya.test/?mode=playlist&captions=true&mute=false&volume=40&start=0');
    await env.tick(1200);
    await awaitSettled(setupP, 'setupBrowserElement for destroy listener test');
    env.core.watchModeOverride();

    const expectedSceneListeners = [
      ['pose-update', env.core.onPoseUpdate, 'onPoseUpdate'],
      ['pose-update', env.core.onHeadPose, 'onHeadPose'],
      ['user-left', env.core.onHandUserLeft, 'onHandUserLeft'],
      ['user-joined', env.core.onHandUserJoined, 'onHandUserJoined'],
      ['user-left', env.core.onHeadUserLeft, 'onHeadUserLeft'],
      ['user-joined', env.core.onHeadUserJoined, 'onHeadUserJoined'],
      ['space-state-changed', env.core.onSpaceStateChanged, 'onSpaceStateChanged'],
      ['space-state-error', env.core.onSpaceStateError, 'onSpaceStateError']
    ];
    for (const [ev, fn, name] of expectedSceneListeners) {
      assert.strictEqual(typeof fn, 'function', `${name} must be registered before destroy`);
      assert.ok(
        (env.sceneListeners[ev] || []).includes(fn),
        `${name} must be registered on scene event "${ev}"`
      );
    }
    const surfaceOnMessage = env.core.spaceSurface && env.core.spaceSurface.onMessage;
    assert.strictEqual(typeof surfaceOnMessage, 'function', 'spaceSurface.onMessage must be registered');
    assert.ok((env.winListeners.message || []).includes(surfaceOnMessage), 'spaceSurface.onMessage must be registered on window');

    env.core.destroy();

    for (const [ev, fn, name] of expectedSceneListeners) {
      assert.ok(
        env.sceneOffCalls.some(([offEv, offFn, removed]) => offEv === ev && offFn === fn && removed === true),
        `destroy() must call scene.Off("${ev}", ${name}) with the exact registered function`
      );
      assert.ok(
        !(env.sceneListeners[ev] || []).includes(fn),
        `${name} must no longer be attached to scene event "${ev}" after destroy()`
      );
    }
    for (const ev of ['pose-update', 'user-left', 'user-joined', 'space-state-changed', 'space-state-error']) {
      assert.strictEqual((env.sceneListeners[ev] || []).length, 0, `no listeners left on "${ev}" after destroy()`);
    }
    assert.strictEqual((env.winListeners.message || []).length, 0, 'no window message listeners left after destroy()');
  });
});
