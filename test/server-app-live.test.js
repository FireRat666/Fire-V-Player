'use strict';
// Live side-by-side integration tests starting BOTH servers (original fixtures and new builds)
// on 127.0.0.1 on free ports with no database and a shared controlled clock, sending the exact
// same HTTP requests and WebSocket messages from multiple fake viewers, and comparing every reply.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { WebSocket } = require('ws');
const Commands = require('../public/commands.js');
const { ROOT, readServerSources, loadCjsModule, createFakeClock } = require('./server-harness.js');

const ADMIN_PASS = 'live-test-admin-password-12345';
const START_MS = 1_700_000_000_000;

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
 * on 127.0.0.1 on an OS-assigned free port with DATABASE_URL and NEW_DATABASE_URL unset and
 * a shared deterministic clock for all server modules (while Node's http/ws/express run real I/O).
 */
async function startLiveServer(mode) {
  const isOrig = mode === 'orig';
  const clock = createFakeClock(START_MS);
  const extMocks = makeExternalMocks();
  const quietConsole = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const envCopy = { ...process.env };
  delete envCopy.DATABASE_URL;
  delete envCopy.NEW_DATABASE_URL;
  delete envCopy.ADMIN_PASSWORD_HASH;
  envCopy.NODE_ENV = 'production';
  envCopy.ADMIN_PASSWORD = ADMIN_PASS;
  envCopy.PORT = '0';

  const fakeProcess = Object.assign(Object.create(process), {
    env: envCopy,
    exit(code) { throw new Error(`unexpected process.exit(${code})`); }
  });

  const clockGlobals = {
    console: quietConsole,
    process: fakeProcess,
    Date: clock.Date,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval
  };

  // Load companion server modules with the same controlled clock so expiresIn, addedAt,
  // lastSeen, createdAt, and /yt-hls/keep expiry are 100% deterministic.
  function loadServerSupport(rel) {
    const filePath = path.join(ROOT, 'server', `${rel}.js`);
    return loadCjsModule(fs.readFileSync(filePath, 'utf8'), {
      filename: filePath,
      globals: clockGlobals
    }).exports;
  }

  const supportMocks = {
    './blacklist.js': loadServerSupport('blacklist'),
    './paste.js': loadServerSupport('paste'),
    './logs.js': loadServerSupport('logs'),
    './youtube/hls.js': loadServerSupport('youtube/hls')
  };

  // Cache handler module instances per server so circular late requires share exact instances.
  const handlerCache = new Map();
  function loadHandler(relName) {
    if (handlerCache.has(relName)) return handlerCache.get(relName);
    const { orig, built, virtualFilename } = readServerSources(`handlers/${relName}`);
    const src = isOrig ? orig : built;
    const mod = loadCjsModule(src, {
      filename: virtualFilename,
      globals: clockGlobals,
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
    globals: clockGlobals,
    onRequire(spec) {
      if (spec === 'http') return wrappedHttp;
      if (spec === './handlers/hostHandler.js') return loadHandler('hostHandler');
      if (spec === './handlers/karaokeHandler.js') return loadHandler('karaokeHandler');
      if (spec === './handlers/playlistHandler.js') return loadHandler('playlistHandler');
      if (Object.prototype.hasOwnProperty.call(supportMocks, spec)) return supportMocks[spec];
      if (Object.prototype.hasOwnProperty.call(extMocks, spec)) return extMocks[spec];
      return undefined;
    }
  });

  const app = appMod.exports;
  const port = await listening;

  async function stop() {
    clock.clearAll();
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

  return { app, clock, port, baseUrl: `http://127.0.0.1:${port}`, wsUrl: `ws://127.0.0.1:${port}`, stop };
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

function waitUntil(cond, timeoutMs = 5000, label = 'condition') {
  return new Promise((resolve, reject) => {
    if (cond()) return resolve();
    const deadline = Date.now() + timeoutMs;
    const tick = setInterval(() => {
      if (cond()) {
        clearInterval(tick);
        resolve();
      } else if (Date.now() >= deadline) {
        clearInterval(tick);
        reject(new Error(`Timed out waiting for ${label}`));
      }
    }, 5);
  });
}

class FakeViewer {
  constructor(wsUrl, name, wsOpts) {
    this.name = name;
    this.ws = new WebSocket(wsUrl, wsOpts);
    this.messages = [];
    this._waiters = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', buf => {
      const parsed = JSON.parse(buf.toString('utf8'));
      const next = [];
      let consumed = false;
      for (const w of this._waiters) {
        if (w.pred(parsed)) {
          if (w.consume) consumed = true;
          w.resolve(parsed);
        } else {
          next.push(w);
        }
      }
      this._waiters = next;
      if (!consumed) this.messages.push(parsed);
    });
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  waitFor(pred, timeoutMs = 5000, { consume = false } = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for message on ${this.name}`)), timeoutMs);
      this._waiters.push({
        pred,
        consume,
        resolve: msg => { clearTimeout(timer); resolve(msg); }
      });
    });
  }

  /**
   * Sends a synchronous heartbeat barrier on this socket and consumes its reply, guaranteeing
   * that earlier synchronous commands (such as SET_WS_TYPE or dropped/caught messages) on this
   * socket have already been processed by the server.
   */
  async syncBarrier() {
    const p = this.waitFor(m => m.path === Commands.HEARTBEAT, 5000, { consume: true });
    this.send({ path: Commands.HEARTBEAT });
    await p;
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
 * Only random opaque IDs/codes (paste codes, saved list IDs) are replaced after checking their
 * exact format. Every timestamp, duration, expiresIn, currentTime, and lastStartTime is kept
 * exact because both servers share the same controlled clock.
 */
function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      out[k] = canonicalize(value[k]);
    }
    return out;
  }
  return value;
}

function normalizeMessages(msgs) {
  return msgs.map(m => {
    const copy = JSON.parse(JSON.stringify(m));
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
    return canonicalize(copy);
  });
}

function waitAll(list, pred) {
  return Promise.all(list.map(v => v.waitFor(pred)));
}

async function runFullLiveScenario(server) {
  const { baseUrl, wsUrl, clock } = server;
  const viewers = [];
  const connect = async (name, wsOpts) => {
    const v = new FakeViewer(wsUrl, name, wsOpts);
    viewers.push(v);
    await v.ready;
    return v;
  };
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
    const adminLogsParsed = JSON.parse(adminLogs.text);
    assert.strictEqual(adminLogsParsed.logs.length, 1);
    assert.match(adminLogsParsed.logs[0].code, /^[A-Z2-9]{7}$/);
    record.httpAdminInitial = {
      unauthStatus: adminUnauth.status,
      authedStatus: adminAuthed.status,
      authedBody: canonicalize(JSON.parse(adminAuthed.text)),
      logsStatus: adminLogs.status,
      logsEntry: canonicalize({ ...adminLogsParsed.logs[0], code: '<LOG_CODE>' })
    };

    // ------------------------------------------------------------------
    // 2. Multi-viewer WebSocket setup: joining, heartbeats, broken INSTANCE, untrusted gate
    // ------------------------------------------------------------------
    const hostSpace = await connect('hostSpace');
    const hostUi = await connect('hostUi');
    const guest1Player = await connect('guest1Player');
    const guest1Ui = await connect('guest1Ui');
    const guest2Space = await connect('guest2Space');
    const adminSpace = await connect('adminSpace');
    const allSix = [hostSpace, hostUi, guest1Player, guest1Ui, guest2Space, adminSpace];
    const drainAll = () => allSix.forEach(v => v.drainMessages());

    const room = 'live-room-parity-1';
    const uHost = { id: 'u-host', name: 'HostUser' };
    const uG1 = { id: 'u-g1', name: 'GuestOne' };
    const uG2 = { id: 'u-g2', name: 'GuestTwo' };
    const uAdmin = { id: 'u-admin', name: 'SpaceAdmin' };

    // Heartbeat works even before joining
    const hbWait = hostSpace.waitFor(m => m.path === Commands.HEARTBEAT);
    hostSpace.send({ path: Commands.HEARTBEAT });
    record.heartbeat = canonicalize(await hbWait);

    // Broken INSTANCE without u -> error
    const badInstWait = hostUi.waitFor(m => m.path === 'error');
    hostUi.send({ path: Commands.INSTANCE, data: room });
    record.badInstance = canonicalize(await badInstWait);

    // Join all viewers cleanly (readyDelay: 0) with deterministic syncBarrier after SET_WS_TYPE
    async function join(viewer, user, type, extra = {}) {
      const pUpdate = viewer.waitFor(m => m.path === Commands.PLAYBACK_UPDATE);
      const pBlocked = viewer.waitFor(m => m.path === Commands.SET_BLOCKED);
      viewer.send({ path: Commands.INSTANCE, data: room, u: user, readyDelay: 0, ...extra });
      await Promise.all([pUpdate, pBlocked]);
      viewer.send({ path: Commands.SET_WS_TYPE, data: type, u: user });
      await viewer.syncBarrier();
    }

    await join(hostSpace, uHost, 'space', { untrusted: true });
    await join(hostUi, uHost, 'ui', { untrusted: true });
    await join(guest1Player, uG1, 'player');
    await join(guest1Ui, uG1, 'ui');
    await join(guest2Space, uG2, 'space');
    await join(adminSpace, uAdmin, 'space');

    // Guest1 joined WITHOUT untrusted: true -> untrusted direct file link must be refused!
    const untrustedRefused = guest1Ui.waitFor(
      m => m.path === Commands.ERROR || m.path === Commands.TRACK_CHANGED || m.path === Commands.ITEM_APPENDED
    );
    guest1Ui.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://untrusted.example/clip.mp4' });
    record.untrustedRefused = canonicalize(await untrustedRefused);

    record.joinTranscript = {
      hostSpace: normalizeMessages(hostSpace.drainMessages()),
      guest1Player: normalizeMessages(guest1Player.drainMessages()),
      guest2Space: normalizeMessages(guest2Space.drainMessages())
    };
    drainAll();

    // ------------------------------------------------------------------
    // 3. Queueing, locking, waiting/approving/rejecting, radio relay check, paste code, search, lists
    // ------------------------------------------------------------------
    // Host adds track 1 (empty -> TRACK_CHANGED) & Guest1 adds track 2 while unlocked (ITEM_APPENDED)
    const t1 = waitAll(allSix, m => m.path === Commands.TRACK_CHANGED);
    hostUi.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000001' });
    await t1;

    const t2 = waitAll(allSix, m => m.path === Commands.ITEM_APPENDED);
    guest1Ui.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000002' });
    await t2;

    // Host (joined with untrusted: true) adds a radio station so /api/radio relay now sees it queued!
    const tRadio = waitAll(allSix, m => m.path === Commands.ITEM_APPENDED);
    hostUi.send({ path: Commands.ADD_TO_PLAYLIST, data: { link: 'https://radio.example/live#radio', title: 'Live Radio', duration: 0 } });
    await tRadio;
    record.httpRadioQueued = await httpRequest(baseUrl, 'GET', '/api/radio?url=' + encodeURIComponent('https://radio.example/live#radio'));

    // Host locks room with SET_CONTROL (broadcasts LOCK_STATE_CHANGED then CAN_TAKE_OVER_STATE_CHANGED)
    const lockWait = waitAll(allSix, m => m.path === Commands.CAN_TAKE_OVER_STATE_CHANGED);
    hostUi.send({ path: Commands.SET_CONTROL, data: { locked: true, canTakeOver: true } });
    await lockWait;

    // Guest1 adds track 3 while locked -> goes to waiting (WAITING_VIDEOS broadcast + toast to Guest1)
    const waitAdded = waitAll(allSix, m => m.path === Commands.WAITING_VIDEOS);
    const waitToast = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000003' });
    await Promise.all([waitAdded, waitToast]);

    // Host approves waiting track 3 -> ITEM_APPENDED then WAITING_VIDEOS to all
    const appWait = waitAll(allSix, m => m.path === Commands.WAITING_VIDEOS);
    hostUi.send({ path: Commands.APPROVE_VIDEO, data: 'https://www.youtube.com/watch?v=vid00000003' });
    await appWait;

    // Guest2 suggests track 4 while locked, then rejects their own waiting video
    const w4 = waitAll(allSix, m => m.path === Commands.WAITING_VIDEOS);
    const w4Toast = guest2Space.waitFor(m => m.path === Commands.ERROR);
    guest2Space.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000004' });
    await Promise.all([w4, w4Toast]);
    const w4Rej = waitAll(allSix, m => m.path === Commands.WAITING_VIDEOS);
    guest2Space.send({ path: Commands.REJECT_VIDEO, data: 'https://www.youtube.com/watch?v=vid00000004' });
    await w4Rej;

    // Guest2 suggests track 5 while locked, then Host unlocks -> approveAllVideos then LOCK_STATE_CHANGED
    const w5 = waitAll(allSix, m => m.path === Commands.WAITING_VIDEOS);
    const w5Toast = guest2Space.waitFor(m => m.path === Commands.ERROR);
    guest2Space.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=vid00000005' });
    await Promise.all([w5, w5Toast]);
    const unlockApprove = waitAll(allSix, m => m.path === Commands.LOCK_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_LOCK, data: false });
    await unlockApprove;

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

    const saveListWait = waitAll(allSix, m => m.path === Commands.LISTS_UPDATED);
    const saveToast = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.SAVE_LIST, data: { link: 'PLgood000000000' } });
    const [savedMsgs] = await Promise.all([saveListWait, saveToast]);
    const savedListId = savedMsgs[0].data.lists[0].id;
    const rmListWait = waitAll(allSix, m => m.path === Commands.LISTS_UPDATED);
    guest1Ui.send({ path: Commands.REMOVE_LIST, data: { id: savedListId } });
    await rmListWait;

    // Paste code via WS + POST /api/paste (expiresIn is deterministic 600000 on controlled clock!)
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

    // Playback controls: pause, seek, sync (advance controlled clock by 5s so elapsed time is exact 5s!)
    clock.advance(5_000);
    const pauseWait = waitAll(allSix, m => m.path === Commands.PAUSE_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_PAUSE });
    await pauseWait;
    const seekWait = waitAll(allSix, m => m.path === Commands.HOST_SEEK);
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
    drainAll();

    // ------------------------------------------------------------------
    // 4. Voting: enable, upvote/downvote, next voted track
    // ------------------------------------------------------------------
    const voteOn = waitAll(allSix, m => m.path === Commands.VOTING_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_VOTE });
    await voteOn;

    const up1 = waitAll(allSix, m => m.path === Commands.PLAYLIST_UPDATED);
    guest1Ui.send({ path: Commands.UP_VOTE, data: 'https://www.youtube.com/watch?v=vid00000005' });
    await up1;
    const dn1 = waitAll(allSix, m => m.path === Commands.PLAYLIST_UPDATED);
    guest2Space.send({ path: Commands.DOWN_VOTE, data: 'https://www.youtube.com/watch?v=vid00000002' });
    await dn1;
    const nextVoted = waitAll(allSix, m => m.path === Commands.TRACK_CHANGED);
    hostUi.send({
      path: Commands.SET_TRACK,
      data: { index: 1, next: true, current: 'https://www.youtube.com/watch?v=vid00000001' }
    });
    await nextVoted;

    record.votingPhase = {
      hostUi: normalizeMessages(hostUi.drainMessages()),
      guest1Player: normalizeMessages(guest1Player.drainMessages())
    };
    drainAll();

    // ------------------------------------------------------------------
    // 5. Hosting, Take Over refusal, Admin Take Over, and Guest Take Over
    // ------------------------------------------------------------------
    const noTo = waitAll(allSix, m => m.path === Commands.CAN_TAKE_OVER_STATE_CHANGED);
    hostUi.send({ path: Commands.TOGGLE_CAN_TAKE_OVER, data: false });
    await noTo;
    const refusedTo = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.TAKE_OVER });
    await refusedTo;

    // Space admin takes over even with canTakeOver=false!
    const admTo = waitAll(allSix, m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'host-changed');
    adminSpace.send({ path: Commands.ADMIN_TAKE_OVER });
    await admTo;

    // Admin re-enables take over, Guest1 takes over
    const reTo = waitAll(allSix, m => m.path === Commands.CAN_TAKE_OVER_STATE_CHANGED);
    adminSpace.send({ path: Commands.TOGGLE_CAN_TAKE_OVER, data: true });
    await reTo;
    const g1To = waitAll(allSix, m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'host-changed');
    guest1Ui.send({ path: Commands.TAKE_OVER });
    await g1To;

    record.hostingPhase = {
      hostUi: normalizeMessages(hostUi.drainMessages()),
      guest1Ui: normalizeMessages(guest1Ui.drainMessages())
    };
    drainAll();

    // ------------------------------------------------------------------
    // 6. Karaoke mode: switch, queue, lock approval, move, auto-advance, play, restart, stop, restore
    // ------------------------------------------------------------------
    const kMode = waitAll(allSix, m => m.path === Commands.PLAYBACK_UPDATE && m.data.video.isKaraoke === true);
    adminSpace.send({ path: Commands.SET_INSTANCE_MODE, data: 'karaoke', switch: true });
    await kMode;

    const s1 = waitAll(allSix, m => m.path === Commands.SINGER_ADDED);
    guest1Ui.send({ path: Commands.ADD_TO_PLAYERS, data: { link: 'https://www.youtube.com/watch?v=kar00000001', title: 'Song 1', duration: 150000 } });
    await s1;

    // Guest1 (current host) locks karaoke -> Guest2's song waits for approval (a: false)
    const kLock = waitAll(allSix, m => m.path === Commands.LOCK_STATE_CHANGED);
    guest1Ui.send({ path: Commands.TOGGLE_LOCK, data: true });
    await kLock;

    const s2 = waitAll(allSix, m => m.path === Commands.SINGER_ADDED);
    guest2Space.send({ path: Commands.ADD_TO_PLAYERS, data: { link: 'https://www.youtube.com/watch?v=kar00000002', title: 'Song 2', duration: 140000 } });
    await s2;

    const appr = waitAll(allSix, m => m.path === Commands.SINGER_LIST_UPDATED);
    guest1Ui.send({ path: Commands.APPROVE_SINGER, data: uG2.id });
    await appr;

    const moved = waitAll(allSix, m => m.path === Commands.SINGER_MOVED);
    guest1Ui.send({ path: Commands.MOVE_SINGER, data: { userId: uG2.id, direction: 'up' } });
    await moved;

    const autoAdv = waitAll(allSix, m => m.path === Commands.AUTO_ADVANCE_STATE_CHANGED);
    guest1Ui.send({ path: Commands.TOGGLE_AUTO_ADVANCE });
    await autoAdv;

    // playNextKaraokeSong broadcasts TRACK_CHANGED then SINGER_REMOVED to all sockets
    const kPlay = waitAll(allSix, m => m.path === Commands.SINGER_REMOVED);
    guest1Ui.send({ path: Commands.PLAY_KARAOKE_TRACK, data: null });
    await kPlay;

    const kRestart = waitAll(allSix, m => m.path === Commands.TRACK_CHANGED);
    guest2Space.send({ path: Commands.RESTART_SONG }); // singer restarts own song!
    await kRestart;

    const kStop = waitAll(allSix, m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'stop');
    guest2Space.send({ path: Commands.STOP }); // singer stops own song!
    await kStop;

    // Switch back to playlist mode -> restores saved playlist (broadcasts PLAYBACK_UPDATE then TRACK_CHANGED!)
    const pMode = waitAll(allSix, m => m.path === Commands.TRACK_CHANGED);
    adminSpace.send({ path: Commands.SET_INSTANCE_MODE, data: 'playlist', switch: true });
    await pMode;

    record.karaokePhase = {
      guest1Ui: normalizeMessages(guest1Ui.drainMessages()),
      guest2Space: normalizeMessages(guest2Space.drainMessages())
    };
    drainAll();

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

    // Blocked user tries controls (dropped synchronously at top of parseMessage), then asks for allowed state & heartbeat!
    guest2Space.send({ path: Commands.ADD_TO_PLAYLIST, data: 'https://www.youtube.com/watch?v=blocked0099' });
    guest2Space.send({ path: Commands.UP_VOTE, data: 'https://www.youtube.com/watch?v=vid00000005' });
    const g2State = guest2Space.waitFor(m => m.path === Commands.PLAYBACK_UPDATE);
    guest2Space.send({ path: Commands.REQUEST_STATE });
    await g2State;
    const g2Hb = guest2Space.waitFor(m => m.path === Commands.HEARTBEAT);
    guest2Space.send({ path: Commands.HEARTBEAT });
    await g2Hb;

    const g2UnblockedWait = guest2Space.waitFor(m => m.path === Commands.SET_BLOCKED && m.data.blocked === false);
    const unblockRes = await httpRequest(baseUrl, 'DELETE', `/admin/api/blacklist/${encodeURIComponent(uG2.id)}`, {
      headers: { Authorization: bearer }
    });
    await g2UnblockedWait;

    record.blockedPhase = {
      blockStatus: blockRes.status,
      recentStatus: recentRes.status,
      recentBody: canonicalize(JSON.parse(recentRes.text)),
      unblockStatus: unblockRes.status,
      guest2Space: normalizeMessages(guest2Space.drainMessages()),
      playlistAfterBlockedAttempt: server.app.videoPlayers[room].playlist.map(v => v.link)
    };
    drainAll();

    // ------------------------------------------------------------------
    // 8. Broken / malformed JSON messages sent sequentially so reply order is 100% deterministic
    // ------------------------------------------------------------------
    const b1 = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.SET_CONTROL, data: 'not-an-object' });
    await b1;

    guest1Ui.send({ path: Commands.SET_TIME, data: 'not-a-number' });
    await guest1Ui.syncBarrier();

    const b3 = guest1Ui.waitFor(m => m.path === Commands.OUT_OF_BOUNDS);
    guest1Ui.send({ path: Commands.SET_TRACK, data: 999 });
    await b3;

    // Caught in ws.on('message') try/catch (destructures null) -> stays alive
    guest1Ui.send({ path: Commands.MOVE_PLAYLIST_ITEM, data: null });
    await guest1Ui.syncBarrier();

    const b5 = guest1Ui.waitFor(m => m.path === Commands.ERROR);
    guest1Ui.send({ path: Commands.FROM_PLAYLIST, data: { id: '' } });
    await b5;

    const b6 = guest1Ui.waitFor(m => m.path === Commands.LIST_PREVIEW_RESULT);
    guest1Ui.send({ path: Commands.LIST_PREVIEW, data: { id: 'not-a-list' } });
    await b6;

    const b7 = guest1Ui.waitFor(m => m.path === Commands.RADIO_CHECK_RESULT);
    guest1Ui.send({ path: Commands.RADIO_CHECK, data: { link: 'x'.repeat(1001) } });
    await b7;

    guest1Ui.send({ path: 'completely-unknown-command', data: { foo: 'bar' } });
    guest1Ui.send({});
    const aliveHb = guest1Ui.waitFor(m => m.path === Commands.HEARTBEAT);
    guest1Ui.send({ path: Commands.HEARTBEAT });
    await aliveHb;

    record.brokenPhase = {
      guest1Ui: normalizeMessages(guest1Ui.drainMessages())
    };
    drainAll();

    // ------------------------------------------------------------------
    // 9. Rooms closing: disconnect every viewer and verify user-left & empty room cleanup timer
    // ------------------------------------------------------------------
    const remainingFive = [hostSpace, hostUi, guest1Player, guest1Ui, adminSpace];
    const left1 = waitAll(remainingFive, m => m.path === Commands.PLAYBACK_UPDATE && m.data.type === 'user-left');
    await guest2Space.close();
    await left1;
    record.afterGuest2Left = normalizeMessages(hostSpace.drainMessages());

    await Promise.all(remainingFive.map(v => v.close()));
    await waitUntil(() => {
      const p = server.app.videoPlayers[room];
      return p && p.sockets.length === 0;
    }, 5000, 'all room sockets closed');
    const roomState = server.app.videoPlayers[room];
    record.afterAllClosed = {
      socketsRemaining: roomState ? roomState.sockets.length : -1,
      emptySince: roomState ? roomState.emptySince : null,
      hasDeleteTimeout: !!(roomState && roomState.deleteTimeout)
    };

    // ------------------------------------------------------------------
    // 10. Ping/pong heartbeat liveness: client that stops answering pings is terminated!
    // ------------------------------------------------------------------
    const aliveClient = await connect('aliveClient');
    const silentClient = await connect('silentClient', { autoPong: false });
    await waitUntil(() => server.app.wss.clients.size === 2, 5000, '2 ping-test clients connected');

    // First 30s tick: marks both isAlive=false and sends ping. aliveClient answers pong; silentClient does not.
    clock.advance(30_000);
    await waitUntil(
      () => [...server.app.wss.clients].filter(c => c.isAlive === true).length === 1,
      5000,
      'aliveClient pong received'
    );

    // Second 30s tick: silentClient (still isAlive === false) is terminated; aliveClient survives!
    const silentClosed = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('silentClient was not terminated on missed pong')), 3000);
      silentClient.ws.once('close', code => { clearTimeout(t); resolve(code); });
    });
    clock.advance(30_000);
    const silentCloseCode = await silentClosed;
    await aliveClient.syncBarrier();
    record.pingPong = {
      silentTerminated: silentClient.ws.readyState === WebSocket.CLOSED,
      silentCloseCode,
      aliveStillOpen: aliveClient.ws.readyState === WebSocket.OPEN
    };
    await aliveClient.close();
  } finally {
    for (const v of viewers) {
      try { await v.close(); } catch {}
    }
  }

  return record;
}

test('live side-by-side: original and built servers produce identical HTTP & WebSocket replies across all flows', async () => {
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
    assert.strictEqual(builtOut.httpPaste.ok.status, 200);
    assert.deepStrictEqual(JSON.parse(builtOut.httpPaste.ok.text), { ok: true, expiresIn: 600000 });
    assert.strictEqual(builtOut.httpPaste.bad.status, 404);
    assert.strictEqual(builtOut.untrustedRefused.path, Commands.ERROR);
    assert.strictEqual(builtOut.blockedPhase.recentBody.recent.find(p => p.id === 'u-g2').blocked, true);
    assert.strictEqual(builtOut.afterAllClosed.socketsRemaining, 0);
    assert.strictEqual(builtOut.afterAllClosed.emptySince, START_MS + 5_000);
    assert.strictEqual(builtOut.afterAllClosed.hasDeleteTimeout, true);
    assert.strictEqual(builtOut.pingPong.silentTerminated, true);
    assert.strictEqual(builtOut.pingPong.aliveStillOpen, true);
  } finally {
    if (origServer) await origServer.stop();
    if (builtServer) await builtServer.stop();
  }
});
