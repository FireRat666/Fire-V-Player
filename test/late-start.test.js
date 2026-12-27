'use strict';
// A video on the world's player let go after a countdown: it never starts from exactly 0:00, where
// Unity's player can play the sound over a black picture, however late it loaded.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./browser-scripts.js');

const sleep = ms => new Promise(f => setTimeout(f, ms));

// A loaded screen, and what it asked of Unity's player, in order (`at`: ms since the countdown's end).
function start(left, fields) {
  const { sandbox, FireNativeScreen, Commands } = load();
  sandbox.console = { log() {}, warn() {} };
  const end = performance.now() + left * 1000, asked = [];
  const note = (what, value) => asked.push({ what, value, at: performance.now() - end });
  let time = 0, volume = 0.5;
  const vp = {
    get time() { return time; }, set time(t) { time = t; note('seek', t); },
    get volume() { return volume; }, set volume(v) { volume = v; note('volume', v); },
    PlayToggle() { note('toggle'); }
  };
  const syncs = [];
  const screen = Object.assign(Object.create(FireNativeScreen.prototype), {
    core: { player: { paused: false, currentTrack: 0 }, sendMessage(m) { syncs.push(m); } },
    vp, prepared: true, state: { isPlaying: false, isPrepared: true, duration: 200 }, volume: 50, muted: false,
    wantPaused: false, endedAt: null, holdUntil: 0, lastToggleAt: -Infinity, seekLead: 0, settleLeft: 0,
    baseTime: 0, baseAt: performance.now(), isPreview: () => false
  }, fields);
  screen.setHold(left);
  const stop = () => { screen.destroyed = true; for (const t of ['countdownTimer', 'rewindTimer', 'startTimer', 'settleTimer']) clearTimeout(screen[t]); };
  return { screen, asked, syncs, stop, Commands, of: what => asked.filter(a => a.what === what) };
}

for (const left of [0.05, 0.9, 1.6]) {
  test(`loaded with ${left}s of the countdown left: muted, back to 0.1s once running, then its sound`, async () => {
    const t = start(left);
    try {
      await sleep(Math.max(left * 1000, 1900) + 150);
      assert.equal(t.of('toggle').length, 1, 'played once, never toggled back to paused');
      const seeks = t.of('seek');
      assert.deepEqual(seeks.map(s => s.value), [0.1]);
      assert.ok(seeks[0].at - t.of('toggle')[0].at >= 390, 'not from its first frame');
      const [off, on, ...rest] = t.of('volume');
      assert.equal(rest.length, 0);
      assert.equal(off.value, 0);
      assert.ok(off.at <= t.of('toggle')[0].at, 'muted before it plays');
      assert.equal(on.value, 0.5);
      assert.ok(on.at >= -5 && on.at - seeks[0].at >= 1390, 'sound once the jump has landed, not before the end');
      assert.equal(t.screen.warming, false);
    } finally { t.stop(); }
  });
}

test('loaded in good time: its sound comes on as the countdown ends, as before', async () => {
  const t = start(2.2);
  try {
    await sleep(2350);
    assert.deepEqual(t.of('seek').map(s => s.value), [0.1]);
    assert.ok(Math.abs(t.of('volume')[1].at) < 80);
  } finally { t.stop(); }
});

test('a sync answered while a late one goes back to its start leaves it muted until then', async () => {
  const t = start(0.2);
  try {
    await sleep(300); // past the countdown, before the jump
    t.screen.onSync({ currentTime: 0.1, currentTrack: 0, clientTimestamp: Date.now() });
    assert.equal(t.screen.vp.volume, 0);
    await sleep(1800);
    assert.deepEqual(t.of('seek').map(s => s.value), [0.1]);
    assert.equal(t.screen.vp.volume, 0.5);
  } finally { t.stop(); }
});

test('a forced sync then goes to where the world is, with no jump back after it', async () => {
  const t = start(0.2);
  try {
    await sleep(300);
    t.screen.pendingSync = { hard: true };
    t.screen.onSync({ currentTime: 30, currentTrack: 0, clientTimestamp: Date.now() });
    await sleep(1800);
    assert.equal(t.of('seek').length, 1);
    assert.ok(Math.abs(t.of('seek')[0].value - 30) < 0.1);
    assert.equal(t.screen.vp.volume, 0.5);
  } finally { t.stop(); }
});

test('paused while a late one goes back to its start: it stops, and nothing plays or jumps later', async () => {
  const t = start(0.2);
  try {
    await sleep(300);
    t.screen.handle({ path: t.Commands.PAUSE_STATE_CHANGED, data: { paused: true, currentTime: 0.1 } });
    await sleep(1800);
    assert.equal(t.of('toggle').length, 2);
    assert.equal(t.of('seek').length, 0);
    assert.equal(t.screen.state.isPlaying, false);
  } finally { t.stop(); }
});
