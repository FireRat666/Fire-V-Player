// Holding a new track until the room's screens have loaded it.

import { roomForLog, MediaSources, Commands } from './deps.js';
import type { AppSocket, RoomPlayerState, TrackReadyData } from './types.js';
import { READY_DELAY_DEFAULT_S, READY_LEAD_S } from './settings.js';
import { App } from './app-class.js';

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
export function holdForReady(app: App, player: RoomPlayerState, minWait = 0): void {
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

/**
 * A screen has loaded the track the room is waiting on (see holdForReady). `start` is the start
 * time the screen was told for it: a report for an earlier start of the same track (a restarted
 * song) doesn't count for this wait. A screen that sends none (an older page) counts by link.
 * @param {Object} ws - The screen's WebSocket.
 * @param {{link: string, start?: number}} data
 */
export function trackReady(app: App, ws: AppSocket, data: unknown): void {
  const player = app.videoPlayers[ws.i];
  const gate = player && player.readyGate;
  const req = data as TrackReadyData | null | undefined;
  if (!gate || !req || req.link !== gate.link || !App.isScreenSocket(ws)) return;
  if (req.start != null && Number(req.start) !== gate.start) return;
  // From a space page, only for the world's video player, which reports there.
  if (ws.type === 'space' && req.native !== true) return;
  gate.waiting.delete(App.viewerKey(ws));
  // Which of the viewer's sockets said so (see handleClose).
  (gate.acked = gate.acked || new Map()).set(App.viewerKey(ws), ws);
  app.releaseIfReady(ws.i);
}

/**
 * Starts the waiting track once no screen is still loading it. A wait that no longer applies
 * (another track, a seek, a pause, or its time is up) is dropped.
 * @param {string} instanceId
 */
export function releaseIfReady(app: App, instanceId: string): void {
  const player = app.videoPlayers[instanceId];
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
    app.send(socket, Commands.READY_START, {
      link: track.link, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime
    });
  });
  // The saved start was the wait's end (see holdForReady), so a restart would be that far out.
  app.savePlayerState(instanceId).catch(e => console.error(`[READY] Could not save ${roomForLog(instanceId)}:`, e));
}
