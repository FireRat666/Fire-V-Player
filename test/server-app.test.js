'use strict';
// Build verification and side-by-side unit behavioral parity tests for server/app.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  describeExports,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'app';
const ENV_KEY = 'FVP_TEST_APP_PATH';

function createAppHarness(source, { clock, logCapture, dbConnected = false, mocks = {} } = {}) {
  const { virtualFilename } = readServerSources(REL, ENV_KEY);
  const dbOps = [];
  const dbRows = new Map();
  const calls = [];
  let exitCode = null;

  const defaultModels = {
    PlayerState: {
      async upsert(row) {
        dbOps.push(['upsert', row.instanceId, JSON.parse(JSON.stringify(row.playerData))]);
        dbRows.set(row.instanceId, { playerData: JSON.parse(JSON.stringify(row.playerData)) });
      },
      async destroy(opts) {
        dbOps.push(['destroy', opts]);
        return 2;
      },
      async findByPk(id) {
        dbOps.push(['findByPk', id]);
        const row = dbRows.get(id);
        return row ? { playerData: JSON.parse(JSON.stringify(row.playerData)) } : null;
      }
    },
    sequelize: {
      async query(sql, opts) {
        dbOps.push(['query', sql, opts]);
        return [];
      }
    }
  };

  const defaultMocks = {
    './db.js': {
      initializeDatabase: () => new Promise(() => {}) // prevent start() from listening in unit tests
    },
    './models': defaultModels,
    './paste.js': class FakePasteCodes {
      constructor(app) { this.app = app; }
      setupRoutes() {}
      issue(ws) { calls.push(['paste.issue', ws.id]); }
      drop(ws) { calls.push(['paste.drop', ws.id]); }
    },
    './logs.js': class FakeSharedLogs {
      constructor(app, models) { this.app = app; this.models = models; }
      setupRoutes() {}
      setupAdminRoutes() {}
    },
    './version.js': 'test-ver-1',
    './traffic.js': {
      middleware: () => (req, res, next) => next(),
      track() {},
      message(p, payload) { calls.push(['traffic.message', p, payload.length]); },
      start() {},
      stop() {}
    },
    './youtube/search.js': {
      async searchVideos(q) {
        calls.push(['searchVideos', q]);
        if (q === 'alt-search') {
          return {
            videos: [
              { link: 'https://www.youtube.com/watch?v=blocked0001', title: 'Blocked', duration: 1000 },
              { link: 'https://www.youtube.com/watch?v=alt00000001', title: 'Alternative', duration: 90000 }
            ],
            via: 'direct'
          };
        }
        return { videos: [{ link: 'https://www.youtube.com/watch?v=srch0000001', title: `YT ${q}`, duration: 60000 }], via: 'direct' };
      },
      async videoById(id) {
        calls.push(['videoById', id]);
        if (id === 'liveYes0001') return { link: `https://www.youtube.com/watch?v=${id}`, title: 'Live!', duration: 0, live: true };
        if (id === 'liveNo00001') return { link: `https://www.youtube.com/watch?v=${id}`, title: 'Not Live', duration: 0, live: false };
        if (id === 'failId00001') throw new Error('Video unavailable');
        return { link: `https://www.youtube.com/watch?v=${id}`, title: `Video ${id}`, duration: 120000 };
      }
    },
    './archive.js': {
      async search(q) {
        if (q === 'fail') throw new Error('archive err');
        return [{ link: 'https://archive.org/details/a1', title: `Arc ${q}`, duration: 1000, mature: q === 'adult' }];
      }
    },
    './streaming.js': {
      async searchTubi(q) {
        if (q === 'fail') throw new Error('tubi err');
        return [{ link: 'https://tubitv.com/movies/1', title: `Tubi ${q}`, duration: 1000, mature: true }];
      },
      async searchNasa(q) {
        if (q === 'fail') throw new Error('nasa err');
        return [{ link: 'https://plus.nasa.gov/video/1', title: `NASA ${q}`, duration: 1000 }];
      },
      async streamFor(link) { return { url: `${link}/stream.m3u8` }; },
      async tubiPictureFile() { return { type: 'image/jpeg', body: Buffer.from('jpg') }; }
    },
    './eso.js': {
      async search(q, dome) {
        if (q === 'fail') throw new Error('eso err');
        return [{ link: 'https://www.eso.org/public/videos/v1/', title: `ESO ${q} ${dome}`, duration: 1000 }];
      }
    },
    './radio.js': {
      nowPlayingKind(link) { return String(link || '').includes('#radio') ? 'icy' : null; },
      async nowPlaying(link) {
        calls.push(['radio.nowPlaying', link]);
        if (link.includes('spoon-soon')) return { text: 'Ending Soon', endsAt: clock.now + 1_000 };
        if (link.includes('spoon-far')) return { text: 'Long Track', endsAt: clock.now + 600_000 };
        if (link.includes('spoon')) return { text: 'Artist - Track', endsAt: clock.now + 40_000 };
        if (link.includes('empty')) return { text: '' };
        return { text: 'Station Song' };
      },
      async streamFor(link) {
        if (link.includes('bad')) throw new Error('Station down');
        return { url: link };
      },
      async searchShoutcast(q) { if (q === 'fail') throw new Error('sc'); return [{ link: 'https://sc/1#radio', title: `SC ${q}` }]; },
      async searchRadioBrowser(q) { if (q === 'fail') throw new Error('rb'); return [{ link: 'https://rb/1#radio', title: `RB ${q}` }]; },
      async searchSomaFM(q) { if (q === 'fail') throw new Error('sfm'); return [{ link: 'https://sfm/1#radio', title: `SFM ${q}` }]; },
      async searchInternetRadio(q) { if (q === 'fail') throw new Error('ir'); return [{ link: 'https://ir/1#radio', title: `IR ${q}` }]; }
    },
    './media.js': {
      MAX_LINK_LENGTH: 1000,
      UNTRUSTED_MESSAGE: 'Untrusted blocked.',
      detect(link) {
        const s = String(link || '');
        if (s.startsWith('https://vimeo.com/')) return { type: 'vimeo' };
        if (s.startsWith('https://archive.org/details/')) return { type: 'archive' };
        if (s.startsWith('https://screen.sdq.st')) return { type: 'sdq' };
        if (s.startsWith('https://untrusted.example/')) return { type: 'file' };
        if (s.includes('#radio')) return { type: 'radio' };
        return null;
      },
      allowedFor(ws, link) {
        const s = String(link || '');
        if (s.startsWith('https://untrusted.example/') || s.includes('untrusted-radio')) return !!ws.allowUntrusted;
        return true;
      },
      async resolveMediaLinks(link) {
        if (link.includes('broken')) throw new Error('Resolve failed');
        if (link.includes('unrated-archive')) return [{ link: 'https://archive.org/details/unrated-archive', title: 'Unrated Arc' }];
        return [{ link, title: 'Resolved Media', duration: 30000 }];
      },
      async sniffRadio(link) {
        if (link.includes('sniff-ok')) return { link: `${link}#radio`, title: 'Sniffed' };
        if (link.includes('untrusted-radio')) return { link: `${link}#radio`, title: 'Untrusted Radio' };
        return null;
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
      },
      matureMessage: () => 'Mature refused.'
    }
  };

  const globals = {
    process: Object.assign(Object.create(process), {
      env: { ...process.env, NODE_ENV: 'production' },
      exit(code) { exitCode = code; }
    })
  };
  if (clock) {
    globals.Date = clock.Date;
    globals.setTimeout = clock.setTimeout;
    globals.clearTimeout = clock.clearTimeout;
    globals.setInterval = clock.setInterval;
    globals.clearInterval = clock.clearInterval;
  }
  if (logCapture) globals.console = logCapture.console;

  const supportCache = new Map();
  function loadSupport(rel) {
    if (supportCache.has(rel)) return supportCache.get(rel);
    const fp = path.join(ROOT, 'server', `${rel}.js`);
    const m = loadCjsModule(fs.readFileSync(fp, 'utf8'), {
      filename: fp,
      globals,
      onRequire(spec) {
        if (spec === './hostHandler.js') return loadSupport('handlers/hostHandler');
        if (spec === './karaokeHandler.js') return loadSupport('handlers/karaokeHandler');
        if (spec === './playlistHandler.js') return loadSupport('handlers/playlistHandler');
        if (Object.prototype.hasOwnProperty.call(defaultMocks, spec)) return defaultMocks[spec];
        if (spec.startsWith('../') && Object.prototype.hasOwnProperty.call(defaultMocks, './' + spec.slice(3))) {
          return defaultMocks['./' + spec.slice(3)];
        }
        return undefined;
      }
    });
    supportCache.set(rel, m.exports);
    return m.exports;
  }

  const mod = loadCjsModule(source, {
    filename: virtualFilename,
    mocks: {
      './blacklist.js': loadSupport('blacklist'),
      './handlers/hostHandler.js': loadSupport('handlers/hostHandler'),
      './handlers/karaokeHandler.js': loadSupport('handlers/karaokeHandler'),
      './handlers/playlistHandler.js': loadSupport('handlers/playlistHandler'),
      ...defaultMocks,
      ...mocks
    },
    globals
  });
  const app = mod.exports;
  app.dbConnected = dbConnected;
  return { mod, app, dbOps, dbRows, calls, getExitCode: () => exitCode };
}

function makeFakeWs(id, opts = {}) {
  const sent = [];
  return {
    id,
    i: opts.i || '',
    u: opts.u || null,
    type: opts.type,
    readyState: opts.readyState ?? 1,
    allowUntrusted: !!opts.allowUntrusted,
    allowMature: !!opts.allowMature,
    sent,
    send(payload) {
      sent.push(JSON.parse(payload));
    }
  };
}

test('committed server/app.js matches fresh build and preserves exact export, prototype, static, and require shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'app target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, ENV_KEY);
  if (!process.env[ENV_KEY]) {
    assert.strictEqual(built, fresh, 'server/app.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/app.ts by `npm run build`.'));

  function loadForShape(src) {
    const clock = createFakeClock(1_700_000_000_000);
    const mod = loadCjsModule(src, {
      filename: virtualFilename,
      mocks: {
        './db.js': { initializeDatabase: () => new Promise(() => {}) },
        './models': { sequelize: null },
        './paste.js': class FakePaste { constructor(a) { this.app = a; } },
        './logs.js': class FakeLogs { constructor(a, m) { this.app = a; this.models = m; } }
      },
      globals: {
        Date: clock.Date,
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval
      }
    });
    clock.clearAll();
    return mod;
  }

  const origMod = loadForShape(orig);
  const builtMod = loadForShape(built);
  assertExportParity(builtMod, origMod, 'server/app.js');
  assert.deepStrictEqual(
    describeExports(builtMod.exports.constructor),
    describeExports(origMod.exports.constructor),
    'App static/class shape mismatch'
  );
  assert.strictEqual(builtMod.required.length, 32);
  assert.strictEqual(Object.keys(describeExports(builtMod.exports).protoMethods).length, 42);
});

test('parity: static helpers, _createVideoObject, _isDuplicateVideo, and _getPlaylistId', () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  function run(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const { app } = createAppHarness(source, { clock });
    const App = app.constructor;

    const who = [
      App.who(null),
      App.who({}),
      App.who({ name: 'Alice', id: 'u1' })
    ];

    const resetAfter = [
      null, undefined, '', '0', '-5', 'bad', '1m', '5m', '6m', '90m', '2', '2.5h', '1d', '7d', '10d', '.5h'
    ].map(v => App.resetAfterMs(v));

    const readyDelay = [
      null, undefined, '', '   ', 'abc', NaN, Infinity, -3, 0, '0', 5, 8, 15, 25
    ].map(v => App.readyDelay(v));

    const screenSockets = [
      { type: 'player', u: { id: 'u1' } },
      { type: 'space', u: { id: 'u1' } },
      { type: 'ui', u: { id: 'u1' } },
      { type: 'player', u: { id: '' } },
      { type: 'player', u: null }
    ].map(s => App.isScreenSocket(s));

    const viewerKey = App.viewerKey({ u: { id: 12345 } });

    const created = [
      app._createVideoObject({ title: 'T1', thumbnail_url: 'th1', milis_length: { milis: '45000' }, url: 'u1' }, { id: 'a' }, 'ytfps', true),
      app._createVideoObject({ title: 'T2', thumbnail: 'th2', duration: -10, link: 'l2', live: true }, { id: 'b' }, 'scraper'),
      app._createVideoObject({ title: 'T3', thumbnail: 'th3', duration: { milis: 12000 }, link: 'l3', live: false }, { id: 'c' }, 'scraper'),
      app._createVideoObject({ title: 'T4', duration: 'NaN', link: 'l4' }, { id: 'd' }, 'scraper')
    ];

    const pl = { playlist: [{ link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, { link: 'https://vimeo.com/123' }] };
    const dups = [
      app._isDuplicateVideo(pl, 'https://youtu.be/dQw4w9WgXcQ'),
      app._isDuplicateVideo(pl, 'https://youtu.be/aaaaaaaaaaa'),
      app._isDuplicateVideo(pl, 'https://vimeo.com/123'),
      app._isDuplicateVideo(pl, 'https://vimeo.com/456'),
      app._isDuplicateVideo(pl, '')
    ];

    const plIds = [
      null,
      'PL1234567890',
      'PL123/bad',
      'https://www.youtube.com/playlist?list=PLabcdef1234',
      'https://www.youtube.com/watch?v=123&list=RDnotPL'
    ].map(v => app._getPlaylistId(v));

    clock.clearAll();
    return { who, resetAfter, readyDelay, screenSockets, viewerKey, created, dups, plIds };
  }

  const b = run(built);
  const o = run(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.resetAfter[7], 6 * 60 * 1000);  // 5m clamped to 6m min
  assert.strictEqual(b.resetAfter[14], 7 * 24 * 3600 * 1000); // 10d clamped to 7d max
  assert.strictEqual(b.readyDelay[7], 0);
  assert.strictEqual(b.readyDelay[13], 15);
  assert.strictEqual(b.created[1].live, true);
  assert.strictEqual(b.created[2].live, undefined);
  assert.strictEqual(b.dups[0], true);
  assert.strictEqual(b.plIds[3], 'PLabcdef1234');
});

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

test('parity: DB persistence, cleanupInactiveInstances, and createVideoPlayer migration/legacy/reset-after/takeover', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const startMs = 1_700_000_000_000;
    const clock = createFakeClock(startMs);
    const logs = createLogCapture();
    const env = createAppHarness(source, { clock, logCapture: logs, dbConnected: true });
    const { app, dbRows, dbOps } = env;

    // 1. Brand new room + debounced savePlayerState (multiple saves within 1500ms -> 1 upsert)
    const hostWs = makeFakeWs('ws-host', { u: { id: 'h1', name: 'Host' }, type: 'space' });
    await app.createVideoPlayer('room1', hostWs.u, hostWs, null, 30 * 60 * 1000);
    app.videoPlayers.room1.playlist.push({
      title: 'Live Track', duration: 0, link: 'https://www.youtube.com/watch?v=live1234567',
      user: { id: 'h1', name: 'Host' }, live: true, liveStart: 1_699_999_000
    });
    app.videoPlayers.room1.savedPlaylist = {
      playlist: [{ title: 'Saved1', duration: 5000, link: 'https://vimeo.com/1', user: { id: 'u2', name: 'Two' } }],
      currentTrack: 0
    };
    await app.savePlayerState('room1');
    clock.advance(500);
    await app.savePlayerState('room1');
    clock.advance(1499);
    await flush();
    const upsertsBefore1500 = dbOps.filter(x => x[0] === 'upsert').length;
    clock.advance(1);
    await flush();
    await app.videoPlayers.room1.saving;
    const upsertsAt1500 = dbOps.filter(x => x[0] === 'upsert').length;

    // 2. Load from DB: legacy room copy ('space room:code1' copies 'code1'), lean rehydration, blacklisted host takeover
    dbRows.set('code1', {
      playerData: {
        playlist: [
          { title: 'LeanYT', duration: 60000, link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', userId: 'uOld' },
          { title: 'NoUser', duration: 30000, link: 'https://vimeo.com/9', userId: null }
        ],
        savedPlaylist: {
          playlist: [{ title: 'SavedYT', duration: 10000, link: 'https://youtu.be/aaaaaaaaaaa', userId: 'uOld' }],
          currentTrack: 0
        },
        userMap: { uOld: 'OldHost' },
        hostId: 'uOld',
        canTakeOver: false,
        lists: [{ id: 'l1', link: 'PL1', title: 'Kept' }],
        lastSeen: clock.now - 10_000,
        lastSeenOccupied: false,
        resetAfterMs: 60 * 60 * 1000
      }
    });
    app.blacklist.blocked.set('uOld', { id: 'uOld', name: 'OldHost', reason: 'test', addedAt: 1 });
    const joiner = makeFakeWs('ws-j1', { u: { id: 'j1', name: 'Joiner' }, type: 'ui' });
    await app.createVideoPlayer('world1 room:code1', joiner.u, joiner, 'code1', undefined);
    const copiedPlayer = app.videoPlayers['world1 room:code1'];
    const copiedSummary = {
      canTakeOver: copiedPlayer.canTakeOver,
      host: copiedPlayer.host,
      thumb0: copiedPlayer.playlist[0].thumbnail,
      user0: copiedPlayer.playlist[0].user,
      user1: copiedPlayer.playlist[1].user,
      savedThumb0: copiedPlayer.savedPlaylist.playlist[0].thumbnail
    };

    // 3. playlist-reset-after: away > resetMs & departed -> resets playlist but keeps lists & resetAfterMs!
    dbRows.set('staleRoom', {
      playerData: {
        playlist: [{ title: 'Old', duration: 1000, link: 'https://vimeo.com/old', user: { id: 'x', name: 'X' } }],
        host: { id: 'x', name: 'X' },
        lists: [{ id: 'keep1', link: 'PLkeep', title: 'Keep Me' }],
        lastSeen: clock.now - 120 * 60 * 1000,
        lastSeenOccupied: false,
        resetAfterMs: 60 * 60 * 1000
      }
    });
    const j2 = makeFakeWs('ws-j2', { u: { id: 'j2', name: 'Fresh' }, type: 'ui' });
    await app.createVideoPlayer('staleRoom', j2.u, j2, null, undefined);
    const staleSummary = {
      playlistLen: app.videoPlayers.staleRoom.playlist.length,
      lists: app.videoPlayers.staleRoom.lists,
      resetAfterMs: app.videoPlayers.staleRoom.resetAfterMs,
      host: app.videoPlayers.staleRoom.host
    };

    // 4. lastSeenOccupied: true does NOT reset even if away > resetMs; non-blacklisted canTakeOver=false starts 42s timer
    dbRows.set('occRoom', {
      playerData: {
        playlist: [{ title: 'Keep', duration: 1000, link: 'https://vimeo.com/keep', user: { id: 'h2', name: 'H2' } }],
        host: { id: 'h2', name: 'H2' },
        canTakeOver: false,
        lastSeen: clock.now - 120 * 60 * 1000,
        lastSeenOccupied: true,
        resetAfterMs: 60 * 60 * 1000
      }
    });
    const j3 = makeFakeWs('ws-j3', { u: { id: 'j3', name: 'Viewer' }, type: 'ui' });
    await app.createVideoPlayer('occRoom', j3.u, j3, null, undefined);
    const occBefore42 = { len: app.videoPlayers.occRoom.playlist.length, canTakeOver: app.videoPlayers.occRoom.canTakeOver };
    clock.advance(42_000);
    await flush();
    const occAfter42 = { canTakeOver: app.videoPlayers.occRoom.canTakeOver };

    // 5. cleanupInactiveInstances
    await app.cleanupInactiveInstances();
    await flush();

    clock.clearAll();
    return {
      upsertsBefore1500,
      upsertsAt1500,
      copiedSummary,
      staleSummary,
      occBefore42,
      occAfter42,
      dbOpsCount: dbOps.length,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.upsertsBefore1500, 0);
  assert.strictEqual(b.upsertsAt1500, 1);
  assert.strictEqual(b.copiedSummary.canTakeOver, true);
  assert.strictEqual(b.copiedSummary.thumb0, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  assert.deepStrictEqual(b.copiedSummary.user1, { id: null, name: 'Unknown' });
  assert.strictEqual(b.staleSummary.playlistLen, 0);
  assert.strictEqual(b.staleSummary.lists.length, 1);
  assert.strictEqual(b.staleSummary.resetAfterMs, 60 * 60 * 1000);
  assert.strictEqual(b.occBefore42.len, 1);
  assert.strictEqual(b.occBefore42.canTakeOver, false);
  assert.strictEqual(b.occAfter42.canTakeOver, true);
});

test('parity: holdForReady, trackReady, releaseIfReady, and handleClose lifecycle (readyGate, 42s timer, votes, 3m delete)', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const startMs = 1_700_000_000_000;
    const clock = createFakeClock(startMs);
    const logs = createLogCapture();
    const { app } = createAppHarness(source, { clock, logCapture: logs, dbConnected: true });

    const u1Space = makeFakeWs('u1-space', { i: 'r1', u: { id: 'u1', name: 'Host' }, type: 'space' });
    const u1Player = makeFakeWs('u1-player', { i: 'r1', u: { id: 'u1', name: 'Host' }, type: 'player' });
    const u2Player = makeFakeWs('u2-player', { i: 'r1', u: { id: 'u2', name: 'Guest' }, type: 'player' });
    await app.createVideoPlayer('r1', u1Space.u, u1Space);
    await app.createVideoPlayer('r1', u1Player.u, u1Player);
    await app.createVideoPlayer('r1', u2Player.u, u2Player);

    const p = app.videoPlayers.r1;
    p.playlist = [
      { link: 'https://vimeo.com/v1', title: 'V1', duration: 60000, votes: 0 },
      { link: 'https://vimeo.com/v2', title: 'V2', duration: 60000, votes: 0 }
    ];
    // Leave readyDelay unset so READY_DELAY_DEFAULT_S (8s) is exercised directly!
    app.holdForReady(p);
    const gateStart = p.readyGate.start;

    // u1Space without native: true is ignored; stale start is ignored
    app.trackReady(u1Space, { link: 'https://vimeo.com/v1', start: gateStart });
    app.trackReady(u1Player, { link: 'https://vimeo.com/v1', start: gateStart - 1 });
    const waitingAfterIgnored = [...p.readyGate.waiting];

    // u1Player reports ready -> acked by u1Player; then u1Player disconnects while u1Space still here -> u1 goes BACK to waiting!
    app.trackReady(u1Player, { link: 'https://vimeo.com/v1', start: gateStart });
    const waitingAfterU1Ack = [...p.readyGate.waiting];
    app.handleClose(u1Player, 1000, Buffer.from('handoff'));
    const waitingAfterU1PlayerClose = [...p.readyGate.waiting];

    // u1Space reports native: true, then u2Player disconnects -> no waiters left -> READY_START fires!
    clock.advance(1000);
    app.trackReady(u1Space, { link: 'https://vimeo.com/v1', start: gateStart, native: true });
    // Add vote from u2 before closing u2Player -> handleClose removes u2's vote AND triggers releaseIfReady!
    p.canVote = true;
    p.votes = [{ u: u2Player.u, isDown: false, video: p.playlist[1] }];
    app.handleClose(u2Player, 1000, Buffer.from(''));
    const afterRelease = {
      readyGate: p.readyGate,
      lastStartTime: p.lastStartTime,
      currentTime: p.currentTime,
      votesLen: p.votes.length
    };

    // Karaoke ready wait (minWait = 3): total = delay(6) + 3 = 9
    p.isKaraoke = true;
    p.readyDelay = 6;
    app.holdForReady(p, 3);
    const karaokeGate = { start: p.readyGate.start, deadline: p.readyGate.deadline, lead: p.readyGate.lead };
    clock.advance(2000);
    app.trackReady(u1Space, { link: 'https://vimeo.com/v1', start: karaokeGate.start, native: true });
    const karaokeAfterReady = { lastStartTime: p.lastStartTime, currentTime: p.currentTime };

    // Host leaves last space socket -> 42s takeover timer + 3-min empty room deletion!
    p.canTakeOver = false;
    app.handleClose(u1Space, 1001, Buffer.from('left'));
    clock.advance(41_999);
    await flush();
    const takeoverAt41999 = p.canTakeOver;
    clock.advance(1);
    await flush();
    const takeoverAfter42 = p.canTakeOver;
    // Reconnect before 3 minutes -> cancels deletion!
    clock.advance(60_000);
    await flush();
    await app.createVideoPlayer('r1', u1Space.u, u1Space);
    clock.advance(150_000);
    await flush();
    const stillExistsAfterReconnect = !!app.videoPlayers.r1;
    // Leave again and let full 3 minutes pass -> deleted!
    app.handleClose(u1Space, 1000, Buffer.from('bye'));
    clock.advance(180_000);
    await flush();
    const existsAfter3Min = !!app.videoPlayers.r1;

    clock.clearAll();
    return {
      waitingAfterIgnored,
      waitingAfterU1Ack,
      waitingAfterU1PlayerClose,
      afterRelease,
      karaokeGate,
      karaokeAfterReady,
      takeoverAt41999,
      takeoverAfter42,
      stillExistsAfterReconnect,
      existsAfter3Min,
      u1SpaceSent: u1Space.sent,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.deepStrictEqual(b.waitingAfterIgnored, ['u1', 'u2']);
  assert.deepStrictEqual(b.waitingAfterU1Ack, ['u2']);
  assert.deepStrictEqual(b.waitingAfterU1PlayerClose, ['u2', 'u1']);
  assert.strictEqual(b.afterRelease.readyGate, null);
  assert.strictEqual(b.afterRelease.votesLen, 0);
  assert.strictEqual(b.karaokeGate.lead, 3);
  assert.strictEqual(b.takeoverAt41999, false);
  assert.strictEqual(b.takeoverAfter42, true);
  assert.strictEqual(b.stillExistsAfterReconnect, true);
  assert.strictEqual(b.existsAfter3Min, false);
});

test('parity: setMediaDuration, setLivePosition, tickAllInstances, tickNowPlaying, resetBrowser, replaceVideo, modes, sync, and userScreens', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const startSec = 1_700_000_000;
    const clock = createFakeClock(startSec * 1000);
    const logs = createLogCapture();
    const { app, calls } = createAppHarness(source, { clock, logCapture: logs, dbConnected: false });

    const hostSpace = makeFakeWs('h-space', { i: 'r1', u: { id: 'h1', name: 'Host' }, type: 'space' });
    const hostPlayer = makeFakeWs('h-player', { i: 'r1', u: { id: 'h1', name: 'Host' }, type: 'player' });
    const guestSpace = makeFakeWs('g-space', { i: 'r1', u: { id: 'g1', name: 'Guest' }, type: 'space' });
    await app.createVideoPlayer('r1', hostSpace.u, hostSpace);
    await app.createVideoPlayer('r1', hostPlayer.u, hostPlayer);
    await app.createVideoPlayer('r1', guestSpace.u, guestSpace);

    const p = app.videoPlayers.r1;
    p.readyDelay = 0;

    // 1. setMediaDuration: browser < 1s rejected; native < 1s accepted; overdue elapsed clamped!
    p.playlist = [
      { link: 'https://vimeo.com/short', title: 'Short', duration: 0, user: hostSpace.u },
      { link: 'https://vimeo.com/long', title: 'Long', duration: 0, user: hostSpace.u }
    ];
    p.lastStartTime = startSec - 100; // overdue!
    await app.setMediaDuration(hostPlayer, { link: 'https://vimeo.com/short', duration: 0.5 }); // rejected (< 1s browser)
    const durAfterBrowserShort = p.playlist[0].duration;
    await app.setMediaDuration(hostSpace, { link: 'https://vimeo.com/short', duration: 0.5, native: true }); // accepted!
    const durAfterNativeShort = p.playlist[0].duration;
    const clampedTime = p.currentTime;

    // 2. setLivePosition: blacklist guard, 10-year cap, LIVE_CHECK_TRIES (3 not 4), 20s cooldown, confirmed live
    p.playlist = [
      { link: 'https://www.youtube.com/watch?v=liveNo00001', title: 'Maybe', duration: 0, user: hostSpace.u },
      { link: 'https://www.youtube.com/watch?v=liveYes0001', title: 'Live', duration: 0, user: hostSpace.u },
      { link: 'https://www.youtube.com/watch?v=liveYes0001', title: 'LiveCap', duration: 0, user: hostSpace.u }
    ];
    p.currentTrack = 0;
    p.lastStartTime = startSec - 5;
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveNo00001', position: 500 }); // try 1
    clock.advance(5_000);
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveNo00001', position: 505 }); // inside 20s cooldown -> reuses check
    clock.advance(16_000);
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveNo00001', position: 526 }); // 21s -> try 2
    clock.advance(21_000);
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveNo00001', position: 547 }); // 42s -> try 3
    clock.advance(21_000);
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveNo00001', position: 568 }); // 63s -> cap at 3, no 4th try!
    const liveNoLookupCount = calls.filter(c => c[0] === 'videoById' && c[1] === 'liveNo00001').length;

    // Blacklisted user cannot setLivePosition
    p.currentTrack = 1;
    p.lastStartTime = clock.now / 1000 - 10;
    app.blacklist.blocked.set(hostPlayer.u.id, { id: hostPlayer.u.id, name: 'Host', reason: 'test', addedAt: clock.now });
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveYes0001', position: 3600 });
    const liveStartWhileBlocked = p.playlist[1].liveStart || null;
    app.blacklist.blocked.delete(hostPlayer.u.id);

    // 10-year upper bound: >= 10*365*24*3600 rejected (including 10y+1000s which < 11y), 10y-1 accepted!
    const tenYears = 10 * 365 * 24 * 3600;
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveYes0001', position: tenYears });
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveYes0001', position: tenYears + 1000 });
    const liveStartAfterOver10y = p.playlist[1].liveStart || null;
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveYes0001', position: 3600 });
    const liveTrackState = { live: p.playlist[1].live, liveStart: p.playlist[1].liveStart, currentTime: p.currentTime };
    // Just inside 10-year bound accepted
    p.currentTrack = 2;
    p.lastStartTime = clock.now / 1000 - 10;
    await app.setLivePosition(hostPlayer, { link: 'https://www.youtube.com/watch?v=liveYes0001', position: tenYears - 1 });
    const liveStartAtJustUnder10y = !!p.playlist[2].liveStart;

    // 3. tickAllInstances: periodic 15s sync + playlist wrap-around + multi-track sleep catch-up + liveTrack jump
    p.playlist = [
      { link: 'https://vimeo.com/a', title: 'A', duration: 10000, user: hostSpace.u, is_youtube_website: true },
      { link: 'https://vimeo.com/b', title: 'B', duration: 10000, user: hostSpace.u }
    ];
    p.currentTrack = 0;
    p.lastStartTime = clock.now / 1000 - 25; // 25s elapsed -> skips A (10s) and B (10s), lands 5s into A!
    p.lastSyncTime = 0;
    await app.tickAllInstances();
    const afterCatchup = { track: p.currentTrack, time: p.currentTime };

    // Voting mode track finish -> removes finished, advances to 0, then stops when last ends
    p.canVote = true;
    p.lastStartTime = clock.now / 1000 - 15;
    await app.tickAllInstances();
    const voteLenAfter1 = p.playlist.length;
    p.lastStartTime = clock.now / 1000 - 15;
    await app.tickAllInstances();
    const voteLenAfter2 = p.playlist.length;

    // 4. tickNowPlaying: polls radio.nowPlaying, clamps endsAt to [NOW_PLAYING_MIN_S=10s, NOW_PLAYING_MAX_S=5m], dedupes per socket
    p.canVote = false;
    p.playlist = [{ link: 'https://spoon.example/live#radio', title: 'Spoon', duration: 0, user: hostSpace.u }];
    p.currentTrack = 0;
    p.lastStartTime = clock.now / 1000;
    app.tickNowPlaying(p);
    await flush();
    app.tickNowPlaying(p); // sends NOW_PLAYING once
    app.tickNowPlaying(p); // deduped!
    const nowPlayingCount = hostSpace.sent.filter(m => m.path === 'now-playing').length;

    // NOW_PLAYING_MIN_S = 10s clamp: endsAt = now + 1s -> next clamped to now + 10s; 9s does not re-poll, 10s does!
    p.playlist = [{ link: 'https://spoon-soon.example/live#radio', title: 'Soon', duration: 0, user: hostSpace.u }];
    p.nowPlaying = null;
    const minPollsBefore = calls.filter(c => c[0] === 'radio.nowPlaying' && c[1].includes('spoon-soon')).length;
    app.tickNowPlaying(p);
    await flush();
    const minNextDelta = p.nowPlaying.next - clock.now;
    clock.advance(9_000);
    app.tickNowPlaying(p);
    await flush();
    const minPollsAt9s = calls.filter(c => c[0] === 'radio.nowPlaying' && c[1].includes('spoon-soon')).length - minPollsBefore;
    clock.advance(1_000);
    app.tickNowPlaying(p);
    await flush();
    const minPollsAt10s = calls.filter(c => c[0] === 'radio.nowPlaying' && c[1].includes('spoon-soon')).length - minPollsBefore;

    // NOW_PLAYING_MAX_S = 5m clamp: endsAt = now + 600s -> next clamped to now + 300s!
    p.playlist = [{ link: 'https://spoon-far.example/live#radio', title: 'Far', duration: 0, user: hostSpace.u }];
    p.nowPlaying = null;
    app.tickNowPlaying(p);
    await flush();
    const maxNextDelta = p.nowPlaying.next - clock.now;

    // 5. handleVideoUnavailable & handleReplaceVideo (current track + non-current track)
    p.readyDelay = 5;
    p.playlist = [
      { link: 'https://www.youtube.com/watch?v=blocked0001', title: 'alt-search', duration: 60000, user: hostSpace.u },
      { link: 'https://www.youtube.com/watch?v=other000001', title: 'Other', duration: 60000, user: hostSpace.u }
    ];
    p.currentTrack = 0;
    await app.handleVideoUnavailable({ link: 'https://www.youtube.com/watch?v=blocked0001' }, guestSpace);
    await app.handleReplaceVideo({
      originalLink: 'https://www.youtube.com/watch?v=blocked0001',
      alternativeVideo: { link: 'https://www.youtube.com/watch?v=alt00000001', title: 'Alternative', duration: 90000 }
    }, hostSpace);
    await app.handleReplaceVideo({
      originalLink: 'https://www.youtube.com/watch?v=other000001',
      alternativeVideo: { link: 'https://www.youtube.com/watch?v=alt00000002', title: 'Alt 2', duration: 80000 }
    }, hostSpace);

    // 6. requestInstanceMode (blocked without switch when others here; allowed with switch) & setInstanceMode save/restore
    await app.requestInstanceMode(hostSpace, { data: 'karaoke', switch: false }); // blocked because guestSpace is here
    const karaokeAfterBlocked = p.isKaraoke;
    await app.requestInstanceMode(hostSpace, { data: 'karaoke', switch: true }); // switches, saves playlist!
    const karaokeAfterSwitch = { isKaraoke: p.isKaraoke, plLen: p.playlist.length, savedLen: p.savedPlaylist.playlist.length };
    await app.setInstanceMode('r1', false); // restores savedPlaylist!
    const afterRestore = { isKaraoke: p.isKaraoke, plLen: p.playlist.length, saved: p.savedPlaylist };

    // 7. userScreens, localSkip, setAutoSync, sendBrowserClick, getUserVideoPlayer, syncWsTime
    hostPlayer.is_video_player = true;
    app.getUserVideoPlayer(hostSpace); // links hostSpace.user_video = hostPlayer
    app.localSkip(hostSpace, true);
    app.setAutoSync(false, hostSpace);
    app.sendBrowserClick({ x: 1, y: 2 }, hostPlayer);
    hostPlayer.readyState = 3; // closed -> falls back to space socket!
    app.localSkip(hostSpace, false);
    app.syncWsTime(hostSpace, 'r1', { clientTimestamp: 123, native: true });
    app.syncWsTime(hostSpace, 'r1', { clientTimestamp: 456 }); // non-native space -> ignored

    clock.clearAll();
    return {
      durAfterBrowserShort,
      durAfterNativeShort,
      clampedTime,
      liveNoLookupCount,
      liveStartWhileBlocked,
      liveStartAfterOver10y,
      liveTrackState,
      liveStartAtJustUnder10y,
      afterCatchup,
      voteLenAfter1,
      voteLenAfter2,
      nowPlayingCount,
      minNextDelta,
      minPollsAt9s,
      minPollsAt10s,
      maxNextDelta,
      karaokeAfterBlocked,
      karaokeAfterSwitch,
      afterRestore,
      hostSpaceSent: hostSpace.sent,
      hostPlayerSent: hostPlayer.sent,
      guestSpaceSent: guestSpace.sent,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.durAfterBrowserShort, 0);
  assert.strictEqual(b.durAfterNativeShort, 500);
  assert.strictEqual(b.clampedTime, 0.5);
  assert.strictEqual(b.liveNoLookupCount, 3);
  assert.strictEqual(b.liveStartWhileBlocked, null);
  assert.strictEqual(b.liveStartAfterOver10y, null);
  assert.strictEqual(b.liveTrackState.live, true);
  assert.strictEqual(b.liveStartAtJustUnder10y, true);
  assert.strictEqual(b.afterCatchup.track, 0);
  assert.strictEqual(b.afterCatchup.time, 5);
  assert.strictEqual(b.voteLenAfter1, 1);
  assert.strictEqual(b.voteLenAfter2, 0);
  assert.strictEqual(b.nowPlayingCount, 1);
  assert.strictEqual(b.minNextDelta, 10_000);
  assert.strictEqual(b.minPollsAt9s, 1);
  assert.strictEqual(b.minPollsAt10s, 2);
  assert.strictEqual(b.maxNextDelta, 5 * 60 * 1000);
  assert.strictEqual(b.karaokeAfterBlocked, false);
  assert.strictEqual(b.karaokeAfterSwitch.isKaraoke, true);
  assert.strictEqual(b.karaokeAfterSwitch.savedLen, 2);
  assert.strictEqual(b.afterRestore.plLen, 2);
});

test('parity: search across all sources, mature filtering, 500-char URL limit, radio sniff, and onlyIfHost error safety', async () => {
  const { orig, built } = readServerSources(REL, ENV_KEY);

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const logs = createLogCapture();
    const { app } = createAppHarness(source, { clock, logCapture: logs });

    const ws = makeFakeWs('ws-s', { i: 'r1', u: { id: 'h1', name: 'Host' }, type: 'ui', allowUntrusted: false, allowMature: false });
    await app.createVideoPlayer('r1', ws.u, ws);

    // Empty search, 501-char URL refused, 500-char URL allowed, searchId valid vs too-long
    await app.search({ term: '   ', searchId: 1 }, ws);
    await app.search({ term: 'https://vimeo.com/' + 'a'.repeat(483), searchId: 'ok-id' }, ws); // 501 chars -> error!
    await app.search({ term: 'https://vimeo.com/' + 'a'.repeat(482), searchId: 'x'.repeat(65) }, ws); // 500 chars, id > 64 dropped
    // Untrusted, unrated archive (treated mature -> hidden + matureMessage!), broken media link
    await app.search('https://untrusted.example/x.mp4', ws);
    await app.search('https://archive.org/details/unrated-archive', ws);
    await app.search('https://vimeo.com/broken', ws);
    // YouTube bare ID in youtube vs non-youtube source, failed YT ID
    await app.search({ term: 'dQw4w9WgXcQ', source: 'youtube', searchId: 2 }, ws);
    await app.search({ term: 'dQw4w9WgXcQ', source: 'archive', searchId: 3 }, ws);
    await app.search({ term: 'failId00001', source: 'youtube', searchId: 4 }, ws);
    // Radio sniff (allowed vs untrusted) and unplayable URL
    await app.search('https://sniff-ok.example/radio', ws);
    await app.search('https://untrusted-radio.example/radio', ws);
    await app.search('https://example.com/unknown-page', ws);
    // Screen code expansion
    await app.search({ term: 'my room', source: 'screen', searchId: 5 }, ws);
    // All search sources: success and failure
    for (const src of ['youtube', 'archive', 'tubi', 'nasa', 'eso', 'esodome', 'shoutcast', 'radiobrowser', 'somafm', 'internetradio']) {
      await app.search({ term: 'cats', source: src }, ws);
      if (src !== 'youtube') await app.search({ term: 'fail', source: src }, ws);
    }

    // onlyIfHost error catching: sync throw and async rejection must not crash!
    await app.onlyIfHost(ws, () => { throw new Error('sync boom'); });
    await app.onlyIfHost(ws, async () => { throw new Error('async boom'); });
    // Non-host in karaoke with locked=false & inKaraoke=false -> refused; inKaraoke=true -> allowed
    const guestWs = makeFakeWs('ws-g', { i: 'r1', u: { id: 'g1', name: 'Guest' }, type: 'ui' });
    app.videoPlayers.r1.isKaraoke = true;
    let ranBlocked = false;
    let ranAllowed = false;
    await app.onlyIfHost(guestWs, () => { ranBlocked = true; }, false, false);
    await app.onlyIfHost(guestWs, () => { ranAllowed = true; }, false, true);

    clock.clearAll();
    return {
      ranBlocked,
      ranAllowed,
      wsSent: ws.sent,
      guestSent: guestWs.sent,
      logs: logs.entries
    };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.ranBlocked, false);
  assert.strictEqual(b.ranAllowed, true);
});

test('the singer alone changes the lyrics in karaoke, for the room, and the host outside it', async () => {
  const { built } = readServerSources(REL, ENV_KEY);
  const { app } = createAppHarness(built, {
    clock: createFakeClock(1_700_000_000_000),
    mocks: { './lyrics.js': { options: async () => [4, 3, -1].map(id => ({ id, track: `T${id}`, artist: 'A', duration: 199.6, from: 'LRCLIB', lines: [[0, 1, 'first'], [1, 2, 'second']] })) } }
  });
  const Commands = require('../public/commands.js');
  const track = { link: 'L', title: 'Queen - Song', duration: 200000, user: { id: 'singer' } };
  const player = { host: { id: 'host' }, isKaraoke: true, playlist: [track], currentTrack: 0, sockets: [{ n: 1 }] };
  const sent = [];
  Object.assign(app, {
    videoPlayers: { room: player }, send: (to, path, data) => sent.push([path, JSON.parse(JSON.stringify(data))]), savePlayerState: async () => {}
  });
  const ask = async (id, data) => { sent.length = 0; await app.setLyrics({ i: 'room', u: { id } }, { link: 'L', ...data }); return sent[0]; };
  assert.deepEqual(await ask('singer', { shift: -0.25 }), [Commands.LYRICS_CHANGED, { link: 'L', lyrics: { offset: -0.25 } }]);
  assert.deepEqual((await ask('singer', { shift: 0.75 }))[1].lyrics, { offset: 0.5 });
  for (const change of [{ shift: 1 }, { next: true }, { reset: true }]) {
    assert.deepEqual(await ask('host', change), [Commands.ERROR, { message: 'Only the singer can change the lyrics.' }]);
  }
  assert.deepEqual(track.lyrics, { offset: 0.5 });
  assert.deepEqual((await ask('singer', { next: true }))[1].lyrics, { id: 3 });
  assert.deepEqual((await ask('singer', { next: true }))[1].lyrics, { id: -1 });
  assert.deepEqual((await ask('singer', { next: true }))[1].lyrics, { id: 4 });
  const [path, listed] = await ask('singer', { list: true });
  assert.equal(path, Commands.LYRICS_LIST);
  assert.deepEqual([listed.link, listed.list.length, listed.list[0]], ['L', 3, { id: 4, track: 'T4', artist: 'A', duration: 200, first: 'first', from: 'LRCLIB' }]);
  assert.equal((await ask('host', { list: true }))[0], Commands.ERROR);
  assert.deepEqual((await ask('singer', { id: 3 }))[1].lyrics, { id: 3 });
  assert.equal((await ask('singer', { id: 99 }))[0], Commands.ERROR);
  assert.deepEqual(track.lyrics, { id: 3 });
  assert.deepEqual((await ask('singer', { reset: true }))[1].lyrics, {});
  assert.equal((await ask('viewer', { shift: 1 }))[0], Commands.ERROR);
  assert.equal(await ask('singer', { shift: 1, link: 'gone' }), undefined);
  assert.equal(await ask('singer', { shift: 'x' }), undefined);
  player.isKaraoke = false; // outside karaoke, whoever added it is not the singer
  assert.deepEqual(await ask('singer', { shift: 1 }), [Commands.ERROR, { message: 'Only the host can change the lyrics.' }]);
  assert.deepEqual(track.lyrics, {});
  assert.deepEqual((await ask('host', { shift: 2 }))[1].lyrics, { offset: 2 });
  player.isKaraoke = true;
  delete track.user; // nobody's song: the host's again
  assert.deepEqual((await ask('host', { shift: -2 }))[1].lyrics, { offset: 0 });
});

test('lyrics for a previewed song go to who asked alone, and change nothing in the room', async () => {
  const { built } = readServerSources(REL, ENV_KEY);
  let fail = false;
  let hold = null;
  const { app } = createAppHarness(built, {
    clock: createFakeClock(1_700_000_000_000),
    mocks: { './lyrics.js': { options: async title => {
      if (hold) await hold;
      if (fail) throw new Error('down');
      return (title === 'None' ? [] : [4, -1]).map(id => ({ id, track: `T${id}`, artist: 'A', duration: 200, from: id < 0 ? 'lrcmux' : 'LRCLIB', lines: [[0, 1, 'first']] }));
    } } }
  });
  const Commands = require('../public/commands.js');
  const track = { link: 'L', title: 'Queen - Song', duration: 200000, user: { id: 'singer' } };
  const player = { host: { id: 'host' }, isKaraoke: true, playlist: [track], currentTrack: 0, sockets: [{ n: 1 }, { n: 2 }] };
  const sent = [];
  let saves = 0;
  Object.assign(app, { videoPlayers: { room: player }, send: (to, path, data) => sent.push([to, path, JSON.parse(JSON.stringify(data))]), savePlayerState: async () => { saves++; } });
  const ws = { i: 'room', u: { id: 'viewer' } };
  const ask = async (data, preview = {}, link = 'P') => { sent.length = 0; await app.setLyrics(ws, { link, preview: { title: 'Queen - Other', duration: 1, ...preview }, ...data }); return sent.map(([to, ...rest]) => { assert.equal(to, ws); return rest; }); };
  assert.deepEqual(await ask({ next: true }, { lyrics: { id: 4, offset: 2 } }), [[Commands.LYRICS_CHANGED, { link: 'P', lyrics: { id: -1 }, preview: true }]]);
  assert.deepEqual((await ask({ next: true }, { lyrics: { id: -1 } }))[0][1].lyrics, { id: 4 });
  assert.deepEqual((await ask({ list: true }))[0][1].list.map(o => o.from), ['LRCLIB', 'lrcmux']);
  assert.deepEqual(await ask({ next: true }, { title: 'None' }), [[Commands.ERROR, { message: 'No timed lyrics were found for this song.' }]]);
  // The song the room is playing, previewed by someone else: still only theirs.
  await ask({ next: true }, {}, 'L');
  await ask({ shift: 1 }, {}, 'L');
  assert.deepEqual([track.lyrics, saves], [undefined, 0]);
  // How it was last corrected, when it was.
  assert.deepEqual(await ask({ kept: true }), []);
  await app.lyricsMemory.keep('P', { id: -1, offset: 0.5 });
  assert.deepEqual(await ask({ kept: true }), [[Commands.LYRICS_CHANGED, { link: 'P', lyrics: { id: -1, offset: 0.5 }, preview: true, kept: true }]]);
  // Two lookups at once at most, and a failed one frees its place.
  let go;
  hold = new Promise(resolve => { go = resolve; });
  sent.length = 0;
  const all = [1, 2, 3].map(() => app.setLyrics(ws, { link: 'P', list: true, preview: { title: 'x' } }));
  await all[2];
  assert.match(sent[0][2].error, /busy/);
  fail = true;
  go();
  await Promise.all(all);
  assert.deepEqual(sent.map(x => x[2].error).slice(1), ['down', 'down']);
  fail = false;
  assert.equal((await ask({ list: true }))[0][1].list.length, 2);
});

test('a correction left alone while the song plays is there the next time it is played', async () => {
  const { built } = readServerSources(REL, ENV_KEY);
  const { app } = createAppHarness(built, { clock: createFakeClock(1_700_000_000_000) });
  const link = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const waiting = [];
  app.lyricsMemory.settle = (room, l, choice, still) => waiting.push({ choice, still, keep: () => still() && app.lyricsMemory.keep(l, choice) });
  const make = () => app._createVideoObject({ link, title: 'A - B', duration: 1000 }, { id: 'singer' }, 'scraper');
  const track = make();
  assert.equal('lyrics' in track, false);
  const player = { host: { id: 'host' }, isKaraoke: true, playlist: [track], currentTrack: 0, sockets: [] };
  Object.assign(app, { videoPlayers: { room: player }, send() {}, savePlayerState: async () => {} });
  const shift = by => app.setLyrics({ i: 'room', u: { id: 'singer' } }, { link, shift: by });
  await shift(0.25);
  await shift(0.25);
  assert.deepEqual(waiting.map(w => w.still()), [false, true]); // only the last of them
  await waiting[1].keep();
  assert.deepEqual(JSON.parse(JSON.stringify(make().lyrics)), { offset: 0.5 });
  assert.equal('lyrics' in app._createVideoObject({ link, title: 'A', live: true }, null, 'scraper'), false);
  player.playlist = [make()];
  assert.equal(waiting[1].still(), false); // another turn has started
});
