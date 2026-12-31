// Periodic Unity / PageVideo state polling, clock extrapolation, duration discovery,
// readiness reporting, and play-state accessors.

import type { VideoItem } from '../shared';
import {
  DURATION_TRIES,
  GET_TIMEOUT_MS,
  IP_CHECKS_MS,
  POLL_MS,
  PREPARE_TIMEOUT_MS,
  SETTLE_MS,
  SETTLE_STANDALONE_MS,
  SMOOTH_PLAY_MS,
  STALL_MS,
  SYNC_EVERY_MS,
  UNLABELLED_AUDIO,
  WEBM_PREPARE_TIMEOUT_MS,
  YOUTUBE_PREPARE_TIMEOUT_MS
} from './constants';
import { isPageVideo, type NativeScreenState, type StatePropName } from './types';

/** Starts reading the player's state, and Auto Sync's checks. */
export function startPolling(s: NativeScreenState): void {
  s.state = { isPrepared: false, isPlaying: false, duration: 0 };
  s.lastRaw = s.vp!.time;
  s.pollTimer = setInterval(() => s.poll(), POLL_MS);
  s.syncTimer = setInterval(() => {
    if (s.autoSync && !s.wantPaused) s.requestSync(false);
  }, SYNC_EVERY_MS);
}

/**
 * Queries Unity for component state (`isPlaying`, `isPrepared`, `duration`).
 */
export async function readState(s: NativeScreenState): Promise<void> {
  const vp = s.vp;
  const P = BS.PN || BS.PropertyName;
  if (!vp || (!P && !isPageVideo(vp))) return;
  const st = s.state!;
  const get = (name: StatePropName): Promise<unknown> => {
    if (isPageVideo(vp)) return Promise.resolve(vp.read(name)); // a page's video (PageVideo)
    if (typeof vp.GetProperty !== 'function') return Promise.resolve(vp[name]);
    // No answer (an error or a timeout) leaves that value as it was: the component's own field
    // is stale, so it isn't used as a reading.
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(undefined), GET_TIMEOUT_MS);
      const done = (v: unknown): void => {
        clearTimeout(timer);
        resolve(v);
      };
      try {
        Promise.resolve(vp.GetProperty!(P![name])).then(done, () => done(undefined));
      } catch (e) {
        done(undefined);
      }
    });
  };
  const names: StatePropName[] = ['isPlaying'];
  if (!st.isPrepared) names.push('isPrepared');
  // A file that hasn't given its length a while after loading won't, so stop asking.
  if (!(st.duration > 0) && (s.durationTries || 0) < DURATION_TRIES) {
    names.push('duration');
    if (s.prepared) s.durationTries = (s.durationTries || 0) + 1;
  }
  // Why it stopped, if it has: sent as it changes too (see sdkFailure).
  if (P && P.failure != null && !st.isPlaying) names.push('failure');
  const values = await Promise.all(names.map(get));
  if (s.destroyed || vp !== s.vp) return;
  const said = names.map((n, i) => `${n} ${values[i]}`).join(', ');
  if (said !== s.lastSaid) {
    s.lastSaid = said;
    s.trace(`Unity says ${said} (time ${vp.time})`);
  }
  names.forEach((n, i) => {
    const v = values[i];
    if (v === undefined || v === null) return;
    if (n === 'duration') {
      const d = Number(v);
      st.duration = Number.isFinite(d) && d > 0 ? d : 0;
    } else if (n === 'failure') {
      st.failure = typeof v === 'string' ? v : '';
    } else {
      st[n] = v === true || v === 'true' || v === 1;
    }
  });
  // Stopped by itself while it should be playing: the file has ended. Without a length that's
  // the only way to tell, and playing again would start it over, so it stays stopped until
  // someone seeks, skips or changes track. Only a stop after Unity itself said it was playing
  // since the last toggle counts, so a reading that hasn't caught up with a toggle doesn't.
  const isPlaying = names.indexOf('isPlaying');
  const reported = isPlaying >= 0 && values[isPlaying] !== undefined && values[isPlaying] !== null;
  // A Bilibili page says when its video has ended; not playing there is a pause, a reload or a wait.
  if (isPageVideo(vp)) {
    if (vp.reported && vp.reported.ended && s.endedAt == null && !s.wantPaused) s.endedAt = s.localTimeAt(true);
    else if (reported && st.isPlaying) s.seenPlaying = true;
    return;
  }
  if (reported && st.isPlaying) s.seenPlaying = true;
  // A YouTube video stops by itself while it waits for more of the stream too, so there only
  // a stop near its end is the end, and with no known length it never is (the server moves on).
  else if (
    reported &&
    s.seenPlaying &&
    !s.wantPaused &&
    s.endedAt == null &&
    (!s.youtubeId || (s.duration() > 0 && s.localTimeAt(true) >= s.duration() - 3))
  ) {
    s.endedAt = s.localTimeAt(true);
  }
}

/**
 * Whether Unity's time has moved on since poll last read it the way playing moves it: not a
 * seek's landing, which moves it a hair or a long way (a late reading's longer step still counts).
 */
export function movedSinceRead(s: NativeScreenState, now: number): boolean {
  const vp = s.vp;
  if (!vp || s.lastRaw == null || vp.time === s.lastRaw) return false;
  const step = Number(vp.time) - Number(s.lastRaw);
  const since = s.lastTimeAt != null ? (now - s.lastTimeAt) / 1000 : 1;
  return step >= 0.5 && step <= since + 1.5;
}

/**
 * Periodic poll handler querying Unity properties and updating base clock.
 */
export async function poll(s: NativeScreenState): Promise<void> {
  if (!s.vp || s.destroyed || s.polling) return;
  s.polling = true;
  try {
    await s.readState();
  } finally {
    s.polling = false;
  }
  const vp = s.vp;
  if (!vp || s.destroyed) return;
  const reason = s.warned || s.wentToBrowser ? '' : s.sdkFailure();
  if (reason && typeof s.core.playFileInBrowser === 'function') {
    s.playerFailed(reason);
    return;
  }
  const now = performance.now();
  // Unity sends the time once a second, as each second starts, so it is exact when it arrives.
  if (vp.time !== s.lastRaw) {
    s.trace(`Unity's time ${s.lastRaw} -> ${vp.time}`);
    // How far it has played while meant to play, for SMOOTH_PLAY_MS (see watchStalls): the
    // video's own time moving on, not time paused or held, nor a seek, which jumps further than
    // the time since the last reading (a late poll's longer step still counts).
    const step = Number(vp.time) - Number(s.lastRaw);
    const since = s.lastTimeAt != null ? (now - s.lastTimeAt) / 1000 : 1;
    // Playing on (not a seek's landing, which moves it a hair or a long way): see applyPaused.
    // Only while it's meant to play: the last second's report after a pause isn't playing.
    const meantToPlay = !s.wantPaused && !(s.held() && !s.warming);
    if (meantToPlay && s.movedSinceRead(now)) {
      s.lastAdvancedAt = now;
      // A sound this viewer just chose plays (its time moves on as playing moves it, not just
      // a report that it plays): kept (see core.setYouTubeAudio).
      // Not the muted warm-up's movement during a countdown: once the hold is over.
      // The sound seen playing, for a later choice's rollback (see core.setYouTubeAudio).
      if (s.youtubeId && !s.held() && !s.warming) s.playedOnce = true; // seen playing, not the countdown's warm-up (see watchStart)
      if (s.youtubeId && !s.held() && s.tracks) {
        const played = (s.core.ytAudioPlayed = s.core.ytAudioPlayed || new Map());
        played.delete(s.youtubeId);
        // A stream with no track name while others have one: UNLABELLED_AUDIO, not '' (none chosen).
        played.set(
          s.youtubeId,
          s.tracks.audio || (s.tracks.audioTracks && s.tracks.audioTracks.length ? UNLABELLED_AUDIO : '')
        );
        while (played.size > 50) {
          const oldest = played.keys().next().value;
          if (oldest !== undefined) played.delete(oldest);
        }
      }
      if (s.youtubeId && !s.soundSettled && !s.held()) {
        s.soundSettled = true;
        if (typeof s.core.youtubeSoundSettled === 'function') {
          s.core.youtubeSoundSettled(s.youtubeId, true, s.soundTrial);
        }
      }
    }
    if (s.lastRaw != null && step > 0 && step <= since + 1.5 && !s.wantPaused && !s.held()) {
      s.playedMs = (s.playedMs || 0) + step * 1000;
      // Played smoothly: SMOOTH_PLAY_MS in one run, with no stall in it (a stall starts the run again, see watchStalls).
      // A late poll whose time moved much less than the time since: it stood still meanwhile,
      // a stall watchStalls didn't see (it reads the time only on polls), so the run starts again.
      // One meant to play throughout (no pause or play since) only; a late poll that played all along keeps its credit.
      // The run starts from this reading: what played before the stall isn't part of it (it still counts in playedMs).
      const stalled =
        (since - step) * 1000 >= STALL_MS &&
        s.lastTimeAt != null &&
        (s.lastPlayPauseAt || -Infinity) < s.lastTimeAt;
      const before = stalled ? 0 : s.smoothMs || 0;
      s.smoothMs = stalled ? 0 : before + step * 1000;
      if (
        s.youtubeId &&
        before < SMOOTH_PLAY_MS &&
        s.smoothMs >= SMOOTH_PLAY_MS &&
        typeof s.core.youtubeNativePlayed === 'function'
      ) {
        s.core.youtubeNativePlayed();
      }
    }
    s.lastRaw = vp.time;
    s.lastTimeAt = now;
    s.baseTime = Number(vp.time) || 0;
    s.baseAt = now;
    s.lastMovedAt = now;
  }
  // Loaded once Unity says so, or once the time starts moving (in case it never does).
  // A page's video only once it says it has a frame: its length can come first.
  const page = isPageVideo(vp);
  const st = s.state!;
  if (!s.prepared && (st.isPrepared || (!page && (st.duration > 0 || Number(vp.time) > 0)))) {
    s.prepared = true;
    s.trace(`prepared (isPrepared ${st.isPrepared}, duration ${st.duration}, time ${vp.time})`);
    s.core.syncSecondScreens(); // its picture is a texture they can show now (see textureId)
    s.reportDuration();
    s.requestSync(true); // start where everyone else is
    s.reportReadySoon();
    // YouTube that should play now: checked to start, as its first jump (to where the world
    // is) can leave it frozen. A countdown checks at its end instead.
    // The earlier sound's one more go (audioOnce) is checked too, preview or not.
    if (s.youtubeId && !s.wantPaused && !s.held() && (!s.isPreview() || s.soundTrial || s.audioOnce != null)) {
      s.watchStart(performance.now(), 0);
    }
    // The default video starts at the snippet's start, as the browser's does (nobody to sync with).
    if (s.isDefault && (s.startPending || s.defaultStart > 0)) {
      s.startPending = false;
      s.seek(s.defaultStart);
    } else if (s.startPending && s.isPreview()) {
      s.startPending = false;
      s.seek(s.localStart);
    }
  }
  // Not loaded in time: the browser tries it instead (it plays more formats). WebM gets less
  // time, as Unity's player takes only VP8 WebM on PC, and most WebM now is VP9.
  // The path only, as core.js's wantsNativeScreen reads it, so a query can't make a link look like WebM.
  const u = typeof MediaSources !== 'undefined' && MediaSources.parseUrl ? MediaSources.parseUrl(String(s.link)) : null;
  const webm = !!u && /\.webm$/i.test(u.pathname);
  const timeout = s.youtubeId ? YOUTUBE_PREPARE_TIMEOUT_MS : webm ? WEBM_PREPARE_TIMEOUT_MS : PREPARE_TIMEOUT_MS;
  if (!s.prepared && now - s.startedAt > timeout && !s.warned) {
    s.warned = true;
    console.warn(`[NativeScreen] ${s.link} hasn't loaded after ${timeout / 1000}s.`);
    if (s.youtubeId && s.m) s.logSeen();
    // A sound being tried that didn't load: the one before it is theirs again, and the world's
    // player has one more go with it, from where it is (rebuildNativeScreen); if that doesn't
    // load either (no sound being tried then), the browser plays it.
    if (s.retryEarlierSound()) return;
    if (typeof s.core.playFileInBrowser === 'function') s.toBrowser('not loaded in time'); // gives back a sound being tried too
    else {
      s.core.showToast(
        "This file won't load on the world's video player. The link may be wrong, or the format unsupported.",
        8000
      );
    }
  }
  // YouTube not loaded yet: asked whether YouTube will refuse the player (see IP_CHECKS_MS).
  if (s.youtubeId && s.m && !s.prepared && !s.warned && s.madeAt != null) {
    s.ipChecks = s.ipChecks || 0;
    if (s.ipChecks < IP_CHECKS_MS.length && now - s.madeAt > IP_CHECKS_MS[s.ipChecks]) {
      s.ipChecks++;
      s.checkAddresses().then(mismatch => {
        if (!mismatch || s.destroyed || s.warned || s.prepared) return;
        s.warned = true;
        s.toBrowser('ip mismatch');
      });
    }
  }
  if (s.prepared) {
    if (!s.durationReported) s.reportDuration(); // the length may come later than the first frame
    s.warmUp();
    s.applyPaused();
    if (s.youtubeId) s.watchStalls(now);
  }
}

/** Gets media duration in seconds. */
export function duration(s: NativeScreenState): number {
  return s.state && s.state.duration > 0 ? s.state.duration : 0;
}

/** Checks if video is currently actively playing. */
export function playing(s: NativeScreenState): boolean {
  return !!(s.vp && s.state && s.state.isPlaying);
}

/** Gets extrapolated local playback timestamp. */
export function localTime(s: NativeScreenState): number {
  return s.localTimeAt(s.playing());
}

/**
 * Calculates extrapolated timestamp given playing status.
 */
export function localTimeAt(s: NativeScreenState, isPlaying: boolean): number {
  if (s.endedAt != null) return s.endedAt;
  const t = s.baseTime + (isPlaying ? (performance.now() - s.baseAt) / 1000 : 0);
  const d = s.duration();
  return d ? Math.min(t, d) : t;
}

/**
 * True when this screen plays for this viewer alone rather than the room's track: a karaoke
 * preview, or the default video while the playlist is empty (see isDefault).
 */
export function isPreview(s: NativeScreenState): boolean {
  return s.isDefault || !!(s.core.previewVideo && s.core.previewVideo.link === s.link);
}

/** Reports media duration to server via MEDIA_DURATION command. */
export function reportDuration(s: NativeScreenState): void {
  if (s.karaokeUrl || s.isPreview()) return;
  const d = s.duration();
  if (!d) return;
  s.durationReported = true;
  const track = s.currentTrack();
  if (track && track.link === s.link && !track.duration) {
    // native: from the world's video player, over the space page's socket (see the server's setMediaDuration).
    s.core.sendMessage({ path: Commands.MEDIA_DURATION, data: { link: s.link, duration: d, native: true } });
  }
}

/** Gets active track object from player state. */
export function currentTrack(s: NativeScreenState): VideoItem | null | undefined {
  const p = s.core.player;
  return p && Array.isArray(p.playlist) ? p.playlist[p.currentTrack as number] : null;
}

/**
 * Tells the room this screen has the track loaded (see the server's holdForReady), once it
 * has settled at its first frame for SETTLE_MS. Over the space page's socket, as the world's
 * video player has no page of its own. A track that isn't waiting for anyone is ignored there.
 */
export function reportReadySoon(s: NativeScreenState): void {
  if (s.isPreview()) return;
  clearTimeout(s.readyTimer);
  const standalone = typeof s.core.isStandaloneDevice === 'function' && s.core.isStandaloneDevice();
  // The start this is for (see App.trackReady): a restart of the same song is a new wait.
  const start = s.core.player ? Number(s.core.player.lastStartTime) : NaN;
  const send = (): void => {
    if (s.destroyed || !s.prepared || s.isPreview()) return;
    const track = s.currentTrack();
    if (!track || track.link !== s.link) return;
    // The same start still: a newer one gets its own report.
    const now = s.core.player ? Number(s.core.player.lastStartTime) : NaN;
    if (Number.isFinite(start) && now !== start) return;
    // Not connected (a reconnect): sent again once it is, so the room isn't kept waiting.
    if (
      !s.core.sendMessage({
        path: Commands.TRACK_READY,
        data: Object.assign({ link: s.link, native: true }, Number.isFinite(start) ? { start } : {})
      })
    ) {
      s.readyTimer = setTimeout(send, 1000);
    }
  };
  s.readyTimer = setTimeout(send, standalone ? SETTLE_STANDALONE_MS : SETTLE_MS);
}

/**
 * Whether this player has played the file away from its start. Held at the start again, Unity's
 * player on Quest then plays its sound with a black picture, so a countdown makes it anew.
 */
export function hasPlayed(s: NativeScreenState): boolean {
  return s.previewed || (s.prepared && !s.warming && (s.endedAt != null || s.localTime() > 0.5));
}
