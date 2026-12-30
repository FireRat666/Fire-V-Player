'use strict';
// Side-by-side behavioral parity tests for public/site-browser.js: runs the ORIGINAL
// script (test/fixtures/site-browser.orig.txt) and the TypeScript build (public/site-browser.js)
// against identical deterministic fakes for BS, Core, browser components, timers, console,
// and an emulated browsed page executing the injected PAGE_SCRIPT, verifying exact parity
// from opening to closing.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = readSource(path.join(ROOT, 'test', 'fixtures', 'site-browser.orig.txt'));
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_SITE_BROWSER_PATH || path.join(ROOT, 'public', 'site-browser.js'),
  'utf8'
);

function createEnv(src, opts = {}) {
  let now = 0;
  let nextTimerId = 1;
  const timers = new Map();
  const events = [];
  const logs = [];
  const warns = [];
  const runActionsCalls = [];
  const onMessages = [];
  let volumeValue = opts.volume !== undefined ? opts.volume : 75;
  let volumeThrows = !!opts.volumeThrows;
  let currentGo = null;
  let currentComponent = null;
  let browserMessageHandler = null;

  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: now + delay, delay });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };

  const flushMicrotasks = async (rounds = 8) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };

  const advance = async ms => {
    const target = now + ms;
    await flushMicrotasks(4);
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
      await flushMicrotasks(4);
    }
    now = target;
    await flushMicrotasks(4);
  };

  class Vector3 {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  }

  let makeObjDeferred = null;
  let addCompDeferred = null;

  const core = {
    makeObject(name, cfg) {
      events.push(['makeObject', name, {
        hasParent: !!cfg.parent,
        position: cfg.position ? { x: cfg.position.x, y: cfg.position.y, z: cfg.position.z } : null,
        rotation: cfg.rotation ? { x: cfg.rotation.x, y: cfg.rotation.y, z: cfg.rotation.z } : null,
        scale: cfg.scale ? { x: Number(cfg.scale.x.toFixed(6)), y: Number(cfg.scale.y.toFixed(6)), z: cfg.scale.z } : null,
        layer: cfg.layer
      }]);
      if (opts.failMakeObject) return Promise.reject(new Error('makeObject failed'));
      const go = {
        name,
        transform: { localPosition: null },
        On(ev, fn) {
          events.push(['go.On', ev]);
          if (ev === 'browser-message') browserMessageHandler = fn;
        }
      };
      if (!opts.noSetLocalPosition) {
        go.SetLocalPosition = async pos => {
          events.push(['go.SetLocalPosition', { x: pos.x, y: pos.y, z: pos.z }]);
          if (opts.throwMove) throw new Error('move boom');
          go.transform.localPosition = pos;
        };
      }
      currentGo = go;
      if (opts.deferMakeObject) {
        return new Promise(resolve => { makeObjDeferred = () => resolve(go); });
      }
      return Promise.resolve(go);
    },
    bsComponent(name, settings, oldName, oldArgs) {
      events.push(['bsComponent', name, settings, oldName, oldArgs]);
      let urlVal = settings.url;
      const comp = {
        get url() { return urlVal; },
        set url(v) { urlVal = v; events.push(['component.url', v]); },
        ToggleInteraction(on) {
          events.push(['ToggleInteraction', on]);
          if (opts.throwToggleInteraction) throw new Error('toggle fail');
        },
        RunActions(json) {
          const parsed = JSON.parse(json);
          runActionsCalls.push({ at: now, actions: parsed.actions });
          events.push(['RunActions', now, parsed.actions.map(a => a.actionType === 'runscript'
            ? (a.strParam1.startsWith('(function () {') ? 'runscript:PAGE_SCRIPT' : 'runscript:' + a.strParam1)
            : `${a.actionType}:${a.strParam1}`)]);
          if (opts.throwRunActions) throw new Error('runActions fail');
        }
      };
      if (opts.noToggleInteraction) delete comp.ToggleInteraction;
      currentComponent = comp;
      return comp;
    },
    addComponent(go, comp) {
      events.push(['addComponent', go.name]);
      if (opts.deferAddComponent) {
        return new Promise(resolve => { addCompDeferred = () => resolve(comp); });
      }
      return Promise.resolve(comp);
    },
    destroyObject(go) {
      events.push(['destroyObject', go && go.name]);
      if (opts.throwDestroy) throw new Error('destroy boom');
    }
  };

  const win = {};
  const sandbox = {
    window: win,
    BS: { Vector3 },
    console: {
      log: (...args) => logs.push(args.map(String).join(' ')),
      warn: (...args) => warns.push(args.map(a => a instanceof Error ? a.message : String(a)).join(' ')),
      error: (...args) => warns.push('ERR:' + args.map(String).join(' '))
    },
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    JSON,
    Math,
    Number,
    String,
    Object,
    Promise
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'site-browser.js' });

  const Ctor = win.FireSiteBrowser;
  const makeBrowser = (extraOpts = {}) => new Ctor(core, {
    parent: { name: 'panel-mover' },
    position: new Vector3(0.5, 1.2, -0.3),
    onMessage: msg => {
      onMessages.push(JSON.parse(JSON.stringify(msg)));
      if (extraOpts.throwOnMessage) throw new Error('handler boom');
    },
    getVolume: () => {
      if (volumeThrows) throw new Error('vol boom');
      return volumeValue;
    },
    ...extraOpts
  });

  return {
    Ctor,
    Vector3,
    core,
    win,
    events,
    logs,
    warns,
    runActionsCalls,
    onMessages,
    makeBrowser,
    setVolume: v => { volumeValue = v; },
    setVolumeThrows: b => { volumeThrows = b; },
    emitBrowserMessage: detail => { if (browserMessageHandler) browserMessageHandler({ detail }); },
    resolveMakeObject: () => { if (makeObjDeferred) makeObjDeferred(); },
    resolveAddComponent: () => { if (addCompDeferred) addCompDeferred(); },
    getGo: () => currentGo,
    getComponent: () => currentComponent,
    activeTimerCount: () => timers.size,
    advance,
    flushMicrotasks,
    snapshot(extra = {}) {
      return JSON.parse(JSON.stringify({
        events,
        logs,
        warns,
        onMessages,
        activeTimers: timers.size,
        transformPos: currentGo && currentGo.transform.localPosition
          ? { x: currentGo.transform.localPosition.x, y: currentGo.transform.localPosition.y, z: currentGo.transform.localPosition.z }
          : null,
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
  // Verify every single RunActions script payload matches character-for-character!
  assert.deepStrictEqual(built.runActionsCalls, orig.runActionsCalls);
  return { orig, built, builtExtra };
}

test('parity: full lifecycle from opening to closing, exact inject/check/resend intervals, volume clamping, and offers', async () => {
  const { builtExtra } = await runBoth({}, async env => {
    const statics = {
      sites: JSON.parse(JSON.stringify(env.Ctor.sites())),
      width: env.Ctor.width(),
      height: env.Ctor.height()
    };

    const sb = env.makeBrowser();
    await sb.ready;

    // Immediate inject at t=0 (PAGE_SCRIPT + check with vol=0.75)
    const countAt0 = env.runActionsCalls.length;
    // Before hello: interval is INJECT_EVERY_MS = 1000ms (check 999 vs 1000)
    await env.advance(999);
    const countAt999 = env.runActionsCalls.length;
    await env.advance(1);
    const countAt1000 = env.runActionsCalls.length;

    // Volume clamping edge cases: negative -> 0, >100 -> 1, NaN -> 1, throwing -> 1
    env.setVolume(-20);
    await env.advance(1000);
    env.setVolume(150);
    await env.advance(1000);
    env.setVolume(NaN);
    await env.advance(1000);
    env.setVolumeThrows(true);
    await env.advance(1000);
    env.setVolumeThrows(false);
    env.setVolume(40);

    // Page sends hello -> scriptIn = true; next timer was scheduled at 1000ms, then subsequent ones use 2000ms!
    env.emitBrowserMessage(JSON.stringify({ from: 'fvp-browse', type: 'hello' }));
    await env.advance(1000); // tick 1 (check-only, schedules 2000ms)
    const afterHelloTick1 = env.runActionsCalls[env.runActionsCalls.length - 1].actions.length;
    await env.advance(1999);
    const countBefore2000 = env.runActionsCalls.length;
    await env.advance(1); // tick 2 (check-only)
    const countAt2000 = env.runActionsCalls.length;
    await env.advance(2000); // tick 3 (check-only)
    await env.advance(2000); // tick 4 (check-only)
    const actionsAtTick4 = env.runActionsCalls[env.runActionsCalls.length - 1].actions.length;
    await env.advance(2000); // tick 5 (RESEND_EVERY=5 -> resends PAGE_SCRIPT + check!)
    const actionsAtTick5 = env.runActionsCalls[env.runActionsCalls.length - 1].actions.length;

    // Page sends gone -> scriptIn = false -> next tick resends PAGE_SCRIPT and returns to 1000ms
    env.emitBrowserMessage({ from: 'fvp-browse', type: 'gone' });
    await env.advance(2000);
    const actionsAfterGone = env.runActionsCalls[env.runActionsCalls.length - 1].actions.length;
    await env.advance(999);
    const countGone999 = env.runActionsCalls.length;
    await env.advance(1);
    const countGone1000 = env.runActionsCalls.length;

    // open() for all 3 sites + unknown site
    await sb.open('shoutcast');
    await sb.open('tubi');
    await sb.open('internetradio');
    await sb.open('unknown-site');

    // moveTo()
    await sb.moveTo(new env.Vector3(2, 3, 4));

    // offer() with object and null
    sb.offer({ text: 'Jazz FM', now: 'Play Now', add: 'Add', extra: '', note: 'Note', what: 'station', link: 'https://x', token: 't1' });
    sb.offer(null);

    // Messages: invalid JSON, wrong from, non-object, page/station/alert (long url/text truncation)
    env.emitBrowserMessage('{bad json');
    env.emitBrowserMessage(JSON.stringify({ from: 'other', type: 'page' }));
    env.emitBrowserMessage(null);
    env.emitBrowserMessage(JSON.stringify({
      from: 'fvp-browse',
      type: 'page',
      url: 'https://tubitv.com/movies/123/' + 'x'.repeat(150),
      title: 'Movie'
    }));
    env.emitBrowserMessage({
      from: 'fvp-browse',
      type: 'alert',
      id: '999',
      text: 'A'.repeat(250)
    });

    // destroy() clears timer, nulls go & component, calls destroyObject
    sb.destroy();
    const timersAfterDestroy = env.activeTimerCount();
    // offer() after destroy is a no-op
    sb.offer({ text: 'Ignored' });
    // moveTo() after destroy is a no-op
    await sb.moveTo(new env.Vector3(9, 9, 9));
    // Advancing clock produces no more RunActions
    const countAtDestroy = env.runActionsCalls.length;
    await env.advance(10000);
    const countAfterWait = env.runActionsCalls.length;

    return {
      statics,
      countAt0,
      countAt999,
      countAt1000,
      afterHelloTick1,
      countBefore2000,
      countAt2000,
      actionsAtTick4,
      actionsAtTick5,
      actionsAfterGone,
      countGone999,
      countGone1000,
      timersAfterDestroy,
      countAtDestroy,
      countAfterWait,
      site: sb.site
    };
  });

  assert.strictEqual(builtExtra.countAt0, 1);
  assert.strictEqual(builtExtra.countAt999, 1);
  assert.strictEqual(builtExtra.countAt1000, 2);
  assert.strictEqual(builtExtra.afterHelloTick1, 1);
  assert.strictEqual(builtExtra.countAt2000, builtExtra.countBefore2000 + 1);
  assert.strictEqual(builtExtra.actionsAtTick4, 1);
  assert.strictEqual(builtExtra.actionsAtTick5, 2);
  assert.strictEqual(builtExtra.actionsAfterGone, 2);
  assert.strictEqual(builtExtra.countGone1000, builtExtra.countGone999 + 1);
  assert.strictEqual(builtExtra.timersAfterDestroy, 0);
  assert.strictEqual(builtExtra.countAfterWait, builtExtra.countAtDestroy);
  assert.strictEqual(builtExtra.site, 'internetradio');
});

test('parity: destroy races during create, moveTo fallback/errors, RunActions/destroy/onMessage errors, and create failure', async () => {
  // 1) Destroyed while awaiting makeObject
  await runBoth({ deferMakeObject: true }, async env => {
    const sb = env.makeBrowser();
    sb.destroy();
    env.resolveMakeObject();
    await sb.ready;
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 2) Destroyed while awaiting addComponent
  await runBoth({ deferAddComponent: true }, async env => {
    const sb = env.makeBrowser();
    await env.flushMicrotasks();
    sb.destroy();
    env.resolveAddComponent();
    await sb.ready;
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 3) makeObject fails -> sets failed = true, moveTo swallows rejection
  await runBoth({ failMakeObject: true }, async env => {
    const sb = env.makeBrowser();
    let rejected = false;
    try { await sb.ready; } catch (e) { rejected = true; }
    await sb.moveTo(new env.Vector3(1, 1, 1));
    assert.strictEqual(env.activeTimerCount(), 0);
    return { rejected, failed: !!sb.failed };
  });

  // 4) Fallback to transform.localPosition when SetLocalPosition absent; ToggleInteraction absent
  await runBoth({ noSetLocalPosition: true, noToggleInteraction: true }, async env => {
    const sb = env.makeBrowser();
    await sb.ready;
    await sb.moveTo(new env.Vector3(7, 8, 9));
    sb.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });

  // 5) Throwing ToggleInteraction, RunActions, SetLocalPosition, onMessage, destroyObject are all caught cleanly
  await runBoth({
    throwToggleInteraction: true,
    throwRunActions: true,
    throwMove: true,
    throwDestroy: true
  }, async env => {
    const sb = env.makeBrowser({ throwOnMessage: true });
    await sb.ready;
    await sb.moveTo(new env.Vector3(3, 4, 5));
    sb.offer({ text: 'Offer' });
    env.emitBrowserMessage({ from: 'fvp-browse', type: 'page', url: 'https://tubitv.com/', title: 'Tubi' });
    sb.destroy();
    assert.strictEqual(env.activeTimerCount(), 0);
  });
});

test('parity: executing injected PAGE_SCRIPT inside a browsed page (Shoutcast, internet-radio.com, volume, offer bar, alerts)', async () => {
  // Run the PAGE_SCRIPT extracted from ORIG vs BUILT inside identical fake pages
  async function runPage(src, hostname, pathname) {
    const hostEnv = createEnv(src, {});
    const sb = hostEnv.makeBrowser();
    await sb.ready;
    const pageScript = hostEnv.runActionsCalls[0].actions[0].strParam1;
    const checkScript = hostEnv.runActionsCalls[0].actions[1].strParam1;
    sb.destroy();

    let now = 0;
    let nextId = 1;
    const timers = new Map();
    const sent = [];
    const createdEls = [];
    const docListeners = {};
    const winListeners = {};

    const setTimeoutFake = (fn, ms = 0) => {
      const id = nextId++;
      timers.set(id, { id, fn, at: now + (Number(ms) || 0), interval: null });
      return id;
    };
    const clearTimeoutFake = id => { timers.delete(id); };
    const setIntervalFake = (fn, ms = 0) => {
      const id = nextId++;
      const step = Math.max(1, Number(ms) || 1);
      timers.set(id, { id, fn, at: now + step, interval: step });
      return id;
    };
    const clearIntervalFake = id => { timers.delete(id); };

    const advance = ms => {
      const target = now + ms;
      for (let guard = 0; guard < 1000; guard++) {
        let earliest = null;
        for (const t of timers.values()) {
          if (t.at <= target && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
            earliest = t;
          }
        }
        if (!earliest) break;
        now = earliest.at;
        if (earliest.interval != null) earliest.at = now + earliest.interval;
        else timers.delete(earliest.id);
        earliest.fn();
      }
      now = target;
    };

    class HTMLMediaElement {
      constructor() { this._vol = 0.8; this.played = 0; }
      play() { this.played++; return 'played'; }
    }
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
      configurable: true,
      enumerable: true,
      get() { return this._vol; },
      set(v) { this._vol = v; }
    });

    const makeEl = tag => {
      const el = {
        tagName: tag.toUpperCase(),
        style: { cssText: '', display: '' },
        textContent: '',
        parentNode: null,
        children: [],
        listeners: {},
        appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
        remove() {
          if (el.parentNode) {
            const i = el.parentNode.children.indexOf(el);
            if (i >= 0) el.parentNode.children.splice(i, 1);
          }
          el.parentNode = null;
        },
        addEventListener(t, f) { (el.listeners[t] = el.listeners[t] || []).push(f); }
      };
      createdEls.push(el);
      return el;
    };

    const body = makeEl('body');
    const mediaEl = new HTMLMediaElement();
    const doc = {
      title: 'Initial Title',
      body,
      documentElement: body,
      createElement: makeEl,
      querySelectorAll: sel => (sel === 'audio,video' ? [mediaEl] : []),
      addEventListener(t, f) { (docListeners[t] = docListeners[t] || []).push(f); }
    };

    const loc = { hostname, pathname, href: `https://${hostname}${pathname}` };
    const win = {
      O: { sendMessage(ch, j) { sent.push({ ch, msg: JSON.parse(j) }); } },
      addEventListener(t, f) { (winListeners[t] = winListeners[t] || []).push(f); }
    };
    if (hostname.endsWith('shoutcast.com')) {
      win.startPlayStation = st => `playing:${st.ID}`;
    }

    const sandbox = {
      window: win,
      document: doc,
      location: loc,
      HTMLMediaElement,
      MutationObserver: class { observe() {} },
      setTimeout: setTimeoutFake,
      clearTimeout: clearTimeoutFake,
      setInterval: setIntervalFake,
      clearInterval: clearIntervalFake,
      JSON,
      Math,
      Number,
      String,
      Object,
      isFinite
    };
    vm.createContext(sandbox);
    vm.runInContext(pageScript, sandbox, { filename: 'page-script.js' });
    // Second run is a no-op thanks to window.__fvpBrowse.
    vm.runInContext(pageScript, sandbox, { filename: 'page-script.js' });
    // Run check script -> calls __fvpSetVolume(0.75).
    vm.runInContext(checkScript, sandbox, { filename: 'check-script.js' });

    const volAfterCheck = mediaEl._vol;
    mediaEl.play();
    mediaEl.volume = 0.5;
    const volAfterSiteSet = { raw: mediaEl._vol, getter: mediaEl.volume };

    // Trigger page title debounce (1200ms)
    advance(1200);

    // Trigger alert/confirm/prompt
    win.alert('Station playback failed');
    const confirmRet = win.confirm('Sure?');
    const promptRet = win.prompt('Input?');
    const noteTextBeforeOffer = body.children[0] ? body.children[0].textContent : '';

    // Send offer bar via bsmessage -> updates note text on Shoutcast and renders buttons
    (winListeners.bsmessage || []).forEach(fn => fn({
      detail: {
        message: JSON.stringify({
          type: 'offer',
          text: 'Offer Label',
          now: 'Play Now',
          add: 'Add',
          extra: 'Series',
          note: 'Translated note',
          what: 'station',
          link: 'https://link.example',
          token: 'tok1'
        })
      }
    }));
    const noteTextAfterOffer = body.children[0] ? body.children[0].textContent : '';
    const bar = body.children[body.children.length - 1];
    // Click Now, Add, Extra, then Close button
    bar.children.slice(1).forEach(btn => {
      (btn.listeners.click || []).forEach(fn => fn({ preventDefault() {}, stopPropagation() {} }));
    });

    if (hostname.endsWith('shoutcast.com')) {
      win.startPlayStation({ ID: 42, Name: 'Radio 42', Genre: 'Jazz' });
    }
    if (hostname.endsWith('internet-radio.com')) {
      const btn = {
        getAttribute: k => ({ 'data-stream-url': 'http://s.example:8000', 'data-title': 'Chill FM', 'data-popup': 'true' }[k] || null),
        closest: sel => (sel === '[data-stream-url]' ? btn : null)
      };
      let prevented = false;
      (docListeners.click || []).forEach(fn => fn({
        target: btn,
        preventDefault() { prevented = true; },
        stopPropagation() {}
      }));
      sent.push({ ch: 'click-prevented', msg: prevented });
    }

    // Cleanup any remaining intervals inside sandbox
    timers.clear();
    return { sent, volAfterCheck, volAfterSiteSet, confirmRet, promptRet, noteTextBeforeOffer, noteTextAfterOffer };
  }

  for (const [host, p] of [
    ['directory.shoutcast.com', '/'],
    ['www.internet-radio.com', '/station/chill-fm/'],
    ['tubitv.com', '/movies/12345/demo']
  ]) {
    const orig = await runPage(ORIG_SRC, host, p);
    const built = await runPage(BUILT_SRC, host, p);
    assert.deepStrictEqual(built, orig, `PAGE_SCRIPT behavior on ${host}`);
  }
});
