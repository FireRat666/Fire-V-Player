// Stall detection and recovery for YouTube playback, plus live room time calculation.

import {
  STALL_CHECK_MS,
  STALL_REBUILD_MS,
  STALL_RELOAD_MS,
  STALL_RETRY_MS
} from './constants';
import type { PlayerState, SpaceFrame } from './types';

/** Checks every few seconds that a playing YouTube track is moving (see STALL_RELOAD_MS). */
export function startStallWatch(p: PlayerState): void {
  if (p.stall) return;
  p.stall = { lastTime: null, lastProgress: Date.now(), stage: 0 };
  setInterval(() => p.checkStall(), STALL_CHECK_MS);
}

export function checkStall(p: PlayerState, spaceFrame: SpaceFrame | null): void {
  const s = p.stall!;
  const now = Date.now();
  const pl = p.player;
  const d = p.playerData;
  const video = p.currentVideo;
  // Not while it's held at its start on purpose (a countdown, see holdAtStart): it isn't stuck.
  const watching =
    pl &&
    p.ytReady &&
    p.readyToPlay &&
    !p.pendingYt &&
    !p.previewVideo &&
    video &&
    d &&
    !d.paused &&
    !p.holdTimer &&
    !document.hidden &&
    (!pl.isYouTube || pl.isYouTube()) &&
    video.link !== p.unplayableLink;
  let t: number | null;
  let state: number | undefined;
  try {
    t = pl!.getCurrentTime();
    state = pl!.getPlayerState();
  } catch (e) {
    t = null;
  }
  // YouTube can answer undefined while it loads. Kept as the last time, nothing after it would
  // count as moving, and a video playing fine would be reloaded again and again.
  if (!Number.isFinite(t)) t = null;
  // Another track starts its own count: the last one's progress time and stage aren't its.
  if (!watching || t === null || state === YT.PlayerState.ENDED || s.link !== video.link) {
    s.lastTime = null;
    s.lastProgress = now;
    s.stage = 0;
    // A new link may ask for a clickable screen again (one asked for before may have come too
    // late, after the room moved on, and been dropped, see core.js NEEDS_CLICK).
    if (video && s.link !== video.link) s.askedClick = null;
    if (!video || video.link !== s.link) p.stalledRebuild = undefined;
    s.link = video ? video.link : undefined;
    return;
  }
  // Only playing counts as moving: a sync seeking a stuck player changes its time too.
  if (state === YT.PlayerState.PLAYING && s.lastTime !== null && t > s.lastTime) {
    if (s.stage) p.worldLog('[PLAYER] YouTube is playing again.');
    p.stalledRebuild = undefined;
    s.playedLink = video.link;
    s.lastTime = t;
    s.lastProgress = now;
    s.stage = 0;
    return;
  }
  // A seek back while playing starts the count from the new point, without being progress
  // itself, or the track would look stuck until it passed where it was.
  if (state === YT.PlayerState.PLAYING && s.lastTime !== null && t < s.lastTime) s.lastTime = t;
  if (s.lastTime === null) s.lastTime = t;
  const stalled = now - s.lastProgress;
  const id = p.core.getId(video.link);
  // On the space-page screen, which can't be clicked: YouTube's "confirm you're not a bot"
  // shows no error, only a video that never starts (or stops for good). The world gives
  // YouTube a screen that can be clicked (core.js needsClickableScreen), once per link.
  const neverStarted = s.stage === 0 && stalled > STALL_RELOAD_MS && s.playedLink !== video.link;
  const rebuild = neverStarted || (s.stage === 1 && stalled > STALL_REBUILD_MS);
  const askClick = spaceFrame && s.askedClick !== video.link && rebuild;
  if (askClick) {
    s.askedClick = video.link;
    p.worldLog(
      `[PLAYER] YouTube ${s.playedLink === video.link ? "still isn't playing" : 'never started'} (state ${state}) on the space-page screen, which can't be clicked: asking for a screen that can.`,
      true
    );
    p.sendBrowserMessage({ path: Commands.NEEDS_CLICK, data: { link: video.link } });
  }
  // A replacement embed that also won't move can use a local karaoke copy.
  // Keep normal recovery running while the world checks availability.
  if (p.core.isKaraoke && p.stalledRebuild === video.link && stalled > STALL_REBUILD_MS &&
      p.backupRequested !== video.link && !p.isLiveTrack(video)) {
    p.backupRequested = video.link;
    p.sendBrowserMessage({ path: Commands.BROWSER_YOUTUBE_STUCK, data: { link: video.link } });
  }
  if (s.stage === 0 && stalled > STALL_RELOAD_MS && !neverStarted) {
    s.stage = 1;
    s.lastProgress = now;
    const at = p.worldTime();
    p.worldLog(
      `[PLAYER] YouTube hasn't moved for ${Math.round(stalled / 1000)}s (at ${t.toFixed(1)}s, state ${state}), loading it again at ${at.toFixed(1)}s.`,
      true,
      'YouTube stopped, reloading the video...'
    );
    pl.loadVideoById(id, p.startAt(video, at));
    pl.playVideo();
  } else if (rebuild) {
    s.stage = 2;
    s.lastProgress = now;
    p.worldLog(
      `[PLAYER] YouTube ${neverStarted ? `hasn't started after ${Math.round(stalled / 1000)}s` : "still isn't playing"} (state ${state}), starting a new YouTube player.`,
      true,
      neverStarted ? "YouTube didn't start, restarting the player..." : 'YouTube still stopped, restarting the player...'
    );
    // The stall stage resets while the new iframe loads. Remember which song
    // needed a replacement until it makes progress or the room changes tracks.
    if (p.core.isKaraoke) p.stalledRebuild = video.link;
    p.rebuildYouTube();
  } else if (s.stage === 2 && stalled > STALL_RETRY_MS) {
    s.stage = 0;
    s.lastProgress = now - STALL_RELOAD_MS; // the next check tries again
  }
}

export function worldTime(p: PlayerState): number {
  const d = p.playerData!;
  const live = Date.now() / 1000 - (p.clockSkew || 0) - Number(d.lastStartTime);
  if (Number.isFinite(live) && live >= 0) return live;
  return (p.stall!.lastTime || 0) + (Date.now() - p.stall!.lastProgress) / 1000;
}
