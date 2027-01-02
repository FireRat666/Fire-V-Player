// Videos waiting for the host's approval.

import { Commands, roomForLog, REFUSED_NOTE } from './deps.js';
import type { PlayerUser, VideoItem, WaitingVideoItem } from '../../../shared/common.js';
import type { PlaylistSocket, PlaylistPlayerState, ResolvedVideoItem, PlaylistAppLike } from './types.js';
import { resolveVideoData } from './resolve.js';
import { appendVideo } from './add.js';
import { MAX_PLAYLIST_IMPORT, noteRefused } from './load-list.js';

// Videos added while the player is locked wait for the host (see suggestVideo): at most this many
// per person, and in all.
const MAX_WAITING_PER_USER = 3;
const MAX_WAITING = 30;

/** The waiting videos as the UIs get them: { v: video, id, name, p: when it was added }. */
export function waitingFor(player: Pick<PlaylistPlayerState, 'waiting'>): WaitingVideoItem[] {
  return (Array.isArray(player.waiting) ? player.waiting : []).map(w => ({
    v: w.video, id: w.user && w.user.id, name: w.user && w.user.name, p: w.timestamp
  }));
}

/** The place of a waiting video that is the same video as `link` (see app._isDuplicateVideo), or -1. */
function waitingIndex(app: PlaylistAppLike, player: PlaylistPlayerState, link?: string): number {
  if (!Array.isArray(player.waiting)) return -1;
  return player.waiting.findIndex(w => w.video && app._isDuplicateVideo({ playlist: [w.video] }, link));
}

/**
 * Takes a video off the waiting list once it's in the playlist another way (the host added or
 * played it themselves), so it isn't both in the playlist and waiting. The caller saves the state.
 */
export function dropWaiting(app: PlaylistAppLike, instanceId: string, link?: string): void {
  const player = app.videoPlayers[instanceId];
  const k = player ? waitingIndex(app, player, link) : -1;
  if (k < 0) return;
  player!.waiting!.splice(k, 1);
  broadcastWaiting(app, instanceId);
}
function broadcastWaiting(app: PlaylistAppLike, instanceId: string): void {
  const player = app.videoPlayers[instanceId];
  if (!player) return;
  const waiting = waitingFor(player);
  player.sockets.forEach(socket => app.send(socket, Commands.WAITING_VIDEOS, { waiting }));
}

/**
 * A video someone (not the host) adds while the player is locked, in playlist mode: it waits,
 * outside the playlist, until the host approves it (approveVideo) or rejects it (rejectVideo).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - The adder's WebSocket.
 * @param {string|Object} v - Video URL or partial object.
 * @param {boolean} [isYoutubeWebsite] - Whether it came from the web search.
 * @returns {Promise<void>}
 */
export async function suggestVideo(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown, isYoutubeWebsite?: unknown, room = ws.i): Promise<void> {
  const player = app.videoPlayers[room];
  if (!player) return;
  if (!Array.isArray(player.waiting)) player.waiting = [];
  // Checked before the lookup, and again after it, as several adds can be looked up at once.
  const full = (): boolean => {
    if (player.waiting!.filter(w => w.user && w.user.id === ws.u!.id).length >= MAX_WAITING_PER_USER) {
      app.send(ws, Commands.ERROR, { message: `You have ${MAX_WAITING_PER_USER} videos waiting for the host already.` });
      return true;
    }
    if (player.waiting!.length >= MAX_WAITING) {
      app.send(ws, Commands.ERROR, { message: 'Too many videos are waiting for the host. Try again later.' });
      return true;
    }
    return false;
  };
  if (full()) return;
  const gen = player.gen; // the playlist it was asked for (see addToPlaylist)
  let resolvedV: ResolvedVideoItem;
  try {
    resolvedV = await resolveVideoData(app, ws, v);
  } catch (err) {
    app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${(err as Error).message}` });
    return;
  }
  // Moved to another room during the lookup, or the room's player was made again: not added.
  if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;
  if (app._isDuplicateVideo(player, resolvedV.link)) {
    app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
    return;
  }
  // The same video however its link is written (a watch link and a youtu.be one), as for the playlist.
  if (waitingIndex(app, player, resolvedV.link) >= 0) {
    app.send(ws, Commands.ERROR, { message: "This video is already waiting for the host." });
    return;
  }
  // Checked again: the lookup above can take a while. Switched to karaoke meanwhile, the playlist
  // is put aside and songs go through the singer queue, so it isn't added either way.
  if (player.isKaraoke) {
    app.send(ws, Commands.ERROR, { message: 'The player switched to karaoke. Search for the song again to join the queue.' });
    return;
  }
  if (!player.locked || (player.host && player.host.id === ws.u!.id)) {
    if (player.playlist.length >= MAX_PLAYLIST_IMPORT) {
      app.send(ws, Commands.ERROR, { message: `The playlist is full (${MAX_PLAYLIST_IMPORT}).` });
      return;
    }
    appendVideo(app, room, app._createVideoObject(resolvedV, ws.u, 'scraper', isYoutubeWebsite as boolean | undefined));
    noteRefused(app, ws, resolvedV);
    await app.savePlayerState(room);
    return;
  }
  if (full()) return;
  const user: PlayerUser = { id: ws.u!.id, name: ws.u!.name };
  // A title that isn't text (a client can send anything) is no title, here and in what follows.
  const title = typeof resolvedV.title === 'string' ? resolvedV.title : '';
  player.waiting.push({ video: app._createVideoObject({ ...resolvedV, title }, user, 'scraper', isYoutubeWebsite as boolean | undefined), user, timestamp: Date.now() });
  console.log(`${ws.u!.name} asked to add "${title}" in ${roomForLog(room)}; it waits for the host.`);
  broadcastWaiting(app, room);
  app.send(ws, Commands.ERROR, { message: `"${title || 'The video'}" waits for the host to approve it.${resolvedV.refused ? ` ${REFUSED_NOTE}` : ''}` });
  await app.savePlayerState(room);
}

/**
 * Puts an approved waiting video at the end of the playlist, unless it's in it already. In karaoke
 * the playlist is put aside (savedPlaylist), so it goes to the end of that, for when the room goes
 * back to playlist mode.
 */
function addApproved(app: PlaylistAppLike, instanceId: string, video: VideoItem): void {
  const player = app.videoPlayers[instanceId]!;
  if (player.isKaraoke) {
    if (!player.savedPlaylist || !Array.isArray(player.savedPlaylist.playlist)) player.savedPlaylist = { playlist: [], currentTrack: 0 };
    const saved = player.savedPlaylist.playlist;
    if (!app._isDuplicateVideo({ playlist: saved }, video.link)) saved.push(video);
  } else if (!app._isDuplicateVideo(player, video.link)) {
    appendVideo(app, instanceId, video);
  }
}

/** The host approves a waiting video: it goes to the end of the playlist (see addApproved). */
export async function approveVideo(app: PlaylistAppLike, ws: PlaylistSocket, link: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    const k = Array.isArray(player.waiting) ? player.waiting.findIndex(w => w.video.link === link) : -1;
    if (k < 0) return;
    const [w] = player.waiting!.splice(k, 1);
    addApproved(app, ws.i, w.video);
    broadcastWaiting(app, ws.i);
    await app.savePlayerState(ws.i);
  });
}

/** The host, or whoever added it, drops a waiting video. */
export async function rejectVideo(app: PlaylistAppLike, ws: PlaylistSocket, link: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player || !ws.u || !Array.isArray(player.waiting)) return;
  const k = player.waiting.findIndex(w => w.video.link === link);
  if (k < 0) return;
  const w = player.waiting[k];
  const mine = w.user && w.user.id === ws.u.id;
  if (!mine && !(player.host && player.host.id === ws.u.id)) {
    app.send(ws, Commands.ERROR);
    return;
  }
  player.waiting.splice(k, 1);
  broadcastWaiting(app, ws.i);
  await app.savePlayerState(ws.i);
}

/**
 * Adds every waiting video to the playlist (see addApproved), for when the host unlocks the player
 * (anyone can add then). Returns whether any were waiting. It doesn't save the player's state: the
 * caller does (toggleLock saves after it).
 */
export function approveAllVideos(app: PlaylistAppLike, instanceId: string): boolean {
  const player = app.videoPlayers[instanceId];
  if (!player || !Array.isArray(player.waiting) || !player.waiting.length) return false;
  const waiting = player.waiting;
  player.waiting = [];
  waiting.forEach(w => addApproved(app, instanceId, w.video));
  broadcastWaiting(app, instanceId);
  return true;
}
