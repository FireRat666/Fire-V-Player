// Loading a whole playlist into the room, or a preview of one.

import { Commands, roomForLog, media, lists, REFUSED_NOTE } from './deps.js';
import type {
  PlaylistSocket,
  ResolvedVideoItem,
  PlaylistAppLike,
  FromPlaylistData,
  PreviewListData,
  LoadedPlaylistSource
} from './types.js';
import type { VideoItem } from '../../../shared/common.js';

// The most videos a YouTube playlist import adds. The whole playlist goes to everyone on each
// change, so this keeps that message a sensible size.
export const MAX_PLAYLIST_IMPORT = 500;

/** The link of a playlist saved from the room itself (see savePlaylist), which only that room knows. */
export const ROOM_LIST = /^room-list:([a-z0-9]{1,20})$/;

/** Whether a link is a list this server can read, or a playlist saved from the room. */
function isSource(id: string): boolean {
  return ROOM_LIST.test(id) || lists.isPlaylistSource(id);
}

/** A playlist saved from this room, as lists.loadAny gives a list. */
function roomList(app: PlaylistAppLike, ws: PlaylistSocket, id: string): { title: string; items: VideoItem[]; dropped?: number; truncated?: boolean; partial?: boolean; station?: boolean } {
  const player = app.videoPlayers[ws.i];
  const key = ROOM_LIST.exec(id)![1];
  const videos = player && player.listVideos && Object.prototype.hasOwnProperty.call(player.listVideos, key) ? player.listVideos[key] : null;
  if (!videos) throw new lists.ListError("That saved playlist isn't here any more.");
  return {
    title: 'Saved playlist',
    items: videos.map(v => {
      const videoId = v.thumbnail ? false : app.getYoutubeId(v.link);
      return videoId ? { ...v, thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` } : v;
    })
  };
}

/**
 * Loads a playlist source for a client: a YouTube playlist, or a list (a text file of links, a
 * Google Doc, a Drive folder or an archive.org item, see server/lists.js). Links this world
 * doesn't allow for the client (see media.allowedFor) are left out and counted.
 *
 * @param {Object} app - Express application and state controller, for a playlist saved from the room.
 * @param {Object} ws - Client WebSocket the list is for.
 * @param {string} id - The playlist link or id.
 * @returns {Promise<{title: string, items: Object[], skipped: number, truncated: boolean}>}
 * @throws {Error} With a message to show when the list can't be loaded.
 */
export async function loadPlaylistSource(app: PlaylistAppLike, ws: PlaylistSocket, id: string): Promise<LoadedPlaylistSource> {
  const list = ROOM_LIST.test(id) ? roomList(app, ws, id) : await lists.loadAny(id, MAX_PLAYLIST_IMPORT);
  const links = list.items.filter(item => String(item.link || '').length <= media.MAX_LINK_LENGTH && (!media.detect(item.link) || media.allowedFor(ws, item.link)));
  // A Tubi or Archive item that came without a rating is checked as one being added is
  // (media.screenMature), a few at a time; one that is for adults, or can't be checked, is left out.
  const allowed: object[] = media.allowsMature(ws) ? links : (await screenUnrated(ws, links)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  // Titles for adults are left out where the world doesn't allow them (see media.filterMature).
  const { items } = media.filterMature(ws, allowed as ReadonlyArray<Record<string, unknown>>);
  // station: the link is one radio station (its stream or its .m3u), not a list of links.
  return { title: list.title, items: items as ResolvedVideoItem[], skipped: list.items.length - items.length + (list.dropped || 0), truncated: !!list.truncated, partial: !!list.partial, station: !!list.station };
}

/** A list's items, each unrated Tubi or Archive one checked (null where it's left out). */
async function screenUnrated<T extends { link: string; mature?: boolean }>(ws: PlaylistSocket, items: T[]): Promise<Array<T | null>> {
  const out: Array<T | null> = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const k = next++;
      const item = items[k];
      if (!item || typeof item.mature === 'boolean' || !media.needsRating(item.link)) { out[k] = item; continue; }
      try {
        out[k] = await media.screenMature(ws, item);
      } catch (e) {
        out[k] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return out;
}

/**
 * Tells the one who added it when a station's address refused this server (see
 * radio.soundStation): it may not stream where the viewers are.
 */
export function noteRefused(app: PlaylistAppLike, ws: PlaylistSocket, item: ResolvedVideoItem | null | undefined): void {
  if (item && item.refused) app.send(ws, Commands.ERROR, { message: REFUSED_NOTE });
}

/** A note about a list's stations whose addresses refused this server, or ''. */
function refusedNote(items: Array<{ refused?: boolean } | null | undefined> | null | undefined): string {
  const n = (items || []).filter(i => i && i.refused).length;
  if (!n) return '';
  return n === 1 ? ` ${REFUSED_NOTE}` : ` ${n} stations' servers refused this server, so they may only stream in some regions, or none. They were added anyway, so each viewer's device can try them.`;
}

/** A short note about the links of a list that were left out, or ''. */
function skippedNote(skipped: number): string {
  return skipped > 0 ? ` ${skipped} link${skipped === 1 ? " wasn't" : "s weren't"} added (not playable, or not allowed in this world).` : '';
}

/**
 * Loads a playlist into the room: a YouTube playlist (up to MAX_PLAYLIST_IMPORT videos), or a list
 * of mixed links (see server/lists.js). Duplicates are skipped.
 *
 * Replacing the playlist (the default) is for the host, and only happens when the playlist is
 * empty or `shouldClear` is set. With `append`, the list's videos are added to the end instead,
 * which anyone may do whenever they may add a video (the host, or anyone while unlocked).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting playlist import.
 * @param {Object} data - Playlist import configuration.
 * @param {string} data.id - YouTube playlist URL or ID, or a list link.
 * @param {boolean} [data.shouldClear] - Whether to clear the existing playlist before import.
 * @param {boolean} [data.append] - Add the list to the end of the playlist instead.
 * @returns {Promise<void>}
 */
export async function fromPlaylist(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as FromPlaylistData | null | undefined;
  const id = req && typeof req.id === 'string' ? req.id.trim() : '';
  if (!id || !isSource(id)) {
    app.send(ws, Commands.ERROR, { message: "That is not a YouTube playlist or a list of links." });
    return;
  }
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  // A screen loading the default playlist by itself: not for someone who was here when the host
  // cleared the playlist (the panel has a button for it), until they join again.
  const fromPlayer = req!.fromPlayer === true;
  if (fromPlayer && player.clearedFor && ws.u && player.clearedFor.has(String(ws.u.id))) return;
  // With the host gone, whoever joins an empty room loads it, where they could take over anyway.
  const hostGone = (): boolean => fromPlayer && !player.playlist.length && (!!player.canTakeOver || !player.locked)
    && !!player.host && !player.sockets.some(s => !!s.u && s.u.id === player.host!.id);
  console.log(`fromPlaylist: user=${ws.u && ws.u.name}, instance=${roomForLog(ws.i)}, id=${id}${req!.append ? ' (append)' : ''}`);

  // The room, its player and its playlist when this was asked: a list that loads after any of them
  // changed (the socket moved, the playlist was cleared or replaced) isn't put in.
  const room = ws.i;
  const still = (gen: number | undefined): boolean => ws.i === room && app.videoPlayers[room] === player && player.gen === gen;
  if (req!.append) {
    app.onlyIfHost(ws, async () => {
      const gen = player.gen;
      const karaoke = !!player.isKaraoke;
      let list: LoadedPlaylistSource;
      try {
        list = await loadPlaylistSource(app, ws, id);
      } catch (error) {
        console.error(`Error loading playlist ${id}:`, (error as Error).message);
        app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
        return;
      }
      if (!still(gen) || !!player.isKaraoke !== karaoke) return;
      // As for one video (see addNow): locked meanwhile, only the host may still add the list.
      if (player.locked && !(player.host && ws.u && player.host.id === ws.u.id)) {
        app.send(ws, Commands.ERROR, { message: "The player was locked meanwhile, so the list wasn't added." });
        return;
      }
      const wasEmpty = player.playlist.length === 0;
      let added = 0;
      let duplicates = 0;
      const inserted: ResolvedVideoItem[] = [];
      for (const item of list.items) {
        if (player.playlist.length >= MAX_PLAYLIST_IMPORT) break;
        if (app._isDuplicateVideo(player, item.link)) { duplicates++; continue; }
        player.playlist.push(app._createVideoObject(item, ws.u, 'scraper'));
        inserted.push(item);
        added++;
      }
      const full = player.playlist.length >= MAX_PLAYLIST_IMPORT && added + duplicates < list.items.length;
      app.send(ws, Commands.ERROR, {
        message: `Added ${added} video${added === 1 ? '' : 's'} from "${list.title}".`
          + (duplicates ? ` ${duplicates} already in the playlist.` : '')
          + (full ? ` The playlist is full (${MAX_PLAYLIST_IMPORT}).` : '')
          + skippedNote(list.skipped) + refusedNote(inserted)
      });
      if (!added) return;
      if (wasEmpty) {
        player.currentTrack = 0;
        player.currentTime = 0;
        player.lastStartTime = new Date().getTime() / 1000;
        app.holdForReady(player);
        player.sockets.forEach(socket => {
          app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
        });
      } else {
        player.sockets.forEach(socket => {
          app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
        });
      }
      await app.savePlayerState(room);
    }, player.locked);
    return;
  }

  app.onlyIfHost(ws, async () => {
    if (!(player.playlist.length === 0 || req!.shouldClear)) return;
    const gen = player.gen;
    // A screen loading the default playlist when it joins. In karaoke an empty room means nobody is
    // singing, so the list's first song would start as if someone had chosen to sing it.
    if (req!.fromPlayer === true && player.isKaraoke) return;
    let list: LoadedPlaylistSource;
    try {
      list = await loadPlaylistSource(app, ws, id);
    } catch (error) {
      console.error(`Error loading playlist ${id}:`, (error as Error).message);
      app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
      return;
    }
    // Checked again: the room may have switched to karaoke while the list loaded, and the one
    // asking must still be its host, in the same room, with the same playlist.
    if (req!.fromPlayer === true && player.isKaraoke) return;
    if (!still(gen) || !((player.host && ws.u && player.host.id === ws.u.id) || hostGone())) return;
    // Something was added while it loaded: an empty playlist isn't empty now, so it's kept.
    if (!(player.playlist.length === 0 || req!.shouldClear)) return;
    if (!list.items.length) {
      app.send(ws, Commands.ERROR, { message: `Nothing in "${list.title}" can be played here.${skippedNote(list.skipped)}` });
      return;
    }

    app.resetPlaylist(ws); // Resets playlist, currentTime, currentTrack
    const inserted: ResolvedVideoItem[] = [];
    for (const item of list.items) {
      if (player.playlist.length >= MAX_PLAYLIST_IMPORT) break;
      if (app._isDuplicateVideo(player, item.link)) continue;
      player.playlist.push(app._createVideoObject(item, ws.u, 'scraper'));
      inserted.push(item);
    }
    if (list.skipped > 0 || refusedNote(inserted)) {
      app.send(ws, Commands.ERROR, { message: `Loaded ${player.playlist.length} videos from "${list.title}".${skippedNote(list.skipped)}${refusedNote(inserted)}` });
    }

    if (player.playlist.length > 0) {
      player.lastStartTime = new Date().getTime() / 1000;
      player.currentTime = 0;
      player.paused = false; // the new playlist plays, also when the old one was paused
      app.holdForReady(player);
      player.sockets.forEach(socket => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
      });
    } else {
      app.updateClients(ws.i); // This is fine, sends an empty playlist.
    }
    await app.savePlayerState(ws.i);
  }, hostGone() ? false : undefined);
}

/**
 * Sends a client the contents of a playlist source without changing the room's playlist, for
 * browsing saved lists (the Lists view). Anyone may look; adding still goes through the usual
 * commands and their permissions.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket asking.
 * @param {Object} data
 * @param {string} data.id - YouTube playlist URL or ID, or a list link.
 * @returns {Promise<void>}
 */
export async function previewList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as PreviewListData | null | undefined;
  const id = req && typeof req.id === 'string' ? req.id.trim().slice(0, 2000) : '';
  const reply = (body: Record<string, unknown>): void => app.send(ws, Commands.LIST_PREVIEW_RESULT, { id, ...body });
  if (!id || !isSource(id)) {
    reply({ error: "That is not a YouTube playlist or a list of links." });
    return;
  }
  // A few at a time per connection: each can mean many lookups the first time.
  ws.listPreviews = ws.listPreviews || 0;
  if (ws.listPreviews >= 3) {
    reply({ error: 'Still loading other lists. Try again in a moment.' });
    return;
  }
  ws.listPreviews++;
  try {
    const list = await loadPlaylistSource(app, ws, id);
    reply({ title: list.title, items: list.items, skipped: list.skipped, truncated: list.truncated, partial: list.partial, station: list.station || undefined });
  } catch (error) {
    console.error(`Error previewing playlist ${id}:`, (error as Error).message);
    reply({ error: lists.errorMessage(error) });
  } finally {
    ws.listPreviews--;
  }
}
