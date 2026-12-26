'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, loadPlayer } = require('./browser-scripts.js');

// A player as a world has it once its settings are read, with what it sends its screen kept.
function player(Core, volume = 45, extra = {}) {
  const core = new Core();
  Core.volumeShare().cores.add(core); // as init does
  core.sent = [];
  Object.assign(core, {
    params: { volume, spatial: 'false' }, tempVolume: volume,
    initialUrl: 'https://player.test/?volume=45', updateHandVolume() {}, sendPreviewToPage() {}, recieveBrowserMessage() {},
    sendBrowserMessage(msg) { core.sent.push([msg.data, msg.type]); return Promise.resolve(); }
  }, extra);
  return core;
}

test('a volume scale multiplies the volume and the distance fade, and leaves the setting alone', () => {
  const { Core } = load();
  const core = player(Core);
  core.setVolumeScale(0.75);
  core.setVolumeScale(0.75); // nothing new to send
  assert.equal(core.browserUrl(), 'https://player.test/?volume=34'); // a screen made now starts at it
  core.params.spatial = 'true';
  core.spatialFade = 0.5;
  core.setVolumeScale(0.5);
  core.setVolumeScale(7); // clamped to 1
  core.setVolumeScale(-1); // and to 0
  assert.deepEqual(core.sent, [[34, 'world'], [11, 'world'], [23, 'world'], [0, 'world']]);
  assert.equal(core.params.volume, 45);
});

test('a volume scale reaches every player, and ones made later, but not removed ones', () => {
  const { Core, sandbox } = load();
  const a = player(Core), b = player(Core, 80), gone = player(Core);
  gone.destroyed = true;
  a.setVolumeScale(0.5);
  assert.deepEqual([a.sent, b.sent, gone.sent], [[[23, 'world']], [[40, 'world']], []]);
  // A core.js loaded again makes its own class: the scale is the page's.
  const later = player(Core, 60);
  assert.equal(later.heardVolume(), 30);
  assert.equal(sandbox.window.__fvpVolume.scale, 0.5);
  // One not set up yet (its settings unread) is left until it is.
  const early = new Core();
  early.setVolumeScale(1);
  assert.deepEqual(a.sent.at(-1), [45, 'world']);
});

test('a volume scale that is not a number is ignored', () => {
  const { Core, sandbox } = load();
  sandbox.console = { log() {}, warn() {} };
  const core = player(Core);
  for (const bad of [NaN, undefined, null, '0.5', Infinity]) core.setVolumeScale(bad);
  assert.deepEqual(core.sent, []);
  assert.equal(core.heardVolume(), 45);
});

test('a blocked viewer stays at full volume whatever the scale', () => {
  const { Core } = load();
  const core = player(Core, 100, { blocked: true });
  core.setVolumeScale(0);
  assert.deepEqual(core.sent, []);
  assert.equal(core.browserUrl(), 'https://player.test/?volume=100');
});

test('a scale put back to 1 while the page was loading reaches the page once it is up', () => {
  const { Core, Commands } = load();
  const core = player(Core, 45, { browser: {} });
  core.setVolumeScale(0);
  core.setVolumeScale(1);
  core.sent.length = 0;
  core.onBrowserMessage({ detail: { path: Commands.SCREEN_PAGE_READY } });
  assert.deepEqual(core.sent, [[45, 'world']]);
});

test('the distance fade shows its notice unless the world hides it; a world\'s scale never does', () => {
  for (const [setting, expected] of [['true', ['vol: 45%', '(spatial) vol: 34%', 'vol: 50%']], ['false', ['vol: 45%', 'vol: 50%']]]) {
    const { Player, Commands } = loadPlayer();
    const shown = [];
    let volume = 0;
    const page = Object.assign(Object.create(Player.prototype), {
      core: { params: { 'spatial-toasts': setting }, showToast(text) { shown.push(text); } },
      player: { getVolume: () => volume, setVolume(v) { volume = v; }, unMute() {}, mute() {} },
      sendBrowserMessage() {}
    });
    const send = (data, type) => {
      page.parseMessage(JSON.stringify({ path: Commands.SET_VOLUME, data, type }));
      assert.equal(volume, data); // heard either way
    };
    send(45);
    send(20, 'world');
    send(34, 'spatial');
    if (page.spatialUpdateTimeout) { page.spatialUpdateTimeout._onTimeout(); clearTimeout(page.spatialUpdateTimeout); }
    send(50);
    assert.deepEqual(shown, expected);
  }
});

test('startup checks accept progress inside the window but still fall back on a frozen clock', () => {
  const { sandbox, FireNativeScreen } = load();
  let check;
  sandbox.setTimeout = fn => { check = fn; return 1; };
  const screen = Object.assign(Object.create(FireNativeScreen.prototype), {
    vp: { time: 10 }, youtubeId: 'video', held: () => false, isPreview: () => false,
    retryEarlierSound: () => false, toBrowser(reason) { this.reason = reason; }
  });
  screen.watchStart(100, 2);
  screen.lastAdvancedAt = 200;
  check();
  assert.equal(screen.reason, undefined);
  screen.watchStart(300, 2);
  check();
  assert.equal(screen.reason, 'never started');
});

test("a world's scale drops a distance fade notice still to come, and the next fade still shows one", () => {
  const { Player } = loadPlayer();
  const shown = [];
  let volume = 0;
  const page = Object.assign(Object.create(Player.prototype), {
    core: { params: { volume: 34 }, showToast(text) { shown.push(text); } },
    player: { getVolume: () => volume, setVolume(v) { volume = v; } }
  });
  page.setVolume('spatial');
  const pending = page.spatialUpdateTimeout;
  page.core.params.volume = 20;
  page.setVolume('world');
  assert.equal(pending._destroyed, true);
  page.core.params.volume = 15;
  page.setVolume('spatial');
  page.spatialUpdateTimeout._onTimeout();
  clearTimeout(page.spatialUpdateTimeout);
  assert.deepEqual(shown, ['(spatial) vol: 15%']);
});

test('a volume change while the world\'s player is being made is on it once made', async () => {
  const { sandbox, FireNativeScreen, Commands } = load();
  sandbox.BS = { VideoPlayer: class {} };
  let screen;
  const core = {
    inWorld: () => true, screenTransform: () => ({}), makeObject: async () => ({}), bsComponent: (type, settings) => ({ type, settings }),
    async addComponent(go, c) {
      if (c.type === 'VideoPlayer') screen.handle({ path: Commands.SET_VOLUME, data: 0, type: 'world' }); // left the area meanwhile
      return { volume: c.settings.volume };
    }
  };
  screen = Object.assign(Object.create(FireNativeScreen.prototype), {
    core, link: 'https://files.test/clip.mp4', volume: 45, muted: false, startedAt: performance.now(), traceUntil: 0,
    checkSize() {}, findHome: () => null, updateOverlay() {}, updateCaptions() {}, updateSecondScreens() {}, held: () => false,
    size: () => [1, 1], startPolling() {}
  });
  await screen.create();
  clearInterval(screen.overlayTimer);
  assert.equal(screen.vp.volume, 0);
});

test('a player made but never started (an old core.js, loaded again) gets no volume scale', () => {
  const { Core, sandbox } = load();
  new Core();
  const used = new Core();
  used.checkBuildMarks = () => { throw new Error('far enough'); };
  return assert.rejects(used.init(), /far enough/).then(() => {
    assert.deepEqual([...sandbox.window.__fvpVolume.cores], [used]);
  });
});
