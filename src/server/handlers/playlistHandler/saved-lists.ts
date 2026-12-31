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
import { loadPlaylistSource } from './load-list.js';

const MAX_SAVED_LISTS = 50; // shared Lists per room

/** Tells everyone in the room the shared Lists changed. */
function broadcastLists(app: PlaylistAppLike, player: PlaylistPlayerState): void {
  player.sockets.forEach(socket => app.send(socket, Commands.LISTS_UPDATED, { lists: player.lists }));
}

/**
 * Adds a list to the room's shared Lists, which everyone in the room sees and which is saved with
 * the playlist. The list is loaded first, so only lists that work are saved and they get their
 * real title and size. Saving the same link again moves it to the top with the new title.
 * Allowed for the host, or anyone while the room is unlocked (as for adding a video).
 *
 * @param {Object} app
 * @param {Object} ws
 * @param {{link: string}} data
 */
export async function saveList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as SaveListData | null | undefined;
  const link = req && typeof req.link === 'string' ? req.link.trim().slice(0, 2000) : '';
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  if (!link || !lists.isPlaylistSource(link)) {
    app.send(ws, Commands.ERROR, { message: "That is not a YouTube playlist or a list of links." });
    return;
  }
  app.onlyIfHost(ws, async () => {
    let list: LoadedPlaylistSource;
    try {
      list = await loadPlaylistSource(ws, link);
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
    player.lists = player.lists.slice(0, MAX_SAVED_LISTS);
    broadcastLists(app, player);
    app.send(ws, Commands.ERROR, { message: `Saved "${player.lists[0].title}" to Lists for everyone here.` });
    await app.savePlayerState(ws.i);
  }, player.locked, true); // saved lists aren't playback, so karaoke doesn't change who may
}

/**
 * Removes one of the room's shared Lists. Same rule as saving.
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
  app.onlyIfHost(ws, async () => {
    const before = (player.lists || []).length;
    player.lists = (player.lists || []).filter(l => l.id !== id);
    if (player.lists.length === before) return;
    broadcastLists(app, player);
    await app.savePlayerState(ws.i);
  }, player.locked, true);
}
