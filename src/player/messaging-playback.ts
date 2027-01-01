// What the room's playback messages do here: the track, its times, pausing and skipping.

import type { VideoItem } from '../shared';
import { SILENCE_VIDEO_URL, SkipJumpTimeKaraoke, SkipJumpTimePlaylist } from './constants';
import type {
  HostSeekData,
  IncomingPlayerMessage,
  LivePositionData,
  PauseStateChangedData,
  PlaybackUpdateData,
  PlayerState,
  ReadyStartData,
  TrackChangedData
} from './types';

/** The viewer's own skip, or one in a preview. */
export function skipHere(p: PlayerState, json: IncomingPlayerMessage): void {
  // While previewing a song, skip by the 5s playlist step so the viewer can check the lyrics,
  // without turning off AutoSync or pausing for the host.
  if (p.previewVideo) {
    const amount = SkipJumpTimePlaylist;
    const forward = json.path === Commands.SKIP_FORWARD;
    p.player!.seekTo(Math.max(0, p.player!.getCurrentTime() + (forward ? amount : -amount)));
    p.player!.playVideo();
    p.core.showToast(`${forward ? '+' : '-'}${amount}s (preview)`);
    return;
  }
  // A viewer's own skip. While the host has paused it stays paused (playing on would put
  // them ahead of everyone); the host's resume brings everyone to the same point.
  p.disableAutoSync(true);
  // The skip wins over a resume sync still waiting or on its way (see pause-state-changed).
  clearTimeout(p.resumeSyncTimer);
  if (p.resumeSyncPending) {
    p.resumeSyncPending = false;
    p.isResumingFromPassthrough = false;
    p.startSyncPasses = 0;
  }
  const amount = p.core.isKaraoke ? SkipJumpTimeKaraoke : SkipJumpTimePlaylist;
  const forward = json.path === Commands.SKIP_FORWARD;
  const hostPaused = !!(p.playerData && p.playerData.paused);
  const by = forward ? amount : -amount;
  const frame = p.pausedFrame;
  // A live video still loading at its live point: where that is isn't known until its frame
  // is up, so the skip is kept until then (see endPausedFrame).
  if (hostPaused && frame && frame.start === null) frame.skip += by;
  else {
    const to = (frame && frame.start !== null ? frame.start : p.player!.getCurrentTime()) + by;
    if (hostPaused) p.holdPausedAt(to);
    else {
      p.player!.seekTo(to);
      p.player!.playVideo(); // seeking can stop playback
    }
  }
  p.core.showToast(`${forward ? '+' : '-'}${amount}s${hostPaused ? ' (the host has paused it)' : ''}`);
}

/** The room's state: all of it on joining, or what changed. */
export function playbackUpdate(p: PlayerState, json: IncomingPlayerMessage): void {
  const data = json.data as PlaybackUpdateData;
  const before = p.playerData;
  // If this is the very first message a client gets, it should replace its state.
  // For all subsequent updates, it should merge, because some updates might be
  // partial (e.g., not including the full playlist).
  if (data.type === 'initial-sync') {
    p.playerData = data.video;
  } else {
    // Merge new data into the existing player state.
    // This prevents the playlist from being wiped out on updates that don't include it.
    p.playerData = Object.assign(p.playerData || {}, data.video);
  }
  // A song from another play (one before a reconnect) goes, as in core.js; this play's is sent again.
  if (p.nowPlaying && p.playerData && p.nowPlaying.start !== p.playerData.lastStartTime) p.applyNowPlaying(null);
  // How far this device's clock is from the server's, for working out the live position later.
  if (
    data.video &&
    Number.isFinite(Number(data.video.lastStartTime)) &&
    Number.isFinite(Number(data.video.currentTime)) &&
    !data.video.paused
  ) {
    p.clockSkew = Date.now() / 1000 - (Number(data.video.lastStartTime) + Number(data.video.currentTime));
  }

  // The specific 'set-track' logic is now handled by the TRACK_CHANGED command.
  // A song stopped while it counts down to its start: no more numbers, and nothing to play at 0.
  if (data.type === 'stop' && p.holdTimer) p.endHold();
  if (data.type === 'stop' && p.readyToPlay && !p.previewVideo) loadSilence(p);
  // The initial sync waits for the player (startPlaying), unless the player was first.
  if (data.type === 'initial-sync' && p.readyToPlay && !p.previewVideo) {
    if (p.initialSyncComplete) catchUp(p, before);
    else p.playInitialSync();
  }
}

/** Nothing of the room's is on now: silence, and the same track later is loaded again (see catchUp). */
function loadSilence(p: PlayerState): void {
  clearTimeout(p.resumeSyncTimer); // no catching up on a track that's gone
  p.player!.loadVideoById(p.core.getId(SILENCE_VIDEO_URL), 0);
  p.currentVideo = null;
  p.lastUrl = null;
}

/** The room's state again, after a dropped connection: what changed meanwhile wasn't heard here. */
function catchUp(p: PlayerState, before: PlayerState['playerData']): void {
  const now = p.playerData;
  if (!now) return;
  const list = now.playlist || [];
  const track = list[now.currentTrack || 0];
  if (!track) {
    if (p.holdTimer) p.endHold();
    if (p.currentVideo || (before && before.playlist && before.playlist.length)) loadSilence(p);
    return;
  }
  if (!p.currentVideo || p.currentVideo.link !== track.link) {
    if (p.holdTimer) p.endHold();
    p.initialSyncComplete = false;
    p.playInitialSync();
  } else if (before && !!before.paused !== !!now.paused) {
    if (now.paused) p.holdPausedAt(Number(now.currentTime) || 0);
    else {
      p.endPausedFrame(false);
      p.player!.playVideo();
      p.syncAfterLoad();
    }
  }
}

/** The room moved to another track, or started this one again. */
export function trackChanged(p: PlayerState, json: IncomingPlayerMessage): void {
  const data = json.data as TrackChangedData;
  // A song from an earlier play isn't shown again: the server sends the new play's (see the
  // server's tickNowPlaying), which comes after this. One for this same play stays.
  if (p.nowPlaying && !(data && data.newLastStartTime === p.nowPlaying.start)) p.applyNowPlaying(null);
  // This is the new authoritative command for changing tracks.
  // A countdown (a time below zero) says what the server's clock reads now, so one applied
  // later (below, or after a preview) still ends when the server's does.
  if (
    data &&
    Number(data.newCurrentTime) < 0 &&
    data.paused !== true &&
    Number.isFinite(Number(data.newLastStartTime))
  ) {
    p.clockSkew = Date.now() / 1000 - (Number(data.newLastStartTime) + Number(data.newCurrentTime));
  }
  if (p.playerData && p.readyToPlay) {
    // Player is ready, apply immediately.
    p.applyTrackChange(data);
  } else {
    // Player isn't ready. Cache the track change data to be applied when it is.
    p.pendingTrackChange = data;
  }
}

/** Every screen has loaded the new track. */
export function readyStart(p: PlayerState, json: IncomingPlayerMessage): void {
  // Every screen has loaded the new track (see holdStart), so the wait ends at a new time:
  // sooner, or for karaoke a full countdown from now, which can be later.
  const d = json.data as ReadyStartData | null | undefined;
  if (!d || !p.playerData) return;
  const track =
    p.playerData.playlist && p.playerData.currentTrack !== undefined
      ? p.playerData.playlist[p.playerData.currentTrack]
      : undefined;
  if (!track || track.link !== d.link || p.playerData.paused) return;
  p.playerData.lastStartTime = d.newLastStartTime;
  p.playerData.currentTime = d.newCurrentTime;
  // Not applied yet (the player wasn't ready): it starts from these times when it is.
  if (p.pendingTrackChange) {
    p.pendingTrackChange.newLastStartTime = d.newLastStartTime;
    p.pendingTrackChange.newCurrentTime = d.newCurrentTime;
    return;
  }
  if (p.previewVideo) return;
  const left = Math.max(0, -Number(d.newCurrentTime) || 0);
  console.log(`[PLAYER] Every screen has loaded the track; starting in ${left.toFixed(1)}s.`);
  if (p.holdTimer) p.holdUntil = Date.now() + left * 1000;
  else if (left > 0) p.holdStart(left);
}

/** A live video's live point is known. */
export function livePosition(p: PlayerState, json: IncomingPlayerMessage): void {
  // The live video's live point is known: the room's time is the stream's own from now on,
  // and this screen is synced to it (it's at the live point already, or goes there).
  if (p.holdTimer) p.endHold(); // not a start to wait for: the live point
  const data = json.data as LivePositionData | null | undefined;
  if (p.playerData && data) {
    // Paused too: the held time is moved into the stream's time (see the server's setLivePosition).
    p.playerData.lastStartTime = data.newLastStartTime;
    p.playerData.currentTime = data.newCurrentTime;
    const allItems: Array<VideoItem | null | undefined> = [...(p.playerData.playlist || []), p.currentVideo];
    allItems.forEach(v => {
      if (v && v.link === data.link) {
        v.live = true;
        v.liveStart = data.liveStart;
      }
    });
    // A track change not applied yet (the player wasn't ready) starts at the live point too,
    // not at the times it came with.
    const pending = p.pendingTrackChange;
    if (pending) {
      const list = pending.playlist || p.playerData.playlist || [];
      const listItem = list[pending.newTrackIndex];
      const link = (pending.track && pending.track.link) || (listItem && listItem.link);
      if (link === data.link) {
        // Its own copies of the track get the live details, as applyTrackChange plays from them.
        [pending.track, listItem].forEach(v => {
          if (v && v.link === data.link) {
            v.live = true;
            v.liveStart = data.liveStart;
          }
        });
        pending.newLastStartTime = data.newLastStartTime;
        pending.newCurrentTime = data.newCurrentTime;
      }
    }
    if (p.currentVideo && p.currentVideo.link === data.link && !p.previewVideo && !p.playerData.paused) {
      p.syncAfterLoad();
    }
  }
}

/** The host skipped or moved to another time. */
export function hostSeek(p: PlayerState, json: IncomingPlayerMessage): void {
  const data = json.data as HostSeekData | null | undefined;
  // A seek during a countdown ends it, or its timer would pause and rewind the seek.
  if (p.holdTimer) {
    clearInterval(p.holdTimer);
    p.holdTimer = null;
    p.hideCountdown();
  }
  if (p.playerData && data) {
    p.playerData.lastStartTime = data.newLastStartTime;
    p.playerData.currentTime = data.newCurrentTime;
    if (typeof data.paused === 'boolean') p.playerData.paused = data.paused;
  }
  if (p.previewVideo) return;
  if (p.player && p.readyToPlay && p.playerData && data) {
    const oldTime = p.player.getCurrentTime();
    const newTime = data.newCurrentTime;
    const diff = newTime - oldTime;

    // A seek while paused stays paused, as the buttons and panel show.
    if (p.playerData.paused) p.holdPausedAt(newTime);
    else {
      p.player.seekTo(newTime);
      p.player.playVideo();
    }

    // How far it really moved, from the server (older servers: from this screen's time).
    const moved = Number.isFinite(Number(data.skipped)) ? Number(data.skipped) : diff;
    const amount = `${moved < 0 ? '-' : '+'}${p.durationText(Math.abs(moved))}`;
    p.core.showToast(
      data.seek ? `Host seek to ${p.durationText(newTime, true)} (${amount})` : `Host skip: ${amount}`
    );
    p.disableAutoSync(true);
  }
}

/** The host paused or resumed. */
export function pauseStateChanged(p: PlayerState, json: IncomingPlayerMessage): void {
  const data = json.data as PauseStateChangedData | null | undefined;
  console.log('[PLAYER] PAUSE_STATE_CHANGED received from world', data);
  if (p.playerData && data) {
    p.playerData.paused = data.paused;
    p.playerData.currentTime = data.currentTime;
    p.playerData.lastStartTime = data.lastStartTime;
  }
  if (p.previewVideo) return;
  if (p.player && p.readyToPlay && data) {
    const { paused, currentTime } = data;
    // Resumed before a paused track's frame was up: it plays from here, with its sound.
    if (!paused) p.endPausedFrame(false);
    if (paused) {
      console.log('[PLAYER] Pausing YouTube');
      p.holdPausedAt(Number(currentTime), false);
      p.core.showToast('Host paused playback.');
      // We no longer call this.disableAutoSync() here to preserve the user's manual toggle state
      // and UI visibility. The SYNC_TIME handler already ignores syncs while paused.
    } else if (Number(currentTime) < 0) {
      // Resumed during a karaoke countdown: wait out what's left of it (holdStart syncs at the end).
      console.log('[PLAYER] Resuming during the countdown,', -currentTime, 's left');
      clearTimeout(p.resumeSyncTimer);
      // Back to the start first: a skip while paused may have moved it, and the hold only
      // rewinds a video that is playing.
      try {
        p.player.seekTo(0);
      } catch (e) {}
      p.holdStart(-Number(currentTime));
      p.core.showToast('Host resumed playback.');
    } else if (p.liveUnsynced(p.currentVideo)) {
      // A live video with no known live point resumes live, not where it was paused.
      console.log('[PLAYER] Resuming a live video at its live point');
      p.seekLiveEdge();
      p.player.playVideo();
      p.core.showToast('Host resumed playback.');
    } else {
      console.log('[PLAYER] Resuming YouTube at', currentTime);
      // Everyone goes to the point the host resumed at (whatever they skipped to while
      // paused), then one sync a moment later corrects for the time the message took.
      p.player.seekTo(currentTime);
      p.player.playVideo();
      p.core.showToast('Host resumed playback.');
      clearTimeout(p.resumeSyncTimer);
      p.resumeSyncTimer = setTimeout(() => {
        if (!p.player || (p.playerData && p.playerData.paused)) return;
        p.resumeSyncPending = true; // a skip before the answer cancels it
        p.isResumingFromPassthrough = true; // a one-time hard seek to the server's time
        p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
      }, 1500);
      // We no longer call this.enableAutoSync() here, which prevents the Auto Sync UI
      // from forcefully appearing on every resume.
    }
  } else {
    console.log('[PLAYER] Player not ready or missing', { player: !!p.player, ready: p.readyToPlay });
  }
}
