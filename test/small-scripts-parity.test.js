'use strict';
// Side-by-side behavioral parity tests for public/fit-screen.js, public/say-names.js,
// public/playlist.js, and public/karaoke.js: runs each ORIGINAL fixture and TypeScript build
// against identical deterministic fakes, plus end-to-end startup chains (script tag and snippet,
// playlist and karaoke).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadSrc(name, envKey) {
  const orig = readSource(path.join(ROOT, 'test', 'fixtures', `${name}.orig.txt`));
  const built = readSource(process.env[envKey] || path.join(ROOT, 'public', `${name}.js`));
  return { orig, built };
}

// ---- fit-screen.js ----

function runFitScreen(src, opts = {}) {
  let now = 0;
  let nextTimerId = 1;
  const intervals = new Map();
  const events = [];
  const winListeners = {};
  const vvListeners = {};
  let stageStyleWrites = 0;

  const stageStyleTarget = {};
  const stage = opts.noStage ? null : {
    id: 'stage',
    style: new Proxy(stageStyleTarget, {
      set(target, prop, val) {
        stageStyleWrites++;
        target[prop] = val;
        return true;
      }
    }),
    afterNodes: [],
    after(node) {
      this.afterNodes.push(node);
      events.push(['stage.after', node.id, { ...node.style }]);
    }
  };
  const bodyChildren = [];
  const doc = {
    documentElement: { scrollWidth: 1920, scrollHeight: 1080 },
    getElementById: id => (id === 'stage' ? stage : null),
    createElement(tag) {
      return { tagName: tag.toUpperCase(), id: '', style: {}, textContent: '' };
    },
    body: {
      appendChild(el) {
        bodyChildren.push(el);
        events.push(['body.appendChild', el.tagName, { ...el.style }]);
        return el;
      }
    }
  };

  const vv = opts.noVisualViewport ? undefined : {
    width: opts.vvWidth !== undefined ? opts.vvWidth : 1280,
    height: opts.vvHeight !== undefined ? opts.vvHeight : 720,
    offsetLeft: opts.offsetLeft || 0,
    offsetTop: opts.offsetTop || 0,
    scale: opts.zoom !== undefined ? opts.zoom : 1,
    addEventListener(t, fn) {
      events.push(['vv.addEventListener', t]);
      (vvListeners[t] = vvListeners[t] || []).push(fn);
    }
  };

  const win = {
    innerWidth: opts.innerWidth !== undefined ? opts.innerWidth : 1280,
    innerHeight: opts.innerHeight !== undefined ? opts.innerHeight : 720,
    devicePixelRatio: opts.dpr !== undefined ? opts.dpr : 1,
    scrollX: opts.scrollX || 0,
    scrollY: opts.scrollY || 0,
    visualViewport: vv,
    scrollTo(x, y) {
      events.push(['window.scrollTo', x, y]);
      win.scrollX = x;
      win.scrollY = y;
    },
    addEventListener(t, fn) {
      events.push(['window.addEventListener', t]);
      (winListeners[t] = winListeners[t] || []).push(fn);
    }
  };

  const sandbox = {
    window: win,
    document: doc,
    location: { search: opts.search || '' },
    screen: { width: 2560, height: 1440 },
    navigator: { userAgent: 'QuestWebView/120' },
    URLSearchParams,
    Object,
    Math,
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { id, fn, step: ms, next: now + ms });
      events.push(['setInterval', ms]);
      return id;
    },
    clearInterval(id) { intervals.delete(id); }
  };

  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'fit-screen.js' });

  const advance = ms => {
    const target = now + ms;
    for (let guard = 0; guard < 100; guard++) {
      let earliest = null;
      for (const it of intervals.values()) {
        if (it.next <= target && (!earliest || it.next < earliest.next)) earliest = it;
      }
      if (!earliest) break;
      now = earliest.next;
      earliest.next = now + earliest.step;
      earliest.fn();
    }
    now = target;
  };

  return {
    win,
    vv,
    stage,
    bodyChildren,
    emitWin: t => (winListeners[t] || []).forEach(fn => fn()),
    emitVv: t => (vvListeners[t] || []).forEach(fn => fn()),
    advance,
    snapshot() {
      return JSON.parse(JSON.stringify({
        events,
        stageStyle: stage ? { ...stageStyleTarget } : null,
        stageStyleWrites,
        flatStyle: stage && stage.afterNodes[0] ? { ...stage.afterNodes[0].style } : null,
        debugText: bodyChildren[0] ? bodyChildren[0].textContent : null,
        scroll: [win.scrollX, win.scrollY]
      }));
    }
  };
}

test('parity: fit-screen.js across zooms, DPRs, offsets, visualViewport fallback, scroll reset, dedup, interval, and debug overlay', () => {
  const { orig, built } = loadSrc('fit-screen', 'FVP_TEST_FIT_SCREEN_PATH');

  const scenarios = [
    // 1) No #stage -> early return
    { opts: { noStage: true }, run: () => {} },
    // 2) Desktop 1:1 (k=1 -> transform 'none'), dedup on repeat resize, scroll reset
    {
      opts: { innerWidth: 1280, innerHeight: 720, vvWidth: 1280, vvHeight: 720, dpr: 1, zoom: 1, scrollX: 15, scrollY: 30 },
      run: env => {
        env.emitWin('resize'); // same key -> no rewrite
        env.win.scrollY = 40;
        env.emitWin('scroll');
      }
    },
    // 3) Quest WebView zooms (0.5 clamped to k=1, 1.5 with dpr=1.25 and offsets, 2.5, zero zoom fallback) + 1000ms interval + debug
    {
      opts: { search: '?screen-debug=true', vvWidth: 800, vvHeight: 450, offsetLeft: 25.5, offsetTop: 12.25, dpr: 1.25, zoom: 1.5 },
      run: env => {
        // Change zoom without firing event -> caught by 1000ms interval (999ms unchanged, 1000ms updated!)
        env.vv.scale = 2.5;
        env.advance(999);
        const before1000 = env.snapshot().stageStyle.transform;
        env.advance(1);
        const at1000 = env.snapshot().stageStyle.transform;
        assert.notStrictEqual(at1000, before1000);
        // Zoom < 1 with dpr 1 clamps k to 1 -> transform 'none'
        env.win.devicePixelRatio = 1;
        env.vv.scale = 0.5;
        env.emitVv('resize');
        // Zero zoom & zero dpr fall back to 1
        env.win.devicePixelRatio = 0;
        env.vv.scale = 0;
        env.emitVv('scroll');
      }
    },
    // 4) No visualViewport -> falls back to window.innerWidth / innerHeight
    {
      opts: { noVisualViewport: true, innerWidth: 1024, innerHeight: 576, dpr: 2, search: '?screen-debug=true' },
      run: env => {
        env.win.innerWidth = 1920;
        env.win.innerHeight = 1080;
        env.emitWin('resize');
      }
    }
  ];

  for (const s of scenarios) {
    const o = runFitScreen(orig, s.opts);
    const b = runFitScreen(built, s.opts);
    s.run(o);
    s.run(b);
    assert.deepStrictEqual(b.snapshot(), o.snapshot());
  }
});

// ---- say-names.js ----

test('parity: say-names.js attribute/query/default precedence and one-shot guarantee', () => {
  const { orig, built } = loadSrc('say-names', 'FVP_TEST_SAY_NAMES_PATH');

  const cases = [
    { attrs: {}, search: '' },
    { attrs: { announce: 'false', 'announce-events': 'false', 'four-twenty': 'true' }, search: '' },
    { attrs: {}, search: '?announce=false&announce-events=no&four-twenty=true' },
    { attrs: { announce: 'custom' }, search: '?announce=fromurl&four-twenty=yes' },
    { attrs: { announce: '' }, search: '?announce=fromurl' },
    { attrs: {}, search: '?announce=&announce-events=' }
  ];

  for (const c of cases) {
    const run = src => {
      const appended = [];
      const win = { location: { search: c.search } };
      const doc = {
        currentScript: {
          getAttribute: k => (Object.prototype.hasOwnProperty.call(c.attrs, k) ? c.attrs[k] : null)
        },
        createElement: tag => ({ tagName: tag.toUpperCase(), id: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
        body: { appendChild(el) { appended.push(el); return el; } }
      };
      const sb = { window: win, document: doc, URLSearchParams };
      vm.createContext(sb);
      vm.runInContext(src, sb, { filename: 'say-names.js' });
      // Second load must NOT add a second element (orig throws SyntaxError, built returns cleanly).
      try { vm.runInContext(src, sb, { filename: 'say-names.js' }); } catch (e) {}
      return {
        buildMark: win.FireVPlayer.builds['say-names'],
        appended: JSON.parse(JSON.stringify(appended))
      };
    };

    assert.deepStrictEqual(run(built), run(orig));
  }
});

// ---- playlist.js & karaoke.js ----

test('parity: playlist.js and karaoke.js entry scripts (preloaded, dynamic load, error, and synchronous currentScript)', () => {
  for (const [name, envKey, method] of [
    ['playlist', 'FVP_TEST_PLAYLIST_PATH', 'startPlaylistPlayer'],
    ['karaoke', 'FVP_TEST_KARAOKE_PATH', 'startKaraokePlayer']
  ]) {
    const { orig, built } = loadSrc(name, envKey);

    for (const mode of ['preloaded', 'dynamicLoad', 'loadError']) {
      const run = src => {
        const now = 1_700_000_000_000;
        function FakeDate() { return new Date(now); }
        FakeDate.now = () => now;
        const calls = [];
        const errors = [];
        const appended = [];
        const scriptEl = { src: `https://vidya.firer.at/${name}.js`, tag: 'self' };
        const win = mode === 'preloaded'
          ? { FireVPlayer: { [method]: s => calls.push(s.src) } }
          : {};
        const doc = {
          currentScript: scriptEl,
          createElement: tag => ({
            tagName: tag.toUpperCase(),
            attrs: {},
            listeners: {},
            setAttribute(k, v) { this.attrs[k] = v; },
            addEventListener(t, fn, cap) { this.listeners[t] = { fn, cap }; }
          }),
          body: {
            appendChild(el) {
              appended.push({ src: el.attrs.src, capLoad: el.listeners.load.cap, capErr: el.listeners.error.cap });
              // Null out currentScript before firing load/error to prove synchronous capture.
              doc.currentScript = null;
              if (mode === 'dynamicLoad') {
                win.FireVPlayer = { [method]: s => calls.push(s.src) };
                el.listeners.load.fn();
              } else if (mode === 'loadError') {
                el.listeners.error.fn();
              }
              return el;
            }
          }
        };
        const sb = {
          window: win,
          document: doc,
          URL,
          Date: FakeDate,
          console: { error: (...a) => errors.push(a.map(String).join(' ')) }
        };
        vm.createContext(sb);
        vm.runInContext(src, sb, { filename: `${name}.js` });
        return { calls, errors, appended };
      };

      assert.deepStrictEqual(run(built), run(orig), `${name}.js mode=${mode}`);
    }
  }
});

// ---- End-to-end startup chains: script tag (playlist & karaoke) and snippet (playlist & karaoke) ----

test('parity: end-to-end startup chains (script tag & snippet, playlist & karaoke) through playlist-player.js and base-player.js', async () => {
  const readFile = (dir, file) => readSource(path.join(ROOT, dir, file));
  const scriptSets = {
    orig: {
      'playlist.js': readFile('test/fixtures', 'playlist.orig.txt'),
      'karaoke.js': readFile('test/fixtures', 'karaoke.orig.txt'),
      'snippet.js': readFile('test/fixtures', 'snippet.orig.txt'),
      'playlist-player.js': readFile('test/fixtures', 'playlist-player.orig.txt'),
      'base-player.js': readFile('test/fixtures', 'base-player.orig.txt'),
      'commands.js': readFile('test/fixtures', 'commands.orig.txt')
    },
    built: {
      'playlist.js': readFile('public', 'playlist.js'),
      'karaoke.js': readFile('public', 'karaoke.js'),
      'snippet.js': readFile('public', 'snippet.js'),
      'playlist-player.js': readFile('public', 'playlist-player.js'),
      'base-player.js': readFile('public', 'base-player.js'),
      'commands.js': readFile('public', 'commands.js')
    }
  };

  async function runChain(scripts, entryKind, mode) {
    const now = 1_700_000_000_000;
    function FakeDate() { return new Date(now); }
    FakeDate.now = () => now;
    const loadedUrls = [];
    const coreEvents = [];
    const snippetEl = {
      attrs: { name: 'Fire-V-Player', room: 'e2e-room', position: '1 2 3', karaoke: mode === 'karaoke' ? 'true' : 'false' },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    };
    const entryScript = {
      src: `https://vidya.firer.at/${entryKind === 'snippet' ? 'snippet' : mode}.js`,
      getAttribute: k => ({ instance: 'e2e-room', position: '1 2 -3' }[k] || null)
    };
    const win = {
      user: { id: 'u7', name: 'Tester' },
      location: { href: 'https://world.example/', search: '', protocol: 'https:' },
      BS: { Scene: { GetInstance: () => ({ unityLoaded: true }) } },
      addEventListener() {}
    };
    const doc = {
      readyState: 'complete',
      currentScript: entryScript,
      querySelectorAll: sel => (sel === 'bs-snippet' ? [snippetEl] : []),
      createElement: () => ({
        attrs: {},
        listeners: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(t, fn) { this.listeners[t] = fn; }
      }),
      body: {
        appendChild(el) {
          if (el.attrs.rel === 'preload') return el; // (loading.test.js)
          const src = el.attrs.src;
          loadedUrls.push(src);
          const file = src.split('/').pop().split('?')[0];
          if (file === 'config.js') {
            win.APP_CONFIG = { HOST_URL: 'vidya.firer.at' };
          } else if (file === 'core.js') {
            win.videoPlayerCore = {
              params: { youtube: '', start: '0', playlist: '', mute: 'false', instance: 'e2e-room', 'youtube-native': 'false' },
              tempVolume: 50,
              modeStateRead: true,
              parseParams(s) { coreEvents.push(['parseParams', s.src, s.getAttribute('position'), s.getAttribute('instance')]); },
              async setupCommandsScript() {
                vm.runInContext(scripts['commands.js'], sb, { filename: 'commands.js' });
                coreEvents.push(['setupCommandsScript']);
              },
              async init() { coreEvents.push(['core.init', this.hostUrl, this.hostProtocol]); },
              async loadModeOverride() { return null; },
              async setupWebsocket(t, m, onConn) { coreEvents.push(['setupWebsocket', t]); onConn(); },
              sendMessage(m) { coreEvents.push(['sendMessage', m.path, m.data]); },
              getMode() { return this.isKaraoke ? 'karaoke' : 'playlist'; },
              worldRoomQuery: () => '',
              loadCaptionsPref: () => false,
              loadResolutionPref() { coreEvents.push(['loadResolutionPref']); },
              async setupScript(_, n) { coreEvents.push(['setupScript', n]); },
              inWorld: () => true,
              async setupBrowserElement(u) { coreEvents.push(['setupBrowserElement', u]); },
              async setupJoinLeaveButton() { coreEvents.push(['setupJoinLeaveButton']); },
              shouldUsePlaylistPanel: () => true,
              async setupPlaylistPanel() { coreEvents.push(['setupPlaylistPanel']); },
              watchModeOverride() {},
              readModeOverride: () => null
            };
          } else if (scripts[file]) {
            vm.runInContext(scripts[file], sb, { filename: file });
          }
          if (el.listeners.load) el.listeners.load();
          return el;
        }
      }
    };
    const sb = {
      window: win,
      document: doc,
      location: win.location,
      BS: win.BS,
      URL,
      URLSearchParams,
      Date: FakeDate,
      setTimeout,
      clearTimeout,
      console: { log() {}, warn() {}, error() {} }
    };
    vm.createContext(sb);
    const entryFile = entryKind === 'snippet' ? 'snippet.js' : `${mode}.js`;
    vm.runInContext(scripts[entryFile], sb, { filename: entryFile });
    // Wait for async startPlayer + instance.ready
    for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r));
    const inst = win.playlistPlayerInstance || win.karaokePlayerInstance;
    assert.ok(inst, `${entryKind}/${mode} must create a player instance`);
    await inst.ready;
    return { loadedUrls, coreEvents, isKaraoke: !!win.videoPlayerCore.isKaraoke };
  }

  for (const entryKind of ['script', 'snippet']) {
    for (const mode of ['playlist', 'karaoke']) {
      const o = await runChain(scriptSets.orig, entryKind, mode);
      const b = await runChain(scriptSets.built, entryKind, mode);
      assert.deepStrictEqual(b, o, `e2e chain ${entryKind}/${mode}`);
    }
  }
});
