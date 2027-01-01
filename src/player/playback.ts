// Track playback lifecycle: startup, initial sync, track changes, karaoke countdown holds,
// paused-join first-frame loading, local previews, now-playing card, seeking, mute, and volume.

import type { NowPlayingInfo, VideoItem } from '../shared';
import {
  COUNTDOWN_NUMBERS_S,
  PAUSED_FRAME_MAX_MS,
  SILENCE_VIDEO_URL,
  SYNC_INTERVAL_FAST
} from './constants';
import type { PlayerState, TrackChangedData } from './types';

/** Resolves after a given number of seconds. */
export function waitFor(seconds: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(() => resolve(), seconds * 1000);
  });
}

/**
 * The first time the player can play: plays the world's track, which waited for this.
 * Runs once the default video plays, fails, or takes too long (see onYouTubeIframeAPIReady).
 */
export function startPlaying(p: PlayerState): void {
  if (p.readyToPlay) return;
  p.readyToPlay = true;
  if (p.previewVideo) {
    if (p.pendingTrackChange && p.playerData) p.applyTrackChange(p.pendingTrackChange);
    p.pendingTrackChange = null;
    p.initialSyncComplete = true;
    return;
  }
  if (p.pendingTrackChange && p.playerData) {
    // A track change was received before we were ready. Apply it now.
    const data = p.pendingTrackChange;
    p.pendingTrackChange = null;
    p.applyTrackChange(data);
  } else {
    p.playInitialSync();
  }
}

/** Plays where the world is (joining, or rejoining, an instance that has a playlist), once. */
export function playInitialSync(p: PlayerState): void {
  if (p.previewVideo) {
    p.initialSyncComplete = true;
    return;
  }
  if (!p.playerData || !p.playerData.playlist || !p.playerData.playlist.length || p.initialSyncComplete) return;
  // The sync may have waited (up to DEFAULT_VIDEO_WAIT_MS) for the player, so a playing track
  // starts where it is now; a paused one at its stored time.
  const d = p.playerData;
  const live = Date.now() / 1000 - (p.clockSkew || 0) - Number(d.lastStartTime);
  const start = !d.paused && Number.isFinite(live) ? Math.max(0, live) : d.currentTime;
  p.playVidya(d.currentTrack!, start, true);
  p.initialSyncComplete = true;
  // Joining takes time to load too, so it catches up once it plays. During a karaoke
  // countdown it waits at 0:00 for what's left of it instead.
  if (!d.paused && live < 0 && live > -30) p.holdStart(-live);
  else if (!d.paused) p.syncAfterLoad();
  // This is the first sync, so we should start with a fast interval.
  if (p.autoSync) {
    p.syncIntervalMs = SYNC_INTERVAL_FAST;
    p.scheduleNextSync();
  }
}

/** Attempts to initiate player playback if not already started. */
export function startPlayerOrNot(p: PlayerState): void {
  if (p.player && !p.isPlayerStarted && p.core.connected() && !p.readyToPlay) {
    p.clickMiddle();
    p.isPlayerStarted = true;
  }
}

/** Seeks playback relative to the current position. */
export function seek(p: PlayerState, time: number): string | undefined {
  if (p.player) {
    const timeForward = p.player.getCurrentTime() + time;
    p.player.seekTo(timeForward);
    return 'Seeking to: ' + timeForward;
  }
  return undefined;
}

/** The room's radio song (or null for none), for the player's station card, now or once it's made. */
export function applyNowPlaying(p: PlayerState, np: NowPlayingInfo | null): void {
  p.nowPlaying = np;
  if (p.player && typeof p.player.setNowPlaying === 'function') {
    p.player.setNowPlaying(np ? np.link : '', np ? np.text : '');
  }
}

/**
 * Applies an authoritative track change received from the server.
 */
export function applyTrackChange(p: PlayerState, data: TrackChangedData): void {
  const pd = p.playerData!;
  if (data.playlist) {
    pd.playlist = data.playlist;
  }
  if (!Array.isArray(pd.playlist)) pd.playlist = [];
  pd.currentTrack = data.newTrackIndex;
  pd.lastStartTime = data.newLastStartTime;
  // The new track's own time, so a preview that ends while it's paused starts it there.
  pd.currentTime = Number(data.newCurrentTime) || 0;
  if (typeof data.paused === 'boolean') pd.paused = data.paused;

  const index = data.newTrackIndex;
  // Plays the server's track even if this copy of the playlist has drifted, and refreshes it.
  p.core.fixTrackMismatch(pd, data);
  p.initialSyncComplete = true; // A track change is a definitive sync.
  if (p.previewVideo) return;

  // The server provides the definitive start time. A time below zero is a countdown (karaoke
  // songs): the track loads now and starts when it reaches zero, on every screen together.
  // A countdown is measured from when the server starts the track, not from the time in the
  // message, which is out of date when this runs later (the player wasn't ready, or a preview
  // was playing): what's left is waited, and a track that has started plays where it is.
  let at = Number(data.newCurrentTime) || 0;
  if (at < 0 && Number.isFinite(p.clockSkew) && Number.isFinite(Number(data.newLastStartTime))) {
    at = Math.max(at, Date.now() / 1000 - (p.clockSkew as number) - Number(data.newLastStartTime));
  }
  p.playVidya(index, Math.max(0, at), true, undefined, data.track);
  clearInterval(p.holdTimer!);
  p.holdTimer = null;
  p.hideCountdown();
  // Everyone gets the track at the same moment, but each device takes its own time to load
  // it, so without this a slow one stays that far behind for the whole song (heard most in
  // karaoke, where nobody uses Auto Sync).
  if (pd.paused) return;
  if (at < 0) p.holdStart(-at);
  else p.syncAfterLoad();

  // When a track changes, sync fast so the new song starts off in sync.
  if (p.autoSync) {
    p.syncIntervalMs = SYNC_INTERVAL_FAST;
    p.scheduleNextSync();
  }
}

/**
 * Holds a track that has just been loaded at its start for `seconds`, then plays it. The
 * time is used to load it, so it starts at once when the wait ends. YouTube plays a track as
 * soon as it has loaded whatever it's told while loading, so it's paused again as often as
 * it starts.
 */
export function holdStart(p: PlayerState, seconds: number): void {
  clearTimeout(p.resumeSyncTimer);
  p.holdUntil = Date.now() + seconds * 1000;
  console.log(`[PLAYER] Holding the new track for ${seconds.toFixed(1)}s so everyone starts together.`);
  let shown = 0;
  const video = p.currentVideo || null;
  // Karaoke counts down over the whole screen; a playlist track just waits at its first frame.
  const countdown = p.core.isKaraoke === true;
  if (countdown) {
    const singer = video ? (video.user ? video.user.name : video.user) : undefined;
    p.showCountdown(null, singer, video ? video.title : undefined);
  }
  // Told once, when this screen has loaded the track: the room starts it when every screen has
  // (see App.holdForReady). Karaoke's countdown doesn't wait for it, which does no harm.
  let readySent = false;
  // The start this hold is for: a report meant for an earlier start of the same track (a
  // restarted song) isn't counted for this one (see App.trackReady).
  const start = p.playerData ? Number(p.playerData.lastStartTime) : NaN;
  const ready = (): void => {
    if (readySent || !(video && video.link)) return;
    readySent = true;
    p.core.sendMessage({
      path: Commands.TRACK_READY,
      data: Object.assign({ link: video.link }, Number.isFinite(start) ? { start } : {})
    });
  };
  // Held at its start once it plays (see onYouTubeState, and below). A video that hasn't
  // started loading is left to load: paused then, YouTube may never load it at all.
  p.holdLoaded = () => {
    try {
      p.player!.pauseVideo();
      if (p.player!.getCurrentTime() > 0.2) p.player!.seekTo(0);
    } catch (e) {}
    ready();
  };
  try {
    if (p.player!.getPlayerState() === YT.PlayerState.PLAYING && p.hasTrackLoaded(video)) p.holdLoaded();
  } catch (e) {}
  clearInterval(p.holdTimer!);
  p.holdTimer = setInterval(() => {
    const paused = p.playerData && p.playerData.paused;
    // A live video the server didn't know was live goes to its live point instead (see
    // onYouTubeState), so it isn't held at its start.
    let live = false;
    try {
      live = p.isLiveTrack(video);
    } catch (e) {}
    if (Date.now() >= p.holdUntil! || p.previewVideo || paused || live) {
      p.endHold();
      if (p.previewVideo || paused) return;
      if (live) {
        ready();
        try {
          p.player!.playVideo();
        } catch (e) {}
        return;
      }
      let state: number | undefined;
      try {
        state = p.player!.getPlayerState();
      } catch (e) {}
      console.log(`[PLAYER] Countdown over, playing (the player's state was ${state}).`);
      try {
        p.player!.playVideo();
      } catch (e) {}
      p.syncAfterLoad();
      return;
    }
    // A new number each second, over the whole screen, for the last few: before that it's
    // still waiting for everyone's screen to load the song (see the server's holdForReady).
    const left = Math.ceil((p.holdUntil! - Date.now()) / 1000);
    if (countdown && left !== shown && left <= COUNTDOWN_NUMBERS_S) {
      shown = left;
      p.showCountdown(left);
    }
    try {
      const state = p.player!.getPlayerState();
      if (!p.hasTrackLoaded(video)) {
        // Still the last video (or the default one): its playing says nothing of this track.
      } else if (state === YT.PlayerState.PLAYING) {
        // It has loaded enough to play: held here until the start.
        p.holdLoaded!();
      } else if (state === YT.PlayerState.PAUSED && p.loadedSome()) {
        ready();
      }
    } catch (e) {}
  }, 150);
}

/**
 * Whether the player has this track's own video: YouTube's says which video it has, and may
 * still have the last one (or the default one) while the track loads. Another source is
 * loaded for the track itself.
 */
export function hasTrackLoaded(p: PlayerState, video?: VideoItem | null): boolean {
  try {
    if (p.player!.isYouTube && !p.player!.isYouTube()) return true;
    if (!video || !video.link) return false;
    const yt = p.yt || p.player!;
    const d = yt.getVideoData && yt.getVideoData();
    return !!(d && d.video_id && d.video_id === p.core.getId(video.link));
  } catch (e) {
    return false;
  }
}

/** Ends a hold (holdStart) without playing. */
export function endHold(p: PlayerState): void {
  clearInterval(p.holdTimer!);
  p.holdTimer = null;
  p.holdLoaded = null;
  p.hideCountdown();
}

/**
 * Whether the paused track has some of itself loaded, so it can start at once. A YouTube
 * video says how much; another source, paused by the hold, has loaded its start.
 */
export function loadedSome(p: PlayerState): boolean {
  try {
    if (p.player!.isYouTube && !p.player!.isYouTube()) return true;
    if (!p.hasTrackLoaded(p.currentVideo)) return false; // the last video's, not this one's
    const yt = p.yt || p.player!;
    return (
      typeof yt.getVideoLoadedFraction === 'function' &&
      yt.getVideoLoadedFraction() > 0 &&
      typeof yt.getDuration === 'function' &&
      yt.getDuration() > 0
    );
  } catch (e) {
    return false;
  }
}

/**
 * Starts or stops a local song preview on this viewer's screen.
 * While previewing, room playback updates are recorded in `this.playerData` without
 * interrupting the preview; stopping restores the room's current track (or silence when idle).
 */
export function applyPreview(p: PlayerState, video: VideoItem | null): void {
  clearTimeout(p.resumeSyncTimer);
  p.resumeSyncPending = false;
  p.isResumingFromPassthrough = false;
  if (video && video.link) {
    p.endPausedFrame(false); // the preview is loaded in its place
    p.previewVideo = video;
    // A track change that came before the player was ready only updates playerData now
    // (applyTrackChange stops there while previewing), so stopping goes back to the right track.
    if (p.pendingTrackChange && p.playerData) {
      const pending = p.pendingTrackChange;
      p.pendingTrackChange = null;
      p.applyTrackChange(pending);
    }
    p.readyToPlay = true;
    clearTimeout(p.syncTimeout!);
    try {
      p.player!.setPlaybackRate(1.0);
    } catch (e) {}
    p.failure = null; // a new load: its own failure, if any, says so
    p.shownLink = '';
    // `start`: handed over from the world's video player, where it was (see core.js createBrowser).
    const start = Math.max(0, Number(video.start) || 0);
    if (p.player!.loadMedia) p.player!.loadMedia(video.link, start, video);
    else p.player!.loadVideoById(p.core.getId(video.link), start);
    p.player!.playVideo();
    p.restartLoading();
    p.setVolume('spatial');
    p.lastUrl = video.link;
    p.currentVideo = video;
    p.core.showToast('Previewing: ' + (video.title || 'song'));
    return;
  }
  if (!p.previewVideo) return;
  p.previewVideo = null;
  p.lastUrl = null;
  try {
    p.player!.setPlaybackRate(1.0);
  } catch (e) {}
  const d = p.playerData;
  if (d && Array.isArray(d.playlist) && d.playlist.length > 0 && d.currentTrack !== undefined && d.playlist[d.currentTrack]) {
    // During a karaoke countdown it waits at 0:00 for what's left of it, as when joining.
    const live = Date.now() / 1000 - (p.clockSkew || 0) - Number(d.lastStartTime);
    const counting = !d.paused && live < 0 && live > -30;
    const start = d.paused ? Math.max(0, Number(d.currentTime) || 0) : counting ? 0 : Math.max(0, p.worldTime());
    p.playVidya(d.currentTrack, start, true);
    p.initialSyncComplete = true;
    if (counting) p.holdStart(-live);
    else if (!d.paused) p.syncAfterLoad();
    if (p.autoSync) {
      p.syncIntervalMs = SYNC_INTERVAL_FAST;
      p.scheduleNextSync();
    }
  } else {
    p.currentVideo = null;
    if (p.player!.loadMedia) p.player!.loadMedia(SILENCE_VIDEO_URL, 0);
    else p.player!.loadVideoById(p.core.getId(SILENCE_VIDEO_URL), 0);
    p.core.showToast('Preview stopped');
  }
}

/**
 * Loads and begins playing a video track at a specific time offset.
 */
export function playVidya(
  p: PlayerState,
  currentTrack: number,
  currentTime?: number,
  force?: boolean,
  _volume?: number,
  track?: VideoItem
): void {
  if (p.playerData) {
    const video = track || (p.playerData.playlist && p.playerData.playlist[currentTrack]);
    if (!video) {
      console.warn(`[PLAYER] No track at index ${currentTrack}.`);
      return;
    }
    if (p.lastUrl !== video.link || force) {
      const start = p.startAt(video, currentTime);
      p.liveJumped = null; // see onYouTubeState
      p.failure = null; // a new load: its own failure, if any, says so
      p.shownLink = '';
      p.endPausedFrame(false); // an earlier paused load's frame isn't this one's
      if (p.player!.loadMedia) p.player!.loadMedia(video.link, start, video);
      else p.player!.loadVideoById(p.core.getId(video.link), start);
      p.restartLoading();
      if (p.playerData.paused && (!p.player!.isYouTube || p.player!.isYouTube())) {
        p.showPausedFrame(video, start);
      } else if (p.playerData.paused) {
        p.player!.pauseVideo();
      } else {
        p.player!.playVideo();
      }
      p.core.showToast('Playing: ' + video.title);
      p.setVolume('spatial');
    }
    p.lastUrl = video.link;
    p.currentVideo = video;
  } else {
    console.log('No player data!');
  }
}

/**
 * A YouTube track loaded while the host has it paused (joining a paused room, say). Paused
 * straight after loading, YouTube never loads it, and the screen stays black until the host
 * resumes (see holdStart). So it plays muted until its first frame is up (onYouTubeState),
 * then pauses at the room's point (endPausedFrame).
 */
export function showPausedFrame(p: PlayerState, video: VideoItem, start?: number): void {
  p.pausedFrame = { link: video.link, start: Number.isFinite(start) ? (start as number) : null, skip: 0 };
  try {
    p.player!.mute();
  } catch (e) {}
  p.player!.playVideo();
  clearTimeout(p.pausedFrameTimer);
  p.pausedFrameTimer = setTimeout(() => p.endPausedFrame(true), PAUSED_FRAME_MAX_MS);
}

/**
 * Keeps the track paused at `time` (the host paused, seeked or skipped while paused). While
 * a paused track is still playing muted for its first frame (showPausedFrame), it isn't
 * paused yet, which would leave the screen black: it pauses at `time` once the frame is up.
 */
export function holdPausedAt(p: PlayerState, time: number, seek: boolean = true): void {
  if (p.pausedFrame) {
    if (Number.isFinite(Number(time))) p.pausedFrame.start = Number(time);
    return;
  }
  if (seek) p.player!.seekTo(time);
  p.player!.pauseVideo();
}

/**
 * Ends showPausedFrame's muted play: with `pause`, the track goes back to where the room has
 * it paused, while it's still paused and the same track. The sound is as the viewer had it.
 */
export function endPausedFrame(p: PlayerState, pause: boolean): void {
  const f = p.pausedFrame;
  if (!f) return;
  p.pausedFrame = null;
  clearTimeout(p.pausedFrameTimer);
  const video = p.currentVideo;
  if (pause && p.playerData && p.playerData.paused && !p.previewVideo && video && video.link === f.link) {
    try {
      p.player!.pauseVideo();
      if (f.start !== null) p.player!.seekTo(f.start);
      else if (f.skip && p.hasTrackLoaded(video)) {
        p.player!.seekTo(Math.max(0, p.player!.getCurrentTime() + f.skip));
      }
    } catch (e) {}
  }
  try {
    p.setMute();
  } catch (e) {}
}

/** Updates mute status on the active player based on `core.params`. */
export function setMute(p: PlayerState): void {
  // Kept quiet while a paused track plays only to show its frame (see showPausedFrame).
  if (p.pausedFrame || p.core.params.mute === 'true' || p.core.params.volume === 0) {
    p.player!.mute();
  } else {
    p.player!.unMute();
  }
}

/**
 * Sets playback volume on the active player.
 * `type`: Volume update origin ("spatial": distance fade, "world": a world script's scale).
 */
export function setVolume(p: PlayerState, type?: string): void {
  p.core.params.volume = Number(p.core.params.volume);
  if (p.player!.getVolume() != p.core.params.volume) {
    p.player!.setVolume(p.core.params.volume);
    // A world script's scale (core.js setVolumeScale) can change every frame: never a toast.
    // One still to come from the distance fade goes too, as it would show this volume.
    if (type === 'world') {
      clearTimeout(p.spatialUpdateTimeout);
      return;
    }
    const isSpatial = type === 'spatial';
    // The world can hide the distance fade's (the `spatial-toasts` setting).
    if (isSpatial && p.core.params['spatial-toasts'] === 'false') return;
    const showToast = (): void =>
      p.core.showToast((isSpatial ? '(spatial) ' : '') + 'vol: ' + p.core.params.volume + '%');
    if (isSpatial) {
      clearTimeout(p.spatialUpdateTimeout);
      p.spatialUpdateTimeout = setTimeout(() => showToast(), 600);
    } else {
      showToast();
    }
  }
}
