// The once-a-second tick that moves each room's playback on.

import { roomForLog, Commands, karaokeHandler, hostHandler } from './deps.js';
import { App } from './app-class.js';

/**
 * Main server ticker running every 1000ms across all active room instances.
 * Advances track time, triggers periodic sync broadcasts, and advances or loops tracks when finished.
 *
 * @returns {Promise<void>}
 */
export async function tickAllInstances(app: App): Promise<void> {
  for (const instanceId in app.videoPlayers) {
    // One room's error is only that room's: nothing waits for the tick, so it would otherwise
    // stop the whole server.
    try {
      await tickInstance(app, instanceId);
    } catch (err) {
      console.error(`[ERROR] Tick failed for ${roomForLog(instanceId)}:`, err);
    }
  }
}

/** One room's part of the tick. */
async function tickInstance(app: App, instanceId: string): Promise<void> {
  const player = app.videoPlayers[instanceId];
  if (!player) return; // gone while an earlier room's tick was waited for

  // --- Logic from the old per-instance `tick` ---
  if (player.playlist.length) {
    const now = new Date().getTime() / 1000;

    if (!player.paused) {
      player.currentTime = now - player.lastStartTime;
    }
    if (player.readyGate) app.releaseIfReady(instanceId); // drops a wait that's over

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
          app.send(socket, Commands.LIVE_POSITION, {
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
          app.syncWsTime(socket, instanceId);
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
            await karaokeHandler.playNextKaraokeSong(app, instanceId);
          } else {
            // If auto-advance is off, or the singer list is empty, stop the player.
            await hostHandler.internalStop(app, instanceId);
          }
          break; // Exit the while loop for this instance.
        } else {
          // On repeat the video plays again, with voting on too, until the host turns it off or moves on.
          if (player.canVote && !player.repeat) {
            // --- Voting Mode: Track Advancement ---
            // First, remove the song that just finished from the playlist.
            const finishedTrackIndex = player.currentTrack;
            player.playlist.splice(finishedTrackIndex, 1);

            // After removing the finished song, check if the playlist is empty.
            if (player.playlist.length === 0) {
              // No more songs, stop the player.
              await hostHandler.internalStop(app, instanceId);
            } else {
              // The playlist is assumed to be sorted by votes already.
              // The next song to play is now at the top of the list.
              player.currentTrack = 0;
              player.lastStartTime = new Date().getTime() / 1000;
              player.currentTime = 0; // Reset for the new track.
              app.holdForReady(player);

              // Broadcast the change to all clients, including the updated playlist.
              player.sockets.forEach(socket => {
                app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
              });
              await app.savePlayerState(instanceId);
            }
          } else {
            // --- Regular Playlist: Track Advancement ---
            player.currentTime -= trackDuration;
            player.lastStartTime += trackDuration;
            if (!player.repeat) player.currentTrack = (player.currentTrack + 1) % player.playlist.length;
            app.resetBrowserIfNeedBe(player, player.currentTrack);
            // Just now, not tracks run through while the server was asleep: it waits for the screens.
            if (player.currentTime < 1) app.holdForReady(player);
            player.sockets.forEach(socket => {
              app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
            });
            await app.savePlayerState(instanceId);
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
  app.tickNowPlaying(player);
}
