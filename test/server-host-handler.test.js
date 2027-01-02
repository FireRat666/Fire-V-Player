'use strict';
// Build verification and side-by-side behavioral parity tests for server/handlers/hostHandler.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'handlers/hostHandler';
const ENV_KEY = 'FVP_TEST_HOST_HANDLER_PATH';

function loadHostHandler(source, { clock, logCapture, lateMocks } = {}) {
  const { virtualFilename } = readServerSources(REL, ENV_KEY);
  const lateCalls = [];
  const mocks = {
    './karaokeHandler.js': {
      approveAll(app, instanceId) {
        lateCalls.push(['karaoke.approveAll', instanceId]);
        if (lateMocks && lateMocks.approveAll) lateMocks.approveAll(app, instanceId);
      }
    },
    './playlistHandler.js': {
      approveAllVideos(app, instanceId) {
        lateCalls.push(['playlist.approveAllVideos', instanceId]);
        if (lateMocks && lateMocks.approveAllVideos) lateMocks.approveAllVideos(app, instanceId);
      }
    }
  };
  const globals = {};
  if (clock) {
    globals.Date = clock.Date;
    globals.setTimeout = clock.setTimeout;
    globals.clearTimeout = clock.clearTimeout;
  }
  if (logCapture) globals.console = logCapture.console;

  const mod = loadCjsModule(source, {
    filename: virtualFilename,
    mocks,
    globals
  });
  return { mod, exports: mod.exports, lateCalls };
}

function makeRoomApp(playerOverrides = {}, opts = {}) {
  const events = [];
  const host = opts.host || { id: 'host1', name: 'HostOne' };
  const guest = opts.guest || { id: 'guest1', name: 'GuestOne' };
  const admin = opts.admin || { id: 'admin1', name: 'AdminOne' };
  const instanceId = opts.instanceId || 'space-room-12345678';

  const hostWs = { id: 'ws-host', i: instanceId, u: host, type: opts.hostType || 'space' };
  const guestWs = { id: 'ws-guest', i: instanceId, u: guest, type: opts.guestType || 'ui' };
  const adminWs = { id: 'ws-admin', i: instanceId, u: admin, type: opts.adminType || 'space' };

  const player = {
    host,
    hostConnected: true,
    locked: false,
    canTakeOver: true,
    canVote: false,
    isKaraoke: false,
    paused: false,
    currentTrack: 0,
    currentTime: 0,
    lastStartTime: 1_700_000_000,
    playlist: [
      { link: 'https://youtu.be/aaaaaaaaaaa', title: 'Track A', duration: 120000, votes: 0 },
      { link: 'https://youtu.be/bbbbbbbbbbb', title: 'Track B', duration: 180000, votes: 0 },
      { link: 'https://youtu.be/ccccccccccc', title: 'Track C', duration: 240000, votes: 0 }
    ],
    votes: [],
    sockets: [hostWs, guestWs],
    takeoverTimeout: null,
    ...playerOverrides
  };

  const blocked = new Set(opts.blockedIds || []);
  const app = {
    videoPlayers: { [instanceId]: player },
    blacklist: opts.noBlacklist ? null : { has: id => blocked.has(id) },
    onlyIfHost(ws, cb, locked) {
      const p = app.videoPlayers[ws.i];
      if (!p) return;
      if ((p.host && ws.u && ws.u.id === p.host.id) || locked === false) {
        return cb();
      }
      app.send(ws, 'error');
    },
    send(ws, command, data) {
      events.push(['send', ws.id, command, data === undefined ? null : JSON.parse(JSON.stringify(data))]);
    },
    async savePlayerState(id) {
      events.push(['save', id]);
    },
    updateClients(id, type, options) {
      events.push(['updateClients', id, type, options || null]);
    },
    holdForReady(p) {
      events.push(['holdForReady', p.currentTrack]);
    },
    resetBrowserIfNeedBe(p, idx) {
      events.push(['resetBrowser', idx]);
    },
    updateVotes(id) {
      const p = app.videoPlayers[id];
      if (p) {
        p.playlist.forEach(d => {
          d.votes = p.votes.filter(v => v.video === d && !v.isDown).length
            - p.votes.filter(v => v.video === d && v.isDown).length;
        });
      }
      events.push(['updateVotes', id]);
    }
  };

  return { app, player, hostWs, guestWs, adminWs, instanceId, events };
}

test('committed server/handlers/hostHandler.js matches fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'handlers/hostHandler target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, ENV_KEY);
  if (!process.env[ENV_KEY]) {
    assert.strictEqual(built, fresh, 'server/handlers/hostHandler.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/handlers/hostHandler.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/handlers/hostHandler.js');
  // Late requires (karaokeHandler, playlistHandler) must NOT be loaded at top level.
  assert.deepStrictEqual(builtMod.required, ['../../public/commands.js', '../room-log.js']);
});

test('parity: toggleLock, toggleCanTakeOver, and setControl including late approval requires and hostConnected guard', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const { exports: h, lateCalls, mod } = loadHostHandler(source, { clock, logCapture: logs });

    const r = makeRoomApp({ locked: false, canTakeOver: true, hostConnected: false });
    // Non-host rejected on all three
    await h.toggleLock(r.app, r.guestWs, true);
    await h.toggleCanTakeOver(r.app, r.guestWs, false);
    await h.setControl(r.app, r.guestWs, { locked: true, canTakeOver: true });

    // Host locks (no late approval calls)
    await h.toggleLock(r.app, r.hostWs, true);
    const afterLock = { locked: r.player.locked, lateCount: lateCalls.length };

    // Host unlocks (triggers late require of karaokeHandler.approveAll & playlistHandler.approveAllVideos)
    await h.toggleLock(r.app, r.hostWs, false);
    const afterUnlock = { locked: r.player.locked, lateCount: lateCalls.length };

    // toggleCanTakeOver: disable blocked when !hostConnected; enable always allowed
    await h.toggleCanTakeOver(r.app, r.hostWs, false);
    const afterDisableBlocked = r.player.canTakeOver;
    await h.toggleCanTakeOver(r.app, r.hostWs, true);
    r.player.hostConnected = true;
    await h.toggleCanTakeOver(r.app, r.hostWs, false);
    const afterDisableOk = r.player.canTakeOver;

    // setControl invalid payloads
    await h.setControl(r.app, r.hostWs, null);
    await h.setControl(r.app, r.hostWs, undefined);
    await h.setControl(r.app, r.hostWs, 42);
    await h.setControl(r.app, r.hostWs, { locked: 'yes', canTakeOver: true });
    await h.setControl(r.app, r.hostWs, { locked: true });

    // setControl: keeping canTakeOver false when already false even if !hostConnected -> allowed!
    r.player.hostConnected = false;
    r.player.locked = true;
    r.player.canTakeOver = false;
    await h.setControl(r.app, r.hostWs, { locked: false, canTakeOver: false });
    const afterSetUnlock = { locked: r.player.locked, canTakeOver: r.player.canTakeOver, lateCount: lateCalls.length };

    // setControl: turning canTakeOver from true -> false when !hostConnected -> refused, neither changes!
    r.player.locked = false;
    r.player.canTakeOver = true;
    await h.setControl(r.app, r.hostWs, { locked: true, canTakeOver: false });
    const afterSetRefused = { locked: r.player.locked, canTakeOver: r.player.canTakeOver };

    // setControl: already unlocked -> unlocked does NOT call approveAll/approveAllVideos
    r.player.hostConnected = true;
    const beforeNoUnlock = lateCalls.length;
    await h.setControl(r.app, r.hostWs, { locked: false, canTakeOver: false });
    const afterNoUnlock = lateCalls.length - beforeNoUnlock;

    return {
      afterLock,
      afterUnlock,
      afterDisableBlocked,
      afterDisableOk,
      afterSetUnlock,
      afterSetRefused,
      afterNoUnlock,
      lateCalls,
      required: mod.required,
      events: r.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.afterLock.lateCount, 0);
  assert.strictEqual(b.afterUnlock.lateCount, 2);
  assert.strictEqual(b.afterDisableBlocked, true);
  assert.strictEqual(b.afterDisableOk, false);
  assert.strictEqual(b.afterSetUnlock.locked, false);
  assert.strictEqual(b.afterSetUnlock.lateCount, 4);
  assert.deepStrictEqual(b.afterSetRefused, { locked: false, canTakeOver: true });
  assert.strictEqual(b.afterNoUnlock, 0);
});

test('parity: takeOver and adminTakeOver including blacklist bypass, timeout clearing, and socket type guards', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const { exports: h } = loadHostHandler(source, { clock, logCapture: logs });

    // 1. takeOver refused when canTakeOver=false and host not blocked
    const r1 = makeRoomApp({ canTakeOver: false });
    await h.takeOver(r1.app, r1.guestWs);

    // 2. takeOver allowed when canTakeOver=false because host IS blacklisted, clears takeoverTimeout
    let timerFired = false;
    const timeout = clock.setTimeout(() => { timerFired = true; }, 42000);
    const r2 = makeRoomApp({ canTakeOver: false, takeoverTimeout: timeout }, { blockedIds: ['host1'] });
    await h.takeOver(r2.app, r2.guestWs);
    clock.advance(50000);

    // 3. takeOver when host was null ('nobody') and taker has a space socket
    const takerSpace = { id: 'ws-taker-space', i: 'room-3', u: { id: 'u2', name: 'NewHost' }, type: 'space' };
    const r3 = makeRoomApp({ host: null, canTakeOver: true, sockets: [takerSpace] }, { instanceId: 'room-3' });
    await h.takeOver(r3.app, takerSpace);

    // 4. takeOver on missing instance -> ERROR
    await h.takeOver(r3.app, { id: 'ws-missing', i: 'no-such-room', u: { id: 'x', name: 'X' } });

    // 5. adminTakeOver guards: non-space socket, missing user, missing id, missing room
    const r4 = makeRoomApp({ locked: true, canTakeOver: false });
    await h.adminTakeOver(r4.app, { id: 'ws-ui', i: r4.instanceId, u: { id: 'a1', name: 'Admin' }, type: 'ui' });
    await h.adminTakeOver(r4.app, { id: 'ws-nou', i: r4.instanceId, u: null, type: 'space' });
    await h.adminTakeOver(r4.app, { id: 'ws-noid', i: r4.instanceId, u: { name: 'NoId' }, type: 'space' });
    await h.adminTakeOver(r4.app, { id: 'ws-noroom', i: 'missing', u: { id: 'a1', name: 'Admin' }, type: 'space' });

    // 6. adminTakeOver valid with admin in player.sockets as 'space' -> hostConnected=true, canTakeOver=false
    const adminTimeout = clock.setTimeout(() => {}, 42000);
    r4.player.takeoverTimeout = adminTimeout;
    r4.player.sockets.push(r4.adminWs);
    await h.adminTakeOver(r4.app, r4.adminWs);

    // 7. adminTakeOver valid when admin socket is NOT in player.sockets -> hostConnected=false, canTakeOver=true
    const r5 = makeRoomApp({ locked: true, canTakeOver: false, host: null });
    await h.adminTakeOver(r5.app, r5.adminWs);

    return {
      r1Host: r1.player.host.id,
      r1Events: r1.events,
      r2State: { host: r2.player.host.id, canTakeOver: r2.player.canTakeOver, hostConnected: r2.player.hostConnected, timeout: r2.player.takeoverTimeout, timerFired },
      r2Events: r2.events,
      r3State: { host: r3.player.host.id, hostConnected: r3.player.hostConnected, canTakeOver: r3.player.canTakeOver },
      r3Events: r3.events,
      r4State: { host: r4.player.host.id, hostConnected: r4.player.hostConnected, canTakeOver: r4.player.canTakeOver, timeout: r4.player.takeoverTimeout },
      r4Events: r4.events,
      r5State: { host: r5.player.host.id, hostConnected: r5.player.hostConnected, canTakeOver: r5.player.canTakeOver },
      r5Events: r5.events,
      pendingTimers: clock.pendingTimers(),
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.r1Host, 'host1');
  assert.strictEqual(b.r2State.host, 'guest1');
  assert.strictEqual(b.r2State.timerFired, false);
  assert.strictEqual(b.r3State.hostConnected, true);
  assert.strictEqual(b.r4State.host, 'admin1');
  assert.strictEqual(b.r4State.hostConnected, true);
  assert.strictEqual(b.r4State.canTakeOver, false);
  assert.strictEqual(b.r5State.hostConnected, false);
  assert.strictEqual(b.r5State.canTakeOver, true);
  assert.strictEqual(b.pendingTimers.length, 0);
});

test('parity: hostSkip and setVideoTime across playlist, karaoke, paused, countdown, unknown duration, and 12h live window', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const startSec = 1_700_000_000;
    const clock = createFakeClock(startSec * 1000);
    const logs = createLogCapture();
    const { exports: h } = loadHostHandler(source, { clock, logCapture: logs });

    // Playlist playing skip forward (+5) and backward (-5 clamped to 0)
    const r = makeRoomApp({ lastStartTime: startSec - 2, currentTime: 2 });
    await h.hostSkip(r.app, r.guestWs, true); // non-host rejected
    await h.hostSkip(r.app, r.hostWs, true);  // 2 -> 7
    await h.hostSkip(r.app, r.hostWs, false); // 7 -> 2
    await h.hostSkip(r.app, r.hostWs, false); // 2 -> 0 (clamped)

    // Paused skip clamps both at 0 and at track duration (120s)
    r.player.paused = true;
    r.player.currentTime = 118;
    await h.hostSkip(r.app, r.hostWs, true);  // 118 -> 120
    r.player.currentTime = 2;
    await h.hostSkip(r.app, r.hostWs, false); // 2 -> 0

    // Karaoke skip uses 0.25s, and countdown negative time (< 0) can nudge further negative
    const rk = makeRoomApp({ isKaraoke: true, paused: false, lastStartTime: startSec + 3, currentTime: -3 });
    await h.hostSkip(rk.app, rk.hostWs, false); // -3 -> -3.25
    await h.hostSkip(rk.app, rk.hostWs, true);  // -3.25 -> -3

    // Live track: 15 hours live, live window = 12h (43200s), so valid range is [10800, 54000]
    const liveStart = startSec - 15 * 3600;
    const rl = makeRoomApp({
      playlist: [{ link: 'https://youtu.be/live1234567', live: true, liveStart, duration: 0 }],
      lastStartTime: startSec - 53998,
      currentTime: 53998
    });
    await h.hostSkip(rl.app, rl.hostWs, true); // 53998 + 5 -> clamped to live point 54000
    // Jump just outside 12h window via setVideoTime -> clamped to 10800
    await h.setVideoTime(rl.app, rl.hostWs, 1000);
    // Skip backward at 10800 -> stays clamped at 10800
    await h.hostSkip(rl.app, rl.hostWs, false);
    // Go Live (overshooting live point) -> lands on 54000
    await h.setVideoTime(rl.app, rl.hostWs, 999999);

    // Normal track setVideoTime: valid, negative, past duration, string number, NaN, Infinity, unknown duration
    const rt = makeRoomApp({
      playlist: [
        { link: 'v1', duration: 60000 },
        { link: 'v2', duration: 0 }
      ],
      lastStartTime: startSec - 10,
      currentTime: 10
    });
    await h.setVideoTime(rt.app, rt.hostWs, 35);
    await h.setVideoTime(rt.app, rt.hostWs, -10);
    await h.setVideoTime(rt.app, rt.hostWs, 200);
    await h.setVideoTime(rt.app, rt.hostWs, '25');
    await h.setVideoTime(rt.app, rt.hostWs, NaN);
    await h.setVideoTime(rt.app, rt.hostWs, Infinity);
    await h.setVideoTime(rt.app, rt.hostWs, 'not-a-number');
    rt.player.currentTrack = 1; // duration 0 -> no upper cap
    await h.setVideoTime(rt.app, rt.hostWs, 500);

    // Empty playlist & missing instance
    const re = makeRoomApp({ playlist: [] });
    await h.hostSkip(re.app, re.hostWs, true);
    await h.setVideoTime(re.app, re.hostWs, 10);
    await h.setVideoTime(re.app, { id: 'ws-none', i: 'missing', u: { id: 'host1' } }, 10);

    return {
      rEvents: r.events,
      rSeeked: r.player.seekedTrack.link,
      rkEvents: rk.events,
      rlEvents: rl.events,
      rtEvents: rt.events,
      reEvents: re.events
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.rkEvents[0][3].newCurrentTime, -3.25);
  const rlHostSends = b.rlEvents.filter(e => e[0] === 'send' && e[1] === 'ws-host').map(e => e[3].newCurrentTime);
  assert.deepStrictEqual(rlHostSends, [54000, 10800, 10800, 54000]);
  const rtHostSends = b.rtEvents.filter(e => e[0] === 'send' && e[1] === 'ws-host').map(e => e[3].newCurrentTime);
  assert.deepStrictEqual(rtHostSends, [35, 0, 60, 25, 500]);
});

test('parity: stop, internalStop, setVideoTrack, skipVotedTrack, toggleVote, and togglePause', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const startSec = 1_700_000_000;
    const clock = createFakeClock(startSec * 1000);
    const logs = createLogCapture();
    const { exports: h } = loadHostHandler(source, { clock, logCapture: logs });

    // 1. Karaoke singer can stop own song; other guest cannot
    const singer = { id: 'singer1', name: 'Singer' };
    const singerWs = { id: 'ws-singer', i: 'k-room', u: singer, type: 'ui' };
    const rk = makeRoomApp({
      isKaraoke: true,
      paused: true,
      currentTime: 42,
      playlist: [{ link: 'song1', duration: 100000, user: singer }]
    }, { instanceId: 'k-room' });
    await h.stop(rk.app, rk.guestWs); // rejected
    const lenAfterGuestStop = rk.player.playlist.length;
    await h.stop(rk.app, singerWs); // allowed!
    const stateAfterSingerStop = {
      len: rk.player.playlist.length,
      paused: rk.player.paused,
      currentTime: rk.player.currentTime,
      currentTrack: rk.player.currentTrack
    };
    // Missing room
    await h.stop(rk.app, { id: 'ws-x', i: 'missing', u: singer });
    await h.internalStop(rk.app, 'missing');

    // 2. setVideoTrack: numeric, out-of-bounds, { index, link } match & fallback, null/bad
    const r = makeRoomApp();
    await h.setVideoTrack(r.app, r.hostWs, 2);
    await h.setVideoTrack(r.app, r.hostWs, 99);
    await h.setVideoTrack(r.app, r.hostWs, -1);
    await h.setVideoTrack(r.app, r.hostWs, { index: 0, link: 'https://youtu.be/bbbbbbbbbbb' }); // resolves to 1 by link
    await h.setVideoTrack(r.app, r.hostWs, { index: 2, link: 'https://youtu.be/not-in-list' }); // falls back to 2
    await h.setVideoTrack(r.app, r.guestWs, 0); // non-host rejected

    // 3. toggleVote ON -> clears votes, broadcasts PLAYLIST_UPDATED + VOTING_STATE_CHANGED; OFF -> only VOTING_STATE_CHANGED
    r.player.votes = [{ video: r.player.playlist[0], isDown: false, u: { id: 'u1' } }];
    await h.toggleVote(r.app, r.hostWs); // ON
    const votesAfterToggleOn = r.player.votes.length;
    // Add votes and test voting skip (next: true)
    const [tA, tB, tC] = r.player.playlist;
    r.player.currentTrack = 0; // playing tA
    r.player.votes = [
      { video: tA, isDown: false, u: { id: 'u1' } },
      { video: tC, isDown: false, u: { id: 'u1' } },
      { video: tC, isDown: false, u: { id: 'u2' } },
      { video: tB, isDown: true, u: { id: 'u1' } }
    ];
    // Stale double-press next with wrong current link -> ignored!
    await h.setVideoTrack(r.app, r.hostWs, { index: 1, next: true, current: 'wrong' });
    const countAfterStaleNext = r.player.playlist.length;
    // Real next -> removes tA, sorts remaining so tC (+2) beats tB (-1)
    await h.setVideoTrack(r.app, r.hostWs, { index: 1, next: true, current: tA.link });
    const orderAfterSkip1 = r.player.playlist.map(v => v.link);
    // Normal direct track pick in voting mode clears current track's votes
    await h.setVideoTrack(r.app, r.hostWs, 1);
    const votesRemainingAfterPick = r.player.votes.length;
    // Skip remaining two tracks until empty -> triggers internalStop
    await h.setVideoTrack(r.app, r.hostWs, { index: 0, next: true, current: r.player.playlist[r.player.currentTrack].link });
    await h.setVideoTrack(r.app, r.hostWs, { index: 0, next: true, current: r.player.playlist[r.player.currentTrack].link });
    const emptyAfterLastSkip = r.player.playlist.length;
    // Toggle voting OFF
    await h.toggleVote(r.app, r.hostWs);

    // 4. togglePause: pause, advance clock, resume (normal + countdown + live past 12h + empty playlist)
    const rp = makeRoomApp({ lastStartTime: startSec - 15, currentTime: 0 });
    await h.togglePause(rp.app, rp.hostWs); // pauses at 15
    clock.advance(20_000);
    await h.togglePause(rp.app, rp.hostWs); // resumes at 15 (new lastStartTime = now - 15)

    // Countdown negative time preserved on resume
    rp.player.paused = true;
    rp.player.currentTime = -4;
    await h.togglePause(rp.app, rp.hostWs); // stays -4!
    const resumedCountdown = rp.player.currentTime;

    // Live track paused past 12h window clamped to trackStart on resume
    const liveStart = clock.now / 1000 - 15 * 3600;
    const rpl = makeRoomApp({
      playlist: [{ link: 'live', live: true, liveStart, duration: 0 }],
      paused: true,
      currentTime: 500 // older than 15h - 12h = 3h = 10800s
    });
    await h.togglePause(rpl.app, rpl.hostWs);
    const resumedLiveTime = rpl.player.currentTime;

    // Empty playlist pause rejected
    const rpe = makeRoomApp({ playlist: [] });
    await h.togglePause(rpe.app, rpe.hostWs);

    return {
      lenAfterGuestStop,
      stateAfterSingerStop,
      rkEvents: rk.events,
      votesAfterToggleOn,
      countAfterStaleNext,
      orderAfterSkip1,
      votesRemainingAfterPick,
      emptyAfterLastSkip,
      rEvents: r.events,
      rpEvents: rp.events,
      resumedCountdown,
      resumedLiveTime,
      rplEvents: rpl.events,
      rpeEvents: rpe.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.lenAfterGuestStop, 1);
  assert.deepStrictEqual(b.stateAfterSingerStop, { len: 0, paused: false, currentTime: 0, currentTrack: 0 });
  assert.strictEqual(b.votesAfterToggleOn, 0);
  assert.strictEqual(b.countAfterStaleNext, 3);
  assert.deepStrictEqual(b.orderAfterSkip1, ['https://youtu.be/ccccccccccc', 'https://youtu.be/bbbbbbbbbbb']);
  assert.strictEqual(b.emptyAfterLastSkip, 0);
  assert.strictEqual(b.resumedCountdown, -4);
  assert.strictEqual(b.resumedLiveTime, 10800);
});
