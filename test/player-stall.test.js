'use strict';
// The player page's stall watch: what it does with a YouTube video that isn't moving.
const test = require('node:test');
const assert = require('node:assert');
const { loadPlayer } = require('./browser-scripts.js');

const LINK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

// A page whose video last moved `stalledS` ago; `did` lists what checkStall does about it.
function page({ played, stage = 0, stalledS = 16 }) {
  const { Player, Commands, YT } = loadPlayer();
  const did = [];
  const p = Object.create(Player.prototype);
  Object.assign(p, {
    stall: { link: LINK, lastTime: 30, lastProgress: Date.now() - stalledS * 1000, stage, playedLink: played ? LINK : undefined },
    player: { getCurrentTime: () => 30, getPlayerState: () => YT.PlayerState.UNSTARTED, loadVideoById: () => did.push('reload'), playVideo() {} },
    playerData: { paused: false, lastStartTime: Date.now() / 1000 - 60 }, currentVideo: { link: LINK },
    ytReady: true, readyToPlay: true, core: { getId: () => 'dQw4w9WgXcQ' },
    worldLog() {}, rebuildYouTube: () => did.push('new player'),
    sendBrowserMessage: m => did.push(m.path === Commands.BROWSER_YOUTUBE_STUCK ? 'stuck' : m.path)
  });
  return { p, did };
}

test('a video that never started gets a new player at once, and stays in the browser', () => {
  const { p, did } = page({ played: false });
  p.checkStall();
  assert.deepEqual(did, ['new player']);
  assert.equal(p.stall.stage, 2);
  p.checkStall(); // not again straight after
  assert.equal(did.length, 1);
});

test('a video that had played is loaded again first, then gets a new player', () => {
  const { p, did } = page({ played: true });
  p.checkStall();
  assert.deepEqual(did, ['reload']);
  p.stall.lastProgress = Date.now() - 16000;
  p.checkStall();
  assert.deepEqual(did, ['reload', 'new player']);
});

test('a video still loading is left alone', () => {
  const { p, did } = page({ played: false, stalledS: 10 });
  p.checkStall();
  assert.equal(did.length, 0);
});

test('a new load of the same link is a fresh try: it never started on this load', () => {
  const { Player } = loadPlayer();
  const p = Object.create(Player.prototype);
  p.stall = { link: 'x', playedLink: 'x', stage: 0 };
  p.restartLoading();
  assert.equal(p.stall.playedLink, null);
});

test('karaoke asks for a local backup only after the replacement embed stalls too', () => {
  const { p, did } = page({ played: false });
  p.core.isKaraoke = true;
  p.checkStall();
  p.pendingYt = {};
  p.checkStall();
  p.pendingYt = null;
  p.checkStall();
  assert.deepEqual(did, ['new player']);
  p.stall.lastProgress = Date.now() - 16000;
  p.checkStall();
  p.checkStall();
  assert.equal(did.filter(event => event === 'stuck').length, 1);
});
