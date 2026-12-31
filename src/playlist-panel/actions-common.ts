// Who the viewer is to the player and what they may do, and sending it to the server.

import type { OutgoingMessage, PlayerUser } from './external';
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

/** Moves the playing song's lyrics for everyone, or picks other ones (see Commands.SET_LYRICS). */
export function setLyrics(panel: PanelState, change: { shift?: number; next?: true; id?: number; reset?: true; list?: true }): void {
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
  return panel.core.sendMessage(msg);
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
