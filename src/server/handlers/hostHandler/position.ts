// Where in the video the room is: skipping, seeking and pausing.

import { Commands, roomForLog } from './deps.js';
import type { VideoItem } from '../../../shared/common.js';
import type { HostSocket, HostPlayerState, HostAppLike } from './types.js';

/** Jump increment in seconds when skipping in playlist mode. */
const SkipJumpTimePlaylist = 5;

/** Jump increment in seconds when skipping in karaoke mode (250ms for finer sync). */
const SkipJumpTimeKaraoke = 0.25;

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
export async function hostSkip(app: HostAppLike, ws: HostSocket, isForward: boolean): Promise<void> {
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
      // Not past its end, or the next video would start that far in, nor a live video's live point.
      if (end > 0 && newCurrentTime > end) {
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
 * Seeks the current video to an absolute playback position in seconds.
 * Clamps timestamp between 0 and track duration, and notifies all connected clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting seek.
 * @param {number} time - Playback target timestamp in seconds.
 * @returns {Promise<void>}
 */
export async function setVideoTime(app: HostAppLike, ws: HostSocket, time: unknown): Promise<void> {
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
 * Toggles playback between pause and playing.
 * Synchronizes elapsed `currentTime` and `lastStartTime`, broadcasting state change to all clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting toggle pause.
 * @returns {Promise<void>}
 */
export async function togglePause(app: HostAppLike, ws: HostSocket): Promise<void> {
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
