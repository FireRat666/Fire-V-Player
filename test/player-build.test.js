'use strict';
// Verifies the built public/player.js matches a fresh build of src/player/,
// preserves the build mark first, exact load order, exact startup line for loadPlayer(),
// classic-script globals without clashing with core.js, prototype/constructor parity
// with original player.js, and no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');
const { loadPlayer } = require('./browser-scripts.js');

const ROOT = path.resolve(__dirname, '..');
const BUILT_PATH = path.join(ROOT, 'public', 'player.js');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'player.orig.txt');
const CORE_BUILT_PATH = path.join(ROOT, 'public', 'core.js');
const CORE_ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'core.orig.txt');

test('committed public/player.js matches a fresh build of src/player/', async () => {
  const target = TARGETS.find(t => t.name === 'player');
  assert.ok(target, 'player target should be configured in scripts/build.js');
  const fresh = await buildTarget(target, { write: false });
  const committed = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.strictEqual(committed, fresh, 'public/player.js is out of date; run `npm run build`');
});

test('built player.js keeps header comment, build mark first, exact startup line, and loadPlayer compatibility', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  assert.match(src, /^\/\/ Generated from src\/player\//);
  assert.ok(src.includes('__FVP_BUILD__'));

  const startLine = 'window.playerInstance = new Player();';
  const occurrences = src.split(startLine).length - 1;
  assert.strictEqual(occurrences, 1, 'built player.js must contain window.playerInstance = new Player(); exactly once');

  // Verify test/browser-scripts.js loadPlayer() still works directly against public/player.js.
  const loaded = loadPlayer();
  assert.strictEqual(typeof loaded.Player, 'function');
  assert.strictEqual(loaded.Player.name, 'Player');
});

test('built player.js runs build mark, currentScript, space-frame listener, base-player.js injection, and deferred class creation in exact order', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const events = [];
  const winListeners = {};
  const parentSent = [];
  const parentWin = { postMessage(data, target) { parentSent.push([data, target]); } };
  const playerScript = { src: 'https://player.test/player.js?r=1' };
  let baseScriptEl = null;

  const win = {
    parent: parentWin,
    location: {
      search: '?embed=space&po=https%3A%2F%2Fworld.example',
      ancestorOrigins: ['https://world.example']
    },
    addEventListener(type, fn) {
      events.push(`window.addEventListener:${type}`);
      (winListeners[type] = winListeners[type] || []).push(fn);
    }
  };
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    get() { return this._fvp; },
    set(v) {
      events.push('build-mark:FireVPlayer');
      this._fvp = v;
    }
  });

  const document = {
    get currentScript() {
      events.push('document.currentScript');
      return playerScript;
    },
    createElement(tag) {
      events.push(`document.createElement:${tag}`);
      const el = {
        tagName: tag.toUpperCase(),
        attrs: {},
        listeners: {},
        setAttribute(k, v) {
          events.push(`baseScript.setAttribute:${k}`);
          this.attrs[k] = v;
        },
        addEventListener(type, fn, capture) {
          events.push(`baseScript.addEventListener:${type}:${capture}`);
          this.listeners[type] = fn;
        }
      };
      baseScriptEl = el;
      return el;
    },
    body: {
      appendChild(el) {
        events.push(`document.body.appendChild:${el.tagName}`);
      }
    }
  };

  let basePlayerAccessed = false;
  const sandbox = {
    window: win,
    location: win.location,
    document,
    URL,
    URLSearchParams,
    Date: { now: () => 1700000123456 },
    console: { log() {}, warn() {}, error() {} }
  };
  Object.defineProperty(sandbox, 'BasePlayer', {
    configurable: true,
    get() {
      basePlayerAccessed = true;
      events.push('global.BasePlayer');
      return this._BasePlayer;
    },
    set(v) {
      this._BasePlayer = v;
    }
  });
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'player.js' });

  assert.strictEqual(win.FireVPlayer.builds.player, '__FVP_BUILD__');
  assert.strictEqual(basePlayerAccessed, false, 'BasePlayer must not be read before base-player.js loads');
  assert.ok(baseScriptEl, 'base-player.js script tag should be created');
  assert.strictEqual(baseScriptEl.attrs.src, 'https://player.test/base-player.js?r=1700000123456');
  assert.deepStrictEqual(events, [
    'build-mark:FireVPlayer',
    'document.currentScript',
    'window.addEventListener:message',
    'document.createElement:script',
    'baseScript.setAttribute:src',
    'baseScript.addEventListener:load:false',
    'document.body.appendChild:SCRIPT'
  ]);

  // A space-page message arriving BEFORE base-player.js loads is buffered immediately.
  const bufferedPayload = JSON.stringify({ path: 'mute', data: 'true' });
  winListeners.message[0]({ source: parentWin, origin: 'https://world.example', data: bufferedPayload });

  // Now simulate base-player.js finishing load and defining BasePlayer.
  let initCalled = 0;
  let passedScript = null;
  sandbox.BasePlayer = class FakeBasePlayer {
    constructor(cs) {
      passedScript = cs;
    }
    init() {
      initCalled++;
    }
  };
  // Prevent Player.prototype.init from running full async startup; check instance construction + spaceFrame buffer.
  const origRun = src.replace('window.playerInstance = new Player();', 'Player.prototype.init = function () { initSpy(); }; window.playerInstance = new Player(); window.Player = Player;');
  assert.ok(origRun.includes('window.Player = Player;'));

  // Fire load on the real run (with a stubbed BasePlayer whose init returns a resolved promise and sets minimal core).
  const loadSandboxBase = class StubBase {
    constructor(cs) {
      passedScript = cs;
      this.core = {
        setupScript: async () => {},
        setupWebsocket: async () => {},
        params: { playlist: '' },
        sendMessage() {}
      };
    }
    async init() {
      initCalled++;
    }
  };
  sandbox.BasePlayer = loadSandboxBase;
  // Stub document/timers so init() runs cleanly without leaving any open intervals.
  const createdIntervals = [];
  sandbox.setInterval = fn => { createdIntervals.push(fn); return createdIntervals.length; };
  sandbox.clearInterval = () => {};
  sandbox.setTimeout = () => 1;
  sandbox.clearTimeout = () => {};
  sandbox.document.addEventListener = () => {};
  sandbox.document.createElement = () => ({ id: '', style: {}, appendChild() {} });
  sandbox.document.body.appendChild = () => {};
  sandbox.Commands = { FROM_PLAYLIST: 'from-playlist' };

  baseScriptEl.listeners.load();

  assert.strictEqual(basePlayerAccessed, true, 'BasePlayer is read when base-player.js load fires');
  assert.strictEqual(passedScript, playerScript, 'document.currentScript captured at load is passed to super()');
  assert.ok(win.playerInstance instanceof loadSandboxBase, 'window.playerInstance is an instance of Player extending BasePlayer');
  assert.strictEqual(initCalled, 1);
  // Let microtasks run so setupBrowserMessaging drains the spaceFrame buffer into browserQueue.
  return new Promise(resolve => setImmediate(() => {
    assert.deepStrictEqual(Array.from(win.playerInstance.browserQueue), [bufferedPayload]);
    resolve();
  }));
});

test('built Player retains every prototype method, static member, and constructor own key from original player.js', () => {
  const inspect = file => {
    const raw = fs.readFileSync(file, 'utf8');
    const script = { src: 'https://player.test/player.js', setAttribute() {}, addEventListener(type, fn) { script.loaded = fn; } };
    const win = { location: { search: '' } };
    const sandbox = {
      window: win,
      location: win.location,
      document: { currentScript: script, createElement: () => script, body: { appendChild() {} } },
      URL,
      URLSearchParams,
      Date,
      console: { log() {}, warn() {}, error() {} },
      BasePlayer: class {
        constructor(cs) { this.currentScript = cs; }
      }
    };
    vm.createContext(sandbox);
    const patched = raw.replace(
      'window.playerInstance = new Player();',
      'Player.prototype.init = function () {}; window.Player = Player;'
    );
    assert.notStrictEqual(patched, raw, `${file} must contain startup line`);
    vm.runInContext(patched, sandbox, { filename: 'player.js' });
    script.loaded();
    const Ctor = win.Player;
    const inst = new Ctor();
    return {
      name: Ctor.name,
      proto: Object.getOwnPropertyNames(Ctor.prototype).sort(),
      stat: Object.getOwnPropertyNames(Ctor).sort(),
      instKeys: Object.keys(inst).sort()
    };
  };

  const orig = inspect(ORIG_PATH);
  const built = inspect(BUILT_PATH);
  assert.deepStrictEqual(built.name, orig.name);
  assert.deepStrictEqual(built.proto, orig.proto);
  assert.deepStrictEqual(built.stat, orig.stat);
  assert.deepStrictEqual(built.instKeys, orig.instKeys);
});

test('built player.js top-level globals do not clash with core.js (built or original) or companion scripts', () => {
  const playerSrc = fs.readFileSync(BUILT_PATH, 'utf8').replace('window.playerInstance = new Player();', 'window.Player = Player;');
  const commandsSrc = fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8');
  const mediaSourcesSrc = fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8');
  const mediaPlayersSrc = fs.readFileSync(path.join(ROOT, 'public', 'media-players.js'), 'utf8');
  const basePlayerSrc = fs.readFileSync(path.join(ROOT, 'public', 'base-player.js'), 'utf8');

  for (const corePath of [CORE_BUILT_PATH, CORE_ORIG_PATH]) {
    const coreSrc = fs.readFileSync(corePath, 'utf8').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n');
    const script = { src: 'https://player.test/player.js', setAttribute() {}, addEventListener(type, fn) { script.loaded = fn; } };
    const win = { location: { search: '' } };
    const sandbox = {
      window: win,
      location: win.location,
      document: {
        currentScript: script,
        createElement: () => script,
        body: { appendChild() {} },
        addEventListener() {}
      },
      console: { log() {}, info() {}, warn() {}, error() {} },
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      performance,
      URL,
      URLSearchParams,
      TextEncoder,
      AbortController,
      Date,
      Math,
      JSON,
      Promise,
      Map,
      Set
    };
    vm.createContext(sandbox);
    vm.runInContext(playerSrc, sandbox, { filename: 'player.js' });
    vm.runInContext(basePlayerSrc, sandbox, { filename: 'base-player.js' });
    vm.runInContext(coreSrc, sandbox, { filename: path.basename(corePath) });
    vm.runInContext(commandsSrc, sandbox, { filename: 'commands.js' });
    vm.runInContext(mediaSourcesSrc, sandbox, { filename: 'media-sources.js' });
    vm.runInContext(mediaPlayersSrc, sandbox, { filename: 'media-players.js' });
    script.loaded();
    assert.strictEqual(typeof win.Player, 'function');
    assert.strictEqual(typeof vm.runInContext('Core', sandbox), 'function');
    // Reloading player.js in the same realm must also succeed without redeclaration errors.
    vm.runInContext(playerSrc, sandbox, { filename: 'player.js' });
  }
});

test('built player.js uses no newer JavaScript syntax than original player.js', () => {
  const src = fs.readFileSync(BUILT_PATH, 'utf8');
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
  assert.ok(!/\?\./.test(stripped), 'must not emit optional chaining (?.)');
  assert.ok(!/\?\?/.test(stripped), 'must not emit nullish coalescing (??)');
});
