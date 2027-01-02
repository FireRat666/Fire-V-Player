'use strict';
// Build verification and side-by-side behavioral parity tests for server/handlers/karaokeHandler.js.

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

const REL = 'handlers/karaokeHandler';
const ENV_KEY = 'FVP_TEST_KARAOKE_HANDLER_PATH';

function loadKaraokeHandler(source, { clock, logCapture, mocks = {} } = {}) {
  const { virtualFilename } = readServerSources(REL, ENV_KEY);
  const internalStops = [];
  const screenMatureCalls = [];
  const videoByIdCalls = [];

  const defaultMocks = {
    './hostHandler.js': {
      async internalStop(app, instanceId) {
        internalStops.push(instanceId);
        const p = app.videoPlayers[instanceId];
        if (p) {
          p.playlist = [];
          p.currentTrack = 0;
          p.currentTime = 0;
          p.paused = false;
        }
        await app.savePlayerState(instanceId);
      }
    },
    '../media.js': {
      UNTRUSTED_MESSAGE: 'Untrusted link blocked.',
      detect(link) {
        if (!link) return null;
        if (String(link).startsWith('https://archive.org/details/')) return { type: 'archive' };
        if (String(link).startsWith('https://tubitv.com/')) return { type: 'tubi' };
        if (String(link).startsWith('https://untrusted.example/')) return { type: 'file' };
        return null;
      },
      allowedFor(ws, link) {
        if (String(link).startsWith('https://untrusted.example/')) return !!ws.allowUntrusted;
        return true;
      },
      async resolveMediaLink(link) {
        if (link.includes('bad-archive')) throw new Error('Archive resolve failed');
        return { link: `${link}/resolved.mp4`, title: 'Resolved Archive', duration: 95000 };
      },
      async screenMature(ws, video, said) {
        screenMatureCalls.push({ link: video.link, hadMatureProp: Object.prototype.hasOwnProperty.call(video, 'mature'), said });
        if (video.link.includes('adult-blocked')) throw new Error('Mature content not allowed.');
        return video;
      }
    },
    '../youtube/search.js': {
      async videoById(id) {
        videoByIdCalls.push(id);
        if (id === 'failLookup1') throw new Error('yt lookup boom');
        if (id === 'liveNoDur01') return { title: 'Live Song', duration: 0, link: `https://www.youtube.com/watch?v=${id}` };
        return { title: `Found ${id}`, duration: 185000, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, link: `https://www.youtube.com/watch?v=${id}` };
      }
    }
  };

  const globals = {};
  if (clock) globals.Date = clock.Date;
  if (logCapture) globals.console = logCapture.console;

  const mod = loadCjsModule(source, {
    filename: virtualFilename,
    mocks: { ...defaultMocks, ...mocks },
    globals
  });
  return { mod, exports: mod.exports, internalStops, screenMatureCalls, videoByIdCalls };
}

function makeKaraokeApp(playerOverrides = {}, opts = {}) {
  const events = [];
  const host = opts.host || { id: 'host1', name: 'HostOne' };
  const s1 = opts.s1 || { id: 'singer1', name: 'Alice' };
  const s2 = opts.s2 || { id: 'singer2', name: 'Bob' };
  const instanceId = opts.instanceId || 'karaoke-room-1234';

  const hostWs = { id: 'ws-host', i: instanceId, u: host, type: 'ui', allowUntrusted: false };
  const s1Ws = { id: 'ws-s1', i: instanceId, u: s1, type: 'ui', allowUntrusted: false };
  const s2Ws = { id: 'ws-s2', i: instanceId, u: s2, type: 'ui', allowUntrusted: true };

  const player = {
    host,
    locked: false,
    isKaraoke: true,
    autoAdvance: false,
    paused: false,
    currentTrack: 0,
    currentTime: 0,
    lastStartTime: 1_700_000_000,
    playlist: [],
    singers: [],
    votes: [],
    sockets: [hostWs, s1Ws, s2Ws],
    ...playerOverrides
  };

  const app = {
    videoPlayers: { [instanceId]: player },
    onlyIfHost(ws, cb) {
      const p = app.videoPlayers[ws.i];
      if (!p) return;
      if (p.host && ws.u && ws.u.id === p.host.id) return cb();
      app.send(ws, 'error');
    },
    send(ws, command, data) {
      events.push(['send', ws.id, command, data === undefined ? null : JSON.parse(JSON.stringify(data))]);
    },
    async savePlayerState(id) {
      events.push(['save', id]);
    },
    getYoutubeId(link) {
      const m = /(?:youtu\.be\/|v=)([A-Za-z0-9_-]{11})/.exec(String(link || ''));
      return m ? m[1] : false;
    },
    _createVideoObject(videoData, user, source) {
      return { ...videoData, user, _source: source };
    },
    holdForReady(p, minWait) {
      events.push(['holdForReady', minWait]);
    },
    broadcastSingerList(id) {
      const p = app.videoPlayers[id];
      events.push(['broadcastSingerList', id, p ? p.singers.map(s => [s.user.id, s.approved]) : []]);
    }
  };

  return { app, player, hostWs, s1Ws, s2Ws, host, s1, s2, instanceId, events };
}

test('committed server/handlers/karaokeHandler.js matches fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'handlers/karaokeHandler target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, ENV_KEY);
  if (!process.env[ENV_KEY]) {
    assert.strictEqual(built, fresh, 'server/handlers/karaokeHandler.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/handlers/karaokeHandler.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/handlers/karaokeHandler.js');
  assert.deepStrictEqual(builtMod.required, [
    '../../public/commands.js',
    '../room-log.js',
    './hostHandler.js',
    '../media.js',
    '../youtube/search.js'
  ]);
});

test('parity: addToPlayers validation, archive resolve, mature screening, YouTube lookup, duplicates, and locked approval', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const env = loadKaraokeHandler(source, { clock, logCapture: logs });
    const k = env.exports;

    const r = makeKaraokeApp({ locked: false });
    // Missing room -> no-op
    await k.addToPlayers(r.app, { id: 'ws-none', i: 'missing', u: r.s1 }, { link: 'https://youtu.be/aaaaaaaaaaa' });
    // Empty / invalid / untrusted links
    await k.addToPlayers(r.app, r.s1Ws, null);
    await k.addToPlayers(r.app, r.s1Ws, { link: '' });
    await k.addToPlayers(r.app, r.s1Ws, { link: 'not-a-link' });
    await k.addToPlayers(r.app, r.s1Ws, { link: 'https://untrusted.example/song.mp4' }); // untrusted blocked
    // Archive resolve failure
    await k.addToPlayers(r.app, r.s1Ws, { link: 'https://archive.org/details/bad-archive' });
    // Mature screening failure (ensure mature prop stripped & passed as `said`)
    const inputMature = { link: 'https://tubitv.com/adult-blocked', mature: true, title: 'Adult' };
    await k.addToPlayers(r.app, r.s1Ws, inputMature);
    // Input object must NOT be mutated!
    const inputStillHasMature = inputMature.mature === true;

    // Valid YouTube song missing duration -> triggers videoById lookup
    await k.addToPlayers(r.app, r.s1Ws, { link: 'https://youtu.be/aaaaaaaaaaa', title: 'Unknown Title', duration: 0 });
    // Duplicate singer blocked
    await k.addToPlayers(r.app, r.s1Ws, { link: 'https://youtu.be/bbbbbbbbbbb', title: 'Dup', duration: 100000 });

    // Allowed untrusted + archive resolve success
    await k.addToPlayers(r.app, r.s2Ws, { link: 'https://archive.org/details/good-item' });

    // Locked room: guest song is unapproved (a: false), host song is approved (a: true)
    const r2 = makeKaraokeApp({ locked: true }, { instanceId: 'locked-k' });
    // Lookup failure -> keeps original video & warns
    await k.addToPlayers(r2.app, r2.s1Ws, { link: 'https://youtu.be/failLookup1', title: 'Pasted', duration: 0 });
    // Lookup returns duration 0 (live) -> preserves original duration (55000)
    await k.addToPlayers(r2.app, r2.s2Ws, { link: 'https://youtu.be/liveNoDur01', title: '', duration: 55000 });
    // Host adds already-complete YouTube song -> no videoById call!
    await k.addToPlayers(r2.app, r2.hostWs, { link: 'https://youtu.be/complete123', title: 'Full Song', duration: 200000 });

    return {
      inputStillHasMature,
      rSingers: r.player.singers,
      rEvents: r.events,
      r2Singers: r2.player.singers,
      r2Events: r2.events,
      screenMatureCalls: env.screenMatureCalls,
      videoByIdCalls: env.videoByIdCalls,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.inputStillHasMature, true);
  assert.strictEqual(b.screenMatureCalls[0].hadMatureProp, false);
  assert.strictEqual(b.screenMatureCalls[0].said, true);
  assert.deepStrictEqual(b.videoByIdCalls, ['aaaaaaaaaaa', 'failLookup1', 'liveNoDur01']);
  assert.strictEqual(b.rSingers[0].video.duration, 185000);
  assert.strictEqual(b.rSingers[1].video.link, 'https://archive.org/details/good-item/resolved.mp4');
  assert.strictEqual(b.r2Singers[0].approved, false);
  assert.strictEqual(b.r2Singers[1].video.duration, 55000);
  assert.strictEqual(b.r2Singers[2].approved, true);
});

test('parity: removeFromPlayers, moveSinger, approveSinger, approveAll, and isApproved', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const env = loadKaraokeHandler(source, { clock, logCapture: logs });
    const k = env.exports;

    const approvedChecks = [
      k.isApproved({ approved: undefined }),
      k.isApproved({ approved: true }),
      k.isApproved({ approved: false })
    ];

    const r = makeKaraokeApp({
      playlist: [{ link: 'now-playing', user: { id: 'singer1', name: 'Alice' } }],
      singers: [
        { user: { id: 'singer1', name: 'Alice' }, video: { link: 'v1' }, timestamp: 1, approved: true },
        { user: { id: 'singer2', name: 'Bob' }, video: { link: 'v2' }, timestamp: 2, approved: false },
        { user: { id: 'singer3', name: 'Cara' }, video: { link: 'v3' }, timestamp: 3, approved: false }
      ]
    });

    // Non-host cannot remove another user
    await k.removeFromPlayers(r.app, r.s1Ws, 'singer2');
    // Self can remove themselves (also currently singing -> stops player AND removes from queue, single save via internalStop)
    await k.removeFromPlayers(r.app, r.s1Ws, 'singer1');
    const savesAfterCurrentAndQueue = r.events.filter(e => e[0] === 'save').length;

    // Host moves singer3 up (index 1 -> 0) and down (0 -> 1); invalid moves ignored
    await k.moveSinger(r.app, r.s2Ws, { userId: 'singer3', direction: 'up' }); // non-host rejected
    await k.moveSinger(r.app, r.hostWs, { userId: 'missing', direction: 'up' });
    await k.moveSinger(r.app, r.hostWs, { userId: 'singer2', direction: 'up' }); // index 0 can't go up
    await k.moveSinger(r.app, r.hostWs, { userId: 'singer3', direction: 'down' }); // last can't go down
    await k.moveSinger(r.app, r.hostWs, { userId: 'singer3', direction: 'up' }); // valid: 1 -> 0
    await k.moveSinger(r.app, r.hostWs, { userId: 'singer3', direction: 'down' }); // valid: 0 -> 1
    // Broken null payload throws TypeError in both
    let moveNullErr = null;
    try { await k.moveSinger(r.app, r.hostWs, null); } catch (e) { moveNullErr = e.name; }

    // approveSinger: non-host rejected, host approves singer2, approving already-approved is no-op
    await k.approveSinger(r.app, r.s2Ws, 'singer2');
    await k.approveSinger(r.app, r.hostWs, 'singer2');
    const broadcastsAfterApprove1 = r.events.filter(e => e[0] === 'broadcastSingerList').length;
    await k.approveSinger(r.app, r.hostWs, 'singer2'); // already approved -> no-op
    const broadcastsAfterApproveDup = r.events.filter(e => e[0] === 'broadcastSingerList').length;

    // approveAll: approves remaining singer3 (returns true), second call returns false, missing returns false
    const all1 = k.approveAll(r.app, r.instanceId);
    const all2 = k.approveAll(r.app, r.instanceId);
    const allMissing = k.approveAll(r.app, 'missing');

    // Host removes non-singing queued user -> saves state directly
    await k.removeFromPlayers(r.app, r.hostWs, 'singer2');
    // Host removes missing user -> no-op
    await k.removeFromPlayers(r.app, r.hostWs, 'nobody');

    return {
      approvedChecks,
      savesAfterCurrentAndQueue,
      moveNullErr,
      broadcastsAfterApprove1,
      broadcastsAfterApproveDup,
      all1,
      all2,
      allMissing,
      remainingSingers: r.player.singers.map(s => s.user.id),
      internalStops: env.internalStops,
      events: r.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.approvedChecks, [true, true, false]);
  assert.strictEqual(b.savesAfterCurrentAndQueue, 1);
  assert.strictEqual(b.moveNullErr, 'TypeError');
  assert.strictEqual(b.broadcastsAfterApprove1, 1);
  assert.strictEqual(b.broadcastsAfterApproveDup, 1);
  assert.strictEqual(b.all1, true);
  assert.strictEqual(b.all2, false);
  assert.strictEqual(b.allMissing, false);
  assert.deepStrictEqual(b.remainingSingers, ['singer3']);
});

test('parity: playKaraokeTrack, playNextKaraokeSong, restartSong, and toggleAutoAdvance', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const startSec = 1_700_000_000;
    const clock = createFakeClock(startSec * 1000);
    const logs = createLogCapture();
    const env = loadKaraokeHandler(source, { clock, logCapture: logs });
    const k = env.exports;

    const r = makeKaraokeApp({
      locked: true,
      paused: true,
      singers: [
        { user: { id: 'singer1', name: 'Alice' }, video: { link: 'v1', title: 'S1' }, timestamp: 1, approved: false },
        { user: { id: 'singer2', name: 'Bob' }, video: { link: 'v2', title: 'S2' }, timestamp: 2, approved: true },
        { user: { id: 'singer3', name: 'Cara' }, video: { link: 'v3', title: 'S3' }, timestamp: 3, approved: false }
      ]
    });

    // Non-host cannot play specific singer
    await k.playKaraokeTrack(r.app, r.s2Ws, { userId: 'singer2' });
    // Host playing missing singer -> error
    await k.playKaraokeTrack(r.app, r.hostWs, { userId: 'nobody' });
    // Non-host cannot start next while locked
    await k.playKaraokeTrack(r.app, r.s2Ws, null);

    // Unlock: wrong singer (s1 is unapproved, so next approved is s2) cannot start
    r.player.locked = false;
    await k.playKaraokeTrack(r.app, r.s1Ws, null);
    // If song already playing, even next singer cannot cut in
    r.player.playlist = [{ link: 'ongoing', user: r.host }];
    await k.playKaraokeTrack(r.app, r.s2Ws, null);
    // Once playlist empty, next approved singer (s2) CAN start their own song!
    r.player.playlist = [];
    await k.playKaraokeTrack(r.app, r.s2Ws, null);
    const stateAfterS2Start = {
      playingLink: r.player.playlist[0].link,
      paused: r.player.paused,
      currentTime: r.player.currentTime,
      lastStartTime: r.player.lastStartTime,
      queueIds: r.player.singers.map(s => s.user.id)
    };

    // Host jumps to specific unapproved singer (singer3 at index 1) -> approves, moves to front, plays
    clock.advance(10_000);
    await k.playKaraokeTrack(r.app, r.hostWs, { userId: 'singer3' });
    const stateAfterHostPickS3 = {
      playingLink: r.player.playlist[0].link,
      queueIds: r.player.singers.map(s => s.user.id)
    };

    // Remaining singer1 is unapproved -> playKaraokeTrack(null) is no-op
    await k.playKaraokeTrack(r.app, r.hostWs, null);
    // playNextKaraokeSong with singer missing video -> no-op
    r.player.singers.push({ user: { id: 'emptyvid', name: 'Empty' }, video: null, timestamp: 4, approved: true });
    await k.playNextKaraokeSong(r.app, r.instanceId);

    // restartSong: non-host non-singer ignored; current singer (singer3) or host allowed; resets paused & countdown
    r.player.paused = true;
    r.player.currentTime = 45;
    await k.restartSong(r.app, r.s1Ws); // ignored
    const pausedAfterStrangerRestart = r.player.paused;
    const s3Ws = { id: 'ws-s3', i: r.instanceId, u: { id: 'singer3', name: 'Cara' }, type: 'ui' };
    clock.advance(5_000);
    await k.restartSong(r.app, s3Ws); // current singer restarts
    const stateAfterSingerRestart = { paused: r.player.paused, currentTime: r.player.currentTime, lastStartTime: r.player.lastStartTime };
    clock.advance(5_000);
    await k.restartSong(r.app, r.hostWs); // host restarts

    // toggleAutoAdvance: non-host rejected, host flips false -> true -> false
    await k.toggleAutoAdvance(r.app, r.s1Ws);
    await k.toggleAutoAdvance(r.app, r.hostWs);
    const autoAfterOn = r.player.autoAdvance;
    await k.toggleAutoAdvance(r.app, r.hostWs);
    const autoAfterOff = r.player.autoAdvance;

    return {
      stateAfterS2Start,
      stateAfterHostPickS3,
      pausedAfterStrangerRestart,
      stateAfterSingerRestart,
      autoAfterOn,
      autoAfterOff,
      events: r.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.stateAfterS2Start.playingLink, 'v2');
  assert.strictEqual(b.stateAfterS2Start.paused, false);
  assert.strictEqual(b.stateAfterS2Start.currentTime, -3);
  assert.strictEqual(b.stateAfterS2Start.lastStartTime, 1_700_000_003);
  assert.strictEqual(b.stateAfterHostPickS3.playingLink, 'v3');
  assert.strictEqual(b.pausedAfterStrangerRestart, true);
  assert.strictEqual(b.stateAfterSingerRestart.paused, false);
  assert.strictEqual(b.stateAfterSingerRestart.currentTime, -3);
  assert.strictEqual(b.autoAfterOn, true);
  assert.strictEqual(b.autoAfterOff, false);
});

test('a song starts with the lyrics its singer set in their preview, which are remembered when they chose them', async () => {
  const { built } = readServerSources(REL, ENV_KEY);
  const env = loadKaraokeHandler(built, { clock: createFakeClock(1_700_000_000_000), logCapture: createLogCapture() });
  const play = async (lyrics, kept = null) => {
    const r = makeKaraokeApp();
    const settled = [];
    r.app.lyricsMemory = { get: () => kept, settle: (room, link, choice, still) => settled.push({ choice: JSON.parse(JSON.stringify(choice)), still }) };
    const link = 'https://www.youtube.com/watch?v=aaaaaaaaaa1';
    // As the server's own does: a correction kept for the video, and nothing of what was sent.
    r.app._createVideoObject = (v, user) => ({ link: v.link, title: v.title, user, ...(kept ? { lyrics: kept } : {}) });
    await env.exports.addToPlayers(r.app, r.s1Ws, { link, title: 'A - B', duration: 1000, ...(lyrics === undefined ? {} : { lyrics }) });
    await env.exports.playKaraokeTrack(r.app, r.hostWs, {});
    const track = r.player.playlist[0];
    const started = r.events.find(e => e[2] === 'track-changed');
    assert.deepEqual(started[3].track.lyrics, track.lyrics && JSON.parse(JSON.stringify(track.lyrics)));
    return { lyrics: track.lyrics && JSON.parse(JSON.stringify(track.lyrics)), settled, track, player: r.player };
  };
  const chosen = await play({ id: -1, offset: 0.504, junk: 'x' });
  assert.deepEqual([chosen.lyrics, chosen.settled[0].choice], [{ id: -1, offset: 0.5 }, { id: -1, offset: 0.5 }]);
  assert.equal(chosen.settled[0].still(), true);
  chosen.track.lyrics = {}; // changed as it plays: that's the one to remember
  assert.equal(chosen.settled[0].still(), false);
  // Only the match that showed: used, not remembered.
  const auto = await play({ id: 7, auto: true });
  assert.deepEqual([auto.lyrics, auto.settled.length], [{ id: 7 }, 0]);
  // As it was already remembered, and one put back over it.
  assert.equal((await play({ offset: 1 }, { offset: 1 })).settled.length, 0);
  const reset = await play({}, { offset: 1 });
  assert.deepEqual([reset.lyrics, reset.settled[0].choice], [{}, {}]);
  // None set, or nonsense.
  assert.deepEqual((await play(undefined, { offset: 1 })).lyrics, { offset: 1 });
  assert.equal((await play('nonsense')).lyrics, undefined);
  assert.deepEqual((await play({ id: 'x', offset: 1e9 })).lyrics, { offset: 120 });
});
