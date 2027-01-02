// The room's saved lists.

import { Commands, lists } from './deps.js';
import type {
  PlaylistSocket,
  PlaylistPlayerState,
  PlaylistAppLike,
  SaveListData,
  RemoveListData,
  LoadedPlaylistSource
} from './types.js';
import { loadPlaylistSource, ROOM_LIST } from './load-list.js';

const MAX_SAVED_LISTS = 50; // shared Lists per room
// Playlists saved from the room itself. Their videos are in the room's own record, which is written
// each time a video starts, so only a few are kept.
const MAX_ROOM_LISTS = 3;

/** Tells everyone in the room the shared Lists changed. */
function broadcastLists(app: PlaylistAppLike, player: PlaylistPlayerState): void {
  player.sockets.forEach(socket => app.send(socket, Commands.LISTS_UPDATED, { lists: player.lists }));
}

/** The newest MAX_SAVED_LISTS lists, and every playlist saved from the room, which has its own limit. */
function keepNewest<T extends { link: string }>(all: T[]): T[] {
  let links = 0;
  return all.filter(l => ROOM_LIST.test(l.link) || ++links <= MAX_SAVED_LISTS);
}

/**
 * Saves the playlist as it is now to the room's Lists (the host only). Unlike the other lists there
 * is no link to read it from again: its videos are kept with the room, so it's temporary. Any host
 * can remove it, and it goes with the room's record when the room has been unused for ROOM_KEEP_DAYS.
 */
function savePlaylist(app: PlaylistAppLike, ws: PlaylistSocket): void {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    // In karaoke the playlist is the song being sung, and there is no Lists tab.
    if (player.isKaraoke) return;
    if (!player.playlist.length) {
      app.send(ws, Commands.ERROR, { message: 'The playlist is empty, so there is nothing to save.' });
      return;
    }
    if ((player.lists || []).filter(l => ROOM_LIST.test(l.link)).length >= MAX_ROOM_LISTS) {
      app.send(ws, Commands.ERROR, { message: `This room already has ${MAX_ROOM_LISTS} saved playlists. Remove one in Lists first.` });
      return;
    }
    const id = Math.random().toString(36).slice(2, 10);
    player.listVideos = player.listVideos || {};
    player.listVideos[id] = player.playlist.map(v => ({
      title: v.title,
      duration: v.duration,
      link: v.link,
      // A YouTube video's picture comes from its link.
      ...(v.thumbnail && v.thumbnail.length <= 500 && !app.getYoutubeId(v.link) ? { thumbnail: v.thumbnail } : {}),
      ...(v.live ? { live: true } : {})
    }));
    player.lists = [{
      id,
      link: `room-list:${id}`,
      title: 'Saved playlist',
      count: player.playlist.length,
      by: ws.u && ws.u.id ? { id: ws.u.id, name: String(ws.u.name || '').slice(0, 60) } : null,
      at: Date.now()
    }, ...(player.lists || [])];
    broadcastLists(app, player);
    app.send(ws, Commands.ERROR, { message: "Saved to Lists, for now: any host can remove it, and it goes when this room hasn't been used for a week." });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Adds a list to the room's shared Lists, which everyone in the room sees and which is saved with
 * the playlist. The list is loaded first, so only lists that work are saved and they get their
 * real title and size. Saving the same link again moves it to the top with the new title.
 * Allowed for the host, or anyone while the room is unlocked (as for adding a video).
 *
 * @param {Object} app
 * @param {Object} ws
 * @param {{link: string}|{playlist: true}} data - A list's link, or the room's own playlist (see savePlaylist).
 */
export async function saveList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as SaveListData | null | undefined;
  const link = req && typeof req.link === 'string' ? req.link.trim().slice(0, 2000) : '';
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  if (req && req.playlist === true) {
    savePlaylist(app, ws);
    return;
  }
  if (!link || !lists.isPlaylistSource(link)) {
    app.send(ws, Commands.ERROR, { message: "That is not a YouTube playlist or a list of links." });
    return;
  }
  app.onlyIfHost(ws, async () => {
    let list: LoadedPlaylistSource;
    try {
      list = await loadPlaylistSource(app, ws, link);
    } catch (error) {
      app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
      return;
    }
    if (!list.items.length) {
      app.send(ws, Commands.ERROR, { message: `Nothing in "${list.title}" can be played here.` });
      return;
    }
    player.lists = (player.lists || []).filter(l => l.link !== link);
    player.lists.unshift({
      id: Math.random().toString(36).slice(2, 10),
      link,
      title: String(list.title || 'Playlist').slice(0, 120),
      count: list.items.length,
      by: ws.u && ws.u.id ? { id: ws.u.id, name: String(ws.u.name || '').slice(0, 60) } : null,
      at: Date.now()
    });
    player.lists = keepNewest(player.lists);
    broadcastLists(app, player);
    app.send(ws, Commands.ERROR, { message: `Saved "${player.lists[0].title}" to Lists for everyone here.` });
    await app.savePlayerState(ws.i);
  }, player.locked, true); // saved lists aren't playback, so karaoke doesn't change who may
}

/**
 * Removes one of the room's shared Lists. Same rule as saving: a playlist saved from the room is
 * the host's to remove, as only the host can save one.
 *
 * @param {Object} app
 * @param {Object} ws
 * @param {{id: string}} data
 */
export async function removeList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as RemoveListData | null | undefined;
  const id = req && typeof req.id === 'string' ? req.id : '';
  const player = app.videoPlayers[ws.i];
  if (!player || !id) return;
  const fromRoom = (player.lists || []).some(l => l.id === id && ROOM_LIST.test(l.link));
  app.onlyIfHost(ws, async () => {
    const before = (player.lists || []).length;
    player.lists = (player.lists || []).filter(l => l.id !== id);
    if (player.lists.length === before) return;
    if (player.listVideos) delete player.listVideos[id];
    broadcastLists(app, player);
    await app.savePlayerState(ws.i);
  }, fromRoom ? undefined : player.locked, true);
}
