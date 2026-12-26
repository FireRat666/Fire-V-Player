'use strict';
// YouTube's bot check ("Sign in to confirm you're not a bot") on the world's player is said to the
// viewer as that, and when YouTube's embed refuses the video too, as that rather than "unavailable
// in your region" (core.js playFileInBrowser, browserYouTubeStuck).
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./browser-scripts.js');

const LINK = 'https://www.youtube.com/watch?v=KTxLR8GOUt4';
const BOT = 'Sign in to confirm you’re not a bot';

function setup() {
  const s = load();
  const core = Object.create(s.Core.prototype);
  const notices = [], toasts = [], reported = [];
  Object.assign(core, {
    params: {}, browser: null, nativeScreen: null,
    notice(text) { notices.push(text); },
    showToast(text) { toasts.push(text); },
    screenLink() { return LINK; },
    updateScreen() {},
    wantsNativeScreen() { return true; },
    sendUnavailable() { reported.push(...this.unsentUnavailable); }
  });
  return { core, notices, toasts, reported };
}

test('the bot check on the world\'s player gets its own notice', () => {
  const { core, notices } = setup();
  core.playFileInBrowser(LINK, BOT);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /blocking this video for you because it thinks your connection is a bot/);
  assert.equal(core.youtubeNativeOff, undefined); // not counted as the world's player failing
});

test('bot check, then the embed refuses it twice: the bot notice, not the region one, and the room is still told', () => {
  const { core, notices, toasts, reported } = setup();
  core.playFileInBrowser(LINK, BOT);
  core.browserYouTubeStuck(LINK, { embed: true, unavailable: true, title: 'Song' }); // one more go on the world's player
  core.playFileInBrowser(LINK, BOT);
  core.browserYouTubeStuck(LINK, { embed: true, unavailable: true, title: 'Song' });
  const last = notices[notices.length - 1];
  assert.match(last, /thinks your connection is a bot/);
  assert.match(last, /still plays for everyone else/);
  for (const tip of [/turning off IPv6/, /hotspot or another network/, /changing your IP or location/, /using a VPN/, /turning yours off/]) assert.match(last, tip);
  assert.ok(last.length <= 300, 'the screen cuts a notice at 300 characters (player.js SCREEN_NOTICE)');
  assert.ok(!toasts.some(t => /region/.test(t)));
  assert.deepEqual(reported, [LINK]);
});

test('another reason still says unavailable in your region', () => {
  const { core, notices, toasts } = setup();
  core.playFileInBrowser(LINK, 'This video is not available');
  core.browserYouTubeStuck(LINK, { embed: true, unavailable: true, title: 'Song' });
  core.playFileInBrowser(LINK, 'This video is not available');
  core.browserYouTubeStuck(LINK, { embed: true, unavailable: true, title: 'Song' });
  assert.deepEqual(toasts, ['Video unavailable in your region: Song']);
  assert.ok(!notices.some(t => /bot/.test(t)));
});
