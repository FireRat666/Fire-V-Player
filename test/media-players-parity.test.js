'use strict';
// Side-by-side behavioral parity tests: runs the ORIGINAL public/media-players.js
// (test/fixtures/media-players.orig.txt) and the TypeScript build (public/media-players.js)
// against identical deterministic fakes for the DOM, video/iframe/img elements, third-party
// player libraries (hls.js, mpegts.js, dash.js, Twitch, Vimeo, socket.io, mediasoup-client),
// fetch, postMessage, IntersectionObserver, fullscreen, timers, and clock, and asserts exact
// parity across calls, elements, attributes, styles, frame URLs, messages, logs, callbacks,
// timers, listeners, and object fields.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = readSource(path.join(ROOT, 'test', 'fixtures', 'media-players.orig.txt'));
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_MEDIA_PLAYERS_PATH || path.join(ROOT, 'public', 'media-players.js'),
  'utf8'
);
const MEDIA_SOURCES_SRC = readSource(path.join(ROOT, 'public', 'media-sources.js'));

function roundNum(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return n;
  return Math.abs(n) < 1e-12 ? 0 : Number(n.toFixed(6));
}

function cleanVal(v, seen = new WeakSet()) {
  if (v == null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return roundNum(v);
  if (v instanceof ArrayBuffer) return `ArrayBuffer(${v.byteLength})`;
  if (v instanceof RegExp) return String(v);
  if (v instanceof Set) return Array.from(v, x => cleanVal(x, seen));
  if (v instanceof Map) return Array.from(v.entries(), ([k, val]) => [cleanVal(k, seen), cleanVal(val, seen)]);
  if (Array.isArray(v)) return Array.from(v, x => cleanVal(x, seen));
  if (typeof v === 'object') {
    if (seen.has(v)) return '[Circular]';
    seen.add(v);
    if (v._isFakeEl) return snapshotEl(v);
    if (v._isFakeMediaStream) return { MediaStream: v.tracks.map(t => t.id || String(t)) };
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (k.startsWith('_')) continue;
      if (typeof v[k] === 'function') continue;
      out[k] = cleanVal(v[k], seen);
    }
    return out;
  }
  return String(v);
}

function snapshotEl(el) {
  if (!el) return null;
  const out = {
    tag: el.tagName,
    id: el.id || '',
    className: el.className || '',
    classes: Array.from(el.classList.set).sort(),
    text: el.textContent || '',
    style: { ...el.style },
    children: el.children.map(snapshotEl)
  };
  if (el.tagName === 'VIDEO') {
    out.video = {
      src: el.src,
      playsInline: el.playsInline,
      autoplay: el.autoplay,
      crossOrigin: el.crossOrigin,
      muted: el.muted,
      paused: el.paused,
      ended: el.ended,
      readyState: el.readyState,
      volume: roundNum(el.volume),
      playbackRate: roundNum(el.playbackRate),
      currentTime: roundNum(el.currentTime),
      srcObject: el.srcObject ? cleanVal(el.srcObject) : null,
      textTracks: el.textTracks.map(t => ({ kind: t.kind, language: t.language, mode: t.mode }))
    };
  } else if (el.tagName === 'IFRAME') {
    out.iframe = {
      src: el.src,
      allow: el.allow,
      allowFullscreen: el.allowFullscreen
    };
  } else if (el.tagName === 'IMG') {
    out.img = {
      src: el.src,
      alt: el.alt,
      referrerPolicy: el.referrerPolicy
    };
  } else if (el.tagName === 'SCRIPT') {
    out.script = { src: el.src };
  }
  return out;
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createEnv(src, opts = {}) {
  let perfNow = opts.startPerf !== undefined ? opts.startPerf : 10000;
  let nextTimerId = 1;
  const timers = new Map();
  const events = [];
  const logs = [];
  const warns = [];
  const fetches = [];
  const postedMessages = [];
  const scripts = [];
  const fullscreenCalls = [];
  const ioCalls = [];
  const hlsInstances = [];
  const mpegtsInstances = [];
  const dashInstances = [];
  const twitchPlayers = [];
  const vimeoPlayers = [];
  const sdqSockets = [];
  const sdqTransports = [];

  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: perfNow + delay, delay, interval: null });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };
  const setIntervalFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const step = Math.max(1, Number(ms) || 1);
    timers.set(id, { id, fn, at: perfNow + step, delay: step, interval: step });
    return id;
  };
  const clearIntervalFake = id => { timers.delete(id); };

  const flushMicrotasks = async (rounds = 8) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };

  const advanceClock = ms => { perfNow += ms; };

  const tick = async ms => {
    const end = perfNow + ms;
    await flushMicrotasks(4);
    let steps = 0;
    while (true) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= end && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      if (++steps > 10000) throw new Error('fake timer tick exceeded 10000 steps');
      if (earliest.at > perfNow) perfNow = earliest.at;
      if (earliest.interval != null) earliest.at = perfNow + earliest.interval;
      else timers.delete(earliest.id);
      earliest.fn();
      await flushMicrotasks(4);
    }
    if (end > perfNow) perfNow = end;
    await flushMicrotasks(4);
  };

  const byId = new Map();
  let nextElId = 1;
  const allVideos = [];
  const allIframes = [];
  const allImgs = [];
  const docListeners = new Map();

  function makeEl(tag) {
    const t = tag.toUpperCase();
    const uid = `${t}#${nextElId++}`;
    let idVal = '';
    const listeners = new Map();
    const trackListeners = [];
    const textTracks = [];
    textTracks.addEventListener = (name, fn) => {
      if (name === 'addtrack') trackListeners.push(fn);
    };
    textTracks._add = track => {
      textTracks.push(track);
      trackListeners.forEach(fn => fn());
    };
    const classSet = new Set();
    const el = {
      _isFakeEl: true,
      _uid: uid,
      _computedStyle: null,
      _rect: { left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 },
      _blockAutoplay: false,
      _canPlayAppleHls: opts.canPlayAppleHls || '',
      tagName: t,
      className: '',
      textContent: '',
      src: '',
      alt: '',
      referrerPolicy: '',
      allow: '',
      allowFullscreen: true,
      playsInline: false,
      autoplay: false,
      crossOrigin: null,
      muted: false,
      paused: true,
      ended: false,
      readyState: 0,
      duration: NaN,
      currentTime: 0,
      playbackRate: 1,
      volume: 1,
      srcObject: null,
      seekable: { length: 0, start: () => 0, end: () => 0 },
      style: {},
      parentNode: null,
      get parentElement() { return el.parentNode; },
      children: [],
      textTracks,
      classList: {
        set: classSet,
        toggle(name, on) {
          if (on) classSet.add(name);
          else classSet.delete(name);
        },
        contains(name) { return classSet.has(name); }
      },
      contentWindow: {
        postMessage(msg, target) {
          postedMessages.push({ target, msg: cleanVal(msg), frameSrc: el.src });
        }
      },
      appendChild(child) {
        if (child.parentNode && child.parentNode.children) {
          const i = child.parentNode.children.indexOf(child);
          if (i >= 0) child.parentNode.children.splice(i, 1);
        }
        child.parentNode = el;
        el.children.push(child);
        if (el === doc.head && child.tagName === 'SCRIPT') {
          scripts.push(child);
          events.push(['script.append', child.src]);
        }
        return child;
      },
      insertBefore(child, ref) {
        if (child.parentNode && child.parentNode.children) {
          const i = child.parentNode.children.indexOf(child);
          if (i >= 0) child.parentNode.children.splice(i, 1);
        }
        child.parentNode = el;
        const idx = ref ? el.children.indexOf(ref) : -1;
        if (idx >= 0) el.children.splice(idx, 0, child);
        else el.children.push(child);
        return child;
      },
      remove() {
        events.push(['el.remove', t, idVal]);
        if (el.parentNode && el.parentNode.children) {
          const i = el.parentNode.children.indexOf(el);
          if (i >= 0) el.parentNode.children.splice(i, 1);
        }
        el.parentNode = null;
      },
      removeAttribute(attr) {
        events.push(['el.removeAttribute', t, attr]);
        if (attr === 'src') el.src = '';
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      },
      _dispatch(type, evt) {
        const arr = (listeners.get(type) || []).slice();
        arr.forEach(fn => fn(evt));
      },
      play() {
        events.push(['video.play', el.muted]);
        if (el._blockAutoplay && !el.muted) {
          const err = new Error('play() failed because the user did not interact');
          err.name = 'NotAllowedError';
          return Promise.reject(err);
        }
        el.paused = false;
        return Promise.resolve();
      },
      pause() {
        events.push(['video.pause']);
        el.paused = true;
      },
      load() {
        events.push(['video.load']);
      },
      canPlayType(mime) {
        events.push(['video.canPlayType', mime]);
        return mime === 'application/vnd.apple.mpegurl' ? el._canPlayAppleHls : '';
      },
      getBoundingClientRect() {
        return { ...el._rect };
      },
      querySelector(sel) {
        const want = sel.toUpperCase();
        for (const c of el.children) {
          if (c.tagName === want) return c;
          const found = c.querySelector(sel);
          if (found) return found;
        }
        return null;
      }
    };
    Object.defineProperty(el, 'id', {
      enumerable: true,
      configurable: true,
      get() { return idVal; },
      set(v) {
        if (idVal && byId.get(idVal) === el) byId.delete(idVal);
        idVal = String(v || '');
        if (idVal) byId.set(idVal, el);
      }
    });
    if (t === 'VIDEO') allVideos.push(el);
    if (t === 'IFRAME') allIframes.push(el);
    if (t === 'IMG') allImgs.push(el);
    return el;
  }

  const doc = {
    documentElement: makeEl('html'),
    head: null,
    body: null,
    visibilityState: opts.visibilityState || 'visible',
    referrer: opts.referrer || '',
    fullscreenElement: null,
    webkitFullscreenElement: null,
    hasFocus: () => (opts.hasFocus !== undefined ? opts.hasFocus : true),
    createElement: tag => makeEl(tag),
    getElementById: id => byId.get(id) || null,
    elementFromPoint: (x, y) => (opts.elementFromPoint ? opts.elementFromPoint(x, y, doc) : null),
    addEventListener(type, fn, capture) {
      const key = `${type}:${!!capture}`;
      if (!docListeners.has(key)) docListeners.set(key, []);
      docListeners.get(key).push(fn);
    },
    removeEventListener(type, fn, capture) {
      const key = `${type}:${!!capture}`;
      const arr = docListeners.get(key);
      if (!arr) return;
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
    _dispatchDoc(type, capture = false) {
      const key = `${type}:${!!capture}`;
      (docListeners.get(key) || []).slice().forEach(fn => fn());
    },
    exitFullscreen: opts.noStdExitFullscreen
      ? undefined
      : function () {
          fullscreenCalls.push(['exitFullscreen', this === doc]);
          if (opts.throwExitFullscreen) throw new Error('exit failed');
          doc.fullscreenElement = null;
        },
    webkitExitFullscreen: function () {
      fullscreenCalls.push(['webkitExitFullscreen', this === doc]);
      if (opts.throwExitFullscreen) throw new Error('webkit exit failed');
      doc.webkitFullscreenElement = null;
    }
  };
  doc.head = makeEl('head');
  doc.body = makeEl('body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  if (!opts.noStage) {
    const stage = makeEl('div');
    stage.id = 'stage';
    if (opts.stageTransform) stage._computedStyle = { transform: opts.stageTransform };
    doc.body.appendChild(stage);
  }
  if (opts.stageFlat) {
    const flat = makeEl('div');
    flat.id = 'stage-flat';
    doc.body.appendChild(flat);
  }
  if (opts.existingContainer) {
    const existing = makeEl('div');
    existing.id = 'media-other';
    existing.style.display = 'none';
    (doc.getElementById('stage') || doc.body).appendChild(existing);
  }

  let fetchHandler = opts.fetchHandler || null;
  const fetchFake = (url, init = {}) => {
    const record = {
      url: String(url),
      referrerPolicy: init.referrerPolicy || null,
      credentials: init.credentials || null,
      headers: init.headers ? { ...init.headers } : null,
      aborted: false
    };
    if (init.signal) {
      if (init.signal.aborted) record.aborted = true;
      init.signal.addEventListener('abort', () => { record.aborted = true; });
    }
    fetches.push(record);
    events.push(['fetch', String(url)]);
    if (!fetchHandler) return Promise.reject(new Error('unexpected fetch'));
    return fetchHandler(String(url), init, record);
  };

  class FakeMediaStream {
    constructor(tracks) {
      this._isFakeMediaStream = true;
      this.tracks = Array.from(tracks || []);
    }
  }

  let ioConfig = opts.ioConfig || { mode: 'visible', ratio: 1 };
  const FakeIntersectionObserver = opts.noIntersectionObserver
    ? undefined
    : class {
        constructor(cb, options) {
          this.cb = cb;
          this.options = options;
          this.disconnected = false;
          ioCalls.push(['io.new', cleanVal(options)]);
          if (ioConfig.throwOnConstruct) throw new Error('trackVisibility unsupported');
        }
        observe(target) {
          ioCalls.push(['io.observe', target.tagName]);
          const entry = {
            intersectionRatio: ioConfig.ratio !== undefined ? ioConfig.ratio : 1,
            isVisible: ioConfig.mode === 'unknown' ? undefined : ioConfig.mode === 'visible'
          };
          this.cb([entry]);
        }
        disconnect() {
          this.disconnected = true;
          ioCalls.push(['io.disconnect']);
        }
      };

  const getComputedStyleFake = el => ({
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    transform: 'none',
    ...(el && el._computedStyle ? el._computedStyle : {})
  });

  const location = {
    hostname: opts.hostname || 'player.example',
    ancestorOrigins: opts.ancestorOrigins !== undefined ? opts.ancestorOrigins : []
  };
  const win = {
    location,
    devicePixelRatio: opts.dpr !== undefined ? opts.dpr : 1
  };
  win.top = opts.inIframe ? { isTop: true } : win;

  const sandbox = {
    window: win,
    location,
    document: doc,
    navigator: { userAgent: opts.userAgent || 'Mozilla/5.0 Desktop Chrome/120' },
    console: {
      log: (...args) => logs.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(cleanVal(a)))).join(' ')),
      warn: (...args) => warns.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(cleanVal(a)))).join(' ')),
      error: (...args) => logs.push('ERR:' + args.map(String).join(' '))
    },
    performance: { now: () => perfNow },
    getComputedStyle: getComputedStyleFake,
    IntersectionObserver: FakeIntersectionObserver,
    MediaStream: FakeMediaStream,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: clearIntervalFake,
    fetch: fetchFake,
    Date,
    Math,
    JSON,
    Promise,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Error
  };
  vm.createContext(sandbox);

  if (!opts.noMediaSources) {
    vm.runInContext(MEDIA_SOURCES_SRC, sandbox, { filename: 'media-sources.js' });
    win.MediaSources = sandbox.MediaSources;
  }

  // Install fake SDK factories on demand
  const installHls = ({ supported = true } = {}) => {
    class FakeHls {
      constructor(cfg) {
        this.cfg = cfg;
        this.loaderClass = cfg && cfg.loader;
        this.subtitleTracks = [];
        this.subtitleDisplay = false;
        this.subtitleTrack = -1;
        this.handlers = new Map();
        this.calls = [];
        hlsInstances.push(this);
        events.push(['Hls.new', { liveDurationInfinity: !!(cfg && cfg.liveDurationInfinity), hasLoader: typeof (cfg && cfg.loader) === 'function' }]);
      }
      on(ev, fn) {
        if (!this.handlers.has(ev)) this.handlers.set(ev, []);
        this.handlers.get(ev).push(fn);
      }
      _emit(ev, data) {
        (this.handlers.get(ev) || []).forEach(fn => fn(ev, data));
      }
      loadSource(url) { this.calls.push(['loadSource', url]); events.push(['Hls.loadSource', url]); }
      attachMedia(el) { this.calls.push(['attachMedia', el.tagName]); events.push(['Hls.attachMedia', el.tagName]); }
      destroy() { this.calls.push(['destroy']); events.push(['Hls.destroy']); }
      static isSupported() { return supported; }
    }
    FakeHls.Events = {
      LEVEL_LOADED: 'hlsLevelLoaded',
      SUBTITLE_TRACKS_UPDATED: 'hlsSubtitleTracksUpdated',
      ERROR: 'hlsError'
    };
    sandbox.Hls = win.Hls = FakeHls;
    return FakeHls;
  };

  const installMpegts = ({ supported = true } = {}) => {
    const mod = {
      isSupported: () => supported,
      Events: { ERROR: 'mpegtsError' },
      createPlayer(mediaDataSource, config) {
        const handlers = new Map();
        const inst = {
          mediaDataSource: cleanVal(mediaDataSource),
          config: cleanVal(config),
          on(ev, fn) {
            if (!handlers.has(ev)) handlers.set(ev, []);
            handlers.get(ev).push(fn);
          },
          _emit(ev, data) { (handlers.get(ev) || []).forEach(fn => fn(data)); },
          attachMediaElement(el) { events.push(['mpegts.attach', el.tagName]); },
          load() { events.push(['mpegts.load']); },
          destroy() { events.push(['mpegts.destroy']); }
        };
        mpegtsInstances.push(inst);
        events.push(['mpegts.createPlayer', cleanVal(mediaDataSource), cleanVal(config)]);
        return inst;
      }
    };
    sandbox.mpegts = win.mpegts = mod;
    return mod;
  };

  const installDash = ({ supported = true, dynamic = false, tracks = [], resetThrows = false } = {}) => {
    const mediaPlayer = () => ({
      create() {
        const handlers = new Map();
        const inst = {
          dynamic,
          tracks: tracks.slice(),
          on(ev, fn) {
            if (!handlers.has(ev)) handlers.set(ev, []);
            handlers.get(ev).push(fn);
          },
          _emit(ev, data) { (handlers.get(ev) || []).forEach(fn => fn(data)); },
          updateSettings(s) { events.push(['dash.updateSettings', cleanVal(s)]); },
          isDynamic() { return inst.dynamic; },
          initialize(el, url, auto) { events.push(['dash.initialize', el.tagName, url, auto]); },
          getTracksFor(kind) { events.push(['dash.getTracksFor', kind]); return inst.tracks; },
          enableText(on) { events.push(['dash.enableText', on]); },
          setTextTrack(idx) { events.push(['dash.setTextTrack', idx]); },
          reset() {
            events.push(['dash.reset']);
            if (resetThrows) throw new Error('reset boom');
          }
        };
        dashInstances.push(inst);
        events.push(['dash.create']);
        return inst;
      }
    });
    mediaPlayer.events = {
      STREAM_INITIALIZED: 'streamInitialized',
      TEXT_TRACKS_ADDED: 'textTracksAdded',
      ERROR: 'error'
    };
    const mod = {
      supportsMediaSource: () => supported,
      Debug: { LOG_LEVEL_WARNING: 2 },
      MediaPlayer: mediaPlayer
    };
    sandbox.dashjs = win.dashjs = mod;
    return mod;
  };

  const installTwitch = ({ noPlayer = false, noOptionalEvents = false } = {}) => {
    if (noPlayer) {
      sandbox.Twitch = win.Twitch = {};
      return;
    }
    class FakeTwitchPlayer {
      constructor(divId, options) {
        this.divId = divId;
        this.options = cleanVal(options);
        this.handlers = new Map();
        this._paused = true;
        this._muted = !!options.muted;
        this._volume = 1;
        this._duration = 0;
        this._currentTime = 0;
        this._ended = false;
        this.repointThrows = false;
        // Build the iframe inside #twitch-embed like the real Twitch SDK does.
        const hostDiv = doc.getElementById(divId);
        if (hostDiv) {
          const iframe = makeEl('iframe');
          const u = new URL('https://player.twitch.tv/');
          if (options.channel) u.searchParams.set('channel', options.channel);
          if (options.video) u.searchParams.set('video', options.video);
          if (options.time) u.searchParams.set('time', options.time);
          u.searchParams.set('autoplay', String(options.autoplay));
          u.searchParams.set('muted', String(options.muted));
          (options.parent || []).forEach(p => u.searchParams.append('parent', p));
          iframe.src = u.toString();
          this.iframe = iframe;
          hostDiv.appendChild(iframe);
        }
        twitchPlayers.push(this);
        events.push(['Twitch.new', divId, cleanVal(options)]);
      }
      addEventListener(ev, fn) {
        if (!this.handlers.has(ev)) this.handlers.set(ev, []);
        this.handlers.get(ev).push(fn);
      }
      _emit(ev) {
        (this.handlers.get(ev) || []).forEach(fn => fn());
      }
      play() { events.push(['Twitch.play']); }
      pause() { events.push(['Twitch.pause']); this._paused = true; }
      seek(t) { events.push(['Twitch.seek', roundNum(t)]); this._currentTime = t; }
      setChannel(ch) {
        events.push(['Twitch.setChannel', ch]);
        if (this.repointThrows) throw new Error('repoint err');
      }
      setVideo(v) {
        events.push(['Twitch.setVideo', v]);
        if (this.repointThrows) throw new Error('repoint err');
      }
      setVolume(v) { events.push(['Twitch.setVolume', roundNum(v)]); this._volume = v; }
      setMuted(m) { events.push(['Twitch.setMuted', !!m]); this._muted = !!m; }
      isPaused() { return this._paused; }
      getMuted() { return this._muted; }
      getDuration() { return this._duration; }
      getCurrentTime() { return this._currentTime; }
      getEnded() { return this._ended; }
    }
    FakeTwitchPlayer.READY = 'ready';
    FakeTwitchPlayer.PLAYING = 'playing';
    FakeTwitchPlayer.PAUSE = 'pause';
    if (!noOptionalEvents) {
      FakeTwitchPlayer.ENDED = 'ended';
      FakeTwitchPlayer.OFFLINE = 'offline';
      FakeTwitchPlayer.ONLINE = 'online';
    }
    sandbox.Twitch = win.Twitch = { Player: FakeTwitchPlayer };
    return FakeTwitchPlayer;
  };

  const installVimeo = ({ duration = 120, rateRejects = false, textTracks = [] } = {}) => {
    class FakeVimeoPlayer {
      constructor(div, options) {
        this.div = div;
        this.options = cleanVal(options);
        this.handlers = new Map();
        this.duration = duration;
        this.rateRejects = rateRejects;
        this.textTracks = textTracks.slice();
        const iframe = makeEl('iframe');
        iframe.src = options.url;
        div.appendChild(iframe);
        this.iframe = iframe;
        vimeoPlayers.push(this);
        events.push(['Vimeo.new', cleanVal(options)]);
      }
      on(ev, fn) {
        if (!this.handlers.has(ev)) this.handlers.set(ev, []);
        this.handlers.get(ev).push(fn);
      }
      _emit(ev, data) {
        (this.handlers.get(ev) || []).forEach(fn => fn(data));
      }
      play() { events.push(['Vimeo.play']); return Promise.resolve(); }
      pause() { events.push(['Vimeo.pause']); return Promise.resolve(); }
      setCurrentTime(t) { events.push(['Vimeo.setCurrentTime', roundNum(t)]); return Promise.resolve(t); }
      getDuration() { events.push(['Vimeo.getDuration']); return Promise.resolve(this.duration); }
      setPlaybackRate(r) {
        events.push(['Vimeo.setPlaybackRate', roundNum(r)]);
        return this.rateRejects ? Promise.reject(new Error('not allowed')) : Promise.resolve(r);
      }
      setVolume(v) { events.push(['Vimeo.setVolume', roundNum(v)]); return Promise.resolve(v); }
      setMuted(m) { events.push(['Vimeo.setMuted', !!m]); return Promise.resolve(!!m); }
      disableTextTrack() { events.push(['Vimeo.disableTextTrack']); return Promise.resolve(); }
      getTextTracks() { events.push(['Vimeo.getTextTracks']); return Promise.resolve(this.textTracks); }
      enableTextTrack(lang, kind) { events.push(['Vimeo.enableTextTrack', lang, kind]); return Promise.resolve(); }
      destroy() { events.push(['Vimeo.destroy']); return Promise.resolve(); }
    }
    sandbox.Vimeo = win.Vimeo = { Player: FakeVimeoPlayer };
    return FakeVimeoPlayer;
  };

  const installSdq = ({ emitHandler, consumeHandler } = {}) => {
    win.io = (origin, ioOpts) => {
      const handlers = new Map();
      const sock = {
        origin,
        opts: cleanVal(ioOpts),
        closed: false,
        on(ev, fn) {
          if (!handlers.has(ev)) handlers.set(ev, []);
          handlers.get(ev).push(fn);
        },
        _emit(ev, payload) {
          (handlers.get(ev) || []).slice().forEach(fn => fn(payload));
        },
        emit(type, data, cb) {
          events.push(['sdq.emit', type, cleanVal(data)]);
          if (emitHandler) emitHandler(sock, type, data, cb);
        },
        close() {
          sock.closed = true;
          events.push(['sdq.socket.close']);
        }
      };
      sdqSockets.push(sock);
      events.push(['sdq.io', origin, cleanVal(ioOpts)]);
      return sock;
    };
    win.mediasoupClient = {
      Device: class {
        constructor() {
          this.rtpCapabilities = { codecs: ['vp8', 'opus'] };
        }
        async load(arg) {
          events.push(['sdq.device.load', cleanVal(arg)]);
        }
        createRecvTransport(params) {
          const handlers = new Map();
          const tr = {
            params: cleanVal(params),
            closed: false,
            on(ev, fn) {
              if (!handlers.has(ev)) handlers.set(ev, []);
              handlers.get(ev).push(fn);
            },
            _emit(ev, ...args) {
              (handlers.get(ev) || []).slice().forEach(fn => fn(...args));
            },
            async consume(p) {
              events.push(['sdq.transport.consume', cleanVal(p)]);
              if (consumeHandler) return consumeHandler(tr, p);
              const consumer = {
                id: p.id,
                kind: p.kind,
                track: { id: `${p.kind}-track-${p.id}` },
                closed: false,
                close() {
                  consumer.closed = true;
                  events.push(['sdq.consumer.close', p.kind, p.id]);
                }
              };
              return consumer;
            },
            close() {
              tr.closed = true;
              events.push(['sdq.transport.close']);
            }
          };
          sdqTransports.push(tr);
          events.push(['sdq.createRecvTransport', cleanVal(params)]);
          return tr;
        }
      }
    };
  };

  // Run the media-players script under test
  vm.runInContext(src, sandbox, { filename: 'media-players.js' });

  // Fake YouTube player
  const ytIframe = makeEl('iframe');
  ytIframe.id = 'player';
  ytIframe.style.visibility = 'visible';
  if (doc.getElementById('stage')) doc.getElementById('stage').appendChild(ytIframe);

  const yt = {
    _time: 12.5,
    _state: 1,
    _rate: 1.25,
    _volume: 65,
    _videoData: { video_id: 'dQw4w9WgXcQ' },
    _options: { captions: { track: { languageCode: 'en' } } },
    loadVideoById(id, start) { events.push(['yt.loadVideoById', id, start === undefined ? null : start]); },
    stopVideo() { events.push(['yt.stopVideo']); },
    playVideo() { events.push(['yt.playVideo']); },
    pauseVideo() { events.push(['yt.pauseVideo']); },
    seekTo(t) { events.push(['yt.seekTo', roundNum(t)]); },
    getCurrentTime() { events.push(['yt.getCurrentTime']); return yt._time; },
    getPlayerState() { events.push(['yt.getPlayerState']); return yt._state; },
    setPlaybackRate(r) { events.push(['yt.setPlaybackRate', roundNum(r)]); yt._rate = r; },
    getPlaybackRate() { events.push(['yt.getPlaybackRate']); return yt._rate; },
    getVolume() { events.push(['yt.getVolume']); return yt._volume; },
    setVolume(v) { events.push(['yt.setVolume', v]); yt._volume = Number(v); },
    mute() { events.push(['yt.mute']); },
    unMute() { events.push(['yt.unMute']); },
    getVideoData() { events.push(['yt.getVideoData']); return yt._videoData; },
    loadModule(n) { events.push(['yt.loadModule', n]); },
    unloadModule(n) { events.push(['yt.unloadModule', n]); },
    setOption(a, b, c) { events.push(['yt.setOption', a, b, cleanVal(c)]); },
    getOption(a, b) { events.push(['yt.getOption', a, b]); return yt._options[a] && yt._options[a][b]; },
    getIframe() { return opts.ytNoIframe ? null : ytIframe; }
  };

  let allowUntrustedVal = opts.allowUntrusted !== undefined ? opts.allowUntrusted : true;
  let allowMatureVal = opts.allowMature !== undefined ? opts.allowMature : false;
  let deviceStreamFn = opts.deviceStream || null;

  const msOpts = {
    getId: link => {
      const id = win.MediaSources ? win.MediaSources.youtubeId(link) : 'fallbackId';
      events.push(['cb.getId', link, id]);
      return id;
    },
    onDuration: (link, sec) => events.push(['cb.onDuration', link, roundNum(sec)]),
    onError: (msg, notice, link) => events.push(['cb.onError', msg, notice === undefined ? null : notice, link || null]),
    allowUntrusted: () => allowUntrustedVal,
    allowMature: () => allowMatureVal,
    requestClick: () => events.push(['cb.requestClick'])
  };
  if (deviceStreamFn) msOpts.deviceStream = link => deviceStreamFn(link);

  const ms = new win.MediaSwitch(yt, msOpts);

  const snapshot = (extra = {}) => ({
    events: cleanVal(events),
    logs: logs.slice(),
    warns: warns.slice(),
    fetches: cleanVal(fetches),
    postedMessages: cleanVal(postedMessages),
    fullscreenCalls: cleanVal(fullscreenCalls),
    ioCalls: cleanVal(ioCalls),
    dom: snapshotEl(doc.documentElement),
    activeTimers: Array.from(timers.values()).map(t => ({ delay: t.delay, interval: t.interval })),
    docListeners: Array.from(docListeners.entries())
      .filter(([, arr]) => arr.length > 0)
      .map(([k, arr]) => [k, arr.length])
      .sort(),
    ms: {
      volume: ms.volume,
      muted: ms.muted,
      captions: ms.captions,
      isYouTube: ms.isYouTube(),
      isLive: ms.isLive(),
      nowPlaying: ms.nowPlaying ? cleanVal(ms.nowPlaying) : null,
      source: ms.source ? cleanVal(ms.source) : null
    },
    extra: cleanVal(extra)
  });

  return {
    win,
    doc,
    sandbox,
    yt,
    ytIframe,
    ms,
    msOpts,
    scripts,
    allVideos,
    allIframes,
    allImgs,
    hlsInstances,
    mpegtsInstances,
    dashInstances,
    twitchPlayers,
    vimeoPlayers,
    sdqSockets,
    sdqTransports,
    setAllowUntrusted(v) { allowUntrustedVal = v; },
    setAllowMature(v) { allowMatureVal = v; },
    setFetchHandler(fn) { fetchHandler = fn; },
    setIoConfig(cfg) { ioConfig = cfg; },
    advanceClock,
    tick,
    flushMicrotasks,
    installHls,
    installMpegts,
    installDash,
    installTwitch,
    installVimeo,
    installSdq,
    snapshot,
    activeTimerCount: () => timers.size
  };
}

async function runParity(opts, scenario) {
  const orig = createEnv(ORIG_SRC, typeof opts === 'function' ? opts() : opts);
  const built = createEnv(BUILT_SRC, typeof opts === 'function' ? opts() : opts);
  const origExtra = await scenario(orig);
  const builtExtra = await scenario(built);
  assert.deepStrictEqual(built.snapshot(builtExtra), orig.snapshot(origExtra));
  return { orig, built };
}

test('parity: MediaSwitch YouTube delegation, switching both directions, container reuse, and stale callbacks', async () => {
  // 1) Normal page with #stage: creates #media-other, delegates every YT call, switches to non-YT and back.
  await runParity({}, async env => {
    const { ms } = env;
    const ytReads = {
      time: ms.getCurrentTime(),
      state: ms.getPlayerState(),
      rate: ms.getPlaybackRate(),
      vol: ms.getVolume(),
      data: ms.getVideoData(),
      opt: ms.getOption('captions', 'track'),
      isYT: ms.isYouTube(),
      isLive: ms.isLive()
    };
    ms.playVideo();
    ms.pauseVideo();
    ms.seekTo(42.5);
    ms.setPlaybackRate(1.5);
    ms.setVolume(80);
    ms.mute();
    ms.unMute();
    ms.setCaptions(false);
    ms.loadModule('captions');
    ms.unloadModule('captions');
    ms.setOption('captions', 'reload', true);
    // Loading a YouTube link delegates to loadVideoById
    ms.loadMedia('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 15);

    // Switch to direct file source
    ms.loadMedia('https://files.example/demo.mp4', 10);
    const savedFileOpts = ms.source.opts;
    const otherReads = {
      data: ms.getVideoData(),
      opt: ms.getOption('captions', 'track'),
      vol: ms.getVolume(),
      rate: ms.getPlaybackRate(),
      state: ms.getPlayerState(),
      time: ms.getCurrentTime(),
      isYT: ms.isYouTube(),
      isLive: ms.isLive()
    };
    // YT-only caption module methods are no-ops while non-YT is playing
    ms.loadModule('captions');
    ms.unloadModule('captions');
    ms.setOption('captions', 'track', {});
    ms.setVolume(33);
    ms.mute();
    ms.unMute();
    ms.setCaptions(true);
    ms.setPlaybackRate(1.25);
    ms.playVideo();
    ms.pauseVideo();
    ms.seekTo(20);

    // Switch back to YouTube via loadMedia -> stops old source, shows YT, marks old opts stale
    ms.loadMedia('https://youtu.be/abc12345678', 5);
    // Late error from the replaced source must be dropped because opts.stale is true
    savedFileOpts.onError('late failure after switch', false);

    // Switch to image then back via loadVideoById directly
    ms.loadMedia('https://files.example/pic.jpg', 0);
    const imgIsLive = ms.isLive();
    ms.loadVideoById('xyz98765432', 3);
    assert.strictEqual(env.activeTimerCount(), 0);
    return { ytReads, otherReads, imgIsLive };
  });

  // 2) Pre-existing #media-other container and page without #stage (appends to document.body) + no MediaSources
  await runParity({ existingContainer: true, ytNoIframe: true }, async env => {
    env.ms.loadMedia('https://files.example/clip.mp4', 0);
    env.ms.stopSource();
    return { containerId: env.ms.container.id };
  });

  await runParity({ noStage: true, noMediaSources: true }, async env => {
    env.ms.loadMedia('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 7);
    return { parentTag: env.ms.container.parentNode.tagName };
  });
});

test('parity: direct video files, seeks before/after ready, volume/mute, autoplay refused & click unmute, captions, and destroy', async () => {
  await runParity({}, async env => {
    const { ms } = env;
    ms.setVolume(45);
    ms.mute();
    ms.loadMedia('https://files.example/movie.mp4', 30);
    const v = env.allVideos[0];

    // Before ready: state is UNSTARTED, time is pendingSeek (30), pause/play defer until loadedmetadata
    const before = {
      state: ms.getPlayerState(),
      time: ms.getCurrentTime(),
      vol: v.volume,
      muted: v.muted
    };
    ms.pauseVideo();
    ms.seekTo(120); // updates pendingSeek before ready
    ms.unMute();
    ms.setVolume(-10); // clamp to 0
    ms.setVolume(250); // clamp to 1
    ms.setVolume(60);

    // loadedmetadata fires while wantPaused is true -> pauses, clamps seek to duration (100 < 120)
    v.duration = 100;
    v.readyState = 4;
    v._dispatch('loadedmetadata');
    const afterMeta = {
      state: ms.getPlayerState(),
      time: ms.getCurrentTime(),
      currentTime: v.currentTime,
      paused: v.paused
    };

    // Now play with autoplay blocked -> autoMuted, requestClick, capture listeners added
    v._blockAutoplay = true;
    ms.playVideo();
    await env.flushMicrotasks();
    const afterBlocked = {
      autoMuted: ms.source.autoMuted,
      elMuted: v.muted,
      wantMuted: ms.source.wantMuted
    };

    // While autoMuted, setMuted(true) records wantMuted without changing el.muted; then setMuted(false)
    ms.mute();
    const whileAutoMuted1 = v.muted;
    ms.unMute();
    // Click on document unmutes and restores wantMuted (false)
    env.doc._dispatchDoc('pointerdown', true);
    const afterClickUnmute = {
      autoMuted: ms.source.autoMuted,
      elMuted: v.muted
    };

    // State transitions: BUFFERING (readyState < 3), PLAYING (>= 3), ENDED
    v.readyState = 2;
    const stateBuf = ms.getPlayerState();
    v.readyState = 3;
    const statePlay = ms.getPlayerState();
    v.ended = true;
    const stateEnd = ms.getPlayerState();
    v.ended = false;

    // Captions via textTracks (ignores metadata, picks English over French, disables on setCaptions(false))
    v.textTracks._add({ kind: 'metadata', language: 'en', mode: 'showing' });
    v.textTracks._add({ kind: 'subtitles', language: 'fr', mode: 'disabled' });
    v.textTracks._add({ kind: 'captions', language: 'en-US', mode: 'disabled' });
    const tracksOn = v.textTracks.map(t => t.mode);
    ms.setCaptions(false);
    const tracksOff = v.textTracks.map(t => t.mode);

    // Rate and video element error
    ms.setPlaybackRate(1.5);
    const rate = ms.getPlaybackRate();
    v._dispatch('error');

    // Second file with unknown (Infinity) duration: seeks via progress + seekable range, then durationchange
    ms.loadMedia('https://files.example/streamed.webm', 25);
    const v2 = env.allVideos[1];
    v2.duration = Infinity;
    v2.readyState = 4;
    v2._dispatch('loadedmetadata');
    const infLive = ms.isLive(); // NOT live because it's a file, not hls!
    const timePending = ms.getCurrentTime(); // still 25 (pendingSeek)
    v2.seekable = { length: 1, start: () => 0, end: () => 20 };
    v2._dispatch('progress');
    const timeTooFar = ms.getCurrentTime(); // still 25 because 25 > 20
    v2.seekable = { length: 1, start: () => 0, end: () => 40 };
    v2._dispatch('progress');
    const timeSeeked = { time: ms.getCurrentTime(), currentTime: v2.currentTime };
    v2.duration = 200;
    v2._dispatch('durationchange');

    // Destroy cleans up listeners and element
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return {
      before,
      afterMeta,
      afterBlocked,
      whileAutoMuted1,
      afterClickUnmute,
      stateBuf,
      statePlay,
      stateEnd,
      tracksOn,
      tracksOff,
      rate,
      infLive,
      timePending,
      timeTooFar,
      timeSeeked
    };
  });
});

test('parity: HLS (hls.js, live, subtitles, errors, fallbacks, script dedup/retry) and NoReferrerLoader', async () => {
  // 1) Script failure -> clears cache -> retry succeeds, dedup across two sources, subtitles, errors, live
  await runParity({}, async env => {
    const { ms } = env;
    ms.loadMedia('https://streams.example/first.m3u8', 0);
    // Ask for a second HLS source while first script is still loading -> only 1 <script> tag appended!
    ms.loadMedia('https://streams.example/second.m3u8', 0);
    const scriptsWhilePending = env.scripts.length;

    // First script load fails -> error on current source, cache cleared
    env.scripts[0].onerror();
    await env.flushMicrotasks();

    // Retry appends a fresh script tag; this time load succeeds
    ms.loadMedia('https://streams.example/third.m3u8', 0);
    const scriptsAfterRetry = env.scripts.length;
    env.installHls({ supported: true });
    env.scripts[1].onload();
    await env.flushMicrotasks();

    const h = env.hlsInstances[0];
    // Non-fatal error ignored; fatal error reported
    h._emit('hlsError', { fatal: false });
    h._emit('hlsError', { fatal: true });
    // Live detected via LEVEL_LOADED
    const liveBefore = ms.isLive();
    h._emit('hlsLevelLoaded', { details: { live: true } });
    const liveAfter = ms.isLive();
    // Seek & setRate ignored on live stream
    ms.seekTo(50);
    ms.setPlaybackRate(1.5);
    // Subtitle tracks updated (French + English -> picks English index 1; captions off -> -1 + hides showing textTrack)
    const v = env.allVideos[env.allVideos.length - 1];
    v.textTracks._add({ kind: 'subtitles', language: 'en', mode: 'showing' });
    h.subtitleTracks = [{ lang: 'fr' }, { lang: 'en-GB' }];
    h._emit('hlsSubtitleTracksUpdated');
    const subOn = { display: h.subtitleDisplay, track: h.subtitleTrack };
    ms.setCaptions(false);
    const subOff = { display: h.subtitleDisplay, track: h.subtitleTrack, elTrackMode: v.textTracks[0].mode };

    // Unsupported Hls falls back to native el.src + Infinity duration marks live
    env.installHls({ supported: false });
    ms.loadMedia('https://streams.example/safari.m3u8', 0);
    await env.flushMicrotasks();
    const safariEl = env.allVideos[env.allVideos.length - 1];
    safariEl.duration = Infinity;
    safariEl._dispatch('loadedmetadata');
    const safariLive = ms.isLive();

    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { scriptsWhilePending, scriptsAfterRetry, liveBefore, liveAfter, subOn, subOff, safariLive };
  });

  // 2) Script load failure with Apple HLS native support falls back to el.src instead of erroring
  await runParity({ canPlayAppleHls: 'maybe' }, async env => {
    env.ms.loadMedia('https://streams.example/ios.m3u8', 0);
    env.scripts[0].onerror();
    await env.flushMicrotasks();
    const src = env.allVideos[0].src;
    env.ms.stopSource();
    return { src };
  });

  // 3) NoReferrerLoader via NASA+ /api/stream with noReferrer: true (text + Range, arraybuffer, HTTP error, network error, timeout, abort)
  await runParity({}, async env => {
    const fetchQueue = [];
    env.setFetchHandler((url, init) => {
      if (url.startsWith('/api/stream?')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ url: 'https://nasa.example/stream.m3u8', noReferrer: true, live: false })
        });
      }
      const next = fetchQueue.shift();
      return next(url, init);
    });
    env.ms.loadMedia('https://plus.nasa.gov/video/artemis-launch/', 0);
    await env.flushMicrotasks();
    env.installHls({ supported: true });
    env.scripts[0].onload();
    await env.flushMicrotasks();

    const Loader = env.hlsInstances[0].loaderClass;
    const results = [];
    const makeCbs = label => ({
      onSuccess: (res, stats, ctx) => results.push([label, 'success', res.code, res.url, typeof res.data === 'string' ? res.data : `AB:${res.data.byteLength}`, stats.loaded, stats.total, ctx.url]),
      onError: (err, ctx, net, stats) => results.push([label, 'error', err.code, err.text, !!net, stats.aborted]),
      onTimeout: (stats, ctx) => results.push([label, 'timeout', stats.aborted, ctx.url])
    });

    // a) text success with Range header (rangeStart omitted -> 0, rangeEnd 100 -> bytes=0-99)
    fetchQueue.push(() => Promise.resolve({ ok: true, status: 200, statusText: 'OK', url: 'https://nasa.example/a.m3u8', text: () => Promise.resolve('#EXTM3U') }));
    const l1 = new Loader();
    l1.load({ url: 'https://nasa.example/a.m3u8', rangeEnd: 100 }, { timeout: 5000 }, makeCbs('text'));
    await env.flushMicrotasks();

    // b) arraybuffer success with explicit rangeStart=10, rangeEnd=20 -> bytes=10-19
    fetchQueue.push(() => Promise.resolve({ ok: true, status: 206, statusText: 'Partial', url: 'https://nasa.example/seg.ts', arrayBuffer: () => Promise.resolve(new ArrayBuffer(10)) }));
    const l2 = new Loader();
    l2.load({ url: 'https://nasa.example/seg.ts', rangeStart: 10, rangeEnd: 20, responseType: 'arraybuffer' }, {}, makeCbs('ab'));
    await env.flushMicrotasks();

    // c) HTTP 403 error
    fetchQueue.push(() => Promise.resolve({ ok: false, status: 403, statusText: 'Forbidden', url: 'https://nasa.example/403' }));
    const l3 = new Loader();
    l3.load({ url: 'https://nasa.example/403' }, null, makeCbs('http403'));
    await env.flushMicrotasks();

    // d) Network rejection
    fetchQueue.push(() => Promise.reject(new Error('network down')));
    const l4 = new Loader();
    l4.load({ url: 'https://nasa.example/neterr' }, null, makeCbs('neterr'));
    await env.flushMicrotasks();

    // e) Timeout at custom 5000ms (check boundary: 4999ms not timed out, 5000ms fires onTimeout & ignores late rejection)
    const d5 = deferred();
    fetchQueue.push(() => d5.promise);
    const l5 = new Loader();
    l5.load({ url: 'https://nasa.example/slow' }, { timeout: 5000 }, makeCbs('timeout5s'));
    await env.tick(4999);
    const before5s = results.length;
    await env.tick(1);
    d5.reject(new Error('aborted after timeout'));
    await env.flushMicrotasks();

    // f) Default 20000ms timeout
    const d6 = deferred();
    fetchQueue.push(() => d6.promise);
    const l6 = new Loader();
    l6.load({ url: 'https://nasa.example/slow20' }, {}, makeCbs('timeout20s'));
    await env.tick(19999);
    const before20s = results.length;
    await env.tick(1);
    await env.flushMicrotasks();

    // g) abort() / destroy() mid-flight before headers and while reading body
    const d7 = deferred();
    fetchQueue.push(() => d7.promise);
    const l7 = new Loader();
    l7.load({ url: 'https://nasa.example/abort1' }, { timeout: 5000 }, makeCbs('abort1'));
    l7.destroy();
    d7.resolve({ ok: true, status: 200, statusText: 'OK', url: 'https://nasa.example/abort1', text: () => Promise.resolve('late') });
    await env.tick(6000);

    const bodyDef = deferred();
    fetchQueue.push(() => Promise.resolve({ ok: true, status: 200, statusText: 'OK', url: 'https://nasa.example/abort2', text: () => bodyDef.promise }));
    const l8 = new Loader();
    l8.load({ url: 'https://nasa.example/abort2' }, { timeout: 5000 }, makeCbs('abort2'));
    await env.flushMicrotasks();
    l8.abort();
    bodyDef.resolve('late-body');
    await env.tick(6000);

    env.ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { results, before5s, before20s, l1Stats: l1.stats, l2Stats: l2.stats, l7Aborted: l7.stats.aborted };
  });
});

test('parity: MPEG-TS (live rtspt & VOD .ts) and DASH (live, captions, code 33, DRM, dedup, unsupported)', async () => {
  await runParity({}, async env => {
    const { ms } = env;
    // 1) Live VRCDN rtspt:// -> rewritten to https://.../live/show.live.ts with live stash options
    ms.loadMedia('rtspt://stream.vrcdn.live/live/show', 0);
    env.installMpegts({ supported: true });
    env.scripts[0].onload();
    await env.flushMicrotasks();
    const liveTs = ms.isLive();
    env.mpegtsInstances[0]._emit('mpegtsError');

    // 2) Non-live .ts uses lazyLoad: true
    ms.loadMedia('https://files.example/recording.ts', 0);
    await env.flushMicrotasks();
    const vodTs = ms.isLive();

    // 3) Unsupported mpegts
    env.installMpegts({ supported: false });
    ms.loadMedia('https://files.example/recording2.ts', 0);
    await env.flushMicrotasks();

    // 4) DASH dynamic live stream, captions, code 33 warning, DRM error (code 105), duplicate error ignored
    ms.loadMedia('https://streams.example/live.mpd', 0);
    env.installDash({ supported: true, dynamic: true, tracks: [{ lang: 'es' }, { language: 'en-US' }], resetThrows: true });
    env.scripts[1].onload();
    await env.flushMicrotasks();
    const d1 = env.dashInstances[0];
    d1._emit('streamInitialized');
    const dashLive = ms.isLive();
    d1._emit('textTracksAdded');
    ms.setCaptions(false);
    ms.setCaptions(true);
    // Code 33 caption parse warning does NOT fail playback or set dashFailed
    d1._emit('error', { error: { code: 33, message: 'bad vtt' } });
    // Code 105 triggers DRM message and sets dashFailed
    d1._emit('error', { error: { code: 105, message: 'key error' } });
    // Duplicate error ignored
    d1._emit('error', { error: { code: 500, message: 'second failure' } });

    // 5) DASH non-DRM error (code 120 is outside <120 DRM range) + DRM via message regex ("license")
    ms.loadMedia('https://streams.example/vod1.mpd', 0);
    await env.flushMicrotasks();
    env.dashInstances[1]._emit('error', { error: { code: 120, message: 'network down' } });

    ms.loadMedia('https://streams.example/vod2.mpd', 0);
    await env.flushMicrotasks();
    env.dashInstances[2]._emit('error', { error: { code: 27, message: 'No license server' } });

    // 6) Unsupported DASH
    env.installDash({ supported: false });
    ms.loadMedia('https://streams.example/vod3.mpd', 0);
    await env.flushMicrotasks();

    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { liveTs, vodTs, dashLive };
  });

  // Script load failures for mpegts and dash (and destroyed before script loads)
  await runParity({}, async env => {
    env.ms.loadMedia('https://files.example/a.ts', 0);
    env.scripts[0].onerror();
    await env.flushMicrotasks();

    env.ms.loadMedia('https://streams.example/a.mpd', 0);
    env.ms.stopSource(); // destroyed while dash script is loading
    env.scripts[1].onerror();
    await env.flushMicrotasks();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

test('parity: Internet Archive /api/rating checks and server streams (/api/stream + Tubi deviceStream)', async () => {
  // 1) Archive rating outcomes: mature false, mature true, allowMature bypass, HTTP error, non-boolean, invalid JSON, 15s timeout, destroyed mid-flight
  await runParity({}, async env => {
    const { ms } = env;
    let nextResp;
    env.setFetchHandler(() => nextResp());

    // a) mature: false -> plays file
    nextResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ mature: false }) });
    ms.loadMedia('https://archive.org/download/public_film/film.mp4', 0);
    await env.flushMicrotasks();
    const safeSrc = env.allVideos[0].src;

    // b) mature: true -> refuseMature notice + onError
    nextResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ mature: true }) });
    ms.loadMedia('https://archive.org/download/adult_film/film.mp4', 0);
    await env.flushMicrotasks();
    const adultSrc = env.allVideos[1].src;
    // Calling refuseMature a second time is a no-op
    ms.source.refuseMature(ms.source.opts);

    // c) HTTP error with body.error
    nextResp = () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: 'Archive busy' }) });
    ms.loadMedia('https://archive.org/download/err1/film.mp4', 0);
    await env.flushMicrotasks();

    // d) HTTP 200 with non-boolean mature -> default unrated message
    nextResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ mature: 'maybe' }) });
    ms.loadMedia('https://archive.org/download/err2/film.mp4', 0);
    await env.flushMicrotasks();

    // e) invalid JSON -> default unrated message
    nextResp = () => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError('bad json')) });
    ms.loadMedia('https://archive.org/download/err3/film.mp4', 0);
    await env.flushMicrotasks();

    // f) 15000ms timeout boundary (14999ms still pending, 15000ms aborts & reports unrated)
    let abortSignal = null;
    nextResp = () => new Promise((res, rej) => {
      // Wait for abort signal on the fetch record via setTimeout/abort
    });
    env.setFetchHandler((url, init) => {
      abortSignal = init.signal;
      return new Promise((res, rej) => {
        init.signal.addEventListener('abort', () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          rej(e);
        });
      });
    });
    ms.loadMedia('https://archive.org/download/slow_film/film.mp4', 0);
    await env.tick(14999);
    const abortedAt14999 = abortSignal.aborted;
    await env.tick(1);
    const abortedAt15000 = abortSignal.aborted;

    // g) Destroyed while rating fetch is still pending -> late resolution ignored & timer cleared
    const lateDef = deferred();
    env.setFetchHandler(() => lateDef.promise);
    ms.loadMedia('https://archive.org/download/replaced_film/film.mp4', 0);
    ms.stopSource();
    lateDef.resolve({ ok: true, json: () => Promise.resolve({ mature: true }) });
    await env.flushMicrotasks();

    // h) allowMature() true skips /api/rating completely
    env.setAllowMature(true);
    ms.loadMedia('https://archive.org/download/allowed_adult/film.mp4', 0);
    await env.flushMicrotasks();
    const allowedSrc = env.allVideos[env.allVideos.length - 1].src;

    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { safeSrc, adultSrc, abortedAt14999, abortedAt15000, allowedSrc };
  });

  // 2) Server streams (/api/stream) & Tubi deviceStream (direct safe, direct mature refused/allowed, fallback on null/reject, server mature default, radio mpegts & error)
  await runParity(
    () => {
      let devResult;
      return {
        deviceStream: () => devResult(),
        _setDev: fn => { devResult = fn; }
      };
    },
    async env => {
      const { ms } = env;
      let devFn = () => Promise.resolve(null);
      env.msOpts.deviceStream = link => devFn(link);

      let streamResp = () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
      env.setFetchHandler(() => streamResp());
      env.installHls({ supported: true });
      env.installMpegts({ supported: true });

      // a) Tubi deviceStream returns safe URL -> plays HLS without calling /api/stream
      devFn = () => Promise.resolve({ url: 'https://tubi-cdn.example/safe.m3u8', mature: false });
      ms.loadMedia('https://tubitv.com/movies/123456', 0);
      await env.flushMicrotasks();
      env.scripts[0].onload();
      await env.flushMicrotasks();

      // b) Tubi deviceStream returns mature URL while !allowMature -> refused
      devFn = () => Promise.resolve({ url: 'https://tubi-cdn.example/adult.m3u8', mature: true });
      ms.loadMedia('https://tubitv.com/movies/234567', 0);
      await env.flushMicrotasks();

      // c) Tubi deviceStream rejects -> falls back to /api/stream; server omits `mature` (treated as mature !== false) -> refused!
      devFn = () => Promise.reject(new Error('device failed'));
      streamResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ url: 'https://tubi-srv.example/unrated.m3u8' }) });
      ms.loadMedia('https://tubitv.com/movies/345678', 0);
      await env.flushMicrotasks();

      // d) Tubi deviceStream returns null -> falls back to /api/stream with mature: false -> plays!
      devFn = () => Promise.resolve(null);
      streamResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ url: 'https://tubi-srv.example/pg.m3u8', mature: false, live: true }) });
      ms.loadMedia('https://tubitv.com/movies/456789', 0);
      await env.flushMicrotasks();
      const tubiLive = ms.isLive();

      // e) Radio server stream returns audio: true -> plays as file
      streamResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ url: 'https://radio.example/stream.mp3', audio: true }) });
      ms.loadMedia('https://somafm.com/groovesalad/', 0, { title: 'Groove Salad' });
      await env.flushMicrotasks();

      // f) Radio server stream returns type: 'mpegts' -> plays via mpegts.js
      streamResp = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ url: 'https://radio.example/live.ts', type: 'mpegts', live: true }) });
      ms.loadMedia('https://www.radiomontecarlo.net/radio-onair/', 0, { title: 'RMC' });
      await env.flushMicrotasks();
      env.scripts[1].onload();
      await env.flushMicrotasks();

      // g) Radio server stream failure updates radioCard to failed state
      streamResp = () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: 'Station offline' }) });
      ms.loadMedia('https://www.rcast.net/dir/12345/chill', 0, { title: 'Chill FM' });
      await env.flushMicrotasks();
      const failedCardSub = ms.source.radioCard.sub.textContent;

      // h) Destroyed during deviceStream and during /api/stream ignores late answers
      const dDev = deferred();
      devFn = () => dDev.promise;
      ms.loadMedia('https://tubitv.com/movies/999999', 0);
      ms.stopSource();
      dDev.resolve({ url: 'https://tubi-cdn.example/late.m3u8', mature: false });
      await env.flushMicrotasks();

      const dSrv = deferred();
      streamResp = () => dSrv.promise;
      ms.loadMedia('https://plus.nasa.gov/video/late-video/', 0);
      ms.stopSource();
      dSrv.reject(new Error('late stream err'));
      await env.flushMicrotasks();

      assert.strictEqual(env.activeTimerCount(), 0);
      return { tubiLive, failedCardSub };
    }
  );
});

test('parity: RadioCard sites, Spoon Radio, thumbnail, style dedup, now-playing songs, and media states', async () => {
  await runParity({}, async env => {
    const { ms } = env;
    env.setFetchHandler(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ url: 'https://audio.example/s.mp3', audio: true }) }));

    // Set NOW_PLAYING BEFORE the station loads
    const somaLink = 'https://somafm.com/groovesalad/';
    ms.setNowPlaying(somaLink, '  Boards of Canada - Roygbiv  ');

    // Load SomaFM with "(radio)" suffix and https thumbnail
    ms.loadMedia(somaLink, 0, { title: 'Groove Salad (radio)', thumbnail: 'https://img.example/soma.png' });
    await env.flushMicrotasks();
    const v1 = env.allVideos[0];
    const card1 = ms.source.radioCard;
    const states = [];
    const snapCard = label => states.push([label, card1.sub.textContent, card1.bars.classList.contains('on'), card1.song.textContent, card1.song.style.display]);

    snapCard('initial');
    // playing event with readyState 2 -> NOT playing yet (needs >= 3)
    v1.paused = false;
    v1.readyState = 2;
    v1._dispatch('playing');
    snapCard('rs2');
    // readyState 3 -> Live radio + bars on
    v1.readyState = 3;
    v1._dispatch('canplay');
    snapCard('rs3');
    // paused with readyState 2 -> Paused
    v1.paused = true;
    v1.readyState = 2;
    v1._dispatch('pause');
    snapCard('paused');
    // paused with readyState 1 -> Tuning in...
    v1.readyState = 1;
    v1._dispatch('waiting');
    snapCard('waiting');
    // error -> Couldn't play this station
    v1._dispatch('error');
    snapCard('error');

    // Thumbnail error removes the img
    const thumbImg = card1.el.children.find(c => c.tagName === 'IMG');
    thumbImg.onerror();

    // Update now playing to empty, then another station's link (hides song on current)
    ms.setNowPlaying(somaLink, '');
    snapCard('cleared');
    ms.setNowPlaying('https://other.example/station#radio', 'Wrong Station Song');
    snapCard('mismatch');

    // Test every radio directory site name, Spoon Radio regex, and hostname fallback + style tag dedup
    const siteChecks = [];
    const stations = [
      ['https://yp.shoutcast.com/sbin/tunein-station.pls?id=123', { title: '' }],
      ['https://www.radio-browser.info/history/12345678-1234-1234-1234-123456789abc', { title: 'RB' }],
      ['https://www.internet-radio.com/station/jazz/', { title: 'Jazz', thumbnail: 'http://insecure.example/x.png' }],
      ['https://www.rcast.net/dir/42/rock', { title: 'Rock' }],
      ['https://www.radiomontecarlo.net/web-radio/hits/', { title: 'Hits' }],
      ['https://ondacast.com/station/latin', { title: 'Latin' }],
      ['https://spoonradiorock.ice.infomaniak.ch/stream.mp3#radio', { title: 'Spoon' }],
      ['https://www.customradio.org/live.pls', { title: 'Custom' }]
    ];
    for (const [link, item] of stations) {
      ms.loadMedia(link, 0, item);
      await env.flushMicrotasks();
      siteChecks.push([link, ms.source.radioCard.site, ms.source.radioCard.sub.textContent]);
    }
    const styleTagsCount = env.doc.head.children.filter(c => c.id === 'fvp-radio-style').length;
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { states, siteChecks, styleTagsCount };
  });
});

test('parity: TwitchSource (shared embed reuse, repoint, reload, visibility, unmute, click, pause/seek/offline) and TwitchClipSource', async () => {
  // 1) Full TwitchSource lifecycle with #stage-flat, ancestorOrigins, visibility diagnostics, reload, click, unmute, reuse, and TwitchClipSource
  await runParity(
    {
      stageFlat: true,
      hostname: 'app.example',
      ancestorOrigins: ['https://world.example', 'https://app.example', 'bad-url'],
      stageTransform: 'scale(0.5)',
      dpr: 2,
      elementFromPoint: (x, y, doc) => (x < 10 ? { id: 'overlay-bar', tagName: 'DIV' } : null)
    },
    async env => {
      const { ms } = env;
      // Load live Twitch channel
      ms.setVolume(70);
      ms.loadMedia('https://www.twitch.tv/shroud', 0);
      env.installTwitch();
      env.scripts[0].onload();
      await env.flushMicrotasks();

      const p = env.twitchPlayers[0];
      // Simulate hidden parent element for twitchVisibility
      env.doc.getElementById('stage-flat')._computedStyle = { opacity: '0.8' };

      // 6000ms passes without playing -> logs visibility + IntersectionObserver + reloads iframe, schedules 10000ms check
      await env.tick(5999);
      const reloadedBefore6s = !!ms.source.reloaded;
      await env.tick(1);
      const reloadedAt6s = !!ms.source.reloaded;
      const iframeSrcAfterReload = p.iframe.src;
      const stateWhileKick = ms.getPlayerState(); // BUFFERING while kick active

      // 10000ms passes still not playing -> click #1 + schedules 3000ms; 3000ms later -> click #2; 3000ms later -> stops clicking
      await env.tick(10000);
      await env.tick(3000);
      await env.tick(3000);
      const clicksAfterMax = ms.source.clicks;

      // Now Twitch sends READY, PLAYING (still muted -> ensurePlaying on play triggers unmute loop), OFFLINE, ONLINE
      p._emit('ready');
      p._paused = false;
      p._muted = true;
      p._emit('playing');
      // Unmute manually via pause -> play to test unmute retry loop (up to 3 checks at 2500ms)
      ms.pauseVideo();
      p._emit('pause');
      const statePaused = ms.getPlayerState();
      ms.playVideo(); // resets reloaded = false, schedules 1500ms
      p._paused = false;
      p._muted = true; // simulate browser keeping it muted despite setMuted(false)
      p.setMuted = function (m) { env.win._muteAttempts = (env.win._muteAttempts || 0) + 1; }; // keep _muted = true
      p._emit('playing');
      await env.tick(1500); // unmute #1 -> schedules 2500ms
      await env.tick(2500); // unmute #2 -> schedules 2500ms
      await env.tick(2500); // unmute #3 -> schedules 2500ms
      await env.tick(2500); // unmute #4 (> 3, stops re-checking)
      const unmutedCount = ms.source.unmuted;

      // Offline notice (live only) then online
      p._emit('offline');
      const isOffline1 = ms.source.offline;
      p._emit('online');
      const isOffline2 = ms.source.offline;

      // Switch to Twitch VOD -> reuses SAME Twitch.Player via setVideo, applies pendingSeek on PLAYING!
      ms.loadMedia('https://www.twitch.tv/videos/987654321', 3723);
      await env.flushMicrotasks();
      const playerCountAfterReuse = env.twitchPlayers.length; // still 1!
      p._duration = 7200;
      p._currentTime = 0; // |0 - 3723| > 2 -> seeks to 3723
      p._emit('playing');
      env.advanceClock(5000);
      const vodLocalTime = ms.getCurrentTime(); // localTime ~ 3728 since getCurrentTime() <= 1
      p._currentTime = 3730;
      const vodRealTime = ms.getCurrentTime(); // real > 1 -> 3730
      ms.seekTo(4000);
      p._emit('ended');
      const stateEnded = ms.getPlayerState();

      // Load SAME VOD again -> sets seekOnPlay = true and seeks to new start (0)
      ms.loadMedia('https://www.twitch.tv/videos/987654321', 0);
      await env.flushMicrotasks();
      const sameVodSeekOnPlay = ms.source.seekOnPlay;

      // Destroy hides #twitch-embed
      ms.stopSource();
      const hiddenDisplay = env.doc.getElementById('twitch-embed').style.display;

      // TwitchClipSource: iframe src, setMuted same no-op, toggle once shows notice, toggle twice does not repeat
      ms.loadMedia('https://clips.twitch.tv/FunnyClipSlug', 0);
      const clipSrc = env.allIframes[env.allIframes.length - 1].src;
      const clipState = ms.getPlayerState();
      ms.unMute(); // already false -> no-op
      ms.mute(); // true -> shows notice once
      ms.unMute(); // false -> toldMute already true, no second notice
      env.advanceClock(2500);
      const clipTime = ms.getCurrentTime();
      ms.stopSource();

      assert.strictEqual(env.activeTimerCount(), 0);
      return {
        reloadedBefore6s,
        reloadedAt6s,
        iframeSrcAfterReload,
        stateWhileKick,
        clicksAfterMax,
        statePaused,
        unmutedCount,
        isOffline1,
        isOffline2,
        playerCountAfterReuse,
        vodLocalTime,
        vodRealTime,
        stateEnded,
        sameVodSeekOnPlay,
        hiddenDisplay,
        clipSrc,
        clipState,
        clipTime
      };
    }
  );

  // 2) TwitchSource replaced while shared embed is NOT yet ready -> new owner repoints in onReady(); also document.referrer parent + IO throwing + Twitch without Player
  await runParity(
    {
      ancestorOrigins: undefined,
      inIframe: true,
      referrer: 'https://parent-site.example/embed',
      ioConfig: { throwOnConstruct: true }
    },
    async env => {
      const { ms } = env;
      ms.loadMedia('https://www.twitch.tv/firstchan', 0);
      env.installTwitch();
      env.scripts[0].onload();
      await env.flushMicrotasks();
      // Shared embed exists, e.ready is still false. Replace with second channel!
      ms.loadMedia('https://www.twitch.tv/secondchan', 0);
      await env.flushMicrotasks();
      // Now READY fires on the shared embed -> secondchan takes over and repoints!
      env.twitchPlayers[0]._emit('ready');
      // Also trigger reloadIframe to exercise IO throw catch & referrer parent
      env.twitchPlayers[0]._paused = true;
      await env.tick(6000);
      ms.stopSource();
      assert.strictEqual(env.activeTimerCount(), 0);
    }
  );

  await runParity({}, async env => {
    env.ms.loadMedia('https://www.twitch.tv/broken', 0);
    env.installTwitch({ noPlayer: true });
    env.scripts[0].onload();
    await env.flushMicrotasks();
    env.ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

test('parity: VdoNinjaSource, BilibiliSource, VimeoSource, ImageSource, and NoticeSource', async () => {
  // 1) VdoNinjaSource embedLink variations, postMessage volume/mute, 4s click timer & cleanup
  await runParity({}, async env => {
    const { ms } = env;
    ms.setVolume(55);
    ms.mute();
    ms.loadMedia('https://vdo.ninja/?view=cam1#frag', 0);
    const f1 = env.allIframes[env.allIframes.length - 1];
    const stateBeforeLoad = ms.getPlayerState();
    ms.setVolume(80); // before ready: stored, not posted yet
    f1._dispatch('load');
    const stateAfterLoad = ms.getPlayerState();
    ms.setVolume(40);
    ms.unMute();
    await env.tick(3999);
    await env.tick(1); // 4000ms requestClick fires
    env.advanceClock(3000);
    const t1 = ms.getCurrentTime();

    // Link already having nocontrols & clean -> neither appended again
    ms.loadMedia('https://vdo.ninja/?view=cam2&nocontrols&clean=1', 0);
    const f2 = env.allIframes[env.allIframes.length - 1];
    f2._dispatch('load');
    // Destroy BEFORE 4000ms cancels click timer
    ms.stopSource();
    await env.tick(5000);
    assert.strictEqual(env.activeTimerCount(), 0);
    return { stateBeforeLoad, stateAfterLoad, t1, src1: f1.src, src2: f2.src };
  });

  // 2) BilibiliSource: refused without allowMature, allowed with allowMature; BV & av ids, pause/play/seek 1.5s threshold, volume 0/mute reload, mobile vs Domono cover
  for (const ua of [
    'Mozilla/5.0 Desktop Chrome/120',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    'Mozilla/5.0 (Android) AppleWebKit/537.36 Mobile Domono/1.0'
  ]) {
    await runParity({ userAgent: ua, allowMature: false }, async env => {
      const { ms } = env;
      // Refused when allowMature is false
      ms.loadMedia('https://www.bilibili.com/video/BV1xx411c7mD/?p=2', 12.34, {
        thumbnail: 'https://i0.hdslb.com/cover.jpg@320w_200h.jpg'
      });
      const refusedState = ms.getPlayerState();

      // Allowed when allowMature is true
      env.setAllowMature(true);
      ms.setVolume(80);
      ms.loadMedia('https://www.bilibili.com/video/BV1xx411c7mD/?p=2', 12.34, {
        thumbnail: 'https://i0.hdslb.com/cover.jpg@320w_200h.jpg'
      });
      const hasCover = !!ms.source.cover.parentNode;
      env.advanceClock(2000);
      const tRunning = ms.getCurrentTime(); // ~14.34
      // Small seek (< 1.5s) while playing is ignored
      ms.seekTo(15.0);
      const framesAfterSmallSeek = env.allIframes.length;
      // Larger seek (>= 1.5s) while playing reloads embed
      ms.seekTo(30.0);
      const framesAfterBigSeek = env.allIframes.length;
      // Pause removes frame and freezes time; small 0.25s seek while paused updates start time
      ms.pauseVideo();
      const statePaused = ms.getPlayerState();
      ms.seekTo(30.25);
      env.advanceClock(5000);
      const tPaused = ms.getCurrentTime(); // stays 30.25
      ms.playVideo();
      const stateResumed = ms.getPlayerState();
      // Volume 0 mutes & reloads; setMuted(true) when already volume 0 does NOT reload; setVolume(50) while muted does NOT reload; unMute reloads!
      ms.setVolume(0);
      const fAfterVol0 = env.allIframes.length;
      ms.mute();
      const fAfterMuteWhileVol0 = env.allIframes.length;
      ms.setVolume(50);
      const fAfterVol50WhileMuted = env.allIframes.length;
      ms.unMute();
      const fAfterUnmute = env.allIframes.length;

      // av id link
      ms.loadMedia('https://www.bilibili.com/video/av170001/', 0);
      const avSrc = env.allIframes[env.allIframes.length - 1].src;

      ms.stopSource();
      assert.strictEqual(env.activeTimerCount(), 0);
      return {
        ua,
        refusedState,
        hasCover,
        tRunning,
        framesAfterSmallSeek,
        framesAfterBigSeek,
        statePaused,
        tPaused,
        stateResumed,
        fAfterVol0,
        fAfterMuteWhileVol0,
        fAfterVol50WhileMuted,
        fAfterUnmute,
        avSrc
      };
    });
  }

  // 3) VimeoSource: hash, loaded, timeupdate, playing/pause/ended, setRate ok & rejected, captions, error, destroy
  await runParity({}, async env => {
    const { ms } = env;
    ms.setVolume(60);
    ms.loadMedia('https://vimeo.com/123456789/abcdef12', 15);
    env.installVimeo({ duration: 300, textTracks: [{ language: 'de', kind: 'subtitles' }, { language: 'en', kind: 'captions' }] });
    env.scripts[0].onload();
    await env.flushMicrotasks();

    const vp = env.vimeoPlayers[0];
    const stateBefore = ms.getPlayerState();
    vp._emit('loaded');
    await env.flushMicrotasks();
    vp._emit('playing');
    vp._emit('timeupdate', { seconds: 20 });
    ms.setPlaybackRate(1.5);
    await env.flushMicrotasks();
    env.advanceClock(2000);
    const tAt15 = ms.getCurrentTime(); // 20 + 2 * 1.5 = 23

    // Reject next rate change -> sets noRate = true and ignores further rate changes
    vp.rateRejects = true;
    ms.setPlaybackRate(2.0);
    await env.flushMicrotasks();
    ms.setPlaybackRate(1.0); // ignored because noRate is true
    const rateKept = ms.getPlaybackRate();

    ms.setCaptions(false);
    await env.flushMicrotasks();
    ms.setCaptions(true);
    await env.flushMicrotasks();
    ms.seekTo(50);
    vp._emit('pause');
    const statePaused = ms.getPlayerState();
    vp._emit('ended');
    const stateEnded = ms.getPlayerState();
    vp._emit('error', { message: 'Private video' });
    vp._emit('error', {});

    // Destroy cleans up Vimeo player
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { stateBefore, tAt15, rateKept, statePaused, stateEnded };
  });

  // 4) ImageSource and NoticeSource (untrusted link refused)
  await runParity({ allowUntrusted: true }, async env => {
    const { ms } = env;
    ms.loadMedia('https://pics.example/photo.webp', 0);
    const img = env.allImgs[0];
    const stateBefore = ms.getPlayerState();
    img._dispatch('load');
    const stateAfter = ms.getPlayerState();
    img._dispatch('error');
    ms.stopSource();
    // Late error after destroy ignored
    img._dispatch('error');

    // Untrusted link refused with NoticeSource
    env.setAllowUntrusted(false);
    ms.loadMedia('https://files.example/untrusted.mp4', 0);
    const noticeState = ms.getPlayerState();
    const noticeTime = ms.getCurrentTime();
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { stateBefore, stateAfter, noticeState, noticeTime };
  });
});

test('parity: SdqSource lifecycle, consume/resume, producerClosed rejoin, retries, timeouts, autoplay, and cleanup', async () => {
  // 1) Full happy path + producerClosed rejoin (cancelled by newProducer, then fired after 3000ms) + 10s poll + autoplay refused + destroy
  await runParity({}, async env => {
    const { ms } = env;
    let videoAvailable = true;
    let audioAvailable = true;
    let nextConsumerId = 1;
    env.installSdq({
      emitHandler(sock, type, data, cb) {
        if (type === 'connectRoom') return cb(null, { ok: true });
        if (type === 'getRouterRtpCapabilities') return cb(null, { codecs: ['vp8'] });
        if (type === 'createConsumerTransport') return cb(null, { id: 'tr-1' });
        if (type === 'connectConsumerTransport') return cb(null, {});
        if (type === 'consume') {
          if (data.kind === 'video' && videoAvailable) {
            return cb(null, { id: `v${nextConsumerId++}`, producerId: 'pv1', kind: 'video', rtpParameters: {} });
          }
          if (data.kind === 'audio' && audioAvailable) {
            return cb(null, { id: `a${nextConsumerId++}`, producerId: 'pa1', kind: 'audio', rtpParameters: {} });
          }
          return cb(null, {});
        }
        if (type === 'resume') return cb(null, {});
      }
    });

    ms.loadMedia('https://screen.sdq.st:8443/?room=myroom', 0);
    const sdqVideo = env.allVideos[0];
    sdqVideo._blockAutoplay = true;
    const stateConnecting = ms.getPlayerState(); // BUFFERING

    // Load both scripts (mediasoup-client & socket.io)
    env.scripts[0].onload();
    env.scripts[1].onload();
    await env.flushMicrotasks();

    const sock1 = env.sdqSockets[0];
    sock1._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();

    // Trigger transport 'connect' callback
    const tr1 = env.sdqTransports[0];
    let connectDone = 0;
    tr1._emit('connect', { dtlsParameters: { role: 'client' } }, () => { connectDone++; }, () => {});
    await env.flushMicrotasks();

    const stateReady = ms.getPlayerState(); // PLAYING
    const noteWithVideo = ms.source.note.style.display; // 'none'
    const autoMutedAfterStart = ms.source.autoMuted;
    env.doc._dispatchDoc('click', true); // unmutes

    // Close audio, then close video -> schedules 3000ms rejoin; newProducer at 2000ms cancels rejoin!
    audioAvailable = false;
    videoAvailable = false;
    sock1._emit('producerClosed', { kind: 'audio' });
    sock1._emit('producerClosed', { kind: 'video' });
    const noteWaiting = ms.source.note.textContent;
    await env.tick(2000);
    videoAvailable = true;
    sock1._emit('newProducer', { kind: 'video' });
    await env.flushMicrotasks();
    await env.tick(2000); // would have triggered rejoin at 3000ms if not cancelled!
    const socketsAfterCancelledRejoin = env.sdqSockets.length; // still 1

    // Close video again and let 3000ms rejoin fire -> retries in 5000ms -> new socket!
    videoAvailable = false;
    sock1._emit('producerClosed', { kind: 'video' });
    await env.tick(2999);
    const socketsBefore3000 = env.sdqSockets.length;
    await env.tick(1); // 3000ms -> retry() -> schedules 5000ms connect
    await env.tick(4999);
    const socketsBefore5000 = env.sdqSockets.length;
    await env.tick(1); // 5000ms -> connect() creates sock2!
    const socketsAfterRejoin = env.sdqSockets.length;

    // Pause / play / state
    ms.pauseVideo();
    const statePaused = ms.getPlayerState();
    ms.playVideo();

    // Destroy cleans up socket, transport, poll, retry, listeners
    ms.stopSource();
    await env.tick(20000);
    assert.strictEqual(env.activeTimerCount(), 0);
    return {
      stateConnecting,
      connectDone,
      stateReady,
      noteWithVideo,
      autoMutedAfterStart,
      noteWaiting,
      socketsAfterCancelledRejoin,
      socketsBefore3000,
      socketsBefore5000,
      socketsAfterRejoin,
      statePaused
    };
  });

  // 2) SDQ errors & retries: ROOM_GONE saidWaiting dedup, welcome 15s timeout, producerClosed during busy consume, disconnect & transport failed
  await runParity({}, async env => {
    const { ms } = env;
    let attempt = 0;
    let consumeDeferred = null;
    env.installSdq({
      emitHandler(sock, type, data, cb) {
        if (type === 'connectRoom') {
          if (attempt === 1) return cb(new Error('Room does not exist'));
          if (attempt === 2) return cb(new Error('Room does not exist')); // second ROOM_GONE: saidWaiting suppresses duplicate log
          return cb(null, {});
        }
        if (type === 'getRouterRtpCapabilities') return cb(null, {});
        if (type === 'createConsumerTransport') return cb(null, { id: 'tr' });
        if (type === 'consume') {
          if (data.kind === 'video') return cb(null, { id: 'v1', producerId: 'p1', kind: 'video', rtpParameters: {} });
          return cb(null, {});
        }
        if (type === 'resume') return cb(null, {});
      },
      consumeHandler(tr, p) {
        consumeDeferred = deferred();
        return consumeDeferred.promise;
      }
    });

    ms.loadMedia('https://screen.sdq.st:8443/?room=emptyroom', 0);
    env.scripts[0].onload();
    env.scripts[1].onload();
    await env.flushMicrotasks();

    // Attempt 0: welcome never arrives -> 15000ms timeout -> retries after 5000ms
    await env.tick(15000);
    attempt = 1;
    await env.tick(5000);

    // Attempt 1: welcome arrives -> connectRoom returns "Room does not exist" -> logs waiting once -> retries in 5s
    env.sdqSockets[1]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    attempt = 2;
    await env.tick(5000);

    // Attempt 2: ROOM_GONE again -> saidWaiting is already true, no duplicate waiting log -> retries in 5s
    env.sdqSockets[2]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    attempt = 3;
    await env.tick(5000);

    // Attempt 3: succeeds, consume('video') starts -> producerClosed arrives while busy -> drops consumer on resolve!
    env.sdqSockets[3]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    env.sdqSockets[3]._emit('producerClosed', { kind: 'video' });
    consumeDeferred.resolve({
      track: { id: 'dropped-track' },
      close() { env.win._droppedClosed = (env.win._droppedClosed || 0) + 1; }
    });
    await env.flushMicrotasks();

    // Transport enters 'failed' -> triggers retry
    env.sdqTransports[0]._emit('connectionstatechange', 'failed');
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { droppedClosed: env.win._droppedClosed || 0, socketCount: env.sdqSockets.length };
  });
});

test('parity: fullscreen exit listeners (standard, webkit, no-op, and error swallowed)', async () => {
  await runParity({}, async env => {
    // No fullscreen element -> no-op
    env.doc._dispatchDoc('fullscreenchange', false);
    env.doc._dispatchDoc('webkitfullscreenchange', false);

    // Standard fullscreenElement -> calls exitFullscreen with document as `this`
    env.doc.fullscreenElement = env.doc.body;
    env.doc._dispatchDoc('fullscreenchange', false);

    // Webkit fullscreenElement -> calls exitFullscreen (standard preferred when present)
    env.doc.webkitFullscreenElement = env.doc.body;
    env.doc._dispatchDoc('webkitfullscreenchange', false);
    env.doc.webkitFullscreenElement = null;
  });

  // Fallback to webkitExitFullscreen when exitFullscreen is absent, and throwing exit is swallowed
  await runParity({ noStdExitFullscreen: true, throwExitFullscreen: true }, async env => {
    env.doc.webkitFullscreenElement = env.doc.body;
    env.doc._dispatchDoc('webkitfullscreenchange', false);
  });
});

test('parity: exact timeout boundaries, limit thresholds, mid-flight destroys, and immediate cleanup', async () => {
  // 1) DASH DRM exact code boundaries (99, 100, 119, 120) with neutral message
  await runParity({}, async env => {
    const { ms } = env;
    env.installDash({ supported: true });
    let first = true;
    for (const code of [99, 100, 119, 120]) {
      ms.loadMedia(`https://streams.example/drm-${code}.mpd`, 0);
      if (first) {
        env.scripts[0].onload();
        first = false;
      }
      await env.flushMicrotasks();
      const d = env.dashInstances[env.dashInstances.length - 1];
      d._emit('error', { error: { code, message: 'generic error' } });
    }
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 2) Internet Archive checkRating: res.json() rejects with AbortError -> reports unrated (not swallowed into {})
  await runParity({}, async env => {
    env.setFetchHandler(() =>
      Promise.resolve({
        ok: true,
        json: () => {
          const e = new Error('body aborted');
          e.name = 'AbortError';
          return Promise.reject(e);
        }
      })
    );
    env.ms.loadMedia('https://archive.org/download/abort_json/film.mp4', 0);
    await env.flushMicrotasks();
    env.ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 3) VdoNinja 4000ms exact boundary (3999ms vs 4000ms) and immediate timer cleanup on destroy()
  await runParity({}, async env => {
    const { ms } = env;
    ms.loadMedia('https://vdo.ninja/?view=b1', 0);
    ms.source.frame._dispatch('load');
    await env.tick(3999);
    const timersAt3999 = env.activeTimerCount();
    await env.tick(1);
    const timersAt4000 = env.activeTimerCount();

    ms.loadMedia('https://vdo.ninja/?view=b2', 0);
    ms.source.frame._dispatch('load');
    const timersWhilePending = env.activeTimerCount();
    ms.stopSource();
    const timersImmediatelyAfterDestroy = env.activeTimerCount();
    assert.strictEqual(timersImmediatelyAfterDestroy, 0);
    return { timersAt3999, timersAt4000, timersWhilePending, timersImmediatelyAfterDestroy };
  });

  // 4) Bilibili exact 1.5s seek threshold: 1.4s ignored, 1.6s reloads
  await runParity({ allowMature: true }, async env => {
    const { ms } = env;
    ms.loadMedia('https://www.bilibili.com/video/BV1xx411c7mD/', 10);
    const f0 = env.allIframes.length;
    ms.seekTo(11.4); // diff 1.4 < 1.5 -> ignored
    const f14 = env.allIframes.length;
    ms.seekTo(11.6); // diff 1.6 >= 1.5 -> reloads
    const f16 = env.allIframes.length;
    ms.stopSource();
    return { f0, f14, f16 };
  });

  // 5) Vimeo: destroyed before script loads (must not construct Vimeo.Player) + non-English caption fallback to tracks[0]
  await runParity({}, async env => {
    const { ms } = env;
    ms.loadMedia('https://vimeo.com/111111', 0);
    ms.stopSource(); // destroyed while vimeo script is pending
    env.installVimeo({ textTracks: [{ language: 'ja', kind: 'subtitles' }] });
    env.scripts[0].onload();
    await env.flushMicrotasks();
    const playersAfterDestroyedLoad = env.vimeoPlayers.length;

    // Second Vimeo source with only non-English caption track -> enables tracks[0]
    ms.loadMedia('https://vimeo.com/222222', 0);
    await env.flushMicrotasks();
    env.vimeoPlayers[0]._emit('loaded');
    await env.flushMicrotasks();
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return { playersAfterDestroyedLoad };
  });

  // 6) Twitch exact boundaries:
  //    - 6000ms reload, 10000ms click #1 (9999 vs 10000), 3000ms click #2 (2999 vs 3000)
  //    - play() resets reloaded = false so pausing and playing triggers a fresh reload
  //    - unmute recheck exact 2500ms boundary (2499 vs 2500)
  //    - onPlaying while wantPaused === true pauses immediately
  //    - VOD seek diff boundary (2.0 ignored vs 2.5 seeks) and real > 1 boundary (1.0 localTime vs 1.5 real)
  //    - step > 8 defensive cap reached via repeated play() while kick is active
  await runParity({ stageFlat: true }, async env => {
    const { ms } = env;
    ms.loadMedia('https://www.twitch.tv/boundarychan', 0);
    env.installTwitch();
    env.scripts[0].onload();
    await env.flushMicrotasks();
    const p = env.twitchPlayers[0];

    await env.tick(6000); // reload #1 -> schedules 10000ms
    await env.tick(9999);
    const clicksAt9999 = ms.source.clicks || 0;
    await env.tick(1);
    const clicksAt10000 = ms.source.clicks || 0;
    await env.tick(2999);
    const clicksAt2999 = ms.source.clicks || 0;
    await env.tick(1);
    const clicksAt3000 = ms.source.clicks || 0;

    // Pause, then play() -> resets reloaded = false -> 1500ms triggers a fresh reload!
    ms.pauseVideo();
    p._emit('pause');
    ms.playVideo();
    await env.tick(1499);
    const reloadedAt1499 = ms.source.reloaded;
    await env.tick(1);
    const reloadedAt1500 = ms.source.reloaded;

    // Now test step > 8 cap: keep calling play() while kick is pending (each resets reloaded=false without resetting step)
    const stepsLogged = [];
    for (let i = 0; i < 10; i++) {
      ms.playVideo();
      await env.tick(10000);
      stepsLogged.push([i, ms.source.step, !!ms.source.kick]);
    }

    // Now test 2500ms unmute recheck exact boundary
    ms.pauseVideo();
    p._emit('pause');
    ms.playVideo();
    p._paused = false;
    p._muted = true;
    const origSetMuted = p.setMuted.bind(p);
    p.setMuted = m => { origSetMuted(m); p._muted = true; }; // stays muted
    p._emit('playing');
    await env.tick(1500); // unmuted = 1, schedules 2500ms
    await env.tick(2499);
    const unmutedAt2499 = ms.source.unmuted;
    await env.tick(1);
    const unmutedAt2500 = ms.source.unmuted;

    // onPlaying while wantPaused === true must call pause()
    ms.pauseVideo();
    p._emit('playing');

    // VOD exact seek diff boundary (2.0 ignored vs 2.5 seeks) and real > 1 boundary (1.0 vs 1.5)
    p.setMuted = origSetMuted;
    p._emit('ready');
    ms.loadMedia('https://www.twitch.tv/videos/555555', 100);
    await env.flushMicrotasks();
    p._currentTime = 98; // |98 - 100| === 2 (not > 2) -> NO seek
    p._emit('playing');
    ms.loadMedia('https://www.twitch.tv/videos/555555', 100);
    await env.flushMicrotasks();
    p._currentTime = 97.5; // |97.5 - 100| === 2.5 (> 2) -> SEEKS to 100
    p._emit('playing');

    p._currentTime = 1.0; // real <= 1 -> uses localTime()
    env.advanceClock(3000);
    const timeAtReal1 = ms.getCurrentTime(); // ~103
    p._currentTime = 1.5; // real > 1 -> returns 1.5
    const timeAtReal15 = ms.getCurrentTime(); // 1.5

    // Verify destroy() clears twitchEmbed.owner so late embed events do not even invoke old source's mine()
    const destroyedTwitch = ms.source;
    let mineCallsAfterDestroy = 0;
    const origMine = destroyedTwitch.mine.bind(destroyedTwitch);
    destroyedTwitch.mine = () => { mineCallsAfterDestroy++; return origMine(); };
    ms.stopSource();
    mineCallsAfterDestroy = 0;
    p._emit('playing');
    assert.strictEqual(env.activeTimerCount(), 0);
    return {
      clicksAt9999,
      clicksAt10000,
      clicksAt2999,
      clicksAt3000,
      reloadedAt1499,
      reloadedAt1500,
      stepsLogged,
      unmutedAt2499,
      unmutedAt2500,
      timeAtReal1,
      timeAtReal15,
      mineCallsAfterDestroy
    };
  });

  // 7) SDQ exact boundaries:
  //    - welcome 15000ms (14999 vs 15000)
  //    - request 15000ms (14999 vs 15000)
  //    - poll 10000ms (9999 vs 10000)
  //    - consume() ROOM_GONE triggers retry()
  //    - destroy() while retryTimer is waiting (with run === null) immediately clears retryTimer
  //    - destroy() while consume('audio') is in flight does NOT start run.poll after resolve
  await runParity({}, async env => {
    const { ms } = env;
    let mode = 'welcomeTimeout';
    let audioConsumeDef = null;
    let consumeCalls = 0;

    env.installSdq({
      emitHandler(sock, type, data, cb) {
        if (type === 'connectRoom') {
          if (mode === 'requestTimeout') return; // never calls cb -> 15000ms timeout
          return cb(null, {});
        }
        if (type === 'getRouterRtpCapabilities') return cb(null, {});
        if (type === 'createConsumerTransport') return cb(null, { id: 'tr' });
        if (type === 'consume') {
          consumeCalls++;
          if (mode === 'consumeRoomGone' && data.kind === 'video') {
            return cb(new Error('Room does not exist'));
          }
          if (mode === 'slowRejoinCancel' && data.kind === 'video') {
            return cb(null, { id: 'vs1', producerId: 'ps1', kind: 'video', rtpParameters: {} });
          }
          if (mode === 'slowVideo' && data.kind === 'video') {
            audioConsumeDef = { cb };
            return;
          }
          if (mode === 'staleDuringAudio' && data.kind === 'audio') {
            audioConsumeDef = { cb };
            return;
          }
          return cb(null, {});
        }
        if (type === 'resume') return cb(null, {});
      }
    });

    // a) welcome 15000ms exact boundary
    ms.loadMedia('https://screen.sdq.st:8443/?room=bounds', 0);
    env.scripts[0].onload();
    env.scripts[1].onload();
    await env.flushMicrotasks();
    await env.tick(14999);
    const sock0ClosedAt14999 = env.sdqSockets[0].closed;
    await env.tick(1); // 15000ms fires retry -> closes sock0 & schedules 5000ms
    const sock0ClosedAt15000 = env.sdqSockets[0].closed;

    // b) request 15000ms exact boundary
    mode = 'requestTimeout';
    await env.tick(5000);
    env.sdqSockets[1]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    await env.tick(14999);
    const sock1ClosedAt14999 = env.sdqSockets[1].closed;
    await env.tick(1); // 15000ms connectRoom timeout -> closes sock1 & schedules 5000ms
    const sock1ClosedAt15000 = env.sdqSockets[1].closed;

    // c) consume() ROOM_GONE triggers retry
    mode = 'consumeRoomGone';
    await env.tick(5000);
    env.sdqSockets[2]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    const noteAfterConsumeRoomGone = ms.source.note.textContent;
    const timersDuringRetryWait = env.activeTimerCount(); // retryTimer waiting while this.run === null

    // Destroy right now while this.run === null and retryTimer is pending -> must immediately clear retryTimer!
    ms.stopSource();
    const timersAfterDestroyDuringRetry = env.activeTimerCount();
    assert.strictEqual(timersAfterDestroyDuringRetry, 0);

    // d) poll 10000ms exact boundary (9999 vs 10000) + newProducer cancels 3000ms rejoin even while consume is slow
    mode = 'poll';
    consumeCalls = 0;
    ms.loadMedia('https://screen.sdq.st:8443/?room=pollroom', 0);
    await env.flushMicrotasks();
    env.sdqSockets[3]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    const consumesAfterInitial = consumeCalls; // 2 (video + audio)
    await env.tick(9999);
    const consumesAt9999 = consumeCalls; // still 2
    await env.tick(1);
    const consumesAt10000 = consumeCalls; // 4 (poll ran!)

    // Start a video consumer, close it (arms 3000ms rejoin), then fire newProducer at 2000ms with a slow consume
    // that stays pending past 3000ms -> rejoin MUST have been cancelled by newProducer at 2000ms!
    mode = 'slowRejoinCancel';
    const sock3 = env.sdqSockets[3];
    sock3._emit('newProducer', { kind: 'video' });
    await env.flushMicrotasks();
    sock3._emit('producerClosed', { kind: 'video' });
    await env.tick(2000);
    mode = 'slowVideo';
    sock3._emit('newProducer', { kind: 'video' });
    await env.tick(1500); // 3500ms after producerClosed: sock3 must STILL be open!
    const sock3ClosedAfterSlowNewProducer = sock3.closed;
    if (audioConsumeDef && audioConsumeDef.cb) audioConsumeDef.cb(null, {});
    await env.flushMicrotasks();
    ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);

    // e) destroy() while await consume('audio') is pending -> must NOT start run.poll when it finishes!
    mode = 'staleDuringAudio';
    audioConsumeDef = null;
    ms.loadMedia('https://screen.sdq.st:8443/?room=stalepoll', 0);
    await env.flushMicrotasks();
    env.sdqSockets[4]._emit('message', { type: 'welcome' });
    await env.flushMicrotasks();
    ms.stopSource();
    audioConsumeDef.cb(null, {});
    await env.flushMicrotasks();
    const timersAfterStaleAudio = env.activeTimerCount();
    assert.strictEqual(timersAfterStaleAudio, 0);

    return {
      sock0ClosedAt14999,
      sock0ClosedAt15000,
      sock1ClosedAt14999,
      sock1ClosedAt15000,
      noteAfterConsumeRoomGone,
      timersDuringRetryWait,
      timersAfterDestroyDuringRetry,
      consumesAfterInitial,
      consumesAt9999,
      consumesAt10000,
      sock3ClosedAfterSlowNewProducer,
      timersAfterStaleAudio
    };
  });
});

test('parity: NoReferrerLoader default 20s timeout exact boundary (19999ms vs 20000ms)', async () => {
  await runParity({}, async env => {
    const fetchQueue = [];
    env.setFetchHandler((url, init) => {
      if (url.startsWith('/api/stream?')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ url: 'https://nasa.example/stream.m3u8', noReferrer: true, live: false })
        });
      }
      const next = fetchQueue.shift();
      return next(url, init);
    });
    env.ms.loadMedia('https://plus.nasa.gov/video/timeout-boundary/', 0);
    await env.flushMicrotasks();
    env.installHls({ supported: true });
    env.scripts[0].onload();
    await env.flushMicrotasks();

    const Loader = env.hlsInstances[0].loaderClass;
    const snapshots = [];

    for (const [label, cfg] of [['empty-config', {}], ['null-config', null]]) {
      const timeouts = [];
      const errors = [];
      const pending = deferred();
      fetchQueue.push(() => pending.promise);
      const loader = new Loader();
      const url = `https://nasa.example/${label}.m3u8`;
      loader.load({ url }, cfg, {
        onSuccess() { throw new Error('unexpected success'); },
        onError(err) { errors.push(err); },
        onTimeout(stats, ctx) { timeouts.push({ aborted: stats.aborted, url: ctx.url }); }
      });

      await env.tick(19999);
      const at19999 = {
        timeouts: timeouts.length,
        aborted: loader.controller.signal.aborted,
        timers: env.activeTimerCount()
      };
      await env.tick(1);
      const at20000 = {
        timeouts: timeouts.length,
        aborted: loader.controller.signal.aborted,
        timers: env.activeTimerCount(),
        errors: errors.length
      };
      assert.strictEqual(at19999.timeouts, 0, `${label}: must not time out at 19999ms`);
      assert.strictEqual(at19999.aborted, false, `${label}: must not abort at 19999ms`);
      assert.strictEqual(at20000.timeouts, 1, `${label}: must time out at exactly 20000ms`);
      assert.strictEqual(at20000.aborted, true, `${label}: must abort at exactly 20000ms`);
      assert.strictEqual(at20000.timers, 0, `${label}: timer must be cleared at 20000ms`);
      snapshots.push({ label, at19999, at20000, timeouts });
    }

    env.ms.stopSource();
    assert.strictEqual(env.activeTimerCount(), 0);
    return snapshots;
  });
});

test('a BeatSaver song is checked before it plays where titles for adults are not allowed', async () => {
  const link = 'https://beatsaver.com/maps/1a2b';
  const play = async (allowMature, rating) => {
    const asked = [];
    const env = createEnv(BUILT_SRC, { allowMature });
    env.setFetchHandler(url => {
      asked.push(String(url).replace(/\?.*/, ''));
      if (/rating/.test(url)) return rating();
      return Promise.resolve({ ok: false, json: async () => ({ error: 'enough' }) });
    });
    env.ms.loadMedia(link, 0);
    await env.flushMicrotasks();
    await env.flushMicrotasks();
    env.ms.stopSource();
    return asked;
  };
  const says = mature => () => Promise.resolve({ ok: true, json: async () => ({ mature }) });
  assert.deepEqual(await play(false, says(true)), ['/api/rating']);
  assert.deepEqual(await play(false, () => Promise.reject(new Error('down'))), ['/api/rating']);
  assert.deepEqual(await play(false, says(false)), ['/api/rating', '/api/stream']);
  assert.deepEqual(await play(true, says(true)), ['/api/stream']);
});
