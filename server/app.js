// Generated from src/server/app.ts by `npm run build`. Do not edit directly.

const { WebSocketServer } = require("ws");
const { roomForLog, errorForLog } = require("./room-log.js");
const express = require("express");
const compression = require("compression");
const http = require("http");
const path = require("path");
const { searchVideos, videoById } = require("./youtube/search.js");
const youtubeHls = require("./youtube/hls.js");
const { getInnertube } = require("./youtube/youtubeiService.js");
const archive = require("./archive.js");
const streaming = require("./streaming.js");
const eso = require("./eso.js");
const beatsaver = require("./beatsaver.js");
const music = require("./music.js");
const lyrics = require("./lyrics.js");
const LyricsMemory = require("./lyrics-memory.js");
const radio = require("./radio.js");
const media = require("./media.js");
const MediaSources = require("../public/media-sources.js");
const Commands = require("../public/commands.js");
const playlistHandler = require("./handlers/playlistHandler.js");
const karaokeHandler = require("./handlers/karaokeHandler.js");
const hostHandler = require("./handlers/hostHandler.js");
const { Op } = require("sequelize");
const { initializeDatabase } = require("./db.js");
const models = require("./models");
const { Blacklist } = require("./blacklist.js");
const PasteCodes = require("./paste.js");
const SharedLogs = require("./logs.js");
const VERSION = require("./version.js");
const buildStamp = require("./build-stamp.js");
const traffic = require("./traffic.js");
const SkipJumpTimePlaylist = 5;
const SkipJumpTimeKaraoke = 0.25;
const READY_DELAY_DEFAULT_S = 8;
const READY_DELAY_MAX_S = 15;
const READY_LEAD_S = 2;
const LIVE_CHECK_TRIES = 3;
const MIN_MEDIA_DURATION_S = 1;
const NOW_PLAYING_POLL_S = 15;
const NOW_PLAYING_MIN_S = 10;
const NOW_PLAYING_MAX_S = 5 * 60;
const LIVE_CHECK_GAP_S = 20;
const ROOM_KEEP_DAYS = 7;
const ROOM_KEEP_MS = ROOM_KEEP_DAYS * 24 * 60 * 60 * 1e3;
const RESET_AFTER_MIN_MS = 6 * 60 * 1e3;
class App {
  /**
   * A user for the logs: their name and UID, e.g. "Wyck (22de6bc5...)".
   * @param {{name?: string, id?: string}|null|undefined} u - The user.
   * @returns {string}
   */
  static who(u) {
    if (!u) return "unknown";
    return `${u.name || "Unknown"} (${u.id || "no id"})`;
  }
  /**
   * Initializes application state properties.
   */
  constructor() {
    this.videoPlayers = {};
    this.mainLoop = null;
    this.cleanupLoop = null;
    this.dbConnected = false;
    this.blacklist = new Blacklist(this, models);
    this.pasteCodes = new PasteCodes(this);
    this.sharedLogs = new SharedLogs(this, models);
    this.lyricsMemory = new LyricsMemory(this, models);
  }
  /**
   * Executes the actual database write for an instance's state.
   * Compresses the playlist and user data into a lean format for efficient storage.
   *
   * @param {string} instanceId - Room/instance identifier.
   * @returns {Promise<boolean>} Whether the state was saved.
   * @private
   */
  _performSave(instanceId) {
    if (!this.dbConnected) return Promise.resolve(false);
    const player = this.videoPlayers[instanceId];
    if (!player) return Promise.resolve(false);
    player.saveStateTimeout = null;
    const run = () => this._writeState(instanceId, player);
    const save = (player.saving || Promise.resolve()).then(run, run);
    player.saving = save;
    return save;
  }
  /** The database write of _performSave, for one room at a time. @private */
  async _writeState(instanceId, player) {
    if (!this.dbConnected) return false;
    try {
      const userMap = {};
      if (player.host) {
        userMap[player.host.id] = player.host.name;
      }
      const lean = (list) => (list || []).map((video) => {
        if (video.user && video.user.id) {
          userMap[video.user.id] = video.user.name;
        }
        return {
          title: video.title,
          duration: video.duration,
          link: video.link,
          userId: video.user ? video.user.id ?? null : null,
          // A live video, and where its stream's position 0 was (see setLivePosition), so the
          // room's saved time still means the same point in it.
          ...video.lyrics ? { lyrics: video.lyrics } : {},
          ...video.live ? { live: true } : {},
          ...video.live && video.liveStart ? { liveStart: video.liveStart } : {}
        };
      });
      const leanPlaylist = lean(player.playlist);
      const savedPlaylist = player.savedPlaylist ? { playlist: lean(player.savedPlaylist.playlist), currentTrack: player.savedPlaylist.currentTrack } : null;
      const stateToSave = {
        playlist: leanPlaylist,
        userMap,
        singers: player.singers,
        currentTrack: player.currentTrack,
        lastStartTime: player.lastStartTime,
        currentTime: player.currentTime || 0,
        // where a paused track is held
        locked: player.locked,
        canTakeOver: player.canTakeOver,
        canVote: player.canVote,
        hostId: player.host ? player.host.id ?? null : null,
        autoAdvance: player.autoAdvance,
        isKaraoke: player.isKaraoke,
        savedPlaylist,
        paused: player.paused,
        lists: player.lists || [],
        waiting: (player.waiting || []).slice(0, 30),
        // videos waiting for the host (playlist mode)
        // The last time someone was in the room, and the snippet's playlist-reset-after, so the
        // room can go back to the snippet's playlist when it's next loaded (see createVideoPlayer).
        lastSeen: player.sockets && player.sockets.length ? Date.now() : player.emptySince || Date.now(),
        // Whether lastSeen is only when someone was last seen here, not when the last one left: a
        // save while the room is full, if the server stopped before anyone left (see createVideoPlayer).
        lastSeenOccupied: !!(player.sockets && player.sockets.length),
        resetAfterMs: player.resetAfterMs || null
      };
      await models.PlayerState.upsert({
        instanceId,
        playerData: stateToSave
      });
      try {
        await models.sequelize.query(
          'UPDATE "player_state" SET "updatedAt" = NOW() WHERE "instance_id" = :id',
          { replacements: { id: instanceId } }
        );
      } catch (err) {
        console.warn(`Couldn't note when instance ${roomForLog(instanceId)} was saved:`, err.message);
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
  async savePlayerState(instanceId) {
    if (!this.dbConnected) return;
    const player = this.videoPlayers[instanceId];
    if (!player) return;
    if (player.saveStateTimeout) {
      clearTimeout(player.saveStateTimeout);
    }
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
  async cleanupInactiveInstances() {
    if (!this.dbConnected) return;
    const cleanupThreshold = `${ROOM_KEEP_DAYS} days`;
    console.log(`Running cleanup for instances inactive for more than ${cleanupThreshold}...`);
    const sevenDaysAgo = new Date(Date.now() - ROOM_KEEP_MS);
    try {
      const result = await models.PlayerState.destroy({
        where: { updatedAt: { [Op.lt]: sevenDaysAgo } }
      });
      if (result > 0) {
        console.log(`Database cleanup: Removed ${result} inactive instance(s).`);
      } else {
        console.log("Database cleanup: No inactive instances to remove.");
      }
    } catch (err) {
      console.error("Error during database cleanup of inactive instances:", err);
    }
  }
  /**
   * Initializes Express HTTP server, routes, static asset serving, and WebSocket upgrade handler.
   * @returns {void}
   */
  setupWebserver() {
    this.app = express();
    this.server = http.createServer({ maxHeaderSize: 64 * 1024 }, this.app);
    this.wss = new WebSocketServer({
      noServer: true,
      perMessageDeflate: {
        threshold: 1024,
        serverNoContextTakeover: true,
        clientNoContextTakeover: true
      }
    });
    this.server.on("upgrade", (request, socket, head) => {
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.wss.emit("connection", ws, request);
      });
    });
    this.app.set("trust proxy", 1);
    this.app.use(traffic.middleware());
    this.app.use(compression());
    this.blacklist.setupRoutes(this.app);
    this.pasteCodes.setupRoutes(this.app);
    this.sharedLogs.setupRoutes(this.app);
    this.sharedLogs.setupAdminRoutes(this.blacklist.adminRouter);
    this.app.get("/api/stream", async (req, res) => {
      const link = String(req.query.link || "");
      if (link.length > media.MAX_LINK_LENGTH) {
        res.status(422).json({ error: "That link is too long." });
        return;
      }
      try {
        const kind = media.detect(link);
        res.set("Cache-Control", "no-store").json(await (kind && kind.type === "radio" ? radio.streamFor(link) : kind && kind.type === "beatsaver" ? beatsaver.streamFor(link) : kind && (kind.type === "audius" || kind.type === "hayasaka") ? music.streamFor(link) : streaming.streamFor(link)));
      } catch (e) {
        res.status(422).json({ error: e.message || "Couldn't find that video's stream." });
      }
    });
    let lyricsAsks = /* @__PURE__ */ new Map();
    let lyricsMinute = 0;
    this.app.get("/api/lyrics", async (req, res) => {
      res.set("Access-Control-Allow-Origin", "*");
      const minute = Math.floor(Date.now() / 6e4);
      if (minute !== lyricsMinute) {
        lyricsMinute = minute;
        lyricsAsks = /* @__PURE__ */ new Map();
      }
      const ip = String(req.ip || "unknown");
      const asks = (lyricsAsks.get(ip) || 0) + 1;
      lyricsAsks.set(ip, asks);
      if (asks > 60) {
        res.status(429).set("Cache-Control", "no-store").json({ error: "Too many lyrics lookups. Try again in a minute." });
        return;
      }
      try {
        const found = await lyrics.find(String(req.query.title || ""), Number(req.query.duration) || 0, Number(req.query.id) || void 0);
        res.set("Cache-Control", "public, max-age=600").json(found);
      } catch (e) {
        res.status(503).set("Cache-Control", "no-store").json({ error: e.message || "Couldn't look the lyrics up." });
      }
    });
    this.app.get("/api/rating", async (req, res) => {
      const link = String(req.query.link || "").slice(0, 1e3);
      try {
        res.set("Cache-Control", "no-store").json({ mature: await media.isMature(link) });
      } catch (e) {
        res.status(422).json({ error: e.message || "Couldn't look that video's rating up." });
      }
    });
    this.app.get("/api/tubi-picture", async (req, res) => {
      try {
        const { type, body } = await streaming.tubiPictureFile(String(req.query.u || "").slice(0, 600));
        res.set({ "Content-Type": type, "Cache-Control": "public, max-age=604800" }).send(body);
      } catch (e) {
        res.status(404).set("Cache-Control", "no-store").json({ error: e.message || "Couldn't get that picture." });
      }
    });
    const queued = (link) => Object.values(this.videoPlayers).some((p) => p && Array.isArray(p.playlist) && p.playlist.some((t) => t && t.link === link));
    this.app.get("/api/radio", (req, res) => {
      radio.relay(req, res, queued).catch((e) => {
        console.warn("[RADIO] Relay failed:", e && e.message);
        if (!res.headersSent) res.status(502).json({ error: "Couldn't relay that station." });
        else res.destroy();
      });
    });
    youtubeHls.setupRoutes(this.app);
    this.app.use(buildStamp.middleware(path.join(__dirname, "..", "public"), VERSION));
    this.app.use(express.static(path.join(__dirname, "..", "public"), {
      setHeaders: (res) => res.set("Cache-Control", "no-cache")
    }));
  }
  /**
   * Attaches WebSocket connection listeners, ping/pong health-checks,
   * message parsing dispatchers, and close cleanup callbacks.
   * @returns {void}
   */
  attachWebsocketListeners() {
    this.wss.on("connection", async (rawWs, req) => {
      const ws = rawWs;
      ws.t = (/* @__PURE__ */ new Date()).getTime();
      traffic.track(req.socket);
      ws.isAlive = true;
      ws.on("pong", () => {
        ws.isAlive = true;
      });
      ws.on("message", async (message) => {
        const msg = JSON.parse(String(message));
        if (msg && msg.path === Commands.HEARTBEAT) return this.send(ws, Commands.HEARTBEAT);
        if (msg.path !== "spatial" && msg.path !== "playback-update") {
          const who = ws.u || msg.path === "instance" && msg.u || null;
          const where = ws.i || msg.path === "instance" && msg.data || "unset";
          console.log(`[CMD] ${msg.path} from ${App.who(who)} for instance ${roomForLog(where)}`);
        }
        try {
          const messageString = Buffer.from(message).toString();
          if (messageString !== "keepalive") {
            await this.parseMessage(JSON.parse(messageString), ws);
          } else {
            console.log(messageString);
          }
        } catch (e) {
          console.log(`Parse error in ${typeof msg.path === "string" ? msg.path.slice(0, 40) : "a message"} from ${App.who(ws.u || null)} for instance ${roomForLog(ws.i || "unset")}:`, errorForLog(e));
        }
      });
      ws.on("close", (code, reason) => {
        this.handleClose(ws, code, reason);
      });
    });
    const interval = setInterval(() => {
      this.wss.clients.forEach(function each(rawWs) {
        const ws = rawWs;
        if (ws.isAlive === false) return ws.terminate();
        ws.isAlive = false;
        ws.ping();
      });
    }, 3e4);
    this.server.on("close", () => {
      clearInterval(this.mainLoop);
      clearInterval(interval);
      clearInterval(this.cleanupLoop);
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
  handleClose(ws, code, reason) {
    this.pasteCodes.drop(ws);
    const reasonString = reason && reason.length > 0 ? reason.toString() : "No reason given";
    console.log(`${App.who(ws.u)} disconnected from ${ws.type || "N/A"}. Code: ${code}, Reason: ${reasonString}`);
    const instanceId = ws.i;
    if (!instanceId || !this.videoPlayers[instanceId]) {
      return;
    }
    const videoPlayer = this.videoPlayers[instanceId];
    const wasHostSocket = ws.u && videoPlayer.host.id === ws.u.id;
    const wasSpaceSocket = ws.type === "space";
    videoPlayer.sockets = videoPlayer.sockets.filter((_ws) => _ws !== ws);
    if (videoPlayer.readyGate && App.isScreenSocket(ws)) {
      const key = App.viewerKey(ws);
      const left = videoPlayer.sockets.filter((s) => App.isScreenSocket(s) && App.viewerKey(s) === key);
      if (!left.length) {
        videoPlayer.readyGate.waiting.delete(key);
        this.releaseIfReady(instanceId);
      } else if (videoPlayer.readyGate.acked && videoPlayer.readyGate.acked.get(key) === ws) {
        videoPlayer.readyGate.acked.delete(key);
        videoPlayer.readyGate.waiting.add(key);
      }
    }
    if (wasHostSocket && wasSpaceSocket) {
      const hostHasAnotherSpaceConnection = videoPlayer.sockets.some(
        (s) => s.u && s.u.id === videoPlayer.host.id && s.type === "space"
      );
      if (!hostHasAnotherSpaceConnection) {
        console.log(`${ws.u.name || "Unknown"} (host) has left the space. Enabling takeover in 42 secs.`);
        videoPlayer.hostConnected = false;
        videoPlayer.takeoverTimeout = setTimeout(async () => {
          if (!videoPlayer.hostConnected) {
            console.log(`${ws.u.name || "Unknown"} takeover enabled after 42 secs`);
            videoPlayer.canTakeOver = true;
            this.updateClients(instanceId, "takeover-enabled", { includePlaylist: false });
            await this.savePlayerState(instanceId);
          }
        }, 42 * 1e3);
      }
    }
    if (ws.u && !videoPlayer.sockets.some((s) => s.u && s.u.id === ws.u.id)) {
      const voteCount = videoPlayer.votes.length;
      videoPlayer.votes = videoPlayer.votes.filter((vote) => vote.u.id !== ws.u.id);
      if (voteCount > videoPlayer.votes.length) {
        this.updateVotes(instanceId);
        videoPlayer.sockets.forEach((socket) => {
          this.send(socket, Commands.PLAYLIST_UPDATED, { playlist: videoPlayer.playlist, currentTrack: videoPlayer.currentTrack });
        });
      }
    }
    this.updateClients(instanceId, "user-left", { includePlaylist: false });
    if (videoPlayer.sockets.length === 0) {
      videoPlayer.emptySince = Date.now();
      this.savePlayerState(instanceId);
      console.log(`Instance ${roomForLog(instanceId)} is empty. Scheduling cleanup in 3 minutes.`);
      clearTimeout(videoPlayer.deleteTimeout);
      const timer = videoPlayer.deleteTimeout = setTimeout(async () => {
        console.log(`Cleaning up inactive instance: ${roomForLog(instanceId)}`);
        clearTimeout(videoPlayer.saveStateTimeout);
        await this._performSave(instanceId);
        if (this.videoPlayers[instanceId] === videoPlayer && videoPlayer.sockets.length === 0 && videoPlayer.deleteTimeout === timer) {
          videoPlayer.deleteTimeout = null;
          delete this.videoPlayers[instanceId];
        }
      }, 1e3 * 60 * 3);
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
  send(socket, path2, data, extra) {
    const payload = JSON.stringify(extra ? { path: path2, data, ...extra } : { path: path2, data });
    if (process.env.NODE_ENV !== "production" && path2 !== Commands.HEARTBEAT) {
      console.log(`[SEND] user: ${socket.u ? socket.u.name : "N/A"}, instance: ${roomForLog(socket.i) || "N/A"}, type: ${socket.type || "N/A"}, path: ${path2}, payload_size: ${payload.length}`);
    }
    traffic.message(path2, payload);
    socket.send(payload);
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
  async parseMessage(msg, ws) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[RECV] user: ${ws.u ? ws.u.name : "N/A"}, instance: ${roomForLog(ws.i) || "N/A"}, type: ${ws.type || "N/A"}, path: ${msg.path}`);
    }
    if (this.blacklist.refuses(msg, ws)) {
      console.log(`[BLACKLIST] Ignored ${msg.path} from ${ws.u ? ws.u.name : "unknown"} (${ws.u ? ws.u.id : "N/A"}).`);
      return;
    }
    switch (msg.path) {
      case Commands.INSTANCE:
        if (msg.u) {
          const instanceId = msg.data;
          ws.u = msg.u;
          ws.i = instanceId;
          ws.allowUntrusted = msg.untrusted === true;
          ws.allowMature = msg.mature === true || ws.allowUntrusted;
          const resetAfter = msg.resetAfter === void 0 ? void 0 : App.resetAfterMs(msg.resetAfter);
          await this.createVideoPlayer(instanceId, msg.u, ws, typeof msg.legacy === "string" ? msg.legacy : null, resetAfter);
          const readyDelay = App.readyDelay(msg.readyDelay);
          if (readyDelay !== null && this.videoPlayers[instanceId]) this.videoPlayers[instanceId].readyDelay = readyDelay;
          this.blacklist.seen(msg.u, instanceId);
          this.blacklist.tell(ws);
          console.log(`${App.who(msg.u)} connected ${roomForLog(instanceId)} host: ${App.who(this.videoPlayers[instanceId].host)}`);
          this.getUserVideoPlayer(ws);
        } else {
          this.send(ws, "error");
        }
        break;
      case Commands.SET_WS_TYPE:
        ws.type = msg.data;
        if (msg.u) ws.u = msg.u;
        const player = this.videoPlayers[ws.i];
        if (player && player.host.id === ws.u.id && ws.type === "space") {
          clearTimeout(player.takeoverTimeout);
          player.takeoverTimeout = null;
          player.hostConnected = true;
          console.log(`${ws.u.name || "Unknown"} (host) returned to space, takeover not enabled.`);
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
        await playlistHandler.movePlaylistItem(this, ws, msg.data);
        break;
      case Commands.REMOVE_PLAYLIST_ITEM:
        await playlistHandler.removePlaylistItem(this, ws, msg.data);
        break;
      case Commands.SEARCH:
        this.search(msg.data, ws);
        break;
      case Commands.RADIO_CHECK: {
        const radioData = msg.data;
        const link = String(radioData && radioData.link || "");
        if (link.length > 1e3) {
          this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That station's link is too long." });
          break;
        }
        const kind = MediaSources.detect(link);
        if (!kind || kind.type !== "radio") {
          this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That isn't a radio station's link." });
          break;
        }
        radio.streamFor(link).then(
          () => this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: true }),
          (e) => this.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: String(e && e.message || "Couldn't reach that radio station.") })
        );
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
        this.syncWsTime(ws, ws.i, msg.data);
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
        await karaokeHandler.moveSinger(this, ws, msg.data);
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
        const playerInstance = this.videoPlayers[ws.i];
        if (playerInstance) {
          playerInstance.sockets.forEach((socket) => {
            if (socket.u.id === ws.u.id && socket.type === "space") {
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
  _createVideoObject(videoData, userObject, source, isYoutubeWebsite = false) {
    const ms = (d) => {
      const raw = typeof d === "object" && d !== null ? d.milis : d;
      const n = typeof raw === "number" || typeof raw === "string" ? Number(raw) : NaN;
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    const fixed = this.lyricsMemory.get(videoData.link || videoData.url);
    if (source === "ytfps") {
      return {
        title: videoData.title,
        thumbnail: videoData.thumbnail_url,
        duration: ms(videoData.milis_length),
        link: videoData.url,
        votes: 0,
        user: userObject,
        is_youtube_website: isYoutubeWebsite,
        ...fixed ? { lyrics: fixed } : {}
      };
    }
    return {
      title: videoData.title,
      thumbnail: videoData.thumbnail,
      duration: ms(videoData.duration),
      link: videoData.link,
      votes: 0,
      user: userObject,
      is_youtube_website: isYoutubeWebsite,
      // Streaming now: the screens play it from the live point, not the room's time (see player.js).
      ...videoData.live === true ? { live: true } : fixed ? { lyrics: fixed } : {}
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
  _isDuplicateVideo(player, videoLink) {
    const newVideoId = this.getYoutubeId(videoLink);
    if (!newVideoId) return !!videoLink && player.playlist.some((v) => v.link === videoLink);
    return player.playlist.some((existingVideo) => this.getYoutubeId(existingVideo.link) === newVideoId);
  }
  /**
   * Extracts a YouTube playlist ID from a URL or raw ID string.
   *
   * @param {string} urlOrId - Full URL or bare playlist ID.
   * @returns {string|null} The playlist ID starting with 'PL', or null if invalid.
   * @private
   */
  _getPlaylistId(urlOrId) {
    if (!urlOrId) {
      return null;
    }
    if (urlOrId.startsWith("PL") && !urlOrId.includes("/") && !urlOrId.includes("?")) {
      return urlOrId;
    }
    const regex = /[?&]list=([^#&?]+)/;
    const match = urlOrId.match(regex);
    if (match && match[1] && match[1].startsWith("PL")) {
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
  localSkip(ws, isForward) {
    const command = isForward ? Commands.SKIP_FORWARD : Commands.SKIP_BACK;
    this.userScreens(ws).forEach((screen) => this.send(screen, command));
  }
  /**
   * The sockets that play a user's screen: their browser page (user_video, see
   * setUserVideoPlayer) while it's open, or else their space pages, which run the world's video
   * player while it takes the browser page's place (core.js passes these on to it). A browser
   * page that comes back registers again, and is the user's player once more.
   * @param {Object} ws - A socket of the user's (their in-world connection).
   * @returns {Object[]}
   */
  userScreens(ws) {
    if (ws.user_video && ws.user_video.readyState === 1) return [ws.user_video];
    const player = this.videoPlayers[ws.i];
    if (!player || !ws.u || ws.u.id == null) return [];
    return player.sockets.filter((s) => s.type === "space" && s.u && s.u.id === ws.u.id && s.readyState === 1);
  }
  /**
   * Updates auto-sync preferences on the user's connected video player socket.
   *
   * @param {boolean} autoSync - New auto-sync status.
   * @param {Object} ws - Client WebSocket.
   * @returns {void}
   */
  setAutoSync(autoSync, ws) {
    this.userScreens(ws).forEach((screen) => this.send(screen, Commands.AUTO_SYNC, autoSync));
  }
  /**
   * Relays browser click coordinates to non-video sockets of the same user.
   *
   * @param {Object} click - Click coordinate payload.
   * @param {Object} video_ws - Video player WebSocket.
   * @returns {void}
   */
  sendBrowserClick(click, video_ws) {
    if (this.videoPlayers[video_ws.i]) {
      this.videoPlayers[video_ws.i].sockets.forEach((ws) => {
        if (video_ws.u.id === ws.u.id && !ws.is_video_player) {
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
  getUserVideoPlayer(new_ws) {
    if (this.videoPlayers[new_ws.i]) {
      this.videoPlayers[new_ws.i].sockets.forEach((ws) => {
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
  setUserVideoPlayer(data, user_video) {
    if (this.videoPlayers[user_video.i]) {
      this.videoPlayers[user_video.i].sockets.forEach((ws) => {
        if (ws.u && ws.u.id === user_video.u.id) {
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
  updateVotes(instanceId) {
    playlistHandler.updateVotes(this, instanceId);
  }
  /**
   * Clears the current instance's playlist array and resets track indices.
   *
   * @param {Object} ws - Client WebSocket.
   * @returns {void}
   */
  resetPlaylist(ws) {
    this.videoPlayers[ws.i].playlist.length = 0;
    this.videoPlayers[ws.i].currentTrack = 0;
    this.videoPlayers[ws.i].currentTime = 0;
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
  async setMediaDuration(ws, data) {
    const player = this.videoPlayers[ws.i];
    const req = data;
    const seconds = req && Number(req.duration);
    if (!player || !req || typeof req.link !== "string" || !(seconds > 0 && seconds < 24 * 3600)) return;
    const playing = player.playlist[player.currentTrack];
    const native = ws.type === "space" && req.native === true;
    if (!(ws.type === "player" || native) || !playing || playing.link !== req.link) return;
    if (!native && seconds < MIN_MEDIA_DURATION_S) return;
    let changed = false;
    const current = player.playlist[player.currentTrack];
    const currentWasUnknown = !!current && current.link === req.link && !current.duration && !current.live;
    player.playlist.forEach((v) => {
      if (v.link === req.link && !v.duration && !v.live) {
        v.duration = Math.round(seconds * 1e3);
        changed = true;
      }
    });
    if (!changed) return;
    if (currentWasUnknown) {
      const length = current.duration / 1e3;
      const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
      const elapsed = player.paused ? player.currentTime : now - player.lastStartTime;
      if (elapsed > length) {
        player.currentTime = length;
        if (!player.paused) player.lastStartTime = now - length;
      }
    }
    player.sockets.forEach((socket) => {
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
  static resetAfterMs(value) {
    if (value === void 0 || value === null) return null;
    const m = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?|\.\d+)\s*(m|min|mins|minutes?|h|hrs?|hours?|d|days?)?$/);
    if (!m) return null;
    const unit = (m[2] || "h")[0];
    const ms = Number(m[1]) * (unit === "m" ? 6e4 : unit === "d" ? 864e5 : 36e5);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return Math.min(ROOM_KEEP_MS, Math.max(RESET_AFTER_MIN_MS, ms));
  }
  /**
   * A snippet's ready-delay: seconds from 0 (no wait) to READY_DELAY_MAX_S, or null when it
   * doesn't say (an older page), so the room keeps what it has.
   * @param {*} value
   * @returns {number|null}
   */
  static readyDelay(value) {
    if (value === void 0 || value === null || String(value).trim() === "") return null;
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
  holdForReady(player, minWait = 0) {
    player.readyGate = null;
    player.liveTrack = null;
    player.seekedTrack = null;
    if (player.paused || player.isKaraoke && !(minWait > 0)) return;
    const track = player.playlist[player.currentTrack];
    if (!track || track.live) return;
    const kind = MediaSources.detect(track.link || "");
    if (kind && kind.type === "radio") return;
    const delay = player.readyDelay != null ? player.readyDelay : READY_DELAY_DEFAULT_S;
    const wait = Math.max(minWait, delay);
    const viewers = new Set(player.sockets.filter(App.isScreenSocket).map(App.viewerKey));
    if (!(delay > 0) || !viewers.size) return;
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const total = minWait > 0 ? delay + minWait : wait;
    player.lastStartTime = now + total;
    player.currentTime = -total;
    player.readyGate = { link: track.link, start: player.lastStartTime, deadline: now + total - minWait, since: now, waiting: viewers, lead: minWait };
  }
  /** A socket that is, or speaks for, a viewer's screen: their browser page, or their space page (the world's video player). */
  static isScreenSocket(s) {
    return (s.type === "player" || s.type === "space") && !!s.u && s.u.id != null && s.u.id !== "";
  }
  /** The viewer a screen socket belongs to (see holdForReady). */
  static viewerKey(s) {
    return String(s.u.id);
  }
  /**
   * A screen has loaded the track the room is waiting on (see holdForReady). `start` is the start
   * time the screen was told for it: a report for an earlier start of the same track (a restarted
   * song) doesn't count for this wait. A screen that sends none (an older page) counts by link.
   * @param {Object} ws - The screen's WebSocket.
   * @param {{link: string, start?: number}} data
   */
  trackReady(ws, data) {
    const player = this.videoPlayers[ws.i];
    const gate = player && player.readyGate;
    const req = data;
    if (!gate || !req || req.link !== gate.link || !App.isScreenSocket(ws)) return;
    if (req.start != null && Number(req.start) !== gate.start) return;
    if (ws.type === "space" && req.native !== true) return;
    gate.waiting.delete(App.viewerKey(ws));
    (gate.acked = gate.acked || /* @__PURE__ */ new Map()).set(App.viewerKey(ws), ws);
    this.releaseIfReady(ws.i);
  }
  /**
   * Starts the waiting track once no screen is still loading it. A wait that no longer applies
   * (another track, a seek, a pause, or its time is up) is dropped.
   * @param {string} instanceId
   */
  releaseIfReady(instanceId) {
    const player = this.videoPlayers[instanceId];
    const gate = player && player.readyGate;
    if (!gate) return;
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const track = player.playlist[player.currentTrack];
    if (!track || track.link !== gate.link || player.paused || player.lastStartTime !== gate.start || now >= gate.deadline) {
      player.readyGate = null;
      return;
    }
    if (gate.waiting.size) return;
    player.readyGate = null;
    const start2 = now + (gate.lead > 0 ? gate.lead : READY_LEAD_S);
    if (start2 >= player.lastStartTime) return;
    player.lastStartTime = start2;
    player.currentTime = now - start2;
    console.log(`[READY] Every screen loaded "${track.title || track.link}" in ${(now - gate.since).toFixed(1)}s; starting it in ${(start2 - now).toFixed(1)}s for ${roomForLog(instanceId)}.`);
    player.sockets.forEach((socket) => {
      this.send(socket, Commands.READY_START, {
        link: track.link,
        newLastStartTime: player.lastStartTime,
        newCurrentTime: player.currentTime
      });
    });
    this.savePlayerState(instanceId).catch((e) => console.error(`[READY] Could not save ${roomForLog(instanceId)}:`, e));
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
  async setLivePosition(ws, data) {
    const player = this.videoPlayers[ws.i];
    const req = data;
    const position = req && Number(req.position);
    if (!player || !req || typeof req.link !== "string" || !(position > 0 && position < 10 * 365 * 24 * 3600)) return;
    if (ws.type !== "player" || !ws.u || this.blacklist.has(ws.u.id)) return;
    const track = player.playlist[player.currentTrack];
    if (!track || track.link !== req.link || !this.getYoutubeId(track.link) || track.duration || track.liveStart) return;
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const roomAt = player.paused ? player.currentTime || 0 : now - player.lastStartTime;
    if (!track.live) {
      if (!this.liveChecks) this.liveChecks = /* @__PURE__ */ new WeakMap();
      let check = this.liveChecks.get(track);
      if (!check || check.done && !check.live && check.tries < LIVE_CHECK_TRIES && now - check.at >= LIVE_CHECK_GAP_S) {
        const c = check = { tries: (check ? check.tries : 0) + 1, at: now, done: false, live: false };
        c.result = videoById(this.getYoutubeId(track.link)).then((v) => Boolean(v && v.live === true), () => false).then((live2) => {
          c.done = true;
          c.live = !!live2;
          return c.live;
        });
        this.liveChecks.set(track, c);
      }
      const live = await check.result;
      if (!live) {
        console.log(`[LIVE] ${track.link} was reported live, but YouTube doesn't say it is (check ${check.tries} of ${LIVE_CHECK_TRIES}).`);
        return;
      }
      if (player.playlist[player.currentTrack] !== track || track.liveStart) return;
    }
    track.live = true;
    track.liveStart = now - position;
    player.liveTrack = track;
    player.readyGate = null;
    const later = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const roomNow = player.paused ? player.currentTime || 0 : later - player.lastStartTime;
    player.currentTime = Math.min(later - track.liveStart, Math.max(0, roomNow + position - roomAt));
    player.lastStartTime = later - player.currentTime;
    player.sockets.forEach((socket) => {
      this.send(socket, Commands.LIVE_POSITION, {
        link: track.link,
        liveStart: track.liveStart,
        paused: !!player.paused,
        newLastStartTime: player.lastStartTime,
        newCurrentTime: player.currentTime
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
  async setLyrics(ws, data) {
    const player = this.videoPlayers[ws.i];
    const ask = data || {};
    const current = () => player && player.playlist[player.currentTrack];
    const track = current();
    if (!player || !track || !ws.u || !ws.u.id || track.link !== ask.link) return;
    const singer = () => player.isKaraoke && track.user && track.user.id || null;
    const allowed = () => (singer() || player.host.id) === ws.u.id;
    if (!allowed()) {
      this.send(ws, Commands.ERROR, { message: singer() ? "Only the singer can change the lyrics." : "Only the host can change the lyrics." });
      return;
    }
    const now = track.lyrics || {};
    const shift = Number(ask.shift);
    if (ask.reset === true) track.lyrics = {};
    else if (ask.list === true) {
      let list = [];
      let error = "";
      try {
        list = (await lyrics.options(track.title || "", track.duration || 0)).map((m) => ({
          id: m.id,
          track: m.track.slice(0, 120),
          artist: m.artist.slice(0, 120),
          duration: Math.round(m.duration),
          first: m.lines[0][2].slice(0, 120),
          from: m.from
        }));
      } catch (e) {
        error = e.message;
      }
      this.send(ws, Commands.LYRICS_LIST, { link: track.link, list, ...error ? { error } : {} });
      return;
    } else if (ask.next === true || ask.id !== void 0) {
      try {
        const list = await lyrics.options(track.title || "", track.duration || 0);
        if (current() !== track || !allowed()) return;
        const picked = list.find((m) => m.id === ask.id);
        if (ask.next !== true && !picked) {
          this.send(ws, Commands.ERROR, { message: "Those lyrics aren't there any more. Pick others." });
          return;
        }
        if (!picked && list.length < 2) {
          this.send(ws, Commands.ERROR, { message: list.length ? "There are no other lyrics for this song." : "No timed lyrics were found for this song." });
          return;
        }
        const at = Math.max(0, list.findIndex((m) => m.id === now.id));
        track.lyrics = { id: (picked || list[(at + 1) % list.length]).id };
      } catch (error) {
        this.send(ws, Commands.ERROR, { message: error.message });
        return;
      }
    } else if (Number.isFinite(shift) && Math.abs(shift) <= 60) {
      const offset = Math.round(((track.lyrics && track.lyrics.offset || 0) + shift) * 100) / 100;
      track.lyrics = { ...track.lyrics, offset: Math.max(-120, Math.min(120, offset)) };
    } else return;
    player.sockets.forEach((socket) => this.send(socket, Commands.LYRICS_CHANGED, { link: track.link, lyrics: track.lyrics }));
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
  async search(data, ws) {
    const isObject = Boolean(data && typeof data === "object");
    const queryObj = isObject ? data : null;
    const raw = String((queryObj ? queryObj.term : data) || "").trim();
    let term = raw.slice(0, 500);
    const source = queryObj && typeof queryObj.source === "string" && ["archive", "tubi", "nasa", "eso", "esodome", "shoutcast", "radiobrowser", "somafm", "internetradio", "screen", "beatsaver", "archiveaudio", "audius", "mixcloud", "hayasaka"].includes(queryObj.source) ? queryObj.source : "youtube";
    if (source === "screen" && term && !/^(https?:\/\/|www\.)/i.test(term)) {
      term = `https://screen.sdq.st:8443/?room=${encodeURIComponent(term.slice(0, 100))}`;
    }
    const rawId = queryObj ? queryObj.searchId : void 0;
    const tag = typeof rawId === "number" && Number.isFinite(rawId) || typeof rawId === "string" && rawId.length <= 64 ? { searchId: rawId } : void 0;
    const results = (videos2) => {
      const { items, skipped } = media.filterMature(ws, videos2);
      this.send(ws, Commands.SEARCH_RESULTS, items, Object.assign({}, tag, skipped ? { hidden: skipped } : {}));
    };
    const fail = (message) => {
      results([]);
      this.send(ws, Commands.ERROR, { message }, tag);
    };
    if (!term) {
      results([]);
      return;
    }
    if (/^(https?:\/\/|www\.)/i.test(raw) && raw.length > 500) {
      fail("That link is too long.");
      return;
    }
    const detected = media.detect(term);
    if (detected && detected.type !== "youtube") {
      if (!media.allowedFor(ws, term)) {
        fail(media.UNTRUSTED_MESSAGE);
        return;
      }
      try {
        const found = (await media.resolveMediaLinks(term)).map((v) => v && typeof v.mature !== "boolean" && MediaSources.needsRating(media.detect(v.link || "")) ? { ...v, mature: true } : v);
        results(found);
        if (found.length && !media.filterMature(ws, found).items.length) this.send(ws, Commands.ERROR, { message: media.matureMessage(term) }, tag);
      } catch (error) {
        fail(error.message);
      }
      return;
    }
    const videoId = source !== "youtube" && !/^(https?:\/\/|www\.)/i.test(term) ? false : this.getYoutubeId(term);
    if (videoId) {
      try {
        const videoDetails = await videoById(videoId);
        results(videoDetails ? [videoDetails] : []);
      } catch (error) {
        console.error(`Error fetching video by URL (${JSON.stringify(term)}):`, error.message);
        fail(error.message);
      }
      return;
    }
    if (/^(https?:\/\/|www\.)/i.test(term)) {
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
    if (source === "tubi" || source === "nasa") {
      const name = source === "tubi" ? "Tubi" : "NASA+";
      try {
        const videos2 = source === "tubi" ? await streaming.searchTubi(term) : await streaming.searchNasa(term);
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${videos2.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
        results(videos2);
      } catch (error) {
        console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, error.message);
        fail(`${name} search failed. Try again in a moment.`);
      }
      return;
    }
    const radioSearches = {
      shoutcast: ["Shoutcast", radio.searchShoutcast],
      radiobrowser: ["Radio Browser", radio.searchRadioBrowser],
      somafm: ["SomaFM", radio.searchSomaFM],
      internetradio: ["internet-radio.com", radio.searchInternetRadio]
    };
    if (radioSearches[source]) {
      const [name, searchFn] = radioSearches[source];
      try {
        const stations = await searchFn(term);
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${stations.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
        results(stations);
      } catch (error) {
        console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, error.message);
        fail(`${name} search failed. Try again in a moment.`);
      }
      return;
    }
    if (source === "archiveaudio" || source === "audius" || source === "mixcloud" || source === "hayasaka") {
      const name = { archiveaudio: "Internet Archive", audius: "Audius", mixcloud: "Mixcloud", hayasaka: "Hayasaka" }[source];
      try {
        const songs = source === "archiveaudio" ? await archive.searchAudio(term) : await music.search(source, term);
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${songs.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
        results(songs);
      } catch (error) {
        console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, error.message);
        fail(`${name} search failed. Try again in a moment.`);
      }
      return;
    }
    if (source === "beatsaver") {
      try {
        const songs = await beatsaver.search(term);
        console.log(`[SEARCH] beatsaver ${JSON.stringify(term)}: ${songs.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
        results(songs);
      } catch (error) {
        console.error(`Error searching BeatSaver for ${JSON.stringify(term)}:`, error.message);
        fail("BeatSaver search failed. Try again in a moment.");
      }
      return;
    }
    if (source === "eso" || source === "esodome") {
      try {
        const videos2 = await eso.search(term, source === "esodome");
        console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${videos2.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
        results(videos2);
      } catch (error) {
        console.error(`Error searching ESO for ${JSON.stringify(term)}:`, error.message);
        fail("ESO search failed. Try again in a moment.");
      }
      return;
    }
    if (source === "archive") {
      try {
        const videos2 = await archive.search(term);
        console.log(`[SEARCH] archive ${JSON.stringify(term)}: ${videos2.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
        results(videos2);
      } catch (error) {
        console.error(`Error searching the Internet Archive for ${JSON.stringify(term)}:`, error.message);
        fail("Internet Archive search failed. Try again in a moment.");
      }
      return;
    }
    const { videos, via } = await searchVideos(term);
    console.log(`[SEARCH] ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms via ${via} (socket type: ${ws.type || "N/A"}).`);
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
  onlyIfHost(ws, callback, locked, inKaraoke = false) {
    if (ws.u && ws.u.id && ws.i) {
      const player = this.videoPlayers[ws.i];
      const open = locked === false && (!player || !player.isKaraoke || inKaraoke);
      if (player && (player.host.id === ws.u.id || open)) {
        const failed = (err) => {
          console.error(`[ERROR] Action by ${App.who(ws.u)} in ${roomForLog(ws.i)} failed:`, err);
          try {
            this.send(ws, Commands.ERROR, { message: "That didn't work. Try again." });
          } catch (e) {
          }
        };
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
  async tickAllInstances() {
    for (const instanceId in this.videoPlayers) {
      const player = this.videoPlayers[instanceId];
      if (player.playlist.length) {
        const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
        if (!player.paused) {
          player.currentTime = now - player.lastStartTime;
        }
        if (player.readyGate) this.releaseIfReady(instanceId);
        const track = player.playlist[player.currentTrack];
        if (track !== player.liveTrack) {
          const changed = player.liveTrack !== void 0;
          const seeked = player.seekedTrack === track;
          player.liveTrack = track;
          player.seekedTrack = null;
          if (changed && !seeked && track && track.live && track.liveStart && !player.paused) {
            player.lastStartTime = track.liveStart;
            player.currentTime = now - track.liveStart;
            player.sockets.forEach((socket) => {
              this.send(socket, Commands.LIVE_POSITION, {
                link: track.link,
                liveStart: track.liveStart,
                paused: false,
                newLastStartTime: player.lastStartTime,
                newCurrentTime: player.currentTime
              });
            });
          }
        }
        const SYNC_INTERVAL_SECONDS = 15;
        if (!player.lastSyncTime || now - player.lastSyncTime > SYNC_INTERVAL_SECONDS) {
          player.lastSyncTime = now;
          player.sockets.forEach((socket) => {
            if (socket.type === "player") {
              this.syncWsTime(socket, instanceId);
            }
          });
        }
        while (!player.paused) {
          if (!player.playlist.length) break;
          const current = player.playlist[player.currentTrack];
          const trackDuration = (current ? current.duration || 0 : 0) / 1e3;
          if (current && trackDuration > 0 && player.currentTime > trackDuration) {
            if (player.isKaraoke) {
              if (player.autoAdvance && player.singers.some(karaokeHandler.isApproved)) {
                await karaokeHandler.playNextKaraokeSong(this, instanceId);
              } else {
                await hostHandler.internalStop(this, instanceId);
              }
              break;
            } else {
              if (player.canVote) {
                const finishedTrackIndex = player.currentTrack;
                player.playlist.splice(finishedTrackIndex, 1);
                if (player.playlist.length === 0) {
                  await hostHandler.internalStop(this, instanceId);
                } else {
                  player.currentTrack = 0;
                  player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
                  player.currentTime = 0;
                  this.holdForReady(player);
                  player.sockets.forEach((socket) => {
                    this.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
                  });
                  await this.savePlayerState(instanceId);
                }
              } else {
                player.currentTime -= trackDuration;
                player.lastStartTime += trackDuration;
                player.currentTrack = (player.currentTrack + 1) % player.playlist.length;
                this.resetBrowserIfNeedBe(player, player.currentTrack);
                if (player.currentTime < 1) this.holdForReady(player);
                player.sockets.forEach((socket) => {
                  this.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
                });
                await this.savePlayerState(instanceId);
              }
            }
          } else {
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
  tickNowPlaying(player) {
    const track = player.playlist.length ? player.playlist[player.currentTrack] : null;
    const link = track && radio.nowPlayingKind(track.link) && !(track.duration > 0) ? track.link : "";
    if (!link || player.paused || !player.sockets.length) {
      if (player.nowPlaying && player.nowPlaying.link !== link) player.nowPlaying = null;
      return;
    }
    const now = Date.now();
    if (!player.nowPlayingBusy && (!player.nowPlaying || player.nowPlaying.link !== link || now >= player.nowPlaying.next)) {
      player.nowPlayingBusy = true;
      radio.nowPlaying(link).catch(() => null).then((found) => {
        player.nowPlayingBusy = false;
        const current = player.playlist[player.currentTrack];
        if (!current || current.link !== link) return;
        const at = Date.now();
        const next = found && found.endsAt > 0 ? Math.min(Math.max(found.endsAt + 2e3, at + NOW_PLAYING_MIN_S * 1e3), at + NOW_PLAYING_MAX_S * 1e3) : at + NOW_PLAYING_POLL_S * 1e3;
        player.nowPlaying = { link, text: found && found.text || "", at, next };
      });
    }
    const np = player.nowPlaying;
    if (!np || np.link !== link) return;
    const key = `${np.link}
${player.lastStartTime}
${np.text}`;
    player.sockets.forEach((socket) => {
      if (socket.nowPlayingSent === key) return;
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
  resetBrowserIfNeedBe(player, index) {
    const users = [...new Set(player.sockets.map((ws) => ws.u.id))];
    users.forEach((uid) => {
      const userSockets = player.sockets.filter((ws) => ws.u.id === uid);
      userSockets.forEach((socket) => {
        if (socket.type === "space") {
          if (player.playlist[index].is_youtube_website) {
            this.send(socket, Commands.SET_BROWSER_URL, player.playlist[index]);
          } else {
            const videoPlayer = userSockets.filter((ws) => ws.type === "player");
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
  async handleVideoUnavailable(data, ws) {
    const player = this.videoPlayers[ws.i];
    if (!player) return;
    const req = data;
    const blockedVideo = player.playlist.find((v) => v.link === req.link);
    if (!blockedVideo) return;
    console.log(`Video '${blockedVideo.title}' is unavailable for ${ws.u.name}. Searching for alternative.`);
    if (!this.getYoutubeId(blockedVideo.link)) return;
    const { videos } = await searchVideos(blockedVideo.title);
    if (videos.length > 0) {
      const alternative = videos.find((v) => v.link !== blockedVideo.link) || videos[0];
      console.log(`Found alternative: '${alternative.title}'. Prompting host.`);
      const hostSockets = player.sockets.filter((s) => s.u.id === player.host.id);
      if (hostSockets.length > 0) {
        hostSockets.forEach((socket) => {
          this.send(socket, Commands.SHOW_REPLACE_PROMPT, {
            original: blockedVideo,
            alternative
            // This is a raw scraper object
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
  async handleReplaceVideo(data, ws) {
    this.onlyIfHost(ws, async () => {
      const player = this.videoPlayers[ws.i];
      if (!player) return;
      const { originalLink, alternativeVideo } = data;
      const videoIndex = player.playlist.findIndex((v) => v.link === originalLink);
      if (videoIndex > -1) {
        const originalVideo = player.playlist[videoIndex];
        const newVideo = this._createVideoObject(alternativeVideo, originalVideo.user, "scraper");
        player.playlist[videoIndex] = newVideo;
        console.log(`Host ${ws.u.name} replaced '${originalVideo.title}' with '${newVideo.title}'.`);
        const wasCurrentTrack = videoIndex === player.currentTrack;
        if (wasCurrentTrack) {
          player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
          player.currentTime = 0;
          this.holdForReady(player);
          player.sockets.forEach((socket) => {
            this.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
          });
        } else {
          player.sockets.forEach((socket) => {
            this.send(socket, Commands.ITEM_REPLACED, { index: videoIndex, newVideo });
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
  getYoutubeId(url) {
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
  async createVideoPlayer(instanceId, user, ws, legacyId, resetAfter) {
    if (!this.videoPlayers[instanceId]) {
      let existingState = null;
      let copiedFrom = null;
      let keptLists = null;
      let keptResetMs = null;
      if (this.dbConnected) {
        try {
          let result = await models.PlayerState.findByPk(instanceId);
          const at = instanceId.indexOf(" room:");
          const code = at === -1 ? null : instanceId.slice(at + 6);
          if (!result && legacyId && code === legacyId) {
            result = await models.PlayerState.findByPk(legacyId);
            if (result) copiedFrom = legacyId;
          }
          if (result) {
            existingState = result.playerData;
            if (existingState.playlist && Array.isArray(existingState.playlist)) {
              const userMap = existingState.userMap || {};
              if (!existingState.userMap) {
                if (existingState.host) userMap[existingState.host.id] = existingState.host.name;
                existingState.playlist.forEach((video) => {
                  if (video.user) userMap[video.user.id] = video.user.name;
                });
              }
              const hydrate = (video) => {
                if (!video.thumbnail) {
                  const videoId = this.getYoutubeId(video.link);
                  video.thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "";
                }
                if (!video.user && video.userId && userMap[video.userId]) {
                  video.user = { id: video.userId, name: userMap[video.userId] };
                } else if (!video.user) {
                  video.user = { id: null, name: "Unknown" };
                }
                video.votes = 0;
                return video;
              };
              existingState.playlist = existingState.playlist.map(hydrate);
              if (existingState.savedPlaylist && Array.isArray(existingState.savedPlaylist.playlist)) {
                existingState.savedPlaylist.playlist = existingState.savedPlaylist.playlist.map(hydrate);
              }
              if (!existingState.host && existingState.hostId && userMap[existingState.hostId]) {
                existingState.host = { id: existingState.hostId, name: userMap[existingState.hostId] };
              }
            }
            console.log(`Loaded state for instance: ${roomForLog(instanceId)}`);
            const resetMs = existingState.resetAfterMs;
            const away = existingState.lastSeen ? Date.now() - existingState.lastSeen : 0;
            const departed = existingState.lastSeenOccupied !== true;
            if (resetMs && departed && away > resetMs) {
              console.log(`Instance ${roomForLog(instanceId)}: nobody here for ${Math.round(away / 6e4)} min (playlist-reset-after ${Math.round(resetMs / 6e4)} min). Starting afresh.`);
              keptLists = Array.isArray(existingState.lists) ? existingState.lists : [];
              keptResetMs = resetMs;
              existingState = null;
              copiedFrom = null;
            }
          }
        } catch (err) {
          console.error(`Error loading player state for instance ${roomForLog(instanceId)}:`, errorForLog(err));
        }
      }
      this.videoPlayers[instanceId] = {
        singers: [],
        playlist: [],
        votes: [],
        currentTrack: 0,
        currentTime: 0,
        locked: false,
        host: user,
        hostConnected: false,
        // Default to false. Will be set true upon "space" connection.
        sockets: [ws],
        autoAdvance: false,
        isKaraoke: false,
        // Default to playlist mode. Will be set by the client.
        canTakeOver: true,
        canVote: false,
        currentPlayerUrl: "",
        lastStartTime: (/* @__PURE__ */ new Date()).getTime() / 1e3,
        saveStateTimeout: null,
        // For debouncing database writes
        lastSyncTime: 0,
        paused: false,
        lists: [],
        // the room's shared saved lists (see playlistHandler.saveList)
        waiting: []
        // videos added while locked, waiting for the host (see playlistHandler.suggestVideo)
      };
      if (existingState) {
        Object.assign(this.videoPlayers[instanceId], existingState);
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
      if (resetAfter !== void 0) player.resetAfterMs = resetAfter;
      else if (keptLists) player.resetAfterMs = keptResetMs;
      if (existingState) this.savePlayerState(instanceId);
      if (keptLists) {
        player.lists = keptLists;
        this.savePlayerState(instanceId);
      }
      if (copiedFrom) {
        if (await this._performSave(instanceId)) {
          console.log(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, and saved it.`);
        } else {
          console.warn(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, but couldn't save it; the copy will be tried again next time.`);
        }
      }
      if (existingState && player.canTakeOver === false && player.host && this.blacklist.has(player.host.id)) {
        console.log(`Instance ${roomForLog(instanceId)} loaded with a blacklisted host. Enabling takeover.`);
        player.canTakeOver = true;
        this.savePlayerState(instanceId);
      }
      if (existingState && player.canTakeOver === false) {
        if (player.host) {
          console.log(`Instance ${roomForLog(instanceId)} loaded with takeover disabled. Starting 42s timer for host ${player.host.name}.`);
          player.takeoverTimeout = setTimeout(async () => {
            if (!player.hostConnected) {
              console.log(`Host for ${roomForLog(instanceId)} did not return. Enabling takeover.`);
              player.canTakeOver = true;
              this.updateClients(instanceId, "takeover-enabled");
              await this.savePlayerState(instanceId);
            }
          }, 42 * 1e3);
        }
      }
      if (!existingState) {
        this.videoPlayers[instanceId].hostConnected = true;
      }
      console.log(this.videoPlayers[instanceId].host.name, "is host");
    } else {
      const wasEmpty = this.videoPlayers[instanceId].emptySince != null;
      if (this.videoPlayers[instanceId].deleteTimeout) {
        console.log(`User reconnected to instance ${roomForLog(instanceId)}. Cancelling cleanup.`);
        clearTimeout(this.videoPlayers[instanceId].deleteTimeout);
        this.videoPlayers[instanceId].deleteTimeout = null;
      }
      this.videoPlayers[instanceId].emptySince = null;
      if (resetAfter !== void 0) this.videoPlayers[instanceId].resetAfterMs = resetAfter;
      if (!this.videoPlayers[instanceId].sockets.includes(ws)) {
        this.videoPlayers[instanceId].sockets.push(ws);
      }
      if (wasEmpty) this.savePlayerState(instanceId);
    }
    this.syncWsTime(ws, instanceId);
    this.send(ws, Commands.PLAYBACK_UPDATE, {
      video: this.getVideoObject(instanceId, { includePlaylist: true, includeSingers: true }),
      type: "initial-sync",
      version: VERSION
    });
  }
  /**
   * Sends the full player state payload to a client WebSocket (used on room join or desync refresh).
   *
   * @param {Object} ws - Client WebSocket.
   * @returns {void}
   */
  sendFullState(ws) {
    if (!ws.i || !this.videoPlayers[ws.i]) return;
    this.syncWsTime(ws, ws.i);
    this.send(ws, Commands.PLAYBACK_UPDATE, {
      video: this.getVideoObject(ws.i, { includePlaylist: true, includeSingers: true }),
      type: "initial-sync",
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
  getVideoObject(instanceId, { includePlaylist = true, includeSingers = false } = {}) {
    if (this.videoPlayers[instanceId]) {
      const player = this.videoPlayers[instanceId];
      const videoObject = {
        currentTime: player.currentTime,
        currentTrack: player.currentTrack,
        lastStartTime: player.lastStartTime,
        locked: player.locked,
        canTakeOver: player.canTakeOver,
        canVote: player.canVote,
        host: player.host,
        duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration / 1e3 : 0,
        autoAdvance: player.autoAdvance,
        // Ensure autoAdvance state is always included
        isKaraoke: !!player.isKaraoke,
        paused: player.paused
      };
      if (includePlaylist) {
        videoObject.playlist = player.playlist;
        videoObject.lists = player.lists || [];
        videoObject.waiting = playlistHandler.waitingFor(player);
      }
      if (includeSingers && player.singers) {
        videoObject.players = player.singers.map((s) => ({
          name: s.user.name,
          p: s.timestamp,
          id: s.user.id,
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
  syncWsTime(socket, key, data = {}) {
    const asker = socket.type === "player" || socket.type === "space" && data && data.native === true;
    if (this.videoPlayers[key] && this.videoPlayers[key].playlist.length && asker) {
      const player = this.videoPlayers[key];
      const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
      const preciseCurrentTime = player.paused ? player.currentTime : now - player.lastStartTime;
      this.send(socket, Commands.SYNC_TIME, {
        currentTrack: player.currentTrack,
        clientTimestamp: data.clientTimestamp,
        currentTime: preciseCurrentTime,
        // Use the precise time
        duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration / 1e3 : 0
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
  async requestInstanceMode(ws, msg) {
    const player = this.videoPlayers[ws.i];
    if (!player) return;
    const karaoke = msg.data === "karaoke";
    if (!!player.isKaraoke === karaoke) return;
    if (msg.switch !== true) {
      const othersHere = player.sockets.some((s) => s !== ws && s.type === "space" && s.u && (!ws.u || s.u.id !== ws.u.id));
      if (othersHere) {
        console.log(`[MODE] ${App.who(ws.u)} is in ${karaoke ? "karaoke" : "playlist"} mode; ${roomForLog(ws.i)} stays in ${player.isKaraoke ? "karaoke" : "playlist"} mode.`);
        return;
      }
    }
    await this.setInstanceMode(ws.i, karaoke);
  }
  async setInstanceMode(instanceId, karaoke) {
    const player = this.videoPlayers[instanceId];
    if (!player || !!player.isKaraoke === karaoke) return;
    console.log(`Instance ${roomForLog(instanceId)} switching to ${karaoke ? "karaoke" : "playlist"} mode.`);
    player.gen = (player.gen || 0) + 1;
    player.votes = [];
    player.currentTime = 0;
    player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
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
    player.paused = false;
    if (player.playlist.length) {
      this.updateClients(instanceId, "mode-changed", { includeSingers: true });
      this.resetBrowserIfNeedBe(player, player.currentTrack);
      player.sockets.forEach((socket) => {
        this.send(socket, Commands.TRACK_CHANGED, {
          newTrackIndex: player.currentTrack,
          track: player.playlist[player.currentTrack],
          paused: player.paused,
          newLastStartTime: player.lastStartTime,
          playlist: player.playlist
        });
      });
    } else {
      this.updateClients(instanceId, "stop", { includeSingers: true });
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
  updateClients(instanceId, type, options = {}) {
    if (this.videoPlayers[instanceId]) {
      const player = this.videoPlayers[instanceId];
      if (player.isKaraoke && options.includeSingers === void 0) {
        options.includeSingers = true;
      }
      const video = this.getVideoObject(instanceId, options);
      player.sockets.forEach((socket) => {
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
  broadcastSingerList(instanceId) {
    const player = this.videoPlayers[instanceId];
    if (!player) return;
    const singers = player.singers.map((s) => ({
      name: s.user.name,
      p: s.timestamp,
      id: s.user.id,
      v: s.video,
      a: karaokeHandler.isApproved(s)
    }));
    player.sockets.forEach((socket) => this.send(socket, Commands.SINGER_LIST_UPDATED, { players: singers }));
  }
}
const app = new App();
async function start() {
  try {
    const { dbConnected } = await initializeDatabase();
    app.dbConnected = dbConnected;
    await app.blacklist.load();
    await app.lyricsMemory.load();
    const cleanupIntervalMs = 24 * 60 * 60 * 1e3;
    app.cleanupLoop = setInterval(() => app.cleanupInactiveInstances(), cleanupIntervalMs);
    app.setupWebserver();
    app.mainLoop = setInterval(() => app.tickAllInstances(), 1e3);
    const port = process.env.PORT || 3e3;
    app.server.listen(port, () => {
      app.attachWebsocketListeners();
      console.log(`Video Player started and listening on port ${port}.${VERSION ? ` Version ${VERSION}.` : ""}`);
      setTimeout(() => getInnertube().catch(() => {
      }), 1e3);
    });
  } catch (err) {
    console.error("Failed to start application:", err);
    process.exit(1);
  }
}
start();
module.exports = app;
