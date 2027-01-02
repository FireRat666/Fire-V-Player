// Playback: changing track, seeking, the live point, and replacing a video.

import type { LiveRange, VideoItem } from './external';
import { parseTime, timeCode } from './math';
import type { PanelState } from './types';
import { isHost, send } from './actions-common';

export function changeTrack(panel: PanelState, delta: number): void {
  const player = panel.core.player;
  if (!player || !player.playlist || !player.playlist.length) return;
  const len = player.playlist.length;
  const currentTrack = player.currentTrack || 0;
  const index = (currentTrack + delta + len) % len;
  // next: with voting on, the server ends the current song instead (see setVideoTrack), and
  // only if it is still the one named in current (not after a double press or a song's end).
  const playing = player.playlist[currentTrack];
  send(panel, Commands.SET_TRACK, delta > 0 ? { index, next: true, current: playing && playing.link } : index);
}

// The playing video again and again, for everyone, or the playlist as usual (the host only).
export function toggleRepeat(panel: PanelState): void {
  const on = !(panel.core.player && panel.core.player.repeat);
  if (send(panel, Commands.SET_REPEAT, on)) {
    panel.setStatus(on ? 'The playing video repeats until you press this again.' : 'Repeat is off. The next video plays after this one.');
  } else panel.setStatus('Not connected to the server. Reconnecting...', 4000);
}

// ---- playback time & seeking

// How long the current track is, or for a live video how far its live point is (see core.liveEnd).
export function trackLength(panel: PanelState): number {
  const p = panel.core.player;
  return panel.core.liveEnd(Date.now() / 1000 - panel.clockSkew) || (p && p.duration) || 0;
}
export function currentPlaybackTime(panel: PanelState): number {
  const p = panel.core.player;
  if (!p) return 0;
  return p.paused ? p.currentTime || 0 : Date.now() / 1000 - panel.clockSkew - (p.lastStartTime || 0);
}

// The current live video's seekable part (see core.liveRange), or null.
export function liveRange(panel: PanelState): LiveRange | null {
  return panel.core.liveRange(Date.now() / 1000 - panel.clockSkew);
}
export function doSeek(panel: PanelState): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can seek.');
    return;
  }
  // A live video: the time is how far back from the live point ("-" or not).
  const range = liveRange(panel);
  const t = parseTime(range ? String(panel.seekQuery || '').trim().replace(/^-/, '') : panel.seekQuery);
  if (t === null) {
    panel.setStatus('Enter a time in seconds (95) or mm:ss (1:35).');
    return;
  }
  if (range) {
    send(panel, Commands.SET_TIME, range.end - t);
    panel.setStatus(t < 15 ? 'Going live' : `Going to ${timeCode(t)} before live`);
    return;
  }
  send(panel, Commands.SET_TIME, t);
  panel.setStatus(`Seeking to ${timeCode(t)}`);
}

// Everyone to the live point: a time past it, which the server brings back to the live point
// as it is when it gets there.
export function goLive(panel: PanelState): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can go to the live point.');
    return;
  }
  if (!liveRange(panel)) return;
  send(panel, Commands.SET_TIME, 1e9);
  panel.setStatus('Going live');
}
export function seekBy(panel: PanelState, delta: number): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can seek.');
    return;
  }
  const p = panel.core.player;
  if (!p || !p.playlist || !p.playlist.length) return;
  // A file may have no known length; then only the start limits it.
  const end = trackLength(panel);
  const t = Math.max(0, end > 0 ? Math.min(end, currentPlaybackTime(panel) + delta) : currentPlaybackTime(panel) + delta);
  send(panel, Commands.SET_TIME, t);
}
/** A suggestion to replace a video goes once that video has left the playlist. */
export function dropGoneReplacement(panel: PanelState, playlist: VideoItem[]): void {
  const r = panel.pendingReplacement;
  if (r && !playlist.some(v => v.link === r.original.link)) panel.pendingReplacement = null;
}
export function confirmReplace(panel: PanelState): void {
  const r = panel.pendingReplacement;
  if (!r) return;
  send(panel, Commands.REPLACE_VIDEO, { originalLink: r.original.link, alternativeVideo: r.alternative });
  dismissReplace(panel);
}
export function dismissReplace(panel: PanelState): void {
  panel.pendingReplacement = null;
  panel.render();
}

// The YouTube video on this viewer's screen ('' for none), whose sounds and captions the
// dropdowns offer (see render).
export function ytVideoNow(panel: PanelState): string {
  const link = typeof panel.core.screenLink === 'function' ? panel.core.screenLink() : '';
  return link && window.MediaSources ? MediaSources.youtubeId(link) || '' : '';
}
