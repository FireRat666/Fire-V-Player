'use strict';
// Build verification and side-by-side behavioral parity tests for server/handlers/playlistHandler.js.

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

const REL = 'handlers/playlistHandler';
const ENV_KEY = 'FVP_TEST_PLAYLIST_HANDLER_PATH';

function createDeterministicMath(values) {
  let idx = 0;
  return Object.assign(Object.create(Math), {
    random() {
      const v = values[idx % values.length];
      idx++;
      return v;
    }
  });
}

function loadPlaylistHandler(source, { clock, logCapture, mathValues, mocks = {} } = {}) {
  const { virtualFilename } = readServerSources(REL, ENV_KEY);
  const karaokeCalls = [];
  const screenMatureCalls = [];
  const videoByIdCalls = [];

  const defaultMocks = {
    '../youtube/search.js': {
      async videoById(id) {
        videoByIdCalls.push(id);
        if (id === 'failVid0001') throw new Error('YT lookup failed');
        return {
          title: `YT ${id}`,
          duration: 120000,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          link: `https://www.youtube.com/watch?v=${id}`
        };
      }
    },
    '../media.js': {
      MAX_LINK_LENGTH: 1000,
      UNTRUSTED_MESSAGE: 'Untrusted link refused.',
      detect(link) {
        const s = String(link || '');
        if (s.startsWith('https://drive.google.com/file/d/')) return { type: 'file', url: s.replace('/view', '/direct') };
        if (s.startsWith('https://archive.org/details/')) return { type: 'archive' };
        if (s.startsWith('https://www.loc.gov/item/')) return { type: 'loc' };
        if (s.startsWith('https://www.eso.org/public/videos/')) return { type: 'eso' };
        if (s.startsWith('https://tubitv.com/series/')) return { type: 'tubi', kind: 'series' };
        if (s.startsWith('https://tubitv.com/movies/')) return { type: 'tubi', kind: 'movie' };
        if (s.startsWith('https://vimeo.com/')) return { type: 'vimeo' };
        if (s.startsWith('https://untrusted.example/')) return { type: 'file' };
        if (s.startsWith('https://radio-direct.example/')) return { type: 'file' };
        return null;
      },
      allowedFor(ws, link) {
        const s = String(link || '');
        if (s.startsWith('https://untrusted.example/') || /#radio$/.test(s)) return !!ws.allowUntrusted;
        return true;
      },
      allowsMature(ws) {
        return !!(ws && ws.allowMature);
      },
      needsRating(link) {
        const s = String(link || '');
        return s.startsWith('https://tubitv.com/') || s.startsWith('https://archive.org/');
      },
      async resolveMediaLink(link) {
        const s = String(link || '');
        if (s.startsWith('https://radio-direct.example/')) {
          return { title: 'Direct Radio', duration: 0, link: `${s}#radio`, refused: s.includes('refused') };
        }
        if (s.startsWith('https://archive.org/details/')) {
          return { title: 'Archive Clip', duration: 90000, link: `${s}/file.mp4` };
        }
        if (s.startsWith('https://www.loc.gov/item/')) {
          return { title: 'LOC Film', duration: 0, link: `${s}/film.mp4` };
        }
        if (s.startsWith('https://www.eso.org/public/videos/')) {
          return { title: 'ESO Clip', duration: 45000, link: `${s}/clip.mp4` };
        }
        if (s.startsWith('https://tubitv.com/series/')) {
          return { title: 'Tubi Ep 1', duration: 60000, link: 'https://tubitv.com/tv-shows/ep1' };
        }
        if (s.startsWith('https://vimeo.com/')) {
          return { title: 'Vimeo Title', duration: 50000, link: s };
        }
        return null;
      },
      async sniffRadio(link) {
        const s = String(link || '');
        if (s.startsWith('https://sniff-radio.example/')) {
          return { title: 'Sniffed Radio', duration: 0, link: `${s}#radio`, refused: s.includes('refused') };
        }
        return null;
      },
      async screenMature(ws, item, said) {
        screenMatureCalls.push({ link: item && item.link, said });
        if (item && String(item.link || '').includes('adult-blocked') && !ws.allowMature) {
          throw new Error('Mature blocked');
        }
        const out = item && typeof item === 'object' ? { ...item } : item;
        if (out && typeof out === 'object') delete out.mature;
        return out;
      },
      filterMature(ws, items) {
        const allow = !!(ws && ws.allowMature);
        const kept = [];
        for (const item of items || []) {
          if (!item || typeof item !== 'object') continue;
          const { mature, ...rest } = item;
          if (mature === true && !allow) continue;
          kept.push(rest);
        }
        return { items: kept, skipped: (items || []).length - kept.length };
      }
    },
    '../lists.js': {
      isPlaylistSource(id) {
        const s = String(id || '');
        return s.startsWith('PL') || s.startsWith('https://lists.example/');
      },
      errorMessage(err) {
        return err && err.isListError ? err.message : 'Could not load that playlist.';
      },
      async loadAny(id) {
        if (id === 'PLfail000000000') {
          const e = new Error('Custom list error');
          e.isListError = true;
          throw e;
        }
        if (id === 'PLempty00000000') {
          return { title: 'Empty List', items: [{ link: 'https://untrusted.example/x.mp4', title: 'Untrusted' }], dropped: 1, truncated: false };
        }
        if (id === 'PLrefused200000') {
          return {
            title: 'Radio Mix',
            items: [
              { link: 'https://vimeo.com/r1', title: 'R1', duration: 1000, refused: true },
              { link: 'https://vimeo.com/r2', title: 'R2', duration: 1000, refused: true }
            ],
            dropped: 0,
            truncated: false,
            station: true
          };
        }
        if (id === 'PLbig0000000000') {
          return {
            title: 'Huge List',
            items: Array.from({ length: 505 }, (_, i) => ({ link: `https://vimeo.com/big${i}`, title: `Big ${i}`, duration: 1000 })),
            dropped: 0,
            truncated: true
          };
        }
        return {
          title: `List ${id}`,
          items: [
            { link: 'https://www.youtube.com/watch?v=11111111111', title: 'Item 1', duration: 60000 },
            { link: 'https://tubitv.com/movies/adult-blocked', title: 'Adult Unrated', duration: 60000 },
            { link: 'https://tubitv.com/movies/safe-1', title: 'Safe Unrated', duration: 60000 },
            { link: 'https://vimeo.com/mature-marked', title: 'Marked Mature', duration: 60000, mature: true },
            { link: 'https://untrusted.example/skip.mp4', title: 'Skip Untrusted', duration: 60000 },
            { link: 'https://vimeo.com/too-long-' + 'a'.repeat(1000), title: 'Too Long', duration: 60000 },
            { link: 'https://vimeo.com/refused1', title: 'Refused 1', duration: 60000, refused: true }
          ],
          dropped: 1,
          truncated: false,
          partial: true
        };
      }
    },
    '../radio.js': {
      REFUSED_NOTE: 'Station refused this server.'
    },
    './karaokeHandler.js': {
      isApproved: s => s.approved !== false,
      async playKaraokeTrack(app, ws) {
        karaokeCalls.push(['playKaraokeTrack', ws.i, ws.u && ws.u.id]);
        const p = app.videoPlayers[ws.i];
        if (p && p.singers.length) {
          const next = p.singers.shift();
          p.playlist = [{ ...next.video, user: next.user }];
        }
      }
    }
  };

  const globals = {};
  if (clock) globals.Date = clock.Date;
  if (logCapture) globals.console = logCapture.console;
  if (mathValues) globals.Math = createDeterministicMath(mathValues);

  const mod = loadCjsModule(source, {
    filename: virtualFilename,
    mocks: { ...defaultMocks, ...mocks },
    globals
  });
  return { mod, exports: mod.exports, karaokeCalls, screenMatureCalls, videoByIdCalls };
}

function makePlaylistApp(playerOverrides = {}, opts = {}) {
  const events = [];
  const host = opts.host || { id: 'host1', name: 'HostOne' };
  const guest = opts.guest || { id: 'guest1', name: 'GuestOne' };
  const guest2 = opts.guest2 || { id: 'guest2', name: 'GuestTwo' };
  const instanceId = opts.instanceId || 'pl-room-1234';

  const hostWs = { id: 'ws-host', i: instanceId, u: host, type: 'ui', allowUntrusted: false, allowMature: false };
  const guestWs = { id: 'ws-guest', i: instanceId, u: guest, type: 'ui', allowUntrusted: false, allowMature: false };
  const guest2Ws = { id: 'ws-guest2', i: instanceId, u: guest2, type: 'ui', allowUntrusted: true, allowMature: true };

  const player = {
    host,
    locked: false,
    canVote: false,
    isKaraoke: false,
    paused: false,
    currentTrack: 0,
    currentTime: 0,
    lastStartTime: 1_700_000_000,
    gen: 1,
    playlist: [],
    waiting: [],
    singers: [],
    lists: [],
    votes: [],
    sockets: [hostWs, guestWs],
    ...playerOverrides
  };

  const pending = [];
  const app = {
    videoPlayers: { [instanceId]: player },
    onlyIfHost(ws, cb, locked, inKaraoke = false) {
      const p = app.videoPlayers[ws.i];
      if (!p) return;
      const open = locked === false && (!p.isKaraoke || inKaraoke);
      if ((p.host && ws.u && p.host.id === ws.u.id) || open) {
        const prom = Promise.resolve(cb());
        pending.push(prom);
        return prom;
      }
      app.send(ws, 'error');
    },
    send(ws, command, data) {
      events.push(['send', ws.id, command, data === undefined ? null : JSON.parse(JSON.stringify(data))]);
    },
    async savePlayerState(id) {
      events.push(['save', id]);
    },
    updateClients(id, type) {
      events.push(['updateClients', id, type || null]);
    },
    holdForReady(p) {
      events.push(['holdForReady', p.currentTrack]);
    },
    resetBrowserIfNeedBe(p, idx) {
      events.push(['resetBrowser', idx]);
    },
    resetPlaylist(ws) {
      const p = app.videoPlayers[ws.i];
      if (p) {
        p.playlist.length = 0;
        p.currentTrack = 0;
        p.currentTime = 0;
        p.gen = (p.gen || 0) + 1;
      }
      events.push(['resetPlaylist', ws.i]);
    },
    updateVotes(id) {
      events.push(['updateVotes', id]);
    },
    getYoutubeId(link) {
      const m = /(?:youtu\.be\/|v=)([A-Za-z0-9_-]{11})/.exec(String(link || ''));
      return m ? m[1] : false;
    },
    _isDuplicateVideo(p, link) {
      const id = app.getYoutubeId(link);
      if (!id) return !!link && p.playlist.some(v => v.link === link);
      return p.playlist.some(v => app.getYoutubeId(v.link) === id);
    },
    _createVideoObject(videoData, user, source, isYoutubeWebsite) {
      return {
        link: videoData.link || videoData.url || '',
        title: videoData.title || 'Unknown Title',
        duration: Number(videoData.duration) || 0,
        thumbnail: videoData.thumbnail || '',
        ...(videoData.live === true ? { live: true } : {}),
        user,
        _source: source,
        _ytWeb: !!isYoutubeWebsite
      };
    }
  };

  async function drain() {
    while (pending.length) {
      const batch = pending.splice(0, pending.length);
      await Promise.all(batch);
    }
  }

  return { app, player, hostWs, guestWs, guest2Ws, host, guest, guest2, instanceId, events, drain };
}

test('committed server/handlers/playlistHandler.js matches fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'handlers/playlistHandler target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, ENV_KEY);
  if (!process.env[ENV_KEY]) {
    assert.strictEqual(built, fresh, 'server/handlers/playlistHandler.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/handlers/playlistHandler.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/handlers/playlistHandler.js');
  // Late require ./karaokeHandler.js must NOT be loaded at top level!
  assert.deepStrictEqual(builtMod.required, [
    '../../public/commands.js',
    '../room-log.js',
    '../youtube/search.js',
    '../media.js',
    '../lists.js',
    '../radio.js'
  ]);
});

test('parity: addToPlaylist, resolveVideoData/Link, inOrder sequencing, link limits, and async race guards', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    let releaseFirst;
    const firstLookup = new Promise(res => { releaseFirst = res; });

    const env = loadPlaylistHandler(source, {
      clock,
      logCapture: logs,
      mocks: {
        '../youtube/search.js': {
          async videoById(id) {
            if (id === 'slowVid0001') {
              await firstLookup;
              return { title: 'Slow First', duration: 10000, link: `https://www.youtube.com/watch?v=${id}` };
            }
            if (id === 'failVid0001') throw new Error('boom');
            return { title: `YT ${id}`, duration: 120000, link: `https://www.youtube.com/watch?v=${id}` };
          }
        }
      }
    });
    const p = env.exports;
    const r = makePlaylistApp();

    // 1. inOrder sequencing: slowVid0001 sent BEFORE fastVid0002 -> must land in order [slow, fast]!
    const p1 = p.addToPlaylist(r.app, r.hostWs, 'https://youtu.be/slowVid0001');
    const p2 = p.addToPlaylist(r.app, r.hostWs, 'https://youtu.be/fastVid0002');
    releaseFirst();
    await Promise.all([p1, p2]);
    const orderAfterInOrder = r.player.playlist.map(v => v.link);

    // 2. Duplicate video (youtu.be vs watch?v=)
    await p.addToPlaylist(r.app, r.hostWs, 'https://www.youtube.com/watch?v=fastVid0002');

    // 3. String resolution paths: untrusted, #radio untrusted vs trusted, sniffRadio, invalid
    await p.addToPlaylist(r.app, r.hostWs, 'https://untrusted.example/a.mp4');
    await p.addToPlaylist(r.app, r.hostWs, 'https://radio-direct.example/refused'); // untrusted -> blocked
    r.hostWs.allowUntrusted = true;
    await p.addToPlaylist(r.app, r.hostWs, 'https://radio-direct.example/refused'); // allowed + REFUSED_NOTE!
    await p.addToPlaylist(r.app, r.hostWs, 'https://sniff-radio.example/stream'); // sniffed!
    await p.addToPlaylist(r.app, r.hostWs, 'not-a-valid-video');

    // 4. Object resolution paths: strip live & mature, drive share URL -> direct URL, archive/loc/eso/tubi-series, title slice(200), link length > 1000
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://drive.google.com/file/d/abc/view', title: 'X'.repeat(250), live: true, duration: '45000' });
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://archive.org/details/item1', duration: 1000 });
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://www.loc.gov/item/loc1', duration: 7777 }); // fallback duration when file.duration is 0
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://www.eso.org/public/videos/e1' });
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://tubitv.com/series/123', mature: false });
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://vimeo.com/notitle' }); // !title -> resolveMediaLink
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://unknown.example/nope', title: 'No' }); // unplayable
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://vimeo.com/' + 'z'.repeat(990), title: 'Too Long' }); // > 1000 chars
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://vimeo.com/' + 'y'.repeat(982), title: 'Exact 1000' }); // === 1000 chars (allowed!)
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://youtu.be/needMeta001', title: 'Unknown Title', duration: 0 });
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://youtu.be/skipUpd0001', title: 'Skip', duration: 5000 }, true, true);

    // 5. Playlist full cap at 500 (499 allowed, 500 rejected)
    const rFull = makePlaylistApp({
      playlist: Array.from({ length: 499 }, (_, i) => ({ link: `https://vimeo.com/f${i}`, title: `F${i}`, duration: 1000 }))
    }, { instanceId: 'full-room' });
    await p.addToPlaylist(rFull.app, rFull.hostWs, { link: 'https://vimeo.com/f499', title: '500th', duration: 1000 });
    const lenAt500 = rFull.player.playlist.length;
    await p.addToPlaylist(rFull.app, rFull.hostWs, { link: 'https://vimeo.com/f500', title: '501st', duration: 1000 });
    const lenAfter501 = rFull.player.playlist.length;

    // 6. Race guards: locked mid-lookup & mode switched mid-lookup
    let releaseRace;
    const raceWait = new Promise(res => { releaseRace = res; });
    let lookupsEntered = 0;
    let bothEntered;
    const enteredPromise = new Promise(res => { bothEntered = res; });
    const envRace = loadPlaylistHandler(source, {
      clock,
      logCapture: logs,
      mocks: {
        '../youtube/search.js': {
          async videoById(id) {
            lookupsEntered++;
            if (lookupsEntered === 2) bothEntered();
            await raceWait;
            return { title: `YT ${id}`, duration: 60000, link: `https://www.youtube.com/watch?v=${id}` };
          }
        }
      }
    });
    const rRace = makePlaylistApp({}, { instanceId: 'race-room' });
    const guestLockedMid = envRace.exports.addToPlaylist(rRace.app, rRace.guestWs, 'https://youtu.be/raceLock001');
    const hostModeMid = envRace.exports.addToPlaylist(rRace.app, rRace.hostWs, 'https://youtu.be/raceMode001');
    await enteredPromise;
    rRace.player.locked = true;
    rRace.player.isKaraoke = true;
    releaseRace();
    await Promise.all([guestLockedMid, hostModeMid]);
    await rRace.drain();

    return {
      orderAfterInOrder,
      finalPlaylist: r.player.playlist,
      events: r.events,
      lenAt500,
      lenAfter501,
      rFullEvents: rFull.events,
      rRacePlaylist: rRace.player.playlist,
      rRaceEvents: rRace.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.orderAfterInOrder, [
    'https://www.youtube.com/watch?v=slowVid0001',
    'https://www.youtube.com/watch?v=fastVid0002'
  ]);
  assert.strictEqual(b.lenAt500, 500);
  assert.strictEqual(b.lenAfter501, 500);
  assert.strictEqual(b.rRacePlaylist.length, 0);
});

test('parity: suggestVideo, waiting caps (3/user, 30/room), approveVideo, rejectVideo, approveAllVideos, and dropWaiting', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const env = loadPlaylistHandler(source, { clock, logCapture: logs });
    const p = env.exports;

    const r = makePlaylistApp({ locked: true });
    // Non-host in locked playlist mode suggests up to 3 videos; 4th rejected!
    await p.addToPlaylist(r.app, r.guestWs, { link: 'https://vimeo.com/w1', title: 'Wait 1', duration: 1000 });
    await p.addToPlaylist(r.app, r.guestWs, { link: 'https://vimeo.com/w1', title: 'Dup Wait', duration: 1000 }); // duplicate waiting
    await p.addToPlaylist(r.app, r.guestWs, { link: 'https://vimeo.com/w2', title: 12345, duration: 1000 }); // non-string title sanitized
    await p.addToPlaylist(r.app, r.guestWs, { link: 'https://vimeo.com/w3', title: 'Wait 3', duration: 1000 });
    await p.addToPlaylist(r.app, r.guestWs, { link: 'https://vimeo.com/w4', title: 'Wait 4', duration: 1000 }); // 4th blocked!
    const afterUserCap = p.waitingFor(r.player);

    // Reject permissions: other guest rejected, adder can reject own, host can reject anyone's
    await p.rejectVideo(r.app, r.guest2Ws, 'https://vimeo.com/w1'); // ERROR
    await p.rejectVideo(r.app, r.guestWs, 'https://vimeo.com/w2');  // self OK
    await p.rejectVideo(r.app, r.hostWs, 'https://vimeo.com/w3');   // host OK
    const afterRejects = p.waitingFor(r.player);

    // Host adds same link directly -> dropWaiting clears it from waiting!
    await p.addToPlaylist(r.app, r.hostWs, { link: 'https://vimeo.com/w1', title: 'Host Direct', duration: 1000 });
    const afterDropWaiting = p.waitingFor(r.player);

    // Room cap of 30 waiting videos (pre-populate 29 from other users -> 30th allowed, 31st refused)
    const r30 = makePlaylistApp({
      locked: true,
      waiting: Array.from({ length: 29 }, (_, i) => ({
        video: { link: `https://vimeo.com/pre${i}`, title: `Pre ${i}`, duration: 1000 },
        user: { id: `other${i}`, name: `Other ${i}` },
        timestamp: i
      }))
    }, { instanceId: 'cap30' });
    await p.addToPlaylist(r30.app, r30.guestWs, { link: 'https://vimeo.com/pre29', title: '30th', duration: 1000 });
    const lenAt30 = r30.player.waiting.length;
    await p.addToPlaylist(r30.app, r30.guest2Ws, { link: 'https://vimeo.com/pre30', title: '31st', duration: 1000 });
    const lenAfter31 = r30.player.waiting.length;

    // Host approves one in playlist mode, then switches to karaoke and approves another -> savedPlaylist!
    await p.approveVideo(r30.app, r30.hostWs, 'https://vimeo.com/pre29');
    await r30.drain();
    r30.player.isKaraoke = true;
    await p.approveVideo(r30.app, r30.hostWs, 'https://vimeo.com/pre0');
    await r30.drain();
    const savedAfterKaraokeApprove = r30.player.savedPlaylist.playlist.map(v => v.link);

    // approveAllVideos empties remaining into savedPlaylist (karaoke) and returns true, then false
    const approvedAll1 = p.approveAllVideos(r30.app, r30.instanceId);
    const approvedAll2 = p.approveAllVideos(r30.app, r30.instanceId);

    // suggestVideo race: unlocked mid-lookup -> appends directly!
    let releaseUnlock;
    const waitUnlock = new Promise(res => { releaseUnlock = res; });
    const envU = loadPlaylistHandler(source, {
      clock,
      logCapture: logs,
      mocks: {
        '../youtube/search.js': {
          async videoById(id) {
            await waitUnlock;
            return { title: `Unlocked ${id}`, duration: 30000, link: `https://www.youtube.com/watch?v=${id}` };
          }
        }
      }
    });
    const rU = makePlaylistApp({ locked: true }, { instanceId: 'unlock-race' });
    const reqU = envU.exports.addToPlaylist(rU.app, rU.guestWs, 'https://youtu.be/unlk0000001');
    rU.player.locked = false;
    releaseUnlock();
    await reqU;

    return {
      afterUserCap,
      afterRejects,
      afterDropWaiting,
      lenAt30,
      lenAfter31,
      savedAfterKaraokeApprove,
      approvedAll1,
      approvedAll2,
      r30SavedCount: r30.player.savedPlaylist.playlist.length,
      rUPlaylist: rU.player.playlist,
      rEvents: r.events,
      r30Events: r30.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.afterUserCap.length, 3);
  assert.strictEqual(b.afterRejects.length, 1);
  assert.strictEqual(b.afterDropWaiting.length, 0);
  assert.strictEqual(b.lenAt30, 30);
  assert.strictEqual(b.lenAfter31, 30);
  assert.deepStrictEqual(b.savedAfterKaraokeApprove, ['https://vimeo.com/pre0']);
  assert.strictEqual(b.approvedAll1, true);
  assert.strictEqual(b.approvedAll2, false);
  assert.strictEqual(b.r30SavedCount, 29);
  assert.strictEqual(b.rUPlaylist.length, 1);
});

test('parity: fromPlaylist (append & replace), previewList concurrency cap, saveList (cap 50), and removeList', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    let releasePreview;
    const holdPreview = new Promise(res => { releasePreview = res; });

    const env = loadPlaylistHandler(source, {
      clock,
      logCapture: logs,
      mathValues: [0.123456789, 0.234567891, 0.345678912, 0.456789123]
    });
    const p = env.exports;
    const r = makePlaylistApp();

    // 1. Invalid source rejected
    await p.fromPlaylist(r.app, r.hostWs, { id: 'not-a-list' });
    // 2. Replace on empty playlist: filters adult-blocked, mature-marked, untrusted, too-long, notes refused & skipped
    await p.fromPlaylist(r.app, r.hostWs, { id: 'PLmix0000000000' });
    await r.drain();
    const afterReplaceLinks = r.player.playlist.map(v => v.link);

    // 3. Replace ignored when non-empty and !shouldClear; allowed when shouldClear: true
    await p.fromPlaylist(r.app, r.hostWs, { id: 'PLrefused200000' });
    await r.drain();
    const lenStillOld = r.player.playlist.length;
    await p.fromPlaylist(r.app, r.hostWs, { id: 'PLrefused200000', shouldClear: true });
    await r.drain();
    const linksAfterClearReplace = r.player.playlist.map(v => v.link);

    // 4. fromPlayer in karaoke mode ignored
    const rk = makePlaylistApp({ isKaraoke: true }, { instanceId: 'karaoke-fp' });
    await p.fromPlaylist(rk.app, rk.hostWs, { id: 'PLmix0000000000', fromPlayer: true });
    await rk.drain();
    const karaokeLen = rk.player.playlist.length;

    // 5. Append mode: guest allowed while unlocked; skips duplicates; hits MAX_PLAYLIST_IMPORT (500)
    await p.fromPlaylist(r.app, r.guestWs, { id: 'PLmix0000000000', append: true });
    await r.drain();
    await p.fromPlaylist(r.app, r.guestWs, { id: 'PLbig0000000000', append: true });
    await r.drain();
    const lenAfterBigAppend = r.player.playlist.length;
    // Error list & empty list
    await p.fromPlaylist(r.app, r.hostWs, { id: 'PLfail000000000', append: true });
    await r.drain();
    await p.fromPlaylist(r.app, r.hostWs, { id: 'PLempty00000000', shouldClear: true });
    await r.drain();

    // 6. previewList: invalid id, concurrency cap (>= 3 in-flight -> 4th gets busy error, then succeeds)
    const envSlow = loadPlaylistHandler(source, {
      clock,
      logCapture: logs,
      mocks: {
        '../lists.js': {
          isPlaylistSource: () => true,
          errorMessage: () => 'fail',
          async loadAny(id) {
            await holdPreview;
            return { title: `Slow ${id}`, items: [{ link: 'https://vimeo.com/1', title: '1', duration: 1000 }], dropped: 0, truncated: false, station: true };
          }
        }
      }
    });
    const rPrev = makePlaylistApp({}, { instanceId: 'prev-room' });
    await p.previewList(rPrev.app, rPrev.guestWs, { id: 'bad' });
    const q1 = envSlow.exports.previewList(rPrev.app, rPrev.guestWs, { id: 'PL100000000000' });
    const q2 = envSlow.exports.previewList(rPrev.app, rPrev.guestWs, { id: 'PL200000000000' });
    const q3 = envSlow.exports.previewList(rPrev.app, rPrev.guestWs, { id: 'PL300000000000' });
    const q4 = envSlow.exports.previewList(rPrev.app, rPrev.guestWs, { id: 'PL400000000000' }); // 4th refused!
    releasePreview();
    await Promise.all([q1, q2, q3, q4]);
    const previewsCounterAfter = rPrev.guestWs.listPreviews;

    // 7. saveList (works in karaoke while unlocked, dedupes to top, caps at 50) & removeList
    const rList = makePlaylistApp({
      isKaraoke: true,
      locked: false,
      lists: Array.from({ length: 50 }, (_, i) => ({ id: `old${i}`, link: `https://lists.example/old${i}`, title: `Old ${i}` }))
    }, { instanceId: 'lists-room' });
    await p.saveList(rList.app, rList.guestWs, { link: 'bad-link' });
    await p.saveList(rList.app, rList.guestWs, { link: 'PLempty00000000' });
    await rList.drain();
    await p.saveList(rList.app, rList.guestWs, { link: 'PLmix0000000000' }); // pushes old49 off cap 50!
    await rList.drain();
    const countAfter51st = rList.player.lists.length;
    const savedId = rList.player.lists[0].id;
    await p.saveList(rList.app, rList.guestWs, { link: 'PLmix0000000000' }); // dedupe replaces at top
    await rList.drain();
    const countAfterDedupe = rList.player.lists.length;
    const newSavedId = rList.player.lists[0].id;
    await p.removeList(rList.app, rList.guestWs, { id: 'missing-id' });
    await rList.drain();
    await p.removeList(rList.app, rList.guestWs, { id: newSavedId });
    await rList.drain();
    const countAfterRemove = rList.player.lists.length;

    return {
      afterReplaceLinks,
      lenStillOld,
      linksAfterClearReplace,
      karaokeLen,
      lenAfterBigAppend,
      previewsCounterAfter,
      countAfter51st,
      savedId,
      countAfterDedupe,
      countAfterRemove,
      rEvents: r.events,
      rPrevEvents: rPrev.events,
      rListEvents: rList.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.afterReplaceLinks, [
    'https://www.youtube.com/watch?v=11111111111',
    'https://tubitv.com/movies/safe-1',
    'https://vimeo.com/refused1'
  ]);
  assert.strictEqual(b.lenStillOld, 3);
  assert.strictEqual(b.karaokeLen, 0);
  assert.strictEqual(b.lenAfterBigAppend, 500);
  assert.strictEqual(b.previewsCounterAfter, 0);
  assert.strictEqual(b.countAfter51st, 50);
  assert.strictEqual(b.countAfterDedupe, 50);
  assert.strictEqual(b.countAfterRemove, 49);
});

test('parity: movePlaylistItem, removePlaylistItem, clearPlaylist, shufflePlaylist, addAndPlay, addAndPlayNext, setVote, and updateVotes', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const env = loadPlaylistHandler(source, {
      clock,
      logCapture: logs,
      mathValues: [0, 0, 0, 0, 0.5, 0.2, 0.8]
    });
    const p = env.exports;

    const r = makePlaylistApp({
      playlist: [
        { link: 'https://vimeo.com/1', title: 'V1', duration: 1000, votes: 0 },
        { link: 'https://vimeo.com/2', title: 'V2', duration: 1000, votes: 0 },
        { link: 'https://vimeo.com/3', title: 'V3', duration: 1000, votes: 0 }
      ],
      currentTrack: 1
    });

    // movePlaylistItem: preserves currentTrack identity; missing sends DOES_NOT_EXIST
    await p.movePlaylistItem(r.app, r.hostWs, { url: 'https://vimeo.com/missing', index: 0 });
    await r.drain();
    await p.movePlaylistItem(r.app, r.hostWs, { url: 'https://vimeo.com/3', index: 0 }); // V2 moves from 1 -> 2
    await r.drain();
    const trackAfterMove = r.player.currentTrack;

    // removePlaylistItem: before currentTrack decrements it; out of bounds ignored
    await p.removePlaylistItem(r.app, r.hostWs, -1);
    await p.removePlaylistItem(r.app, r.hostWs, 99);
    await p.removePlaylistItem(r.app, r.hostWs, 0); // V2 moves from 2 -> 1
    await r.drain();
    const trackAfterRemove = r.player.currentTrack;

    // addAndPlayNext: inserts at currentTrack + 1, drops waiting
    r.player.waiting = [{ video: { link: 'https://vimeo.com/next1', title: 'Next 1' }, user: r.guest, timestamp: 1 }];
    await p.addAndPlayNext(r.app, r.hostWs, { link: 'https://vimeo.com/next1', title: 'Next 1', duration: 5000 });
    await r.drain();
    const linksAfterPlayNext = r.player.playlist.map(v => v.link);

    // addAndPlay in playlist mode: non-host rejected even when unlocked; host appends & switches track
    await p.addAndPlay(r.app, r.guestWs, { link: 'https://vimeo.com/playnow', title: 'Now', duration: 5000 });
    await p.addAndPlay(r.app, r.hostWs, { link: 'https://vimeo.com/playnow', title: 'Now', duration: 5000 });
    await r.drain();
    const trackAfterPlayNow = r.player.currentTrack;

    // setVote & updateVotes: ignore current track, replace same user's vote, sort descending keeping current at 0
    r.player.canVote = true;
    await p.setVote(r.app, r.guestWs, r.player.playlist[r.player.currentTrack].link, false); // ignored (playing!)
    await p.setVote(r.app, r.guestWs, 'https://vimeo.com/1', false); // +1
    await p.setVote(r.app, r.guest2Ws, 'https://vimeo.com/1', false); // +2
    await p.setVote(r.app, r.guestWs, 'https://vimeo.com/2', true); // -1
    await p.setVote(r.app, r.guestWs, 'https://vimeo.com/1', true); // replaces guest1's upvote -> net 0
    const orderAfterVotes = r.player.playlist.map(v => [v.link, v.votes]);

    // shufflePlaylist with deterministic Math.random
    await p.shufflePlaylist(r.app, r.hostWs);
    const orderAfterShuffle = r.player.playlist.map(v => v.link);

    // clearPlaylist (skipUpdate false & true)
    await p.clearPlaylist(r.app, r.hostWs, false);
    await r.drain();
    await p.clearPlaylist(r.app, r.hostWs, true);
    await r.drain();

    // addAndPlay in karaoke mode: late-requires ./karaokeHandler.js!
    const rk = makePlaylistApp({
      isKaraoke: true,
      locked: false,
      playlist: [{ link: 'https://youtu.be/playing0001', title: 'Playing' }],
      singers: [
        { user: r.guest, video: { link: 'https://www.youtube.com/watch?v=queued00001', title: 'Queued' }, timestamp: 1, approved: true }
      ]
    }, { instanceId: 'karaoke-aap' });
    // Playing song -> error
    await p.addAndPlay(rk.app, rk.guestWs, { link: 'https://youtu.be/queued00001' });
    await rk.drain();
    rk.player.playlist = [];
    // Wrong user (guest2 is not next singer) -> error
    await p.addAndPlay(rk.app, rk.guest2Ws, { link: 'https://youtu.be/queued00001' });
    await rk.drain();
    // Right user, wrong song -> error
    await p.addAndPlay(rk.app, rk.guestWs, { link: 'https://youtu.be/other000001' });
    await rk.drain();
    // Right user, same YouTube song via short link -> delegates to karaoke.playKaraokeTrack + resetBrowserIfNeedBe!
    await p.addAndPlay(rk.app, rk.guestWs, 'https://youtu.be/queued00001');
    await rk.drain();

    return {
      trackAfterMove,
      trackAfterRemove,
      linksAfterPlayNext,
      trackAfterPlayNow,
      orderAfterVotes,
      orderAfterShuffle,
      karaokeCalls: env.karaokeCalls,
      required: env.mod.required,
      rEvents: r.events,
      rkEvents: rk.events,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.trackAfterMove, 2);
  assert.strictEqual(b.trackAfterRemove, 1);
  assert.strictEqual(b.linksAfterPlayNext[2], 'https://vimeo.com/next1');
  assert.strictEqual(b.trackAfterPlayNow, 3);
  assert.strictEqual(b.orderAfterVotes[0][0], 'https://vimeo.com/playnow');
  assert.deepStrictEqual(b.karaokeCalls, [['playKaraokeTrack', 'karaoke-aap', 'guest1']]);
  assert.ok(b.required.includes('./karaokeHandler.js'));
});
