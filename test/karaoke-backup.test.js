'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load, loadPlayer } = require('./browser-scripts.js');

const id = 'Ug_OM0WzVmA';
const link = 'https://www.youtube.com/watch?v=' + id;
const copies = [
  'https://fsn1.your-objectstorage.com/ksync/videos/Ug_OM0WzVmA.mp4',
  'https://ksync.arcanescripts.com/video/redir-id/Ug_OM0WzVmA',
  'https://videos.karaokecentral.com/Ug_OM0WzVmA.mp4'
];

function viewer() {
  const { sandbox, Core, Commands, setScreenClass } = load();
  const probes = [], sent = [];
  sandbox.window.isBanter = true;
  sandbox.BS = { Browser() {}, VideoPlayer() {} };
  sandbox.FireYouTubeResolver = class {};
  sandbox.document = { createElement(tag) {
    assert.equal(tag, 'video');
    const video = { removeAttribute() {}, load() { this.released = true; } };
    probes.push(video);
    return video;
  } };
  setScreenClass(class {
    constructor(core, link, opts) { this.link = link; this.url = opts.karaokeUrl; }
    destroy() {}
    resync() { this.synced = true; }
    hasPlayed() { return false; }
  });
  const core = Object.assign(Object.create(Core.prototype), {
    params: { 'youtube-native': 'true' }, screenReady: true, isKaraoke: true,
    player: { playlist: [{ link }, { link: 'https://youtu.be/FTVvjIExtAU' }], currentTrack: 0 },
    inWorld: () => true, syncSecondScreens() {}, handOver: () => ({}), notice() {}, showToast() {},
    removeBrowser() { this.browser = null; }, createBrowser() { this.browser = {}; },
    browserUrl: () => '', wantsRealAudio: () => false, sendMessage(m) { sent.push(m); return true; }
  });
  core.updateScreen();
  const error = () => core.browserYouTubeStuck(link, { embed: true, unavailable: true });
  return { core, probes, sent, error, Commands, sandbox };
}

function hit(probe) {
  Object.assign(probe, { duration: 262, videoWidth: 640 });
  probe.onloadedmetadata();
}

for (const [i, url] of copies.entries()) {
  test('only the viewer with both failures uses ' + url, () => {
    const { core, probes, sent, error, Commands } = viewer();
    const other = viewer();
    other.core.player = core.player;
    core.playFileInBrowser(link, 'player failed');
    assert.equal(probes.length, 0);
    error();
    error();
    assert.deepEqual(probes.map(v => v.src), copies);
    assert.ok(probes.every(v => v.muted && v.preload === 'metadata'));
    hit(probes[i]);
    assert.ok(probes.every(v => v.released));
    assert.equal(core.nativeScreen.url, url);
    assert.equal(core.nativeScreen.link, link);
    core.updateScreen({ path: Commands.HOST_SEEK });
    assert.equal(core.nativeScreen.synced, true);
    assert.equal(other.core.nativeScreen.url, undefined);
    assert.deepEqual(other.probes, []);
    assert.deepEqual(core.player.playlist[0], { link });
    assert.deepEqual(sent, []);
    assert.equal(core.unsentUnavailable, undefined);
    core.reloadScreen();
    assert.equal(core.nativeScreen.url, undefined);
  });
}

test('no probe without a native failure, or for playlist mode, live streams, Shorts or previews', () => {
  for (const kind of ['browser-only', 'playlist', 'live', 'shorts', 'preview']) {
    const { core, probes, error } = viewer();
    if (kind === 'browser-only') { core.nativeScreen = null; core.browser = {}; }
    else core.playFileInBrowser(link, kind);
    if (kind === 'playlist') core.isKaraoke = false;
    if (kind === 'preview') core.previewVideo = { link };
    error();
    assert.equal(probes.length, 0, kind);
  }
});

test('invalid media or a timeout leaves the usual YouTube retry intact', () => {
  for (const timeout of [false, true]) {
    const { core, probes, sandbox, error } = viewer();
    core.playFileInBrowser(link, 'cut off');
    let expire;
    sandbox.setTimeout = (fn, delay) => { assert.ok(delay <= 5000); expire = fn; };
    error();
    if (timeout) expire();
    else {
      probes[0].onerror();
      Object.assign(probes[1], { duration: 262, videoWidth: 0 }).onloadedmetadata();
      Object.assign(probes[2], { duration: Infinity, videoWidth: 640 }).onloadedmetadata();
    }
    assert.ok(probes.every(v => v.released));
    assert.ok(core.nativeRetried.has(link));
    assert.equal(core.nativeScreen.url, undefined);
  }
});

test('a track change or recovered embed cancels late metadata', () => {
  for (const recover of [false, true]) {
    const { core, probes, error, Commands } = viewer();
    core.playFileInBrowser(link, 'never started');
    error();
    const late = probes[0].onloadedmetadata;
    if (recover) core.recieveBrowserMessage({ path: Commands.BROWSER_YOUTUBE_STUCK, data: { link, recovered: true } });
    else { core.player.currentTrack = 1; core.updateScreen(); }
    Object.assign(probes[0], { duration: 262, videoWidth: 640 });
    late();
    assert.ok(probes.every(v => v.released));
    assert.equal(core.nativeScreen?.url, undefined);
    assert.equal(core.karaokeBackup, undefined);
  }
});

test('a failed MP4 goes back to the browser without another probe or YouTube strike', () => {
  const { core, probes, error } = viewer();
  core.playFileInBrowser(link, 'never started');
  error();
  hit(probes[1]);
  core.playFileInBrowser(link, 'player failed');
  assert.equal(core.youtubeRefusals, 1);
  assert.equal(core.nativeScreen, null);
  error();
  assert.equal(probes.length, 3);
});

test('the native screen uses the MP4 for Unity without changing the song or reporting its duration', async () => {
  const { sandbox, FireNativeScreen } = load();
  sandbox.BS = { VideoPlayer() {} };
  sandbox.setTimeout = sandbox.setInterval = () => 1;
  const settings = [];
  const core = {
    params: { volume: 10 }, player: { playlist: [{ link }], currentTrack: 0 }, inWorld: () => true,
    screenTransform: () => ({}), makeObject: async () => ({}), addComponent: async () => ({}),
    bsComponent(type, opts) { if (type === 'VideoPlayer') settings.push(opts); }
  };
  class Screen extends FireNativeScreen {
    checkSize() {} findHome() {} updateOverlay() {} applyVolume() {} trace() {} startPolling() {}
    size() { return [16, 9]; }
    duration() { return 262; }
  }
  const screen = new Screen(core, link, { karaokeUrl: copies[0] });
  await screen.ready;
  assert.equal(settings[0].url, copies[0]);
  assert.equal(screen.youtubeId, null);
  assert.equal(screen.link, link);
  screen.reportDuration();
});

test('a karaoke embed error and recovery are sent only to the local world', () => {
  const window = { O: { sendMessage() {} } };
  const { Commands, YT } = loadPlayer({ window });
  const { Player } = window;
  const messages = [];
  const p = Object.assign(Object.create(Player.prototype), {
    core: { isKaraoke: true, getId: () => id }, readyToPlay: true,
    player: { getCurrentTime: () => 0 }, currentVideo: { link, duration: 262000 },
    sendBrowserMessage: m => messages.push(m), worldLog() {}, startPlaying() {}, applyCaptions() {},
    isLiveTrack: () => false, reportLivePosition() {}
  });
  p.onYouTubeError({ data: 5 });
  assert.equal(messages[0].path, Commands.BROWSER_YOUTUBE_STUCK);
  p.onYouTubeState({ data: YT.PlayerState.PLAYING });
  assert.equal(messages[1].data.recovered, true);
});
