'use strict';
// Live side-by-side integration tests starting BOTH servers (original fixtures and new builds)
// on 127.0.0.1 on free ports with no database, sending the exact same HTTP requests and WebSocket
// messages from multiple fake viewers, and comparing every reply.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { WebSocket } = require('ws');
const Commands = require('../public/commands.js');
const { ROOT, readServerSources, loadCjsModule } = require('./server-harness.js');

const ADMIN_PASS = 'live-test-admin-password-12345';

function makeExternalMocks() {
  const youtubeSearch = {
    async searchVideos(q) {
      return {
        videos: [
          {
            id: 'srch0000001',
            title: `Search Result ${q}`,
            duration: 120000,
            thumbnail: 'https://i.ytimg.com/vi/srch0000001/hqdefault.jpg',
            link: 'https://www.youtube.com/watch?v=srch0000001'
          }
        ],
        via: 'direct'
      };
    },
    async videoById(id) {
      return {
        id,
        title: `Video ${id}`,
        duration: 180000,
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        link: `https://www.youtube.com/watch?v=${id}`
      };
    }
  };

  const streaming = {
    listSource: () => null,
    async streamFor(link) {
      if (link.includes('bad-stream')) throw new Error('Stream unavailable');
      return { url: `${link}/hls.m3u8`, type: 'hls' };
    },
    async tubiPictureFile(u) {
      if (!u.includes('good')) throw new Error('Picture not found');
      return { type: 'image/jpeg', body: Buffer.from('FAKEJPEGDATA') };
    },
    async searchTubi(q) {
      return [{ link: 'https://tubitv.com/movies/100', title: `Tubi ${q}`, duration: 90000, mature: false }];
    },
    async searchNasa(q) {
      return [{ link: 'https://plus.nasa.gov/video/10', title: `NASA ${q}`, duration: 60000 }];
    },
    async isMature(link) {
      return link.includes('adult');
    }
  };

  const radio = {
    REFUSED_NOTE: "That station's server refused this server, so it may only stream in some regions, or none. It was added anyway, so each viewer's device can try it.",
    nowPlayingKind: () => null,
    async nowPlaying() { return null; },
    async streamFor(link) {
      if (link.includes('down')) throw new Error('Station unreachable');
      return { url: `${link.replace(/#radio$/, '')}`, type: 'audio' };
    },
    async relay(req, res, isQueued) {
      const url = String(req.query.url || '');
      if (!isQueued(url)) {
        res.status(403).json({ error: 'Station is not queued.' });
        return;
      }
      res.status(200).set('Content-Type', 'audio/mpeg').send(Buffer.from('RADIOBYTES'));
    },
    async searchShoutcast(q) { return [{ link: 'https://radio.example/sc1#radio', title: `SC ${q}`, duration: 0 }]; },
    async searchRadioBrowser(q) { return [{ link: 'https://radio.example/rb1#radio', title: `RB ${q}`, duration: 0 }]; },
    async searchSomaFM(q) { return [{ link: 'https://radio.example/sf1#radio', title: `SF ${q}`, duration: 0 }]; },
    async searchInternetRadio(q) { return [{ link: 'https://radio.example/ir1#radio', title: `IR ${q}`, duration: 0 }]; }
  };

  const archive = {
    async search(q) { return [{ link: 'https://archive.org/details/arc1', title: `Arc ${q}`, duration: 60000 }]; },
    async isMature(link) { return link.includes('adult'); },
    isMatureMeta: () => false
  };

  const eso = {
    listSource: () => null,
    async search(q) { return [{ link: 'https://www.eso.org/public/videos/v1/', title: `ESO ${q}`, duration: 60000 }]; }
  };

  const lists = {
    isPlaylistSource(id) {
      return typeof id === 'string' && (id.startsWith('PL') || id.startsWith('https://lists.example/'));
    },
    errorMessage(err) {
      return err && err.message ? err.message : 'Could not load that playlist.';
    },
    async loadAny(id) {
      if (id === 'PLbad0000000000') throw new Error('Playlist not found.');
      return {
        title: `Saved List ${id}`,
        items: [
          { link: 'https://www.youtube.com/watch?v=listvid0001', title: 'List Vid 1', duration: 90000, thumbnail: '' },
          { link: 'https://www.youtube.com/watch?v=listvid0002', title: 'List Vid 2', duration: 95000, thumbnail: '' }
        ],
        dropped: 0,
        truncated: false
      };
    }
  };

  const media = {
    MAX_LINK_LENGTH: 1000,
    UNTRUSTED_MESSAGE: 'Untrusted links are disabled in this world.',
    MATURE_MESSAGE: 'Mature titles are not allowed in this world.',
    detect: require('../public/media-sources.js').detect,
    allowedFor(ws, link) {
      const MediaSources = require('../public/media-sources.js');
      const m = MediaSources.detect(link);
      return MediaSources.isTrusted(m) || !!(ws && ws.allowUntrusted);
    },
    allowsMature(ws) { return !!(ws && ws.allowMature); },
    needsRating: () => false,
    async isMature(link) {
      if (link.includes('err-rating')) throw new Error('Rating lookup failed');
      return link.includes('adult');
    },
    async resolveMediaLink(link) {
      return { title: `Media ${link}`, thumbnail: '', duration: 60000, link };
    },
    async resolveMediaLinks(link) {
      return [{ title: `Media ${link}`, thumbnail: '', duration: 60000, link }];
    },
    async sniffRadio() { return null; },
    async screenMature(_ws, item) {
      if (item && typeof item === 'object') {
        const { mature, ...rest } = item;
        return rest;
      }
      return item;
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
    matureMessage: () => 'Mature titles are not allowed in this world.'
  };

  return {
    './youtube/search.js': youtubeSearch,
    '../youtube/search.js': youtubeSearch,
    './youtube/youtubeiService.js': { getInnertube: async () => ({}) },
    './streaming.js': streaming,
    './radio.js': radio,
    '../radio.js': radio,
    './archive.js': archive,
    './eso.js': eso,
    './lists.js': lists,
    '../lists.js': lists,
    './media.js': media,
    '../media.js': media,
    './db.js': { initializeDatabase: async () => ({ dbConnected: false }) },
    './models': { sequelize: null },
    './version.js': 'live-test-v1',
    './traffic.js': {
      middleware: () => (_req, _res, next) => next(),
      track() {},
      message() {},
      start() {},
      stop() {}
    }
  };
}

/**
 * Boots either the original server stack (all 4 original fixtures) or the built server stack
 * on 127.0.0.1 on an OS-assigned free port with DATABASE_URL and NEW_DATABASE_URL unset.
 */
async function startLiveServer(mode) {
  const isOrig = mode === 'orig';
  const extMocks = makeExternalMocks();
  const quietConsole = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const envCopy = { ...process.env };
  delete envCopy.DATABASE_URL;
  delete envCopy.NEW_DATABASE_URL;
  envCopy.NODE_ENV = 'production';
  envCopy.ADMIN_PASSWORD = ADMIN_PASS;
  envCopy.PORT = '0';

  const fakeProcess = Object.assign(Object.create(process), {
    env: envCopy,
    exit(code) { throw new Error(`unexpected process.exit(${code})`); }
  });

  const baseGlobals = { console: quietConsole, process: fakeProcess };

  // Cache handler module instances per server so circular late requires share exact instances.
  const handlerCache = new Map();
  function loadHandler(relName) {
    if (handlerCache.has(relName)) return handlerCache.get(relName);
    const { orig, built, virtualFilename } = readServerSources(`handlers/${relName}`);
    const src = isOrig ? orig : built;
    const mod = loadCjsModule(src, {
      filename: virtualFilename,
      globals: baseGlobals,
      onRequire(spec) {
        if (spec === './hostHandler.js') return loadHandler('hostHandler');
        if (spec === './karaokeHandler.js') return loadHandler('karaokeHandler');
        if (spec === './playlistHandler.js') return loadHandler('playlistHandler');
        if (Object.prototype.hasOwnProperty.call(extMocks, spec)) return extMocks[spec];
        return undefined;
      }
    });
    handlerCache.set(relName, mod.exports);
    return mod.exports;
  }

  let resolveListening;
  const listening = new Promise(res => { resolveListening = res; });

  const wrappedHttp = {
    ...http,
    createServer(opts, handler) {
      const srv = http.createServer(opts, handler);
      const origListen = srv.listen.bind(srv);
      srv.listen = (_port, cb) => origListen(0, '127.0.0.1', () => {
        if (typeof cb === 'function') cb();
        resolveListening(srv.address().port);
      });
      return srv;
    }
  };

  const { orig: appOrig, built: appBuilt, virtualFilename: appFilename } = readServerSources('app', 'FVP_TEST_LIVE_APP_PATH');
  const appSource = isOrig ? appOrig : appBuilt;

  const appMod = loadCjsModule(appSource, {
    filename: appFilename,
    globals: baseGlobals,
    onRequire(spec) {
      if (spec === 'http') return wrappedHttp;
      if (spec === './handlers/hostHandler.js') return loadHandler('hostHandler');
      if (spec === './handlers/karaokeHandler.js') return loadHandler('karaokeHandler');
      if (spec === './handlers/playlistHandler.js') return loadHandler('playlistHandler');
      if (Object.prototype.hasOwnProperty.call(extMocks, spec)) return extMocks[spec];
      return undefined;
    }
  });

  const app = appMod.exports;
  const port = await listening;

  async function stop() {
    clearInterval(app.mainLoop);
    clearInterval(app.cleanupLoop);
    if (app.pasteCodes && app.pasteCodes.sweeper) clearInterval(app.pasteCodes.sweeper);
    if (app.sharedLogs && app.sharedLogs.sweeper) clearInterval(app.sharedLogs.sweeper);
    for (const p of Object.values(app.videoPlayers || {})) {
      if (p.takeoverTimeout) clearTimeout(p.takeoverTimeout);
      if (p.deleteTimeout) clearTimeout(p.deleteTimeout);
      if (p.saveStateTimeout) clearTimeout(p.saveStateTimeout);
    }
    if (app.wss) {
      for (const client of app.wss.clients) {
        try { client.terminate(); } catch {}
      }
      await new Promise(res => app.wss.close(res));
    }
    if (app.server) {
      if (typeof app.server.closeAllConnections === 'function') app.server.closeAllConnections();
      await new Promise(res => app.server.close(res));
    }
  }

  return { app, port, baseUrl: `http://127.0.0.1:${port}`, wsUrl: `ws://127.0.0.1:${port}`, stop };
}

function httpRequest(baseUrl, method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: {
            contentType: res.headers['content-type'] || null,
            cacheControl: res.headers['cache-control'] || null,
            wwwAuthenticate: res.headers['www-authenticate'] || null
          },
          text: buf.toString('utf8')
        });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

class FakeViewer {
  constructor(wsUrl, name) {
    this.name = name;
    this.ws = new WebSocket(wsUrl);
    this.messages = [];
    this._waiters = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', buf => {
      const parsed = JSON.parse(buf.toString('utf8'));
      this.messages.push(parsed);
      const next = [];
      for (const w of this._waiters) {
        if (w.pred(parsed)) w.resolve(parsed);
        else next.push(w);
      }
      this._waiters = next;
    });
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  waitFor(pred, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for message on ${this.name}`)), timeoutMs);
      this._waiters.push({
        pred,
        resolve: msg => { clearTimeout(timer); resolve(msg); }
      });
    });
  }

  drainMessages() {
    return this.messages.splice(0, this.messages.length);
  }

  close() {
    return new Promise(resolve => {
      if (this.ws.readyState === WebSocket.CLOSED) return resolve();
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}

/**
 * Strips only wall-clock / random fields while asserting their types & basic invariants,
 * so exact structural & payload parity can be checked across two live servers.
 */
function normalize(value, key = '') {
  if (Array.isArray(value)) return value.map(v => normalize(v));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      out[k] = normalize(value[k], k);
    }
    return out;
  }
  if (['lastStartTime', 'newLastStartTime', 'p', 'at', 'addedAt', 'lastSeen'].includes(key) && typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${key} must be finite`);
    return '<TS>';
  }
  if (['currentTime', 'newCurrentTime', 'skipped'].includes(key) && typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${key} must be finite`);
    // Preserve sign bucket (negative countdown, ~0, positive) so countdown vs active stays exact!
    if (value < -0.5) return '<NEG_TIME>';
    if (value > 0.5) return '<POS_TIME>';
    return '<ZERO_TIME>';
  }
  return value;
}

function normalizeMessages(msgs) {
  return msgs.map(m => {
    const copy = JSON.parse(JSON.stringify(m));
    // Saved list IDs and paste codes are random per server: check format & replace with placeholder.
    if (copy.path === Commands.PASTE_CODE && copy.data) {
      assert.match(copy.data.code, /^[A-Z2-9]{6}$/);
      copy.data.code = '<PASTE_CODE>';
    }
    if (copy.path === Commands.LISTS_UPDATED && copy.data && Array.isArray(copy.data.lists)) {
      copy.data.lists.forEach(l => {
        assert.ok(typeof l.id === 'string' && l.id.length > 0);
        l.id = '<LIST_ID>';
      });
    }
    return normalize(copy);
  });
}

async function runFullLiveScenario(server) {
  const { baseUrl, wsUrl } = server;
  const viewers = [];
  const connect = async (name) => {
    const v = new FakeViewer(wsUrl, name);
    viewers.push(v);
    await v.ready;
    return v;
  };
  const pause = (ms = 30) => new Promise(r => setTimeout(r, ms));
  const record = {};

  try {
    // ------------------------------------------------------------------
    // 1. HTTP endpoints (static build stamp, stream, rating, tubi-picture, radio relay, logs, admin auth)
    // ------------------------------------------------------------------
    const staticRes = await httpRequest(baseUrl, 'GET', '/commands.js');
    record.httpStatic = {
      status: staticRes.status,
      cacheControl: staticRes.headers.cacheControl,
      hasBuildStamp: staticRes.text.includes('live-test-v1') && !staticRes.text.includes('__FVP_BUILD__')
    };

    record.httpStreamOk = await httpRequest(baseUrl, 'GET', '/api/stream?link=' + encodeURIComponent('https://tubitv.com/movies/123'));
    record.httpStreamRadio = await httpRequest(baseUrl, 'GET', '/api/stream?link=' + encodeURIComponent('https://radio.example/live#radio'));
    record.httpStreamTooLong = await httpRequest(baseUrl, 'GET', '/api/stream?link=' + encodeURIComponent('https://tubitv.com/movies/' + 'a'.repeat(1000)));
    record.httpStreamErr = await httpRequest(baseUrl, 'GET', '/api/stream?link=' + encodeURIComponent('https://tubitv.com/movies/bad-stream'));

    record.httpRatingSafe = await httpRequest(baseUrl, 'GET', '/api/rating?link=' + encodeURIComponent('https://tubitv.com/movies/safe'));
    record.httpRatingAdult = await httpRequest(baseUrl, 'GET', '/api/rating?link=' + encodeURIComponent('https://tubitv.com/movies/adult'));
    record.httpRatingErr = await httpRequest(baseUrl, 'GET', '/api/rating?link=' + encodeURIComponent('https://tubitv.com/movies/err-rating'));

    record.httpPicOk = await httpRequest(baseUrl, 'GET', '/api/tubi-picture?u=' + encodeURIComponent('https://img.tubitv.com/good.webp'));
    record.httpPic404 = await httpRequest(baseUrl, 'GET', '/api/tubi-picture?u=' + encodeURIComponent('https://img.tubitv.com/missing.webp'));

    record.httpRadioUnqueued = await httpRequest(baseUrl, 'GET', '/api/radio?url=' + encodeURIComponent('https://radio.example/live#radio'));

    // Shared logs: upload + auth check + fetch
    const logBody = 'Version: live-test-v1\nMode: playlist\nSpace: test-world\nViewer: Host\nline 1\n';
    const postLog = await httpRequest(baseUrl, 'POST', '/api/locked-logs', {
      headers: { 'Content-Type': 'text/plain' },
      body: logBody
    });
    const logCode = JSON.parse(postLog.text).code;
    assert.match(logCode, /^[A-Z2-9]{7}$/);
    const getLogNoAuth = await httpRequest(baseUrl, 'GET', `/log/${logCode}`, {
      headers: { 'X-Forwarded-Proto': 'https' }
    });
    const basicAuth = 'Basic ' + Buffer.from(`admin:${ADMIN_PASS}`).toString('base64');
    const getLogAuthed = await httpRequest(baseUrl, 'GET', `/log/${logCode}`, {
      headers: { 'X-Forwarded-Proto': 'https', Authorization: basicAuth }
    });
    record.httpLogs = {
      postStatus: postLog.status,
      noAuthStatus: getLogNoAuth.status,
      noAuthWww: getLogNoAuth.headers.wwwAuthenticate,
      authedStatus: getLogAuthed.status,
      authedText: getLogAuthed.text
    };

    // Admin API auth check (Bearer token on /admin/api/blacklist, /admin/api/recent, /admin/api/logs)
    const bearer = `Bearer ${ADMIN_PASS}`;
    const adminUnauth = await httpRequest(baseUrl, 'GET', '/admin/api/blacklist');
    const adminAuthed = await httpRequest(baseUrl, 'GET', '/admin/api/blacklist', {
      headers: { Authorization: bearer }
    });
    const adminLogs = await httpRequest(baseUrl, 'GET', '/admin/api/logs', {
      headers: { Authorization: bearer }
    });
    record.httpAdminInitial = {
      unauthStatus: adminUnauth.status,
      authedStatus: adminAuthed.status,
      authedBody: normalize(JSON.parse(adminAuthed.text)),
      logsStatus: adminLogs.status,
      logsCount: JSON.parse(adminLogs.text).logs.length
    };

    // ------------------------------------------------------------------
    // 2. Multi-viewer WebSocket setup: joining, heartbeats, broken INSTANCE
    // ------------------------------------------------------------------
    const hostSpace = await connect('hostSpace');
    const hostUi = await connect('hostUi');
    const guest1Player = await connect('guest1Player');
    const guest1Ui = await connect('guest1Ui');
    const guest2Space = await connect('guest2Space');
    const adminSpace = await connect('adminSpace');

    const room = 'live-room-parity-1';
    const uHost = { id: 'u-host', name: 'HostUser' };
    const uG1 = { id: 'u-g1', name: 'GuestOne' };
    const uG2 = { id: 'u-g2', name: 'GuestTwo' };
    const uAdmin = { id: 'u-admin', name: 'SpaceAdmin' };

    // Heartbeat works even before joining
    const hbWait = hostSpace.waitFor(m => m.path === Commands.HEARTBEAT);
    hostSpace.send({ path: Commands.HEARTBEAT });
    record.heartbeat = normalize(await hbWait);

    // Broken INSTANCE without u -> error
    const badInstWait = hostUi.waitFor(m => m.path === 'error');
    hostUi.send({ path: Commands.INSTANCE, data: room });
    record.badInstance = normalize(await badInstWait);

    // Join all viewers cleanly (readyDelay: 0 so track start timestamps are immediate & deterministic)
    async function join(viewer, user, type, extra = {}) {
      const pUpdate = viewer.waitFor(m => m.path === Commands.PLAYBACK_UPDATE);
      const pBlocked = viewer.waitFor(m => m.path === Commands.SET_BLOCKED);
      viewer.send({ path: Commands.INSTANCE, data: room, u: user, readyDelay: 0, ...extra });
      await Promise.all([pUpdate, pBlocked]);
      viewer.send({ path: Commands.SET_WS_TYPE, data: type, u: user });
      await pause(15);
    }

    await join(hostSpace, uHost, 'space', { untrusted: true });
    await join(hostUi, uHost, 'ui', { untrusted: true });
    await join(guest1Player, uG1, 'player');
    await join(guest1Ui, uG1, 'ui');
    await join(guest2Space, uG2, 'space');
    await join(adminSpace, uAdmin, 'space');

    record.joinTranscript = {
      hostSpace: normalizeMessages(hostSpace.drainMessages()),
      guest1Player: normalizeMessages(guest1Player.drainMessages()),
      guest2Space: normalizeMessages(guest2Space.drainMessages())
    };
    hostUi.drainMessages();
    guest1Ui.drainMessages();
    adminSpace.drainMessages();

    // ------------------------------------------------------------------
    // 3. Queueing, locking, waiting/approving/rejecting, radio relay check, paste code, search, lists
    // ------------------------------------------------------------------
    // Host adds track 1 (empty -> TRACK_CHANGED) & Guest1 adds track 2 while unlocked (ITEM_APPENDED)
    const t1 = guest1Player.waitFor(m => m.path === Commands.TRACK_CHANGED);
    hostUi.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000001' });
    await t1;

    const t2 = hostUi.waitFor(m => m.path === Commands.ITEM_APPENDED);
    guest1Ui.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000002' });
    await t2;

    // Host adds a radio station so /api/radio relay now sees it queued!
    const tRadio = hostUi.waitFor(m => m.path === Commands.ITEM_APPENDED);
    hostUi.send({ path: Commands.ADD_TO_PLAYLIST, data: { link: 'https://radio.example/live#radio', title: 'Live Radio', duration: 0 } });
    await tRadio;
    record.httpRadioQueued = await httpRequest(baseUrl, 'GET', '/api/radio?url=' + encodeURIComponent('https://radio.example/live#radio'));

    // Host locks room with SET_CONTROL
    const lockWait = guest1Ui.waitFor(m => m.path === Commands.CAN_TAKE_OVER_STATE_CHANGED);
    hostUi.send({ path: Commands.SET_CONTROL, data: { locked: true, canTakeOver: true } });
    await lockWait;

    // Guest1 adds track 3 while locked -> goes to waiting!
    const waitAdded = hostUi.waitFor(m => m.path === Commands.WAITING_VIDEOS);
    const waitToast = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000003' });
    await Promise.all([waitAdded, waitToast]);

    // Host approves waiting track 3 -> ITEM_APPENDED + WAITING_VIDEOS
    const appWait = guest1Ui.waitFor(m => m.path === Commands.ITEM_APPENDED);
    hostUi.send({ path: Commands.APPROVE_VIDEO, data: 'https://www.youtube.com/watch?v=vid00000003' });
    await appWait;

    // Guest2 suggests track 4 while locked, then rejects their own waiting video
    const w4 = guest2Space.waitFor(m => m.path === Commands.WAITING_VIDEOS);
    guest2Space.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000004' });
    await w4;
    const w4Rej = hostUi.waitFor(m => m.path === Commands.WAITING_VIDEOS);
    guest2Space.send({ path: Commands.REJECT_VIDEO, data: 'https://www.youtube.com/watch?v=vid00000004' });
    await w4Rej;

    // Guest2 suggests track 5 while locked, then Host unlocks -> auto-approved!
    const w5 = hostUi.waitFor(m => m.path === Commands.WAITING_VIDEOS);
    guest2Space.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000005' });
    await w5;
    const unlockApprove = guest1Ui.waitFor(m => m.path === Commands.LOCK_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_LOCK, data: false });
    await unlockApprove;
    await pause(25);

    // Search + Radio Check + List Preview + Save/Remove List + Paste Code
    const srchWait = guest1Ui.waitFor(m => m.path === Commands.SEARCH_RESULTS);
    guest1Ui.send({ path: Commands.SEARCH, data: { term: 'jazz', source: 'youtube', searchId: 's1' } });
    await srchWait;

    const rcOk = guest1Ui.waitFor(m => m.path === Commands.RADIO_CHECK_RESULT);
    guest1Ui.send({ path: Commands.RADIO_CHECK, data: { link: 'https://radio.example/live#radio' } });
    await rcOk;
    const rcDown = guest1Ui.waitFor(m => m.path === Commands.RADIO_CHECK_RESULT);
    guest1Ui.send({ path: Commands.RADIO_CHECK, data: { link: 'https://radio.example/down#radio' } });
    await rcDown;

    const prevWait = guest1Ui.waitFor(m => m.path === Commands.LIST_PREVIEW_RESULT);
    guest1Ui.send({ path: Commands.LIST_PREVIEW, data: { id: 'PLgood000000000' } });
    await prevWait;

    const saveListWait = hostUi.waitFor(m => m.path === Commands.LISTS_UPDATED);
    guest1Ui.send({ path: Commands.SAVE_LIST, data: { link: 'PLgood000000000' } });
    const savedListMsg = await saveListWait;
    const savedListId = savedListMsg.data.lists[0].id;
    const rmListWait = hostUi.waitFor(m => m.path === Commands.LISTS_UPDATED);
    guest1Ui.send({ path: Commands.REMOVE_LIST, data: { id: savedListId } });
    await rmListWait;

    // Paste code via WS + POST /api/paste
    const pasteCodeWait = guest1Ui.waitFor(m => m.path === Commands.PASTE_CODE);
    guest1Ui.send({ path: Commands.PASTE_CODE_REQUEST });
    const pasteCodeMsg = await pasteCodeWait;
    const pasteRecvWait = guest1Ui.waitFor(m => m.path === Commands.PASTE_RECEIVED);
    const pasteHttpOk = await httpRequest(baseUrl, 'POST', '/api/paste', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pasteCodeMsg.data.code, text: 'https://youtu.be/pasted00001' })
    });
    const pasteHttpBad = await httpRequest(baseUrl, 'POST', '/api/paste', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ZZZZZZ', text: 'nope' })
    });
    await pasteRecvWait;
    record.httpPaste = { ok: pasteHttpOk, bad: pasteHttpBad };

    // Playback controls: pause, seek, skip, sync
    const pauseWait = guest1Player.waitFor(m => m.path === Commands.PAUSE_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_PAUSE });
    await pauseWait;
    const seekWait = guest1Player.waitFor(m => m.path === Commands.HOST_SEEK);
    hostUi.send({ path: Commands.SET_TIME, data: 45 });
    await seekWait;
    const syncWait = guest1Player.waitFor(m => m.path === Commands.SYNC_TIME);
    guest1Player.send({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: 777 } });
    await syncWait;

    record.playlistPhase = {
      hostUi: normalizeMessages(hostUi.drainMessages()),
      guest1Ui: normalizeMessages(guest1Ui.drainMessages()),
      guest1Player: normalizeMessages(guest1Player.drainMessages())
    };
    hostSpace.drainMessages();
    guest2Space.drainMessages();
    adminSpace.drainMessages();

    // ------------------------------------------------------------------
    // 4. Voting: enable, upvote/downvote, next voted track
    // ------------------------------------------------------------------
    const voteOn = guest1Ui.waitFor(m => m.path === Commands.VOTING_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_VOTE });
    await voteOn;

    const up1 = hostUi.waitFor(m => m.path === Commands.PLAYLIST_UPDATED);
    guest1Ui.send({ path: Commands.UP_VOTE, data: 'https://www.youtube.com/watch?v=vid00000005' });
    await up1;
    const dn1 = hostUi.waitFor(m => m.path === Commands.PLAYLIST_UPDATED);
    guest2Space.send({ path: Commands.DOWN_VOTE, data: 'https://www.youtube.com/watch?v=vid00000002' });
    await dn1;
    const nextVoted = guest1Player.waitFor(m => m.path === Commands.TRACK_CHANGED);
    hostUi.send({
      path: Commands.SET_TRACK,
      data: { index: 1, next: true, current: 'https://www.youtube.com/watch?v=vid00000001' }
    });
    await nextVoted;

    record.votingPhase = {
      hostUi: normalizeMessages(hostUi.drainMessages()),
      guest1Player: normalizeMessages(guest1Player.drainMessages())
    };
    hostSpace.drainMessages();
    guest1Ui.drainMessages();
    guest2Space.drainMessages();
    adminSpace.drainMessages();

    // ------------------------------------------------------------------
    // 5. Hosting, Take Over refusal, Admin Take Over, and Guest Take Over
    // ------------------------------------------------------------------
    const noTo = guest1Ui.waitFor(m => m.path === Commands.CAN_TAKE_OVER_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_CAN_TAKE_OVER, data: false });
    await noTo;
    const refusedTo = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.TAKE_OVER });
    await refusedTo;

    // Space admin takes over even with canTakeOver=false!
    const admTo = hostUi.waitFor(m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'host-changed');
    adminSpace.send({ path: Commands.ADMIN_TAKE_OVER });
    await admTo;

    // Admin re-enables take over, Guest1 takes over
    const reTo = guest1Ui.waitFor(m => m.path === Commands.CAN_TAKE_OVER_STATE_CHANGED);
    adminSpace.send({ path: Commands.TOGGLE_CAN_TAKE_OVER, data: true });
    await reTo;
    const g1To = hostUi.waitFor(m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'host-changed');
    guest1Ui.send({ path: Commands.TAKE_OVER });
    await g1To;

    record.hostingPhase = {
      hostUi: normalizeMessages(hostUi.drainMessages()),
      guest1Ui: normalizeMessages(guest1Ui.drainMessages())
    };
    hostSpace.drainMessages();
    guest1Player.drainMessages();
    guest2Space.drainMessages();
    adminSpace.drainMessages();

    // ------------------------------------------------------------------
    // 6. Karaoke mode: switch, queue, lock approval, move, auto-advance, play, restart, stop, restore
    // ------------------------------------------------------------------
    const kMode = guest1Ui.waitFor(m => m.path === Commands.PLAYBACK_UPDATE && m.data.video.isKaraoke === true);
    adminSpace.send({ path: Commands.SET_INSTANCE_MODE, data: 'karaoke', switch: true });
    await kMode;

    const s1 = guest1Ui.waitFor(m => m.path === Commands.SINGER_ADDED);
    guest1Ui.send({ path: Commands.ADD_TO_PLAYERS, data: { link: 'https://www.youtube.com/watch?v=kar00000001', title: 'Song 1', duration: 150000 } });
    await s1;

    // Guest1 (current host) locks karaoke -> Guest2's song waits for approval (a: false)
    const kLock = guest2Space.waitFor(m => m.path === Commands.LOCK_STATE_CHANGED);
    guest1Ui.send({ path: Commands.TOGGLE_LOCK, data: true });
    await kLock;

    const s2 = guest1Ui.waitFor(m => m.path === Commands.SINGER_ADDED);
    guest2Space.send({ path: Commands.ADD_TO_PLAYERS, data: { link: 'https://www.youtube.com/watch?v=kar00000002', title: 'Song 2', duration: 140000 } });
    await s2;

    const appr = guest2Space.waitFor(m => m.path === Commands.SINGER_LIST_UPDATED);
    guest1Ui.send({ path: Commands.APPROVE_SINGER, data: uG2.id });
    await appr;

    const moved = guest2Space.waitFor(m => m.path === Commands.SINGER_MOVED);
    guest1Ui.send({ path: Commands.MOVE_SINGER, data: { userId: uG2.id, direction: 'up' } });
    await moved;

    const autoAdv = guest2Space.waitFor(m => m.path === Commands.AUTO_ADVANCE_STATE_CHANGED);
    guest1Ui.send({ path: Commands.TOGGLE_AUTO_ADVANCE });
    await autoAdv;

    const kPlay = guest1Player.waitFor(m => m.path === Commands.TRACK_CHANGED);
    const kRem = guest2Space.waitFor(m => m.path === Commands.SINGER_REMOVED);
    guest1Ui.send({ path: Commands.PLAY_KARAOKE_TRACK, data: null });
    await Promise.all([kPlay, kRem]);

    const kRestart = guest1Player.waitFor(m => m.path === Commands.TRACK_CHANGED);
    guest2Space.send({ path: Commands.RESTART_SONG }); // singer restarts own song!
    await kRestart;

    const kStop = guest1Ui.waitFor(m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'stop');
    guest2Space.send({ path: Commands.STOP }); // singer stops own song!
    await kStop;

    // Switch back to playlist mode -> restores saved playlist!
    const pMode = guest1Ui.waitFor(m => m.path === Commands.PLAYBACK_UPDATE && m.data.video.isKaraoke === false);
    adminSpace.send({ path: Commands.SET_INSTANCE_MODE, data: 'playlist', switch: true });
    await pMode;
    await pause(25);

    record.karaokePhase = {
      guest1Ui: normalizeMessages(guest1Ui.drainMessages()),
      guest2Space: normalizeMessages(guest2Space.drainMessages())
    };
    hostSpace.drainMessages();
    hostUi.drainMessages();
    guest1Player.drainMessages();
    adminSpace.drainMessages();

    // ------------------------------------------------------------------
    // 7. Blocked users (live Admin HTTP block -> WS ignored -> unblock)
    // ------------------------------------------------------------------
    const g2BlockedWait = guest2Space.waitFor(m => m.path === Commands.SET_BLOCKED && m.data.blocked === true);
    const blockRes = await httpRequest(baseUrl, 'POST', '/admin/api/blacklist', {
      headers: { 'Content-Type': 'application/json', Authorization: bearer },
      body: JSON.stringify({ id: uG2.id, name: uG2.name, reason: 'spam' })
    });
    await g2BlockedWait;

    const recentRes = await httpRequest(baseUrl, 'GET', '/admin/api/recent', {
      headers: { Authorization: bearer }
    });

    // Blocked user tries controls -> silently ignored!
    guest2Space.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=blocked0099' });
    guest2Space.send({ path: Commands.UP_VOTE, data: 'https://www.youtube.com/watch?v=vid00000005' });
    await pause(40);
    // Blocked user STILL gets heartbeat & REQUEST_STATE!
    const g2Hb = guest2Space.waitFor(m => m.path === Commands.HEARTBEAT);
    const g2State = guest2Space.waitFor(m => m.path === Commands.PLAYBACK_UPDATE);
    guest2Space.send({ path: Commands.HEARTBEAT });
    guest2Space.send({ path: Commands.REQUEST_STATE });
    await Promise.all([g2Hb, g2State]);

    const g2UnblockedWait = guest2Space.waitFor(m => m.path === Commands.SET_BLOCKED && m.data.blocked === false);
    const unblockRes = await httpRequest(baseUrl, 'DELETE', `/admin/api/blacklist/${encodeURIComponent(uG2.id)}`, {
      headers: { Authorization: bearer }
    });
    await g2UnblockedWait;

    record.blockedPhase = {
      blockStatus: blockRes.status,
      recentStatus: recentRes.status,
      recentBlockedFlag: JSON.parse(recentRes.text).recent.find(p => p.id === uG2.id).blocked,
      unblockStatus: unblockRes.status,
      guest2Space: normalizeMessages(guest2Space.drainMessages()),
      playlistAfterBlockedAttempt: server.app.videoPlayers[room].playlist.map(v => v.link)
    };
    hostUi.drainMessages();
    guest1Ui.drainMessages();

    // ------------------------------------------------------------------
    // 8. Broken / malformed JSON messages (server stays healthy & replies match!)
    // ------------------------------------------------------------------
    guest1Ui.send({ path: Commands.SET_CONTROL, data: 'not-an-object' });
    guest1Ui.send({ path: Commands.SET_TIME, data: 'not-a-number' });
    guest1Ui.send({ path: Commands.SET_TRACK, data: 999 });
    guest1Ui.send({ path: Commands.MOVE_PLAYLIST_ITEM, data: null }); // caught in ws.on('message') catch!
    guest1Ui.send({ path: Commands.FROM_PLAYLIST, data: { id: '' } });
    guest1Ui.send({ path: Commands.LIST_PREVIEW, data: { id: 'not-a-list' } });
    guest1Ui.send({ path: Commands.RADIO_CHECK, data: { link: 'x'.repeat(1001) } });
    guest1Ui.send({ path: 'completely-unknown-command', data: { foo: 'bar' } });
    guest1Ui.send({});
    // Follow with a heartbeat to flush the queue and prove connection is still alive!
    const aliveHb = guest1Ui.waitFor(m => m.path === Commands.HEARTBEAT);
    guest1Ui.send({ path: Commands.HEARTBEAT });
    await aliveHb;

    record.brokenPhase = {
      guest1Ui: normalizeMessages(guest1Ui.drainMessages())
    };

    // ------------------------------------------------------------------
    // 9. Rooms closing: disconnect every viewer and verify user-left & empty room cleanup timer
    // ------------------------------------------------------------------
    hostSpace.drainMessages();
    const left1 = hostSpace.waitFor(m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'user-left');
    await guest2Space.close();
    await left1;
    record.afterGuest2Left = normalizeMessages(hostSpace.drainMessages());

    await Promise.all([hostSpace.close(), hostUi.close(), guest1Player.close(), guest1Ui.close(), adminSpace.close()]);
    await pause(40);
    const roomState = server.app.videoPlayers[room];
    record.afterAllClosed = {
      socketsRemaining: roomState ? roomState.sockets.length : -1,
      hasEmptySince: !!(roomState && typeof roomState.emptySince === 'number'),
      hasDeleteTimeout: !!(roomState && roomState.deleteTimeout)
    };
  } finally {
    for (const v of viewers) {
      try { await v.close(); } catch {}
    }
  }

  return record;
}

test('live side-by-side: original and built servers produce identical HTTP & WebSocket replies across all flows', async () => {
  const prevAdminPass = process.env.ADMIN_PASSWORD;
  const prevAdminHash = process.env.ADMIN_PASSWORD_HASH;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevNewDbUrl = process.env.NEW_DATABASE_URL;
  process.env.ADMIN_PASSWORD = ADMIN_PASS;
  delete process.env.ADMIN_PASSWORD_HASH;
  delete process.env.DATABASE_URL;
  delete process.env.NEW_DATABASE_URL;

  let origServer = null;
  let builtServer = null;
  try {
    origServer = await startLiveServer('orig');
    builtServer = await startLiveServer('built');

    const origOut = await runFullLiveScenario(origServer);
    const builtOut = await runFullLiveScenario(builtServer);

    assert.deepStrictEqual(builtOut, origOut);
    // Sanity checks on key assertions so an empty-both-sides bug could never pass
    assert.strictEqual(builtOut.httpStatic.status, 200);
    assert.strictEqual(builtOut.httpStatic.hasBuildStamp, true);
    assert.strictEqual(builtOut.httpStreamOk.status, 200);
    assert.strictEqual(builtOut.httpStreamTooLong.status, 422);
    assert.strictEqual(builtOut.httpRadioUnqueued.status, 403);
    assert.strictEqual(builtOut.httpRadioQueued.status, 200);
    assert.strictEqual(builtOut.httpLogs.noAuthStatus, 401);
    assert.strictEqual(builtOut.httpLogs.authedStatus, 200);
    assert.strictEqual(builtOut.httpAdminInitial.unauthStatus, 401);
    assert.strictEqual(builtOut.httpAdminInitial.authedStatus, 200);
    assert.strictEqual(builtOut.httpAdminInitial.logsStatus, 200);
    assert.strictEqual(builtOut.httpAdminInitial.logsCount, 1);
    assert.strictEqual(builtOut.blockedPhase.recentBlockedFlag, true);
    assert.strictEqual(builtOut.httpPaste.ok.status, 200);
    assert.strictEqual(builtOut.httpPaste.bad.status, 404);
    assert.strictEqual(builtOut.afterAllClosed.socketsRemaining, 0);
    assert.strictEqual(builtOut.afterAllClosed.hasEmptySince, true);
    assert.strictEqual(builtOut.afterAllClosed.hasDeleteTimeout, true);
  } finally {
    if (origServer) await origServer.stop();
    if (builtServer) await builtServer.stop();
    if (prevAdminPass === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = prevAdminPass;
    if (prevAdminHash === undefined) delete process.env.ADMIN_PASSWORD_HASH; else process.env.ADMIN_PASSWORD_HASH = prevAdminHash;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prevDbUrl;
    if (prevNewDbUrl === undefined) delete process.env.NEW_DATABASE_URL; else process.env.NEW_DATABASE_URL = prevNewDbUrl;
  }
});
