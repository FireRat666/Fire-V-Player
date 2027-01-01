// Which video plays: stopping, choosing and voting one off.

import { Commands } from './deps.js';
import type { HostSocket, HostAppLike, TrackSelectData } from './types.js';

/**
 * Resets playback state and clears the playlist for a specific room instance.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {Promise<void>}
 */
export async function internalStop(app: HostAppLike, instanceId: string): Promise<void> {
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
export async function stop(app: HostAppLike, ws: HostSocket): Promise<void> {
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
export async function setVideoTrack(app: HostAppLike, ws: HostSocket, data: unknown): Promise<void> {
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
    if (Number.isInteger(index) && index < player.playlist.length && index > -1) {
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
