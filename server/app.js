// Generated from src/server/app.ts by `npm run build`. Do not edit directly.

// src/server/app/deps.ts
var { WebSocketServer } = require("ws");
var { roomForLog, errorForLog } = require("./room-log.js");
var express = require("express");
var compression = require("compression");
var http = require("http");
var path = require("path");
var { searchVideos, videoById } = require("./youtube/search.js");
var youtubeHls = require("./youtube/hls.js");
var { getInnertube } = require("./youtube/youtubeiService.js");
var archive = require("./archive.js");
var streaming = require("./streaming.js");
var eso = require("./eso.js");
var beatsaver = require("./beatsaver.js");
var music = require("./music.js");
var peertube = require("./peertube.js");
var owncast = require("./owncast.js");
var lyrics = require("./lyrics.js");
var LyricsMemory = require("./lyrics-memory.js");
var radio = require("./radio.js");
var media = require("./media.js");
var MediaSources = require("../public/media-sources.js");
var Commands = require("../public/commands.js");
var playlistHandler = require("./handlers/playlistHandler.js");
var karaokeHandler = require("./handlers/karaokeHandler.js");
var hostHandler = require("./handlers/hostHandler.js");
var { Op } = require("sequelize");
var { initializeDatabase } = require("./db.js");
var models = require("./models");
var { Blacklist } = require("./blacklist.js");
var PasteCodes = require("./paste.js");
var SharedLogs = require("./logs.js");
var VERSION = require("./version.js");
var buildStamp = require("./build-stamp.js");
var traffic = require("./traffic.js");

// src/server/app/settings.ts
var READY_DELAY_DEFAULT_S = 8;
var READY_DELAY_MAX_S = 15;
var READY_LEAD_S = 2;
var LIVE_CHECK_TRIES = 3;
var MIN_MEDIA_DURATION_S = 1;
var NOW_PLAYING_POLL_S = 15;
var NOW_PLAYING_MIN_S = 10;
var NOW_PLAYING_MAX_S = 5 * 60;
var LIVE_CHECK_GAP_S = 20;
var ROOM_KEEP_DAYS = 7;
var ROOM_KEEP_MS = ROOM_KEEP_DAYS * 24 * 60 * 60 * 1e3;
var RESET_AFTER_MIN_MS = 6 * 60 * 1e3;

// src/server/app/web.ts
function setupWebserver(app2) {
  app2.app = express();
  app2.server = http.createServer({ maxHeaderSize: 64 * 1024 }, app2.app);
  app2.wss = new WebSocketServer({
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
  app2.server.on("upgrade", (request, socket, head) => {
    app2.wss.handleUpgrade(request, socket, head, (ws) => {
      app2.wss.emit("connection", ws, request);
    });
  });
  app2.app.set("trust proxy", 1);
  app2.app.use(traffic.middleware());
  app2.app.use(compression());
  app2.blacklist.setupRoutes(app2.app);
  app2.pasteCodes.setupRoutes(app2.app);
  app2.sharedLogs.setupRoutes(app2.app);
  app2.sharedLogs.setupAdminRoutes(app2.blacklist.adminRouter);
  app2.app.get("/api/stream", async (req, res) => {
    const link = String(req.query.link || "");
    if (link.length > media.MAX_LINK_LENGTH) {
      res.status(422).json({ error: "That link is too long." });
      return;
    }
    try {
      const kind = media.detect(link);
      res.set("Cache-Control", "no-store").json(await (kind && kind.type === "radio" ? radio.streamFor(link) : kind && kind.type === "beatsaver" ? beatsaver.streamFor(link) : kind && kind.type === "peertube" ? peertube.streamFor(link) : kind && kind.type === "owncast" ? owncast.streamFor(link) : kind && (kind.type === "audius" || kind.type === "hayasaka" || kind.type === "monochrome") ? music.streamFor(link) : streaming.streamFor(link)));
    } catch (e) {
      res.status(422).json({ error: e.message || "Couldn't find that video's stream." });
    }
  });
  let lyricsAsks = /* @__PURE__ */ new Map();
  let lyricsMinute = 0;
  app2.app.get("/api/lyrics", async (req, res) => {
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
  app2.app.get("/api/rating", async (req, res) => {
    const link = String(req.query.link || "").slice(0, 1e3);
    try {
      res.set("Cache-Control", "no-store").json({ mature: await media.isMature(link) });
    } catch (e) {
      res.status(422).json({ error: e.message || "Couldn't look that video's rating up." });
    }
  });
  app2.app.get("/api/tubi-picture", async (req, res) => {
    try {
      const { type, body } = await streaming.tubiPictureFile(String(req.query.u || "").slice(0, 600));
      res.set({ "Content-Type": type, "Cache-Control": "public, max-age=604800" }).send(body);
    } catch (e) {
      res.status(404).set("Cache-Control", "no-store").json({ error: e.message || "Couldn't get that picture." });
    }
  });
  const queued = (link) => Object.values(app2.videoPlayers).some((p) => p && Array.isArray(p.playlist) && p.playlist.some((t) => t && t.link === link));
  app2.app.get("/api/radio", (req, res) => {
    radio.relay(req, res, queued).catch((e) => {
      console.warn("[RADIO] Relay failed:", e && e.message);
      if (!res.headersSent) res.status(502).json({ error: "Couldn't relay that station." });
      else res.destroy();
    });
  });
  youtubeHls.setupRoutes(app2.app);
  app2.app.use(buildStamp.middleware(path.join(__dirname, "..", "public"), VERSION));
  app2.app.use(express.static(path.join(__dirname, "..", "public"), {
    // (media-players.js and the languages carry no mark, so they come from here.)
    setHeaders: (res, file) => res.set("Cache-Control", /\.js$/.test(file) ? buildStamp.cacheControl(res.req, VERSION) : "no-cache")
  }));
}

// src/server/app/connections.ts
function attachWebsocketListeners(app2) {
  app2.wss.on("connection", async (rawWs, req) => {
    const ws = rawWs;
    ws.t = (/* @__PURE__ */ new Date()).getTime();
    traffic.track(req.socket);
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });
    ws.on("error", (e) => {
      console.log(`Connection error from ${App.who(ws.u || null)}:`, errorForLog(e));
    });
    ws.on("message", async (message) => {
      let msg;
      try {
        msg = JSON.parse(String(message));
      } catch (e) {
        return;
      }
      if (!msg || typeof msg !== "object" || typeof msg.path !== "string") return;
      if (msg.path === Commands.HEARTBEAT) return app2.send(ws, Commands.HEARTBEAT);
      if (msg.path !== "spatial" && msg.path !== "playback-update") {
        const who = ws.u || msg.path === "instance" && msg.u || null;
        const where = ws.i || msg.path === "instance" && msg.data || "unset";
        console.log(`[CMD] ${msg.path} from ${App.who(who)} for instance ${roomForLog(where)}`);
      }
      try {
        await app2.parseMessage(msg, ws);
      } catch (e) {
        console.log(`Parse error in ${msg.path.slice(0, 40)} from ${App.who(ws.u || null)} for instance ${roomForLog(ws.i || "unset")}:`, errorForLog(e));
      }
    });
    ws.on("close", (code, reason) => {
      app2.handleClose(ws, code, reason);
    });
  });
  const interval = setInterval(() => {
    app2.wss.clients.forEach(function each(rawWs) {
      const ws = rawWs;
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 3e4);
  app2.server.on("close", () => {
    clearInterval(app2.mainLoop);
    clearInterval(interval);
    clearInterval(app2.cleanupLoop);
    traffic.stop();
  });
  traffic.start();
}
function handleClose(app2, ws, code, reason) {
  app2.pasteCodes.drop(ws);
  const reasonString = reason && reason.length > 0 ? reason.toString() : "No reason given";
  console.log(`${App.who(ws.u)} disconnected from ${ws.type || "N/A"}. Code: ${code}, Reason: ${reasonString}`);
  const instanceId = ws.i;
  if (!instanceId || !app2.videoPlayers[instanceId]) {
    return;
  }
  const videoPlayer = app2.videoPlayers[instanceId];
  const wasHostSocket = ws.u && videoPlayer.host.id === ws.u.id;
  const wasSpaceSocket = ws.type === "space";
  videoPlayer.sockets = videoPlayer.sockets.filter((_ws) => _ws !== ws);
  if (videoPlayer.readyGate && App.isScreenSocket(ws)) {
    const key = App.viewerKey(ws);
    const left = videoPlayer.sockets.filter((s) => App.isScreenSocket(s) && App.viewerKey(s) === key);
    if (!left.length) {
      videoPlayer.readyGate.waiting.delete(key);
      app2.releaseIfReady(instanceId);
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
          app2.updateClients(instanceId, "takeover-enabled", { includePlaylist: false });
          await app2.savePlayerState(instanceId);
        }
      }, 42 * 1e3);
    }
  }
  if (ws.u && !videoPlayer.sockets.some((s) => s.u && s.u.id === ws.u.id)) {
    const voteCount = videoPlayer.votes.length;
    videoPlayer.votes = videoPlayer.votes.filter((vote) => vote.u.id !== ws.u.id);
    if (voteCount > videoPlayer.votes.length) {
      app2.updateVotes(instanceId);
      videoPlayer.sockets.forEach((socket) => {
        app2.send(socket, Commands.PLAYLIST_UPDATED, { playlist: videoPlayer.playlist, currentTrack: videoPlayer.currentTrack });
      });
    }
  }
  app2.updateClients(instanceId, "user-left", { includePlaylist: false });
  if (videoPlayer.sockets.length === 0) {
    videoPlayer.emptySince = Date.now();
    app2.savePlayerState(instanceId);
    console.log(`Instance ${roomForLog(instanceId)} is empty. Scheduling cleanup in 3 minutes.`);
    clearTimeout(videoPlayer.deleteTimeout);
    const timer = videoPlayer.deleteTimeout = setTimeout(async () => {
      console.log(`Cleaning up inactive instance: ${roomForLog(instanceId)}`);
      clearTimeout(videoPlayer.saveStateTimeout);
      await app2._performSave(instanceId);
      if (app2.videoPlayers[instanceId] === videoPlayer && videoPlayer.sockets.length === 0 && videoPlayer.deleteTimeout === timer) {
        videoPlayer.deleteTimeout = null;
        delete app2.videoPlayers[instanceId];
      }
    }, 1e3 * 60 * 3);
  }
}
function send(app2, socket, path2, data, extra) {
  const payload = JSON.stringify(extra ? { path: path2, data, ...extra } : { path: path2, data });
  if (process.env.NODE_ENV !== "production" && path2 !== Commands.HEARTBEAT) {
    console.log(`[SEND] user: ${socket.u ? socket.u.name : "N/A"}, instance: ${roomForLog(socket.i) || "N/A"}, type: ${socket.type || "N/A"}, path: ${path2}, payload_size: ${payload.length}`);
  }
  traffic.message(path2, payload);
  socket.send(payload);
}
function localSkip(app2, ws, isForward) {
  const command = isForward ? Commands.SKIP_FORWARD : Commands.SKIP_BACK;
  app2.userScreens(ws).forEach((screen) => app2.send(screen, command));
}
function userScreens(app2, ws) {
  if (ws.user_video && ws.user_video.readyState === 1) return [ws.user_video];
  const player = app2.videoPlayers[ws.i];
  if (!player || !ws.u || ws.u.id == null) return [];
  return player.sockets.filter((s) => s.type === "space" && s.u && s.u.id === ws.u.id && s.readyState === 1);
}
function setAutoSync(app2, autoSync, ws) {
  app2.userScreens(ws).forEach((screen) => app2.send(screen, Commands.AUTO_SYNC, autoSync));
}
function sendBrowserClick(app2, click, video_ws) {
  if (app2.videoPlayers[video_ws.i]) {
    app2.videoPlayers[video_ws.i].sockets.forEach((ws) => {
      if (video_ws.u.id === ws.u.id && !ws.is_video_player) {
        app2.send(ws, Commands.CLICK_BROWSER, click);
      }
    });
  }
}
function getUserVideoPlayer(app2, new_ws) {
  if (app2.videoPlayers[new_ws.i]) {
    app2.videoPlayers[new_ws.i].sockets.forEach((ws) => {
      if (ws.is_video_player) {
        app2.setUserVideoPlayer(new_ws.u, ws);
      }
    });
  }
}
function setUserVideoPlayer(app2, data, user_video) {
  if (app2.videoPlayers[user_video.i]) {
    app2.videoPlayers[user_video.i].sockets.forEach((ws) => {
      if (ws.u && ws.u.id === user_video.u.id) {
        ws.user_video = user_video;
      }
    });
  }
}

// src/server/app/messages.ts
async function parseMessage(app2, msg, ws) {
  if (process.env.NODE_ENV !== "production") {
    console.log(`[RECV] user: ${ws.u ? ws.u.name : "N/A"}, instance: ${roomForLog(ws.i) || "N/A"}, type: ${ws.type || "N/A"}, path: ${msg.path}`);
  }
  if (app2.blacklist.refuses(msg, ws)) {
    console.log(`[BLACKLIST] Ignored ${msg.path} from ${ws.u ? ws.u.name : "unknown"} (${ws.u ? ws.u.id : "N/A"}).`);
    return;
  }
  if (ws.joining && msg.path !== Commands.INSTANCE) {
    await ws.joining;
    if (ws.readyState === 3) return;
  }
  switch (msg.path) {
    case Commands.INSTANCE:
      if (msg.u && !Object.prototype.hasOwnProperty.call(Object.prototype, String(msg.data))) {
        const instanceId = msg.data;
        ws.u = msg.u;
        ws.i = instanceId;
        ws.allowUntrusted = msg.untrusted === true;
        ws.allowMature = msg.mature === true || ws.allowUntrusted;
        const resetAfter = msg.resetAfter === void 0 ? void 0 : App.resetAfterMs(msg.resetAfter);
        const joining = app2.createVideoPlayer(instanceId, msg.u, ws, typeof msg.legacy === "string" ? msg.legacy : null, resetAfter);
        const joined = ws.joining = joining.catch(() => {
        });
        try {
          await joining;
        } finally {
          if (ws.joining === joined) ws.joining = null;
        }
        if (ws.readyState === 3) {
          app2.handleClose(ws, 1006, "");
          break;
        }
        const readyDelay = App.readyDelay(msg.readyDelay);
        if (readyDelay !== null && app2.videoPlayers[instanceId]) app2.videoPlayers[instanceId].readyDelay = readyDelay;
        app2.blacklist.seen(msg.u, instanceId);
        app2.blacklist.tell(ws);
        console.log(`${App.who(msg.u)} connected ${roomForLog(instanceId)} host: ${App.who(app2.videoPlayers[instanceId].host)}`);
        app2.getUserVideoPlayer(ws);
      } else {
        app2.send(ws, "error");
      }
      break;
    case Commands.SET_WS_TYPE:
      ws.type = msg.data;
      if (msg.u) ws.u = msg.u;
      const player = app2.videoPlayers[ws.i];
      if (player && player.clearedFor && ws.type === "space" && ws.u && msg.again !== true && player.clearedFor.delete(String(ws.u.id))) {
        app2.savePlayerState(ws.i);
      }
      if (player && player.host.id === ws.u.id && ws.type === "space") {
        clearTimeout(player.takeoverTimeout);
        player.takeoverTimeout = null;
        player.hostConnected = true;
        console.log(`${ws.u.name || "Unknown"} (host) returned to space, takeover not enabled.`);
      }
      break;
    case Commands.REQUEST_STATE:
      app2.sendFullState(ws);
      break;
    case Commands.SET_TIME:
      await hostHandler.setVideoTime(app2, ws, msg.data);
      break;
    case Commands.SET_TRACK:
      await hostHandler.setVideoTrack(app2, ws, msg.data);
      break;
    case Commands.TOGGLE_LOCK:
      await hostHandler.toggleLock(app2, ws, msg.data);
      break;
    case Commands.TOGGLE_CAN_TAKE_OVER:
      await hostHandler.toggleCanTakeOver(app2, ws, msg.data);
      break;
    case Commands.SET_CONTROL:
      await hostHandler.setControl(app2, ws, msg.data);
      break;
    case Commands.TAKE_OVER:
      await hostHandler.takeOver(app2, ws);
      break;
    case Commands.ADMIN_TAKE_OVER:
      await hostHandler.adminTakeOver(app2, ws);
      break;
    case Commands.TOGGLE_PAUSE:
      await hostHandler.togglePause(app2, ws);
      break;
    case Commands.ADD_TO_PLAYLIST:
      await playlistHandler.addToPlaylist(app2, ws, msg.data, msg.skipUpdate, msg.isYoutubeWebsite);
      break;
    case Commands.MOVE_PLAYLIST_ITEM:
      await playlistHandler.movePlaylistItem(app2, ws, msg.data);
      break;
    case Commands.REMOVE_PLAYLIST_ITEM:
      await playlistHandler.removePlaylistItem(app2, ws, msg.data);
      break;
    case Commands.SEARCH:
      await app2.search(msg.data, ws);
      break;
    case Commands.RADIO_CHECK: {
      const radioData = msg.data;
      const link = String(radioData && radioData.link || "");
      if (link.length > 1e3) {
        app2.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That station's link is too long." });
        break;
      }
      const kind = MediaSources.detect(link);
      if (!kind || kind.type !== "radio") {
        app2.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That isn't a radio station's link." });
        break;
      }
      radio.streamFor(link).then(
        () => app2.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: true }),
        (e) => app2.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: String(e && e.message || "Couldn't reach that radio station.") })
      );
      break;
    }
    case Commands.PASTE_CODE_REQUEST:
      app2.pasteCodes.issue(ws);
      break;
    case Commands.FROM_PLAYLIST:
      await playlistHandler.fromPlaylist(app2, ws, msg.data);
      break;
    case Commands.LIST_PREVIEW:
      await playlistHandler.previewList(app2, ws, msg.data);
      break;
    case Commands.SAVE_LIST:
      await playlistHandler.saveList(app2, ws, msg.data);
      break;
    case Commands.REMOVE_LIST:
      await playlistHandler.removeList(app2, ws, msg.data);
      break;
    case Commands.CLEAR_PLAYLIST:
      await playlistHandler.clearPlaylist(app2, ws, msg.skipUpdate);
      break;
    case Commands.SHUFFLE_PLAYLIST:
      await playlistHandler.shufflePlaylist(app2, ws);
      break;
    case Commands.USER_VIDEO_PLAYER:
      ws.is_video_player = true;
      app2.setUserVideoPlayer(msg.data, ws);
      break;
    case Commands.STOP:
      await hostHandler.stop(app2, ws);
      break;
    case Commands.AUTO_SYNC:
      app2.setAutoSync(msg.data, ws);
      break;
    case Commands.REQUEST_SYNC:
      app2.syncWsTime(ws, ws.i, msg.data);
      break;
    case Commands.CLICK_BROWSER:
      app2.sendBrowserClick(msg.data, ws);
      break;
    case Commands.TOGGLE_VOTE:
      await hostHandler.toggleVote(app2, ws);
      break;
    case Commands.SET_REPEAT:
      await hostHandler.setRepeat(app2, ws, msg.data);
      break;
    case Commands.DOWN_VOTE:
      await playlistHandler.setVote(app2, ws, msg.data, true);
      break;
    case Commands.UP_VOTE:
      await playlistHandler.setVote(app2, ws, msg.data, false);
      break;
    case Commands.ADD_TO_PLAYERS:
      await karaokeHandler.addToPlayers(app2, ws, msg.data);
      break;
    case Commands.REMOVE_FROM_PLAYERS:
      await karaokeHandler.removeFromPlayers(app2, ws, msg.data);
      break;
    case Commands.ADD_AND_PLAY:
      await playlistHandler.addAndPlay(app2, ws, msg.data);
      break;
    case Commands.ADD_AND_PLAY_NEXT:
      await playlistHandler.addAndPlayNext(app2, ws, msg.data);
      break;
    case Commands.MOVE_SINGER:
      await karaokeHandler.moveSinger(app2, ws, msg.data);
      break;
    case Commands.APPROVE_SINGER:
      await karaokeHandler.approveSinger(app2, ws, msg.data);
      break;
    case Commands.APPROVE_VIDEO:
      await playlistHandler.approveVideo(app2, ws, msg.data);
      break;
    case Commands.REJECT_VIDEO:
      await playlistHandler.rejectVideo(app2, ws, msg.data);
      break;
    case Commands.PLAY_KARAOKE_TRACK:
      await karaokeHandler.playKaraokeTrack(app2, ws, msg.data);
      break;
    case Commands.RESTART_SONG:
      await karaokeHandler.restartSong(app2, ws);
      break;
    case Commands.SET_LYRICS:
      await app2.setLyrics(ws, msg.data);
      break;
    case Commands.TOGGLE_AUTO_ADVANCE:
      await karaokeHandler.toggleAutoAdvance(app2, ws);
      break;
    case Commands.AUTO_SYNC_STATE_CHANGED:
      const playerInstance = app2.videoPlayers[ws.i];
      if (playerInstance) {
        playerInstance.sockets.forEach((socket) => {
          if (socket.u.id === ws.u.id && socket.type === "space") {
            app2.send(socket, Commands.AUTO_SYNC_STATE_CHANGED, msg.data);
          }
        });
      }
      break;
    case Commands.HOST_SKIP_BACK:
      await hostHandler.hostSkip(app2, ws, false);
      break;
    case Commands.HOST_SKIP_FORWARD:
      await hostHandler.hostSkip(app2, ws, true);
      break;
    case Commands.LOCAL_SKIP_BACK:
      app2.localSkip(ws, false);
      break;
    case Commands.LOCAL_SKIP_FORWARD:
      app2.localSkip(ws, true);
      break;
    case Commands.SET_INSTANCE_MODE:
      await app2.requestInstanceMode(ws, msg);
      break;
    case Commands.VIDEO_UNAVAILABLE:
      await app2.handleVideoUnavailable(msg.data, ws);
      break;
    case Commands.REPLACE_VIDEO:
      await app2.handleReplaceVideo(msg.data, ws);
      break;
    case Commands.MEDIA_DURATION:
      await app2.setMediaDuration(ws, msg.data);
      break;
    case Commands.LIVE_POSITION:
      await app2.setLivePosition(ws, msg.data);
      break;
    case Commands.TRACK_READY:
      app2.trackReady(ws, msg.data);
      break;
  }
}

// src/server/app/rooms.ts
async function createVideoPlayer(app2, instanceId, user, ws, legacyId, resetAfter) {
  const loads = app2.roomLoads || (app2.roomLoads = /* @__PURE__ */ new Map());
  while (!app2.videoPlayers[instanceId] && loads.has(instanceId)) await loads.get(instanceId);
  if (!app2.videoPlayers[instanceId]) {
    let loaded = () => {
    };
    if (app2.dbConnected) loads.set(instanceId, new Promise((resolve) => {
      loaded = resolve;
    }));
    let existingState = null;
    let copiedFrom = null;
    let keptLists = null;
    let keptVideos;
    let keptResetMs = null;
    if (app2.dbConnected) {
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
                const videoId = app2.getYoutubeId(video.link);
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
            keptVideos = existingState.listVideos;
            keptResetMs = resetMs;
            existingState = null;
            copiedFrom = null;
          }
        }
      } catch (err) {
        console.error(`Error loading player state for instance ${roomForLog(instanceId)}:`, errorForLog(err));
      }
    }
    app2.videoPlayers[instanceId] = {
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
      Object.assign(app2.videoPlayers[instanceId], existingState);
      if (Array.isArray(existingState.clearedIds)) app2.videoPlayers[instanceId].clearedFor = new Set(existingState.clearedIds);
      if (!app2.videoPlayers[instanceId].singers) {
        app2.videoPlayers[instanceId].singers = [];
      }
      if (!Array.isArray(app2.videoPlayers[instanceId].lists)) {
        app2.videoPlayers[instanceId].lists = [];
      }
      if (!Array.isArray(app2.videoPlayers[instanceId].waiting)) {
        app2.videoPlayers[instanceId].waiting = [];
      }
    }
    loads.delete(instanceId);
    loaded();
    const player = app2.videoPlayers[instanceId];
    player.emptySince = null;
    if (resetAfter !== void 0) player.resetAfterMs = resetAfter;
    else if (keptLists) player.resetAfterMs = keptResetMs;
    if (existingState) app2.savePlayerState(instanceId);
    if (keptLists) {
      player.lists = keptLists;
      if (keptVideos) player.listVideos = keptVideos;
      app2.savePlayerState(instanceId);
    }
    if (copiedFrom) {
      if (await app2._performSave(instanceId)) {
        console.log(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, and saved it.`);
      } else {
        console.warn(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, but couldn't save it; the copy will be tried again next time.`);
      }
    }
    if (existingState && player.canTakeOver === false && player.host && app2.blacklist.has(player.host.id)) {
      console.log(`Instance ${roomForLog(instanceId)} loaded with a blacklisted host. Enabling takeover.`);
      player.canTakeOver = true;
      app2.savePlayerState(instanceId);
    }
    if (existingState && player.canTakeOver === false) {
      if (player.host) {
        console.log(`Instance ${roomForLog(instanceId)} loaded with takeover disabled. Starting 42s timer for host ${player.host.name}.`);
        player.takeoverTimeout = setTimeout(async () => {
          if (!player.hostConnected) {
            console.log(`Host for ${roomForLog(instanceId)} did not return. Enabling takeover.`);
            player.canTakeOver = true;
            app2.updateClients(instanceId, "takeover-enabled");
            await app2.savePlayerState(instanceId);
          }
        }, 42 * 1e3);
      }
    }
    if (!existingState) {
      app2.videoPlayers[instanceId].hostConnected = true;
    }
    console.log(app2.videoPlayers[instanceId].host.name, "is host");
  } else {
    const wasEmpty = app2.videoPlayers[instanceId].emptySince != null;
    if (app2.videoPlayers[instanceId].deleteTimeout) {
      console.log(`User reconnected to instance ${roomForLog(instanceId)}. Cancelling cleanup.`);
      clearTimeout(app2.videoPlayers[instanceId].deleteTimeout);
      app2.videoPlayers[instanceId].deleteTimeout = null;
    }
    app2.videoPlayers[instanceId].emptySince = null;
    if (resetAfter !== void 0) app2.videoPlayers[instanceId].resetAfterMs = resetAfter;
    if (!app2.videoPlayers[instanceId].sockets.includes(ws)) {
      app2.videoPlayers[instanceId].sockets.push(ws);
    }
    if (wasEmpty) app2.savePlayerState(instanceId);
  }
  app2.syncWsTime(ws, instanceId);
  app2.send(ws, Commands.PLAYBACK_UPDATE, {
    video: app2.getVideoObject(instanceId, { includePlaylist: true, includeSingers: true }),
    type: "initial-sync",
    version: VERSION
  });
}
function onlyIfHost(app2, ws, callback, locked, inKaraoke = false) {
  if (ws.u && ws.u.id && ws.i) {
    const player = app2.videoPlayers[ws.i];
    const open = locked === false && (!player || !player.isKaraoke || inKaraoke);
    if (player && (player.host.id === ws.u.id || open)) {
      const failed = (err) => {
        console.error(`[ERROR] Action by ${App.who(ws.u)} in ${roomForLog(ws.i)} failed:`, err);
        try {
          app2.send(ws, Commands.ERROR, { message: "That didn't work. Try again." });
        } catch (e) {
        }
      };
      try {
        return Promise.resolve(callback()).catch(failed);
      } catch (err) {
        failed(err);
      }
    } else {
      app2.send(ws, Commands.ERROR);
    }
  }
}
async function requestInstanceMode(app2, ws, msg) {
  const player = app2.videoPlayers[ws.i];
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
  await app2.setInstanceMode(ws.i, karaoke);
}
async function setInstanceMode(app2, instanceId, karaoke) {
  const player = app2.videoPlayers[instanceId];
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
    app2.updateClients(instanceId, "mode-changed", { includeSingers: true });
    app2.resetBrowserIfNeedBe(player, player.currentTrack);
    player.sockets.forEach((socket) => {
      app2.send(socket, Commands.TRACK_CHANGED, {
        newTrackIndex: player.currentTrack,
        track: player.playlist[player.currentTrack],
        paused: player.paused,
        newLastStartTime: player.lastStartTime,
        playlist: player.playlist
      });
    });
  } else {
    app2.updateClients(instanceId, "stop", { includeSingers: true });
  }
  await app2.savePlayerState(instanceId);
}
function resetPlaylist(app2, ws) {
  app2.videoPlayers[ws.i].playlist.length = 0;
  app2.videoPlayers[ws.i].currentTrack = 0;
  app2.videoPlayers[ws.i].currentTime = 0;
  app2.videoPlayers[ws.i].gen = (app2.videoPlayers[ws.i].gen || 0) + 1;
  const player = app2.videoPlayers[ws.i];
  if (player.repeat) {
    player.repeat = false;
    player.sockets.forEach((socket) => app2.send(socket, Commands.REPEAT_CHANGED, { repeat: false }));
  }
}
function resetBrowserIfNeedBe(app2, player, index) {
  const users = [...new Set(player.sockets.map((ws) => ws.u.id))];
  users.forEach((uid) => {
    const userSockets = player.sockets.filter((ws) => ws.u.id === uid);
    userSockets.forEach((socket) => {
      if (socket.type === "space") {
        if (player.playlist[index].is_youtube_website) {
          app2.send(socket, Commands.SET_BROWSER_URL, player.playlist[index]);
        } else {
          const videoPlayer = userSockets.filter((ws) => ws.type === "player");
          if (!videoPlayer.length) {
            app2.send(socket, Commands.RESET_BROWSER, {});
          }
        }
      }
    });
  });
}

// src/server/app/saving.ts
function _performSave(app2, instanceId) {
  if (!app2.dbConnected) return Promise.resolve(false);
  const player = app2.videoPlayers[instanceId];
  if (!player) return Promise.resolve(false);
  player.saveStateTimeout = null;
  const run = () => app2._writeState(instanceId, player);
  const save = (player.saving || Promise.resolve()).then(run, run);
  player.saving = save;
  return save;
}
async function _writeState(app2, instanceId, player) {
  if (!app2.dbConnected) return false;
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
      ...player.listVideos && Object.keys(player.listVideos).length ? { listVideos: player.listVideos } : {},
      ...player.repeat ? { repeat: true } : {},
      waiting: (player.waiting || []).slice(0, 30),
      // videos waiting for the host (playlist mode)
      // The last time someone was in the room, and the snippet's playlist-reset-after, so the
      // room can go back to the snippet's playlist when it's next loaded (see createVideoPlayer).
      lastSeen: player.sockets && player.sockets.length ? Date.now() : player.emptySince || Date.now(),
      // Whether lastSeen is only when someone was last seen here, not when the last one left: a
      // save while the room is full, if the server stopped before anyone left (see createVideoPlayer).
      lastSeenOccupied: !!(player.sockets && player.sockets.length),
      resetAfterMs: player.resetAfterMs || null,
      ...player.clearedFor && player.clearedFor.size ? { clearedIds: [...player.clearedFor] } : {}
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
async function savePlayerState(app2, instanceId) {
  const player = app2.videoPlayers[instanceId];
  if (player && player.playlist && player.playlist.length) player.clearedFor = null;
  if (!app2.dbConnected) return;
  if (!player) return;
  if (player.saveStateTimeout) {
    clearTimeout(player.saveStateTimeout);
  }
  const DEBOUNCE_DELAY_MS = 1500;
  player.saveStateTimeout = setTimeout(() => {
    app2._performSave(instanceId);
  }, DEBOUNCE_DELAY_MS);
}
async function cleanupInactiveInstances(app2) {
  if (!app2.dbConnected) return;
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

// src/server/app/state.ts
function getVideoObject(app2, instanceId, { includePlaylist = true, includeSingers = false } = {}) {
  if (app2.videoPlayers[instanceId]) {
    const player = app2.videoPlayers[instanceId];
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
      paused: player.paused,
      repeat: !!player.repeat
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
function sendFullState(app2, ws) {
  if (!ws.i || !app2.videoPlayers[ws.i]) return;
  app2.syncWsTime(ws, ws.i);
  app2.send(ws, Commands.PLAYBACK_UPDATE, {
    video: app2.getVideoObject(ws.i, { includePlaylist: true, includeSingers: true }),
    type: "initial-sync",
    version: VERSION
  });
}
function updateClients(app2, instanceId, type, options = {}) {
  if (app2.videoPlayers[instanceId]) {
    const player = app2.videoPlayers[instanceId];
    if (player.isKaraoke && options.includeSingers === void 0) {
      options.includeSingers = true;
    }
    const video = app2.getVideoObject(instanceId, options);
    player.sockets.forEach((socket) => {
      app2.send(socket, Commands.PLAYBACK_UPDATE, { video, type });
    });
  }
}
function syncWsTime(app2, socket, key, data = {}) {
  const asker = socket.type === "player" || socket.type === "space" && data && data.native === true;
  if (app2.videoPlayers[key] && app2.videoPlayers[key].playlist.length && asker) {
    const player = app2.videoPlayers[key];
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const preciseCurrentTime = player.paused ? player.currentTime : now - player.lastStartTime;
    app2.send(socket, Commands.SYNC_TIME, {
      currentTrack: player.currentTrack,
      clientTimestamp: data.clientTimestamp,
      currentTime: preciseCurrentTime,
      // Use the precise time
      duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration / 1e3 : 0
    });
  }
}
function broadcastSingerList(app2, instanceId) {
  const player = app2.videoPlayers[instanceId];
  if (!player) return;
  const singers = player.singers.map((s) => ({
    name: s.user.name,
    p: s.timestamp,
    id: s.user.id,
    v: s.video,
    a: karaokeHandler.isApproved(s)
  }));
  player.sockets.forEach((socket) => app2.send(socket, Commands.SINGER_LIST_UPDATED, { players: singers }));
}

// src/server/app/videos.ts
function _createVideoObject(app2, videoData, userObject, source, isYoutubeWebsite = false) {
  const ms = (d) => {
    const raw = typeof d === "object" && d !== null ? d.milis : d;
    const n = typeof raw === "number" || typeof raw === "string" ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const fixed = app2.lyricsMemory.get(videoData.link || videoData.url);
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
function _isDuplicateVideo(app2, player, videoLink) {
  const newVideoId = app2.getYoutubeId(videoLink);
  if (!newVideoId) return !!videoLink && player.playlist.some((v) => v.link === videoLink);
  return player.playlist.some((existingVideo) => app2.getYoutubeId(existingVideo.link) === newVideoId);
}
function _getPlaylistId(app2, urlOrId) {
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
function getYoutubeId(app2, url) {
  return MediaSources.youtubeId(url);
}
function updateVotes(app2, instanceId) {
  playlistHandler.updateVotes(app2, instanceId);
}
async function setMediaDuration(app2, ws, data) {
  const player = app2.videoPlayers[ws.i];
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
    app2.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
  });
  await app2.savePlayerState(ws.i);
}
async function handleVideoUnavailable(app2, data, ws) {
  const player = app2.videoPlayers[ws.i];
  if (!player) return;
  const req = data;
  const blockedVideo = player.playlist.find((v) => v.link === req.link);
  if (!blockedVideo) return;
  console.log(`Video '${blockedVideo.title}' is unavailable for ${ws.u.name}. Searching for alternative.`);
  if (!app2.getYoutubeId(blockedVideo.link)) return;
  const { videos } = await searchVideos(blockedVideo.title);
  if (videos.length > 0) {
    const id = app2.getYoutubeId(blockedVideo.link);
    const alternative = videos.find((v) => app2.getYoutubeId(v.link) !== id);
    if (!alternative) return;
    console.log(`Found alternative: '${alternative.title}'. Prompting host.`);
    const hostSockets = player.sockets.filter((s) => s.u.id === player.host.id);
    if (hostSockets.length > 0) {
      hostSockets.forEach((socket) => {
        app2.send(socket, Commands.SHOW_REPLACE_PROMPT, {
          original: blockedVideo,
          alternative
          // This is a raw scraper object
        });
      });
    }
  }
}
async function handleReplaceVideo(app2, data, ws) {
  app2.onlyIfHost(ws, async () => {
    const player = app2.videoPlayers[ws.i];
    if (!player) return;
    const { originalLink, alternativeVideo } = data;
    const videoIndex = player.playlist.findIndex((v) => v.link === originalLink);
    if (videoIndex > -1) {
      const originalVideo = player.playlist[videoIndex];
      const newVideo = app2._createVideoObject(alternativeVideo, originalVideo.user, "scraper");
      player.playlist[videoIndex] = newVideo;
      console.log(`Host ${ws.u.name} replaced '${originalVideo.title}' with '${newVideo.title}'.`);
      const wasCurrentTrack = videoIndex === player.currentTrack;
      if (wasCurrentTrack) {
        player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
        player.currentTime = 0;
        app2.holdForReady(player);
        player.sockets.forEach((socket) => {
          app2.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
        });
      } else {
        player.sockets.forEach((socket) => {
          app2.send(socket, Commands.ITEM_REPLACED, { index: videoIndex, newVideo });
        });
      }
      await app2.savePlayerState(ws.i);
    }
  });
}

// src/server/app/ready.ts
function holdForReady(app2, player, minWait = 0) {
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
function trackReady(app2, ws, data) {
  const player = app2.videoPlayers[ws.i];
  const gate = player && player.readyGate;
  const req = data;
  if (!gate || !req || req.link !== gate.link || !App.isScreenSocket(ws)) return;
  if (req.start != null && Number(req.start) !== gate.start) return;
  if (ws.type === "space" && req.native !== true) return;
  gate.waiting.delete(App.viewerKey(ws));
  (gate.acked = gate.acked || /* @__PURE__ */ new Map()).set(App.viewerKey(ws), ws);
  app2.releaseIfReady(ws.i);
}
function releaseIfReady(app2, instanceId) {
  const player = app2.videoPlayers[instanceId];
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
    app2.send(socket, Commands.READY_START, {
      link: track.link,
      newLastStartTime: player.lastStartTime,
      newCurrentTime: player.currentTime
    });
  });
  app2.savePlayerState(instanceId).catch((e) => console.error(`[READY] Could not save ${roomForLog(instanceId)}:`, e));
}

// src/server/app/live.ts
async function setLivePosition(app2, ws, data) {
  const player = app2.videoPlayers[ws.i];
  const req = data;
  const position = req && Number(req.position);
  if (!player || !req || typeof req.link !== "string" || !(position > 0 && position < 10 * 365 * 24 * 3600)) return;
  if (ws.type !== "player" || !ws.u || app2.blacklist.has(ws.u.id)) return;
  const track = player.playlist[player.currentTrack];
  if (!track || track.link !== req.link || !app2.getYoutubeId(track.link) || track.duration || track.liveStart) return;
  const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
  const roomAt = player.paused ? player.currentTime || 0 : now - player.lastStartTime;
  if (!track.live) {
    if (!app2.liveChecks) app2.liveChecks = /* @__PURE__ */ new WeakMap();
    let check = app2.liveChecks.get(track);
    if (!check || check.done && !check.live && check.tries < LIVE_CHECK_TRIES && now - check.at >= LIVE_CHECK_GAP_S) {
      const c = check = { tries: (check ? check.tries : 0) + 1, at: now, done: false, live: false };
      c.result = videoById(app2.getYoutubeId(track.link)).then((v) => Boolean(v && v.live === true), () => false).then((live2) => {
        c.done = true;
        c.live = !!live2;
        return c.live;
      });
      app2.liveChecks.set(track, c);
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
    app2.send(socket, Commands.LIVE_POSITION, {
      link: track.link,
      liveStart: track.liveStart,
      paused: !!player.paused,
      newLastStartTime: player.lastStartTime,
      newCurrentTime: player.currentTime
    });
  });
  await app2.savePlayerState(ws.i);
}
function tickNowPlaying(app2, player) {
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
    app2.send(socket, Commands.NOW_PLAYING, { link: np.link, text: np.text, start: player.lastStartTime });
  });
}

// src/server/app/ticker.ts
async function tickAllInstances(app2) {
  for (const instanceId in app2.videoPlayers) {
    try {
      await tickInstance(app2, instanceId);
    } catch (err) {
      console.error(`[ERROR] Tick failed for ${roomForLog(instanceId)}:`, err);
    }
  }
}
async function tickInstance(app2, instanceId) {
  const player = app2.videoPlayers[instanceId];
  if (!player) return;
  if (player.playlist.length) {
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    if (!player.paused) {
      player.currentTime = now - player.lastStartTime;
    }
    if (player.readyGate) app2.releaseIfReady(instanceId);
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
          app2.send(socket, Commands.LIVE_POSITION, {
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
          app2.syncWsTime(socket, instanceId);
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
            await karaokeHandler.playNextKaraokeSong(app2, instanceId);
          } else {
            await hostHandler.internalStop(app2, instanceId);
          }
          break;
        } else {
          if (player.canVote && !player.repeat) {
            const finishedTrackIndex = player.currentTrack;
            player.playlist.splice(finishedTrackIndex, 1);
            if (player.playlist.length === 0) {
              await hostHandler.internalStop(app2, instanceId);
            } else {
              player.currentTrack = 0;
              player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
              player.currentTime = 0;
              app2.holdForReady(player);
              player.sockets.forEach((socket) => {
                app2.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
              });
              await app2.savePlayerState(instanceId);
            }
          } else {
            player.currentTime -= trackDuration;
            player.lastStartTime += trackDuration;
            if (!player.repeat) player.currentTrack = (player.currentTrack + 1) % player.playlist.length;
            app2.resetBrowserIfNeedBe(player, player.currentTrack);
            if (player.currentTime < 1) app2.holdForReady(player);
            player.sockets.forEach((socket) => {
              app2.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
            });
            await app2.savePlayerState(instanceId);
          }
        }
      } else {
        break;
      }
    }
  } else {
    player.currentTime = player.currentTrack = 0;
  }
  app2.tickNowPlaying(player);
}

// src/server/app/song-lyrics.ts
var PREVIEW_ASKS = 2;
async function listOf(title, duration) {
  return (await lyrics.options(title, duration)).map((m) => ({
    id: m.id,
    track: m.track.slice(0, 120),
    artist: m.artist.slice(0, 120),
    duration: Math.round(m.duration),
    first: m.lines[0][2].slice(0, 120),
    from: m.from
  }));
}
function nextOf(list, id) {
  if (list.length < 2) return { message: list.length ? "There are no other lyrics for this song." : "No timed lyrics were found for this song." };
  const at = Math.max(0, list.findIndex((m) => m.id === id));
  return { id: list[(at + 1) % list.length].id };
}
async function previewLyrics(app2, ws, link, ask, preview) {
  const song = preview;
  const rev = typeof song.rev === "number" ? { rev: song.rev } : {};
  if (ask.kept === true) {
    const kept = app2.lyricsMemory.get(link);
    if (kept) app2.send(ws, Commands.LYRICS_CHANGED, { link, lyrics: kept, preview: true, kept: true, ...rev });
    return;
  }
  if (ask.next !== true && ask.list !== true) return;
  const failed = (message) => {
    if (ask.list === true) app2.send(ws, Commands.LYRICS_LIST, { link, list: [], error: message });
    else app2.send(ws, Commands.ERROR, { message });
  };
  if ((ws.lyricsAsks || 0) >= PREVIEW_ASKS) return failed("The lyrics site is busy. Try again in a moment.");
  ws.lyricsAsks = (ws.lyricsAsks || 0) + 1;
  try {
    const list = await listOf(String(song.title || "").slice(0, 300), Number(song.duration) || 0);
    if (ask.list === true) {
      app2.send(ws, Commands.LYRICS_LIST, { link, list });
      return;
    }
    const next = nextOf(list, song.lyrics ? song.lyrics.id : void 0);
    if ("message" in next) failed(next.message);
    else app2.send(ws, Commands.LYRICS_CHANGED, { link, lyrics: next, preview: true, ...rev });
  } catch (error) {
    failed(error.message);
  } finally {
    ws.lyricsAsks--;
  }
}
async function setLyrics(app2, ws, data) {
  const player = app2.videoPlayers[ws.i];
  const ask = data || {};
  if (ask.preview && typeof ask.preview === "object") {
    if (player && ws.u && ws.u.id && typeof ask.link === "string") await previewLyrics(app2, ws, ask.link, ask, ask.preview);
    return;
  }
  const current = () => player && player.playlist[player.currentTrack];
  const track = current();
  if (!player || !track || !ws.u || !ws.u.id || track.link !== ask.link) return;
  const singer = () => player.isKaraoke && track.user && track.user.id || null;
  const allowed = () => (singer() || player.host.id) === ws.u.id;
  if (!allowed()) {
    app2.send(ws, Commands.ERROR, { message: singer() ? "Only the singer can change the lyrics." : "Only the host can change the lyrics." });
    return;
  }
  const now = track.lyrics || {};
  const shift = Number(ask.shift);
  if (ask.reset === true) track.lyrics = {};
  else if (ask.list === true) {
    let list = [];
    let error = "";
    try {
      list = await listOf(track.title || "", track.duration || 0);
    } catch (e) {
      error = e.message;
    }
    app2.send(ws, Commands.LYRICS_LIST, { link: track.link, list, ...error ? { error } : {} });
    return;
  } else if (ask.next === true || ask.id !== void 0) {
    try {
      const list = await lyrics.options(track.title || "", track.duration || 0);
      if (current() !== track || !allowed()) return;
      const picked = list.find((m) => m.id === ask.id);
      if (ask.next !== true && !picked) {
        app2.send(ws, Commands.ERROR, { message: "Those lyrics aren't there any more. Pick others." });
        return;
      }
      const next = picked || nextOf(list, now.id);
      if ("message" in next) {
        app2.send(ws, Commands.ERROR, { message: next.message });
        return;
      }
      track.lyrics = { id: next.id };
    } catch (error) {
      app2.send(ws, Commands.ERROR, { message: error.message });
      return;
    }
  } else if (Number.isFinite(shift) && Math.abs(shift) <= 60) {
    const offset = Math.round(((track.lyrics && track.lyrics.offset || 0) + shift) * 100) / 100;
    track.lyrics = { ...track.lyrics, offset: Math.max(-120, Math.min(120, offset)) };
  } else return;
  player.sockets.forEach((socket) => app2.send(socket, Commands.LYRICS_CHANGED, { link: track.link, lyrics: track.lyrics }));
  const set = track.lyrics;
  app2.lyricsMemory.settle(
    ws.i,
    track.link,
    set,
    () => app2.videoPlayers[ws.i] === player && current() === track && track.lyrics === set,
    player
  );
  await app2.savePlayerState(ws.i);
}

// src/server/app/search.ts
async function search(app2, data, ws) {
  const isObject = Boolean(data && typeof data === "object");
  const queryObj = isObject ? data : null;
  const raw = String((queryObj ? queryObj.term : data) || "").trim();
  let term = raw.slice(0, 500);
  const source = queryObj && typeof queryObj.source === "string" && ["archive", "tubi", "nasa", "eso", "esodome", "shoutcast", "radiobrowser", "somafm", "internetradio", "screen", "beatsaver", "archiveaudio", "audius", "mixcloud", "hayasaka", "monochrome", "amhook", "fantastic", "peertube", "owncast"].includes(queryObj.source) ? queryObj.source : "youtube";
  if (source === "screen" && term && !/^(https?:\/\/|www\.)/i.test(term)) {
    term = `https://screen.sdq.st:8443/?room=${encodeURIComponent(term.slice(0, 100))}`;
  }
  const rawId = queryObj ? queryObj.searchId : void 0;
  const tag = typeof rawId === "number" && Number.isFinite(rawId) || typeof rawId === "string" && rawId.length <= 64 ? { searchId: rawId } : void 0;
  const results = (videos2) => {
    const { items, skipped } = media.filterMature(ws, videos2);
    app2.send(ws, Commands.SEARCH_RESULTS, items, Object.assign({}, tag, skipped ? { hidden: skipped } : {}));
  };
  const fail = (message) => {
    results([]);
    app2.send(ws, Commands.ERROR, { message }, tag);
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
      if (found.length && !media.filterMature(ws, found).items.length) app2.send(ws, Commands.ERROR, { message: media.matureMessage(term) }, tag);
    } catch (error) {
      fail(error.message);
    }
    return;
  }
  const videoId = source !== "youtube" && !/^(https?:\/\/|www\.)/i.test(term) ? false : app2.getYoutubeId(term);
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
      if (!media.allowedFor(ws, station.link)) fail(media.UNTRUSTED_MESSAGE);
      else {
        results([station]);
        if (station.mature && !media.allowsMature(ws)) app2.send(ws, Commands.ERROR, { message: media.MATURE_MESSAGE }, tag);
      }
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
  if (source === "archiveaudio" || source === "audius" || source === "mixcloud" || source === "hayasaka" || source === "monochrome" || source === "amhook" || source === "fantastic") {
    const name = { archiveaudio: "Internet Archive", audius: "Audius", mixcloud: "Mixcloud", hayasaka: "Hayasaka", monochrome: "Monochrome", amhook: "am-hook", fantastic: "Fantastic" }[source];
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
  if (source === "owncast") {
    try {
      const streams = await owncast.search(term);
      console.log(`[SEARCH] owncast ${JSON.stringify(term)}: ${streams.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
      results(streams);
    } catch (error) {
      console.error(`Error searching Owncast for ${JSON.stringify(term)}:`, error.message);
      fail("Owncast search failed. Try again in a moment.");
    }
    return;
  }
  if (source === "peertube") {
    try {
      const videos2 = await peertube.search(term);
      console.log(`[SEARCH] peertube ${JSON.stringify(term)}: ${videos2.length} results in ${Date.now() - started}ms (socket type: ${ws.type || "N/A"}).`);
      results(videos2);
    } catch (error) {
      console.error(`Error searching PeerTube for ${JSON.stringify(term)}:`, error.message);
      fail("PeerTube search failed. Try again in a moment.");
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

// src/server/app/app-class.ts
var App = class {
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
  /** A socket that is, or speaks for, a viewer's screen: their browser page, or their space page (the world's video player). */
  static isScreenSocket(s) {
    return (s.type === "player" || s.type === "space") && !!s.u && s.u.id != null && s.u.id !== "";
  }
  /** The viewer a screen socket belongs to (see holdForReady). */
  static viewerKey(s) {
    return String(s.u.id);
  }
  // ---- the web server and its API (see web.ts)
  setupWebserver() {
    setupWebserver(this);
  }
  // ---- connections (see connections.ts)
  attachWebsocketListeners() {
    attachWebsocketListeners(this);
  }
  handleClose(ws, code, reason) {
    handleClose(this, ws, code, reason);
  }
  send(socket, path2, data, extra) {
    send(this, socket, path2, data, extra);
  }
  localSkip(ws, isForward) {
    localSkip(this, ws, isForward);
  }
  userScreens(ws) {
    return userScreens(this, ws);
  }
  setAutoSync(autoSync, ws) {
    setAutoSync(this, autoSync, ws);
  }
  sendBrowserClick(click, video_ws) {
    sendBrowserClick(this, click, video_ws);
  }
  getUserVideoPlayer(new_ws) {
    getUserVideoPlayer(this, new_ws);
  }
  setUserVideoPlayer(data, user_video) {
    setUserVideoPlayer(this, data, user_video);
  }
  // ---- messages (see messages.ts)
  parseMessage(msg, ws) {
    return parseMessage(this, msg, ws);
  }
  // ---- rooms (see rooms.ts)
  createVideoPlayer(instanceId, user, ws, legacyId, resetAfter) {
    return createVideoPlayer(this, instanceId, user, ws, legacyId, resetAfter);
  }
  onlyIfHost(ws, callback, locked, inKaraoke = false) {
    return onlyIfHost(this, ws, callback, locked, inKaraoke);
  }
  requestInstanceMode(ws, msg) {
    return requestInstanceMode(this, ws, msg);
  }
  setInstanceMode(instanceId, karaoke) {
    return setInstanceMode(this, instanceId, karaoke);
  }
  resetPlaylist(ws) {
    resetPlaylist(this, ws);
  }
  resetBrowserIfNeedBe(player, index) {
    resetBrowserIfNeedBe(this, player, index);
  }
  // ---- saving rooms (see saving.ts)
  _performSave(instanceId) {
    return _performSave(this, instanceId);
  }
  _writeState(instanceId, player) {
    return _writeState(this, instanceId, player);
  }
  savePlayerState(instanceId) {
    return savePlayerState(this, instanceId);
  }
  cleanupInactiveInstances() {
    return cleanupInactiveInstances(this);
  }
  // ---- sending a room's state (see state.ts)
  getVideoObject(instanceId, options = {}) {
    return getVideoObject(this, instanceId, options);
  }
  sendFullState(ws) {
    sendFullState(this, ws);
  }
  updateClients(instanceId, type, options = {}) {
    updateClients(this, instanceId, type, options);
  }
  syncWsTime(socket, key, data = {}) {
    syncWsTime(this, socket, key, data);
  }
  broadcastSingerList(instanceId) {
    broadcastSingerList(this, instanceId);
  }
  // ---- videos (see videos.ts)
  _createVideoObject(videoData, userObject, source, isYoutubeWebsite = false) {
    return _createVideoObject(this, videoData, userObject, source, isYoutubeWebsite);
  }
  _isDuplicateVideo(player, videoLink) {
    return _isDuplicateVideo(this, player, videoLink);
  }
  _getPlaylistId(urlOrId) {
    return _getPlaylistId(this, urlOrId);
  }
  getYoutubeId(url) {
    return getYoutubeId(this, url);
  }
  updateVotes(instanceId) {
    updateVotes(this, instanceId);
  }
  setMediaDuration(ws, data) {
    return setMediaDuration(this, ws, data);
  }
  handleVideoUnavailable(data, ws) {
    return handleVideoUnavailable(this, data, ws);
  }
  handleReplaceVideo(data, ws) {
    return handleReplaceVideo(this, data, ws);
  }
  // ---- starting a track together (see ready.ts)
  holdForReady(player, minWait = 0) {
    holdForReady(this, player, minWait);
  }
  trackReady(ws, data) {
    trackReady(this, ws, data);
  }
  releaseIfReady(instanceId) {
    releaseIfReady(this, instanceId);
  }
  // ---- live videos and radio (see live.ts)
  setLivePosition(ws, data) {
    return setLivePosition(this, ws, data);
  }
  tickNowPlaying(player) {
    tickNowPlaying(this, player);
  }
  // ---- the clock (see ticker.ts)
  tickAllInstances() {
    return tickAllInstances(this);
  }
  // ---- lyrics (see song-lyrics.ts)
  setLyrics(ws, data) {
    return setLyrics(this, ws, data);
  }
  // ---- search (see search.ts)
  search(data, ws) {
    return search(this, data, ws);
  }
};

// src/server/app.ts
var app = new App();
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
