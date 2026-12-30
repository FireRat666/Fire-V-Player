/**
 * @fileoverview WebSocket command handlers for host permissions, playback controls,
 * and instance state management. Handles host takeover, locks, seeking, skipping,
 * track changes, pausing, and voting toggles.
 * @module server/handlers/hostHandler
 */

import Commands = require('../../public/commands.js');
const { roomForLog } = require('../room-log.js') as typeof import('../room-log.js');
import type { PlayerUser, VideoItem } from '../../shared/common.js';

interface HostSocket {
  i: string;
  u?: PlayerUser | null;
  type?: string;
}

interface HostVote {
  video: VideoItem;
  isDown?: boolean;
  u?: PlayerUser | null;
}

interface HostPlayerState {
  host?: PlayerUser | null;
  hostConnected?: boolean;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  isKaraoke?: boolean;
  paused?: boolean;
  currentTrack: number;
  currentTime: number;
  lastStartTime: number;
  playlist: VideoItem[];
  votes: HostVote[];
  sockets: HostSocket[];
  takeoverTimeout?: ReturnType<typeof setTimeout> | null;
  seekedTrack?: VideoItem | null;
}

interface HostAppLike {
  videoPlayers: Record<string, HostPlayerState | undefined>;
  blacklist?: { has(id?: string | null): boolean } | null;
  onlyIfHost(ws: HostSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke?: boolean): void;
  send(ws: HostSocket, command: string, data?: unknown): void;
  savePlayerState(instanceId: string): Promise<void> | void;
  updateClients(instanceId: string, type?: string, options?: Record<string, unknown>): void;
  holdForReady(player: HostPlayerState, minWait?: number): void;
  resetBrowserIfNeedBe(player: HostPlayerState, index: number): void;
  updateVotes(instanceId: string): void;
}

interface KaraokeApprovalModule {
  approveAll(app: HostAppLike, instanceId: string): void;
}

interface PlaylistApprovalModule {
  approveAllVideos(app: HostAppLike, instanceId: string): void;
}

interface ControlSettingData {
  locked?: unknown;
  canTakeOver?: unknown;
}

interface TrackSelectData {
  index?: unknown;
  link?: unknown;
  next?: unknown;
  current?: unknown;
}

/** Jump increment in seconds when skipping in playlist mode. */
const SkipJumpTimePlaylist = 5;

/** Jump increment in seconds when skipping in karaoke mode (250ms for finer sync). */
const SkipJumpTimeKaraoke = 0.25;

/**
 * Toggles the locked status of the player instance, restricting non-host controls.
 * Broadcasts the lock state change to all clients in the instance.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the action.
 * @param {boolean} locked - The new locked state.
 * @returns {Promise<void>}
 */
async function toggleLock(app: HostAppLike, ws: HostSocket, locked: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    player.locked = locked as boolean;
    // Unlocked, anyone can add, so songs waiting for approval go ahead.
    if (!player.locked) {
      (require('./karaokeHandler.js') as KaraokeApprovalModule).approveAll(app, ws.i);
      (require('./playlistHandler.js') as PlaylistApprovalModule).approveAllVideos(app, ws.i);
    }
    // Instead of sending the whole state, broadcast a small, specific message.
    player.sockets.forEach(socket => {
      app.send(socket, Commands.LOCK_STATE_CHANGED, { locked: player.locked });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Enables or disables the ability for other users to take over host privileges.
 * Host must be connected to the 3D space to disable takeover.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the action.
 * @param {boolean} canTakeOver - Whether non-hosts are permitted to assume host role.
 * @returns {Promise<void>}
 */
async function toggleCanTakeOver(app: HostAppLike, ws: HostSocket, canTakeOver: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;

    // To prevent a stuck state, only a host who is "present" in the 3D space
    // can disable the takeover functionality. A host can always enable it.
    if (canTakeOver === false && !player.hostConnected) {
      app.send(ws, Commands.ERROR, { message: "You must be in the 3D space to disable takeover." });
      return;
    }

    player.canTakeOver = canTakeOver as boolean;
    player.sockets.forEach(socket => {
      app.send(socket, Commands.CAN_TAKE_OVER_STATE_CHANGED, { canTakeOver: player.canTakeOver });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Sets the lock and Take Over together (the panel's "who controls the player" choice), so one
 * can't change without the other: both are checked first, then both are set and saved, and
 * everyone is told what they are now.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the change.
 * @param {{locked: boolean, canTakeOver: boolean}} data - The two settings wanted.
 * @returns {Promise<void>}
 */
async function setControl(app: HostAppLike, ws: HostSocket, data: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    const control = data as ControlSettingData | null | undefined;
    if (!control || typeof control.locked !== 'boolean' || typeof control.canTakeOver !== 'boolean') {
      app.send(ws, Commands.ERROR, { message: "That isn't a control setting." });
      return;
    }
    // As for toggleCanTakeOver: only a host who is in the space can turn Take Over off.
    if (player.canTakeOver && !control.canTakeOver && !player.hostConnected) {
      app.send(ws, Commands.ERROR, { message: "You must be in the 3D space to disable takeover." });
      return;
    }
    const unlocking = !!player.locked && !control.locked;
    player.locked = control.locked;
    player.canTakeOver = control.canTakeOver;
    // Unlocked, anyone can add, so songs and videos waiting for approval go ahead (as toggleLock).
    if (unlocking) {
      (require('./karaokeHandler.js') as KaraokeApprovalModule).approveAll(app, ws.i);
      (require('./playlistHandler.js') as PlaylistApprovalModule).approveAllVideos(app, ws.i);
    }
    player.sockets.forEach(socket => {
      app.send(socket, Commands.LOCK_STATE_CHANGED, { locked: player.locked });
      app.send(socket, Commands.CAN_TAKE_OVER_STATE_CHANGED, { canTakeOver: player.canTakeOver });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Transfers host permissions to the requesting user if takeover is permitted.
 * Updates host state, resets any active takeover grace timeout, and alerts clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting to take over host role.
 * @returns {Promise<void>}
 */
async function takeOver(app: HostAppLike, ws: HostSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  // Anyone can take over from a blacklisted host.
  const hostBlocked = !!(player && player.host && app.blacklist && app.blacklist.has(player.host.id));
  if (player && (player.canTakeOver || hostBlocked)) {
    const oldHostName = player.host ? player.host.name : 'nobody';
    player.host = ws.u;

    if (player.takeoverTimeout) {
      clearTimeout(player.takeoverTimeout);
      player.takeoverTimeout = null;
    }

    const newHostHasSpaceConnection = player.sockets.some(
      s => s.u && s.u.id === player.host!.id && s.type === "space"
    );

    player.canTakeOver = true;
    player.hostConnected = newHostHasSpaceConnection;

    console.log(`User ${ws.u!.name} took over from ${oldHostName}. New host has space connection: ${player.hostConnected}. Can Take Over is now: ${player.canTakeOver}`);

    app.updateClients(ws.i, 'host-changed');
    await app.savePlayerState(ws.i);
  } else {
    app.send(ws, Commands.ERROR);
  }
}

/**
 * A space admin takes control, even when the player is locked or take over is off.
 *
 * Only a space admin can write the protected space state key the in-world player watches
 * (fire-v-player-admin, see Core.adminTakeOver), and only the player of the person it names sends
 * this. The server can't check who is a space admin, so like every other identity here it trusts
 * the player that sends it.
 *
 * While they're in the space nobody else can take over (Take Over is turned off). When they leave,
 * the usual rule applies: 42 seconds later anyone can take over again (see App.handleClose).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - The admin's in-world socket.
 * @returns {Promise<void>}
 */
async function adminTakeOver(app: HostAppLike, ws: HostSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  // Only from the in-world player, which is the one that saw the space admin's write.
  if (!player || !ws.u || !ws.u.id || ws.type !== 'space') return;
  const oldHostName = player.host ? player.host.name : 'nobody';
  player.host = ws.u;
  if (player.takeoverTimeout) {
    clearTimeout(player.takeoverTimeout);
    player.takeoverTimeout = null;
  }
  player.hostConnected = player.sockets.some(s => s.u && s.u.id === ws.u!.id && s.type === 'space');
  // Only a host who is in the space can keep others out (as for toggleCanTakeOver).
  player.canTakeOver = !player.hostConnected;
  console.log(`[ADMIN] Space admin ${ws.u.name} (${ws.u.id}) took control from ${oldHostName} in ${roomForLog(ws.i)}. Locked: ${player.locked}, Can Take Over: ${player.canTakeOver}`);
  app.updateClients(ws.i, 'host-changed');
  await app.savePlayerState(ws.i);
}

/**
 * Skips forward or backward in the currently playing video by a fixed duration increment.
 * Adjusts `lastStartTime` and broadcasts `HOST_SEEK` to all connected clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the skip.
 * @param {boolean} isForward - True to skip forward, false to skip backward.
 * @returns {Promise<void>}
 */
/**
 * The latest point the current track can be at, in seconds: its length, or for a live video
 * whose live point is known, the live point now. 0 when there's no limit.
 */
function trackEnd(player: HostPlayerState, now: number): number {
  const track: Partial<VideoItem> = player.playlist[player.currentTrack] || {};
  if (track.live && track.liveStart) return Math.max(0, now - track.liveStart);
  return (track.duration || 0) / 1000;
}

/**
 * How far back a live YouTube video goes: YouTube keeps only its last 12 hours, so a seek before
 * that plays from the oldest point it has, on every screen alike, and not where the room says.
 * The same as LIVE_WINDOW_S in public/core.js.
 */
const LIVE_WINDOW_S = 12 * 3600;

/**
 * The earliest point the current track can be at, in seconds: 0, or for a live video whose live
 * point is known, LIVE_WINDOW_S before its live point.
 */
function trackStart(player: HostPlayerState, now: number): number {
  const track: Partial<VideoItem> = player.playlist[player.currentTrack] || {};
  if (track.live && track.liveStart) return Math.max(0, trackEnd(player, now) - LIVE_WINDOW_S);
  return 0;
}

async function hostSkip(app: HostAppLike, ws: HostSocket, isForward: boolean): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (!player || !player.playlist.length) return;

    // Use the explicit isKaraoke flag for a more reliable check.
    const skipAmount = player.isKaraoke ? SkipJumpTimeKaraoke : SkipJumpTimePlaylist;

    const now = new Date().getTime() / 1000;
    const delta = isForward ? skipAmount : -skipAmount;
    const oldTime = player.paused ? (player.currentTime || 0) : now - player.lastStartTime;
    let newCurrentTime: number;
    const end = trackEnd(player, now);
    const track: Partial<VideoItem> = player.playlist[player.currentTrack] || {};
    // How far back it can go: a live video's oldest point YouTube keeps (see trackStart), else 0,
    // but not in a countdown (karaoke's, or a ready wait), whose time is below 0 and is nudged there.
    const start = track.live && track.liveStart ? trackStart(player, now) : (oldTime < 0 ? -Infinity : 0);
    if (player.paused) {
      // Paused stays paused, at the new point (the time is held in currentTime while paused).
      newCurrentTime = Math.max(start, (player.currentTime || 0) + delta);
      if (end > 0) newCurrentTime = Math.min(newCurrentTime, end);
      player.lastStartTime = now - newCurrentTime;
    } else {
      // To skip forward in time, we subtract from the start timestamp.
      player.lastStartTime -= delta;
      newCurrentTime = now - player.lastStartTime;
      // A live video can't go past its live point.
      if (track.live && end > 0 && newCurrentTime > end) {
        newCurrentTime = end;
        player.lastStartTime = now - end;
      }
      // Nor further back than YouTube keeps of it, or than its start.
      if (newCurrentTime < start) {
        newCurrentTime = start;
        player.lastStartTime = now - start;
      }
    }
    player.currentTime = newCurrentTime; // Keep server state consistent.
    player.seekedTrack = player.playlist[player.currentTrack]; // not taken to the live point (see tickAllInstances)

    // Broadcast a seek command to all clients.
    player.sockets.forEach(socket => {
      app.send(socket, Commands.HOST_SEEK, {
        newCurrentTime: newCurrentTime,
        newLastStartTime: player.lastStartTime,
        paused: !!player.paused,
        skipped: newCurrentTime - oldTime // for the toast: how far it really moved
      });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Resets playback state and clears the playlist for a specific room instance.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {Promise<void>}
 */
async function internalStop(app: HostAppLike, instanceId: string): Promise<void> {
  const player = app.videoPlayers[instanceId];
  if (!player) return;
  // When stopping, we clear the main playlist. This is especially important for karaoke
  // to return the UI to the singer list view.
  player.playlist = [];
  player.currentTrack = 0;
  player.currentTime = 0;
  player.paused = false; // nothing is playing, so the next song shouldn't start paused
  app.updateClients(instanceId, "stop");
  await app.savePlayerState(instanceId);
}

/**
 * Host-guarded stop command that clears playback and empties the queue.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting stop.
 * @returns {Promise<void>}
 */
async function stop(app: HostAppLike, ws: HostSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  // In karaoke the singer may stop their own song (as they may restart it). Anyone else needs to
  // be the host: onlyIfHost keeps karaoke's controls the host's even while unlocked.
  const current = player.playlist[player.currentTrack];
  if (player.isKaraoke && current && current.user && ws.u && current.user.id === ws.u.id) {
    await internalStop(app, ws.i);
    return;
  }
  app.onlyIfHost(ws, async () => internalStop(app, ws.i));
}

/**
 * Changes the current playback track index.
 * Supports passing either an index number or an object `{ index, link }` to guard against stale UI state.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting track change.
 * @param {number|{index: number, link?: string}} data - Track index or object with track index and fallback link.
 * @returns {Promise<void>}
 */
async function setVideoTrack(app: HostAppLike, ws: HostSocket, data: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  let index = data as number;
  const trackData = data && typeof data === 'object' ? (data as TrackSelectData) : null;
  if (trackData) {
    index = Number(trackData.index);
    const byLink = trackData.link ? player.playlist.findIndex(v => v.link === trackData.link) : -1;
    if (byLink > -1) index = byLink;
  }

  app.onlyIfHost(ws, async () => {
    // Next with voting on: the current song is done, as when it ends by itself. It leaves the
    // playlist and the top-voted song plays. Moving to the next index instead would play the
    // song after it, and the vote sort puts the skipped one back second, so the next Next
    // would only bring it back.
    if (player.canVote && trackData && trackData.next === true) {
      // Only the song the host saw playing: a double press, or a Next sent as it ended,
      // would otherwise take off the song after it too.
      const playing = player.playlist[player.currentTrack];
      if (playing && playing.link === trackData.current) await skipVotedTrack(app, ws.i);
      return;
    }
    if (index < player.playlist.length && index > -1) {
      if (player.canVote) {
        const track = player.playlist[player.currentTrack];
        player.votes = player.votes.filter(v => v.video !== track);
      }
      player.currentTrack = index;
      player.currentTime = 0;
      player.lastStartTime = new Date().getTime() / 1000;
      player.paused = false; // Ensure playback resumes on track change
      app.holdForReady(player);
      app.resetBrowserIfNeedBe(player, index);
      app.updateVotes(ws.i);
      player.sockets.forEach(socket => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
      });
      await app.savePlayerState(ws.i);
    } else {
      app.send(ws, Commands.OUT_OF_BOUNDS);
    }
  }); // the host's, even under Everyone (or with voting on)
}

/**
 * Ends the current song in voting mode: takes it and its votes off the playlist and plays the
 * top-voted song left, or stops when none is left.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {Promise<void>}
 */
async function skipVotedTrack(app: HostAppLike, instanceId: string): Promise<void> {
  const player = app.videoPlayers[instanceId];
  if (!player || !player.playlist.length) return;
  const [finished] = player.playlist.splice(player.currentTrack, 1);
  player.votes = player.votes.filter(v => v.video !== finished);
  if (!player.playlist.length) {
    await internalStop(app, instanceId);
    return;
  }
  // Sorted with the old current song left out of the count, the top-voted song is first.
  player.currentTrack = 0;
  player.playlist.forEach(d => {
    d.votes = player.votes.filter(v => v.video === d && !v.isDown).length
      - player.votes.filter(v => v.video === d && v.isDown).length;
  });
  player.playlist.sort((a, b) => b.votes! - a.votes!);
  player.currentTime = 0;
  player.lastStartTime = new Date().getTime() / 1000;
  player.paused = false;
  app.holdForReady(player);
  app.resetBrowserIfNeedBe(player, 0);
  player.sockets.forEach(socket => {
    app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: 0, track: player.playlist[0], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
  });
  await app.savePlayerState(instanceId);
}

/**
 * Seeks the current video to an absolute playback position in seconds.
 * Clamps timestamp between 0 and track duration, and notifies all connected clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting seek.
 * @param {number} time - Playback target timestamp in seconds.
 * @returns {Promise<void>}
 */
async function setVideoTime(app: HostAppLike, ws: HostSocket, time: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;

  app.onlyIfHost(ws, async () => {
    if (!player.playlist.length) return;

    const now = new Date().getTime() / 1000;
    // Clamp the time to be within the video's duration (when it's known: a file may not have
    // one), or for a live video between the oldest point YouTube keeps and the live point (Go Live
    // sends a time past it, to land on it).
    const trackDuration = trackEnd(player, now);
    const t = Number(time);
    if (!Number.isFinite(t)) return;
    const newTime = Math.max(trackStart(player, now), trackDuration > 0 ? Math.min(t, trackDuration) : t);

    const oldTime = player.paused ? (player.currentTime || 0) : now - player.lastStartTime;
    player.lastStartTime = now - newTime;
    player.currentTime = newTime;
    player.seekedTrack = player.playlist[player.currentTrack]; // not taken to the live point (see tickAllInstances)

    // Broadcast a seek command to all clients. This is the same command used by host skip.
    player.sockets.forEach(socket => {
      app.send(socket, Commands.HOST_SEEK, {
        newCurrentTime: newTime,
        newLastStartTime: player.lastStartTime,
        paused: !!player.paused,
        skipped: newTime - oldTime, // for the toast
        seek: true // a jump to a point, not a skip button
      });
    });
    await app.savePlayerState(ws.i);
  }); // the host's, even under Everyone
}

/**
 * Toggles whether voting mode is active for the current room instance.
 * When enabled, resets existing votes and notifies clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting vote toggle.
 * @returns {Promise<void>}
 */
async function toggleVote(app: HostAppLike, ws: HostSocket): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      player.canVote = !player.canVote;
      // When turning voting on, clear all existing votes to start fresh.
      // Also, broadcast a playlist update to ensure clients' UIs reflect the cleared votes.
      if (player.canVote) {
        player.votes = [];
        app.updateVotes(ws.i); // This resets the vote counts on the video objects to 0.
        player.sockets.forEach(socket => {
          app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
        });
      }
      player.sockets.forEach(socket => {
        app.send(socket, Commands.VOTING_STATE_CHANGED, { canVote: player.canVote });
      });
      await app.savePlayerState(ws.i);
    });
  }
}

/**
 * Toggles playback between pause and playing.
 * Synchronizes elapsed `currentTime` and `lastStartTime`, broadcasting state change to all clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting toggle pause.
 * @returns {Promise<void>}
 */
async function togglePause(app: HostAppLike, ws: HostSocket): Promise<void> {
  console.log(`[PAUSE] Toggle request from ${ws.u ? ws.u.name : 'unknown'} (${ws.u ? ws.u.id : 'N/A'}) for instance ${roomForLog(ws.i)}`);
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    console.log(`[PAUSE] Host ID: ${player!.host!.id}, Requester ID: ${ws.u!.id}`);
    if (!player || !player.playlist.length) {
      console.log(`[PAUSE] Rejected: No player or empty playlist`);
      return;
    }

    const now = new Date().getTime() / 1000;
    player.paused = !player.paused;
    console.log(`[PAUSE] Instance ${roomForLog(ws.i)} is now ${player.paused ? 'PAUSED' : 'RESUMED'}`);

    if (player.paused) {
      player.currentTime = now - player.lastStartTime;
    } else {
      // A live video paused for long may have fallen out of what YouTube keeps: it goes on from the
      // oldest point. Only a live one: a countdown's time is below 0 (karaoke, a ready wait) and stays so.
      const track: Partial<VideoItem> = player.playlist[player.currentTrack] || {};
      if (track.live && track.liveStart) player.currentTime = Math.max(trackStart(player, now), player.currentTime || 0);
      player.lastStartTime = now - player.currentTime;
    }

    player.sockets.forEach(socket => {
      app.send(socket, Commands.PAUSE_STATE_CHANGED, {
        paused: player.paused,
        currentTime: player.currentTime,
        lastStartTime: player.lastStartTime
      });
    });

    await app.savePlayerState(ws.i);
  });
}

export = {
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
  internalStop,
  togglePause
};
