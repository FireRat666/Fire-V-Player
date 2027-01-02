'use strict';
// Tests for window.FireVPlayer.openPlaylist():
// - Opens the in-world panel in front of the local player only, comes round when turned away,
//   closes on a second press while in front, and opens the Singers panel in karaoke mode.
// - Works with hand controls, screen buttons, and Playlist buttons all turned off, from anywhere
//   in the world, on desktop and in VR, with head tracking and panel setup intact.
// - Safe at any time and never throws: queues the latest early press for ~15s (drops after 15s),
//   safe after destroy with zero timers left behind, JSON-safe return value (undefined, no Promise),
//   logs why when it cannot open, and does nothing for a blocked viewer.
// - Available immediately from every player script, in any load order, and after double loads.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadBundle(envName, relPath) {
  return fs.readFileSync(process.env[envName] || path.join(ROOT, relPath), 'utf8');
}

const SRC = {
  snippet: loadBundle('FVP_TEST_SNIPPET_PATH', 'public/snippet.js'),
  playlist: loadBundle('FVP_TEST_PLAYLIST_PATH', 'public/playlist.js'),
  karaoke: loadBundle('FVP_TEST_KARAOKE_PATH', 'public/karaoke.js'),
  'playlist-player': loadBundle('FVP_TEST_PLAYLIST_PLAYER_PATH', 'public/playlist-player.js'),
  'base-player': loadBundle('FVP_TEST_BASE_PLAYER_PATH', 'public/base-player.js'),
  core: loadBundle('FVP_TEST_CORE_PATH', 'public/core.js'),
  'playlist-panel': loadBundle('FVP_TEST_PANEL_PATH', 'public/playlist-panel.js'),
  commands: fs.readFileSync(path.join(ROOT, 'public', 'commands.js'), 'utf8'),
  i18n: fs.readFileSync(path.join(ROOT, 'public', 'i18n.js'), 'utf8'),
  'media-sources': fs.readFileSync(path.join(ROOT, 'public', 'media-sources.js'), 'utf8')
};

// Quaternion for a Unity Y-axis yaw rotation (degrees). Forward (+Z) rotates to (sin(yaw), 0, cos(yaw)).
function yawQuat(deg) {
  const half = (deg * Math.PI) / 360;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function normAngleDiff(a, b) {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

/**
 * Full deterministic sandbox supporting the entire Fire-V-Player script chain
 * (snippet / playlist / karaoke -> playlist-player -> base-player -> core -> playlist-panel)
 * with fake timers, fake BS SDK (head attachment, Transform.GetPosition/GetRotation, UI Kit,
 * GameObjects, Browser, WebSocket), and zero real I/O.
 */
function createWorldEnv(opts = {}) {
  let now = opts.startTime || 1_700_000_000_000;
  let perfNow = 1000;
  let nextTimerId = 1;
  const timers = new Map();
  const logs = [];
  const toasts = [];
  const browserActions = [];
  const wsSent = [];
  const gameObjects = [];
  const attached = [];

  // Live head pose returned by BS.Unity.Transform.GetPosition / GetRotation on the head marker.
  const liveHead = {
    position: opts.headPos ? { ...opts.headPos } : { x: 0, y: 1.6, z: 0 },
    rotation: yawQuat(opts.headYaw || 0)
  };

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    return args.length ? new Date(...args) : new Date(now);
  }
  FakeDate.now = () => now;
  FakeDate.parse = Date.parse;
  FakeDate.UTC = Date.UTC;
  FakeDate.prototype = Date.prototype;

  const setTimeoutFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, ms: delay, at: now + delay, interval: null });
    return id;
  };
  const clearTimeoutFake = id => { timers.delete(id); };
  const setIntervalFake = (fn, ms = 0) => {
    const id = nextTimerId++;
    const step = Math.max(1, Number(ms) || 1);
    timers.set(id, { id, fn, ms: step, at: now + step, interval: step });
    return id;
  };
  const clearIntervalFake = id => { timers.delete(id); };

  const flush = async (rounds = 8) => {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  };

  const advance = async ms => {
    const end = now + ms;
    await flush(6);
    while (true) {
      let next = null;
      for (const t of timers.values()) {
        if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) {
          next = t;
        }
      }
      if (!next) break;
      perfNow += next.at - now;
      now = next.at;
      if (next.interval != null) next.at = now + next.interval;
      else timers.delete(next.id);
      next.fn();
      await flush(12);
    }
    perfNow += end - now;
    now = end;
    await flush(12);
  };

  const settle = async (promise, maxSteps = 200) => {
    let done = false;
    let err;
    let hasErr = false;
    let val;
    Promise.resolve(promise).then(
      v => { done = true; val = v; },
      e => { done = true; hasErr = true; err = e; }
    );
    for (let i = 0; i < maxSteps && !done; i++) {
      await advance(5);
    }
    if (!done) throw new Error('Promise did not settle within fake-time pump limit');
    if (hasErr) throw err;
    return val;
  };

  class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
  class Vector3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } }
  class Vector4 { constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; } }

  function makeUiElement(kind) {
    const props = {};
    const el = {
      __kind: kind,
      SetStyles() {},
      AddClass() {},
      RemoveClass() {},
      OnClick() {},
      OnChange() {},
      OnMouseDown() {},
      OnMouseMove() {},
      OnMouseUp() {},
      OnMouseEnter() {},
      OnMouseLeave() {},
      OnWheel() {},
      OnKeyDown() {},
      Focus() {}
    };
    for (const p of [
      'text', 'icon', 'iconPosition', 'variant', 'size', 'tone', 'image',
      'title', 'eyebrow', 'label', 'description', 'message',
      'choices', 'value', 'checked', 'count', 'interactive', 'placeholder',
      'minValue', 'maxValue', 'step', 'showValue', 'padding'
    ]) {
      Object.defineProperty(el, p, {
        configurable: true,
        enumerable: true,
        get: () => props[p],
        set: v => { props[p] = v; }
      });
    }
    return el;
  }

  class FakeUI {
    constructor(res, screenSpace) { this.res = res; this.screenSpace = screenSpace; }
    SetBackgroundColor() {}
    CreateVisualElement() { return makeUiElement('VisualElement'); }
    CreateLabel(t) { const el = makeUiElement('Label'); if (t !== undefined) el.text = t; return el; }
    CreateButton() { return makeUiElement('Button'); }
    CreateKitButton() { return makeUiElement('KitButton'); }
    CreateKitIconButton() { return makeUiElement('KitIconButton'); }
    CreateKitIcon() { return makeUiElement('KitIcon'); }
    CreateKitScrollView() { return makeUiElement('KitScrollView'); }
    CreateKitDropdown() { return makeUiElement('KitDropdown'); }
    CreateKitSurface() { return makeUiElement('KitSurface'); }
    CreateKitSectionHeader() { return makeUiElement('KitSectionHeader'); }
    CreateKitOptionRow() { return makeUiElement('KitOptionRow'); }
    CreateKitToggle() { return makeUiElement('KitToggle'); }
    CreateKitChip() { return makeUiElement('KitChip'); }
    CreateKitProgressBar() { return makeUiElement('KitProgressBar'); }
    CreateKitSpinner() { return makeUiElement('KitSpinner'); }
    CreateKitTabs() { return makeUiElement('KitTabs'); }
    CreateKitSearchBar() { return makeUiElement('KitSearchBar'); }
    CreateKitTextField() { return makeUiElement('KitTextField'); }
    CreateKitEmptyState() { return makeUiElement('KitEmptyState'); }
    CreateKitCountPill() { return makeUiElement('KitCountPill'); }
    CreateKitSlider() { return makeUiElement('KitSlider'); }
  }
  if (opts.noUiKit) FakeUI.prototype.CreateKitButton = undefined;

  class FakeAttachedObject {
    constructor(cfg) { this.cfg = cfg; }
    async Attach(uid) {
      attached.push({ uid, point: this.cfg && this.cfg.avatarAttachmentPoint, go: this._go });
    }
  }

  const UnityTransformToken = { __unityType: 'Transform' };

  class FakeGameObject {
    constructor(cfg = {}) {
      this.name = cfg.name || 'GO';
      this.parent = cfg.parent || null;
      this.layer = cfg.layer;
      this.destroyed = false;
      this._handlers = {};
      this.networkId = null;
      this.transform = {
        localPosition: cfg.localPosition ? new Vector3(cfg.localPosition.x, cfg.localPosition.y, cfg.localPosition.z) : new Vector3(0, 0, 0),
        localEulerAngles: cfg.localEulerAngles ? new Vector3(cfg.localEulerAngles.x, cfg.localEulerAngles.y, cfg.localEulerAngles.z) : new Vector3(0, 0, 0),
        localScale: cfg.localScale ? new Vector3(cfg.localScale.x, cfg.localScale.y, cfg.localScale.z) : new Vector3(1, 1, 1)
      };
      gameObjects.push(this);
    }
    async Async() { return this; }
    async AddComponent(comp) {
      if (comp && typeof comp === 'object') comp._go = this;
      return comp;
    }
    async SetLocalPosition(p) { this.transform.localPosition = new Vector3(p.x, p.y, p.z); }
    async SetLocalEulerAngles(e) { this.transform.localEulerAngles = new Vector3(e.x, e.y, e.z); }
    async SetLocalScale(s) { this.transform.localScale = new Vector3(s.x, s.y, s.z); }
    async SetActive(on) { this.active = !!on; }
    async SetLayer(l) { this.layer = l; }
    async SetNetworkId(id) { this.networkId = id; }
    async WatchTransform(props, cb) { this._watchCb = cb; }
    async GetComponentAsync(type) {
      if (type === UnityTransformToken && this.name === 'FireVPlayer_HeadMarker' && !opts.noUnityTransform) {
        return {
          GetPosition: async () => ({ ...liveHead.position }),
          GetRotation: async () => ({ ...liveHead.rotation })
        };
      }
      return null;
    }
    async ReleaseGrab() { return true; }
    On(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); }
    emit(ev, detail) { (this._handlers[ev] || []).forEach(fn => fn({ detail })); }
    Destroy() { this.destroyed = true; }
  }

  class FakeBrowser {
    constructor(cfg) { this.url = cfg.url; this.unityId = 1; }
    RunActions(json) { browserActions.push(JSON.parse(json)); }
    ToggleInteraction() {}
  }

  const sceneHandlers = {};
  const scene = {
    unityLoaded: opts.unityLoaded !== false,
    localUser: { uid: opts.uid || 'u-local', name: opts.userName || 'Alice' },
    objects: {},
    spaceState: { protected: opts.spaceStateProtected ? { ...opts.spaceStateProtected } : {} },
    spaceStateJson: { protected: opts.spaceStateProtected ? { ...opts.spaceStateProtected } : {} },
    IsVR: async () => opts.isVR !== false,
    GetRoomInfo: opts.noGetRoomInfo
      ? undefined
      : async () => ({ ok: true, roomKind: 'public', roomId: 'room-1' }),
    SpaceStateGetAll: opts.noSpaceStateGetAll
      ? undefined
      : async () => ({
          protected: opts.spaceStateProtected ? { ...opts.spaceStateProtected } : {}
        }),
    On(ev, fn) { (sceneHandlers[ev] = sceneHandlers[ev] || []).push(fn); },
    Off(ev, fn) {
      if (!sceneHandlers[ev]) return;
      sceneHandlers[ev] = sceneHandlers[ev].filter(h => h !== fn);
    },
    emit(ev, detail) {
      (sceneHandlers[ev] || []).slice().forEach(fn => fn({ detail }));
    }
  };

  const BS = {
    Vector2,
    Vector3,
    Vector4,
    GameObject: FakeGameObject,
    Browser: FakeBrowser,
    Plane: class {},
    Material: class {},
    BoxCollider: class {},
    Sphere: class {},
    SphereCollider: class {},
    Rigidbody: class { constructor(o) { Object.assign(this, o); } },
    Grababble: class {},
    UI: FakeUI,
    PN: { position: 'position', rotation: 'rotation' },
    L: { UI: 5, Grabbable: 20 },
    BSGrabType: { Soft: 3 },
    AvatarBoneName: { HEAD: 0, LEFTARM_HAND: 15, RIGHTARM_HAND: 16 },
    Unity: opts.noUnityTransform ? undefined : { Transform: UnityTransformToken },
    Scene: { GetInstance: () => scene }
  };
  if (!opts.noAttachedObject) BS.AttachedObject = FakeAttachedObject;

  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      setTimeoutFake(() => { if (this.onopen) this.onopen(); }, 0);
    }
    send(msg) { wsSent.push(JSON.parse(msg)); }
    close() { this.readyState = 3; }
  }
  FakeWebSocket.OPEN = 1;

  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: k => store.delete(String(k))
  };

  const scriptGates = new Map();
  const createdScripts = [];
  const docHandlers = {};
  const winHandlers = {};

  function makeEl(tag) {
    const el = {
      tagName: String(tag).toUpperCase(),
      style: {},
      _attrs: {},
      _handlers: {},
      setAttribute(k, v) { this._attrs[k] = String(v); },
      getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
      addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
      emit(ev) { (this._handlers[ev] || []).slice().forEach(fn => fn()); },
      remove() {}
    };
    return el;
  }

  const snippets = [];
  function addSnippet(attrs = {}) {
    const el = makeEl('bs-snippet');
    el.setAttribute('name', 'fire-v-player');
    el.setAttribute('script', 'https://vidya.test/snippet.js');
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    snippets.push(el);
    return el;
  }

  const win = {
    isBanter: opts.isBanter !== false,
    user: { id: opts.uid || 'u-local', name: opts.userName || 'Alice' },
    BS: opts.isBanter === false ? undefined : BS,
    location: {
      href: 'https://world.example/room',
      host: 'world.example',
      hostname: 'world.example',
      protocol: 'https:',
      search: ''
    },
    addEventListener(ev, fn) { (winHandlers[ev] = winHandlers[ev] || []).push(fn); },
    removeEventListener(ev, fn) {
      if (!winHandlers[ev]) return;
      winHandlers[ev] = winHandlers[ev].filter(h => h !== fn);
    },
    emit(ev, detail) { (winHandlers[ev] || []).slice().forEach(fn => fn({ detail })); }
  };

  const Toastify = cfg => ({ showToast() { toasts.push({ text: cfg.text, duration: cfg.duration }); } });

  const sandbox = {
    window: win,
    location: win.location,
    navigator: { language: 'en-US', languages: ['en-US'] },
    BS: win.BS,
    Toastify,
    WebSocket: FakeWebSocket,
    localStorage,
    document: {
      readyState: opts.readyState || 'complete',
      currentScript: null,
      createElement: makeEl,
      querySelectorAll: sel => (sel === 'bs-snippet' ? snippets.slice() : []),
      addEventListener(ev, fn) { (docHandlers[ev] = docHandlers[ev] || []).push(fn); },
      emit(ev) { (docHandlers[ev] || []).slice().forEach(fn => fn()); },
      head: { appendChild() {} },
      body: {
        appendChild(el) {
          createdScripts.push(el);
          const src = el._attrs.src || '';
          const match = /\/([a-z0-9-]+)\.js(?:\?|$)/.exec(src);
          const name = match ? match[1] : null;
          if (opts.onScriptAppend) {
            const handled = opts.onScriptAppend(el, name, runScript);
            if (handled) return;
          }
          if (name && scriptGates.has(name)) {
            scriptGates.get(name).push(() => finishScriptLoad(el, name));
            return;
          }
          setTimeoutFake(() => finishScriptLoad(el, name), 0);
        }
      }
    },
    console: opts.console || {
      log: (...a) => logs.push(['log', a.map(String).join(' ')]),
      warn: (...a) => logs.push(['warn', a.map(String).join(' ')]),
      error: (...a) => logs.push(['error', a.map(String).join(' ')])
    },
    Date: FakeDate,
    performance: { now: () => perfNow },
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
    Set
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  function runScript(name, currentScriptEl) {
    sandbox.document.currentScript = currentScriptEl || null;
    vm.runInContext(SRC[name], sandbox, { filename: `${name}.js` });
    sandbox.document.currentScript = null;
  }

  function finishScriptLoad(el, name) {
    if (opts.failScripts && opts.failScripts.has(name)) {
      el.emit('error');
      return;
    }
    if (name === 'config') {
      win.APP_CONFIG = { HOST_URL: 'vidya.test' };
    } else if (name && SRC[name]) {
      runScript(name, el);
    }
    el.emit('load');
  }

  function gateScript(name) {
    const queue = [];
    scriptGates.set(name, queue);
    return () => {
      scriptGates.delete(name);
      while (queue.length) queue.shift()();
    };
  }

  function setHeadPose(pos, yawDeg) {
    if (pos) liveHead.position = { ...pos };
    if (yawDeg !== undefined) liveHead.rotation = yawQuat(yawDeg);
  }

  function emitPoseUpdate(pos, yawDeg) {
    scene.emit('pose-update', {
      head: { position: { ...pos }, rotation: yawQuat(yawDeg) }
    });
  }

  function screenNotices() {
    return browserActions
      .flatMap(a => a.actions || [])
      .filter(a => a.actionType === 'postmessage')
      .map(a => JSON.parse(a.strParam1))
      .filter(m => m.path === 'screen-notice');
  }

  function cleanup() {
    try {
      if (win.cleanupVideoPlayer) win.cleanupVideoPlayer();
      else if (win.videoPlayerCore && !win.videoPlayerCore.destroyed) win.videoPlayerCore.destroy();
    } catch (_) {}
    timers.clear();
  }

  return {
    sandbox,
    win,
    BS,
    scene,
    sceneHandlers,
    logs,
    toasts,
    timers,
    wsSent,
    gameObjects,
    attached,
    createdScripts,
    addSnippet,
    runScript,
    gateScript,
    setHeadPose,
    emitPoseUpdate,
    screenNotices,
    flush,
    advance,
    settle,
    cleanup
  };
}

/** Boots a full snippet player through to ready, returning the running core and panel. */
async function bootSnippetPlayer(env, snippetAttrs = {}) {
  env.addSnippet({
    'space-screen': 'false',
    'youtube-native': 'false',
    ...snippetAttrs
  });
  env.runScript('snippet');
  for (let i = 0; i < 40 && !(env.win.playlistPlayerInstance || env.win.karaokePlayerInstance); i++) {
    await env.advance(5);
  }
  const inst = env.win.playlistPlayerInstance || env.win.karaokePlayerInstance;
  assert.ok(inst, 'player instance should start');
  await env.settle(inst.ready);
  await env.advance(20);
  const core = env.win.videoPlayerCore;
  assert.ok(core, 'videoPlayerCore should be initialized');
  return { inst, core, panel: core.playlistPanel };
}

test('FireVPlayer.openPlaylist() opens in front, comes round when turned away, closes while in front, and returns undefined', async () => {
  const env = createWorldEnv({ headPos: { x: 10, y: 1.7, z: -5 }, headYaw: 0 });
  try {
    const { core, panel } = await bootSnippetPlayer(env);
    assert.ok(panel, 'in-world playlist panel created');
    assert.equal(panel.karaoke, false, 'playlist mode by default');
    assert.equal(panel.visible, false, 'starts closed');

    // Open in front of local player, even before WatchTransform/pose-update has fired (standing still).
    const ret = env.win.FireVPlayer.openPlaylist();
    assert.strictEqual(ret, undefined, 'must return undefined (no Promise, JSON-safe)');
    assert.strictEqual(JSON.stringify({ ok: true, ret }), '{"ok":true}');
    await env.flush(10);

    assert.equal(panel.visible, true, 'panel is now open');
    assert.equal(panel.placement, 'front', 'panel opened in front of local player');
    assert.equal(panel.mover.networkId, 'FireVPlayer_PlaylistHandle_u-local', 'handle is local to this player');
    // Facing yaw 0 (+Z): 0.9 m ahead of (10, 1.7, -5) is ~(10, 1.6, -4.1).
    assert.ok(Math.abs(panel.root.transform.localPosition.x - 10) < 0.05);
    assert.ok(Math.abs(panel.root.transform.localPosition.y - 1.6) < 0.05);
    assert.ok(Math.abs(panel.root.transform.localPosition.z - (-4.1)) < 0.05);
    assert.ok(normAngleDiff(panel.root.transform.localEulerAngles.y, 0) < 1);

    // Turning away (> 45 deg, without WatchTransform firing — live pose via freshHeadPose):
    // pressing again brings the panel round instead of closing it.
    env.setHeadPose({ x: 10, y: 1.7, z: -5 }, 90);
    await env.advance(700); // past 600ms click debounce
    const ret2 = env.win.FireVPlayer.openPlaylist();
    assert.strictEqual(ret2, undefined);
    await env.flush(10);

    assert.equal(panel.visible, true, 'stays open and comes round when turned away');
    assert.equal(panel.placement, 'front');
    // Facing yaw 90 (+X): 0.9 m ahead of (10, 1.7, -5) is ~(10.9, 1.6, -5).
    assert.ok(Math.abs(panel.root.transform.localPosition.x - 10.9) < 0.05);
    assert.ok(Math.abs(panel.root.transform.localPosition.z - (-5)) < 0.05);
    assert.ok(normAngleDiff(panel.root.transform.localEulerAngles.y, 90) < 1);

    // Pressing again while still facing it (within 45 deg, e.g. yaw 110) closes the panel.
    env.setHeadPose({ x: 10, y: 1.7, z: -5 }, 110);
    await env.advance(700);
    const ret3 = env.win.FireVPlayer.openPlaylist();
    assert.strictEqual(ret3, undefined);
    await env.flush(10);
    assert.equal(panel.visible, false, 'closes on another press while in front');

    // If opened beside the screen ('home'), FireVPlayer.openPlaylist() brings it in front.
    await env.advance(700);
    core.openPlaylist();
    await env.flush(10);
    assert.equal(panel.visible, true);
    assert.equal(panel.placement, 'home');

    await env.advance(700);
    env.win.FireVPlayer.openPlaylist();
    await env.flush(10);
    assert.equal(panel.visible, true);
    assert.equal(panel.placement, 'front', 'brings an open home panel to front');
  } finally {
    env.cleanup();
  }
});

test('karaoke mode opens the Singers panel, and works across an in-world mode switch', async () => {
  const env = createWorldEnv({ headPos: { x: 2, y: 1.6, z: 3 }, headYaw: 180 });
  try {
    const { core, panel } = await bootSnippetPlayer(env, { karaoke: 'true' });
    assert.ok(panel, 'panel exists in karaoke mode');
    assert.equal(panel.karaoke, true, 'Singers panel in karaoke mode');

    env.win.FireVPlayer.openPlaylist();
    await env.flush(10);
    assert.equal(panel.visible, true);
    assert.equal(panel.placement, 'front');
    assert.equal(panel.karaoke, true, 'opened Singers panel in front');

    // Close it, then switch mode to playlist and back to karaoke.
    await env.advance(700);
    env.win.FireVPlayer.openPlaylist();
    await env.flush(10);
    assert.equal(panel.visible, false);

    await env.settle(core.switchMode('playlist'));
    await env.advance(20);
    assert.equal(core.playlistPanel.karaoke, false);

    await env.advance(700);
    env.win.FireVPlayer.openPlaylist();
    await env.flush(10);
    assert.equal(core.playlistPanel.visible, true);
    assert.equal(core.playlistPanel.placement, 'front');
    assert.equal(core.playlistPanel.karaoke, false);

    // Close, then switch back to karaoke and call openPlaylist() right while panel is rebuilding.
    await env.advance(700);
    env.win.FireVPlayer.openPlaylist();
    await env.flush(10);
    assert.equal(core.playlistPanel.visible, false);

    const origSetup = core.setupPlaylistPanel.bind(core);
    let releaseRebuild;
    const rebuildGate = new Promise(r => { releaseRebuild = r; });
    core.setupPlaylistPanel = async () => {
      await rebuildGate;
      return origSetup();
    };
    const sw = core.switchMode('karaoke');
    await env.flush(4);
    assert.equal(core.playlistPanel, null, 'panel is mid-rebuild');

    // Press during mode-switch rebuild: queued and opens Singers panel once rebuilt.
    await env.advance(700);
    env.win.FireVPlayer.openPlaylist();
    releaseRebuild();
    await env.settle(sw);
    await env.advance(20);
    assert.equal(core.playlistPanel.karaoke, true);
    assert.equal(core.playlistPanel.visible, true, 'queued press opened rebuilt Singers panel');
    assert.equal(core.playlistPanel.placement, 'front');
  } finally {
    env.cleanup();
  }
});

test('works with hand controls, screen buttons, and Playlist buttons all off, far away, on desktop and in VR', async () => {
  const configs = [
    {
      label: 'all buttons off + spatial off + legacy playlist-ui="page" (VR)',
      isVR: true,
      attrs: {
        'hand-controls': 'false',
        'hand-controls-playlist': 'false',
        'button-playlist': 'false',
        'reload-button': 'false',
        'play-pause-button': 'false',
        'button-scale': '0 0 0',
        spatial: 'false',
        'playlist-ui': 'page'
      }
    },
    {
      label: 'hand-controls-place="off" + extra row without playlist button (Desktop)',
      isVR: false,
      attrs: {
        'hand-controls': 'true',
        'hand-controls-place': 'off',
        'hand-controls-playlist': 'false',
        'button-playlist': 'false',
        'button-2-position': '5 1 0',
        'button-2-playlist': 'false',
        'reload-button': 'false',
        'play-pause-button': 'false',
        'button-scale': '0 0 0',
        spatial: 'false'
      }
    },
    {
      label: 'karaoke with all buttons off + pose-update fallback without AttachedObject (Desktop)',
      isVR: false,
      noAttachedObject: true,
      noUnityTransform: true,
      attrs: {
        karaoke: 'true',
        'hand-controls': 'false',
        'hand-controls-playlist': 'false',
        'button-playlist': 'false',
        'reload-button': 'false',
        'play-pause-button': 'false',
        'button-scale': '0 0 0',
        spatial: 'false'
      }
    }
  ];

  for (const cfg of configs) {
    const farPos = { x: 120, y: 15, z: -80 };
    const env = createWorldEnv({
      isVR: cfg.isVR,
      noAttachedObject: cfg.noAttachedObject,
      noUnityTransform: cfg.noUnityTransform,
      headPos: farPos,
      headYaw: -90
    });
    try {
      const { core, panel } = await bootSnippetPlayer(env, cfg.attrs);
      assert.ok(panel, `${cfg.label}: panel must be set up`);
      assert.equal(core.handControls || null, null, `${cfg.label}: no hand controls built`);
      assert.equal(core.playlistButtonHolder || null, null, `${cfg.label}: no screen Playlist button built`);
      assert.ok(core.onHeadPose, `${cfg.label}: pose-update head tracking is active`);

      if (cfg.noAttachedObject) {
        env.emitPoseUpdate(farPos, -90);
      } else {
        assert.ok(core.headMarker, `${cfg.label}: head marker is attached`);
        assert.ok(
          env.attached.some(a => a.point === 0 && a.go === core.headMarker),
          `${cfg.label}: head marker attached to HEAD bone`
        );
      }

      const ret = env.win.FireVPlayer.openPlaylist();
      assert.strictEqual(ret, undefined);
      await env.flush(10);

      assert.equal(panel.visible, true, `${cfg.label}: panel opened`);
      assert.equal(panel.placement, 'front', `${cfg.label}: opened in front of player`);
      assert.equal(panel.karaoke, cfg.attrs.karaoke === 'true', `${cfg.label}: correct mode`);
      // Facing -90 (-X): 0.9 m ahead of (120, 15, -80) is (119.1, y, -80).
      assert.ok(
        Math.abs(panel.root.transform.localPosition.x - 119.1) < 0.05,
        `${cfg.label}: panel x near far player (${panel.root.transform.localPosition.x})`
      );
      assert.ok(
        Math.abs(panel.root.transform.localPosition.z - (-80)) < 0.05,
        `${cfg.label}: panel z near far player (${panel.root.transform.localPosition.z})`
      );
    } finally {
      env.cleanup();
    }
  }
});

test('early press before player is ready: opens within 15s, drops after 15s, keeps latest press, respects startup mode override', async () => {
  // 1) Ready within 15s (at 14.5s) -> opens once in front, honoring startup karaoke override.
  const env1 = createWorldEnv({
    headPos: { x: 0, y: 1.6, z: 0 },
    headYaw: 0,
    spaceStateProtected: { 'fire-v-player-mode': 'karaoke' }
  });
  try {
    const releaseCore = env1.gateScript('core');
    env1.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env1.runScript('snippet');
    await env1.advance(100);
    assert.equal(env1.win.videoPlayerCore, undefined, 'core not loaded yet');

    const ret = env1.win.FireVPlayer.openPlaylist();
    assert.strictEqual(ret, undefined);
    assert.ok(env1.logs.some(([lvl, m]) => lvl === 'log' && /not ready yet/i.test(m)));

    await env1.advance(14500);
    releaseCore();
    for (let i = 0; i < 40 && !(env1.win.playlistPlayerInstance || env1.win.karaokePlayerInstance); i++) {
      await env1.advance(5);
    }
    const inst = env1.win.playlistPlayerInstance || env1.win.karaokePlayerInstance;
    await env1.settle(inst.ready);
    await env1.advance(20);

    const panel = env1.win.videoPlayerCore.playlistPanel;
    assert.equal(panel.karaoke, true, 'opened Singers panel from admin startup override');
    assert.equal(panel.visible, true, 'queued press opened panel when ready within 15s');
    assert.equal(panel.placement, 'front');
  } finally {
    env1.cleanup();
  }

  // 2) Ready after > 15s (at 15.2s) -> dropped, logs why, does NOT open when later ready.
  const env2 = createWorldEnv();
  try {
    const releaseCore = env2.gateScript('core');
    env2.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env2.runScript('snippet');
    await env2.advance(50);

    env2.win.FireVPlayer.openPlaylist();
    await env2.advance(15200);
    assert.ok(
      env2.logs.some(([lvl, m]) => lvl === 'warn' && /not become ready in time|dropping/i.test(m)),
      'logs why expired press was dropped'
    );

    releaseCore();
    await env2.settle((env2.win.playlistPlayerInstance || env2.win.karaokePlayerInstance).ready);
    await env2.advance(20);
    assert.equal(env2.win.videoPlayerCore.playlistPanel.visible, false, 'expired press must not open panel');
  } finally {
    env2.cleanup();
  }

  // 3) Multiple early presses (t=0s, then t=10s) -> latest press refreshes 15s window and opens ONCE at t=18s.
  const env3 = createWorldEnv({ readyState: 'loading' });
  try {
    const releaseCore = env3.gateScript('core');
    env3.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env3.runScript('snippet');
    // Before DOMContentLoaded has even fired:
    assert.strictEqual(env3.win.FireVPlayer.openPlaylist(), undefined); // t=0
    await env3.advance(10000);
    env3.sandbox.document.readyState = 'complete';
    env3.sandbox.document.emit('DOMContentLoaded');
    await env3.advance(50);
    assert.strictEqual(env3.win.FireVPlayer.openPlaylist(), undefined); // t=10.05s -> expires at t=25.05s
    await env3.advance(8000); // t=18.05s: first press would have expired, latest is 8s old

    releaseCore();
    for (let i = 0; i < 40 && !(env3.win.playlistPlayerInstance || env3.win.karaokePlayerInstance); i++) {
      await env3.advance(5);
    }
    let openCalls = 0;
    const core = env3.win.videoPlayerCore;
    const origOpen = core.openPlaylist.bind(core);
    core.openPlaylist = where => {
      openCalls++;
      return origOpen(where);
    };
    await env3.settle((env3.win.playlistPlayerInstance || env3.win.karaokePlayerInstance).ready);
    await env3.advance(20);

    const panel = env3.win.videoPlayerCore.playlistPanel;
    assert.equal(openCalls, 1, 'multiple early presses flush exactly once');
    assert.equal(panel.visible, true, 'latest early press stays valid and opens once');
    assert.equal(panel.placement, 'front');
  } finally {
    env3.cleanup();
  }

  // 4) Early press survives a stale-build double-load of core.js before startup completes.
  const env4 = createWorldEnv();
  try {
    const releasePanel = env4.gateScript('playlist-panel');
    env4.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env4.runScript('snippet');
    for (let i = 0; i < 40 && !env4.win.videoPlayerCore; i++) await env4.advance(5);

    // Queue press while core is still setting up, then load core.js a second time as happens on stale-build reload.
    env4.win.FireVPlayer.openPlaylist();
    const firstCore = env4.win.videoPlayerCore;
    assert.ok(firstCore);
    // Re-running core.js replaces window.videoPlayerCore; restore the active running core as base-player would have used it.
    env4.runScript('core');
    env4.win.videoPlayerCore = firstCore;

    releasePanel();
    await env4.settle(env4.win.playlistPlayerInstance.ready);
    await env4.advance(20);
    assert.equal(firstCore.playlistPanel.visible, true, 'pending press survived core.js reload');
    assert.equal(firstCore.playlistPanel.placement, 'front');
  } finally {
    env4.cleanup();
  }
});

test('destroyed player: clears pending timers on destroy, logs and leaves zero timers after destroy, works again on restart', async () => {
  const env = createWorldEnv({ noSpaceStateGetAll: true, noGetRoomInfo: true });
  try {
    const releasePanel = env.gateScript('playlist-panel');
    env.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env.runScript('snippet');
    // Pump until core is initialized and waiting at the playlist-panel script gate.
    for (let i = 0; i < 60 && !(env.win.videoPlayerCore && env.win.videoPlayerCore.screenReady); i++) {
      await env.advance(5);
    }
    assert.ok(env.win.videoPlayerCore, 'core should be running before destroy');

    // Queue an early press (creates the 15s pending timer), then destroy the player before ready.
    const countBefore = env.timers.size;
    env.win.FireVPlayer.openPlaylist();
    assert.equal(env.timers.size, countBefore + 1, 'early press schedules exactly one 15s timer');
    assert.ok([...env.timers.values()].some(t => t.ms === 15000), '15s pending timer is registered');

    env.win.cleanupVideoPlayer();
    assert.equal(env.timers.size, 0, 'destroy() must leave zero timers behind');

    // Calling FireVPlayer.openPlaylist() after destroy: never throws, returns undefined, logs why, creates zero timers.
    const warnBefore = env.logs.filter(([lvl]) => lvl === 'warn').length;
    const ret = env.win.FireVPlayer.openPlaylist();
    assert.strictEqual(ret, undefined);
    assert.equal(env.timers.size, 0, 'calling openPlaylist() after destroy leaves zero timers');
    assert.ok(
      env.logs.slice(warnBefore).some(([lvl, m]) => lvl === 'warn' && /destroyed/i.test(m)),
      'logs why panel cannot open after destroy'
    );

    // Release the old script gate; nothing should break or open.
    releasePanel();
    await env.advance(16000);
    assert.equal(env.timers.size, 0);

    // Starting a new player after destroy works again.
    const source = {
      src: 'https://vidya.test/playlist.js',
      getAttribute: k => (k === 'space-screen' || k === 'youtube-native' ? 'false' : null)
    };
    const inst2 = await env.win.FireVPlayer.startPlayer(source, 'playlist');
    await env.settle(inst2.ready);
    await env.advance(20);

    env.win.FireVPlayer.openPlaylist();
    await env.flush(10);
    assert.equal(env.win.videoPlayerCore.playlistPanel.visible, true, 'works again after a new player starts');
    assert.equal(env.win.videoPlayerCore.playlistPanel.placement, 'front');
  } finally {
    env.cleanup();
  }
});

test('blocked viewer: press does nothing silently, and becoming blocked cancels a pending early press', async () => {
  // 1) Already blocked when pressing openPlaylist()
  const env1 = createWorldEnv();
  try {
    const { core, panel } = await bootSnippetPlayer(env1);
    core.setBlocked(true);
    const logsBefore = env1.logs.length;
    const noticesBefore = env1.screenNotices().length;
    const timersBefore = env1.timers.size;

    const ret = env1.win.FireVPlayer.openPlaylist();
    assert.strictEqual(ret, undefined);
    await env1.flush(10);

    assert.equal(panel.visible, false, 'blocked viewer cannot open panel');
    assert.equal(env1.logs.length, logsBefore, 'blocked press logs nothing');
    assert.equal(env1.screenNotices().length, noticesBefore, 'blocked press shows no screen notice');
    assert.equal(env1.timers.size, timersBefore, 'blocked press starts no timer');
  } finally {
    env1.cleanup();
  }

  // 2) Early press queued, then SET_BLOCKED arrives before ready -> pending press is cancelled and does not open.
  const env2 = createWorldEnv();
  try {
    const releasePanel = env2.gateScript('playlist-panel');
    env2.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env2.runScript('snippet');
    for (let i = 0; i < 60 && !(env2.win.videoPlayerCore && env2.win.videoPlayerCore.screenReady); i++) {
      await env2.advance(5);
    }

    const beforePress = env2.timers.size;
    env2.win.FireVPlayer.openPlaylist();
    assert.equal(env2.timers.size, beforePress + 1, 'early press queued timer');
    env2.win.videoPlayerCore.setBlocked(true);
    assert.ok(![...env2.timers.values()].some(t => t.ms === 15000), 'blocking clears pending 15s timer');

    // Pressing again while blocked AND still not ready must add no timer and log nothing.
    const logsWhileBlocked = env2.logs.length;
    const timersWhileBlocked = env2.timers.size;
    assert.strictEqual(env2.win.FireVPlayer.openPlaylist(), undefined);
    assert.equal(env2.timers.size, timersWhileBlocked, 'blocked early press schedules no timer');
    assert.equal(env2.logs.length, logsWhileBlocked, 'blocked early press logs nothing');

    releasePanel();
    await env2.settle(env2.win.playlistPlayerInstance.ready);
    await env2.advance(20);
    assert.equal(env2.win.videoPlayerCore.playlistPanel.visible, false, 'cancelled early press must not open for blocked viewer');
  } finally {
    env2.cleanup();
  }
});

test('never throws and logs why when UI Kit is missing, panel fails to build, or core.openPlaylist/console throws', async () => {
  // 1) Missing UI Kit: early press + later press both log why, show screen notice, and never throw.
  const env1 = createWorldEnv({ noUiKit: true });
  try {
    const releaseCore = env1.gateScript('core');
    env1.addSnippet({ 'space-screen': 'false', 'youtube-native': 'false' });
    env1.runScript('snippet');
    await env1.advance(50);

    // Early press before ready
    assert.strictEqual(env1.win.FireVPlayer.openPlaylist(), undefined);
    releaseCore();
    await env1.settle(env1.win.playlistPlayerInstance.ready);
    await env1.advance(20);

    assert.ok(env1.logs.some(([lvl, m]) => lvl === 'warn' && /UI Kit/i.test(m)), 'logs missing UI Kit on flushed press');
    assert.ok(env1.screenNotices().length >= 1, 'shows screen notice on flushed press');

    // Later press after ready
    await env1.advance(700);
    assert.strictEqual(env1.win.FireVPlayer.openPlaylist(), undefined);
    assert.ok(env1.screenNotices().length >= 2, 'shows screen notice on later press too');
  } finally {
    env1.cleanup();
  }

  // 2) playlist-panel.js fails to load -> logs why, shows screen notice, never throws.
  const env2 = createWorldEnv({ failScripts: new Set(['playlist-panel']) });
  try {
    await bootSnippetPlayer(env2);
    assert.equal(env2.win.videoPlayerCore.playlistPanelFailed, true);
    let ret;
    assert.doesNotThrow(() => { ret = env2.win.FireVPlayer.openPlaylist(); });
    assert.strictEqual(ret, undefined);
    assert.ok(env2.logs.some(([lvl, m]) => lvl === 'warn' && /failed to build/i.test(m)));
    assert.ok(env2.screenNotices().length >= 1);
  } finally {
    env2.cleanup();
  }

  // 3) core.openPlaylist throws synchronously and console throws -> still returns undefined and never throws.
  const env3 = createWorldEnv({
    console: {
      log() { throw new Error('console.log broken'); },
      warn() { throw new Error('console.warn broken'); },
      error() { throw new Error('console.error broken'); }
    }
  });
  try {
    env3.runScript('core');
    env3.win.videoPlayerCore.playlistPanel = { toggle() {} };
    env3.win.videoPlayerCore.openPlaylist = () => { throw new Error('boom'); };
    let ret;
    assert.doesNotThrow(() => { ret = env3.win.FireVPlayer.openPlaylist(); });
    assert.strictEqual(ret, undefined);
  } finally {
    env3.cleanup();
  }
});

test('available immediately after every player script, in any load order, and after double loads', async () => {
  // 1) Each entry/bootstrap/core script standalone installs FireVPlayer.openPlaylist immediately.
  for (const name of ['snippet', 'playlist', 'karaoke', 'playlist-player', 'base-player', 'core']) {
    const env = createWorldEnv({ readyState: 'loading' });
    try {
      const scriptEl = { src: `https://vidya.test/${name}.js`, getAttribute: () => null };
      env.runScript(name, scriptEl);
      assert.equal(typeof env.win.FireVPlayer, 'object', `${name}.js creates window.FireVPlayer`);
      assert.equal(
        typeof env.win.FireVPlayer.openPlaylist,
        'function',
        `${name}.js installs FireVPlayer.openPlaylist immediately`
      );
      assert.strictEqual(env.win.FireVPlayer.openPlaylist(), undefined, `${name}.js openPlaylist() returns undefined`);

      // Loading the same script a second time keeps openPlaylist working and preserves state.
      env.runScript(name, scriptEl);
      assert.equal(
        typeof env.win.FireVPlayer.openPlaylist,
        'function',
        `${name}.js loaded twice keeps FireVPlayer.openPlaylist`
      );
    } finally {
      env.cleanup();
    }
  }

  // 2) Arbitrary load orders (including companion scripts creating FireVPlayer.builds first) + double loads
  //    preserve an early press queued after the very first script.
  const orders = [
    ['commands', 'playlist', 'playlist-player', 'base-player', 'core'],
    ['i18n', 'base-player', 'playlist-player', 'core'],
    ['core', 'base-player', 'playlist-player', 'snippet'],
    ['playlist-player', 'playlist-player', 'base-player', 'base-player', 'core', 'core']
  ];
  for (const order of orders) {
    const env = createWorldEnv({ readyState: 'loading', onScriptAppend: () => true });
    try {
      let queued = false;
      for (const name of order) {
        const scriptEl = { src: `https://vidya.test/${name}.js`, getAttribute: () => null };
        env.runScript(name, scriptEl);
        if (!queued && env.win.FireVPlayer && typeof env.win.FireVPlayer.openPlaylist === 'function') {
          env.win.FireVPlayer.openPlaylist();
          queued = true;
        }
      }
      assert.equal(queued, true, `order [${order.join(', ')}] installed openPlaylist`);
      assert.equal(typeof env.win.FireVPlayer.openPlaylist, 'function');

      // Now finish setting up the core's panel and verify the early press from the first script flushes!
      const core = env.win.videoPlayerCore;
      core.hostUrl = 'vidya.test';
      core.hostProtocol = 'https';
      core.parseParams({ src: 'https://vidya.test/playlist.js', getAttribute: () => null });
      await env.settle(core.init());
      env.runScript('i18n');
      env.runScript('playlist-panel');
      await env.settle(core.setupPlaylistPanel());
      await env.advance(20);

      assert.equal(
        core.playlistPanel.visible,
        true,
        `order [${order.join(', ')}]: early press flushed when ready`
      );
      assert.equal(core.playlistPanel.placement, 'front');
    } finally {
      env.cleanup();
    }
  }

  // 2b) Pre-loaded base-player + playlist-player before karaoke.js (reverse order):
  //     early press queued right after base-player.js flushes once karaoke.js boots the player.
  {
    const env = createWorldEnv();
    try {
      env.runScript('i18n');
      env.runScript('base-player');
      assert.strictEqual(env.win.FireVPlayer.openPlaylist(), undefined);
      env.runScript('playlist-player');
      env.runScript('playlist-player'); // double load
      const scriptEl = {
        src: 'https://vidya.test/karaoke.js',
        getAttribute: k => (k === 'space-screen' || k === 'youtube-native' ? 'false' : null)
      };
      env.runScript('karaoke', scriptEl);
      for (let i = 0; i < 40 && !env.win.karaokePlayerInstance; i++) await env.advance(5);
      await env.settle(env.win.karaokePlayerInstance.ready);
      await env.advance(20);
      assert.equal(env.win.videoPlayerCore.playlistPanel.visible, true, 'reverse load order flushed early press');
      assert.equal(env.win.videoPlayerCore.playlistPanel.karaoke, true, 'reverse load order opened Singers panel');
      assert.equal(env.win.videoPlayerCore.playlistPanel.placement, 'front');
    } finally {
      env.cleanup();
    }
  }

  // 3) Real script-tag entry points (playlist.js and karaoke.js) end-to-end with early press.
  for (const entryName of ['playlist', 'karaoke']) {
    const env = createWorldEnv();
    try {
      const releaseCore = env.gateScript('core');
      const scriptEl = {
        src: `https://vidya.test/${entryName}.js`,
        getAttribute: k => (k === 'space-screen' || k === 'youtube-native' ? 'false' : null)
      };
      env.runScript(entryName, scriptEl);
      // Immediately callable right after playlist.js / karaoke.js executes, before playlist-player/core load!
      assert.strictEqual(env.win.FireVPlayer.openPlaylist(), undefined);

      for (let i = 0; i < 20 && !env.win.FireVPlayer.startPlayer; i++) await env.advance(5);
      releaseCore();
      for (let i = 0; i < 40 && !(env.win.playlistPlayerInstance || env.win.karaokePlayerInstance); i++) {
        await env.advance(5);
      }
      const inst = env.win.playlistPlayerInstance || env.win.karaokePlayerInstance;
      await env.settle(inst.ready);
      await env.advance(20);

      const panel = env.win.videoPlayerCore.playlistPanel;
      assert.equal(panel.visible, true, `${entryName}.js early press opens panel when ready`);
      assert.equal(panel.placement, 'front');
      assert.equal(panel.karaoke, entryName === 'karaoke', `${entryName}.js opens right mode`);
    } finally {
      env.cleanup();
    }
  }
});
