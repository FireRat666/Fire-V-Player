'use strict';
// A direct file whose picture is too big for the world's video player goes to the browser screen
// (native-video.js checkSize), whether it's found during the setup or once the player has loaded.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./browser-scripts.js');

const FILE = 'https://files.test/clip.mp4';

// A screen whose size check has started: `el` is its video element, `sent` the links that went to the browser.
function setup(link = FILE, fields = {}) {
  const s = load();
  const made = [], sent = [];
  s.sandbox.document = {
    createElement() {
      const el = { src: '', loads: 0, removeAttribute() { this.src = ''; }, load() { this.loads++; } };
      made.push(el);
      return el;
    }
  };
  const core = { playFileInBrowser(l, why) { sent.push([l, why]); }, forgetObjects() {}, destroyObject() {} };
  const screen = Object.create(s.FireNativeScreen.prototype);
  Object.assign(screen, { core, link, youtubeId: null, bilibili: null, destroyed: false, prepared: false, showOverlay() {} }, fields);
  screen.checkSize();
  return { s, core, screen, sent, made, el: made[0] };
}
function size(el, w, h) {
  const loaded = el.onloadedmetadata;
  Object.assign(el, { videoWidth: w, videoHeight: h });
  loaded();
}

test('a file too wide or too tall goes to the browser, once', () => {
  for (const [w, h] of [[824, 1464], [2560, 1440], [1922, 800]]) {
    const { screen, sent, el } = setup();
    assert.equal(el.src, FILE);
    assert.equal(el.preload, 'metadata');
    size(el, w, h);
    assert.deepEqual(sent, [[FILE, 'too big']]);
    assert.equal(screen.warned, true); // create() stops where it is
    assert.equal(screen.overlayDone, true);
    assert.equal(el.src, ''); // the file let go of
    screen.toBrowser('not loaded in time');
    assert.equal(sent.length, 1);
    screen.destroy();
  }
});

test('a file that fits, has no picture or can\'t be read stays on the world\'s player', () => {
  for (const [w, h] of [[1920, 1088], [1920, 1080], [0, 0]]) {
    const { screen, sent, el } = setup();
    size(el, w, h);
    assert.equal(sent.length, 0);
    assert.ok(!screen.warned);
    assert.equal(el.src, '');
  }
  const { screen, sent, el } = setup();
  el.onerror();
  assert.equal(sent.length, 0);
  assert.ok(!screen.warned);
  assert.equal(el.src, '');
});

test('a size that comes after the screen has gone does nothing, and YouTube and Bilibili aren\'t checked', () => {
  const { screen, sent, el } = setup();
  const late = el.onloadedmetadata;
  screen.destroy();
  assert.equal(el.src, '');
  Object.assign(el, { videoWidth: 824, videoHeight: 1464 });
  late();
  assert.equal(sent.length, 0);
  assert.equal(setup(FILE, { youtubeId: 'dQw4w9WgXcQ' }).made.length, 0);
  assert.equal(setup(FILE, { bilibili: { id: 'BV1' } }).made.length, 0);
});

test('found once loaded and held for the room: the screen goes, its ready report with it, and the browser takes over', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); // before the scripts load, so they get these
  const { s, screen, el } = setup(FILE, { prepared: true, vp: { unityId: '7' } });
  t.mock.method(console, 'log', () => {});
  const core = Object.create(s.Core.prototype);
  const messages = [], notices = [], browsers = [];
  const track = { link: FILE };
  Object.assign(core, {
    screenReady: true, nativeScreen: screen, player: { playlist: [track], currentTrack: 0, lastStartTime: 5 },
    sendMessage(m) { messages.push(m); return true; }, notice(n) { notices.push(n); }, isStandaloneDevice: () => false,
    forgetObjects() {}, destroyObject() {}, inWorld: () => true, allowUntrusted: true, params: {},
    needsClickableScreen: () => false, wantsRealAudio: () => false, browserUrl: () => 'page',
    createBrowser(url) { this.browser = { url }; browsers.push(url); }
  });
  s.sandbox.window.isBanter = true;
  s.sandbox.BS = { VideoPlayer: class {} };
  screen.core = core;
  assert.equal(core.wantsNativeScreen(FILE), true);
  screen.reportReadySoon();
  size(el, 824, 1464);
  t.mock.timers.tick(10000);
  assert.equal(messages.length, 0); // the browser page says when it's ready instead
  assert.equal(screen.destroyed, true);
  assert.equal(core.nativeScreen, null);
  assert.deepEqual(browsers, ['page']);
  assert.equal(notices.length, 1);
  assert.equal(core.wantsNativeScreen(FILE), false); // and it stays there
});
