// Live YouTube stream detection, live-edge seeking, start position selection,
// and reporting the stream's live point back to the server.

import type { VideoItem } from '../shared';
import { LIVE_EDGE_SETTLE_MS, LIVE_REPORT_RETRY_MS, LIVE_REPORT_TRIES } from './constants';
import type { PlayerState } from './types';

/**
 * Whether a track is streaming live: the server found it so, or YouTube's player says so of
 * the video it has loaded (a link added while the server couldn't tell). Until the server
 * knows where its live point is (liveStart, see reportLivePosition), a live video plays from
 * its live point and isn't synced; after, the room's time is the stream's own, and it's synced
 * like any video.
 */
export function isLiveTrack(p: PlayerState, video?: VideoItem | null): boolean {
  if (!video) return false;
  if (video.live) return true;
  try {
    const pl = p.player;
    if (!pl || (pl.isYouTube && !pl.isYouTube())) return false;
    const d = pl.getVideoData && pl.getVideoData();
    return !!(d && d.isLive && d.video_id && d.video_id === p.core.getId(video.link));
  } catch (e) {
    return false;
  }
}

/** A live video whose live point the server doesn't know yet: played live, not synced. */
export function liveUnsynced(p: PlayerState, video?: VideoItem | null): boolean {
  return p.isLiveTrack(video) && !(video && video.liveStart);
}

/**
 * Where a track starts: `t`, or nothing, which YouTube opens a live video at its live point:
 * a live video whose live point isn't known yet, or one just made current (t is near 0, the
 * stream's start; the server moves the room to its live point, see tickAllInstances).
 */
export function startAt(p: PlayerState, video: VideoItem | null | undefined, t?: number): number | undefined {
  if (!p.isLiveTrack(video)) return t;
  if (video && video.liveStart && t !== undefined && t >= 10) return t;
  p.livePending = video ? video.link : null; // at the live point: reportLivePosition can say where that is
  return undefined;
}

/** Puts a live YouTube video at its live point (its length so far). */
export function seekLiveEdge(p: PlayerState): void {
  try {
    const end = p.yt && p.yt.getDuration();
    if (end && end > 0) p.yt!.seekTo(end, true);
    if (p.currentVideo) p.livePending = p.currentVideo.link;
  } catch (e) {}
}

/**
 * Tells the server YouTube's position at a live video's live point, from a screen that is
 * there (it opened the video there, or went there), once per load, until the server knows it.
 */
export function reportLivePosition(p: PlayerState): void {
  const video = p.currentVideo;
  if (!video || p.previewVideo || video.liveStart || p.livePending !== video.link || !p.isLiveTrack(video)) return;
  // Only once YouTube has this video loaded: until then its time is the last video's. Still
  // pending, so its PLAYING reports it.
  let loaded: string | null | undefined = null;
  try {
    const d = p.yt!.getVideoData();
    loaded = d && d.video_id;
  } catch (e) {}
  if (loaded !== p.core.getId(video.link)) return;
  let position = 0;
  try {
    position = p.yt!.getCurrentTime();
  } catch (e) {}
  if (!(position > 0)) return;
  p.livePending = null;
  console.log(`[PLAYER] Live point of ${video.link}: ${Math.round(position)}s into the stream.`);
  p.core.sendMessage({ path: Commands.LIVE_POSITION, data: { link: video.link, position } });
  // The server checks with YouTube first, which can fail: with no live point back, this screen
  // reports again, LIVE_REPORT_TRIES times in all for this video, LIVE_REPORT_RETRY_MS apart.
  if (p.liveReports && p.liveReports.link === video.link) p.liveReports.count++;
  else p.liveReports = { link: video.link, count: 1 };
  clearTimeout(p.liveRetryTimer);
  if (p.liveReports.count < LIVE_REPORT_TRIES) {
    p.liveRetryTimer = setTimeout(() => {
      const v = p.currentVideo;
      if (!v || v.link !== video.link || v.liveStart || p.previewVideo) return;
      // Back to the live point first (the viewer may have skipped back meanwhile): its PLAYING
      // reports from there, or this does once YouTube has had time to get there.
      p.seekLiveEdge();
      setTimeout(() => {
        let state: number | null = null;
        try {
          state = p.yt!.getPlayerState();
        } catch (e) {}
        if (state === 1) p.reportLivePosition(); // paused, its time isn't the live point's now
      }, LIVE_EDGE_SETTLE_MS);
    }, LIVE_REPORT_RETRY_MS);
  }
}
