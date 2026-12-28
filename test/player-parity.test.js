'use strict';
// Side-by-side behavioral parity tests: runs the ORIGINAL public/player.js
// (test/fixtures/player.orig.txt) and the TypeScript build (public/player.js)
// against identical deterministic fakes for the page/DOM, BasePlayer, Core,
// YT.Player, MediaSwitch, MediaSources, world bridges, timers, and clock, and
// asserts exact parity across calls, messages, DOM elements, logs, and fields.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'player.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(process.env.FVP_TEST_PLAYER_PATH || path.join(ROOT, 'public', 'player.js'), 'utf8');
const COMMANDS_SRC = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
const MEDIA_SRC = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');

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

function createEnv(playerSrc, opts = {}) {
  let now = opts.startTime || 1700000000000;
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
  const advanceClock = ms => { now += ms; };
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
      now = earliest.at;
      if (earliest.interval != null) earliest.at = now + earliest.interval;
      else timers.delete(earliest.id);
      earliest.fn();
      await flushMicrotasks(2);
    }
    if (end > now) now = end;
    await flushMicrotasks(2);
  };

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

  // Recorded observations
  const logs = [];
  const domOps = [];
  const ytCalls = [];
  const mediaSwitchCalls = [];
  const coreCalls = [];
  const wsSent = [];
  const worldMessages = [];
  const toasts = [];
  const scriptsLoaded = [];

  const fakeConsole = {
    log: (...a) => logs.push(['log', a.map(x => typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x)).join(' ')]),
    info: (...a) => logs.push(['info', a.map(String).join(' ')]),
    warn: (...a) => logs.push(['warn', a.map(x => typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x)).join(' ')]),
    error: (...a) => logs.push(['error', a.map(String).join(' ')])
  };

  // Minimal DOM with parent/sibling links, classList, innerHTML child parsing, and querySelector
  function makeEl(tag, initialAttrs = {}) {
    const attrs = { ...initialAttrs };
    const listeners = {};
    const children = [];
    const classes = new Set((initialAttrs.class || '').split(/\s+/).filter(Boolean));
    let rawInnerHtml = '';
    let text = '';
    const el = {
      tagName: tag.toUpperCase(),
      id: initialAttrs.id || '',
      style: {},
      parentNode: null,
      childNodes: children,
      children,
      _attrs: attrs,
      _listeners: listeners,
      _classes: classes,
      get className() { return [...classes].join(' '); },
      set className(v) {
        classes.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
      },
      classList: {
        add(c) { classes.add(c); domOps.push(['classAdd', el.id || el.className, c]); },
        remove(c) { classes.delete(c); domOps.push(['classRemove', el.id || el.className, c]); },
        contains(c) { return classes.has(c); }
      },
      get offsetWidth() {
        domOps.push(['reflow', el.id || el.className]);
        return 100;
      },
      get textContent() { return text; },
      set textContent(v) { text = String(v); },
      get innerHTML() { return rawInnerHtml; },
      set innerHTML(html) {
        rawInnerHtml = String(html);
        children.forEach(c => { c.parentNode = null; });
        children.length = 0;
        // Parse simple class-bearing elements for countdown & loading overlays
        const re = /<(div|circle|svg)([^>]*)>([^<]*)/g;
        let m;
        while ((m = re.exec(rawInnerHtml))) {
          const [, tName, attrStr, innerTxt] = m;
          const clsMatch = attrStr.match(/class="([^"]*)"/);
          const idMatch = attrStr.match(/id="([^"]*)"/);
          const child = makeEl(tName, { class: clsMatch ? clsMatch[1] : '', id: idMatch ? idMatch[1] : '' });
          if (innerTxt) child.textContent = innerTxt;
          child.parentNode = el;
          children.push(child);
        }
      },
      get firstChild() { return children[0] || null; },
      get lastChild() { return children[children.length - 1] || null; },
      get nextSibling() {
        if (!el.parentNode) return null;
        const idx = el.parentNode.children.indexOf(el);
        return idx >= 0 && idx + 1 < el.parentNode.children.length ? el.parentNode.children[idx + 1] : null;
      },
      get previousSibling() {
        if (!el.parentNode) return null;
        const idx = el.parentNode.children.indexOf(el);
        return idx > 0 ? el.parentNode.children[idx - 1] : null;
      },
      setAttribute(k, v) {
        attrs[k] = String(v);
        if (k === 'id') el.id = String(v);
        domOps.push(['setAttr', tag, k, String(v)]);
      },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      addEventListener(type, fn, capture) {
        (listeners[type] = listeners[type] || []).push({ fn, capture });
      },
      emit(type, e = {}) {
        (listeners[type] || []).slice().forEach(({ fn }) => fn(e));
      },
      appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = el;
        children.push(child);
        domOps.push(['append', el.id || el.tagName, child.tagName, child.id || child._attrs.src || '']);
        if (child.tagName === 'SCRIPT') scriptsLoaded.push(child._attrs.src || '');
        return child;
      },
      insertBefore(newNode, refNode) {
        if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
        newNode.parentNode = el;
        const idx = refNode ? children.indexOf(refNode) : -1;
        if (idx >= 0) children.splice(idx, 0, newNode);
        else children.push(newNode);
        domOps.push(['insertBefore', el.id || el.tagName, newNode.tagName, newNode.id || '']);
        return newNode;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        child.parentNode = null;
        return child;
      },
      remove() {
        domOps.push(['remove', el.tagName, el.id || el.className]);
        if (el.parentNode) el.parentNode.removeChild(el);
      },
      querySelector(sel) {
        if (sel.startsWith('.')) {
          const cls = sel.slice(1);
          const find = node => {
            for (const c of node.children) {
              if (c.classList.contains(cls)) return c;
              const deep = find(c);
              if (deep) return deep;
            }
            return null;
          };
          return find(el);
        }
        return null;
      }
    };
    return el;
  }

  const head = makeEl('head');
  const body = makeEl('body');
  const stage = makeEl('div', { id: 'stage' });
  const playerDiv = makeEl('div', { id: 'player' });
  stage.appendChild(playerDiv);
  body.appendChild(stage);
  domOps.length = 0; // start recording from script load

  const docListeners = {};
  const findById = (node, id) => {
    if (node.id === id) return node;
    for (const c of node.children) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };

  const playerScriptEl = makeEl('script', { src: opts.scriptSrc || 'https://player.test/player.js?r=1' });
  playerScriptEl.src = opts.scriptSrc || 'https://player.test/player.js?r=1';

  const document = {
    head,
    body,
    hidden: false,
    visibilityState: 'visible',
    currentScript: playerScriptEl,
    createElement(tag) { return makeEl(tag); },
    getElementById(id) { return findById(head, id) || findById(body, id); },
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
    emit(type, e = {}) { (docListeners[type] || []).slice().forEach(fn => fn(e)); }
  };

  // Location & window
  const loc = {
    origin: opts.origin || 'https://player.test',
    search: opts.search || '',
    ancestorOrigins: opts.ancestorOrigins !== undefined ? opts.ancestorOrigins : undefined
  };

  const winListeners = {};
  const parentWin = {
    postMessage(data, target) { worldMessages.push(['parent.postMessage', target, data]); }
  };
  const win = {
    location: loc,
    innerWidth: opts.innerWidth || 1280,
    innerHeight: opts.innerHeight || 720,
    devicePixelRatio: opts.devicePixelRatio || 1,
    user: opts.user !== undefined ? opts.user : { id: 'u1', name: 'Alice' },
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
    emit(type, e) { (winListeners[type] || []).slice().forEach(fn => fn(e)); }
  };
  win.parent = opts.framed ? parentWin : win;

  const bridge = opts.bridge || (opts.framed ? 'space' : 'O');
  if (bridge === 'O') {
    win.O = { sendMessage(channel, data) { worldMessages.push(['O.sendMessage', channel, data]); } };
  } else if (bridge === 'bantermessage') {
    win.bantermessage = data => { worldMessages.push(['window.bantermessage', data]); };
  }

  // Fake YT.Player & YT.PlayerState
  const YTState = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  const ytPlayers = [];
  let nextYtId = 1;
  class FakeYTPlayer {
    constructor(elOrId, cfg) {
      this.__id = nextYtId++;
      this.cfg = cfg;
      this.events = cfg.events || {};
      this.state = YTState.UNSTARTED;
      this.time = Number((cfg.playerVars && cfg.playerVars.start) || 0);
      this.duration = opts.defaultDuration !== undefined ? opts.defaultDuration : 200;
      this.loadedFraction = 0.5;
      this.quality = (cfg.playerVars && cfg.playerVars.vq) || 'hd720';
      this.volume = 100;
      this.muted = false;
      this.rate = 1.0;
      this.videoData = { video_id: cfg.videoId || '', isLive: false };
      this.captionOptions = { tracklist: [], track: null, translationLanguages: [] };
      this.apiInterface = opts.apiInterface !== undefined ? opts.apiInterface : ['playVideo', 'pauseVideo'];
      this.throwApiInterface = !!opts.throwApiInterface;
      this.throwSetOption = false;

      // Replace target node with an iframe inside its parent (just like real YT.Player)
      const target = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
      const iframe = makeEl('iframe', { id: typeof elOrId === 'string' ? elOrId : '' });
      iframe.style = target ? { ...target.style } : {};
      if (target && target.parentNode) {
        target.parentNode.insertBefore(iframe, target);
        target.remove();
      } else {
        stage.appendChild(iframe);
      }
      this.iframe = iframe;

      ytPlayers.push(this);
      ytCalls.push(['YT.new', this.__id, typeof elOrId === 'string' ? elOrId : elOrId.tagName, cfg.videoId || null, cleanVal(cfg.playerVars)]);
    }
    getIframe() { return this.iframe; }
    loadVideoById(id, start) {
      this.videoData = { video_id: id || '', isLive: false };
      if (Number.isFinite(start)) this.time = start;
      ytCalls.push(['YT.loadVideoById', this.__id, id, start === undefined ? null : roundNum(start)]);
    }
    cueVideoById(id, start) {
      this.videoData = { video_id: id || '', isLive: false };
      if (Number.isFinite(start)) this.time = start;
      ytCalls.push(['YT.cueVideoById', this.__id, id, start === undefined ? null : roundNum(start)]);
    }
    playVideo() { ytCalls.push(['YT.playVideo', this.__id]); }
    pauseVideo() { ytCalls.push(['YT.pauseVideo', this.__id]); }
    stopVideo() { ytCalls.push(['YT.stopVideo', this.__id]); }
    seekTo(t, ahead) {
      this.time = t;
      ytCalls.push(['YT.seekTo', this.__id, roundNum(t), ahead === undefined ? null : !!ahead]);
    }
    getCurrentTime() { return this.time; }
    getDuration() { return this.duration; }
    getPlayerState() { return this.state; }
    setPlaybackRate(r) { this.rate = r; ytCalls.push(['YT.setPlaybackRate', this.__id, roundNum(r)]); }
    getPlaybackRate() { return this.rate; }
    getVolume() { return this.volume; }
    setVolume(v) { this.volume = v; ytCalls.push(['YT.setVolume', this.__id, v]); }
    mute() { this.muted = true; ytCalls.push(['YT.mute', this.__id]); }
    unMute() { this.muted = false; ytCalls.push(['YT.unMute', this.__id]); }
    getVideoData() { return this.videoData; }
    getVideoLoadedFraction() { return this.loadedFraction; }
    getPlaybackQuality() { return this.quality; }
    getApiInterface() {
      if (this.throwApiInterface) throw new Error('api read failed');
      return this.apiInterface;
    }
    loadModule(n) { ytCalls.push(['YT.loadModule', this.__id, n]); }
    unloadModule(n) { ytCalls.push(['YT.unloadModule', this.__id, n]); }
    setOption(mod, opt, val) {
      ytCalls.push(['YT.setOption', this.__id, mod, opt, cleanVal(val)]);
      if (this.throwSetOption) throw new Error('setOption failed');
    }
    getOption(mod, opt) {
      return this.captionOptions[opt];
    }
    destroy() {
      ytCalls.push(['YT.destroy', this.__id]);
      // Real YT.Player puts an empty DIV back in place of its iframe when destroyed.
      if (this.iframe && this.iframe.parentNode) {
        const placeholder = makeEl('div');
        this.iframe.parentNode.insertBefore(placeholder, this.iframe);
        this.iframe.remove();
      }
    }
    _ready() { if (this.events.onReady) this.events.onReady({ target: this }); }
    _state(s) { this.state = s; if (this.events.onStateChange) this.events.onStateChange({ target: this, data: s }); }
    _error(code) { if (this.events.onError) this.events.onError({ target: this, data: code }); }
    _quality(q) { this.quality = q; if (this.events.onPlaybackQualityChange) this.events.onPlaybackQualityChange({ target: this, data: q }); }
  }
  const YT = { Player: FakeYTPlayer, PlayerState: YTState };

  // Fake MediaSwitch (delegating to yt when YouTube, or simulating non-YouTube source)
  const mediaSwitches = [];
  class FakeMediaSwitch {
    constructor(yt, swOpts) {
      this.yt = yt;
      this.opts = swOpts;
      this._isYouTube = true;
      this._isLive = false;
      this._captions = true;
      this._nowPlaying = null;
      this._otherTime = 0;
      this._otherState = YTState.UNSTARTED;
      this._otherVolume = 100;
      this._otherRate = 1.0;
      mediaSwitches.push(this);
      mediaSwitchCalls.push(['MediaSwitch.new']);
    }
    isYouTube() { return this._isYouTube; }
    isLive() { return this._isLive; }
    setCaptions(on) { this._captions = !!on; mediaSwitchCalls.push(['MediaSwitch.setCaptions', !!on]); }
    setNowPlaying(link, text) { this._nowPlaying = { link, text }; mediaSwitchCalls.push(['MediaSwitch.setNowPlaying', link, text]); }
    loadMedia(link, start, item) {
      const media = win.MediaSources ? win.MediaSources.detect(link) : null;
      const isYt = !media || media.type === 'youtube';
      mediaSwitchCalls.push(['MediaSwitch.loadMedia', link, start === undefined ? null : roundNum(start), item ? item.title || '' : '']);
      if (isYt) {
        this._isYouTube = true;
        this._isLive = false;
        this.yt.loadVideoById(this.opts.getId(link), start);
      } else {
        this._isYouTube = false;
        this._isLive = media.type === 'twitch' || !!media.live;
        this._otherTime = Number(start) || 0;
      }
    }
    loadVideoById(id, start) {
      this._isYouTube = true;
      this._isLive = false;
      this.yt.loadVideoById(id, start);
    }
    playVideo() {
      if (this._isYouTube) this.yt.playVideo();
      else mediaSwitchCalls.push(['MediaSwitch.otherPlay']);
    }
    pauseVideo() {
      if (this._isYouTube) this.yt.pauseVideo();
      else mediaSwitchCalls.push(['MediaSwitch.otherPause']);
    }
    seekTo(t, ahead) {
      if (this._isYouTube) this.yt.seekTo(t, ahead);
      else { this._otherTime = t; mediaSwitchCalls.push(['MediaSwitch.otherSeek', roundNum(t)]); }
    }
    getCurrentTime() { return this._isYouTube ? this.yt.getCurrentTime() : this._otherTime; }
    getPlayerState() { return this._isYouTube ? this.yt.getPlayerState() : this._otherState; }
    setPlaybackRate(r) {
      if (this._isYouTube) this.yt.setPlaybackRate(r);
      else { this._otherRate = r; mediaSwitchCalls.push(['MediaSwitch.otherRate', roundNum(r)]); }
    }
    getPlaybackRate() { return this._isYouTube ? this.yt.getPlaybackRate() : this._otherRate; }
    getVolume() { return this._isYouTube ? this.yt.getVolume() : this._otherVolume; }
    setVolume(v) {
      this._otherVolume = Number(v);
      this.yt.setVolume(v);
    }
    mute() { this.yt.mute(); if (!this._isYouTube) mediaSwitchCalls.push(['MediaSwitch.otherMute']); }
    unMute() { this.yt.unMute(); if (!this._isYouTube) mediaSwitchCalls.push(['MediaSwitch.otherUnMute']); }
    getVideoData() { return this._isYouTube ? this.yt.getVideoData() : { video_id: '' }; }
    loadModule(n) { if (this._isYouTube) this.yt.loadModule(n); }
    unloadModule(n) { if (this._isYouTube) this.yt.unloadModule(n); }
    setOption(a, b, c) { if (this._isYouTube) this.yt.setOption(a, b, c); }
    getOption(a, b) { return this._isYouTube ? this.yt.getOption(a, b) : undefined; }
  }
  if (!opts.noMediaSwitch) win.MediaSwitch = FakeMediaSwitch;

  // Fake Core + BasePlayer
  let wsCallbacks = null;
  const fakeCore = {
    params: Object.assign({
      youtube: 'https://www.youtube.com/watch?v=default0001',
      playlist: 'PLdefault1234',
      instance: 'room-1',
      'legacy-instance': 'legacy-1',
      volume: 40,
      mute: 'false',
      start: 0,
      'spatial-toasts': 'true'
    }, opts.params || {}),
    urlParams: new URLSearchParams(opts.search || ''),
    isKaraoke: !!opts.isKaraoke,
    allowMature: !!opts.allowMature,
    allowUntrusted: !!opts.allowUntrusted,
    captions: opts.captions !== undefined ? opts.captions : true,
    _connected: opts.connected !== undefined ? opts.connected : true,
    async setupScript(cb, name) {
      coreCalls.push(['setupScript', name]);
    },
    async setupWebsocket(type, onMsg, onConn, onClose) {
      coreCalls.push(['setupWebsocket', type]);
      wsCallbacks = { onMsg, onConn, onClose };
      if (opts.autoConnectWs !== false && onConn) onConn();
    },
    sendMessage(msg) {
      wsSent.push(cleanVal(msg));
      return true;
    },
    showToast(text, duration) {
      toasts.push([String(text), duration === undefined ? null : duration]);
    },
    connected() { return this._connected; },
    getId(url) {
      if (!url) return false;
      const m = String(url).match(/(?:v=|youtu\.be\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
      if (/^[A-Za-z0-9_-]{11}$/.test(String(url))) return String(url);
      return false;
    },
    fixTrackMismatch(state, data) {
      coreCalls.push(['fixTrackMismatch', data && data.newTrackIndex, data && data.track && data.track.link]);
      if (state && data && data.track && Array.isArray(state.playlist)) {
        const cur = state.playlist[data.newTrackIndex];
        if (!cur || cur.link !== data.track.link) {
          state.playlist[data.newTrackIndex] = data.track;
          return true;
        }
      }
      return false;
    }
  };

  class FakeBasePlayer {
    constructor(cs) {
      this.currentScript = cs;
    }
    async init() {
      coreCalls.push(['BasePlayer.init']);
      this.core = fakeCore;
    }
  }

  const sandbox = {
    window: win,
    location: loc,
    document,
    console: fakeConsole,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: clearIntervalFake,
    Date: FakeDate,
    Math,
    URL,
    URLSearchParams,
    JSON,
    Promise,
    Map,
    Set,
    YT,
    MediaSwitch: opts.noMediaSwitch ? undefined : FakeMediaSwitch
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(COMMANDS_SRC, sandbox, { filename: 'commands.js' });
  vm.runInContext(MEDIA_SRC, sandbox, { filename: 'media-sources.js' });
  win.MediaSources = vm.runInContext('MediaSources', sandbox);

  // Run player.js (it reads currentScript, starts spaceFrame listener, appends base-player.js)
  vm.runInContext(playerSrc, sandbox, { filename: 'player.js' });

  const baseScriptEl = body.children.find(el => el.tagName === 'SCRIPT' && (el._attrs.src || '').includes('base-player.js'));

  const loadBasePlayer = async () => {
    sandbox.BasePlayer = FakeBasePlayer;
    if (baseScriptEl) baseScriptEl.emit('load');
    await flushMicrotasks(8);
    return win.playerInstance;
  };

  const triggerYtApiReady = () => {
    if (typeof win.onYouTubeIframeAPIReady === 'function') win.onYouTubeIframeAPIReady();
  };

  const wsReceive = payload => {
    const str = typeof payload === 'string' ? payload : JSON.stringify(payload);
    // Simulate real browser global window.event during ws.onmessage so original player.js works too.
    const prev = sandbox.event;
    sandbox.event = { data: str };
    try {
      wsCallbacks.onMsg(str);
    } finally {
      sandbox.event = prev;
    }
  };

  const sendWorldMessage = (payload, eventType = 'bsmessage') => {
    const str = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (eventType === 'space') {
      win.emit('message', { source: parentWin, origin: opts.spaceOrigin || 'https://world.example', data: str });
    } else {
      win.emit(eventType, { detail: { message: str } });
    }
  };

  const serializeEl = el => {
    if (!el) return null;
    return {
      tag: el.tagName,
      id: el.id,
      className: el.className,
      style: cleanVal(el.style),
      text: el.textContent,
      children: el.children.map(serializeEl)
    };
  };

  const envApi = {
    sandbox,
    win,
    document,
    parentWin,
    core: fakeCore,
    Commands: vm.runInContext('Commands', sandbox),
    YT,
    YTState,
    ytPlayers,
    mediaSwitches,
    baseScriptEl,
    wsSent,
    worldMessages,
    toasts,
    logs,
    ytCalls,
    mediaSwitchCalls,
    coreCalls,
    loadBasePlayer,
    triggerYtApiReady,
    wsReceive,
    wsClose: () => wsCallbacks && wsCallbacks.onClose && wsCallbacks.onClose(),
    wsReconnect: () => wsCallbacks && wsCallbacks.onConn && wsCallbacks.onConn(),
    sendWorldMessage,
    tick,
    advanceClock,
    flushMicrotasks,
    cleanup() { timers.clear(); },
    get player() { return win.playerInstance; },
    snapshot() {
      const p = win.playerInstance;
      const statusEl = p && p.statusElement ? serializeEl(p.statusElement) : null;
      const countdownEl = p && p.countdownEl ? serializeEl(p.countdownEl) : null;
      const loadingEl = p && p.loadingEl ? serializeEl(p.loadingEl) : null;
      const stageKids = stage.children.map(c => ({ tag: c.tagName, id: c.id, style: cleanVal(c.style) }));
      const headIds = head.children.map(c => c.id || c.tagName);
      return {
        scriptsLoaded,
        coreCalls,
        wsSent,
        worldMessages,
        ytCalls,
        mediaSwitchCalls,
        toasts,
        domOps,
        elements: { statusEl, countdownEl, loadingEl, stageKids, headIds },
        logs,
        playerFields: p ? cleanVal({
          pendingTrackChange: p.pendingTrackChange,
          isResumingFromPassthrough: p.isResumingFromPassthrough,
          resumeSyncPending: p.resumeSyncPending,
          startSyncPasses: p.startSyncPasses,
          initialSyncComplete: p.initialSyncComplete,
          currentTime: p.currentTime,
          driftHistory: p.driftHistory,
          latencyHistory: p.latencyHistory,
          maxHistoryPoints: p.maxHistoryPoints,
          syncIntervalMs: p.syncIntervalMs,
          largeDriftReadings: p.largeDriftReadings,
          autoSync: p.autoSync,
          browserQueue: p.browserQueue,
          ytReady: p.ytReady,
          readyToPlay: p.readyToPlay,
          isPlayerStarted: p.isPlayerStarted,
          playerData: p.playerData,
          currentVideo: p.currentVideo,
          previewVideo: p.previewVideo,
          lastUrl: p.lastUrl,
          unplayableLink: p.unplayableLink,
          failure: p.failure,
          nowPlaying: p.nowPlaying,
          clockSkew: p.clockSkew,
          stall: p.stall,
          liveJumped: p.liveJumped,
          livePending: p.livePending,
          liveReports: p.liveReports,
          captionsApplied: p.captionsApplied,
          chosenCaptions: p.chosenCaptions,
          captionsReported: p.captionsReported,
          captionAnswerDue: p.captionAnswerDue,
          audioApiLogged: p.audioApiLogged,
          audioApiFailLogged: p.audioApiFailLogged,
          pausedFrame: p.pausedFrame,
          loadedLink: p.loadedLink,
          loadingFor: p.loadingFor,
          loadingSince: p.loadingSince,
          hasHoldTimer: !!p.holdTimer,
          hasCountdownEl: !!p.countdownEl,
          hasLoadingEl: !!p.loadingEl,
          hasPendingYt: !!p.pendingYt,
          coreParams: p.core && p.core.params,
          coreIsKaraoke: p.core && p.core.isKaraoke,
          coreCaptions: p.core && p.core.captions
        }) : null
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
  await runWithGuard(fn, orig, 'original player.js');
  const origSnap = orig.snapshot();

  const built = createEnv(BUILT_SRC, typeof opts === 'function' ? opts() : opts);
  await runWithGuard(fn, built, 'built player.js');
  const builtSnap = built.snapshot();

  assert.deepStrictEqual(builtSnap.playerFields, origSnap.playerFields, 'playerFields differ');
  assert.deepStrictEqual(builtSnap.scriptsLoaded, origSnap.scriptsLoaded, 'scriptsLoaded differ');
  assert.deepStrictEqual(builtSnap.coreCalls, origSnap.coreCalls, 'coreCalls differ');
  assert.deepStrictEqual(builtSnap.wsSent, origSnap.wsSent, 'wsSent differ');
  assert.deepStrictEqual(builtSnap.worldMessages, origSnap.worldMessages, 'worldMessages differ');
  assert.deepStrictEqual(builtSnap.ytCalls, origSnap.ytCalls, 'ytCalls differ');
  assert.deepStrictEqual(builtSnap.mediaSwitchCalls, origSnap.mediaSwitchCalls, 'mediaSwitchCalls differ');
  assert.deepStrictEqual(builtSnap.toasts, origSnap.toasts, 'toasts differ');
  assert.deepStrictEqual(builtSnap.elements, origSnap.elements, 'DOM elements differ');
  assert.deepStrictEqual(builtSnap.domOps, origSnap.domOps, 'domOps differ');
  assert.deepStrictEqual(builtSnap.logs, origSnap.logs, 'console logs differ');
  return { orig, built, snap: builtSnap };
}

// Helper to boot a player through base-player load + YT API ready + YT onReady
async function bootPlayer(env) {
  const p = await env.loadBasePlayer();
  env.triggerYtApiReady();
  env.ytPlayers[0]._ready();
  return p;
}

// ---------------------------------------------------------------- tests

test('parity: plain page vs space-framed loading, origin checks, message buffering, dedup, bridges, notices, and YouTube startup', async () => {
  // 1) Framed by space page with right origin: buffers messages BEFORE base-player.js loads, ignores wrong origin/source/non-string,
  //    deduplicates by id (50-entry window), caps buffer/queue at 100, drains in order on YT onReady, shows URL notice with notice-until.
  await runParity({
    framed: true,
    search: `?embed=space&po=${encodeURIComponent('https://world.example')}&notice=${encodeURIComponent('From world')}&notice-until=1700000005000`,
    ancestorOrigins: ['https://world.example']
  }, async env => {
    const C = env.Commands;
    // Ignored messages before base-player.js loads: wrong source, wrong origin, non-string
    env.win.emit('message', { source: {}, origin: 'https://world.example', data: '{"path":"mute","data":"true"}' });
    env.win.emit('message', { source: env.parentWin, origin: 'https://evil.example', data: '{"path":"mute","data":"true"}' });
    env.win.emit('message', { source: env.parentWin, origin: 'https://world.example', data: { path: 'mute' } });
    // Valid messages buffered before base-player.js loads (including duplicate id)
    env.sendWorldMessage({ id: 'm1', path: C.SET_VOLUME, data: 65 }, 'space');
    env.sendWorldMessage({ id: 'm1', path: C.SET_VOLUME, data: 99 }, 'space'); // duplicate id -> ignored!
    env.sendWorldMessage({ id: 'm2', path: C.MUTE, data: 'true' }, 'space');

    const p = await env.loadBasePlayer();
    assert.strictEqual(p.browserQueue.length, 2, 'deduplicated buffered messages moved to browserQueue');
    assert.ok(env.toasts.some(([t, d]) => t === 'From world' && d === 5000), 'URL notice shown for remaining time');
    assert.strictEqual(typeof env.win.seek, 'function');

    // Reconnect toast & expired notice-until on later reconnect
    env.wsClose();
    env.advanceClock(6000);
    env.wsReconnect(); // notice-until is now in the past -> no second toast

    // YT API ready -> YT onReady drains queued messages & sends SCREEN_PAGE_READY
    env.triggerYtApiReady();
    const yt = env.ytPlayers[0];
    yt._ready();
    assert.strictEqual(p.ytReady, true);
    assert.strictEqual(p.core.params.volume, 65);
    assert.strictEqual(p.core.params.mute, 'true');
    assert.ok(env.worldMessages.some(([, target, d]) => target === 'https://world.example' && d.includes(C.SCREEN_PAGE_READY)));

    // DEFAULT_VIDEO_WAIT_MS (8000ms) boundary: still not readyToPlay at 7999ms, starts at 8000ms
    await env.tick(7999);
    assert.ok(!p.readyToPlay, 'default video wait has not fired before 8000ms');
    await env.tick(1);
    assert.strictEqual(p.readyToPlay, true, 'startPlaying fires at 8000ms');

    // WebSocket message delivery & window.seek helper & waitFor & startPlayerOrNot
    env.wsReceive({ path: C.SCREEN_NOTICE, data: { text: 'x'.repeat(350) } });
    const lastToast = env.toasts[env.toasts.length - 1];
    assert.strictEqual(lastToast[0].length, 300, 'SCREEN_NOTICE truncated to 300 chars');
    assert.strictEqual(lastToast[1], 12000);
    yt.time = 10;
    assert.strictEqual(env.win.seek(5), 'Seeking to: 15');
    const waitP = p.waitFor(2);
    await env.tick(2000);
    await awaitSettled(waitP, 'waitFor(2)');
  });

  // 2) Framed by wrong origin (ancestorOrigins mismatch) & missing po -> refuses spaceFrame, logs warning
  await runParity({
    framed: true,
    search: `?embed=space&po=${encodeURIComponent('https://world.example')}`,
    ancestorOrigins: ['https://attacker.example'],
    bridge: 'none'
  }, async env => {
    assert.ok(env.logs.some(([lvl, msg]) => lvl === 'warn' && msg.includes('Framed by a page other than the one named')));
    const p = await bootPlayer(env);
    p.sendBrowserMessage({ path: 'ping' });
    assert.ok(env.logs.some(([, msg]) => msg.includes('No way to message the world')));
  });

  // 3) Framed with po=null -> postMessage target is '*'
  await runParity({
    framed: true,
    search: '?embed=space&po=null',
    ancestorOrigins: ['null'],
    spaceOrigin: 'null'
  }, async env => {
    const p = await bootPlayer(env);
    assert.ok(env.worldMessages.some(([, target]) => target === '*'));
    assert.strictEqual(p.ytReady, true);
  });

  // 4) Plain page with window.bantermessage bridge, karaoke skips playPlaylist, startPlayerOrNot clicks middle once,
  //    no MediaSwitch falls back directly to YT.Player, spaceFrame buffer cap (100) and dedup window (50).
  await runParity({
    framed: false,
    bridge: 'bantermessage',
    isKaraoke: true,
    noMediaSwitch: true
  }, async env => {
    const C = env.Commands;
    const p = await env.loadBasePlayer();
    assert.ok(!env.wsSent.some(m => m.path === C.FROM_PLAYLIST), 'karaoke does not auto-load default playlist');
    // Test 50-ID dedup ring & 100-entry browserQueue cap via bsmessage/bantermessage before ytReady
    for (let i = 0; i < 105; i++) {
      env.sendWorldMessage({ id: `id-${i}`, path: C.SCREEN_NOTICE, data: { text: `n${i}` } }, i % 2 ? 'bantermessage' : 'bsmessage');
    }
    assert.strictEqual(p.browserQueue.length, 100, 'browserQueue capped at 100');
    // Re-sending id-0 (evicted after 50 newer IDs) is accepted; re-sending id-104 (in last 50) is deduplicated!
    p.browserQueue.length = 0;
    env.sendWorldMessage({ id: 'id-104', path: C.SCREEN_NOTICE, data: { text: 'dup' } });
    env.sendWorldMessage({ id: 'id-0', path: C.SCREEN_NOTICE, data: { text: 'old-ok' } });
    assert.strictEqual(p.browserQueue.length, 1);

    env.triggerYtApiReady();
    assert.strictEqual(p.player, env.ytPlayers[0], 'without MediaSwitch, player is raw yt');
    p.startPlayerOrNot();
    p.startPlayerOrNot(); // only clicks once
    assert.strictEqual(env.wsSent.filter(m => m.path === C.CLICK_BROWSER).length, 1);
    env.ytPlayers[0]._ready();
    assert.ok(env.worldMessages.some(([kind]) => kind === 'window.bantermessage'));
  });
});

test('parity: YouTube quality ladder, playerVars, MediaSwitch callbacks, Tubi device stream (30s timeout), and other media types', async () => {
  // 1) youTubeQuality across all screen heights and DPRs + youTubePlayerVars with captions off
  for (const [h, dpr, expected] of [
    [360, 1, 'medium'],
    [378, 1, 'medium'], // 360 * 1.05 = 378
    [380, 1, 'large'],
    [504, 1, 'large'],  // 480 * 1.05 = 504
    [720, 1, 'hd720'],
    [756, 1, 'hd720'],  // 720 * 1.05 = 756
    [900, 1, 'hd1080'],
    [1080, 1, 'hd1080'],
    [720, 2, 'hd1440'],
    [2160, 1, 'hd2160'],
    [4000, 1, 'hd2160']
  ]) {
    await runParity({ innerHeight: h, devicePixelRatio: dpr, captions: false, params: { start: '12' } }, async env => {
      const p = await bootPlayer(env);
      assert.strictEqual(p.youTubeQuality(), expected);
      const vars = p.youTubePlayerVars('12');
      assert.strictEqual(vars.vq, expected);
      assert.strictEqual(vars.cc_load_policy, 0);
      assert.strictEqual(vars.start, 12);
    });
  }

  // 2) MediaSwitch callbacks, non-YouTube playback, radio NOW_PLAYING before & after ready, Tubi stream resolve/reject/30s timeout
  await runParity({ allowUntrusted: true, allowMature: true }, async env => {
    const C = env.Commands;
    const p = await env.loadBasePlayer();
    // NOW_PLAYING arrives BEFORE MediaSwitch exists -> applied once onYouTubeIframeAPIReady runs!
    env.wsReceive({ path: C.NOW_PLAYING, data: { link: 'https://radio.example/stream.mp3', text: 'Synth FM - Track A', start: 500 } });
    env.triggerYtApiReady();
    env.ytPlayers[0]._ready();
    const sw = env.mediaSwitches[0];
    assert.deepStrictEqual(cleanVal(sw._nowPlaying), { link: 'https://radio.example/stream.mp3', text: 'Synth FM - Track A' });
    assert.strictEqual(sw.opts.allowUntrusted(), true);
    assert.strictEqual(sw.opts.allowMature(), true);

    // Load a non-YouTube file track while paused -> pauses directly (NOT showPausedFrame)
    const MP4 = 'https://files.example/movie.mp4';
    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: {
        type: 'initial-sync',
        video: { playlist: [{ link: MP4, title: 'Space Movie' }], currentTrack: 0, currentTime: 20, lastStartTime: 1699999980, paused: true }
      }
    });
    env.ytPlayers[0]._state(env.YTState.PLAYING); // triggers startPlaying -> playInitialSync
    assert.strictEqual(sw.isYouTube(), false);
    assert.strictEqual(p.pausedFrame, undefined, 'non-YouTube paused track does not use showPausedFrame');
    assert.strictEqual(p.hasTrackLoaded({ link: MP4 }), true);
    assert.strictEqual(p.loadedSome(), true);

    // onDuration reports discovered duration once; ignored once duration exists or during preview
    sw.opts.onDuration(MP4, 345);
    assert.ok(env.wsSent.some(m => m.path === C.MEDIA_DURATION && m.data.duration === 345));

    // onError: notice=true shows 6s toast; notice=false sets failure & shows "Can't play this here" overlay immediately
    sw.opts.onError('Twitch clip volume fixed', true, MP4);
    sw.opts.onError('DRM protected', false, MP4);
    assert.deepStrictEqual(cleanVal(p.failure), { link: MP4, message: 'DRM protected' });
    assert.ok(p.loadingEl, 'failure overlay shown immediately');

    // requestClick sends CLICK_BROWSER
    sw.opts.requestClick();
    assert.ok(env.wsSent.some(m => m.path === C.CLICK_BROWSER && m.data.fx === 0.5 && m.data.fy === 0.5));

    // Tubi deviceStream: valid https reply, http rejected -> null, and 30000ms timeout boundary!
    const t1 = sw.opts.deviceStream('https://tubitv.com/movies/111');
    env.sendWorldMessage({ path: C.TUBI_STREAM_RESULT, data: { n: 1, ok: true, url: 'https://cdn.tubi.test/1.m3u8', mature: false } });
    assert.deepStrictEqual(cleanVal(await awaitSettled(t1, 'tubi stream ok')), { url: 'https://cdn.tubi.test/1.m3u8', mature: false });

    const t2 = sw.opts.deviceStream('https://tubitv.com/movies/222');
    env.sendWorldMessage({ path: C.TUBI_STREAM_RESULT, data: { n: 2, ok: true, url: 'http://insecure.test/2.m3u8' } });
    assert.strictEqual(await awaitSettled(t2, 'tubi stream http rejected'), null);

    let t3Done = false;
    const t3 = sw.opts.deviceStream('https://tubitv.com/movies/333').then(v => { t3Done = true; return v; });
    await env.tick(29999);
    assert.strictEqual(t3Done, false, 'tubi ask still waiting before 30000ms');
    await env.tick(1);
    assert.strictEqual(await awaitSettled(t3, 'tubi ask 30s timeout'), null);
    assert.strictEqual(p.tubiAsks.size, 0);
  });

  // 3) askWorldForTubiStream returns null immediately when not in a world
  await runParity({ bridge: 'none' }, async env => {
    const p = await bootPlayer(env);
    assert.strictEqual(await awaitSettled(p.askWorldForTubiStream('https://tubitv.com/movies/1'), 'no-world tubi'), null);
  });
});

test('parity: sync and every drift case, passthrough visibility, post-load catch-up, HUD graphs, and durationText', async () => {
  await runParity({}, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const YT1 = 'https://www.youtube.com/watch?v=syncvid0001';

    // durationText formatting
    assert.strictEqual(p.durationText(0), '0s');
    assert.strictEqual(p.durationText(0.25), '0.25s');
    assert.strictEqual(p.durationText(5), '5s');
    assert.strictEqual(p.durationText(5, true), '0:05');
    assert.strictEqual(p.durationText(100), '1:40');
    assert.strictEqual(p.durationText(3723), '1:02:03');

    // Initial sync with playing track -> syncAfterLoad runs 500ms later once PLAYING
    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: {
        type: 'initial-sync',
        video: { playlist: [{ link: YT1, title: 'Sync Song', duration: 300 }], currentTrack: 0, currentTime: 10, lastStartTime: 1699999990, paused: false }
      }
    });
    yt._state(env.YTState.PLAYING);
    assert.strictEqual(p.readyToPlay, true);
    assert.strictEqual(p.initialSyncComplete, true);

    // syncAfterLoad polls while BUFFERING, then sends REQUEST_SYNC once PLAYING
    yt.state = env.YTState.BUFFERING;
    await env.tick(1000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, 0);
    yt.state = env.YTState.PLAYING;
    await env.tick(500);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, 1);

    // Pass 1: timediff = +1.5s (> START_SYNC_THRESHOLD 0.3) -> catches up & schedules pass 2
    yt.time = 10;
    const ts1 = env.sandbox.Date.now() - 40;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 11.48, clientTimestamp: ts1 } });
    assert.ok(Math.abs(yt.time - 11.5) < 0.01);
    await env.tick(500); // pass 2 asks
    // Pass 2: timediff = 0.1s (<= 0.3) -> stops catching up!
    const ts2 = env.sandbox.Date.now() - 20;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: yt.time + 0.09, clientTimestamp: ts2 } });
    const reqAfterPass2 = env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length;
    await env.tick(1000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, reqAfterPass2, 'no pass 3 once in sync');

    // Enable AutoSync -> displays #status and schedules fast sync (800ms)
    env.sendWorldMessage({ path: C.AUTO_SYNC, data: true });
    assert.strictEqual(p.autoSync, true);
    assert.strictEqual(p.statusElement.style.display, 'flex');

    // 1) Accidental PAUSED state resumed by AutoSync (BUFFERING left alone)
    yt.state = env.YTState.PAUSED;
    yt.time = 20;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 20, clientTimestamp: env.sandbox.Date.now() } });
    assert.ok(env.toasts.some(([t]) => t === 'Playback resumed by AutoSync.'));
    yt.state = env.YTState.PLAYING;

    // 2) Small drift (+0.3s > 0.15s) -> proportional speed up: 1 + 0.3*0.15 = 1.045, normal interval (2000ms)
    yt.time = 25;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 25.3, clientTimestamp: env.sandbox.Date.now() } });
    assert.ok(Math.abs(yt.rate - 1.045) < 1e-6);
    assert.strictEqual(p.syncIntervalMs, 2000);

    // 3) Hysteresis while correcting: drift 0.08s (> 0.05 SETTLED_DRIFT_THRESHOLD, < 0.15 SMALL) STILL corrects!
    yt.time = 26;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 26.08, clientTimestamp: env.sandbox.Date.now() } });
    assert.ok(yt.rate > 1.0, 'keeps correcting above 0.05s hysteresis');

    // 4) Large negative clamp (-0.45s * 0.15 = -0.0675 -> clamped to -0.05 -> 0.95x)
    yt.time = 27;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 26.55, clientTimestamp: env.sandbox.Date.now() } });
    assert.ok(Math.abs(yt.rate - 0.95) < 1e-6);

    // 5) Late round-trip (> 400ms MAX_SYNC_ROUND_TRIP_MS): 401ms resets rate to 1.0, normal interval; 400ms is NOT late!
    yt.time = 28;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 35, clientTimestamp: env.sandbox.Date.now() - 401 } });
    assert.strictEqual(yt.rate, 1.0, 'late reading resets playback rate to 1.0');
    assert.strictEqual(p.syncIntervalMs, 2000);
    assert.strictEqual(p.largeDriftReadings, 0);

    // 6) Large drift (> 0.5s): 1st reading does NOT seek (sets fast 800ms); 2nd consecutive DOES hard seek!
    yt.time = 30;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 32, clientTimestamp: env.sandbox.Date.now() - 400 } }); // 400ms is NOT late!
    assert.strictEqual(yt.time, 30, '1st large drift reading does not seek yet');
    assert.strictEqual(p.largeDriftReadings, 1);
    assert.strictEqual(p.syncIntervalMs, 800);
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 32, clientTimestamp: env.sandbox.Date.now() - 20 } });
    assert.ok(yt.time > 31.9, '2nd consecutive large drift reading hard seeks');
    assert.strictEqual(p.largeDriftReadings, 0);
    assert.strictEqual(yt.rate, 1.0);
    assert.strictEqual(p.syncIntervalMs, 800);

    // 7) Settled (<= 0.05s) -> rate 1.0, slow interval (4000ms)
    yt.rate = 1.02;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: yt.time + 0.04, clientTimestamp: env.sandbox.Date.now() } });
    assert.strictEqual(yt.rate, 1.0);
    assert.strictEqual(p.syncIntervalMs, 4000);

    // 8) Visibility change (hidden ignored, visible sends REQUEST_SYNC -> passthrough hard seek)
    env.document.visibilityState = 'hidden';
    env.document.emit('visibilitychange');
    assert.strictEqual(p.isResumingFromPassthrough, false);
    env.document.visibilityState = 'visible';
    env.document.emit('visibilitychange');
    assert.strictEqual(p.isResumingFromPassthrough, true);
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 50, clientTimestamp: env.sandbox.Date.now() - 20 } });
    assert.ok(env.toasts.some(([t]) => t === 'Resyncing after pause...'));
    assert.ok(yt.time >= 50);

    // 9) History capped at 100 points & all graph color bands exercised
    for (let i = 0; i < 105; i++) {
      env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: yt.time + (i % 4 === 0 ? -0.3 : i % 4 === 1 ? 0.8 : 0.02), clientTimestamp: env.sandbox.Date.now() - (i % 4) * 220 } });
    }
    assert.strictEqual(p.driftHistory.length, 100);
    assert.strictEqual(p.latencyHistory.length, 100);

    // Disable AutoSync
    env.sendWorldMessage({ path: C.AUTO_SYNC, data: false });
    assert.strictEqual(p.autoSync, false);
    assert.strictEqual(p.statusElement.style.display, 'none');
  });
});

test('parity: track changes, playlist edits, host seek, pause/resume, skips, paused joins, karaoke countdown, and previews', async () => {
  await runParity({ isKaraoke: true }, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const YT1 = 'https://www.youtube.com/watch?v=karavideo01';
    const YT2 = 'https://www.youtube.com/watch?v=karavideo02';
    const YT3 = 'https://www.youtube.com/watch?v=karavideo03';

    // Track change arriving BEFORE readyToPlay is cached in pendingTrackChange; PLAYLIST_UPDATED updates it; READY_START updates its times
    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: { type: 'initial-sync', video: { playlist: [{ link: YT1, title: 'Song 1', user: { name: 'Bob' } }], currentTrack: 0, currentTime: 0, lastStartTime: 1700000000, paused: false } }
    });
    env.wsReceive({
      path: C.TRACK_CHANGED,
      data: {
        playlist: [{ link: YT1, title: 'Song 1', user: { name: 'Bob' } }, { link: YT2, title: 'Song 2', user: { name: 'Carol' } }],
        newTrackIndex: 1,
        newLastStartTime: 1700000005,
        newCurrentTime: -5,
        paused: false,
        track: { link: YT2, title: 'Song 2', user: { name: 'Carol' } }
      }
    });
    assert.ok(p.pendingTrackChange);
    env.wsReceive({ path: C.READY_START, data: { link: YT1, newLastStartTime: 1700000004, newCurrentTime: -4 } });

    // Trigger startPlaying -> applies pendingTrackChange -> enters karaoke countdown holdStart!
    yt._state(env.YTState.PLAYING);
    assert.strictEqual(p.pendingTrackChange, null);
    assert.ok(p.holdTimer, 'countdown holdTimer active');
    assert.ok(p.countdownEl, 'karaoke countdown overlay built');

    // Track loads during hold -> holdLoaded pauses, seeks 0 if >0.2, sends TRACK_READY once!
    yt.videoData = { video_id: 'karavideo02', isLive: false };
    yt.time = 0.5;
    yt._state(env.YTState.PLAYING);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.TRACK_READY).length, 1);

    // READY_START updates holdUntil to 2.5s left -> countdown numbers 3..2..1 pop -> countdown finishes & plays!
    env.wsReceive({ path: C.READY_START, data: { link: YT2, newLastStartTime: 1700000003, newCurrentTime: -2.5 } });
    await env.tick(2600);
    assert.strictEqual(p.holdTimer, null);
    assert.strictEqual(p.countdownEl, null);
    await env.tick(300); // hideCountdown removes element after 300ms

    // Granular playlist mutations
    env.wsReceive({ path: C.ITEM_APPENDED, data: { video: { link: YT3, title: 'Song 3' } } });
    env.wsReceive({ path: C.ITEM_INSERTED, data: { index: 1, video: { link: YT1, title: 'Song 1 Copy' } } });
    env.wsReceive({ path: C.ITEM_MOVED, data: { oldIndex: 2, newIndex: 0, newCurrentTrack: 0 } });
    env.wsReceive({ path: C.ITEM_REPLACED, data: { index: 1, newVideo: { link: YT3, title: 'Song 3 Replaced' } } });
    env.wsReceive({ path: C.ITEM_REMOVED, data: { index: 2, newCurrentTrack: 0 } });

    // HOST_SEEK (seek: true & seek: false, with & without skipped)
    env.sendWorldMessage({ path: C.AUTO_SYNC, data: true });
    yt.time = 10;
    env.wsReceive({ path: C.HOST_SEEK, data: { newLastStartTime: 1699999970, newCurrentTime: 30, paused: false, seek: true, skipped: 20 } });
    env.wsReceive({ path: C.HOST_SEEK, data: { newLastStartTime: 1699999975, newCurrentTime: 25, paused: false, seek: false } });
    assert.strictEqual(p.autoSync, false);

    // Pause -> local karaoke skip (-0.25s while paused) -> Resume -> 1500ms resumeSyncTimer boundary
    env.wsReceive({ path: 'pause-state-changed', data: { paused: true, currentTime: 25, lastStartTime: 1699999975 } });
    env.sendWorldMessage({ path: C.SKIP_BACK }); // karaoke 0.25s while paused
    env.wsReceive({ path: 'pause-state-changed', data: { paused: false, currentTime: 25, lastStartTime: 1699999975 } });
    const reqsBefore = env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length;
    await env.tick(1499);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, reqsBefore);
    await env.tick(1);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, reqsBefore + 1);

    // Skip cancels a pending resumeSyncPending before SYNC_TIME arrives
    env.sendWorldMessage({ path: C.SKIP_FORWARD });
    assert.strictEqual(p.resumeSyncPending, false);
    assert.strictEqual(p.isResumingFromPassthrough, false);

    // Resume during negative countdown seeks 0 & enters holdStart
    env.wsReceive({ path: 'pause-state-changed', data: { paused: false, currentTime: -2, lastStartTime: 1700000010 } });
    assert.ok(p.holdTimer);
    // HOST_SEEK while holding cancels countdown
    env.wsReceive({ path: C.HOST_SEEK, data: { newLastStartTime: 1699999990, newCurrentTime: 12, paused: true, seek: true, skipped: 12 } });
    assert.strictEqual(p.holdTimer, null);

    // Paused track load -> showPausedFrame -> PAUSED_FRAME_MAX_MS (20000ms) boundary
    p.playVidya(0, 40, true);
    assert.ok(p.pausedFrame);
    await env.tick(19999);
    assert.ok(p.pausedFrame, 'pausedFrame still active before 20000ms');
    await env.tick(1);
    assert.strictEqual(p.pausedFrame, null, 'pausedFrame ends at 20000ms');

    // Preview start (with start offset & 5s preview skip) and stop (restoring paused track, then empty playlist silence)
    env.sendWorldMessage({ path: C.PREVIEW_VIDEO, data: { link: YT3, title: 'Preview Hit', start: 15 } });
    assert.strictEqual(p.previewVideo.link, YT3);
    yt.time = 20;
    env.sendWorldMessage({ path: C.SKIP_FORWARD }); // +5s even in karaoke while previewing!
    assert.strictEqual(yt.time, 25);
    env.sendWorldMessage({ path: C.PREVIEW_VIDEO, data: null });
    assert.strictEqual(p.previewVideo, null);

    // Preview stop when playlist is empty loads silence video
    p.playerData.playlist = [];
    env.sendWorldMessage({ path: C.PREVIEW_VIDEO, data: { link: YT3, title: 'Preview 2' } });
    env.sendWorldMessage({ path: C.PREVIEW_VIDEO, data: null });
    assert.strictEqual(p.currentVideo, null);
    assert.strictEqual(yt.videoData.video_id, 'GiwStUzx8fg');

    // PLAYBACK_UPDATE stop loads silence video
    env.wsReceive({ path: C.PLAYBACK_UPDATE, data: { type: 'stop', video: { playlist: [], currentTrack: 0 } } });
  });
});

test('parity: stalls, space-page NEEDS_CLICK, rebuilding YT player (success & 20s timeout), and every YouTube error', async () => {
  // 1) Framed space page: video never started -> NEEDS_CLICK + rebuildYouTube -> new player ready;
  //    then played video stalls -> stage 1 reload at 15s -> stage 2 rebuild at 15s -> stage 0 retry at 60s;
  //    rebuild timeout at 20s drops pendingYt and keeps old player.
  await runParity({
    framed: true,
    search: `?embed=space&po=${encodeURIComponent('https://world.example')}`,
    ancestorOrigins: ['https://world.example']
  }, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt1 = env.ytPlayers[0];
    const YT1 = 'https://www.youtube.com/watch?v=stallvid001';
    const YT2 = 'https://www.youtube.com/watch?v=stallvid002';

    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: { type: 'initial-sync', video: { playlist: [{ link: YT1, title: 'Stall 1', duration: 200 }], currentTrack: 0, currentTime: 5, lastStartTime: 1699999995, paused: false } }
    });
    yt1._state(env.YTState.PLAYING);
    yt1.state = env.YTState.BUFFERING; // never advanced while playing!

    // Watch runs every 2000ms; at <=15000ms no rebuild, after 15000ms -> NEEDS_CLICK + rebuildYouTube!
    await env.tick(14000);
    assert.strictEqual(env.ytPlayers.length, 1, 'no rebuild before STALL_RELOAD_MS');
    await env.tick(4000);
    assert.strictEqual(env.ytPlayers.length, 2, 'rebuilt YouTube player after STALL_RELOAD_MS');
    assert.strictEqual(env.worldMessages.filter(([, , d]) => d.includes(C.NEEDS_CLICK)).length, 1);

    // Events from pendingYt before it is active are ignored
    const yt2 = env.ytPlayers[1];
    yt2._quality('small');
    // yt2 becomes ready -> destroys yt1, cleans placeholder div, swaps p.yt & MediaSwitch.yt, loads YT1!
    yt2._ready();
    assert.strictEqual(p.yt, yt2);
    assert.strictEqual(p.player.yt, yt2);
    assert.strictEqual(p.pendingYt, null);
    assert.strictEqual(yt2.getIframe().id, 'player');

    // Now yt2 plays & advances -> stage resets to 0 and playedLink = YT1; seek back resets lastTime
    yt2.state = env.YTState.PLAYING;
    yt2.time = 10;
    await env.tick(2000);
    yt2.time = 12;
    await env.tick(2000);
    assert.strictEqual(p.stall.playedLink, YT1);
    assert.strictEqual(p.stall.stage, 0);
    yt2.time = 9; // seek backward
    await env.tick(2000);

    // Freeze time -> lastProgress was set 2000ms earlier before the seek-back, so:
    // +12s (stalled=14s <= 15s) stays stage 0; +2s (stalled=16s > 15s) -> stage 1 reload!
    yt2.state = env.YTState.BUFFERING;
    await env.tick(12000);
    assert.strictEqual(p.stall.stage, 0, 'still stage 0 at 14s stalled');
    await env.tick(2000);
    assert.strictEqual(p.stall.stage, 1, 'played video reloads at stage 1 after 15s');
    assert.strictEqual(env.ytPlayers.length, 2);

    // Still frozen -> +14s (stalled=14s <= 15s) stays stage 1; +2s (stalled=16s > 15s) -> stage 2 rebuild (NEEDS_CLICK NOT sent twice for same link!)
    await env.tick(14000);
    assert.strictEqual(p.stall.stage, 1, 'still stage 1 at 14s');
    await env.tick(2000);
    assert.strictEqual(p.stall.stage, 2);
    assert.strictEqual(env.ytPlayers.length, 3);
    assert.strictEqual(env.worldMessages.filter(([, , d]) => d.includes(C.NEEDS_CLICK)).length, 1);

    // 3rd player becomes ready right away, then STILL doesn't move -> tests stage 2 -> STALL_RETRY_MS (60s) reset!
    const yt3 = env.ytPlayers[2];
    yt3._ready();
    assert.strictEqual(p.pendingYt, null);
    assert.strictEqual(p.stall.stage, 2);
    yt3.state = env.YTState.BUFFERING;
    await env.tick(60000);
    assert.strictEqual(p.stall.stage, 2, 'stage 2 holds at 60s (strictly > STALL_RETRY_MS)');
    await env.tick(2000);
    assert.strictEqual(p.stall.stage, 0, 'stage 2 resets to 0 after STALL_RETRY_MS (60s)');

    // Next check reloads (stage 1), then +16s rebuilds (4th player) which NEVER fires onReady -> dropped at 20000ms boundary!
    await env.tick(2000);
    assert.strictEqual(p.stall.stage, 1);
    await env.tick(16000);
    assert.strictEqual(env.ytPlayers.length, 4);
    assert.strictEqual(p.pendingYt, env.ytPlayers[3]);
    await env.tick(19999);
    assert.strictEqual(p.pendingYt, env.ytPlayers[3], 'pendingYt still waiting before 20000ms');
    await env.tick(1);
    assert.strictEqual(p.pendingYt, null, 'pendingYt dropped at 20000ms');
    assert.strictEqual(p.yt, yt3);

    // Switch to YT2 -> resets stall & askedClick; test all YouTube error codes (2, 5, 100, 101, 150, 153, 999)
    env.wsReceive({
      path: C.TRACK_CHANGED,
      data: { playlist: [{ link: YT2, title: 'Err Vid' }], newTrackIndex: 0, newLastStartTime: 1700000200, newCurrentTime: 0, paused: false, track: { link: YT2, title: 'Err Vid' } }
    });
    for (const code of [5, 2, 100, 101, 150, 153, 999]) {
      p.unplayableLink = undefined;
      yt3._error(code);
      if ([2, 100, 101, 150, 153].includes(code)) assert.strictEqual(p.unplayableLink, YT2);
      else assert.strictEqual(p.unplayableLink, undefined);
    }
    assert.strictEqual(env.worldMessages.filter(([, , d]) => d.includes(C.BROWSER_YOUTUBE_STUCK)).length, 3, '101/150/153 send BROWSER_YOUTUBE_STUCK in world');
    assert.ok(env.toasts.some(([t]) => t.includes('error 5')));

    // Preview YouTube error -> toast + Commands.ERROR (preview: true)
    env.sendWorldMessage({ path: C.PREVIEW_VIDEO, data: { link: YT2, title: 'Blocked Prev' } });
    yt3._error(150);
    assert.ok(env.worldMessages.some(([, , d]) => d.includes(C.ERROR) && d.includes('"preview":true')));
  });

  // 2) Standalone page (no world): error 101/150 sends VIDEO_UNAVAILABLE + region toast directly; default video error triggers startPlaying
  await runParity({ bridge: 'none' }, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const YT1 = 'https://www.youtube.com/watch?v=regionvid01';
    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: { type: 'initial-sync', video: { playlist: [{ link: YT1, title: 'Geo Vid', duration: 100 }], currentTrack: 0, currentTime: 0, lastStartTime: 1700000000, paused: false } }
    });
    // Default video fails with bot/error before readyToPlay -> calls startPlaying() without marking world track unplayable!
    yt._error(5);
    assert.strictEqual(p.readyToPlay, true);
    assert.strictEqual(p.unplayableLink, undefined);
    // Now world track fails with 150 outside world -> VIDEO_UNAVAILABLE + toast
    yt._error(150);
    assert.ok(env.wsSent.some(m => m.path === C.VIDEO_UNAVAILABLE && m.data.link === YT1));
    assert.ok(env.toasts.some(([t]) => t === 'Video unavailable in your region: Geo Vid'));
  });
});

test('parity: captions, English translation, captions-off discovery, 20-entry caption cache, audio API logging, live streams, and loading overlay', async () => {
  // 1) Captions + audio API log (retry after error) + 20-entry chosenCaptions LRU eviction
  await runParity({ throwApiInterface: true }, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const VID = 'capvideo001';
    yt.videoData = { video_id: VID, isLive: false };

    // First PLAYING: getApiInterface throws -> logs failure once, audioApiLogged stays false;
    // caption tracklist is non-English (ja) + English translation available -> writes translated track!
    yt.captionOptions = {
      tracklist: [{ languageCode: 'ja', displayName: 'Japanese', vss_id: '.ja' }],
      track: { languageCode: 'ja', kind: 'asr', displayName: 'Japanese (auto)' },
      translationLanguages: [{ languageCode: 'en', languageName: 'English' }]
    };
    yt._state(env.YTState.PLAYING);
    assert.strictEqual(p.audioApiFailLogged, true);
    assert.strictEqual(p.audioApiLogged, undefined);
    await env.tick(500);
    assert.ok(env.worldMessages.some(([, , d]) => d.includes(C.CAPTION_TRACKS) && d.includes('"translated":true')));

    // Next applyCaptions: getApiInterface now works with audio calls -> logs once!
    yt.throwApiInterface = false;
    yt.apiInterface = ['getAudioTrack', 'setAudioTrack'];
    p.applyCaptions(true);
    assert.strictEqual(p.audioApiLogged, true);
    assert.ok(env.logs.some(([, m]) => m.includes('these audio calls: getAudioTrack, setAudioTrack')));

    // Turn captions OFF -> unloads module, runs discoverCaptionTracks (keeps ASR current track in list), reports current ''
    env.sendWorldMessage({ path: C.CAPTIONS, data: false });
    assert.strictEqual(p.core.captions, false);
    assert.ok(env.worldMessages.some(([, , d]) => d.includes(C.CAPTION_TRACKS) && d.includes('"current":""')));

    // Turn captions back ON via cc flag on another message; choose 21 videos in CAPTION_TRACK -> capped at 20, oldest evicted!
    env.sendWorldMessage({ cc: true, path: C.CAPTION_TRACK, data: { videoId: 'cap00000000', id: '.fr' } });
    for (let i = 1; i < 20; i++) {
      env.sendWorldMessage({ path: C.CAPTION_TRACK, data: { videoId: `cap${String(i).padStart(8, '0')}`, id: `.l${i}` } });
    }
    assert.strictEqual(p.chosenCaptions.size, 20);
    assert.strictEqual(p.chosenCaptions.has('cap00000000'), true);
    env.sendWorldMessage({ path: C.CAPTION_TRACK, data: { videoId: 'cap00000020', id: '.es' } });
    assert.strictEqual(p.chosenCaptions.size, 20);
    assert.strictEqual(p.chosenCaptions.has('cap00000000'), false, 'chosenCaptions evicts oldest past 20');

    // UNSTARTED resets caption timers & captionsApplied
    yt._state(env.YTState.UNSTARTED);
    assert.strictEqual(p.captionsApplied, null);
  });

  // 2) Live streams: undetected live jumps to live edge, reports live position up to LIVE_REPORT_TRIES (3) every 30s + 3s settle,
  //    LIVE_POSITION marks playlist/currentVideo/pendingTrackChange liveStart and syncs;
  //    and loading overlay LOADING_SHOW_MS (700ms) / LOADING_MAX_MS (45000ms) / Twitch suppression boundaries!
  await runParity({}, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const LIVE = 'https://www.youtube.com/watch?v=livevid0001';
    const NORM = 'https://www.youtube.com/watch?v=loadvid0001';
    const TWITCH = 'https://www.twitch.tv/shroud';

    // Load undetected live video (video.live is false, but YouTube reports isLive: true!)
    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: { type: 'initial-sync', video: { playlist: [{ link: LIVE, title: 'Live Cam' }], currentTrack: 0, currentTime: 5, lastStartTime: 1699999995, paused: false } }
    });
    yt._state(env.YTState.PLAYING); // starts initial sync
    yt.videoData = { video_id: 'livevid0001', isLive: true };
    yt.duration = 4000;
    yt.time = 3995;
    yt._state(env.YTState.PLAYING); // detects isLive -> jumps to live edge & sets 3s liveReportTimer
    assert.strictEqual(p.liveJumped, LIVE);
    assert.strictEqual(yt.time, 4000);

    // 1st live report at 3000ms
    await env.tick(3000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.LIVE_POSITION).length, 1);
    // 2nd live report at +30000ms + 3000ms settle
    yt.state = env.YTState.PLAYING;
    await env.tick(33000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.LIVE_POSITION).length, 2);
    // 3rd live report at +30000ms + 3000ms settle
    await env.tick(33000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.LIVE_POSITION).length, 3);
    // NO 4th live report (capped at LIVE_REPORT_TRIES = 3)
    await env.tick(40000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.LIVE_POSITION).length, 3);

    // Server sends LIVE_POSITION -> sets live & liveStart on track, then startAt(video, >= 10) keeps t while < 10 returns undefined
    env.wsReceive({ path: C.LIVE_POSITION, data: { link: LIVE, newLastStartTime: 1699996000, newCurrentTime: 4000, liveStart: 1699996000 } });
    assert.strictEqual(p.currentVideo.liveStart, 1699996000);
    assert.strictEqual(p.startAt(p.currentVideo, 50), 50);
    assert.strictEqual(p.startAt(p.currentVideo, 9), undefined);

    // Loading overlay boundaries: hidden < 700ms, shown at 700ms..45000ms, hidden > 45000ms
    yt.state = env.YTState.BUFFERING;
    env.wsReceive({
      path: C.TRACK_CHANGED,
      data: { playlist: [{ link: NORM, title: 'Slow Stream', duration: 120 }], newTrackIndex: 0, newLastStartTime: 1700000200, newCurrentTime: 0, paused: false, track: { link: NORM, title: 'Slow Stream', duration: 120 } }
    });
    p.updateLoading();
    assert.ok(!p.loadingEl, 'loading hidden at 0ms');
    env.advanceClock(699);
    p.updateLoading();
    assert.ok(!p.loadingEl, 'loading hidden at 699ms');
    env.advanceClock(1);
    p.updateLoading();
    assert.ok(p.loadingEl, 'loading shown at 700ms');
    assert.strictEqual(p.loadingEl.querySelector('.head').textContent, 'Loading...');
    assert.strictEqual(p.loadingEl.querySelector('.what').textContent, 'Slow Stream');
    env.advanceClock(44300); // 45000ms exact
    p.updateLoading();
    assert.ok(p.loadingEl, 'loading still shown at 45000ms');
    env.advanceClock(1); // 45001ms
    p.updateLoading();
    assert.strictEqual(p.loadingEl, null, 'loading hidden past 45000ms');

    // Twitch track never shows loading overlay
    env.wsReceive({
      path: C.TRACK_CHANGED,
      data: { playlist: [{ link: TWITCH, title: 'Twitch Live' }], newTrackIndex: 0, newLastStartTime: 1700000300, newCurrentTime: 0, paused: false, track: { link: TWITCH, title: 'Twitch Live' } }
    });
    p.updateLoading();
    env.advanceClock(2000);
    p.updateLoading();
    assert.strictEqual(p.loadingEl, null, 'Twitch never covered by loading overlay');
  });
});

test('parity: tight boundaries, caps, guards, and timer/DOM cleanups', async () => {
  // 1) spaceFrame 100-message pre-load buffer cap (isolated from browserQueue's 100 cap via a duplicate ID!)
  //    + 50-ID dedup exact boundary (51st evicts 1st, 2nd still deduped)
  await runParity({
    framed: true,
    search: `?embed=space&po=${encodeURIComponent('https://world.example')}`,
    ancestorOrigins: ['https://world.example']
  }, async env => {
    const C = env.Commands;
    // Two messages with the same id + 99 distinct messages = 101 messages sent before loadBasePlayer().
    // spaceFrame.buffer drops #101 (index 100), then onMessage deduplicates the first two -> 99 survive!
    env.sendWorldMessage({ id: 'dup-first', path: C.SCREEN_NOTICE, data: { text: 'buf-0' } }, 'space');
    env.sendWorldMessage({ id: 'dup-first', path: C.SCREEN_NOTICE, data: { text: 'buf-dup' } }, 'space');
    for (let i = 2; i < 102; i++) {
      env.sendWorldMessage({ path: C.SCREEN_NOTICE, data: { text: `buf-${i}` } }, 'space');
    }
    const p = await bootPlayer(env);
    const bufToasts = env.toasts.filter(([t]) => t.startsWith('buf-'));
    assert.strictEqual(bufToasts.length, 99, 'spaceFrame buffer capped at 100 before browserQueue dedup');
    assert.strictEqual(bufToasts[98][0], 'buf-99');

    // Exact 50-ID dedup ring boundary
    for (let i = 0; i < 50; i++) {
      env.sendWorldMessage({ id: `ring-${i}`, path: C.SCREEN_NOTICE, data: { text: `r-${i}` } });
    }
    const count50 = env.toasts.filter(([t]) => t.startsWith('r-')).length;
    assert.strictEqual(count50, 50);
    // ring-0 is STILL in the 50-entry window -> deduplicated
    env.sendWorldMessage({ id: 'ring-0', path: C.SCREEN_NOTICE, data: { text: 'r-dup0' } });
    assert.strictEqual(env.toasts.filter(([t]) => t === 'r-dup0').length, 0);
    // Adding ring-50 evicts ring-0, keeping ring-1..ring-50
    env.sendWorldMessage({ id: 'ring-50', path: C.SCREEN_NOTICE, data: { text: 'r-50' } });
    env.sendWorldMessage({ id: 'ring-1', path: C.SCREEN_NOTICE, data: { text: 'r-dup1' } });
    env.sendWorldMessage({ id: 'ring-0', path: C.SCREEN_NOTICE, data: { text: 'r-evicted0' } });
    assert.strictEqual(env.toasts.filter(([t]) => t === 'r-dup1').length, 0, 'ring-1 still deduped');
    assert.strictEqual(env.toasts.filter(([t]) => t === 'r-evicted0').length, 1, 'ring-0 evicted after 50 newer IDs');
    assert.strictEqual(p.ytReady, true);
  });

  // 2) Drift thresholds (0.17s > SMALL 0.15s, 0.55s > LARGE 0.5s), START_SYNC_THRESHOLD (0.35s > 0.3s),
  //    START_SYNC_PASSES (3 passes, no 4th), syncAfterLoad 30-try poll, isLive() guard in SYNC_TIME, spatial 600ms debounce
  await runParity({}, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const YT1 = 'https://www.youtube.com/watch?v=boundvid001';
    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: { type: 'initial-sync', video: { playlist: [{ link: YT1, title: 'Bound', duration: 300 }], currentTrack: 0, currentTime: 10, lastStartTime: 1699999990, paused: false } }
    });
    yt._state(env.YTState.PLAYING);

    // syncAfterLoad polls while not PLAYING for 25 tries (12500ms) -> still asks on 26th try when PLAYING!
    yt.state = env.YTState.BUFFERING;
    const req0 = env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length;
    await env.tick(12500);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, req0, 'still waiting while BUFFERING at try 25');
    yt.state = env.YTState.PLAYING;
    await env.tick(500);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, req0 + 1, 'sends REQUEST_SYNC on try 26');

    // START_SYNC_THRESHOLD (0.3s) & START_SYNC_PASSES (3): 0.35s triggers all 3 passes, no 4th!
    for (let pass = 1; pass <= 3; pass++) {
      yt.time = 10;
      env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 10.35, clientTimestamp: env.sandbox.Date.now() } });
      await env.tick(500);
    }
    const catchUps = env.toasts.filter(([t]) => t.startsWith('Catching up:')).length;
    assert.strictEqual(catchUps, 3, 'exact 3 START_SYNC_PASSES catch-ups');
    // No 4th REQUEST_SYNC scheduled after pass 3
    const reqAfter3 = env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length;
    await env.tick(1000);
    assert.strictEqual(env.wsSent.filter(m => m.path === C.REQUEST_SYNC).length, reqAfter3);

    // SMALL_DRIFT_THRESHOLD (0.15s) -> 0.17s adjusts speed; LARGE_DRIFT_THRESHOLD (0.5s) -> 0.55s counts as large
    env.sendWorldMessage({ path: C.AUTO_SYNC, data: true });
    yt.rate = 1.0;
    yt.time = 20;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 20.17, clientTimestamp: env.sandbox.Date.now() } });
    assert.ok(yt.rate > 1.0, '0.17s > 0.15s SMALL_DRIFT_THRESHOLD triggers speed adjustment');
    yt.rate = 1.0;
    yt.time = 25;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 25.55, clientTimestamp: env.sandbox.Date.now() } });
    assert.strictEqual(p.largeDriftReadings, 1, '0.55s > 0.5s LARGE_DRIFT_THRESHOLD counts as large reading');

    // Spatial toast 600ms exact debounce boundary + world volume scale cancels pending spatial toast
    p.core.params.volume = 55;
    p.setVolume('spatial');
    await env.tick(599);
    assert.ok(!env.toasts.some(([t]) => t === '(spatial) vol: 55%'), 'no spatial toast before 600ms');
    await env.tick(1);
    assert.ok(env.toasts.some(([t]) => t === '(spatial) vol: 55%'), 'spatial toast fires at 600ms');
    p.core.params.volume = 62;
    p.setVolume('spatial');
    p.core.params.volume = 33;
    p.setVolume('world');
    await env.tick(700);
    assert.ok(!env.toasts.some(([t]) => t.includes('vol: 62%') || t.includes('vol: 33%')), 'world volume cancels pending spatial toast and shows none');

    // isLive() guard in SYNC_TIME: Twitch live stream ignores SYNC_TIME and clears passthrough flags
    env.wsReceive({
      path: C.TRACK_CHANGED,
      data: { playlist: [{ link: 'https://www.twitch.tv/livechan', title: 'Live Twitch' }], newTrackIndex: 0, newLastStartTime: 1700000100, newCurrentTime: 0, paused: false, track: { link: 'https://www.twitch.tv/livechan', title: 'Live Twitch' } }
    });
    assert.strictEqual(p.player.isLive(), true);
    p.isResumingFromPassthrough = true;
    p.resumeSyncPending = true;
    p.startSyncPasses = 2;
    const seekCallsBefore = env.mediaSwitchCalls.filter(([c]) => c === 'MediaSwitch.otherSeek').length;
    env.wsReceive({ path: C.SYNC_TIME, data: { currentTime: 99, clientTimestamp: env.sandbox.Date.now() } });
    assert.strictEqual(p.isResumingFromPassthrough, false);
    assert.strictEqual(p.resumeSyncPending, false);
    assert.strictEqual(p.startSyncPasses, 0);
    assert.strictEqual(env.mediaSwitchCalls.filter(([c]) => c === 'MediaSwitch.otherSeek').length, seekCallsBefore);
  });

  // 3) COUNTDOWN_NUMBERS_S (3 vs 4), hideCountdown 300ms boundary & countdownHideTimer cancel,
  //    LIVE_POSITION endHold cleanup, startAt 10s boundary, document.hidden stall guard,
  //    worldTime fallback when live < 0, stray #player removal, paused & non-YT rebuildYouTube,
  //    endPausedFrame timer cleanup, LOADING_TICK_MS 300ms interval, caption polling up to 20 tries & writeCaptionTrack videoId guard
  await runParity({ isKaraoke: true }, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];
    const YT1 = 'https://www.youtube.com/watch?v=cleanvid001';
    const LIVE = 'https://www.youtube.com/watch?v=liveclean01';

    env.wsReceive({
      path: C.PLAYBACK_UPDATE,
      data: { type: 'initial-sync', video: { playlist: [{ link: YT1, title: 'Clean Song', user: { name: 'Dan' } }], currentTrack: 0, currentTime: 0, lastStartTime: 1700000000, paused: false } }
    });
    yt._state(env.YTState.PLAYING);

    // COUNTDOWN_NUMBERS_S = 3: 5s hold -> at +1.1s (left=4) num is still '', at +2.1s (left=3) num is '3'!
    p.holdStart(5);
    await env.tick(1100);
    assert.strictEqual(p.countdownEl.querySelector('.num').textContent, '', 'no number shown when 4s left');
    await env.tick(1000);
    assert.strictEqual(p.countdownEl.querySelector('.num').textContent, '3', 'number 3 shown at <= 3s');

    // hideCountdown 300ms boundary + showCountdown cancels pending hide timer!
    const elRef = p.countdownEl;
    p.hideCountdown();
    await env.tick(299);
    assert.ok(env.document.body.children.includes(elRef), 'countdown still in DOM at 299ms');
    await env.tick(1);
    assert.ok(!env.document.body.children.includes(elRef), 'countdown removed at 300ms');

    // LIVE_POSITION cancels active holdTimer (endHold)
    p.holdStart(5);
    assert.ok(p.holdTimer);
    env.wsReceive({ path: C.LIVE_POSITION, data: { link: LIVE, newLastStartTime: 1700000000, newCurrentTime: 100, liveStart: 1699999900 } });
    assert.strictEqual(p.holdTimer, null, 'LIVE_POSITION ends active hold');

    // startAt exact 10s boundary for live track with liveStart
    const liveVid = { link: LIVE, live: true, liveStart: 1699999900 };
    assert.strictEqual(p.startAt(liveVid, 9.9), undefined);
    assert.strictEqual(p.startAt(liveVid, 10), 10);

    // worldTime fallback when live < 0 (future lastStartTime)
    p.playerData.lastStartTime = env.sandbox.Date.now() / 1000 + 100;
    p.clockSkew = 0;
    p.stall.lastTime = 42;
    p.stall.lastProgress = env.sandbox.Date.now() - 3000;
    assert.ok(Math.abs(p.worldTime() - 45) < 0.01, 'worldTime falls back to stall progress when live < 0');

    // document.hidden guard in checkStall: frozen > 20s while hidden does NOT reload or rebuild
    p.playerData.lastStartTime = env.sandbox.Date.now() / 1000 - 30;
    yt.state = env.YTState.BUFFERING;
    env.document.hidden = true;
    const ytCountBefore = env.ytPlayers.length;
    await env.tick(20000);
    assert.strictEqual(env.ytPlayers.length, ytCountBefore, 'checkStall ignores hidden page');
    assert.strictEqual(p.stall.stage, 0);
    env.document.hidden = false;

    // rebuildYouTube removes stray #player element AND cues when paused
    const stray = env.document.createElement('div');
    stray.id = 'player';
    env.document.body.appendChild(stray);
    p.playerData.paused = true;
    p.playerData.currentTime = 33;
    p.rebuildYouTube();
    const yt2 = env.ytPlayers[env.ytPlayers.length - 1];
    yt2._ready();
    assert.ok(!env.document.body.children.includes(stray), 'stray #player removed on rebuild');
    assert.strictEqual(yt2.getIframe().id, 'player');
    assert.ok(env.ytCalls.some(([fn, id]) => fn === 'YT.cueVideoById' && id === yt2.__id), 'paused rebuild uses cueVideoById');

    // endPausedFrame(false) clears pausedFrameTimer so a subsequent pausedFrame isn't ended early by the old timer
    p.playerData.paused = true;
    p.playVidya(0, 50, true);
    assert.ok(p.pausedFrame);
    p.endPausedFrame(false);
    p.pausedFrame = { link: YT1, start: 77, skip: 0 };
    await env.tick(25000);
    assert.deepStrictEqual(cleanVal(p.pausedFrame), { link: YT1, start: 77, skip: 0 }, 'cleared pausedFrameTimer does not fire');
    p.pausedFrame = null;

    // playInitialSync with paused=true and undefined currentTime passes undefined (not NaN) to loadVideoById
    p.initialSyncComplete = false;
    p.playerData = { playlist: [{ link: YT1, title: 'No Time' }], currentTrack: 0, paused: true };
    p.playInitialSync();
    const lastLoad = env.ytCalls.filter(([fn]) => fn === 'YT.loadVideoById').pop();
    assert.strictEqual(lastLoad[3], null, 'undefined paused currentTime stays undefined, not NaN');
    p.endPausedFrame(false);

    // Caption polling up to 20 tries (try 18 succeeds!) + writeCaptionTrack videoId change guard
    p.playerData.paused = false;
    yt2.videoData = { video_id: 'pollcap0001', isLive: false };
    yt2.captionOptions = { tracklist: [], track: null, translationLanguages: [] };
    p.core.captions = true;
    p.pickCaptionTrack(0);
    await env.tick(8500); // 17 retries -> tries=17, still empty
    yt2.captionOptions.tracklist = [{ languageCode: 'en', displayName: 'English', vss_id: '.en' }];
    await env.tick(500); // try 18 finds .en and writes it!
    // Switch video BEFORE 500ms writeCaptionTrack check fires -> report must be suppressed!
    const capMsgsBefore = env.worldMessages.filter(([, , d]) => d.includes(C.CAPTION_TRACKS)).length;
    yt2.videoData = { video_id: 'othervid002', isLive: false };
    await env.tick(500);
    assert.strictEqual(env.worldMessages.filter(([, , d]) => d.includes(C.CAPTION_TRACKS)).length, capMsgsBefore, 'stale videoId caption report suppressed');

    // discoverCaptionTracks polling up to try 18 with captions OFF
    p.core.captions = false;
    yt2.videoData = { video_id: 'disccap0001', isLive: false };
    yt2.captionOptions = { tracklist: [], track: null, translationLanguages: [] };
    p.discoverCaptionTracks(0);
    await env.tick(8500); // 17 retries
    yt2.captionOptions.tracklist = [{ languageCode: 'de', displayName: 'German', vss_id: '.de' }];
    await env.tick(500); // try 18 discovers & reports .de
    assert.ok(env.worldMessages.some(([, , d]) => d.includes(C.CAPTION_TRACKS) && d.includes('disccap0001')));
  });
});

test('parity: caption track polling stops at exactly 20 retries', async () => {
  await runParity({}, async env => {
    const C = env.Commands;
    const p = await bootPlayer(env);
    const yt = env.ytPlayers[0];

    // 1) pickCaptionTrack: tries 0..20 (10000ms) still catches a track arriving on try 20
    p.core.captions = true;
    yt.videoData = { video_id: 'cap20hit001', isLive: false };
    yt.captionOptions = { tracklist: [], track: null, translationLanguages: [] };
    p.pickCaptionTrack(0);
    await env.tick(9500); // tries 0..19 ran; try 20 scheduled for +500ms
    const setOptsBefore20 = env.ytCalls.filter(([fn]) => fn === 'YT.setOption').length;
    yt.captionOptions.tracklist = [{ languageCode: 'en', displayName: 'English', vss_id: '.en' }];
    await env.tick(500); // try 20 runs and finds the track
    assert.strictEqual(
      env.ytCalls.filter(([fn]) => fn === 'YT.setOption').length,
      setOptsBefore20 + 1,
      'pickCaptionTrack still checks on retry 20'
    );
    await env.tick(500); // writeCaptionTrack check reports it
    assert.ok(env.worldMessages.some(([, , d]) => d.includes(C.CAPTION_TRACKS) && d.includes('cap20hit001')));

    // 2) pickCaptionTrack: stops after retry 20 (no retry 21 or 22)
    yt.videoData = { video_id: 'cap20end002', isLive: false };
    yt.captionOptions = { tracklist: [], track: null, translationLanguages: [] };
    p.pickCaptionTrack(0);
    await env.tick(10000); // tries 0..20 all ran with empty tracklist; polling must stop here
    const setOptsAfter20 = env.ytCalls.filter(([fn]) => fn === 'YT.setOption').length;
    yt.captionOptions.tracklist = [{ languageCode: 'en', displayName: 'English', vss_id: '.en' }];
    await env.tick(2000); // would have fired retries 21..24 if cap were higher
    assert.strictEqual(
      env.ytCalls.filter(([fn]) => fn === 'YT.setOption').length,
      setOptsAfter20,
      'pickCaptionTrack must not poll past 20 retries'
    );
    assert.ok(!env.worldMessages.some(([, , d]) => d.includes('cap20end002')));

    // 3) discoverCaptionTracks: stops and unloads captions module at exactly retry 20
    p.core.captions = false;
    yt.videoData = { video_id: 'disc20end03', isLive: false };
    yt.captionOptions = { tracklist: [], track: null, translationLanguages: [] };
    const unloadsBefore = env.ytCalls.filter(([fn]) => fn === 'YT.unloadModule').length;
    p.discoverCaptionTracks(0);
    await env.tick(9500); // tries 0..19: still polling, not unloaded yet
    assert.strictEqual(
      env.ytCalls.filter(([fn]) => fn === 'YT.unloadModule').length,
      unloadsBefore,
      'discoverCaptionTracks has not unloaded before retry 20'
    );
    await env.tick(500); // try 20: reaches cap and unloads
    assert.strictEqual(
      env.ytCalls.filter(([fn]) => fn === 'YT.unloadModule').length,
      unloadsBefore + 1,
      'discoverCaptionTracks unloads on retry 20'
    );
    const loadsAfter20 = env.ytCalls.filter(([fn]) => fn === 'YT.loadModule').length;
    yt.captionOptions.tracklist = [{ languageCode: 'fr', displayName: 'French', vss_id: '.fr' }];
    await env.tick(2000);
    assert.strictEqual(
      env.ytCalls.filter(([fn]) => fn === 'YT.loadModule').length,
      loadsAfter20,
      'discoverCaptionTracks must not poll past 20 retries'
    );
    assert.ok(!env.worldMessages.some(([, , d]) => d.includes('disc20end03')));
  });
});
