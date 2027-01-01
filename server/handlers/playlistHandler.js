// Generated from src/server/handlers/playlistHandler.ts by `npm run build`. Do not edit directly.

// src/server/handlers/playlistHandler/deps.ts
var Commands = require("../../public/commands.js");
var { roomForLog } = require("../room-log.js");
var { videoById } = require("../youtube/search.js");
var media = require("../media.js");
var lists = require("../lists.js");
var { REFUSED_NOTE } = require("../radio.js");

// src/server/handlers/playlistHandler/resolve.ts
async function resolveVideoData(app, ws, v) {
  const raw = v;
  const said = raw && typeof raw === "object" && typeof raw.mature === "boolean" ? raw.mature : void 0;
  let input = v;
  if (raw && typeof raw === "object") {
    const copy = { ...raw };
    delete copy.mature;
    input = copy;
  }
  const item = await resolveVideoLink(app, ws, input);
  if (item && typeof item.link === "string" && item.link.length > media.MAX_LINK_LENGTH) throw new Error("That link is too long.");
  return media.screenMature(ws, item, said);
}
async function resolveVideoLink(app, ws, v) {
  if (typeof v === "string") {
    const videoId = app.getYoutubeId(v);
    if (!videoId) {
      if (media.detect(v) && !media.allowedFor(ws, v)) throw new Error(media.UNTRUSTED_MESSAGE);
      const other = await media.resolveMediaLink(v);
      if (other) {
        if (/#radio$/.test(other.link) && !media.allowedFor(ws, other.link)) throw new Error(media.UNTRUSTED_MESSAGE);
        return other;
      }
      const station = /^https?:\/\//i.test(v.trim()) ? await media.sniffRadio(v) : null;
      if (station) {
        if (!media.allowedFor(ws, station.link)) throw new Error(media.UNTRUSTED_MESSAGE);
        return station;
      }
      throw new Error("Invalid YouTube URL or ID");
    }
    const resolved = await videoById(videoId);
    return resolved;
  }
  if (v && typeof v === "object") {
    const obj = { ...v };
    delete obj.live;
    let link = obj.link || obj.url;
    if (!link || typeof link !== "string") throw new Error("That link can't be played here.");
    if (obj.title) obj.title = String(obj.title).slice(0, 200);
    const detected = link ? media.detect(link) : null;
    if (detected && detected.type === "file" && detected.url) link = detected.url;
    if (link && !app.getYoutubeId(link)) {
      if (!media.detect(link)) throw new Error("That link can't be played here.");
      if (!media.allowedFor(ws, link)) throw new Error(media.UNTRUSTED_MESSAGE);
      const kind = media.detect(link);
      if (kind.type === "archive" || kind.type === "loc" || kind.type === "eso" || (kind.type === "peertube" || kind.type === "streamable") && !(Number(obj.duration) > 0) || kind.type === "owncast" || kind.type === "tubi" && kind.kind === "series") {
        const file = await media.resolveMediaLink(link);
        return { ...obj, ...file, duration: file.duration || (Number(obj.duration) > 0 ? Number(obj.duration) : 0) };
      }
      if (!obj.title) return { ...obj, ...await media.resolveMediaLink(link) };
      return { ...obj, link, title: String(obj.title).slice(0, 200), duration: Number(obj.duration) > 0 ? Number(obj.duration) : 0 };
    }
    if (link && (!obj.title || obj.title === "Unknown Title" || !obj.duration)) {
      const videoId = app.getYoutubeId(link);
      if (videoId) {
        const resolved = await videoById(videoId);
        return { ...obj, ...resolved };
      }
    }
    return obj;
  }
  return v;
}

// src/server/handlers/playlistHandler/load-list.ts
var MAX_PLAYLIST_IMPORT = 500;
var ROOM_LIST = /^room-list:([a-z0-9]{1,20})$/;
function isSource(id) {
  return ROOM_LIST.test(id) || lists.isPlaylistSource(id);
}
function roomList(app, ws, id) {
  const player = app.videoPlayers[ws.i];
  const key = ROOM_LIST.exec(id)[1];
  const videos = player && player.listVideos && Object.prototype.hasOwnProperty.call(player.listVideos, key) ? player.listVideos[key] : null;
  if (!videos) throw new lists.ListError("That saved playlist isn't here any more.");
  return {
    title: "Saved playlist",
    items: videos.map((v) => {
      const videoId = v.thumbnail ? false : app.getYoutubeId(v.link);
      return videoId ? { ...v, thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` } : v;
    })
  };
}
async function loadPlaylistSource(app, ws, id) {
  const list = ROOM_LIST.test(id) ? roomList(app, ws, id) : await lists.loadAny(id, MAX_PLAYLIST_IMPORT);
  const links = list.items.filter((item) => String(item.link || "").length <= media.MAX_LINK_LENGTH && (!media.detect(item.link) || media.allowedFor(ws, item.link)));
  const allowed = media.allowsMature(ws) ? links : (await screenUnrated(ws, links)).filter((item) => Boolean(item));
  const { items } = media.filterMature(ws, allowed);
  return { title: list.title, items, skipped: list.items.length - items.length + (list.dropped || 0), truncated: !!list.truncated, partial: !!list.partial, station: !!list.station };
}
async function screenUnrated(ws, items) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const k = next++;
      const item = items[k];
      if (!item || typeof item.mature === "boolean" || !media.needsRating(item.link)) {
        out[k] = item;
        continue;
      }
      try {
        out[k] = await media.screenMature(ws, item);
      } catch (e) {
        out[k] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return out;
}
function noteRefused(app, ws, item) {
  if (item && item.refused) app.send(ws, Commands.ERROR, { message: REFUSED_NOTE });
}
function refusedNote(items) {
  const n = (items || []).filter((i) => i && i.refused).length;
  if (!n) return "";
  return n === 1 ? ` ${REFUSED_NOTE}` : ` ${n} stations' servers refused this server, so they may only stream in some regions, or none. They were added anyway, so each viewer's device can try them.`;
}
function skippedNote(skipped) {
  return skipped > 0 ? ` ${skipped} link${skipped === 1 ? " wasn't" : "s weren't"} added (not playable, or not allowed in this world).` : "";
}
async function fromPlaylist(app, ws, data) {
  const req = data;
  const id = req && typeof req.id === "string" ? req.id.trim() : "";
  if (!id || !isSource(id)) {
    app.send(ws, Commands.ERROR, { message: "That is not a YouTube playlist or a list of links." });
    return;
  }
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  const fromPlayer = req.fromPlayer === true;
  if (fromPlayer && player.clearedFor && ws.u && player.clearedFor.has(String(ws.u.id))) return;
  const hostGone = () => fromPlayer && !player.playlist.length && (!!player.canTakeOver || !player.locked) && !!player.host && !player.sockets.some((s) => !!s.u && s.u.id === player.host.id);
  console.log(`fromPlaylist: user=${ws.u && ws.u.name}, instance=${roomForLog(ws.i)}, id=${id}${req.append ? " (append)" : ""}`);
  const room = ws.i;
  const still = (gen) => ws.i === room && app.videoPlayers[room] === player && player.gen === gen;
  if (req.append) {
    app.onlyIfHost(ws, async () => {
      const gen = player.gen;
      const karaoke = !!player.isKaraoke;
      let list;
      try {
        list = await loadPlaylistSource(app, ws, id);
      } catch (error) {
        console.error(`Error loading playlist ${id}:`, error.message);
        app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
        return;
      }
      if (!still(gen) || !!player.isKaraoke !== karaoke) return;
      if (player.locked && !(player.host && ws.u && player.host.id === ws.u.id)) {
        app.send(ws, Commands.ERROR, { message: "The player was locked meanwhile, so the list wasn't added." });
        return;
      }
      const wasEmpty = player.playlist.length === 0;
      let added = 0;
      let duplicates = 0;
      const inserted = [];
      for (const item of list.items) {
        if (player.playlist.length >= MAX_PLAYLIST_IMPORT) break;
        if (app._isDuplicateVideo(player, item.link)) {
          duplicates++;
          continue;
        }
        player.playlist.push(app._createVideoObject(item, ws.u, "scraper"));
        inserted.push(item);
        added++;
      }
      const full = player.playlist.length >= MAX_PLAYLIST_IMPORT && added + duplicates < list.items.length;
      app.send(ws, Commands.ERROR, {
        message: `Added ${added} video${added === 1 ? "" : "s"} from "${list.title}".` + (duplicates ? ` ${duplicates} already in the playlist.` : "") + (full ? ` The playlist is full (${MAX_PLAYLIST_IMPORT}).` : "") + skippedNote(list.skipped) + refusedNote(inserted)
      });
      if (!added) return;
      if (wasEmpty) {
        player.currentTrack = 0;
        player.currentTime = 0;
        player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
        app.holdForReady(player);
        player.sockets.forEach((socket) => {
          app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
        });
      } else {
        player.sockets.forEach((socket) => {
          app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
        });
      }
      await app.savePlayerState(room);
    }, player.locked);
    return;
  }
  app.onlyIfHost(ws, async () => {
    if (!(player.playlist.length === 0 || req.shouldClear)) return;
    const gen = player.gen;
    if (req.fromPlayer === true && player.isKaraoke) return;
    let list;
    try {
      list = await loadPlaylistSource(app, ws, id);
    } catch (error) {
      console.error(`Error loading playlist ${id}:`, error.message);
      app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
      return;
    }
    if (req.fromPlayer === true && player.isKaraoke) return;
    if (!still(gen) || !(player.host && ws.u && player.host.id === ws.u.id || hostGone())) return;
    if (!(player.playlist.length === 0 || req.shouldClear)) return;
    if (!list.items.length) {
      app.send(ws, Commands.ERROR, { message: `Nothing in "${list.title}" can be played here.${skippedNote(list.skipped)}` });
      return;
    }
    app.resetPlaylist(ws);
    const inserted = [];
    for (const item of list.items) {
      if (player.playlist.length >= MAX_PLAYLIST_IMPORT) break;
      if (app._isDuplicateVideo(player, item.link)) continue;
      player.playlist.push(app._createVideoObject(item, ws.u, "scraper"));
      inserted.push(item);
    }
    if (list.skipped > 0 || refusedNote(inserted)) {
      app.send(ws, Commands.ERROR, { message: `Loaded ${player.playlist.length} videos from "${list.title}".${skippedNote(list.skipped)}${refusedNote(inserted)}` });
    }
    if (player.playlist.length > 0) {
      player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
      player.currentTime = 0;
      player.paused = false;
      app.holdForReady(player);
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
      });
    } else {
      app.updateClients(ws.i);
    }
    await app.savePlayerState(ws.i);
  }, hostGone() ? false : void 0);
}
async function previewList(app, ws, data) {
  const req = data;
  const id = req && typeof req.id === "string" ? req.id.trim().slice(0, 2e3) : "";
  const reply = (body) => app.send(ws, Commands.LIST_PREVIEW_RESULT, { id, ...body });
  if (!id || !isSource(id)) {
    reply({ error: "That is not a YouTube playlist or a list of links." });
    return;
  }
  ws.listPreviews = ws.listPreviews || 0;
  if (ws.listPreviews >= 3) {
    reply({ error: "Still loading other lists. Try again in a moment." });
    return;
  }
  ws.listPreviews++;
  try {
    const list = await loadPlaylistSource(app, ws, id);
    reply({ title: list.title, items: list.items, skipped: list.skipped, truncated: list.truncated, partial: list.partial, station: list.station || void 0 });
  } catch (error) {
    console.error(`Error previewing playlist ${id}:`, error.message);
    reply({ error: lists.errorMessage(error) });
  } finally {
    ws.listPreviews--;
  }
}

// src/server/handlers/playlistHandler/waiting.ts
var MAX_WAITING_PER_USER = 3;
var MAX_WAITING = 30;
function waitingFor(player) {
  return (Array.isArray(player.waiting) ? player.waiting : []).map((w) => ({
    v: w.video,
    id: w.user && w.user.id,
    name: w.user && w.user.name,
    p: w.timestamp
  }));
}
function waitingIndex(app, player, link) {
  if (!Array.isArray(player.waiting)) return -1;
  return player.waiting.findIndex((w) => w.video && app._isDuplicateVideo({ playlist: [w.video] }, link));
}
function dropWaiting(app, instanceId, link) {
  const player = app.videoPlayers[instanceId];
  const k = player ? waitingIndex(app, player, link) : -1;
  if (k < 0) return;
  player.waiting.splice(k, 1);
  broadcastWaiting(app, instanceId);
}
function broadcastWaiting(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  if (!player) return;
  const waiting = waitingFor(player);
  player.sockets.forEach((socket) => app.send(socket, Commands.WAITING_VIDEOS, { waiting }));
}
async function suggestVideo(app, ws, v, isYoutubeWebsite, room = ws.i) {
  const player = app.videoPlayers[room];
  if (!player) return;
  if (!Array.isArray(player.waiting)) player.waiting = [];
  const full = () => {
    if (player.waiting.filter((w) => w.user && w.user.id === ws.u.id).length >= MAX_WAITING_PER_USER) {
      app.send(ws, Commands.ERROR, { message: `You have ${MAX_WAITING_PER_USER} videos waiting for the host already.` });
      return true;
    }
    if (player.waiting.length >= MAX_WAITING) {
      app.send(ws, Commands.ERROR, { message: "Too many videos are waiting for the host. Try again later." });
      return true;
    }
    return false;
  };
  if (full()) return;
  const gen = player.gen;
  let resolvedV;
  try {
    resolvedV = await resolveVideoData(app, ws, v);
  } catch (err) {
    app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${err.message}` });
    return;
  }
  if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;
  if (app._isDuplicateVideo(player, resolvedV.link)) {
    app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
    return;
  }
  if (waitingIndex(app, player, resolvedV.link) >= 0) {
    app.send(ws, Commands.ERROR, { message: "This video is already waiting for the host." });
    return;
  }
  if (player.isKaraoke) {
    app.send(ws, Commands.ERROR, { message: "The player switched to karaoke. Search for the song again to join the queue." });
    return;
  }
  if (!player.locked || player.host && player.host.id === ws.u.id) {
    if (player.playlist.length >= MAX_PLAYLIST_IMPORT) {
      app.send(ws, Commands.ERROR, { message: `The playlist is full (${MAX_PLAYLIST_IMPORT}).` });
      return;
    }
    appendVideo(app, room, app._createVideoObject(resolvedV, ws.u, "scraper", isYoutubeWebsite));
    noteRefused(app, ws, resolvedV);
    await app.savePlayerState(room);
    return;
  }
  if (full()) return;
  const user = { id: ws.u.id, name: ws.u.name };
  const title = typeof resolvedV.title === "string" ? resolvedV.title : "";
  player.waiting.push({ video: app._createVideoObject({ ...resolvedV, title }, user, "scraper", isYoutubeWebsite), user, timestamp: Date.now() });
  console.log(`${ws.u.name} asked to add "${title}" in ${roomForLog(room)}; it waits for the host.`);
  broadcastWaiting(app, room);
  app.send(ws, Commands.ERROR, { message: `"${title || "The video"}" waits for the host to approve it.${resolvedV.refused ? ` ${REFUSED_NOTE}` : ""}` });
  await app.savePlayerState(room);
}
function addApproved(app, instanceId, video) {
  const player = app.videoPlayers[instanceId];
  if (player.isKaraoke) {
    if (!player.savedPlaylist || !Array.isArray(player.savedPlaylist.playlist)) player.savedPlaylist = { playlist: [], currentTrack: 0 };
    const saved = player.savedPlaylist.playlist;
    if (!app._isDuplicateVideo({ playlist: saved }, video.link)) saved.push(video);
  } else if (!app._isDuplicateVideo(player, video.link)) {
    appendVideo(app, instanceId, video);
  }
}
async function approveVideo(app, ws, link) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    const k = Array.isArray(player.waiting) ? player.waiting.findIndex((w2) => w2.video.link === link) : -1;
    if (k < 0) return;
    const [w] = player.waiting.splice(k, 1);
    addApproved(app, ws.i, w.video);
    broadcastWaiting(app, ws.i);
    await app.savePlayerState(ws.i);
  });
}
async function rejectVideo(app, ws, link) {
  const player = app.videoPlayers[ws.i];
  if (!player || !ws.u || !Array.isArray(player.waiting)) return;
  const k = player.waiting.findIndex((w2) => w2.video.link === link);
  if (k < 0) return;
  const w = player.waiting[k];
  const mine = w.user && w.user.id === ws.u.id;
  if (!mine && !(player.host && player.host.id === ws.u.id)) {
    app.send(ws, Commands.ERROR);
    return;
  }
  player.waiting.splice(k, 1);
  broadcastWaiting(app, ws.i);
  await app.savePlayerState(ws.i);
}
function approveAllVideos(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  if (!player || !Array.isArray(player.waiting) || !player.waiting.length) return false;
  const waiting = player.waiting;
  player.waiting = [];
  waiting.forEach((w) => addApproved(app, instanceId, w.video));
  broadcastWaiting(app, instanceId);
  return true;
}

// src/server/handlers/playlistHandler/add.ts
function inOrder(ws, job) {
  const run = (ws.addTail || Promise.resolve()).then(job);
  ws.addTail = run.catch(() => {
  });
  return run;
}
function addToPlaylist(app, ws, v, skipUpdate, isYoutubeWebsite) {
  const room = ws.i;
  const asked = app.videoPlayers[room];
  const gen = asked && asked.gen;
  return inOrder(ws, () => ws.i === room && app.videoPlayers[room] === asked && (!asked || asked.gen === gen) ? addNow(app, ws, v, skipUpdate, isYoutubeWebsite, room) : void 0);
}
async function addNow(app, ws, v, skipUpdate, isYoutubeWebsite, room = ws.i) {
  const player = app.videoPlayers[room];
  if (player) {
    if (player.locked && !player.isKaraoke && ws.u && ws.u.id && player.host && player.host.id !== ws.u.id) {
      await suggestVideo(app, ws, v, isYoutubeWebsite, room);
      return;
    }
    await app.onlyIfHost(ws, async () => {
      const karaoke = !!player.isKaraoke;
      const gen = player.gen;
      let resolvedV;
      try {
        resolvedV = await resolveVideoData(app, ws, v);
      } catch (err) {
        app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${err.message}` });
        return;
      }
      if (app._isDuplicateVideo(player, resolvedV.link)) {
        app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
        return;
      }
      if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;
      if (!!player.isKaraoke !== karaoke) {
        app.send(ws, Commands.ERROR, { message: "The player switched mode meanwhile. Add the video again." });
        return;
      }
      if (player.playlist.length >= MAX_PLAYLIST_IMPORT) {
        app.send(ws, Commands.ERROR, { message: `The playlist is full (${MAX_PLAYLIST_IMPORT}).` });
        return;
      }
      if (player.locked && !(player.host && player.host.id === ws.u.id)) {
        app.send(ws, Commands.ERROR, { message: "The player was locked meanwhile. Add the video again to ask the host." });
        return;
      }
      appendVideo(app, room, app._createVideoObject(resolvedV, ws.u, "scraper", isYoutubeWebsite), skipUpdate);
      noteRefused(app, ws, resolvedV);
      dropWaiting(app, room, resolvedV.link);
      await app.savePlayerState(room);
    }, player.locked);
  }
}
function appendVideo(app, instanceId, video, skipUpdate) {
  const player = app.videoPlayers[instanceId];
  const wasEmpty = !player.playlist.length;
  if (wasEmpty) {
    player.currentTrack = 0;
    player.currentTime = 0;
    player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
  }
  player.playlist.push(video);
  if (skipUpdate) return;
  if (wasEmpty) {
    app.holdForReady(player);
    player.sockets.forEach((socket) => app.send(socket, Commands.TRACK_CHANGED, {
      newTrackIndex: player.currentTrack,
      track: video,
      paused: player.paused,
      newLastStartTime: player.lastStartTime,
      newCurrentTime: player.currentTime,
      playlist: player.playlist
    }));
  } else {
    player.sockets.forEach((socket) => app.send(socket, Commands.ITEM_APPENDED, { video }));
  }
}
function isSameSong(app, requested, queued) {
  const reqObj = requested;
  const link = typeof requested === "string" ? requested : reqObj && (reqObj.link || reqObj.url);
  if (!link) return true;
  const queuedLink = queued && queued.link;
  if (typeof link !== "string" || typeof queuedLink !== "string" || !queuedLink) return false;
  const a = app.getYoutubeId(link);
  const b = app.getYoutubeId(queuedLink);
  return a || b ? a === b : link.trim() === queuedLink.trim();
}
async function addAndPlay(app, ws, v) {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i];
      if (player.isKaraoke && player.host.id !== ws.u.id) {
        const karaoke = require("./karaokeHandler.js");
        const next = player.singers.find(karaoke.isApproved);
        let message = null;
        if (player.playlist.length > 0) message = "Wait for the current song to finish.";
        else if (!next || next.user.id !== ws.u.id) message = "Only the host or the next singer can start a song.";
        else if (!isSameSong(app, v, next.video)) message = "Add and Play starts the song you queued. To sing a different one, change your song in the singer list first.";
        if (message) {
          app.send(ws, Commands.ERROR, { message });
          return;
        }
        const before = player.playlist[0];
        await karaoke.playKaraokeTrack(app, ws);
        if (player.playlist.length > 0 && player.playlist[0] !== before) app.resetBrowserIfNeedBe(player, 0);
        return;
      }
      const room = ws.i, gen = player.gen;
      let resolvedV;
      try {
        resolvedV = await resolveVideoData(app, ws, v);
      } catch (err) {
        app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${err.message}` });
        return;
      }
      if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;
      if (app._isDuplicateVideo(player, resolvedV.link)) {
        app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
        return;
      }
      const newVideo = app._createVideoObject(resolvedV, ws.u, "scraper");
      player.playlist.push(newVideo);
      noteRefused(app, ws, resolvedV);
      const newIndex = player.playlist.length - 1;
      player.currentTrack = newIndex;
      player.currentTime = 0;
      player.paused = false;
      player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
      app.holdForReady(player);
      app.resetBrowserIfNeedBe(player, newIndex);
      dropWaiting(app, ws.i, newVideo.link);
      app.updateVotes(ws.i);
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
      });
      await app.savePlayerState(ws.i);
    }, app.videoPlayers[ws.i].isKaraoke ? app.videoPlayers[ws.i].locked : true, true);
  }
}
async function addAndPlayNext(app, ws, v) {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i];
      const room = ws.i, gen = player.gen;
      let resolvedV;
      try {
        resolvedV = await resolveVideoData(app, ws, v);
      } catch (err) {
        app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${err.message}` });
        return;
      }
      if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;
      if (app._isDuplicateVideo(player, resolvedV.link)) {
        app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
        return;
      }
      const newVideo = app._createVideoObject(resolvedV, ws.u, "scraper");
      if (!player.playlist.length) {
        appendVideo(app, room, newVideo);
        noteRefused(app, ws, resolvedV);
        dropWaiting(app, room, newVideo.link);
        await app.savePlayerState(room);
        return;
      }
      const nextIndex = player.currentTrack + 1;
      player.playlist.splice(nextIndex, 0, newVideo);
      noteRefused(app, ws, resolvedV);
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.ITEM_INSERTED, { video: newVideo, index: nextIndex });
      });
      dropWaiting(app, ws.i, newVideo.link);
      await app.savePlayerState(ws.i);
    });
  }
}

// src/server/handlers/playlistHandler/order.ts
async function movePlaylistItem(app, ws, { url, index, next }) {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i];
      const playlist = player.playlist;
      const oldIndex = playlist.findIndex((d) => d.link === url);
      if (oldIndex > -1) {
        const after = player.currentTrack + (oldIndex > player.currentTrack ? 1 : 0);
        if (next === true && oldIndex === player.currentTrack) return;
        const newIndex = next === true ? Math.min(after, playlist.length - 1) : Math.floor(Number(index));
        if (!(newIndex >= 0 && newIndex < playlist.length)) return;
        const current = playlist[player.currentTrack];
        const [itemToMove] = playlist.splice(oldIndex, 1);
        playlist.splice(newIndex, 0, itemToMove);
        if (current) player.currentTrack = playlist.indexOf(current);
        player.sockets.forEach((socket) => {
          app.send(socket, Commands.ITEM_MOVED, { oldIndex, newIndex, newCurrentTrack: player.currentTrack });
        });
        await app.savePlayerState(ws.i);
      } else {
        app.send(ws, Commands.DOES_NOT_EXIST);
      }
    });
  }
}
async function removePlaylistItem(app, ws, data) {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i];
      const playlist = player.playlist;
      const named = data && typeof data === "object" ? data : null;
      let idx = named ? named.index : data;
      if (named) {
        const there = playlist[idx];
        if (!there || there.link !== named.link) idx = playlist.findIndex((v) => v.link === named.link);
        if (idx < 0) {
          app.send(ws, Commands.DOES_NOT_EXIST);
          return;
        }
      }
      if (!Number.isInteger(idx) || idx < 0 || idx >= playlist.length) return;
      playlist.splice(idx, 1);
      if (idx === player.currentTrack) {
        player.currentTime = 0;
        player.paused = false;
        if (!playlist.length) {
          player.currentTrack = 0;
          app.updateClients(ws.i, "stop");
        } else {
          player.currentTrack = idx % playlist.length;
          player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
          app.holdForReady(player);
          app.resetBrowserIfNeedBe(player, player.currentTrack);
          player.sockets.forEach((socket) => {
            app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist });
          });
        }
        await app.savePlayerState(ws.i);
        return;
      }
      if (idx < player.currentTrack) {
        player.currentTrack--;
      }
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.ITEM_REMOVED, { index: idx, newCurrentTrack: player.currentTrack });
      });
      await app.savePlayerState(ws.i);
    });
  }
}
async function clearPlaylist(app, ws, skipUpdate) {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      console.log("clearPlaylist", roomForLog(ws.i), ws.u);
      app.resetPlaylist(ws);
      const player = app.videoPlayers[ws.i];
      player.clearedFor = new Set(player.sockets.filter((s) => s.u && s.u.id).map((s) => String(s.u.id)));
      player.paused = false;
      if (!skipUpdate) app.updateClients(ws.i, "stop");
      await app.savePlayerState(ws.i);
    });
  }
}
async function shufflePlaylist(app, ws) {
  if (app.videoPlayers[ws.i]) {
    return app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i];
      const playlist = player.playlist;
      if (playlist.length < 3) {
        app.send(ws, Commands.ERROR, { message: "Shuffling needs at least 2 videos besides the one playing." });
        return;
      }
      const playing = playlist.splice(player.currentTrack, 1);
      const before = [...playlist.slice(player.currentTrack), ...playlist.slice(0, player.currentTrack)];
      for (let i = playlist.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [playlist[i], playlist[j]] = [playlist[j], playlist[i]];
      }
      if (playlist.every((v, i) => v === before[i])) playlist.push(playlist.shift());
      playlist.unshift(...playing);
      if (playing.length) player.currentTrack = 0;
      app.updateVotes(ws.i);
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
      });
      await app.savePlayerState(ws.i);
    });
  }
}

// src/server/handlers/playlistHandler/saved-lists.ts
var MAX_SAVED_LISTS = 50;
var MAX_ROOM_LISTS = 3;
function broadcastLists(app, player) {
  player.sockets.forEach((socket) => app.send(socket, Commands.LISTS_UPDATED, { lists: player.lists }));
}
function keepNewest(all) {
  let links = 0;
  return all.filter((l) => ROOM_LIST.test(l.link) || ++links <= MAX_SAVED_LISTS);
}
function savePlaylist(app, ws) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (player.isKaraoke) return;
    if (!player.playlist.length) {
      app.send(ws, Commands.ERROR, { message: "The playlist is empty, so there is nothing to save." });
      return;
    }
    if ((player.lists || []).filter((l) => ROOM_LIST.test(l.link)).length >= MAX_ROOM_LISTS) {
      app.send(ws, Commands.ERROR, { message: `This room already has ${MAX_ROOM_LISTS} saved playlists. Remove one in Lists first.` });
      return;
    }
    const id = Math.random().toString(36).slice(2, 10);
    player.listVideos = player.listVideos || {};
    player.listVideos[id] = player.playlist.map((v) => ({
      title: v.title,
      duration: v.duration,
      link: v.link,
      // A YouTube video's picture comes from its link.
      ...v.thumbnail && v.thumbnail.length <= 500 && !app.getYoutubeId(v.link) ? { thumbnail: v.thumbnail } : {},
      ...v.live ? { live: true } : {}
    }));
    player.lists = [{
      id,
      link: `room-list:${id}`,
      title: "Saved playlist",
      count: player.playlist.length,
      by: ws.u && ws.u.id ? { id: ws.u.id, name: String(ws.u.name || "").slice(0, 60) } : null,
      at: Date.now()
    }, ...player.lists || []];
    broadcastLists(app, player);
    app.send(ws, Commands.ERROR, { message: "Saved to Lists, for now: any host can remove it, and it goes when this room hasn't been used for a week." });
    await app.savePlayerState(ws.i);
  });
}
async function saveList(app, ws, data) {
  const req = data;
  const link = req && typeof req.link === "string" ? req.link.trim().slice(0, 2e3) : "";
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  if (req && req.playlist === true) {
    savePlaylist(app, ws);
    return;
  }
  if (!link || !lists.isPlaylistSource(link)) {
    app.send(ws, Commands.ERROR, { message: "That is not a YouTube playlist or a list of links." });
    return;
  }
  app.onlyIfHost(ws, async () => {
    let list;
    try {
      list = await loadPlaylistSource(app, ws, link);
    } catch (error) {
      app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
      return;
    }
    if (!list.items.length) {
      app.send(ws, Commands.ERROR, { message: `Nothing in "${list.title}" can be played here.` });
      return;
    }
    player.lists = (player.lists || []).filter((l) => l.link !== link);
    player.lists.unshift({
      id: Math.random().toString(36).slice(2, 10),
      link,
      title: String(list.title || "Playlist").slice(0, 120),
      count: list.items.length,
      by: ws.u && ws.u.id ? { id: ws.u.id, name: String(ws.u.name || "").slice(0, 60) } : null,
      at: Date.now()
    });
    player.lists = keepNewest(player.lists);
    broadcastLists(app, player);
    app.send(ws, Commands.ERROR, { message: `Saved "${player.lists[0].title}" to Lists for everyone here.` });
    await app.savePlayerState(ws.i);
  }, player.locked, true);
}
async function removeList(app, ws, data) {
  const req = data;
  const id = req && typeof req.id === "string" ? req.id : "";
  const player = app.videoPlayers[ws.i];
  if (!player || !id) return;
  const fromRoom = (player.lists || []).some((l) => l.id === id && ROOM_LIST.test(l.link));
  app.onlyIfHost(ws, async () => {
    const before = (player.lists || []).length;
    player.lists = (player.lists || []).filter((l) => l.id !== id);
    if (player.lists.length === before) return;
    if (player.listVideos) delete player.listVideos[id];
    broadcastLists(app, player);
    await app.savePlayerState(ws.i);
  }, fromRoom ? void 0 : player.locked, true);
}

// src/server/handlers/playlistHandler/votes.ts
async function setVote(app, ws, link, isDown) {
  const player = app.videoPlayers[ws.i];
  const videoObject = player ? player.playlist.find((v) => v.link === link) : null;
  if (player && videoObject && player.canVote) {
    const playing = player.playlist[player.currentTrack];
    if (playing && playing.link === link) {
      return;
    }
    player.votes = player.votes.filter((d) => !(d.u.id === ws.u.id && d.video.link === link));
    player.votes.push({ u: ws.u, isDown, video: videoObject });
    updateVotes(app, ws.i);
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
    });
  }
}
function updateVotes(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  if (player && player.canVote && player.playlist.length > 1) {
    const playing = player.playlist.splice(player.currentTrack, 1);
    player.playlist.forEach((d) => {
      const downVotes = player.votes.filter((v) => v.video === d && v.isDown).length;
      const upVotes = player.votes.filter((v) => v.video === d && !v.isDown).length;
      d.votes = upVotes - downVotes;
    });
    player.playlist.sort((a, b) => b.votes - a.votes);
    if (playing.length) {
      player.playlist.unshift(playing[0]);
      player.currentTrack = 0;
    }
  }
}

// src/server/handlers/playlistHandler.ts
module.exports = {
  addToPlaylist,
  approveVideo,
  rejectVideo,
  approveAllVideos,
  waitingFor,
  movePlaylistItem,
  removePlaylistItem,
  fromPlaylist,
  previewList,
  saveList,
  removeList,
  clearPlaylist,
  shufflePlaylist,
  addAndPlay,
  addAndPlayNext,
  setVote,
  updateVotes
};
