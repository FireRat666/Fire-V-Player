// Who the viewer is to the player and what they may do, and sending it to the server.

import { LyricsFeed, wantsLyrics } from '../lyrics/feed';
import type { LyricsChoice, OutgoingMessage, PlayerUser, VideoItem } from './external';
import type { PanelState } from './types';
import { listItems } from './actions-pages';

export function isHost(panel: PanelState): boolean {
  const p = panel.core.player;
  return !!(p && p.host && window.user && p.host.id === window.user.id);
}

// Whether this user's + Add asks the host instead (playlist mode, locked, not the host).
export function addWaits(panel: PanelState): boolean {
  const p = panel.core.player;
  return !panel.karaoke && !!p && !!p.locked && !isHost(panel);
}
export function isInQueue(panel: PanelState): boolean {
  return !!(
    window.user &&
    listItems(panel).some(s => 'id' in s && s.id === window.user!.id)
  );
}

// The person singing now (karaoke mode).
export function currentSinger(panel: PanelState): PlayerUser | null {
  const p = panel.core.player;
  const track = p && p.playlist && typeof p.currentTrack === 'number' ? p.playlist[p.currentTrack] : undefined;
  return track && track.user ? track.user : null;
}

// Whether this user may change the playing song's lyrics for everyone: in karaoke its singer alone,
// otherwise the host (as the server checks in setLyrics).
export function canSetLyrics(panel: PanelState): boolean {
  const p = panel.core.player;
  const track = p && p.playlist && p.playlist[p.currentTrack || 0];
  if (!track || track.live) return false;
  const singer = panel.karaoke ? currentSinger(panel) : null;
  return singer && singer.id ? !!window.user && singer.id === window.user.id : isHost(panel);
}

/** The song whose lyrics the panel's buttons change: the one this viewer previews, else the playing one if it's theirs to change. */
export function lyricsSong(panel: PanelState): VideoItem | undefined {
  const pv = panel.core.previewVideo;
  if (pv) return wantsLyrics(pv, panel.core.lyrics, true) ? pv : undefined;
  const p = panel.core.player;
  return canSetLyrics(panel) ? p!.playlist![p!.currentTrack || 0] : undefined;
}

/** Looks up which lyrics a song shows, to say where they're from. The screens ask the same, so the answer is mostly kept already. */
export function followLyrics(panel: PanelState, song: VideoItem | undefined): LyricsFeed | null {
  if (!panel.lyricsFeed) {
    if (!song) return null;
    panel.lyricsFeed = new LyricsFeed(`${panel.core.getProtocol()}://${panel.core.hostUrl}`, () => panel.renderSoon());
  }
  panel.lyricsFeed.follow(song || null);
  return panel.lyricsFeed;
}

/** Sets the lyrics of the song this viewer previews, on their screen only. */
export function setPreviewLyrics(panel: PanelState, lyrics: LyricsChoice): void {
  const pv = panel.core.previewVideo;
  if (!pv) return;
  panel.previewLyricsRev = (panel.previewLyricsRev || 0) + 1;
  pv.lyrics = lyrics; // the world's own video player reads it from here
  if (!panel.core.nativeScreen) {
    Promise.resolve(panel.core.sendBrowserMessage({ path: Commands.LYRICS_CHANGED, data: { link: pv.link, lyrics, preview: true } })).catch(() => {});
  }
  panel.renderSoon();
}

/** Asks the server about the previewed song's lyrics (see Commands.SET_LYRICS). */
export function askPreviewLyrics(panel: PanelState, pv: VideoItem, ask: { next?: true; list?: true; kept?: true }): void {
  const lyrics = Object.assign({}, pv.lyrics);
  // "Other" is counted from the ones showing.
  const shown = panel.lyricsFeed && panel.lyricsFeed.source;
  if (!lyrics.id && shown && shown.id) lyrics.id = shown.id;
  send(panel, Commands.SET_LYRICS, Object.assign({ link: pv.link, preview: { title: pv.title, duration: pv.duration, lyrics, rev: panel.previewLyricsRev || 0 } }, ask));
}

/** Moves the playing song's lyrics for everyone, or picks other ones (see Commands.SET_LYRICS). While previewing, the previewed song's. */
export function setLyrics(panel: PanelState, change: { shift?: number; next?: true; id?: number; reset?: true; list?: true }): void {
  const pv = panel.core.previewVideo;
  if (pv) {
    if (change.next) askPreviewLyrics(panel, pv, { next: true });
    else if (change.list) askPreviewLyrics(panel, pv, { list: true });
    else if (change.reset) setPreviewLyrics(panel, {});
    else if (change.id !== undefined) setPreviewLyrics(panel, { id: change.id });
    else if (change.shift) {
      const offset = Math.round(((Number(pv.lyrics && pv.lyrics.offset) || 0) + change.shift) * 100) / 100;
      setPreviewLyrics(panel, Object.assign({}, pv.lyrics, { offset: Math.max(-120, Math.min(120, offset)) }));
    }
    return;
  }
  const p = panel.core.player;
  const track = p && p.playlist && p.playlist[p.currentTrack || 0];
  if (track && track.link) send(panel, Commands.SET_LYRICS, Object.assign({ link: track.link }, change));
}

// Whether this user may add to the playlist: the host, or anyone while it's unlocked (as the
// server checks in addToPlaylist).
export function canAdd(panel: PanelState): boolean {
  const p = panel.core.player;
  return isHost(panel) || !(p && p.locked);
}
export function send(panel: PanelState, path: string, data?: unknown): boolean {
  const msg: OutgoingMessage = { path };
  if (data !== undefined) msg.data = data;
  const sent = panel.core.sendMessage(msg);
  // Said after the words of whatever was pressed ("Added ..."), which would be wrong.
  if (sent === false) {
    Promise.resolve().then(() => {
      if (!panel.destroyed) panel.setStatus('Not connected to the server. Reconnecting...', 4000);
    });
  }
  return sent;
}

// A control for this viewer's player only. The server passes these on to their browser page,
// which isn't there while a file plays on the world's video player, so then they go to it here.
export function sendMine(panel: PanelState, serverPath: string, playerPath: string, data?: unknown): boolean | void {
  if (!panel.core.nativeScreen) return send(panel, serverPath, data);
  const msg: OutgoingMessage = { path: playerPath };
  if (data !== undefined) msg.data = data;
  panel.core.sendBrowserMessage(msg);
}

/**
 * Re-requests full playback state from server and updates UI status message.
 */
export function refresh(panel: PanelState, showStatus: boolean): void {
  if (panel.core.requestState()) {
    panel.refreshing = showStatus;
    if (showStatus) panel.setStatus('Refreshing...', 0);
  } else if (showStatus) {
    panel.setStatus('Not connected to the server. Reconnecting...');
  }
}
