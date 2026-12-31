/**
 * @fileoverview Main server entry point and application controller for Fire-V-Player.
 * Orchestrates Express web server, WebSocket real-time synchronization, YouTube integration,
 * room instances state tracking, debounced database persistence, and playback ticker loops.
 * @module server/app
 */

const { WebSocketServer } = require('ws') as typeof import('ws');
const { roomForLog, errorForLog } = require('./room-log.js') as typeof import('./room-log.js');
import express = require('express');
import compression = require('compression');
import http = require('http');
import path = require('path');
const { searchVideos, videoById } = require('./youtube/search.js') as typeof import('./youtube/search.js');
import youtubeHls = require('./youtube/hls.js');
const { getInnertube } = require('./youtube/youtubeiService.js') as typeof import('./youtube/youtubeiService.js');
import archive = require('./archive.js');
import streaming = require('./streaming.js');
import eso = require('./eso.js');
import beatsaver = require('./beatsaver.js');
import music = require('./music.js');
import lyrics = require('./lyrics.js');
import LyricsMemory = require('./lyrics-memory.js');
import radio = require('./radio.js');
import media = require('./media.js');
import MediaSources = require('../public/media-sources.js');
import Commands = require('../public/commands.js');
import playlistHandler = require('./handlers/playlistHandler.js');
import karaokeHandler = require('./handlers/karaokeHandler.js');
import hostHandler = require('./handlers/hostHandler.js');
const { Op } = require('sequelize') as typeof import('sequelize');
const { initializeDatabase } = require('./db.js') as typeof import('./db.js');
const models = require('./models') as typeof import('./models/index.js'); // Sequelize models
const { Blacklist } = require('./blacklist.js') as typeof import('./blacklist.js');
import PasteCodes = require('./paste.js');
import SharedLogs = require('./logs.js');
import VERSION = require('./version.js'); // this build, shown in the panel (see version.js)
import buildStamp = require('./build-stamp.js');
import traffic = require('./traffic.js');
import type { Express } from 'express';
import type { WebSocket, WebSocketServer as WsServer } from 'ws';
import type { LyricsOption, PlayerUser, SharedListRecord, SingerItem, VideoItem, WaitingVideoItem } from '../shared/common.js';

interface AppSocket extends WebSocket {
  t?: number;
  isAlive?: boolean;
  u?: PlayerUser | null;
  i: string;
  type?: string;
  allowUntrusted?: boolean;
  allowMature?: boolean;
  is_video_player?: boolean;
  user_video?: AppSocket;
  nowPlayingSent?: string;
  pasteCode?: string | null;
  addTail?: Promise<unknown>;
  listPreviews?: number;
}

interface RoomVideoItem extends VideoItem {
  is_youtube_website?: boolean;
  userId?: string | null;
}

interface RoomVote {
  u: PlayerUser;
  isDown: boolean;
  video: RoomVideoItem;
}

interface RoomSinger {
  user: PlayerUser;
  video: RoomVideoItem;
  timestamp: number;
  approved?: boolean;
}

interface RoomWaitingEntry {
  video: RoomVideoItem;
  user: PlayerUser;
  timestamp: number;
}

interface RoomSavedList extends SharedListRecord {
  count?: number;
  at?: number;
}

interface SavedPlaylistSnapshot {
  playlist: RoomVideoItem[];
  currentTrack: number;
}

interface ReadyGate {
  link: string;
  start: number;
  deadline: number;
  since: number;
  waiting: Set<string>;
  lead: number;
  acked?: Map<string, AppSocket>;
}

interface NowPlayingState {
  link: string;
  text: string;
  at: number;
  next: number;
}

interface LiveCheckState {
  tries: number;
  at: number;
  done: boolean;
  live: boolean;
  result?: Promise<boolean>;
}

interface RoomPlayerState {
  singers: RoomSinger[];
  playlist: RoomVideoItem[];
  votes: RoomVote[];
  currentTrack: number;
  currentTime: number;
  locked: boolean;
  host: PlayerUser;
  hostConnected: boolean;
  sockets: AppSocket[];
  autoAdvance: boolean;
  isKaraoke: boolean;
  canTakeOver: boolean;
  canVote: boolean;
  currentPlayerUrl: string;
  lastStartTime: number;
  saveStateTimeout: ReturnType<typeof setTimeout> | null;
  lastSyncTime: number;
  paused: boolean;
  lists: RoomSavedList[];
  waiting: RoomWaitingEntry[];
  gen?: number;
  savedPlaylist?: SavedPlaylistSnapshot | null;
  saving?: Promise<boolean>;
  takeoverTimeout?: ReturnType<typeof setTimeout> | null;
  deleteTimeout?: ReturnType<typeof setTimeout> | null;
  emptySince?: number | null;
  resetAfterMs?: number | null;
  readyDelay?: number | null;
  readyGate?: ReadyGate | null;
  liveTrack?: RoomVideoItem | null;
  seekedTrack?: RoomVideoItem | null;
  nowPlaying?: NowPlayingState | null;
  nowPlayingBusy?: boolean;
}

interface LeanVideoItem {
  title?: string;
  duration?: number;
  link: string;
  userId: string | null;
  live?: true;
  liveStart?: number;
  thumbnail?: string;
  lyrics?: import('../shared/common').LyricsChoice;
  user?: { id?: string | null; name?: string } | null;
  votes?: number;
}

interface SavedPlayerData {
  playlist?: LeanVideoItem[];
  userMap?: Record<string, string | undefined>;
  singers?: RoomSinger[];
  currentTrack?: number;
  lastStartTime?: number;
  currentTime?: number;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  hostId?: string | null;
  host?: PlayerUser;
  autoAdvance?: boolean;
  isKaraoke?: boolean;
  savedPlaylist?: { playlist?: LeanVideoItem[]; currentTrack: number } | null;
  paused?: boolean;
  lists?: RoomSavedList[];
  waiting?: RoomWaitingEntry[];
  lastSeen?: number;
  lastSeenOccupied?: boolean;
  resetAfterMs?: number | null;
}

interface PlayerStateRow {
  playerData: SavedPlayerData;
}

interface PlayerStateModelLike {
  upsert(values: { instanceId: string; playerData: SavedPlayerData }): Promise<unknown>;
  destroy(options: { where: { updatedAt: Record<symbol, Date> } }): Promise<number>;
  findByPk(id: string): Promise<PlayerStateRow | null>;
}

interface IncomingWsMessage {
  path: string;
  data?: unknown;
  u?: PlayerUser | null;
  untrusted?: unknown;
  mature?: unknown;
  legacy?: unknown;
  resetAfter?: unknown;
  readyDelay?: unknown;
  skipUpdate?: unknown;
  isYoutubeWebsite?: unknown;
  switch?: unknown;
}

interface RawVideoDataInput {
  title?: unknown;
  thumbnail?: string;
  thumbnail_url?: string;
  duration?: unknown;
  milis_length?: unknown;
  link?: string;
  url?: string;
  live?: unknown;
}

interface VideoObjectPayload {
  currentTime: number;
  currentTrack: number;
  lastStartTime: number;
  locked: boolean;
  canTakeOver: boolean;
  canVote: boolean;
  host: PlayerUser;
  duration: number;
  autoAdvance: boolean;
  isKaraoke: boolean;
  paused: boolean;
  playlist?: RoomVideoItem[];
  lists?: RoomSavedList[];
  waiting?: WaitingVideoItem[];
  players?: SingerItem[];
}

interface GetVideoObjectOptions {
  includePlaylist?: boolean;
  includeSingers?: boolean;
}

interface SyncTimeRequestData {
  clientTimestamp?: unknown;
  native?: unknown;
}

interface SearchQueryObject {
  term?: unknown;
  source?: unknown;
  searchId?: unknown;
}

interface ReplaceVideoData {
  originalLink?: unknown;
  alternativeVideo?: RawVideoDataInput;
}

interface MediaDurationData {
  link?: unknown;
  duration?: unknown;
  native?: unknown;
}

interface LivePositionData {
  link?: unknown;
  position?: unknown;
}

interface TrackReadyData {
  link?: unknown;
  start?: unknown;
  native?: unknown;
}

interface VideoUnavailableData {
  link?: unknown;
}

type BlacklistModelsArg = ConstructorParameters<typeof Blacklist>[1];
type LyricsMemoryModelsArg = ConstructorParameters<typeof LyricsMemory>[1];
type SharedLogsModelsArg = ConstructorParameters<typeof SharedLogs>[1];

/** Seek skip increment in seconds for standard playlist mode. */
const SkipJumpTimePlaylist = 5;
/** Seek skip increment in seconds for karaoke mode (250ms). */
const SkipJumpTimeKaraoke = 0.25;
/**
 * The longest a new playlist track waits for the room's screens to load it before it starts,
 * unless the snippet's ready-delay says otherwise (see holdForReady).
 */
const READY_DELAY_DEFAULT_S = 8;
/** The most ready-delay can be. */
const READY_DELAY_MAX_S = 15;
/**
 * How far ahead a track starts once every screen has loaded it: the message reaches them first,
 * and the world's video player has time to go back to the start it has been playing muted from
 * (about 1.3 s there) before the sound comes on (see native-video.js WARM_REWIND_MS).
 */
const READY_LEAD_S = 2;
// How many times YouTube is asked whether a reported live video is live, and how far apart.
const LIVE_CHECK_TRIES = 3;
/** The shortest length a screen may report for a track (see setMediaDuration). */
const MIN_MEDIA_DURATION_S = 1;
// How often a radio station's song is looked up while a room plays it (see tickNowPlaying).
const NOW_PLAYING_POLL_S = 15;
const NOW_PLAYING_MIN_S = 10;
const NOW_PLAYING_MAX_S = 5 * 60;
const LIVE_CHECK_GAP_S = 20;
/** How long a room's saved state is kept after its last change (see cleanupInactiveInstances). */
const ROOM_KEEP_DAYS = 7;
const ROOM_KEEP_MS = ROOM_KEEP_DAYS * 24 * 60 * 60 * 1000;
/**
 * The shortest playlist-reset-after can be: longer than the 3 minutes an empty room stays loaded
 * (see handleClose), as the reset is made when the room is next loaded.
 */
const RESET_AFTER_MIN_MS = 6 * 60 * 1000;

/**
 * Main application coordinator managing server lifecycle, active room instances,
 * and client WebSocket communication.
 */
class App {
  videoPlayers: Record<string, RoomPlayerState>;
  mainLoop: ReturnType<typeof setInterval> | null;
  cleanupLoop: ReturnType<typeof setInterval> | null;
  dbConnected: boolean;
  blacklist: InstanceType<typeof Blacklist>;
  pasteCodes: InstanceType<typeof PasteCodes>;
  sharedLogs: InstanceType<typeof SharedLogs>;
  lyricsMemory: InstanceType<typeof LyricsMemory>;
  app!: Express;
  server!: http.Server;
  wss!: WsServer;
  liveChecks?: WeakMap<RoomVideoItem, LiveCheckState>;

  /**
   * A user for the logs: their name and UID, e.g. "Wyck (22de6bc5...)".
   * @param {{name?: string, id?: string}|null|undefined} u - The user.
   * @returns {string}
   */
  static who(u: PlayerUser | null | undefined): string {
    if (!u) return 'unknown';
    return `${u.name || 'Unknown'} (${u.id || 'no id'})`;
  }

  /**
   * Initializes application state properties.
   */
  constructor() {
    /** @type {Record<string, Object>} Map of instanceId to active room player states. */
    this.videoPlayers = {};
    /** @type {NodeJS.Timeout|null} Playback ticker interval handle. */
    this.mainLoop = null;
    /** @type {NodeJS.Timeout|null} DB maintenance interval handle. */
    this.cleanupLoop = null;
    /** @type {boolean} Flag indicating whether persistent database connection is active. */
    this.dbConnected = false;
    /** People who can't control the player in any world (see server/blacklist.js). */
    this.blacklist = new Blacklist(this, models as BlacklistModelsArg);
    this.pasteCodes = new PasteCodes(this); // paste from your phone (see paste.js)
    this.sharedLogs = new SharedLogs(this, models as SharedLogsModelsArg); // logs viewers share from the panel (see logs.js)
    this.lyricsMemory = new LyricsMemory(this, models as LyricsMemoryModelsArg); // corrected lyrics, for the next time (see lyrics-memory.js)
  }

  /**
   * Executes the actual database write for an instance's state.
   * Compresses the playlist and user data into a lean format for efficient storage.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @returns {Promise<boolean>} Whether the state was saved.
   * @private
   */
  _performSave(instanceId: string): Promise<boolean> {
    if (!this.dbConnected) return Promise.resolve(false);
    const player = this.videoPlayers[instanceId];
    if (!player) return Promise.resolve(false);

    // Clear the timeout handle since we are now executing the save
    player.saveStateTimeout = null;
    // One room's saves run one after another, each reading the room as it is when it runs, so an
    // earlier one (the room as the last one left) can't finish after, and write over, a later one.
    const run = (): Promise<boolean> => this._writeState(instanceId, player);
    const save = (player.saving || Promise.resolve()).then(run, run);
    player.saving = save;
    return save;
  }

  /** The database write of _performSave, for one room at a time. @private */
  async _writeState(instanceId: string, player: RoomPlayerState): Promise<boolean> {
    if (!this.dbConnected) return false;

    // This logic is now inside _performSave to be debounced.
    try {
      // Build a map of all unique users to avoid storing redundant names.
      const userMap: Record<string, string | undefined> = {};
      if (player.host) {
        userMap[player.host.id!] = player.host.name;
      }

      // Create a lean version of the playlist for storage.
      const lean = (list: RoomVideoItem[] | undefined): LeanVideoItem[] => (list || []).map(video => {
        if (video.user && video.user.id) {
          userMap[video.user.id] = video.user.name;
        }
        return {
          title: video.title,
          duration: video.duration,
          link: video.link,
          userId: video.user ? (video.user.id ?? null) : null,
          // A live video, and where its stream's position 0 was (see setLivePosition), so the
          // room's saved time still means the same point in it.
          ...(video.lyrics ? { lyrics: video.lyrics } : {}),
          ...(video.live ? { live: true as const } : {}),
          ...(video.live && video.liveStart ? { liveStart: video.liveStart } : {})
        };
      });
      const leanPlaylist = lean(player.playlist);
      // The playlist kept aside while the room is in karaoke mode (see setInstanceMode).
      const savedPlaylist = player.savedPlaylist
        ? { playlist: lean(player.savedPlaylist.playlist), currentTrack: player.savedPlaylist.currentTrack }
        : null;

      const stateToSave: SavedPlayerData = {
        playlist: leanPlaylist,
        userMap: userMap,
        singers: player.singers,
        currentTrack: player.currentTrack,
        lastStartTime: player.lastStartTime,
        currentTime: player.currentTime || 0, // where a paused track is held
        locked: player.locked,
        canTakeOver: player.canTakeOver,
        canVote: player.canVote,
        hostId: player.host ? (player.host.id ?? null) : null,
        autoAdvance: player.autoAdvance,
        isKaraoke: player.isKaraoke,
        savedPlaylist: savedPlaylist,
        paused: player.paused,
        lists: player.lists || [],
        waiting: (player.waiting || []).slice(0, 30), // videos waiting for the host (playlist mode)
        // The last time someone was in the room, and the snippet's playlist-reset-after, so the
        // room can go back to the snippet's playlist when it's next loaded (see createVideoPlayer).
        lastSeen: player.sockets && player.sockets.length ? Date.now() : (player.emptySince || Date.now()),
        // Whether lastSeen is only when someone was last seen here, not when the last one left: a
        // save while the room is full, if the server stopped before anyone left (see createVideoPlayer).
        lastSeenOccupied: !!(player.sockets && player.sockets.length),
        resetAfterMs: player.resetAfterMs || null
      };

      // Use Sequelize's "upsert" method to insert or update the record.
      await (models.PlayerState as PlayerStateModelLike).upsert({
        instanceId: instanceId,
        playerData: stateToSave
      });
      // The model has no timestamps (an older database being moved may lack the column, see
      // db.js), so an update never changed "updatedAt" and cleanupInactiveInstances forgot a room
      // a week after it was made, however much it was used. It's the time of the last save now.
      // The state is saved even if this fails.
      try {
        await models.sequelize!.query('UPDATE "player_state" SET "updatedAt" = NOW() WHERE "instance_id" = :id',
          { replacements: { id: instanceId } });
      } catch (err) {
        console.warn(`Couldn't note when instance ${roomForLog(instanceId)} was saved:`, (err as Error).message);
      }
      console.log(`[DEBOUNCED SAVE] Persisted state for instance ${roomForLog(instanceId)}.`);
      return true;
    } catch (err) {
      console.error(`Error saving state for instance ${roomForLog(instanceId)}:`, errorForLog(err));
      return false;
    }
  }

  /**
   * Debounces saving player state to the database (1.5s delay).
   *
   * @param {string} instanceId - Room/instance identifier.
   * @returns {Promise<void>}
   */
  async savePlayerState(instanceId: string): Promise<void> {
    if (!this.dbConnected) return;
    const player = this.videoPlayers[instanceId];
    if (!player) return;

    // If there's a pending save, clear it. We'll schedule a new one.
    if (player.saveStateTimeout) {
      clearTimeout(player.saveStateTimeout);
    }

    // Schedule the actual database write to happen after a short delay.
    // A shorter delay of 1.5 seconds provides a better balance between
    // responsiveness and reducing database load.
    const DEBOUNCE_DELAY_MS = 1500;
    player.saveStateTimeout = setTimeout(() => {
      this._performSave(instanceId);
    }, DEBOUNCE_DELAY_MS);
  }

  /**
   * Deletes database records for instances that have been inactive for more than ROOM_KEEP_DAYS.
   *
   * @returns {Promise<void>}
   */
  async cleanupInactiveInstances(): Promise<void> {
    if (!this.dbConnected) return;
    const cleanupThreshold = `${ROOM_KEEP_DAYS} days`; // The inactivity period before an instance is purged.
    console.log(`Running cleanup for instances inactive for more than ${cleanupThreshold}...`);
    const sevenDaysAgo = new Date(Date.now() - ROOM_KEEP_MS);
    try {
      const result = await (models.PlayerState as PlayerStateModelLike).destroy({
        where: { updatedAt: { [Op.lt]: sevenDaysAgo } }
      });
      if (result > 0) {
        console.log(`Database cleanup: Removed ${result} inactive instance(s).`);
      } else {
        console.log('Database cleanup: No inactive instances to remove.');
      }
    } catch (err) {
      console.error('Error during database cleanup of inactive instances:', err);
    }
  }

  /**
   * Initializes Express HTTP server, routes, static asset serving, and WebSocket upgrade handler.
   * @returns {void}
   */
  setupWebserver(): void {
    this.app = express();
    // Room for a /yt-hls/ playlist's address (its packed `m` can be 14,000 characters, see
    // server/youtube/hls.js) beside ordinary headers: Node's default is 16 KiB in all.
    this.server = http.createServer({ maxHeaderSize: 64 * 1024 }, this.app);
    // Messages are compressed when both ends support it (Banter's browsers do; a client that
    // doesn't just gets them as they are). Small ones, like the regular time syncs, aren't worth
    // it. No context is kept between messages, so each connection uses little memory.
    this.wss = new WebSocketServer({
      noServer: true,
      perMessageDeflate: {
        threshold: 1024,
        serverNoContextTakeover: true,
        clientNoContextTakeover: true
      }
    });
    this.server.on('upgrade', (request, socket, head) => {
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.wss.emit('connection', ws, request);
      });
    });

    // Behind the host's proxy (Render), so req.ip is the visitor's address, for the admin
    // page's wrong-password limit.
    this.app.set('trust proxy', 1);
    // Counted before compression, so the counts are the bytes that leave the server.
    this.app.use(traffic.middleware());
    // Scripts, pages and the API's answers are gzipped for browsers that ask for it (all do).
    this.app.use(compression());
    this.blacklist.setupRoutes(this.app);
    this.pasteCodes.setupRoutes(this.app);
    this.sharedLogs.setupRoutes(this.app);
    this.sharedLogs.setupAdminRoutes(this.blacklist.adminRouter!);
    // The stream to play for a Tubi or NASA+ link, asked for by the player page when it plays one
    // (Tubi's stream links expire, so the playlist keeps the page's link). Only those sites' pages
    // are looked up, from the id in the link.
    // A radio station's stream is looked up the same way (server/radio.js).
    this.app.get('/api/stream', async (req, res) => {
      const link = String(req.query.link || '');
      // Not cut short (that could drop a #radio mark, or change a signed address): refused.
      if (link.length > media.MAX_LINK_LENGTH) { res.status(422).json({ error: 'That link is too long.' }); return; }
      try {
        const kind = media.detect(link);
        res.set('Cache-Control', 'no-store').json(await (kind && kind.type === 'radio' ? radio.streamFor(link)
          : kind && kind.type === 'beatsaver' ? beatsaver.streamFor(link)
          : kind && (kind.type === 'audius' || kind.type === 'hayasaka') ? music.streamFor(link) : streaming.streamFor(link)));
      } catch (e) {
        res.status(422).json({ error: (e as Error).message || "Couldn't find that video's stream." });
      }
    });
    // A song's timed lyrics from LRCLIB (server/lyrics.js), by its title and length, asked for by
    // every screen that shows them (the page, and the world's own, which is on another site).
    // Each address gets a minute's worth of new songs, as LRCLIB limits this server as a whole.
    let lyricsAsks = new Map<string, number>();
    let lyricsMinute = 0;
    this.app.get('/api/lyrics', async (req, res) => {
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
    this.app.get('/api/rating', async (req, res) => {
      const link = String(req.query.link || '').slice(0, 1000);
      try {
        res.set('Cache-Control', 'no-store').json({ mature: await media.isMature(link) });
      } catch (e) {
        res.status(422).json({ error: (e as Error).message || "Couldn't look that video's rating up." });
      }
    });
    // A Tubi picture as a JPEG, for the panel's thumbnails: Unity can't show the WebP that
    // Tubi's picture server sends it (see streaming.tubiPictureFile). Only Tubi's pictures.
    this.app.get('/api/tubi-picture', async (req, res) => {
      try {
        const { type, body } = await streaming.tubiPictureFile(String(req.query.u || '').slice(0, 600));
        res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=604800' }).send(body);
      } catch (e) {
        res.status(404).set('Cache-Control', 'no-store').json({ error: (e as Error).message || "Couldn't get that picture." });
      }
    });
    // A radio station that only streams over http, sent on to the player page (see radio.relay).
    // Only stations in a room's playlist are relayed, so it can't be used to relay any station.
    const queued = (link: string): boolean => Object.values(this.videoPlayers).some(p => p && Array.isArray(p.playlist) && p.playlist.some(t => t && t.link === link));
    this.app.get('/api/radio', (req, res) => {
      radio.relay(req, res, queued).catch(e => {
        console.warn('[RADIO] Relay failed:', e && (e as Error).message);
        if (!res.headersSent) res.status(502).json({ error: "Couldn't relay that station." });
        else res.destroy();
      });
    });
    // A YouTube video's stream as HLS, for the world's own video player (see youtube/hls.js).
    youtubeHls.setupRoutes(this.app);
    // A browser may keep the files, but checks with the server each time a page loads: an
    // unchanged file is answered "not changed" with no body, and an updated one is sent in full,
    // so nobody is left on an older version after an update.
    // The player's own scripts carry this build's label (see build-stamp.js), so a page can tell
    // when a browser handed it scripts from two builds.
    this.app.use(buildStamp.middleware(path.join(__dirname, '..', 'public'), VERSION));
    this.app.use(express.static(path.join(__dirname, '..', 'public'), {
      setHeaders: res => res.set('Cache-Control', 'no-cache')
    }));
  }
  /**
   * Attaches WebSocket connection listeners, ping/pong health-checks,
   * message parsing dispatchers, and close cleanup callbacks.
   * @returns {void}
   */
  attachWebsocketListeners(): void {
    // This logic is now separate and will be called only when the server is listening.
    this.wss.on('connection', async (rawWs, req) => {
      const ws = rawWs as AppSocket;
      ws.t = new Date().getTime();
      traffic.track(req.socket);
      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });
      ws.on('message', async (message) => {
        const msg = JSON.parse(String(message)) as IncomingWsMessage;
        // Answered straight away and not logged: a page asks every 20 s (core.js setupWebsocket).
        if (msg && msg.path === Commands.HEARTBEAT) return this.send(ws, Commands.HEARTBEAT);
        if (msg.path !== 'spatial' && msg.path !== 'playback-update') {
          // "instance" is the first message on a connection: it carries who and which room, so
          // the socket doesn't know them yet.
          const who = ws.u || (msg.path === 'instance' && msg.u) || null;
          const where = ws.i || (msg.path === 'instance' && msg.data) || 'unset';
          console.log(`[CMD] ${msg.path} from ${App.who(who)} for instance ${roomForLog(where)}`);
        }
        try {
          // Using Buffer.from to handle different message types gracefully.
          const messageString = Buffer.from(message).toString();
          if (messageString !== "keepalive") {
            await this.parseMessage(JSON.parse(messageString) as IncomingWsMessage, ws);
          } else {
            console.log(messageString);
          }
        } catch (e) {
          // Not the message itself: it may carry a private instance's key, people's ids and links.
          console.log(`Parse error in ${typeof msg.path === 'string' ? msg.path.slice(0, 40) : 'a message'} from ${App.who(ws.u || null)} for instance ${roomForLog(ws.i || 'unset')}:`, errorForLog(e));
        }
      });
      ws.on('close', (code, reason) => {
        this.handleClose(ws, code, reason);
      });
    });

    // The ping/pong interval should also start only when the server is live.
    const interval = setInterval(() => {
      this.wss.clients.forEach(function each(rawWs) {
        const ws = rawWs as AppSocket;
        if (ws.isAlive === false) return ws.terminate(); // This triggers the 'close' event
        ws.isAlive = false;
        ws.ping();
      });
    }, 30000);

    this.server.on('close', () => {
      clearInterval(this.mainLoop!);
      clearInterval(interval);
      clearInterval(this.cleanupLoop!);
      traffic.stop();
    });
    traffic.start();
  }

  /**
   * Cleans up state when a client WebSocket disconnects.
   * Handles host absence (initiates 42s takeover timer), clears user votes,
   * and starts a 3-minute grace period before cleaning empty room instances.
   *
   * @param {Object} ws - Disconnecting WebSocket client.
   * @param {number} code - WebSocket close status code.
   * @param {Buffer|string} reason - Disconnect reason.
   * @returns {void}
   */
  handleClose(ws: AppSocket, code: number, reason: Buffer | string): void {
    this.pasteCodes.drop(ws);
    // Convert the reason buffer to a string for readable logging, handling empty reasons.
    const reasonString = reason && reason.length > 0 ? reason.toString() : 'No reason given';
    console.log(`${App.who(ws.u)} disconnected from ${ws.type || 'N/A'}. Code: ${code}, Reason: ${reasonString}`);
    const instanceId = ws.i;
    if (!instanceId || !this.videoPlayers[instanceId]) {
      return; // Socket was not in an instance, nothing to do.
    }
    const videoPlayer = this.videoPlayers[instanceId];
    const wasHostSocket = ws.u && videoPlayer.host.id === ws.u.id;
    const wasSpaceSocket = ws.type === "space";

    // Remove the disconnected socket
    videoPlayer.sockets = videoPlayer.sockets.filter(_ws => _ws !== ws);
    // A viewer who left can't load the track the room is waiting on. One still here with their
    // other page (the browser page goes as the world's video player takes its place) still can.
    if (videoPlayer.readyGate && App.isScreenSocket(ws)) {
      const key = App.viewerKey(ws);
      const left = videoPlayer.sockets.filter(s => App.isScreenSocket(s) && App.viewerKey(s) === key);
      if (!left.length) {
        videoPlayer.readyGate.waiting.delete(key);
        this.releaseIfReady(instanceId);
      } else if (videoPlayer.readyGate.acked && videoPlayer.readyGate.acked.get(key) === ws) {
        // The page that said it had loaded went (the world's video player taking its place, or a
        // reload): that doesn't count any more, so they're waited on until a screen still here
        // reports. A report from their other socket still stands.
        videoPlayer.readyGate.acked.delete(key);
        videoPlayer.readyGate.waiting.add(key);
      }
    }

    // Handle host disconnection. This logic is specifically for when the host leaves the 3D space.
    // A host with only a playlist UI open is not considered "present" for retaining control.
    if (wasHostSocket && wasSpaceSocket) {
      // Check if the host has any *other* connections of type "space" remaining.
      const hostHasAnotherSpaceConnection = videoPlayer.sockets.some(
        s => s.u && s.u.id === videoPlayer.host.id && s.type === "space"
      );

      if (!hostHasAnotherSpaceConnection) {
        // The host's last "space" connection has dropped. Start the takeover timer.
        console.log(`${ws.u!.name || 'Unknown'} (host) has left the space. Enabling takeover in 42 secs.`);
        videoPlayer.hostConnected = false; // This flag is checked by the timeout and on reconnect
        videoPlayer.takeoverTimeout = setTimeout(async () => {
          // The check is simple: has the host re-established a space connection?
          if (!videoPlayer.hostConnected) {
            console.log(`${ws.u!.name || 'Unknown'} takeover enabled after 42 secs`);
            videoPlayer.canTakeOver = true;
            this.updateClients(instanceId, 'takeover-enabled', { includePlaylist: false });
            await this.savePlayerState(instanceId);
          }
        }, 42 * 1000);
      }
    }

    // If the user had votes, remove them, once their last connection has gone: a screen reload or
    // a closed panel leaves them in the room.
    if (ws.u && !videoPlayer.sockets.some(s => s.u && s.u.id === ws.u!.id)) {
      const voteCount = videoPlayer.votes.length;
      videoPlayer.votes = videoPlayer.votes.filter(vote => vote.u.id !== ws.u!.id);
      // If the disconnected user had active votes, we need to update the clients.
      if (voteCount > videoPlayer.votes.length) {
        this.updateVotes(instanceId); // Recalculate vote counts on each video.
        // Broadcast the updated playlist to all clients in the instance.
        videoPlayer.sockets.forEach(socket => {
          this.send(socket, Commands.PLAYLIST_UPDATED, { playlist: videoPlayer.playlist, currentTrack: videoPlayer.currentTrack });
        });
      }
    }
    this.updateClients(instanceId, 'user-left', { includePlaylist: false }); // This lightweight message can remain.

    // If the instance is now empty, schedule it for cleanup.
    if (videoPlayer.sockets.length === 0) {
      videoPlayer.emptySince = Date.now(); // for playlist-reset-after (see createVideoPlayer)
      // Saved now, so the room's lastSeen is when the last viewer left, even if the server stops
      // before the cleanup below (an earlier save, such as the host's takeover timer, may have
      // noted a time when others were still here).
      this.savePlayerState(instanceId);
      console.log(`Instance ${roomForLog(instanceId)} is empty. Scheduling cleanup in 3 minutes.`);
      clearTimeout(videoPlayer.deleteTimeout!);
      const timer = videoPlayer.deleteTimeout = setTimeout(async () => {
        console.log(`Cleaning up inactive instance: ${roomForLog(instanceId)}`);
        // Saved before the player goes, not debounced: a debounced save would run after the
        // delete below, find no player and save nothing.
        clearTimeout(videoPlayer.saveStateTimeout!);
        await this._performSave(instanceId);
        // Not if someone came back while it saved, nor if they left again since: then a newer
        // cleanup (its own timer) is the one to remove it.
        if (this.videoPlayers[instanceId] === videoPlayer && videoPlayer.sockets.length === 0 && videoPlayer.deleteTimeout === timer) {
          videoPlayer.deleteTimeout = null;
          delete this.videoPlayers[instanceId];
        }
      }, 1000 * 60 * 3); // 3-minute grace period
    }
  }

  /**
   * Serializes and transmits a JSON command message to a client WebSocket.
   *
   * @param {Object} socket - Target WebSocket connection.
   * @param {string} path - Command action path (e.g. from Commands constants).
   * @param {any} [data] - Command payload data.
   * @param {Object} [extra] - More top-level fields for the message (e.g. a search's `searchId`).
   * @returns {void}
   */
  send(socket: { send?: (data: string) => void; u?: PlayerUser | null; i?: string; type?: string }, path: string, data?: unknown, extra?: Record<string, unknown>): void {
    const payload = JSON.stringify(extra ? { path, data, ...extra } : { path, data });
    // Heartbeat answers aren't logged either (see the heartbeat in the message handler).
    if (process.env.NODE_ENV !== 'production' && path !== Commands.HEARTBEAT) {
      console.log(`[SEND] user: ${socket.u ? socket.u.name : 'N/A'}, instance: ${roomForLog(socket.i) || 'N/A'}, type: ${socket.type || 'N/A'}, path: ${path}, payload_size: ${payload.length}`);
    }
    traffic.message(path, payload);
    socket.send!(payload);
  }

  /**
   * Primary incoming command dispatcher for client WebSocket messages.
   * Routes playback commands, playlist edits, karaoke requests, votes, and searches.
   *
   * @param {Object} msg - Parsed message object.
   * @param {string} msg.path - Command route path.
   * @param {any} [msg.data] - Command payload.
   * @param {Object} ws - Originating client WebSocket.
   * @returns {Promise<void>}
   */
  async parseMessage(msg: IncomingWsMessage, ws: AppSocket): Promise<void> {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[RECV] user: ${ws.u ? ws.u.name : 'N/A'}, instance: ${roomForLog(ws.i) || 'N/A'}, type: ${ws.type || 'N/A'}, path: ${msg.path}`);
    }
    // Blacklisted: every control is ignored without a reply, so the player just looks frozen.
    if (this.blacklist.refuses(msg as Parameters<typeof this.blacklist.refuses>[0], ws)) {
      console.log(`[BLACKLIST] Ignored ${msg.path} from ${ws.u ? ws.u.name : 'unknown'} (${ws.u ? ws.u.id : 'N/A'}).`);
      return;
    }
    switch (msg.path) {
      case Commands.INSTANCE:
        if (msg.u) {
          const instanceId = msg.data as string;
          ws.u = msg.u;
          ws.i = instanceId;
          // The world's snippet may allow links from any site (untrusted-links="true").
          ws.allowUntrusted = msg.untrusted === true;
          // And titles for adults from Tubi and the Internet Archive (mature-links="true"), which
          // untrusted-links allows too: a file from any site has no rating to check.
          ws.allowMature = msg.mature === true || ws.allowUntrusted;
          // The space and player pages also name the room its code used before (core.js setRoom),
          // so the old room is copied whichever of them joins first.
          // And the snippet's playlist-reset-after (only the space page sends it; undefined from
          // the others, which leave the room's saved one).
          const resetAfter = msg.resetAfter === undefined ? undefined : App.resetAfterMs(msg.resetAfter);
          await this.createVideoPlayer(instanceId, msg.u, ws, typeof msg.legacy === 'string' ? msg.legacy : null, resetAfter);
          // The snippet's ready-delay, from the space page (see holdForReady). The latest one to
          // join sets it; a world's copies of the snippet normally agree.
          const readyDelay = App.readyDelay(msg.readyDelay);
          if (readyDelay !== null && this.videoPlayers[instanceId]) this.videoPlayers[instanceId].readyDelay = readyDelay;
          this.blacklist.seen(msg.u, instanceId);
          // Always, so a player that missed an unblock while disconnected is unfrozen.
          this.blacklist.tell(ws);
          console.log(`${App.who(msg.u)} connected ${roomForLog(instanceId)} host: ${App.who(this.videoPlayers[instanceId].host)}`);
          this.getUserVideoPlayer(ws);
          // Takeover cancellation logic is now handled in SET_WS_TYPE,
          // as the socket type is not known at this point in the connection lifecycle.
        } else {
          this.send(ws, 'error');
        }
        break;
      case Commands.SET_WS_TYPE:
        ws.type = msg.data as string;
        // Also update the socket's user identity in case Banter resolved it after the initial connect.
        if (msg.u) ws.u = msg.u;
        const player = this.videoPlayers[ws.i];
        // If the host establishes a "space" connection, they are considered fully connected.
        // This is the correct place to cancel any pending takeover.
        if (player && player.host.id === ws.u!.id && ws.type === 'space') {
          clearTimeout(player.takeoverTimeout!);
          player.takeoverTimeout = null;
          player.hostConnected = true;
          console.log(`${ws.u!.name || 'Unknown'} (host) returned to space, takeover not enabled.`);
        }
        break;
      case Commands.REQUEST_STATE:
        this.sendFullState(ws);
        break;
      case Commands.SET_TIME:
        await hostHandler.setVideoTime(this, ws, msg.data);
        break;
      case Commands.SET_TRACK:
        await hostHandler.setVideoTrack(this, ws, msg.data);
        break;
      case Commands.TOGGLE_LOCK:
        await hostHandler.toggleLock(this, ws, msg.data);
        break;
      case Commands.TOGGLE_CAN_TAKE_OVER:
        await hostHandler.toggleCanTakeOver(this, ws, msg.data);
        break;
      case Commands.SET_CONTROL:
        await hostHandler.setControl(this, ws, msg.data);
        break;
      case Commands.TAKE_OVER:
        await hostHandler.takeOver(this, ws);
        break;
      case Commands.ADMIN_TAKE_OVER:
        await hostHandler.adminTakeOver(this, ws);
        break;
      case Commands.TOGGLE_PAUSE:
        await hostHandler.togglePause(this, ws);
        break;
      case Commands.ADD_TO_PLAYLIST:
        await playlistHandler.addToPlaylist(this, ws, msg.data, msg.skipUpdate, msg.isYoutubeWebsite);
        break;
      case Commands.MOVE_PLAYLIST_ITEM:
        await playlistHandler.movePlaylistItem(this, ws, msg.data as Parameters<typeof playlistHandler.movePlaylistItem>[2]);
        break;
      case Commands.REMOVE_PLAYLIST_ITEM:
        await playlistHandler.removePlaylistItem(this, ws, msg.data);
        break;
      case Commands.SEARCH:
        this.search(msg.data, ws);
        break;
      case Commands.RADIO_CHECK: {
        // Whether a station Browse found can play here: what /api/stream would give (kept a while).
        // The reply names the link exactly as it came, which the panel matches its offer by.
        const radioData = msg.data as { link?: unknown } | null | undefined;
        const link = String(radioData && radioData.link || '');
        if (link.length > 1000) {
          this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That station's link is too long." });
          break;
        }
        const kind = MediaSources.detect(link);
        // Every check gets an answer, so the panel's offer doesn't wait on one that never comes.
        if (!kind || kind.type !== 'radio') {
          this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That isn't a radio station's link." });
          break;
        }
        radio.streamFor(link).then(
          () => this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: true }),
          e => this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: String(e && (e as Error).message || "Couldn't reach that radio station.") }));
        break;
      }
      case Commands.PASTE_CODE_REQUEST:
        this.pasteCodes.issue(ws);
        break;
      case Commands.FROM_PLAYLIST:
        await playlistHandler.fromPlaylist(this, ws, msg.data);
        break;
      case Commands.LIST_PREVIEW:
        await playlistHandler.previewList(this, ws, msg.data);
        break;
      case Commands.SAVE_LIST:
        await playlistHandler.saveList(this, ws, msg.data);
        break;
      case Commands.REMOVE_LIST:
        await playlistHandler.removeList(this, ws, msg.data);
        break;
      case Commands.CLEAR_PLAYLIST:
        await playlistHandler.clearPlaylist(this, ws, msg.skipUpdate);
        break;
      case Commands.SHUFFLE_PLAYLIST:
        await playlistHandler.shufflePlaylist(this, ws);
        break;
      case Commands.USER_VIDEO_PLAYER:
        ws.is_video_player = true;
        this.setUserVideoPlayer(msg.data, ws);
        break;
      case Commands.STOP:
        await hostHandler.stop(this, ws);
        break;
      case Commands.AUTO_SYNC:
        this.setAutoSync(msg.data, ws);
        break;
      case Commands.REQUEST_SYNC:
        this.syncWsTime(ws, ws.i, msg.data as SyncTimeRequestData | undefined);
        break;
      case Commands.CLICK_BROWSER:
        this.sendBrowserClick(msg.data, ws);
        break;
      case Commands.TOGGLE_VOTE:
        await hostHandler.toggleVote(this, ws);
        break;
      case Commands.DOWN_VOTE:
        await playlistHandler.setVote(this, ws, msg.data, true);
        break;
      case Commands.UP_VOTE:
        await playlistHandler.setVote(this, ws, msg.data, false);
        break;
      case Commands.ADD_TO_PLAYERS:
        await karaokeHandler.addToPlayers(this, ws, msg.data);
        break;
      case Commands.REMOVE_FROM_PLAYERS:
        await karaokeHandler.removeFromPlayers(this, ws, msg.data);
        break;
      case Commands.ADD_AND_PLAY:
        await playlistHandler.addAndPlay(this, ws, msg.data);
        break;
      case Commands.ADD_AND_PLAY_NEXT:
        await playlistHandler.addAndPlayNext(this, ws, msg.data);
        break;
      case Commands.MOVE_SINGER:
        await karaokeHandler.moveSinger(this, ws, msg.data as Parameters<typeof karaokeHandler.moveSinger>[2]);
        break;
      case Commands.APPROVE_SINGER:
        await karaokeHandler.approveSinger(this, ws, msg.data);
        break;
      case Commands.APPROVE_VIDEO:
        await playlistHandler.approveVideo(this, ws, msg.data);
        break;
      case Commands.REJECT_VIDEO:
        await playlistHandler.rejectVideo(this, ws, msg.data);
        break;
      case Commands.PLAY_KARAOKE_TRACK:
        await karaokeHandler.playKaraokeTrack(this, ws, msg.data);
        break;
      case Commands.RESTART_SONG:
        await karaokeHandler.restartSong(this, ws);
        break;
      case Commands.SET_LYRICS:
        await this.setLyrics(ws, msg.data);
        break;
      case Commands.TOGGLE_AUTO_ADVANCE:
        await karaokeHandler.toggleAutoAdvance(this, ws);
        break;
      case Commands.AUTO_SYNC_STATE_CHANGED:
        // This message comes from the player when it disables auto-sync internally.
        // We need to broadcast this to the user's UI(s).
        const playerInstance = this.videoPlayers[ws.i];
        if (playerInstance) {
          playerInstance.sockets.forEach(socket => {
            // Send only to the same user's in-world socket (for the playlist panel)
            if (socket.u!.id === ws.u!.id && socket.type === 'space') {
              this.send(socket, Commands.AUTO_SYNC_STATE_CHANGED, msg.data);
            }
          });
        }
        break;
      case Commands.HOST_SKIP_BACK:
        await hostHandler.hostSkip(this, ws, false);
        break;
      case Commands.HOST_SKIP_FORWARD:
        await hostHandler.hostSkip(this, ws, true);
        break;
      case Commands.LOCAL_SKIP_BACK:
        this.localSkip(ws, false);
        break;
      case Commands.LOCAL_SKIP_FORWARD:
        this.localSkip(ws, true);
        break;
      case Commands.SET_INSTANCE_MODE:
        await this.requestInstanceMode(ws, msg);
        break;
      case Commands.VIDEO_UNAVAILABLE:
        await this.handleVideoUnavailable(msg.data, ws);
        break;
      case Commands.REPLACE_VIDEO:
        await this.handleReplaceVideo(msg.data, ws);
        break;
      case Commands.MEDIA_DURATION:
        await this.setMediaDuration(ws, msg.data);
        break;
      case Commands.LIVE_POSITION:
        await this.setLivePosition(ws, msg.data);
        break;
      case Commands.TRACK_READY:
        this.trackReady(ws, msg.data);
        break;
    }
  }
  /**
   * Standardizes incoming video data into a consistent internal video object.
   *
   * @param {Object} videoData - Raw video metadata from scraper or playlist fetcher.
   * @param {Object} userObject - User identity object who queued the item.
   * @param {'ytfps'|'scraper'} source - Source parser type.
   * @param {boolean} [isYoutubeWebsite=false] - Origin flag.
   * @returns {Object} Standardized internal video item.
   * @private
   */
  _createVideoObject(
    videoData: RawVideoDataInput,
    userObject: PlayerUser | null | undefined,
    source: string,
    isYoutubeWebsite = false
  ): RoomVideoItem {
    // A length in ms: a number (or numeric text), or { milis }. Anything else (a client can send
    // anything) is 0, an unknown length.
    const ms = (d: unknown): number => {
      const raw = (typeof d === 'object' && d !== null) ? (d as { milis?: unknown }).milis : d;
      const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    // Its lyrics as they were last corrected (see setLyrics).
    const fixed = this.lyricsMemory.get(videoData.link || videoData.url);
    // Standardizes video objects from different sources (ytfps, scraper)
    if (source === 'ytfps') {
      return {
        title: videoData.title as string | undefined,
        thumbnail: videoData.thumbnail_url,
        duration: ms(videoData.milis_length),
        link: videoData.url!,
        votes: 0,
        user: userObject,
        is_youtube_website: isYoutubeWebsite,
        ...(fixed ? { lyrics: fixed } : {})
      };
    }
    // Default to 'scraper' source
    return {
      title: videoData.title as string | undefined,
      thumbnail: videoData.thumbnail,
      duration: ms(videoData.duration),
      link: videoData.link!,
      votes: 0,
      user: userObject,
      is_youtube_website: isYoutubeWebsite,
      // Streaming now: the screens play it from the live point, not the room's time (see player.js).
      ...(videoData.live === true ? { live: true } : fixed ? { lyrics: fixed } : {})
    };
  }

  /**
   * Checks whether a video link is already in the player playlist.
   * Compares 11-char YouTube IDs for YouTube links or direct URLs for others.
   *
   * @param {Object} player - Room player instance.
   * @param {string} videoLink - URL to check.
   * @returns {boolean} True if video is already present in the playlist.
   * @private
   */
  _isDuplicateVideo(player: { playlist: VideoItem[] }, videoLink?: string): boolean {
    const newVideoId = this.getYoutubeId(videoLink as string);
    // Other links (Twitch, Vimeo, files) are the same video when the link is the same.
    if (!newVideoId) return !!videoLink && player.playlist.some(v => v.link === videoLink);
    return player.playlist.some(existingVideo => this.getYoutubeId(existingVideo.link) === newVideoId);
  }

  /**
   * Extracts a YouTube playlist ID from a URL or raw ID string.
   *
   * @param {string} urlOrId - Full URL or bare playlist ID.
   * @returns {string|null} The playlist ID starting with 'PL', or null if invalid.
   * @private
   */
  _getPlaylistId(urlOrId: string | null | undefined): string | null {
    if (!urlOrId) {
      return null;
    }
    // First, check if the input is just a valid playlist ID.
    if (urlOrId.startsWith('PL') && !urlOrId.includes('/') && !urlOrId.includes('?')) {
      return urlOrId;
    }

    // If it's a URL, try to extract the 'list' parameter.
    const regex = /[?&]list=([^#&?]+)/;
    const match = urlOrId.match(regex);

    if (match && match[1] && match[1].startsWith('PL')) {
      return match[1];
    }

    return null;
  }

  /**
   * Relays a skip command from a client UI to that user's specific local player instance.
   *
   * @param {Object} ws - UI WebSocket.
   * @param {boolean} isForward - True to skip forward, false for back.
   * @returns {void}
   */
  localSkip(ws: AppSocket, isForward: boolean): void {
    // This function relays a skip command from a UI to that user's specific player instance.
    const command = isForward ? Commands.SKIP_FORWARD : Commands.SKIP_BACK;
    this.userScreens(ws).forEach(screen => this.send(screen, command));
  }

  /**
   * The sockets that play a user's screen: their browser page (user_video, see
   * setUserVideoPlayer) while it's open, or else their space pages, which run the world's video
   * player while it takes the browser page's place (core.js passes these on to it). A browser
   * page that comes back registers again, and is the user's player once more.
   * @param {Object} ws - A socket of the user's (their in-world connection).
   * @returns {Object[]}
   */
  userScreens(ws: AppSocket): AppSocket[] {
    if (ws.user_video && ws.user_video.readyState === 1) return [ws.user_video];
    const player = this.videoPlayers[ws.i];
    if (!player || !ws.u || ws.u.id == null) return [];
    return player.sockets.filter(s => s.type === 'space' && s.u && s.u.id === ws.u!.id && s.readyState === 1);
  }

  /**
   * Updates auto-sync preferences on the user's connected video player socket.
   *
   * @param {boolean} autoSync - New auto-sync status.
   * @param {Object} ws - Client WebSocket.
   * @returns {void}
   */
  setAutoSync(autoSync: unknown, ws: AppSocket): void {
    this.userScreens(ws).forEach(screen => this.send(screen, Commands.AUTO_SYNC, autoSync));
  }

  /**
   * Relays browser click coordinates to non-video sockets of the same user.
   *
   * @param {Object} click - Click coordinate payload.
   * @param {Object} video_ws - Video player WebSocket.
   * @returns {void}
   */
  sendBrowserClick(click: unknown, video_ws: AppSocket): void {
    if (this.videoPlayers[video_ws.i]) {
      this.videoPlayers[video_ws.i].sockets.forEach(ws => {
        if (video_ws.u!.id === ws.u!.id && !ws.is_video_player) {
          this.send(ws, Commands.CLICK_BROWSER, click);
        }
      });
    }
  }

  /**
   * Finds and associates a newly connected user's video player socket.
   *
   * @param {Object} new_ws - Newly connected UI socket.
   * @returns {void}
   */
  getUserVideoPlayer(new_ws: AppSocket): void {
    if (this.videoPlayers[new_ws.i]) {
      this.videoPlayers[new_ws.i].sockets.forEach(ws => {
        if (ws.is_video_player) {
          this.setUserVideoPlayer(new_ws.u, ws);
        }
      });
    }
  }

  /**
   * Stores the video player socket reference on all UI sockets matching the user.
   *
   * @param {Object} data - User identity data.
   * @param {Object} user_video - Player WebSocket instance.
   * @returns {void}
   */
  setUserVideoPlayer(data: unknown, user_video: AppSocket): void {
    if (this.videoPlayers[user_video.i]) {
      this.videoPlayers[user_video.i].sockets.forEach(ws => {
        if (ws.u && ws.u.id === user_video.u!.id) {
          ws.user_video = user_video;
        }
      });
    }
  }

  /**
   * Recalculates playlist ordering based on votes in the specified instance.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @returns {void}
   */
  updateVotes(instanceId: string): void {
    // This is now a proxy to the real logic inside the playlist handler.
    playlistHandler.updateVotes(this, instanceId);
  }

  /**
   * Clears the current instance's playlist array and resets track indices.
   *
   * @param {Object} ws - Client WebSocket.
   * @returns {void}
   */
  resetPlaylist(ws: AppSocket): void {
    this.videoPlayers[ws.i].playlist.length = 0;
    this.videoPlayers[ws.i].currentTrack = 0;
    this.videoPlayers[ws.i].currentTime = 0;
    // Adds asked for before this (still waiting their turn) don't go into the new playlist.
    this.videoPlayers[ws.i].gen = (this.videoPlayers[ws.i].gen || 0) + 1;
  }

  /**
   * Populates the duration of non-YouTube media once first reported by a player.
   * Broadcasts updated duration to all clients and persists state.
   *
   * @param {Object} ws - Client WebSocket reporting the duration.
   * @param {Object} data - Payload containing media link and duration.
   * @param {string} data.link - Media link.
   * @param {number} data.duration - Reported duration in seconds.
   * @returns {Promise<void>}
   */
  async setMediaDuration(ws: AppSocket, data: unknown): Promise<void> {
    const player = this.videoPlayers[ws.i];
    const req = data as MediaDurationData | null | undefined;
    const seconds = req && Number(req.duration);
    if (!player || !req || typeof req.link !== 'string' || !(seconds! > 0 && seconds! < 24 * 3600)) return;
    // Only a screen, for the track it's playing (as it reports it, see player.js reportMediaDuration):
    // the length ends the track for everyone. That's the browser's screen, or for a file the world's
    // own video player, whose report comes over the space page's socket (native-video.js reportDuration).
    const playing = player.playlist[player.currentTrack];
    const native = ws.type === 'space' && req.native === true;
    if (!(ws.type === 'player' || native) || !playing || playing.link !== req.link) return;
    // From the browser, under a second is a player that hadn't loaded it yet, not a length: the track
    // would end at once. The world's player has none until Unity knows the file's, so a short clip's is real.
    if (!native && seconds! < MIN_MEDIA_DURATION_S) return;
    // A YouTube video's length normally comes with it from YouTube. One looked up while YouTube
    // refused the server (oEmbed has no lengths) gets it from the screen, so it ends. A live
    // video has none, and plays until someone moves on.
    let changed = false;
    const current = player.playlist[player.currentTrack];
    const currentWasUnknown = !!current && current.link === req.link && !current.duration && !current.live;
    player.playlist.forEach(v => {
      if (v.link === req.link && !v.duration && !v.live) { v.duration = Math.round(seconds! * 1000); changed = true; }
    });
    if (!changed) return;
    // The track's time ran on while its length wasn't known (in an empty room, say), so it may be
    // far past its end. It ended at its length, not then: the next track starts from its beginning,
    // instead of the ticker spending the extra time on a run of tracks, each skipped seconds in as
    // its own length comes in.
    if (currentWasUnknown) {
      const length = current.duration! / 1000;
      const now = new Date().getTime() / 1000;
      const elapsed = player.paused ? player.currentTime : now - player.lastStartTime;
      if (elapsed > length) {
        player.currentTime = length;
        if (!player.paused) player.lastStartTime = now - length;
      }
    }
    player.sockets.forEach(socket => {
      this.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
    });
    await this.savePlayerState(ws.i);
  }
  /**
   * A snippet's playlist-reset-after, in milliseconds: hours by default, or a number with m, h or
   * d after it ("90m", "12h", "1d"). Null when it's empty, 0 or can't be read: the room is then
   * kept as long as the server keeps any (ROOM_KEEP_DAYS). It can't be more than that, nor less
   * than RESET_AFTER_MIN_MS.
   * @param {*} value
   * @returns {number|null}
   */
  static resetAfterMs(value: unknown): number | null {
    if (value === undefined || value === null) return null;
    const m = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?|\.\d+)\s*(m|min|mins|minutes?|h|hrs?|hours?|d|days?)?$/);
    if (!m) return null;
    const unit = (m[2] || 'h')[0];
    const ms = Number(m[1]) * (unit === 'm' ? 60e3 : unit === 'd' ? 864e5 : 36e5);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return Math.min(ROOM_KEEP_MS, Math.max(RESET_AFTER_MIN_MS, ms));
  }

  /**
   * A snippet's ready-delay: seconds from 0 (no wait) to READY_DELAY_MAX_S, or null when it
   * doesn't say (an older page), so the room keeps what it has.
   * @param {*} value
   * @returns {number|null}
   */
  static readyDelay(value: unknown): number | null {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(READY_DELAY_MAX_S, Math.max(0, n)) : null;
  }

  /**
   * Holds a new playlist track at its start until the room's screens have loaded it, for at most
   * the room's ready-delay. Without this the clock starts at once and a slow screen (a Quest)
   * plays from 0:00 seconds after the others, then jumps ahead to catch up.
   *
   * Call it right after making a track current at 0:00, before sending TRACK_CHANGED with
   * newCurrentTime: the track's start is put ready-delay seconds ahead, which every screen already
   * waits at 0:00 for (as for karaoke's countdown). Each screen says when it has loaded the track
   * (TRACK_READY); once all have, it starts at once (READY_START). A screen that never says only
   * holds the room for the delay, and then catches up as before.
   *
   * The room waits for each viewer, not each page: a viewer's screen is a browser page (a
   * "player" socket) or the world's own video player, which reports over their space page's
   * socket (TRACK_READY with native: true), so a viewer counts while either socket is here. The
   * browser page goes as the world's player takes its place, so counting pages would stop
   * waiting for exactly the screens that load slowest.
   *
   * Karaoke waits too, for up to its ready-delay, then counts down (`minWait`) from when everyone
   * has loaded the song, or the wait is over, so every singer gets one full countdown. A paused track
   * waits for the host anyway, and a live video starts at its live point, so neither waits. Nor
   * does a room with no screen.
   * @param {Object} player - The room.
   * @param {number} [minWait] - Karaoke's countdown, in seconds: the song never starts sooner.
   */
  holdForReady(player: RoomPlayerState, minWait = 0): void {
    player.readyGate = null;
    // A track start, even of the same track again: the next tick takes a live one to its live
    // point (see tickAllInstances), and a seek made before it no longer counts.
    player.liveTrack = null;
    player.seekedTrack = null;
    if (player.paused || (player.isKaraoke && !(minWait > 0))) return;
    const track = player.playlist[player.currentTrack];
    // A live video starts at its live point, and a radio station is live too: neither waits.
    if (!track || track.live) return;
    const kind = MediaSources.detect(track.link || '');
    if (kind && kind.type === 'radio') return;
    const delay = player.readyDelay != null ? player.readyDelay : READY_DELAY_DEFAULT_S;
    const wait = Math.max(minWait, delay);
    const viewers = new Set(player.sockets.filter(App.isScreenSocket).map(App.viewerKey));
    if (!(delay > 0) || !viewers.size) return;
    const now = new Date().getTime() / 1000;
    // Karaoke's countdown comes after the wait, not inside it, so it never runs twice: everyone's
    // screen shows its numbers only in the last minWait seconds, which start once all have loaded
    // the song (see releaseIfReady), or when the wait for them is over.
    const total = minWait > 0 ? delay + minWait : wait;
    player.lastStartTime = now + total;
    player.currentTime = -total;
    player.readyGate = { link: track.link, start: player.lastStartTime, deadline: now + total - minWait, since: now, waiting: viewers, lead: minWait };
  }

  /** A socket that is, or speaks for, a viewer's screen: their browser page, or their space page (the world's video player). */
  static isScreenSocket(s: Pick<AppSocket, 'type' | 'u'>): boolean {
    return (s.type === 'player' || s.type === 'space') && !!s.u && s.u.id != null && s.u.id !== '';
  }

  /** The viewer a screen socket belongs to (see holdForReady). */
  static viewerKey(s: Pick<AppSocket, 'u'>): string {
    return String(s.u!.id);
  }

  /**
   * A screen has loaded the track the room is waiting on (see holdForReady). `start` is the start
   * time the screen was told for it: a report for an earlier start of the same track (a restarted
   * song) doesn't count for this wait. A screen that sends none (an older page) counts by link.
   * @param {Object} ws - The screen's WebSocket.
   * @param {{link: string, start?: number}} data
   */
  trackReady(ws: AppSocket, data: unknown): void {
    const player = this.videoPlayers[ws.i];
    const gate = player && player.readyGate;
    const req = data as TrackReadyData | null | undefined;
    if (!gate || !req || req.link !== gate.link || !App.isScreenSocket(ws)) return;
    if (req.start != null && Number(req.start) !== gate.start) return;
    // From a space page, only for the world's video player, which reports there.
    if (ws.type === 'space' && req.native !== true) return;
    gate.waiting.delete(App.viewerKey(ws));
    // Which of the viewer's sockets said so (see handleClose).
    (gate.acked = gate.acked || new Map()).set(App.viewerKey(ws), ws);
    this.releaseIfReady(ws.i);
  }

  /**
   * Starts the waiting track once no screen is still loading it. A wait that no longer applies
   * (another track, a seek, a pause, or its time is up) is dropped.
   * @param {string} instanceId
   */
  releaseIfReady(instanceId: string): void {
    const player = this.videoPlayers[instanceId];
    const gate = player && player.readyGate;
    if (!gate) return;
    const now = new Date().getTime() / 1000;
    const track = player.playlist[player.currentTrack];
    if (!track || track.link !== gate.link || player.paused || player.lastStartTime !== gate.start || now >= gate.deadline) {
      player.readyGate = null;
      return;
    }
    if (gate.waiting.size) return;
    player.readyGate = null;
    // Karaoke counts down in full from here (gate.lead), once everyone has the song: ready at 2 s
    // starts at 5 s, at 6 s starts at 9 s. Readiness counts until the wait's end (gate.deadline),
    // which is gate.lead before the start, so this is never later than the start it replaces.
    const start = now + (gate.lead > 0 ? gate.lead : READY_LEAD_S);
    if (start >= player.lastStartTime) return;
    player.lastStartTime = start;
    player.currentTime = now - start;
    console.log(`[READY] Every screen loaded "${track.title || track.link}" in ${(now - gate.since).toFixed(1)}s; starting it in ${(start - now).toFixed(1)}s for ${roomForLog(instanceId)}.`);
    player.sockets.forEach(socket => {
      this.send(socket, Commands.READY_START, {
        link: track.link, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime
      });
    });
    // The saved start was the wait's end (see holdForReady), so a restart would be that far out.
    this.savePlayerState(instanceId).catch(e => console.error(`[READY] Could not save ${roomForLog(instanceId)}:`, e));
  }

  /**
   * Takes a screen's report of where a live video's live point is: YouTube's position in the
   * stream (seconds), read by a screen that opened it there. The first one sets `liveStart`, the
   * server time the stream's position was 0, so the live point is always now - liveStart; and
   * the room's time becomes that position, so seeks, skips and the progress bar are in the
   * stream's own time, the same on every screen. Later reports are ignored.
   * A track without a length that a screen finds live (a link oEmbed answered for) becomes live.
   *
   * @param {Object} ws - The reporting screen's WebSocket.
   * @param {{link: string, position: number}} data
   * @returns {Promise<void>}
   */
  async setLivePosition(ws: AppSocket, data: unknown): Promise<void> {
    const player = this.videoPlayers[ws.i];
    const req = data as LivePositionData | null | undefined;
    const position = req && Number(req.position);
    // A 24/7 stream can be months in: YouTube put one at 86 days. 10 years only keeps out nonsense.
    if (!player || !req || typeof req.link !== 'string' || !(position! > 0 && position! < 10 * 365 * 24 * 3600)) return;
    // It sets the room's time for everyone, so only a screen of someone not blocked reports it
    // (YouTube saying the video is live says nothing about the position). The blacklist drops a
    // blocked person's report already; this is in case it's let through.
    if (ws.type !== 'player' || !ws.u || this.blacklist.has(ws.u.id)) return;
    const track = player.playlist[player.currentTrack];
    if (!track || track.link !== req.link || !this.getYoutubeId(track.link) || track.duration || track.liveStart) return;
    // The position is YouTube's as the report came: the time is taken before YouTube is asked,
    // as is the room's time then, which that position is (to move the room's time into the stream's).
    const now = new Date().getTime() / 1000;
    const roomAt = player.paused ? (player.currentTime || 0) : now - player.lastStartTime;
    // A screen's say-so doesn't make a track live: YouTube is asked. A no (or no answer) is asked
    // again on a later report, LIVE_CHECK_GAP_S apart and LIVE_CHECK_TRIES times in all.
    if (!track.live) {
      // Kept beside the track, not on it, as tracks are sent to the clients.
      if (!this.liveChecks) this.liveChecks = new WeakMap();
      let check = this.liveChecks.get(track);
      if (!check || (check.done && !check.live && check.tries < LIVE_CHECK_TRIES && now - check.at >= LIVE_CHECK_GAP_S)) {
        const c: LiveCheckState = check = { tries: (check ? check.tries : 0) + 1, at: now, done: false, live: false };
        c.result = videoById(this.getYoutubeId(track.link) as string).then(v => Boolean(v && (v as { live?: unknown }).live === true), () => false)
          .then(live => { c.done = true; c.live = !!live; return c.live; });
        this.liveChecks.set(track, c);
      }
      const live = await check.result;
      if (!live) {
        console.log(`[LIVE] ${track.link} was reported live, but YouTube doesn't say it is (check ${check.tries} of ${LIVE_CHECK_TRIES}).`);
        return;
      }
      if (player.playlist[player.currentTrack] !== track || track.liveStart) return; // changed meanwhile
    }
    track.live = true;
    track.liveStart = now - position!;
    player.liveTrack = track; // already at the live point (see tickAllInstances)
    player.readyGate = null; // the room goes to the live point, not to a start everyone waits for
    // The room's time moves into the stream's: by as much as the report's position is from the
    // room's time when the report came. Untouched since, that puts it at the live point plus the
    // time YouTube took to answer. A seek or skip by the host meanwhile, or a pause (which stays
    // paused, so a resume goes on from there and not from near the stream's start), moves with it
    // and isn't undone. Never past the live point.
    const later = new Date().getTime() / 1000;
    const roomNow = player.paused ? (player.currentTime || 0) : later - player.lastStartTime;
    player.currentTime = Math.min(later - track.liveStart, Math.max(0, roomNow + position! - roomAt));
    player.lastStartTime = later - player.currentTime;
    player.sockets.forEach(socket => {
      this.send(socket, Commands.LIVE_POSITION, {
        link: track.link, liveStart: track.liveStart, paused: !!player.paused,
        newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime
      });
    });
    await this.savePlayerState(ws.i);
  }

  /**
   * Moves the playing song's lyrics, or takes other ones when they're another song's, for
   * everyone in the room (see Commands.SET_LYRICS). In karaoke only the singer can, as they hear
   * how the words fit and a change by anyone else would throw them off; otherwise the host can.
   * The result is kept for the next time the video is played (see lyrics-memory.js).
   *
   * @param {Object} ws - The client asking.
   * @param {Object} data - { link } and one of { shift }, { next }, { id }, { reset } or { list }.
   * @returns {Promise<void>}
   */
  async setLyrics(ws: AppSocket, data: unknown): Promise<void> {
    const player = this.videoPlayers[ws.i];
    const ask = (data || {}) as { link?: unknown; shift?: unknown; next?: unknown; id?: unknown; reset?: unknown; list?: unknown };
    const current = () => player && player.playlist[player.currentTrack];
    const track = current();
    if (!player || !track || !ws.u || !ws.u.id || track.link !== ask.link) return;
    const singer = () => (player.isKaraoke && track.user && track.user.id) || null;
    const allowed = (): boolean => (singer() || player.host.id) === ws.u!.id;
    if (!allowed()) {
      this.send(ws, Commands.ERROR, { message: singer() ? 'Only the singer can change the lyrics.' : 'Only the host can change the lyrics.' });
      return;
    }
    const now = track.lyrics || {};
    const shift = Number(ask.shift);
    if (ask.reset === true) track.lyrics = {};
    else if (ask.list === true) {
      let list: LyricsOption[] = [];
      let error = '';
      try {
        list = (await lyrics.options(track.title || '', track.duration || 0)).map(m => ({
          id: m.id, track: m.track.slice(0, 120), artist: m.artist.slice(0, 120), duration: Math.round(m.duration), first: m.lines[0][2].slice(0, 120), from: m.from
        }));
      } catch (e) {
        error = (e as Error).message;
      }
      this.send(ws, Commands.LYRICS_LIST, { link: track.link, list, ...(error ? { error } : {}) });
      return;
    } else if (ask.next === true || ask.id !== undefined) {
      try {
        const list = await lyrics.options(track.title || '', track.duration || 0);
        // Another song, or another host or mode, since it was asked.
        if (current() !== track || !allowed()) return;
        const picked = list.find(m => m.id === ask.id);
        if (ask.next !== true && !picked) {
          this.send(ws, Commands.ERROR, { message: "Those lyrics aren't there any more. Pick others." });
          return;
        }
        if (!picked && list.length < 2) {
          this.send(ws, Commands.ERROR, { message: list.length ? 'There are no other lyrics for this song.' : 'No timed lyrics were found for this song.' });
          return;
        }
        const at = Math.max(0, list.findIndex(m => m.id === now.id));
        track.lyrics = { id: (picked || list[(at + 1) % list.length]).id };
      } catch (error) {
        this.send(ws, Commands.ERROR, { message: (error as Error).message });
        return;
      }
    } else if (Number.isFinite(shift) && Math.abs(shift) <= 60) {
      const offset = Math.round(((track.lyrics && track.lyrics.offset || 0) + shift) * 100) / 100;
      track.lyrics = { ...track.lyrics, offset: Math.max(-120, Math.min(120, offset)) };
    } else return;
    player.sockets.forEach(socket => this.send(socket, Commands.LYRICS_CHANGED, { link: track.link, lyrics: track.lyrics }));
    const set = track.lyrics;
    this.lyricsMemory.settle(ws.i, track.link, set, () => this.videoPlayers[ws.i] === player && current() === track && track.lyrics === set);
    await this.savePlayerState(ws.i);
  }

  /**
   * Searches YouTube or the Internet Archive, or looks up a pasted media link.
   * Transmits `SEARCH_RESULTS` back to the requesting WebSocket client.
   *
   * The SEARCH message's data is either a plain string (a YouTube search or a link) or
   * `{ term: string, source: 'youtube' | 'archive' | 'tubi' | 'nasa' | 'eso' | 'esodome' | 'shoutcast' | 'radiobrowser' | 'somafm' | 'internetradio' | 'screen' | 'beatsaver' | 'archiveaudio' | 'audius' | 'mixcloud', searchId?: string|number }`;
   * 'screen' takes a screen.sdq.st room code (or its link) and gives that room's screen share.
   * 'archive' searches the Internet Archive's public-domain movies and TV, 'tubi' the titles in Tubi's
   * categories, 'nasa' NASA+ (see server/streaming.js), 'eso' ESO's videos and 'esodome' its fulldome ones (server/eso.js),
   * 'beatsaver' the songs of BeatSaver's maps (server/beatsaver.js), 'archiveaudio' the Internet Archive's sound,
   * 'audius' and 'mixcloud' those sites (server/music.js),
   * and 'shoutcast', 'radiobrowser', 'somafm' and 'internetradio' radio stations in Shoutcast's, Radio Browser's and internet-radio.com's directories and SomaFM's channels (server/radio.js). A pasted link is looked up whichever source
   * is picked. A `searchId` comes back on the SEARCH_RESULTS reply (and on the search's ERROR), so
   * a client can tell which of its searches a reply answers. Every search gets one SEARCH_RESULTS.
   *
   * @param {string|{term: string, source?: string, searchId?: string|number}} data - Search text or link, optionally with a source and ID.
   * @param {Object} ws - Client WebSocket requesting the search.
   * @returns {Promise<void>}
   */
  async search(data: unknown, ws: AppSocket): Promise<void> {
    const isObject = Boolean(data && typeof data === 'object');
    const queryObj = isObject ? (data as SearchQueryObject) : null;
    const raw = String((queryObj ? queryObj.term : data) || '').trim();
    let term = raw.slice(0, 500);
    const source = queryObj && typeof queryObj.source === 'string'
      && ['archive', 'tubi', 'nasa', 'eso', 'esodome', 'shoutcast', 'radiobrowser', 'somafm', 'internetradio', 'screen', 'beatsaver', 'archiveaudio', 'audius', 'mixcloud', 'hayasaka'].includes(queryObj.source)
      ? queryObj.source : 'youtube';
    // A screen share's room code is its watch link; a pasted link (watch or publish) is used as it is.
    if (source === 'screen' && term && !/^(https?:\/\/|www\.)/i.test(term)) {
      term = `https://screen.sdq.st:8443/?room=${encodeURIComponent(term.slice(0, 100))}`;
    }
    const rawId = queryObj ? queryObj.searchId : undefined;
    const tag = (typeof rawId === 'number' && Number.isFinite(rawId)) || (typeof rawId === 'string' && rawId.length <= 64)
      ? { searchId: rawId } : undefined;
    // Titles for adults (Tubi's R and TV-MA, the Archive's adult films) are left out where the
    // world doesn't allow them (see media.filterMature).
    // `hidden` says how many were left out, for the panel's note under the results.
    const results = (videos: ReadonlyArray<object | null | undefined>): void => {
      const { items, skipped } = media.filterMature(ws, videos as ReadonlyArray<Record<string, unknown> | null | undefined>);
      this.send(ws, Commands.SEARCH_RESULTS, items, Object.assign({}, tag, skipped ? { hidden: skipped } : {}));
    };
    const fail = (message: string): void => {
      results([]);
      this.send(ws, Commands.ERROR, { message }, tag);
    };
    if (!term) {
      results([]);
      return;
    }
    // A link is never cut short: one longer than a search can be isn't looked up.
    if (/^(https?:\/\/|www\.)/i.test(raw) && raw.length > 500) { fail('That link is too long.'); return; }
    // Twitch, Vimeo, Internet Archive and direct video/stream links become results, as a YouTube
    // link does. An Archive link lists each video in its item.
    const detected = media.detect(term);
    if (detected && detected.type !== 'youtube') {
      if (!media.allowedFor(ws, term)) {
        fail(media.UNTRUSTED_MESSAGE);
        return;
      }
      try {
        // One that needs a rating and came without one (an Archive file whose item couldn't be
        // read) counts as for adults here; whether it plays is checked on its own (media.js).
        const found: object[] = (await media.resolveMediaLinks(term)).map(v => (v && typeof v.mature !== 'boolean'
          && MediaSources.needsRating(media.detect(v.link || '')) ? { ...v, mature: true } : v));
        // A link to a title for adults says why it has no results (the reply still counts what was hidden).
        results(found);
        if (found.length && !media.filterMature(ws, found as ReadonlyArray<Record<string, unknown>>).items.length) this.send(ws, Commands.ERROR, { message: media.matureMessage(term) }, tag);
      } catch (error) {
        fail((error as Error).message);
      }
      return;
    }
    // A bare 11-character word is a video ID only for YouTube; another source's search for it searches.
    const videoId = source !== 'youtube' && !/^(https?:\/\/|www\.)/i.test(term) ? false : this.getYoutubeId(term);

    if (videoId) {
      // It's a URL, fetch the single video details. A failure still gets an (empty) results reply.
      try {
        const videoDetails = await videoById(videoId);
        // The client expects an array of videos.
        results(videoDetails ? [videoDetails] : []);
      } catch (error) {
        // The error message from the scraper is user-friendly enough to send to the client.
        console.error(`Error fetching video by URL (${JSON.stringify(term)}):`, (error as Error).message);
        fail((error as Error).message);
      }
      return;
    }
    // Check if it looks like a URL but didn't match getYoutubeId.
    // If it starts with http://, https://, or www., we should return an error
    // or empty results, rather than searching YouTube for the URL string.
    if (/^(https?:\/\/|www\.)/i.test(term)) {
      // A radio station's playlist or stream, found by what the link sends.
      const station = /^https?:\/\//i.test(term) ? await media.sniffRadio(term) : null;
      if (station) {
        if (media.allowedFor(ws, station.link)) results([station]);
        else fail(media.UNTRUSTED_MESSAGE);
        return;
      }
      fail("I can't play that link. Try YouTube, Twitch, Vimeo, Internet Archive, Library of Congress, a radio station (.pls, .m3u, Shoutcast), or a direct video link (.mp4, .m3u8, .mpd, VRCDN .live.ts).");
      return;
    }

    const started = Date.now();
    if (source === 'tubi' || source === 'nasa') {
      const name = source === 'tubi' ? 'Tubi' : 'NASA+';
      try {
        const videos = source === 'tubi' ? await streaming.searchTubi(term) : await streaming.searchNasa(term);
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
        results(videos);
      } catch (error) {
        console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, (error as Error).message);
        fail(`${name} search failed. Try again in a moment.`);
      }
      return;
    }
    const radioSearches: Record<string, [string, (q: string) => Promise<object[]>]> = {
      shoutcast: ['Shoutcast', radio.searchShoutcast],
      radiobrowser: ['Radio Browser', radio.searchRadioBrowser],
      somafm: ['SomaFM', radio.searchSomaFM],
      internetradio: ['internet-radio.com', radio.searchInternetRadio]
    };
    if (radioSearches[source]) {
      const [name, searchFn] = radioSearches[source];
      try {
        const stations = await searchFn(term);
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${stations.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
        results(stations);
      } catch (error) {
        console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, (error as Error).message);
        fail(`${name} search failed. Try again in a moment.`);
      }
      return;
    }
    if (source === 'archiveaudio' || source === 'audius' || source === 'mixcloud' || source === 'hayasaka') {
      const name = { archiveaudio: 'Internet Archive', audius: 'Audius', mixcloud: 'Mixcloud', hayasaka: 'Hayasaka' }[source];
      try {
        const songs = source === 'archiveaudio' ? await archive.searchAudio(term) : await music.search(source, term);
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${songs.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
        results(songs);
      } catch (error) {
        console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, (error as Error).message);
        fail(`${name} search failed. Try again in a moment.`);
      }
      return;
    }
    if (source === 'beatsaver') {
      try {
        const songs = await beatsaver.search(term);
        console.log(`[SEARCH] beatsaver ${JSON.stringify(term)}: ${songs.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
        results(songs);
      } catch (error) {
        console.error(`Error searching BeatSaver for ${JSON.stringify(term)}:`, (error as Error).message);
        fail('BeatSaver search failed. Try again in a moment.');
      }
      return;
    }
    if (source === 'eso' || source === 'esodome') {
      try {
        const videos = await eso.search(term, source === 'esodome');
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
        results(videos);
      } catch (error) {
        console.error(`Error searching ESO for ${JSON.stringify(term)}:`, (error as Error).message);
        fail('ESO search failed. Try again in a moment.');
      }
      return;
    }
    if (source === 'archive') {
      try {
        const videos = await archive.search(term);
        // JSON-encode the user's text so newlines in it can't start a fake log line.
        console.log(`[SEARCH] archive ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
        results(videos);
      } catch (error) {
        console.error(`Error searching the Internet Archive for ${JSON.stringify(term)}:`, (error as Error).message);
        fail("Internet Archive search failed. Try again in a moment.");
      }
      return;
    }

    // It's a search term, perform a regular search
    const { videos, via } = await searchVideos(term);
    // JSON-encode the user's text so newlines in it can't start a fake log line.
    console.log(`[SEARCH] ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms via ${via} (socket type: ${ws.type || 'N/A'}).`);
    results(videos);
  }
  /**
   * Guards an action, executing callback only if client is the host or if instance is unlocked.
   *
   * @param {Object} ws - Client WebSocket attempting the action.
   * @param {Function} callback - Action to run if permitted.
   * @param {boolean} [locked] - Optional override for lock check.
   * @param {boolean} [inKaraoke] - Also let anyone do it in karaoke mode while unlocked.
   * @returns {void}
   */
  onlyIfHost(ws: AppSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke = false): Promise<void> | undefined {
    if (ws.u && ws.u.id && ws.i) {
      const player = this.videoPlayers[ws.i];
      // Unlocked, anyone may do what the caller opens this way (adding videos, saved lists).
      // Playback and playlist changes don't pass a lock, so they stay the host's. In karaoke an
      // unlocked action stays the host's too unless the caller says otherwise, so nobody can stop,
      // seek, restart or remove someone's song.
      const open = locked === false && (!player || !player.isKaraoke || inKaraoke);
      if (player && (player.host.id === ws.u.id || open)) {
        // The callbacks are async and nothing waits for them, so an error in one is caught and
        // logged here: an unhandled rejection would stop the whole server, not just this action.
        const failed = (err: unknown): void => {
          console.error(`[ERROR] Action by ${App.who(ws.u)} in ${roomForLog(ws.i)} failed:`, err);
          try { this.send(ws, Commands.ERROR, { message: "That didn't work. Try again." }); } catch (e) { /* socket gone */ }
        };
        // The action's promise, for a caller that waits for it (nothing when it isn't allowed).
        try {
          return Promise.resolve(callback()).catch(failed);
        } catch (err) {
          failed(err);
        }
      } else {
        this.send(ws, Commands.ERROR);
      }
    }
  }
  /**
   * Main server ticker running every 1000ms across all active room instances.
   * Advances track time, triggers periodic sync broadcasts, and advances or loops tracks when finished.
   *
   * @returns {Promise<void>}
   */
  async tickAllInstances(): Promise<void> {
    for (const instanceId in this.videoPlayers) {
      const player = this.videoPlayers[instanceId];

      // --- Logic from the old per-instance `tick` ---
      if (player.playlist.length) {
        const now = new Date().getTime() / 1000;

        if (!player.paused) {
          player.currentTime = now - player.lastStartTime;
        }
        if (player.readyGate) this.releaseIfReady(instanceId); // drops a wait that's over

        // A live video whose live point is known, just made the current track (Previous, a loop,
        // a pick from the list), starts at the live point, not at its stream's start.
        const track = player.playlist[player.currentTrack];
        // Not the first tick of a room just loaded, whose saved time is already right, nor a track
        // the host has seeked in since it was made current (see hostHandler's seekedTrack).
        // A start of the same track again clears liveTrack (see holdForReady), so it counts too.
        if (track !== player.liveTrack) {
          const changed = player.liveTrack !== undefined;
          const seeked = player.seekedTrack === track;
          player.liveTrack = track; // not saved (see _performSave), nor is seekedTrack
          player.seekedTrack = null;
          if (changed && !seeked && track && track.live && track.liveStart && !player.paused) {
            player.lastStartTime = track.liveStart;
            player.currentTime = now - track.liveStart;
            player.sockets.forEach(socket => {
              this.send(socket, Commands.LIVE_POSITION, {
                link: track.link, liveStart: track.liveStart, paused: false,
                newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime
              });
            });
          }
        }

        // --- Periodic Time Synchronization ---
        // To prevent client drift over time, the server periodically sends an authoritative
        // SYNC_TIME command to all connected video player clients.
        const SYNC_INTERVAL_SECONDS = 15;
        if (!player.lastSyncTime || (now - player.lastSyncTime > SYNC_INTERVAL_SECONDS)) {
          player.lastSyncTime = now;
          player.sockets.forEach(socket => {
            // We only need to sync the actual video player elements, not the UIs.
            if (socket.type === "player") {
              this.syncWsTime(socket, instanceId);
            }
          });
        }

        // Use a while loop to correctly handle advancing multiple tracks after a long sleep/downtime.
        while (!player.paused) {
          if (!player.playlist.length) break;

          const current = player.playlist[player.currentTrack];
          const trackDuration = (current ? current.duration || 0 : 0) / 1000;

          if (current && trackDuration > 0 && player.currentTime > trackDuration) {
            // A track has finished.
            if (player.isKaraoke) {
              // In a karaoke context, a song ending means we either stop or auto-advance.
              if (player.autoAdvance && player.singers.some(karaokeHandler.isApproved)) {
                await karaokeHandler.playNextKaraokeSong(this, instanceId);
              } else {
                // If auto-advance is off, or the singer list is empty, stop the player.
                await hostHandler.internalStop(this, instanceId);
              }
              break; // Exit the while loop for this instance.
            } else {
              if (player.canVote) {
                // --- Voting Mode: Track Advancement ---
                // First, remove the song that just finished from the playlist.
                const finishedTrackIndex = player.currentTrack;
                player.playlist.splice(finishedTrackIndex, 1);

                // After removing the finished song, check if the playlist is empty.
                if (player.playlist.length === 0) {
                  // No more songs, stop the player.
                  await hostHandler.internalStop(this, instanceId);
                } else {
                  // The playlist is assumed to be sorted by votes already.
                  // The next song to play is now at the top of the list.
                  player.currentTrack = 0;
                  player.lastStartTime = new Date().getTime() / 1000;
                  player.currentTime = 0; // Reset for the new track.
                  this.holdForReady(player);

                  // Broadcast the change to all clients, including the updated playlist.
                  player.sockets.forEach(socket => {
                    this.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
                  });
                  await this.savePlayerState(instanceId);
                }
              } else {
                // --- Regular Playlist: Track Advancement ---
                player.currentTime -= trackDuration;
                player.lastStartTime += trackDuration;
                player.currentTrack = (player.currentTrack + 1) % player.playlist.length;
                this.resetBrowserIfNeedBe(player, player.currentTrack);
                // Just now, not tracks run through while the server was asleep: it waits for the screens.
                if (player.currentTime < 1) this.holdForReady(player);
                player.sockets.forEach(socket => {
                  this.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
                });
                await this.savePlayerState(instanceId);
              }
            }
          } else {
            // Current time is within the track's duration, so we can exit the loop.
            break;
          }
        }
      } else {
        player.currentTime = player.currentTrack = 0;
      }
      this.tickNowPlaying(player);
    }
  }

  /**
   * A radio station's song, for the stations that say (see radio.nowPlaying): looked up every
   * NOW_PLAYING_POLL_S (or when the song ends, where the station says) while a room with someone
   * in it plays a station, and sent to everyone in it
   * (each socket once per song, so one that joins gets it on the next tick). Nothing waits for the
   * lookup, and one room's is never running twice.
   * @param {Object} player - Room player instance.
   */
  tickNowPlaying(player: RoomPlayerState): void {
    const track = player.playlist.length ? player.playlist[player.currentTrack] : null;
    const link = track && radio.nowPlayingKind(track.link) && !(track.duration! > 0) ? track.link : '';
    if (!link || player.paused || !player.sockets.length) {
      // A song from before isn't sent once the station is no longer what plays.
      if (player.nowPlaying && player.nowPlaying.link !== link) player.nowPlaying = null;
      return;
    }
    const now = Date.now();
    if (!player.nowPlayingBusy && (!player.nowPlaying || player.nowPlaying.link !== link || now >= player.nowPlaying.next)) {
      player.nowPlayingBusy = true;
      radio.nowPlaying(link).catch(() => null).then(found => {
        player.nowPlayingBusy = false;
        const current = player.playlist[player.currentTrack];
        if (!current || current.link !== link) return;
        // A song whose end is known (Spoon Radio's) is looked up again just after it ends, though at
        // least NOW_PLAYING_MIN_S apart (a site that's late with the next one) and at most
        // NOW_PLAYING_MAX_S (a song cut short); any other every NOW_PLAYING_POLL_S.
        const at = Date.now();
        const next = found && found.endsAt! > 0
          ? Math.min(Math.max(found.endsAt! + 2000, at + NOW_PLAYING_MIN_S * 1000), at + NOW_PLAYING_MAX_S * 1000)
          : at + NOW_PLAYING_POLL_S * 1000;
        player.nowPlaying = { link, text: found && found.text || '', at, next };
      });
    }
    const np = player.nowPlaying;
    if (!np || np.link !== link) return;
    // Each play counts apart (a new start, even of the same station, gives a new lastStartTime): a
    // screen clears the song when the track changes, so it's sent again for the new play.
    const key = `${np.link}\n${player.lastStartTime}\n${np.text}`;
    player.sockets.forEach(socket => {
      if (socket.nowPlayingSent === key) return;
      // Nothing to say to a socket that never had a song: a station with none sends nothing.
      if (!np.text && !socket.nowPlayingSent) return;
      socket.nowPlayingSent = key;
      this.send(socket, Commands.NOW_PLAYING, { link: np.link, text: np.text, start: player.lastStartTime });
    });
  }
  /**
   * Signals connected 3D space clients to reset their embedded browser or load web pages.
   *
   * @param {Object} player - Room player instance.
   * @param {number} index - Active track index.
   * @returns {void}
   */
  resetBrowserIfNeedBe(player: RoomPlayerState, index: number): void {
    const users = [...new Set(player.sockets.map(ws => ws.u!.id))];
    users.forEach(uid => {
      const userSockets = player.sockets.filter(ws => ws.u!.id === uid);
      userSockets.forEach(socket => {
        if (socket.type === "space") {
          if (player.playlist[index].is_youtube_website) {
            this.send(socket, Commands.SET_BROWSER_URL, player.playlist[index]);
          } else {
            const videoPlayer = userSockets.filter(ws => ws.type === "player");
            if (!videoPlayer.length) {
              this.send(socket, Commands.RESET_BROWSER, {});
            }
          }
        }
      });
    });
  }
  /**
   * Handles notification that a video failed or is unavailable for a user.
   * Searches YouTube for alternatives and prompts the host to approve a replacement.
   *
   * @param {Object} data - Payload containing failed video link.
   * @param {string} data.link - Unavailable video link.
   * @param {Object} ws - Client WebSocket reporting unavailable video.
   * @returns {Promise<void>}
   */
  async handleVideoUnavailable(data: unknown, ws: AppSocket): Promise<void> {
    const player = this.videoPlayers[ws.i];
    if (!player) return;

    const req = data as VideoUnavailableData;
    const blockedVideo = player.playlist.find(v => v.link === req.link);
    if (!blockedVideo) return;

    console.log(`Video '${blockedVideo.title}' is unavailable for ${ws.u!.name}. Searching for alternative.`);

    // Search for a replacement using the title
    // Only YouTube videos have YouTube alternatives.
    if (!this.getYoutubeId(blockedVideo.link)) return;
    const { videos } = await searchVideos(blockedVideo.title);
    if (videos.length > 0) {
      // Find the first result that is not the same as the blocked video, or default to the first one.
      const alternative = videos.find(v => v.link !== blockedVideo.link) || videos[0];

      console.log(`Found alternative: '${alternative.title}'. Prompting host.`);

      // Find all of the host's sockets to send the prompt to.
      const hostSockets = player.sockets.filter(s => s.u!.id === player.host.id);

      if (hostSockets.length > 0) {
        hostSockets.forEach(socket => {
          this.send(socket, Commands.SHOW_REPLACE_PROMPT, {
            original: blockedVideo,
            alternative: alternative // This is a raw scraper object
          });
        });
      }
    }
  }
  /**
   * Applies host's confirmation to replace a blocked or unavailable video with an alternative.
   *
   * @param {Object} data - Replacement details with `originalLink` and `alternativeVideo`.
   * @param {Object} ws - Host WebSocket.
   * @returns {Promise<void>}
   */
  async handleReplaceVideo(data: unknown, ws: AppSocket): Promise<void> {
    this.onlyIfHost(ws, async () => {
      const player = this.videoPlayers[ws.i];
      if (!player) return;

      const { originalLink, alternativeVideo } = data as ReplaceVideoData;
      const videoIndex = player.playlist.findIndex(v => v.link === originalLink);

      if (videoIndex > -1) {
        const originalVideo = player.playlist[videoIndex];
        // Create a standardized video object from the raw scraper data
        const newVideo = this._createVideoObject(alternativeVideo!, originalVideo.user, 'scraper');

        // Replace the old video with the new one
        player.playlist[videoIndex] = newVideo;

        console.log(`Host ${ws.u!.name} replaced '${originalVideo.title}' with '${newVideo.title}'.`);

        // If the replaced video was the one currently playing, we need to send a SET_TRACK command
        // to force clients to reload the video source. Otherwise, a simple update is fine.
        const wasCurrentTrack = (videoIndex === player.currentTrack);
        if (wasCurrentTrack) {
          player.lastStartTime = new Date().getTime() / 1000;
          player.currentTime = 0;
          this.holdForReady(player);
          player.sockets.forEach(socket => {
            this.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
          });
        } else {
          player.sockets.forEach(socket => {
            // Send a granular ITEM_REPLACED message instead of the whole playlist.
            this.send(socket, Commands.ITEM_REPLACED, { index: videoIndex, newVideo: newVideo });
          });
        }
        await this.savePlayerState(ws.i);
      }
    });
  }
  /**
   * Extracts an 11-character YouTube video ID from a URL or bare string.
   *
   * @param {string} url - YouTube URL or string.
   * @returns {string|false} 11-char ID or false if invalid.
   */
  getYoutubeId(url: string): string | false {
    return MediaSources.youtubeId(url);
  }
  /**
   * Initializes or reconnects to an instance room player.
   * Loads persisted state from the database if present, rehydrates lean models,
   * sets host status, attaches client socket, and sends initial sync payload.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @param {Object} user - Connecting user identity object.
   * @param {Object} ws - Client WebSocket.
   * @param {string|null} [legacyId] - The room's code's old room, copied when this one has nothing saved.
   * @param {number|null} [resetAfter] - The joining snippet's playlist-reset-after (see
   *   App.resetAfterMs), saved for the room's next reset; undefined to keep the room's saved one.
   *   Whether the room resets as it loads goes by the saved one, never this.
   * @returns {Promise<void>}
   */
  async createVideoPlayer(
    instanceId: string,
    user: PlayerUser,
    ws: AppSocket,
    legacyId?: string | null,
    resetAfter?: number | null
  ): Promise<void> {
    if (!this.videoPlayers[instanceId]) {
      let existingState: SavedPlayerData | null = null;
      let copiedFrom: string | null = null;
      let keptLists: RoomSavedList[] | null = null; // a reset room's saved lists (see playlist-reset-after below)
      let keptResetMs: number | null = null; // the playlist-reset-after the reset used, kept for the next save
      if (this.dbConnected) {
        try {
          let result = await (models.PlayerState as PlayerStateModelLike).findByPk(instanceId);
          // A room with nothing saved yet starts with what was saved under the room its code
          // used before. The old room is kept, as other worlds may still use it.
          // Only that code's own old room: the code is everything after the first " room:" in the
          // new room's name (the page address has no spaces), and must be exactly legacyId.
          const at = instanceId.indexOf(' room:');
          const code = at === -1 ? null : instanceId.slice(at + 6);
          if (!result && legacyId && code === legacyId) {
            result = await (models.PlayerState as PlayerStateModelLike).findByPk(legacyId);
            if (result) copiedFrom = legacyId;
          }
          if (result) {
            existingState = result.playerData;

            // --- Data Re-hydration and Migration ---
            // This logic handles both the new "lean" format and the old "fat" format,
            // ensuring seamless migration of old data.
            if (existingState.playlist && Array.isArray(existingState.playlist)) {
              const userMap = existingState.userMap || {};

              // If we loaded an old record, build the userMap from the fat data.
              if (!existingState.userMap) {
                if (existingState.host) userMap[existingState.host.id!] = existingState.host.name;
                existingState.playlist.forEach(video => {
                  if (video.user) userMap[video.user.id!] = video.user.name;
                });
              }

              const hydrate = (video: LeanVideoItem): LeanVideoItem => {
                // Re-hydrate thumbnail if missing (from lean format)
                if (!video.thumbnail) {
                  const videoId = this.getYoutubeId(video.link);
                  video.thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
                }

                // Re-hydrate user object if missing (from lean format)
                if (!video.user && video.userId && userMap[video.userId]) {
                  video.user = { id: video.userId, name: userMap[video.userId] };
                } else if (!video.user) {
                  video.user = { id: null, name: 'Unknown' };
                }

                // Always reset non-persistent state
                video.votes = 0;
                return video;
              };
              existingState.playlist = existingState.playlist.map(hydrate);
              if (existingState.savedPlaylist && Array.isArray(existingState.savedPlaylist.playlist)) {
                existingState.savedPlaylist.playlist = existingState.savedPlaylist.playlist.map(hydrate);
              }

              // Re-hydrate host object if missing (from lean format)
              if (!existingState.host && existingState.hostId && userMap[existingState.hostId]) {
                existingState.host = { id: existingState.hostId, name: userMap[existingState.hostId] };
              }
            }
            console.log(`Loaded state for instance: ${roomForLog(instanceId)}`);
            // The snippet's playlist-reset-after: nobody has been here for that long, so the room
            // starts afresh, as a new one would, with the snippet's own playlist (player.js
            // playPlaylist). The room's saved lists stay; they're saved on purpose.
            // Always the room's saved setting (from its last visit), whichever page connects first:
            // only the space page sends the snippet's own, and it may come after the screen page or
            // panel has loaded the room, too late for a reset already made (or not) by another
            // duration. A changed setting is saved as the space page joins, and counts from the next visit.
            const resetMs = existingState.resetAfterMs;
            const away = existingState.lastSeen ? Date.now() - existingState.lastSeen : 0;
            // Only from a known departure: a room last saved with people in it (the server stopped
            // before they left) may have had them for long after, so it isn't reset that time. The
            // next time everyone leaves, the departure is saved, and it counts from then.
            const departed = existingState.lastSeenOccupied !== true;
            if (resetMs && departed && away > resetMs) {
              console.log(`Instance ${roomForLog(instanceId)}: nobody here for ${Math.round(away / 60000)} min (playlist-reset-after ${Math.round(resetMs / 60000)} min). Starting afresh.`);
              keptLists = Array.isArray(existingState.lists) ? existingState.lists : [];
              keptResetMs = resetMs; // the setting stays, though the rest of the state goes
              existingState = null;
              copiedFrom = null;
            }
          }
        } catch (err) {
          console.error(`Error loading player state for instance ${roomForLog(instanceId)}:`, errorForLog(err));
        }
      }

      // Create the new player object, defaulting the connecting user as host.
      // This will be overwritten by existingState if a host is already saved.
      this.videoPlayers[instanceId] = {
        singers: [],
        playlist: [],
        votes: [],
        currentTrack: 0,
        currentTime: 0,
        locked: false,
        host: user,
        hostConnected: false, // Default to false. Will be set true upon "space" connection.
        sockets: [ws],
        autoAdvance: false,
        isKaraoke: false, // Default to playlist mode. Will be set by the client.
        canTakeOver: true,
        canVote: false,
        currentPlayerUrl: "",
        lastStartTime: new Date().getTime() / 1000,
        saveStateTimeout: null, // For debouncing database writes
        lastSyncTime: 0,
        paused: false,
        lists: [], // the room's shared saved lists (see playlistHandler.saveList)
        waiting: [] // videos added while locked, waiting for the host (see playlistHandler.suggestVideo)
      };

      if (existingState) {
        Object.assign(this.videoPlayers[instanceId], existingState);
        // Ensure the singers array exists if loading older state from the DB.
        if (!this.videoPlayers[instanceId].singers) {
          this.videoPlayers[instanceId].singers = [];
        }
        if (!Array.isArray(this.videoPlayers[instanceId].lists)) {
          this.videoPlayers[instanceId].lists = [];
        }
        if (!Array.isArray(this.videoPlayers[instanceId].waiting)) {
          this.videoPlayers[instanceId].waiting = [];
        }
      }

      const player = this.videoPlayers[instanceId];
      player.emptySince = null;
      if (resetAfter !== undefined) player.resetAfterMs = resetAfter;
      else if (keptLists) player.resetAfterMs = keptResetMs;
      // Saved as occupied now: the saved state says when the room was last left, and if the server
      // stopped before anything else saved it, that old departure would count the time people
      // were here as time away (see playlist-reset-after).
      if (existingState) this.savePlayerState(instanceId);
      if (keptLists) {
        player.lists = keptLists;
        this.savePlayerState(instanceId); // so the old state doesn't come back if nothing else changes
      }
      if (copiedFrom) {
        // Saved now, not after the usual delay, so the new room has its own record from the start.
        // If that fails the old room is still there, and the next join copies it again.
        if (await this._performSave(instanceId)) {
          console.log(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, and saved it.`);
        } else {
          console.warn(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, but couldn't save it; the copy will be tried again next time.`);
        }
      }

      // --- FIX for stuck takeover state on load ---
      // If an instance is loaded from the database with an absent host and takeover disabled,
      // there is no automatic trigger to re -enable it. This check fixes that.
      // A blacklisted host (blocked while this room was unloaded) can't keep others out.
      if (existingState && player.canTakeOver === false && player.host && this.blacklist.has(player.host.id)) {
        console.log(`Instance ${roomForLog(instanceId)} loaded with a blacklisted host. Enabling takeover.`);
        player.canTakeOver = true;
        this.savePlayerState(instanceId);
      }
      if (existingState && player.canTakeOver === false) {
        // We assume the host is not connected because the instance was dormant. The `hostConnected`
        // flag is already correctly `false` by default. We start  the same 42-second timer that
        // `handleClose` uses. If the host joins the space within this time, the `SET_WS_TYPE`
        // handler will correctly cancel this timeout.
        if (player.host) {
          console.log(`Instance ${roomForLog(instanceId)} loaded with takeover disabled. Starting 42s timer for host ${player.host.name}.`);
          player.takeoverTimeout = setTimeout(async () => {
            if (!player.hostConnected) {
              console.log(`Host for ${roomForLog(instanceId)} did not return. Enabling takeover.`);
              player.canTakeOver = true;
              this.updateClients(instanceId, 'takeover-enabled');
              await this.savePlayerState(instanceId);
            }
          }, 42 * 1000);
        }
      }
      // For a brand new instance (no state loaded from DB), the creator is the host and is connected.
      if (!existingState) {
        this.videoPlayers[instanceId].hostConnected = true;
      }
      console.log(this.videoPlayers[instanceId].host.name, 'is host');
    } else {
      const wasEmpty = this.videoPlayers[instanceId].emptySince != null;
      // If a user reconnects to an instance that was scheduled for deletion, cancel the deletion.
      if (this.videoPlayers[instanceId].deleteTimeout) {
        console.log(`User reconnected to instance ${roomForLog(instanceId)}. Cancelling cleanup.`);
        clearTimeout(this.videoPlayers[instanceId].deleteTimeout!);
        this.videoPlayers[instanceId].deleteTimeout = null;
      }
      this.videoPlayers[instanceId].emptySince = null;
      if (resetAfter !== undefined) this.videoPlayers[instanceId].resetAfterMs = resetAfter;
      if (!this.videoPlayers[instanceId].sockets.includes(ws)) {
        this.videoPlayers[instanceId].sockets.push(ws);
      }
      // Back in a room that was empty: saved as occupied, as above, so the departure saved when it
      // emptied doesn't stand for a room people are in.
      if (wasEmpty) this.savePlayerState(instanceId);
    }
    this.syncWsTime(ws, instanceId);
    // Send a single, comprehensive update including the singer list for karaoke mode.
    // This prevents race conditions on the client and ensures all data is available on connect.
    this.send(ws, Commands.PLAYBACK_UPDATE, {
      video: this.getVideoObject(instanceId, { includePlaylist: true, includeSingers: true }),
      type: 'initial-sync',
      version: VERSION
    });
  }
  /**
   * Sends the full player state payload to a client WebSocket (used on room join or desync refresh).
   *
   * @param {Object} ws - Client WebSocket.
   * @returns {void}
   */
  sendFullState(ws: AppSocket): void {
    if (!ws.i || !this.videoPlayers[ws.i]) return;
    this.syncWsTime(ws, ws.i);
    this.send(ws, Commands.PLAYBACK_UPDATE, {
      video: this.getVideoObject(ws.i, { includePlaylist: true, includeSingers: true }),
      type: 'initial-sync',
      version: VERSION
    });
  }

  /**
   * Compiles the client-facing video state object for an instance.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @param {Object} [options] - Inclusions config.
   * @param {boolean} [options.includePlaylist=true] - Whether to include the full playlist array.
   * @param {boolean} [options.includeSingers=false] - Whether to include formatted singers list.
   * @returns {Object|undefined} Compiled video state object.
   */
  getVideoObject(instanceId: string, { includePlaylist = true, includeSingers = false }: GetVideoObjectOptions = {}): VideoObjectPayload | undefined {
    if (this.videoPlayers[instanceId]) {
      const player = this.videoPlayers[instanceId];

      const videoObject: VideoObjectPayload = {
        currentTime: player.currentTime,
        currentTrack: player.currentTrack,
        lastStartTime: player.lastStartTime,
        locked: player.locked,
        canTakeOver: player.canTakeOver,
        canVote: player.canVote,
        host: player.host,
        duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration! / 1000 : 0,
        autoAdvance: player.autoAdvance, // Ensure autoAdvance state is always included
        isKaraoke: !!player.isKaraoke,
        paused: player.paused
      };

      if (includePlaylist) {
        videoObject.playlist = player.playlist;
        videoObject.lists = player.lists || [];
        videoObject.waiting = playlistHandler.waitingFor(player);
      }

      // Optionally include the singer list for karaoke mode.
      if (includeSingers && player.singers) {
        // The client expects the list under the key 'players'
        videoObject.players = player.singers.map(s => ({
          name: s.user.name,
          p: s.timestamp,
          id: s.user.id!,
          v: s.video,
          a: karaokeHandler.isApproved(s)
        }));
      }

      return videoObject;
    }
  }

  /**
   * Calculates on-demand precise playback time and transmits `SYNC_TIME` to player sockets.
   *
   * @param {Object} socket - Target player socket.
   * @param {string} key - Room/instance identifier.
   * @param {Object} [data] - Optional client timestamp data.
   * @param {number} [data.clientTimestamp] - Client's roundtrip echo timestamp.
   * @param {boolean} [data.native] - True if requested by native video element in 3D space.
   * @returns {void}
   */
  syncWsTime(socket: AppSocket, key: string, data: SyncTimeRequestData = {}): void {
    // This command is specifically for the video player element to correct its time.
    // The playlist/UI pages use the lastStartTime from PLAYBACK_UPDATE to calculate time.
    // Therefore, we only send this to the 'player' type socket (or a world's native video player).
    // The world's own connection ('space') asks too while a file plays on its native video player
    // (public/native-video.js), as there is no browser page then.
    const asker = socket.type === "player" || (socket.type === "space" && data && data.native === true);
    if (this.videoPlayers[key] && this.videoPlayers[key].playlist.length && asker) {
      // --- FIX: Calculate current time on-demand for accuracy ---
      // The server's main loop updates currentTime only once per second.
      // For an accurate sync, we must calculate the exact time at the moment of sending.
      const player = this.videoPlayers[key];
      const now = new Date().getTime() / 1000;
      const preciseCurrentTime = player.paused ? player.currentTime : (now - player.lastStartTime);

      this.send(socket, Commands.SYNC_TIME, {
        currentTrack: player.currentTrack,
        clientTimestamp: data.clientTimestamp,
        currentTime: preciseCurrentTime, // Use the precise time
        duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration! / 1000 : 0
      });
    }
  }

  /**
   * Toggles the room between standard Playlist and Karaoke mode.
   * Preserves and restores regular playlists across karaoke sessions.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @param {boolean} karaoke - True for karaoke mode, false for playlist mode.
   * @returns {Promise<void>}
   */
  /**
   * A player's mode message. Each in-world player follows the space admin's mode (the protected
   * space state, which only admins can write) by itself, and sends its mode when it connects or
   * changes. Only a change an admin made to that setting (`switch`) switches the room. Otherwise
   * the mode is only used when nobody else is in the space (the room is starting): a player that
   * sees something different for some reason must not switch everyone else.
   *
   * @param {Object} ws - The player's socket.
   * @param {Object} msg - The message: `data` is 'karaoke' or 'playlist'.
   * @returns {Promise<void>}
   */
  async requestInstanceMode(ws: AppSocket, msg: IncomingWsMessage): Promise<void> {
    const player = this.videoPlayers[ws.i];
    if (!player) return;
    const karaoke = msg.data === 'karaoke';
    if (!!player.isKaraoke === karaoke) return;
    if (msg.switch !== true) {
      const othersHere = player.sockets.some(s => s !== ws && s.type === 'space' && s.u && (!ws.u || s.u.id !== ws.u.id));
      if (othersHere) {
        console.log(`[MODE] ${App.who(ws.u)} is in ${karaoke ? 'karaoke' : 'playlist'} mode; ${roomForLog(ws.i)} stays in ${player.isKaraoke ? 'karaoke' : 'playlist'} mode.`);
        return;
      }
    }
    await this.setInstanceMode(ws.i, karaoke);
  }

  async setInstanceMode(instanceId: string, karaoke: boolean): Promise<void> {
    const player = this.videoPlayers[instanceId];
    if (!player || !!player.isKaraoke === karaoke) return;
    console.log(`Instance ${roomForLog(instanceId)} switching to ${karaoke ? 'karaoke' : 'playlist'} mode.`);
    // Adds still waiting from the other mode are dropped (see addToPlaylist).
    player.gen = (player.gen || 0) + 1;
    player.votes = [];
    player.currentTime = 0;
    player.lastStartTime = new Date().getTime() / 1000;
    if (karaoke) {
      player.savedPlaylist = { playlist: player.playlist, currentTrack: player.currentTrack };
      player.playlist = [];
      player.currentTrack = 0;
    } else {
      const saved = player.savedPlaylist;
      player.playlist = saved && Array.isArray(saved.playlist) ? saved.playlist : [];
      player.currentTrack = saved && saved.currentTrack > -1 && saved.currentTrack < player.playlist.length ? saved.currentTrack : 0;
      player.savedPlaylist = null;
    }
    player.isKaraoke = karaoke;
    player.paused = false; // a pause from the other mode would start the next song paused

    if (player.playlist.length) {
      this.updateClients(instanceId, 'mode-changed', { includeSingers: true });
      this.resetBrowserIfNeedBe(player, player.currentTrack);
      player.sockets.forEach(socket => {
        this.send(socket, Commands.TRACK_CHANGED, {
          newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused,
          newLastStartTime: player.lastStartTime, playlist: player.playlist
        });
      });
    } else {
      // Nothing to play: the same as a stop, so every screen goes back to its idle video.
      this.updateClients(instanceId, 'stop', { includeSingers: true });
    }
    await this.savePlayerState(instanceId);
  }

  /**
   * Broadcasts a `PLAYBACK_UPDATE` command with updated state to all connected sockets in an instance.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @param {string} type - Update event type descriptor.
   * @param {Object} [options={}] - Options passed to `getVideoObject`.
   * @returns {void}
   */
  updateClients(instanceId: string, type?: string, options: GetVideoObjectOptions = {}): void {
    if (this.videoPlayers[instanceId]) {
      const player = this.videoPlayers[instanceId];
      // For Karaoke mode, we should always include the singer list in general updates
      // to ensure the UI stays in sync, as it's the primary view.
      // This prevents the list from disappearing on a non-host's UI after a generic event.
      if (player.isKaraoke && options.includeSingers === undefined) {
        options.includeSingers = true;
      }
      const video = this.getVideoObject(instanceId, options);
      player.sockets.forEach(socket => {
        this.send(socket, Commands.PLAYBACK_UPDATE, { video, type });
      });
    }
  }

  /**
   * Broadcasts `SINGER_LIST_UPDATED` containing the active singer queue to all clients in an instance.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @returns {void}
   */
  broadcastSingerList(instanceId: string): void {
    const player = this.videoPlayers[instanceId];
    if (!player) return;

    // Create the payload with the current singer list.
    const singers = player.singers.map(s => ({
      name: s.user.name,
      p: s.timestamp,
      id: s.user.id,
      v: s.video,
      a: karaokeHandler.isApproved(s)
    }));

    // Send the specific update to all connected UIs.
    player.sockets.forEach(socket => this.send(socket, Commands.SINGER_LIST_UPDATED, { players: singers }));
  }
}

const app = new App();

/**
 * Boots the application: connects database, initiates cleanup loops,
 * starts ticker interval, and binds HTTP / WebSocket listeners.
 * @returns {Promise<void>}
 */
async function start(): Promise<void> {
  try {
    // Initialize the database connection, run migrations, and apply policies.
    // This single function call replaces all the previous setup logic.
    const { dbConnected } = await initializeDatabase();
    app.dbConnected = dbConnected;
    await app.blacklist.load();
    await app.lyricsMemory.load();

    // Schedule the periodic cleanup of old database records.
    const cleanupIntervalMs = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
    app.cleanupLoop = setInterval(() => app.cleanupInactiveInstances(), cleanupIntervalMs);

    app.setupWebserver();
    app.mainLoop = setInterval(() => app.tickAllInstances(), 1000);

    const port = process.env.PORT || 3000;
    app.server.listen(port, () => {
      // Attach the connection handlers only AFTER the server is successfully listening.
      app.attachWebsocketListeners();
      console.log(`Video Player started and listening on port ${port}.${VERSION ? ` Version ${VERSION}.` : ''}`);
      // YouTube.js now, not when the first room needs it: getting it ready takes a while (19 s
      // seen), and while it did, a first visitor's short name for the world's video player
      // (/yt-hls/keep) came too late and their video fell back to the browser. A failure is logged there, and the next use tries again.
      setTimeout(() => getInnertube().catch(() => {}), 1000);
    });
  } catch (err) {
    console.error("Failed to start application:", err);
    process.exit(1);
  }
}

start();
export = app;
