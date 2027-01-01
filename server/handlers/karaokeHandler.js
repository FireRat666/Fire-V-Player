// Generated from src/server/handlers/karaokeHandler.ts by `npm run build`. Do not edit directly.

const Commands = require("../../public/commands.js");
const { roomForLog } = require("../room-log.js");
const hostHandler = require("./hostHandler.js");
const media = require("../media.js");
const { videoById } = require("../youtube/search.js");
const isApproved = (singer) => singer.approved !== false;
function lyricsSet(sent) {
  if (!sent || typeof sent !== "object") return null;
  const { id, offset, auto } = sent;
  const shift = typeof offset === "number" && Number.isFinite(offset) ? Math.max(-120, Math.min(120, Math.round(offset * 100) / 100)) : 0;
  return { ...Number.isSafeInteger(id) && id ? { id } : {}, ...shift ? { offset: shift } : {}, ...auto === true ? { auto } : {} };
}
function useLyricsSet(app, room, player, track, sent) {
  const set = track.live ? null : lyricsSet(sent);
  if (!set) return;
  const { auto, ...choice } = set;
  track.lyrics = choice;
  const kept = app.lyricsMemory && app.lyricsMemory.get(track.link);
  if (!app.lyricsMemory || auto || kept && kept.id === choice.id && (kept.offset || 0) === (choice.offset || 0)) return;
  app.lyricsMemory.settle(room, track.link, choice, () => app.videoPlayers[room] === player && player.playlist[player.currentTrack] === track && track.lyrics === choice, player);
}
const KARAOKE_COUNTDOWN_S = 3;
const nextSingerIndex = (player) => player.singers.findIndex(isApproved);
async function addToPlayers(app, ws, video) {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  let song = video;
  const said = song && typeof song.mature === "boolean" ? song.mature : void 0;
  if (song && typeof song === "object") {
    song = { ...song };
    delete song.mature;
    const set = lyricsSet(song.lyrics);
    if (set) song.lyrics = set;
    else delete song.lyrics;
  }
  let link = song && song.link;
  if (!link || !app.getYoutubeId(link) && (!media.detect(link) || !media.allowedFor(ws, link))) {
    app.send(ws, Commands.ERROR, { message: media.detect(link) ? media.UNTRUSTED_MESSAGE : "That song's link can't be played here." });
    return;
  }
  if (!app.getYoutubeId(link) && media.detect(link).type === "archive") {
    try {
      song = { ...song, ...await media.resolveMediaLink(link) };
      link = song.link;
    } catch (err) {
      app.send(ws, Commands.ERROR, { message: err.message });
      return;
    }
  }
  try {
    song = await media.screenMature(ws, song, said);
  } catch (err) {
    app.send(ws, Commands.ERROR, { message: err.message });
    return;
  }
  const youtubeId = app.getYoutubeId(link);
  if (youtubeId && (!song.title || song.title === "Unknown Title" || !song.duration)) {
    try {
      const found = await videoById(youtubeId);
      const duration = Number(found && found.duration) > 0 ? found.duration : song.duration;
      song = { ...song, ...found, duration };
      link = song.link;
    } catch (err) {
      console.warn(`Couldn't look up karaoke song ${youtubeId}: ${err.message}`);
    }
  }
  if (player.singers.some((singer) => singer.user.id === ws.u.id)) {
    app.send(ws, Commands.ERROR, { message: "You are already in the singer list." });
    return;
  }
  const approved = !player.locked || player.host.id === ws.u.id;
  player.singers.push({
    user: ws.u,
    video: song,
    timestamp: (/* @__PURE__ */ new Date()).getTime(),
    approved
  });
  const newSingerPayload = { name: ws.u.name, p: player.singers[player.singers.length - 1].timestamp, id: ws.u.id, v: song, a: approved };
  player.sockets.forEach((socket) => app.send(socket, Commands.SINGER_ADDED, { player: newSingerPayload }));
  console.log(`${ws.u.name} was added to the singer list. Broadcasting SINGER_ADDED.`);
  await app.savePlayerState(ws.i);
}
async function removeFromPlayers(app, ws, uid) {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  const isHost = player.host.id === ws.u.id;
  const isSelf = uid === ws.u.id;
  if (isHost || isSelf) {
    const singerIndex = player.singers.findIndex((s) => s.user.id === uid);
    const singing = player.isKaraoke ? player.playlist[0] : void 0;
    const isCurrentSinger = !!(singing && singing.user && singing.user.id === uid);
    if (isCurrentSinger) {
      console.log(`Current singer was removed. Stopping player for instance ${roomForLog(ws.i)}.`);
      await hostHandler.internalStop(app, ws.i);
    }
    if (singerIndex > -1) {
      const removedSinger = player.singers.splice(singerIndex, 1)[0];
      console.log(`${ws.u.name} removed ${removedSinger.user.name} from the singer list.`);
      player.sockets.forEach((socket) => app.send(socket, Commands.SINGER_REMOVED, { userId: uid }));
      console.log(`Broadcasting SINGER_REMOVED for user ${uid}.`);
      if (!isCurrentSinger) {
        await app.savePlayerState(ws.i);
      }
    }
  } else {
    app.send(ws, Commands.ERROR);
  }
}
async function moveSinger(app, ws, { userId, direction }) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (!player) return;
    const oldIndex = player.singers.findIndex((s) => s.user.id === userId);
    if (oldIndex === -1) {
      return;
    }
    let newIndex;
    if (direction === "up" && oldIndex > 0) {
      newIndex = oldIndex - 1;
    } else if (direction === "down" && oldIndex < player.singers.length - 1) {
      newIndex = oldIndex + 1;
    } else {
      return;
    }
    const [singerToMove] = player.singers.splice(oldIndex, 1);
    player.singers.splice(newIndex, 0, singerToMove);
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.SINGER_MOVED, { oldIndex, newIndex });
    });
    await app.savePlayerState(ws.i);
  });
}
async function playNextKaraokeSong(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  if (!player) return;
  const index = nextSingerIndex(player);
  if (index === -1) return;
  const nextSinger = player.singers[index];
  const videoToPlay = nextSinger.video;
  if (!videoToPlay) return;
  player.playlist = [];
  player.currentTrack = 0;
  player.currentTime = -KARAOKE_COUNTDOWN_S;
  player.paused = false;
  const newVideo = app._createVideoObject(videoToPlay, nextSinger.user, "scraper");
  useLyricsSet(app, instanceId, player, newVideo, videoToPlay.lyrics);
  player.playlist.push(newVideo);
  player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3 + KARAOKE_COUNTDOWN_S;
  app.holdForReady(player, KARAOKE_COUNTDOWN_S);
  player.singers.splice(index, 1);
  console.log(`Karaoke track started for ${nextSinger.user.name} in instance ${roomForLog(instanceId)}`);
  player.sockets.forEach((socket) => {
    app.send(socket, Commands.TRACK_CHANGED, {
      newTrackIndex: 0,
      track: player.playlist[0],
      paused: player.paused,
      newLastStartTime: player.lastStartTime,
      newCurrentTime: player.currentTime,
      playlist: player.playlist
      // The 'singers' payload is no longer bundled here.
    });
  });
  player.sockets.forEach((socket) => {
    app.send(socket, Commands.SINGER_REMOVED, { userId: nextSinger.user.id });
  });
  console.log(`Broadcasting SINGER_REMOVED for user ${nextSinger.user.id} who is now singing.`);
  await app.savePlayerState(instanceId);
}
async function playKaraokeTrack(app, ws, data) {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  const isHost = player.host.id === ws.u.id;
  const playData = data;
  const singerToPlayId = playData ? playData.userId : null;
  if (singerToPlayId) {
    if (!isHost) {
      app.send(ws, Commands.ERROR, { message: "Only the host can play a specific singer." });
      return;
    }
    const singerIndex = player.singers.findIndex((s) => s.user.id === singerToPlayId);
    if (singerIndex === -1) {
      app.send(ws, Commands.ERROR, { message: "Singer not found." });
      return;
    }
    player.singers[singerIndex].approved = true;
    if (singerIndex > 0) {
      const [singerToPlay] = player.singers.splice(singerIndex, 1);
      player.singers.unshift(singerToPlay);
    }
  } else {
    const index = nextSingerIndex(player);
    if (index === -1) return;
    if (!isHost) {
      let message = null;
      if (player.locked) message = "The player is locked: only the host can start songs.";
      else if (player.singers[index].user.id !== ws.u.id) message = "Only the host or the next singer can start the song.";
      else if (player.playlist.length > 0) message = "Wait for the current song to finish.";
      if (message) {
        app.send(ws, Commands.ERROR, { message });
        return;
      }
    }
  }
  await playNextKaraokeSong(app, ws.i);
}
async function approveSinger(app, ws, userId) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    const singer = player && player.singers.find((s) => s.user.id === userId);
    if (!singer || isApproved(singer)) return;
    singer.approved = true;
    app.broadcastSingerList(ws.i);
    await app.savePlayerState(ws.i);
  });
}
function approveAll(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  const waiting = player ? player.singers.filter((s) => !isApproved(s)) : [];
  waiting.forEach((s) => {
    s.approved = true;
  });
  if (waiting.length) app.broadcastSingerList(instanceId);
  return waiting.length > 0;
}
async function restartSong(app, ws) {
  const player = app.videoPlayers[ws.i];
  if (!player || !player.playlist.length) return;
  const currentVideo = player.playlist[player.currentTrack];
  const isHost = player.host.id === ws.u.id;
  const isCurrentSinger = !!(player.isKaraoke && currentVideo && currentVideo.user && currentVideo.user.id === ws.u.id);
  if (isHost || isCurrentSinger) {
    player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3 + KARAOKE_COUNTDOWN_S;
    player.currentTime = -KARAOKE_COUNTDOWN_S;
    player.paused = false;
    app.holdForReady(player, KARAOKE_COUNTDOWN_S);
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
    });
    await app.savePlayerState(ws.i);
  }
}
async function toggleAutoAdvance(app, ws) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    player.autoAdvance = !player.autoAdvance;
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.AUTO_ADVANCE_STATE_CHANGED, { autoAdvance: player.autoAdvance });
    });
    await app.savePlayerState(ws.i);
  });
}
module.exports = {
  addToPlayers,
  removeFromPlayers,
  moveSinger,
  playKaraokeTrack,
  restartSong,
  toggleAutoAdvance,
  playNextKaraokeSong,
  approveSinger,
  approveAll,
  isApproved
};
