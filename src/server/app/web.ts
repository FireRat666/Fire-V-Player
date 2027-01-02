// The web server: its routes, API and files.

import {
  WebSocketServer,
  express,
  compression,
  http,
  path,
  youtubeHls,
  streaming,
  beatsaver,
  music, peertube, owncast,
  lyrics,
  radio,
  media,
  VERSION,
  buildStamp,
  traffic
} from './deps.js';
import { App } from './app-class.js';

/**
 * Initializes Express HTTP server, routes, static asset serving, and WebSocket upgrade handler.
 * @returns {void}
 */
export function setupWebserver(app: App): void {
  app.app = express();
  // Room for a /yt-hls/ playlist's address (its packed `m` can be 14,000 characters, see
  // server/youtube/hls.js) beside ordinary headers: Node's default is 16 KiB in all.
  app.server = http.createServer({ maxHeaderSize: 64 * 1024 }, app.app);
  // Messages are compressed when both ends support it (Banter's browsers do; a client that
  // doesn't just gets them as they are). Small ones, like the regular time syncs, aren't worth
  // it. No context is kept between messages, so each connection uses little memory.
  app.wss = new WebSocketServer({
    noServer: true,
    // Far more than any message needs (one video or song, or a list's link): a bigger one closes
    // its connection. ws's own limit is 100 MiB.
    maxPayload: 1024 * 1024,
    perMessageDeflate: {
      threshold: 1024,
      serverNoContextTakeover: true,
      clientNoContextTakeover: true
    }
  });
  app.server.on('upgrade', (request, socket, head) => {
    app.wss.handleUpgrade(request, socket, head, (ws) => {
      app.wss.emit('connection', ws, request);
    });
  });

  // Behind the host's proxy (Render), so req.ip is the visitor's address, for the admin
  // page's wrong-password limit.
  app.app.set('trust proxy', 1);
  // Counted before compression, so the counts are the bytes that leave the server.
  app.app.use(traffic.middleware());
  // Scripts, pages and the API's answers are gzipped for browsers that ask for it (all do).
  app.app.use(compression());
  app.blacklist.setupRoutes(app.app);
  app.pasteCodes.setupRoutes(app.app);
  app.sharedLogs.setupRoutes(app.app);
  app.sharedLogs.setupAdminRoutes(app.blacklist.adminRouter!);
  // The stream to play for a Tubi or NASA+ link, asked for by the player page when it plays one
  // (Tubi's stream links expire, so the playlist keeps the page's link). Only those sites' pages
  // are looked up, from the id in the link.
  // A radio station's stream is looked up the same way (server/radio.js).
  app.app.get('/api/stream', async (req, res) => {
    const link = String(req.query.link || '');
    // Not cut short (that could drop a #radio mark, or change a signed address): refused.
    if (link.length > media.MAX_LINK_LENGTH) { res.status(422).json({ error: 'That link is too long.' }); return; }
    try {
      const kind = media.detect(link);
      res.set('Cache-Control', 'no-store').json(await (kind && kind.type === 'radio' ? radio.streamFor(link)
        : kind && kind.type === 'beatsaver' ? beatsaver.streamFor(link)
        : kind && kind.type === 'peertube' ? peertube.streamFor(link)
        : kind && kind.type === 'owncast' ? owncast.streamFor(link)
        : kind && (kind.type === 'audius' || kind.type === 'hayasaka' || kind.type === 'monochrome') ? music.streamFor(link) : streaming.streamFor(link)));
    } catch (e) {
      res.status(422).json({ error: (e as Error).message || "Couldn't find that video's stream." });
    }
  });
  // A song's timed lyrics from LRCLIB (server/lyrics.js), by its title and length, asked for by
  // every screen that shows them (the page, and the world's own, which is on another site).
  // Each address gets a minute's worth of new songs, as LRCLIB limits this server as a whole.
  let lyricsAsks = new Map<string, number>();
  let lyricsMinute = 0;
  app.app.get('/api/lyrics', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== lyricsMinute) { lyricsMinute = minute; lyricsAsks = new Map(); }
    const ip = String(req.ip || 'unknown');
    const asks = (lyricsAsks.get(ip) || 0) + 1;
    lyricsAsks.set(ip, asks);
    if (asks > 60) { res.status(429).set('Cache-Control', 'no-store').json({ error: 'Too many lyrics lookups. Try again in a minute.' }); return; }
    try {
      const found = await lyrics.find(String(req.query.title || ''), Number(req.query.duration) || 0, Number(req.query.id) || undefined);
      res.set('Cache-Control', 'public, max-age=600').json(found);
    } catch (e) {
      res.status(503).set('Cache-Control', 'no-store').json({ error: (e as Error).message || "Couldn't look the lyrics up." });
    }
  });
  // Whether a Tubi or Internet Archive link is for adults (see media.isMature), asked for by the
  // player page before it plays an Archive file where the viewer's world doesn't allow them.
  app.app.get('/api/rating', async (req, res) => {
    const link = String(req.query.link || '').slice(0, 1000);
    try {
      res.set('Cache-Control', 'no-store').json({ mature: await media.isMature(link) });
    } catch (e) {
      res.status(422).json({ error: (e as Error).message || "Couldn't look that video's rating up." });
    }
  });
  // A Tubi picture as a JPEG, for the panel's thumbnails: Unity can't show the WebP that
  // Tubi's picture server sends it (see streaming.tubiPictureFile). Only Tubi's pictures.
  app.app.get('/api/tubi-picture', async (req, res) => {
    try {
      const { type, body } = await streaming.tubiPictureFile(String(req.query.u || '').slice(0, 600));
      res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=604800' }).send(body);
    } catch (e) {
      res.status(404).set('Cache-Control', 'no-store').json({ error: (e as Error).message || "Couldn't get that picture." });
    }
  });
  // A radio station that only streams over http, sent on to the player page (see radio.relay).
  // Only stations in a room's playlist are relayed, so it can't be used to relay any station.
  const queued = (link: string): boolean => Object.values(app.videoPlayers).some(p => p && Array.isArray(p.playlist) && p.playlist.some(t => t && t.link === link));
  app.app.get('/api/radio', (req, res) => {
    radio.relay(req, res, queued).catch(e => {
      console.warn('[RADIO] Relay failed:', e && (e as Error).message);
      if (!res.headersSent) res.status(502).json({ error: "Couldn't relay that station." });
      else res.destroy();
    });
  });
  // A YouTube video's stream as HLS, for the world's own video player (see youtube/hls.js).
  youtubeHls.setupRoutes(app.app);
  // A browser may keep the files, but checks with the server each time a page loads: an
  // unchanged file is answered "not changed" with no body, and an updated one is sent in full,
  // so nobody is left on an older version after an update.
  // The player's own scripts carry this build's label (see build-stamp.js), so a page can tell
  // when a browser handed it scripts from two builds.
  app.app.use(buildStamp.middleware(path.join(__dirname, '..', 'public'), VERSION));
  app.app.use(express.static(path.join(__dirname, '..', 'public'), {
    // (media-players.js and the languages carry no mark, so they come from here.)
    setHeaders: (res, file) => res.set('Cache-Control', /\.js$/.test(file) ? buildStamp.cacheControl(res.req, VERSION) : 'no-cache')
  }));
}
