// Generated from src/server/handlers/hostHandler.ts by `npm run build`. Do not edit directly.

// src/server/handlers/hostHandler/deps.ts
var Commands = require("../../public/commands.js");
var { roomForLog } = require("../room-log.js");

// src/server/handlers/hostHandler/control.ts
async function toggleLock(app, ws, locked) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    player.locked = locked;
    if (!player.locked) {
      require("./karaokeHandler.js").approveAll(app, ws.i);
      require("./playlistHandler.js").approveAllVideos(app, ws.i);
    }
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.LOCK_STATE_CHANGED, { locked: player.locked });
    });
    await app.savePlayerState(ws.i);
  });
}
async function toggleCanTakeOver(app, ws, canTakeOver) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (canTakeOver === false && !player.hostConnected) {
      app.send(ws, Commands.ERROR, { message: "You must be in the 3D space to disable takeover." });
      return;
    }
    player.canTakeOver = canTakeOver;
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.CAN_TAKE_OVER_STATE_CHANGED, { canTakeOver: player.canTakeOver });
    });
    await app.savePlayerState(ws.i);
  });
}
async function setControl(app, ws, data) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    const control = data;
    if (!control || typeof control.locked !== "boolean" || typeof control.canTakeOver !== "boolean") {
      app.send(ws, Commands.ERROR, { message: "That isn't a control setting." });
      return;
    }
    if (player.canTakeOver && !control.canTakeOver && !player.hostConnected) {
      app.send(ws, Commands.ERROR, { message: "You must be in the 3D space to disable takeover." });
      return;
    }
    const unlocking = !!player.locked && !control.locked;
    player.locked = control.locked;
    player.canTakeOver = control.canTakeOver;
    if (unlocking) {
      require("./karaokeHandler.js").approveAll(app, ws.i);
      require("./playlistHandler.js").approveAllVideos(app, ws.i);
    }
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.LOCK_STATE_CHANGED, { locked: player.locked });
      app.send(socket, Commands.CAN_TAKE_OVER_STATE_CHANGED, { canTakeOver: player.canTakeOver });
    });
    await app.savePlayerState(ws.i);
  });
}
async function takeOver(app, ws) {
  const player = app.videoPlayers[ws.i];
  const hostBlocked = !!(player && player.host && app.blacklist && app.blacklist.has(player.host.id));
  if (player && (player.canTakeOver || hostBlocked)) {
    const oldHostName = player.host ? player.host.name : "nobody";
    player.host = ws.u;
    if (player.takeoverTimeout) {
      clearTimeout(player.takeoverTimeout);
      player.takeoverTimeout = null;
    }
    const newHostHasSpaceConnection = player.sockets.some(
      (s) => s.u && s.u.id === player.host.id && s.type === "space"
    );
    player.canTakeOver = true;
    player.hostConnected = newHostHasSpaceConnection;
    console.log(`User ${ws.u.name} took over from ${oldHostName}. New host has space connection: ${player.hostConnected}. Can Take Over is now: ${player.canTakeOver}`);
    app.updateClients(ws.i, "host-changed");
    await app.savePlayerState(ws.i);
  } else {
    app.send(ws, Commands.ERROR);
  }
}
async function adminTakeOver(app, ws) {
  const player = app.videoPlayers[ws.i];
  if (!player || !ws.u || !ws.u.id || ws.type !== "space") return;
  const oldHostName = player.host ? player.host.name : "nobody";
  player.host = ws.u;
  if (player.takeoverTimeout) {
    clearTimeout(player.takeoverTimeout);
    player.takeoverTimeout = null;
  }
  player.hostConnected = player.sockets.some((s) => s.u && s.u.id === ws.u.id && s.type === "space");
  player.canTakeOver = !player.hostConnected;
  console.log(`[ADMIN] Space admin ${ws.u.name} (${ws.u.id}) took control from ${oldHostName} in ${roomForLog(ws.i)}. Locked: ${player.locked}, Can Take Over: ${player.canTakeOver}`);
  app.updateClients(ws.i, "host-changed");
  await app.savePlayerState(ws.i);
}
async function toggleVote(app, ws) {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i];
      player.canVote = !player.canVote;
      if (player.canVote) {
        player.votes = [];
        app.updateVotes(ws.i);
        player.sockets.forEach((socket) => {
          app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
        });
      }
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.VOTING_STATE_CHANGED, { canVote: player.canVote });
      });
      await app.savePlayerState(ws.i);
    });
  }
}
async function setRepeat(app, ws, repeat) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    player.repeat = repeat === true;
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.REPEAT_CHANGED, { repeat: player.repeat });
    });
    await app.savePlayerState(ws.i);
  });
}

// src/server/handlers/hostHandler/tracks.ts
async function internalStop(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  if (!player) return;
  player.playlist = [];
  player.currentTrack = 0;
  player.currentTime = 0;
  player.paused = false;
  app.updateClients(instanceId, "stop");
  await app.savePlayerState(instanceId);
}
async function stop(app, ws) {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  const current = player.playlist[player.currentTrack];
  if (player.isKaraoke && current && current.user && ws.u && current.user.id === ws.u.id) {
    await internalStop(app, ws.i);
    return;
  }
  app.onlyIfHost(ws, async () => internalStop(app, ws.i));
}
async function setVideoTrack(app, ws, data) {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  let index = data;
  const trackData = data && typeof data === "object" ? data : null;
  if (trackData) {
    index = Number(trackData.index);
    const byLink = trackData.link ? player.playlist.findIndex((v) => v.link === trackData.link) : -1;
    if (byLink > -1) index = byLink;
  }
  app.onlyIfHost(ws, async () => {
    if (player.canVote && trackData && trackData.next === true) {
      const playing = player.playlist[player.currentTrack];
      if (playing && playing.link === trackData.current) await skipVotedTrack(app, ws.i);
      return;
    }
    if (Number.isInteger(index) && index < player.playlist.length && index > -1) {
      if (player.canVote) {
        const track = player.playlist[player.currentTrack];
        player.votes = player.votes.filter((v) => v.video !== track);
      }
      player.currentTrack = index;
      player.currentTime = 0;
      player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
      player.paused = false;
      app.holdForReady(player);
      app.resetBrowserIfNeedBe(player, index);
      app.updateVotes(ws.i);
      player.sockets.forEach((socket) => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
      });
      await app.savePlayerState(ws.i);
    } else {
      app.send(ws, Commands.OUT_OF_BOUNDS);
    }
  });
}
async function skipVotedTrack(app, instanceId) {
  const player = app.videoPlayers[instanceId];
  if (!player || !player.playlist.length) return;
  const [finished] = player.playlist.splice(player.currentTrack, 1);
  player.votes = player.votes.filter((v) => v.video !== finished);
  if (!player.playlist.length) {
    await internalStop(app, instanceId);
    return;
  }
  player.currentTrack = 0;
  player.playlist.forEach((d) => {
    d.votes = player.votes.filter((v) => v.video === d && !v.isDown).length - player.votes.filter((v) => v.video === d && v.isDown).length;
  });
  player.playlist.sort((a, b) => b.votes - a.votes);
  player.currentTime = 0;
  player.lastStartTime = (/* @__PURE__ */ new Date()).getTime() / 1e3;
  player.paused = false;
  app.holdForReady(player);
  app.resetBrowserIfNeedBe(player, 0);
  player.sockets.forEach((socket) => {
    app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: 0, track: player.playlist[0], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
  });
  await app.savePlayerState(instanceId);
}

// src/server/handlers/hostHandler/position.ts
var SkipJumpTimePlaylist = 5;
var SkipJumpTimeKaraoke = 0.25;
function trackEnd(player, now) {
  const track = player.playlist[player.currentTrack] || {};
  if (track.live && track.liveStart) return Math.max(0, now - track.liveStart);
  return (track.duration || 0) / 1e3;
}
var LIVE_WINDOW_S = 12 * 3600;
function trackStart(player, now) {
  const track = player.playlist[player.currentTrack] || {};
  if (track.live && track.liveStart) return Math.max(0, trackEnd(player, now) - LIVE_WINDOW_S);
  return 0;
}
async function hostSkip(app, ws, isForward) {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (!player || !player.playlist.length) return;
    const skipAmount = player.isKaraoke ? SkipJumpTimeKaraoke : SkipJumpTimePlaylist;
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const delta = isForward ? skipAmount : -skipAmount;
    const oldTime = player.paused ? player.currentTime || 0 : now - player.lastStartTime;
    let newCurrentTime;
    const end = trackEnd(player, now);
    const track = player.playlist[player.currentTrack] || {};
    const start = track.live && track.liveStart ? trackStart(player, now) : oldTime < 0 ? -Infinity : 0;
    if (player.paused) {
      newCurrentTime = Math.max(start, (player.currentTime || 0) + delta);
      if (end > 0) newCurrentTime = Math.min(newCurrentTime, end);
      player.lastStartTime = now - newCurrentTime;
    } else {
      player.lastStartTime -= delta;
      newCurrentTime = now - player.lastStartTime;
      if (end > 0 && newCurrentTime > end) {
        newCurrentTime = end;
        player.lastStartTime = now - end;
      }
      if (newCurrentTime < start) {
        newCurrentTime = start;
        player.lastStartTime = now - start;
      }
    }
    player.currentTime = newCurrentTime;
    player.seekedTrack = player.playlist[player.currentTrack];
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.HOST_SEEK, {
        newCurrentTime,
        newLastStartTime: player.lastStartTime,
        paused: !!player.paused,
        skipped: newCurrentTime - oldTime
        // for the toast: how far it really moved
      });
    });
    await app.savePlayerState(ws.i);
  });
}
async function setVideoTime(app, ws, time) {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  app.onlyIfHost(ws, async () => {
    if (!player.playlist.length) return;
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    const trackDuration = trackEnd(player, now);
    const t = Number(time);
    if (!Number.isFinite(t)) return;
    const newTime = Math.max(trackStart(player, now), trackDuration > 0 ? Math.min(t, trackDuration) : t);
    const oldTime = player.paused ? player.currentTime || 0 : now - player.lastStartTime;
    player.lastStartTime = now - newTime;
    player.currentTime = newTime;
    player.seekedTrack = player.playlist[player.currentTrack];
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.HOST_SEEK, {
        newCurrentTime: newTime,
        newLastStartTime: player.lastStartTime,
        paused: !!player.paused,
        skipped: newTime - oldTime,
        // for the toast
        seek: true
        // a jump to a point, not a skip button
      });
    });
    await app.savePlayerState(ws.i);
  });
}
async function togglePause(app, ws) {
  console.log(`[PAUSE] Toggle request from ${ws.u ? ws.u.name : "unknown"} (${ws.u ? ws.u.id : "N/A"}) for instance ${roomForLog(ws.i)}`);
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    console.log(`[PAUSE] Host ID: ${player.host.id}, Requester ID: ${ws.u.id}`);
    if (!player || !player.playlist.length) {
      console.log(`[PAUSE] Rejected: No player or empty playlist`);
      return;
    }
    const now = (/* @__PURE__ */ new Date()).getTime() / 1e3;
    player.paused = !player.paused;
    console.log(`[PAUSE] Instance ${roomForLog(ws.i)} is now ${player.paused ? "PAUSED" : "RESUMED"}`);
    if (player.paused) {
      player.currentTime = now - player.lastStartTime;
    } else {
      const track = player.playlist[player.currentTrack] || {};
      if (track.live && track.liveStart) player.currentTime = Math.max(trackStart(player, now), player.currentTime || 0);
      player.lastStartTime = now - player.currentTime;
    }
    player.sockets.forEach((socket) => {
      app.send(socket, Commands.PAUSE_STATE_CHANGED, {
        paused: player.paused,
        currentTime: player.currentTime,
        lastStartTime: player.lastStartTime
      });
    });
    await app.savePlayerState(ws.i);
  });
}

// src/server/handlers/hostHandler.ts
module.exports = {
  toggleLock,
  toggleCanTakeOver,
  setControl,
  takeOver,
  adminTakeOver,
  hostSkip,
  stop,
  setVideoTrack,
  setVideoTime,
  toggleVote,
  setRepeat,
  internalStop,
  togglePause
};
