'use strict';
// What a screen hands on when it's made again (a quality or a sound), started again, reloaded or
// replaced by the browser page: resume points, the earlier sound's one more go, caption choices
// and a viewer's skip offset.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./browser-scripts.js');

const VIDEO = 'dQw4w9WgXcQ';
const LINK = `https://www.youtube.com/watch?v=${VIDEO}`;
const OTHER = 'https://www.youtube.com/watch?v=9bZkp7q19f0';

// A screen being replaced: only what core.js reads of it.
function oldScreen(fields) {
  return Object.assign({
    link: LINK, youtubeId: VIDEO, isDefault: false, prepared: true, offsetSynced: true, localOffset: null,
    playedOnce: true, audioOnce: undefined, capsPending: false, capsPendingTrack: null,
    previewing: false, now: 0, seen: 0, destroyed: false,
    isPreview() { return this.isDefault || this.previewing; },
    localTime() { return this.now; },
    localTimeAt() { return this.seen; },
    destroy() { this.destroyed = true; }
  }, fields);
}

function setup() {
  const s = load();
  const made = [];
  s.setScreenClass(class { constructor(core, link, opts) { this.link = link; this.opts = opts; made.push(this); } });
  const core = Object.create(s.Core.prototype);
  Object.assign(core, { screenReady: true, player: { paused: true, currentTime: 100 }, syncSecondScreens() {} });
  return { s, core, made };
}

test('handOver passes captions on their way and an unplayed sound retry to the same video only', () => {
  const { core } = setup();
  const old = oldScreen({ capsPending: true, capsPendingTrack: '.de', playedOnce: false, audioOnce: 'en-US' });
  assert.equal(core.handOver(old, LINK).audioOnce, 'en-US');
  assert.equal(core.ytCapsCarry.id, VIDEO);
  assert.equal(core.ytCapsCarry.trackId, '.de');
  // Played: the retry is used up.
  assert.equal(core.handOver(oldScreen({ playedOnce: true, audioOnce: 'en-US' }), LINK).audioOnce, undefined);
  // A carry no screen has taken yet stays for the next one.
  assert.equal(core.ytCapsCarry.trackId, '.de');
  // Another video: nothing, and the carry is left alone.
  assert.equal(Object.keys(core.handOver(oldScreen({ playedOnce: false, audioOnce: 'x' }), OTHER)).length, 0);
  assert.equal(core.ytCapsCarry.trackId, '.de');
});

test('rebuildNativeScreen keeps an offset not yet gone to, loaded or not', () => {
  const { core, made } = setup();
  core.nativeScreen = oldScreen({ prepared: false, localOffset: -30, offsetSynced: false });
  core.rebuildNativeScreen();
  assert.equal(made[0].localOffset, -30);
  core.nativeScreen = oldScreen({ prepared: true, localOffset: 12, offsetSynced: false });
  core.rebuildNativeScreen();
  assert.equal(made[1].localOffset, 12);
});

test('rebuildNativeScreen works out a skipped viewer\'s offset, from where it was seen when asked', () => {
  const { core, made } = setup();
  core.nativeScreen = oldScreen({ autoSync: false, now: 150, seen: 140 });
  core.rebuildNativeScreen();
  assert.equal(made[0].localOffset, 50);
  core.nativeScreen = oldScreen({ autoSync: false, now: 150, seen: 140 });
  core.rebuildNativeScreen(undefined, true);
  assert.equal(made[1].localOffset, 40);
});

test('rebuildNativeScreen: the default video and a preview go on from where they are', () => {
  const { core, made } = setup();
  core.nativeScreen = oldScreen({ isDefault: true, defaultStart: 0, now: 75 });
  core.rebuildNativeScreen();
  assert.equal(made[0].opts.isDefault, true);
  assert.equal(made[0].opts.start, 75);
  assert.equal(made[0].localOffset, undefined);
  core.nativeScreen = oldScreen({ previewing: true, now: 33, seen: 30 });
  core.rebuildNativeScreen(undefined, true);
  assert.equal(made[1].opts.localStart, 30);
  // Made again before it loaded: the place it was to go on from.
  core.nativeScreen = oldScreen({ previewing: true, prepared: false, startPending: true, localStart: 20 });
  core.rebuildNativeScreen();
  assert.equal(made[2].opts.localStart, 20);
  core.nativeScreen = oldScreen({ isDefault: true, prepared: false, defaultStart: 15 });
  core.rebuildNativeScreen();
  assert.equal(made[3].opts.start, 15);
});

test('rebuildNativeScreen: the sound retry is inherited, unless a new choice (null) or one given', () => {
  const { core, made } = setup();
  core.nativeScreen = oldScreen({ playedOnce: false, audioOnce: 'en-US' });
  core.rebuildNativeScreen();
  assert.equal(made[0].opts.audioOnce, 'en-US');
  core.nativeScreen = oldScreen({ playedOnce: false, audioOnce: 'en-US' });
  core.rebuildNativeScreen(null);
  assert.equal(made[1].opts.audioOnce, undefined);
  core.nativeScreen = oldScreen({ playedOnce: false, audioOnce: 'en-US' });
  core.rebuildNativeScreen('');
  assert.equal(made[2].opts.audioOnce, '');
});

test('a preview handed to the browser resumes there, kept until a page built for it is up', () => {
  const { s, core } = setup();
  const sent = [];
  Object.assign(core, {
    previewVideo: { link: LINK }, sendBrowserMessage(m) { sent.push(m); return Promise.resolve(); },
    buildSpaceScreen: () => Promise.resolve(), buildBrowser: () => Promise.resolve(), recieveBrowserMessage() {}
  });
  core.previewResume = { link: LINK, start: 42 };
  core.createBrowser('page', null);
  assert.equal(sent.length, 0); // its page isn't listening yet, so it would be lost
  // Replaced before its page answered: the next page still gets it.
  core.createBrowser('page', null);
  const ready = { detail: JSON.stringify({ path: s.Commands.SCREEN_PAGE_READY }) };
  core.onBrowserMessage(ready);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].data.start, 42);
  assert.equal(core.previewResume, null);
  core.onBrowserMessage({ detail: '{}' });
  assert.equal(sent.length, 1); // once per page
  // The page loaded again: the preview again, from its start.
  core.onBrowserMessage(ready);
  assert.equal(sent[1].data.start, undefined);
  // Stopped before a page is up: nothing to send.
  core.createBrowser('page', null);
  core.previewVideo = null;
  core.onBrowserMessage(ready);
  assert.equal(sent.length, 2);
});

test('the default video\'s resume is used up only by the page built with it', () => {
  const { core } = setup();
  Object.assign(core, { buildSpaceScreen: () => Promise.resolve(), buildBrowser: () => Promise.resolve(), recieveBrowserMessage() {} });
  const r = core.defaultResume = { link: LINK, start: 10 };
  core.createBrowser('page without it', null);
  core.onBrowserMessage({ detail: '{}' });
  assert.equal(core.defaultResume, r);
  core.defaultResumeUrl = r;
  core.createBrowser('page with it', null);
  core.onBrowserMessage({ detail: '{}' });
  assert.equal(core.defaultResume, null);
});

test('captions handed to the browser are asked for, and kept as the choice once shown', () => {
  const { core } = setup();
  const sent = [];
  Object.assign(core, { browser: {}, sendBrowserMessage(m) { sent.push(m); return Promise.resolve(); } });
  core.embedCapsIntent = { id: VIDEO, trackId: '.de' };
  const tracks = [{ id: '.en', name: 'English' }, { id: '.de', name: 'German' }];
  core.embedCaptionTracks({ videoId: VIDEO, tracks, current: '.en' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].data.id, '.de');
  assert.equal(core.youtubeTrackChoice(VIDEO).caps, undefined); // not the choice until it shows
  core.embedCaptionTracks({ videoId: VIDEO, tracks, current: '.de' });
  assert.equal(sent.length, 1);
  assert.equal(core.embedCapsIntent, null);
  assert.equal(core.youtubeTrackChoice(VIDEO).caps, '.de');
});

test('the translated choice (\'\') is asked for only where the page can translate, twice at most', () => {
  const { core } = setup();
  const sent = [];
  Object.assign(core, { browser: {}, sendBrowserMessage(m) { sent.push(m); return Promise.resolve(); } });
  core.chooseYouTubeTrack(VIDEO, 'caps', '');
  const tracks = [{ id: '.en', name: 'English' }];
  core.embedCaptionTracks({ videoId: VIDEO, tracks, current: '.en' });
  assert.equal(sent.length, 0); // never shown translated here
  core.embedCaptionTracks({ videoId: VIDEO, tracks, current: '.en', translated: true });
  assert.equal(sent.length, 0); // shows it
  for (let i = 0; i < 4; i++) core.embedCaptionTracks({ videoId: VIDEO, tracks, current: '.en' });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].data.id, '');
});

test('a carry for this video becomes the browser\'s intent; one for another video is dropped', () => {
  const { core } = setup();
  Object.assign(core, {
    currentLink: () => LINK, defaultLink: () => '', wantsNativeScreen: () => false, needsClickableScreen: () => false,
    wantsRealAudio: () => false, browser: { surface: null }
  });
  core.ytCapsCarry = { id: VIDEO, trackId: '.fr' };
  core.updateScreen();
  assert.equal(core.ytCapsCarry, null);
  assert.equal(core.embedCapsIntent.trackId, '.fr');
  core.embedCapsIntent = null;
  core.ytCapsCarry = { id: 'aaaaaaaaaaa', trackId: '.fr' };
  core.updateScreen();
  assert.equal(core.ytCapsCarry, null);
  assert.equal(core.embedCapsIntent, null);
});

// A native screen with only what its skip and sync read.
function nativeScreen(s, fields) {
  const n = Object.create(s.FireNativeScreen.prototype);
  const seeks = [];
  Object.assign(n, {
    core: { player: { paused: true, currentTime: 100, currentTrack: 0 }, isKaraoke: false, autoSync: false },
    link: LINK, isDefault: false, prepared: true, autoSync: false, localOffset: null, offsetSynced: true,
    state: { duration: 200, isPlaying: false }, baseTime: 100, baseAt: 0, endedAt: null, seekLead: 0,
    wantPaused: false, lastJumpAt: -Infinity, settleLeft: 0, seeks,
    seek(t) { seeks.push(t); }, watchRecovery() {}, clearHold() { return false; }
  }, fields);
  return n;
}

test('a skip before the screen loads is kept as an offset from the room\'s time', () => {
  const { s } = setup();
  const n = nativeScreen(s, { prepared: false });
  n.handle({ path: s.Commands.SKIP_FORWARD });
  n.handle({ path: s.Commands.SKIP_FORWARD });
  assert.equal(n.localOffset, 10);
  assert.equal(n.offsetSynced, false);
  assert.equal(n.seeks.length, 0);
  // Not past the start of the video.
  const back = nativeScreen(s, { prepared: false, core: { player: { paused: true, currentTime: 3 }, isKaraoke: false } });
  back.handle({ path: s.Commands.SKIP_BACK });
  assert.equal(back.localOffset, -3);
});

test('a skip with an offset not yet gone to moves on from it, within the video', () => {
  const { s } = setup();
  const n = nativeScreen(s, { localOffset: 96, offsetSynced: false, baseTime: 0 });
  n.handle({ path: s.Commands.SKIP_FORWARD });
  assert.equal(n.seeks[0], 199.75);
  assert.equal(n.localOffset, 99.75);
  assert.equal(n.offsetSynced, false);
});

test('a preview\'s skip before it loads moves where it starts', () => {
  const { s } = setup();
  const n = nativeScreen(s, { prepared: false, localStart: 2 });
  n.core.previewVideo = { link: LINK };
  n.handle({ path: s.Commands.SKIP_BACK });
  assert.equal(n.localStart, 0);
  assert.equal(n.startPending, true);
});

test('onSync goes to a carried offset near the end; without one it leaves the end to the server', () => {
  const { s } = setup();
  const n = nativeScreen(s, { localOffset: 50, offsetSynced: false, autoSync: true });
  n.onSync({ currentTime: 180, currentTrack: 0, clientTimestamp: Date.now() });
  assert.equal(n.seeks[0], 199.5);
  assert.equal(n.offsetSynced, true);
  const m = nativeScreen(s, { autoSync: true });
  m.onSync({ currentTime: 199.8, currentTrack: 0, clientTimestamp: Date.now() });
  assert.equal(m.seeks.length, 0);
});

test('a page\'s messages before it is ready neither send the preview nor use up its resume point', () => {
  const { s, core } = setup();
  const sent = [];
  Object.assign(core, {
    previewVideo: { link: LINK }, sendBrowserMessage(m) { sent.push(m); return Promise.resolve(); },
    buildSpaceScreen: () => Promise.resolve(), buildBrowser: () => Promise.resolve(), recieveBrowserMessage() {}
  });
  core.previewResume = { link: LINK, start: 42 };
  core.createBrowser('page', null);
  core.onBrowserMessage({ detail: JSON.stringify({ path: s.Commands.SCREEN_LOG, data: { text: 'loading' } }) });
  assert.equal(sent.length, 0);
  assert.equal(core.previewResume.start, 42);
  core.onBrowserMessage({ detail: JSON.stringify({ path: s.Commands.SCREEN_PAGE_READY }) });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].data.start, 42);
});

test('a preview started or stopped drops an earlier preview\'s resume point', () => {
  const { core } = setup();
  Object.assign(core, { updateScreen() {}, sendBrowserMessage: () => Promise.resolve() });
  core.previewResume = { link: LINK, start: 42 };
  core.startPreview({ link: LINK });
  assert.equal(core.previewResume, null);
  core.previewResume = { link: LINK, start: 42 };
  core.stopPreview();
  assert.equal(core.previewResume, null);
});

test('captions handed to the browser for another video are dropped when the screen changes', () => {
  const { core } = setup();
  Object.assign(core, {
    currentLink: () => OTHER, defaultLink: () => '', wantsNativeScreen: () => false, needsClickableScreen: () => false,
    wantsRealAudio: () => false, browser: { surface: null }
  });
  core.embedCapsIntent = { id: VIDEO, trackId: '.de' };
  core.updateScreen();
  assert.equal(core.embedCapsIntent, null);
});

test('a skip before the screen loads stays within the room track\'s length', () => {
  const { s } = setup();
  const n = nativeScreen(s, { prepared: false, state: null });
  n.core.player = { paused: true, currentTime: 197, currentTrack: 0, playlist: [{ link: LINK, duration: 200000 }] }; // milliseconds, as the server sends it
  n.handle({ path: s.Commands.SKIP_FORWARD });
  assert.equal(n.localOffset, 199.75 - 197);
  n.handle({ path: s.Commands.SKIP_BACK });
  assert.equal(n.localOffset, 194.75 - 197);
});
