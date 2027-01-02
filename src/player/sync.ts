// Adaptive synchronization, drift correction, passthrough visibility resync,
// post-load catch-up passes, and duration formatting.

import {
  LARGE_DRIFT_READINGS,
  LARGE_DRIFT_THRESHOLD,
  MAX_SPEED_ADJUSTMENT,
  MAX_SYNC_ROUND_TRIP_MS,
  PROPORTIONAL_GAIN,
  SETTLED_DRIFT_THRESHOLD,
  SMALL_DRIFT_THRESHOLD,
  START_SYNC_PASSES,
  START_SYNC_THRESHOLD,
  SYNC_INTERVAL_FAST,
  SYNC_INTERVAL_NORMAL,
  SYNC_INTERVAL_SLOW
} from './constants';
import type { PlayerState, SyncTimeData } from './types';

/**
 * Registers visibility change handler to resynchronize player after
 * browser visibility returns (e.g. returning from VR passthrough or tab focus).
 */
export function setupVisibilityHandler(p: PlayerState): void {
  document.addEventListener('visibilitychange', () => {
    // When the tab/window becomes visible again (e.g., exiting Quest passthrough)
    if (document.visibilityState === 'visible') {
      if (p.player && p.readyToPlay && !p.previewVideo) {
        // The visibility change triggers a one-time, authoritative resync.
        // We set a flag to tell the
        // SYNC_TIME handler to perform a hard seek, bypassing the normal auto-sync logic.
        p.isResumingFromPassthrough = true;
        p.resumeSyncPending = true; // a skip before the answer cancels it
        p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
      }
    }
  });
}

/**
 * A length of time for a toast: "5s", "0.25s", "1:40", "1:02:03". `clock` always uses the
 * m:ss form, for a point in the video.
 */
export function durationText(seconds: number, clock?: boolean): string {
  seconds = Math.max(0, Number(seconds) || 0);
  if (seconds < 60 && !clock) return `${Math.round(seconds * 100) / 100}s`;
  const t = Math.round(seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor(t / 60) % 60;
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * Handles an incoming SYNC_TIME reply from the server: measures round-trip latency and drift,
 * updates the diagnostic graphs, executes one-time passthrough/start-load catch-ups, or applies
 * adaptive rate correction / two-reading hard seek when AutoSync is active.
 */
export function handleSyncTime(p: PlayerState, data: SyncTimeData): void {
  p.currentTime = data.currentTime;
  if (p.previewVideo) return;
  // A live stream (Twitch channel, live .m3u8, live YouTube video) has no shared position
  // to keep in sync: each screen plays it live.
  if (p.player && ((p.player.isLive && p.player.isLive()) || p.liveUnsynced(p.currentVideo))) {
    p.isResumingFromPassthrough = false;
    p.resumeSyncPending = false;
    p.startSyncPasses = 0;
    return;
  }
  if (p.player && p.readyToPlay) {
    // Calculate latency on-the-fly from the echoed timestamp
    const roundTripTime = Date.now() - data.clientTimestamp;
    const latency = roundTripTime / 2 / 1000; // latency in seconds
    // A track counting down to its start has nothing to sync to yet, unless this screen
    // asked after loading (below).
    if (Number(data.currentTime) < 0 && !(p.isResumingFromPassthrough && p.startSyncPasses)) return;

    const serverTime = data.currentTime + latency;
    const localTime = p.player.getCurrentTime();
    // Positive timediff means client is BEHIND server. Negative means client is AHEAD.
    const timediff = serverTime - localTime;

    // Store history for the graph
    p.driftHistory!.push(timediff * 1000); // Store in ms
    p.latencyHistory!.push(latency * 1000); // Store in ms
    if (p.driftHistory!.length > p.maxHistoryPoints!) p.driftHistory!.shift();
    if (p.latencyHistory!.length > p.maxHistoryPoints!) p.latencyHistory!.shift();

    // Update the status display graph if it exists.
    if (p.statusElement) {
      p.updateGraphDisplay(timediff, latency);
    }

    // If this sync was triggered by resuming from passthrough/focus, perform a
    // one-time hard seek to get back in sync, regardless of auto-sync state.
    if (p.isResumingFromPassthrough) {
      p.isResumingFromPassthrough = false; // Reset the flag
      p.resumeSyncPending = false;
      p.player.setPlaybackRate(1.0); // Ensure rate is normal
      if (p.playerData && p.playerData.paused) {
        // The host has it paused: go to the held point and stay paused.
        p.holdPausedAt(data.currentTime);
        return;
      }
      // A track that has just loaded (see syncAfterLoad) only moves if it's really out, and
      // is looked at again afterwards, as the seek itself takes time to load.
      const passes = p.startSyncPasses || 0;
      p.startSyncPasses = 0;
      if (passes) {
        if (!Number.isFinite(timediff)) {
          p.syncAfterLoad(passes);
          return;
        } // not the answer to our question
        // Still counting down to the start (see holdStart, which syncs when it ends).
        // A screen not holding yet (it joined during the countdown) waits at 0:00 for what's left.
        if (serverTime < 0) {
          if (!p.holdTimer) {
            try {
              p.player.pauseVideo();
              p.player.seekTo(0);
            } catch (e) {}
            p.holdStart(-serverTime);
          }
          return;
        }
        if (Math.abs(timediff) > START_SYNC_THRESHOLD) {
          console.log(`[PLAYER] The new track is ${timediff.toFixed(2)}s behind the world after loading, catching up.`);
          p.core.showToast(`Catching up: ${timediff > 0 ? '+' : '-'}${p.durationText(Math.abs(timediff))}`);
          p.player.seekTo(serverTime);
          p.player.playVideo();
          if (passes > 1) p.syncAfterLoad(passes - 1);
        }
        if (p.autoSync) {
          p.syncIntervalMs = SYNC_INTERVAL_FAST;
          p.scheduleNextSync();
        }
        return;
      }
      p.core.showToast(`Resyncing after pause...`);
      p.player.seekTo(serverTime);
      // Explicitly call playVideo() after seeking, as seekTo() can sometimes
      // interrupt playback. This ensures the video resumes as expected.
      p.player.playVideo();
      // If auto-sync is on, we should also schedule the next sync to continue.
      // Otherwise, we're done.
      if (p.autoSync) {
        p.syncIntervalMs = SYNC_INTERVAL_FAST; // Start fast after a resync
        p.scheduleNextSync();
      }
      return; // Exit the SYNC_TIME handler for this message
    }

    if (p.autoSync && p.playerData && !p.playerData.paused) {
      // If the player is paused but should be auto-syncing, play it.
      // This handles accidental pauses from media keys, etc. A state of PAUSED (2)
      // is the primary one to correct. BUFFERING (3) should be allowed to continue.
      if (p.player.getPlayerState() === YT.PlayerState.PAUSED) {
        p.core.showToast('Playback resumed by AutoSync.');
        p.player.playVideo();
      }

      // A changed speed and a seek are both heard in music, so neither is done on a reading
      // that may be wrong: an answer that came back late (a busy device or a slow network
      // makes the drift look bigger than it is) is skipped, and a seek waits for a second
      // large reading in a row.
      const correcting = p.player.getPlaybackRate() !== 1.0;
      const late = roundTripTime > MAX_SYNC_ROUND_TRIP_MS;
      const large = !late && Math.abs(timediff) > LARGE_DRIFT_THRESHOLD;
      p.largeDriftReadings = large ? (p.largeDriftReadings || 0) + 1 : 0;
      if (late) {
        // A speed set on an earlier reading isn't left running on one that can't be trusted.
        if (correcting) p.player.setPlaybackRate(1.0);
        p.syncIntervalMs = SYNC_INTERVAL_NORMAL;
      } else if (large && p.largeDriftReadings < LARGE_DRIFT_READINGS) {
        // Checked again very soon, before anything is changed.
        p.syncIntervalMs = SYNC_INTERVAL_FAST;
      } else if (large) {
        p.largeDriftReadings = 0;
        // Large drift, a hard seek is necessary for a quick correction.
        const direction = timediff > 0 ? 'FORWARDS +' : 'BACKWARDS -';
        const amount = Math.abs(Math.round(timediff * 100) / 100);
        p.core.showToast(`Resyncing: ${direction}${amount}s`);
        p.player.seekTo(serverTime);
        p.player.setPlaybackRate(1.0); // Ensure rate is normal after a seek.
        // High drift, so we should check again very soon.
        p.syncIntervalMs = SYNC_INTERVAL_FAST;
      } else if (Math.abs(timediff) > (correcting ? SETTLED_DRIFT_THRESHOLD : SMALL_DRIFT_THRESHOLD)) {
        // Small drift, adjust playback speed for a smooth, unnoticeable correction.
        // The adjustment is proportional to the drift. A positive drift means we are
        // behind, so we need to speed up (newRate > 1.0).
        let adjustment = timediff * PROPORTIONAL_GAIN;
        // Clamp the adjustment to prevent extreme (and noticeable) speed changes.
        adjustment = Math.max(-MAX_SPEED_ADJUSTMENT, Math.min(MAX_SPEED_ADJUSTMENT, adjustment));
        const newRate = 1.0 + adjustment;
        p.player.setPlaybackRate(newRate);
        // Moderate drift, check again at a normal rate.
        p.syncIntervalMs = SYNC_INTERVAL_NORMAL;
      } else {
        // We are in sync, ensure playback rate is normal.
        if (correcting) {
          p.player.setPlaybackRate(1.0);
        }
        // Low drift, we can afford to check less frequently.
        p.syncIntervalMs = SYNC_INTERVAL_SLOW;
      }
      // Schedule the next sync with the newly determined interval.
      p.scheduleNextSync();
    }
  }
}

/**
 * Puts a track that has just been loaded where the world is, once it plays: it asks the
 * server for the time and seeks there if this screen is more than START_SYNC_THRESHOLD out
 * (see SYNC_TIME). It waits for the track to play first, as YouTube drops a seek made while
 * it's still loading, which would leave it at 0:00. Works with Auto Sync off.
 */
export function syncAfterLoad(p: PlayerState, passes: number = START_SYNC_PASSES): void {
  clearTimeout(p.resumeSyncTimer);
  let tries = 0;
  const resync = (): void => {
    if (p.previewVideo || !p.player || (p.playerData && p.playerData.paused)) return;
    let state: number | undefined;
    try {
      state = p.player.getPlayerState();
    } catch (e) {}
    if (state !== YT.PlayerState.PLAYING && ++tries < 30) {
      p.resumeSyncTimer = setTimeout(resync, 500);
      return;
    }
    p.startSyncPasses = passes;
    p.resumeSyncPending = true; // a skip before the answer cancels it
    p.isResumingFromPassthrough = true;
    p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
  };
  p.resumeSyncTimer = setTimeout(resync, 500);
}

/**
 * Schedules the next sync request via WebSocket based on current `syncIntervalMs`.
 */
export function scheduleNextSync(p: PlayerState): void {
  // Clear any pending timeout to avoid duplicates.
  clearTimeout(p.syncTimeout!);

  // Only schedule if autoSync is enabled.
  if (!p.autoSync) return;

  p.syncTimeout = setTimeout(() => {
    p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
  }, p.syncIntervalMs);
}

/**
 * Enables automatic time synchronization against the server.
 */
export function enableAutoSync(p: PlayerState): void {
  if (!p.autoSync) {
    p.autoSync = true;
    if (p.statusElement) p.statusElement.style.display = 'flex';
    p.core.showToast('AutoSync has been enabled.');
    // Start with a fast interval to get in sync quickly.
    p.syncIntervalMs = SYNC_INTERVAL_FAST;
    p.scheduleNextSync();
  }
}

/**
 * Disables automatic time synchronization against the server.
 */
export function disableAutoSync(p: PlayerState, fromManualSkip: boolean = false): void {
  if (p.autoSync) {
    p.autoSync = false;
    clearTimeout(p.syncTimeout!);
    p.syncTimeout = null;
    // A correction under way would otherwise leave the video a little fast or slow for good.
    try {
      if (p.player && p.player.getPlaybackRate() !== 1.0) p.player.setPlaybackRate(1.0);
    } catch (e) {}
    if (p.statusElement) p.statusElement.style.display = 'none';
    p.core.showToast(fromManualSkip ? 'AutoSync disabled by manual skip.' : 'AutoSync has been disabled.');
    if (fromManualSkip) {
      p.core.sendMessage({ path: Commands.AUTO_SYNC_STATE_CHANGED, data: { enabled: false } });
    }
  }
}
