/**
 * @fileoverview WebSocket command handlers for Playlist management.
 * Handles adding, moving, removing items, bulk importing from YouTube playlists,
 * queuing tracks immediately, and crowd voting with dynamic reordering.
 * @module server/handlers/playlistHandler
 */

import Commands = require('../../public/commands.js');
const { roomForLog } = require('../room-log.js') as typeof import('../room-log.js');
const { videoById } = require('../youtube/search.js') as typeof import('../youtube/search.js');
import media = require('../media.js');
import lists = require('../lists.js');
const { REFUSED_NOTE } = require('../radio.js') as typeof import('../radio.js');
import type { PlayerUser, SharedListRecord, VideoItem, WaitingVideoItem } from '../../shared/common.js';

interface PlaylistSocket {
  i: string;
  u?: PlayerUser | null;
  type?: string;
  allowUntrusted?: boolean;
  allowMature?: boolean;
  addTail?: Promise<unknown>;
  listPreviews?: number;
}

interface PlaylistVote {
  u: PlayerUser;
  isDown: boolean;
  video: VideoItem;
}

interface WaitingEntry {
  video: VideoItem;
  user: PlayerUser;
  timestamp: number;
}

interface PlaylistSinger {
  user: PlayerUser;
  video: VideoItem;
  timestamp: number;
  approved?: boolean;
}

interface RoomSavedList extends SharedListRecord {
  count?: number;
  at?: number;
}

interface SavedPlaylistSnapshot {
  playlist: VideoItem[];
  currentTrack: number;
}

interface PlaylistPlayerState {
  host?: PlayerUser | null;
  locked?: boolean;
  canVote?: boolean;
  isKaraoke?: boolean;
  paused?: boolean;
  currentTrack: number;
  currentTime: number;
  lastStartTime: number;
  gen?: number;
  playlist: VideoItem[];
  savedPlaylist?: SavedPlaylistSnapshot | null;
  waiting?: WaitingEntry[];
  singers: PlaylistSinger[];
  lists?: RoomSavedList[];
  votes: PlaylistVote[];
  sockets: PlaylistSocket[];
}

interface ResolvedVideoItem {
  link?: string;
  url?: string;
  title?: unknown;
  thumbnail?: string;
  duration?: unknown;
  mature?: boolean;
  live?: boolean;
  refused?: boolean;
}

interface PlaylistAppLike {
  videoPlayers: Record<string, PlaylistPlayerState | undefined>;
  onlyIfHost(ws: PlaylistSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke?: boolean): Promise<void> | void;
  send(ws: PlaylistSocket, command: string, data?: unknown): void;
  savePlayerState(instanceId: string): Promise<void> | void;
  updateClients(instanceId: string, type?: string, options?: Record<string, unknown>): void;
  holdForReady(player: PlaylistPlayerState, minWait?: number): void;
  resetBrowserIfNeedBe(player: PlaylistPlayerState, index: number): void;
  resetPlaylist(ws: PlaylistSocket): void;
  updateVotes(instanceId: string): void;
  getYoutubeId(url: string): string | false;
  _isDuplicateVideo(player: { playlist: VideoItem[] }, link?: string): boolean;
  _createVideoObject(videoData: VideoItem | ResolvedVideoItem, userObject: PlayerUser | null | undefined, source: string, isYoutubeWebsite?: boolean): VideoItem;
}

interface MovePlaylistItemData {
  url?: unknown;
  index?: unknown;
}

interface FromPlaylistData {
  id?: unknown;
  shouldClear?: unknown;
  append?: unknown;
  fromPlayer?: unknown;
}

interface PreviewListData {
  id?: unknown;
}

interface SaveListData {
  link?: unknown;
}

interface RemoveListData {
  id?: unknown;
}

interface KaraokeLateModule {
  isApproved(singer: PlaylistSinger): boolean;
  playKaraokeTrack(app: PlaylistAppLike, ws: PlaylistSocket, data?: unknown): Promise<void>;
}

interface LoadedPlaylistSource {
  title: string;
  items: ResolvedVideoItem[];
  skipped: number;
  truncated: boolean;
  partial: boolean;
  station: boolean;
}

// The most videos a YouTube playlist import adds. The whole playlist goes to everyone on each
// change, so this keeps that message a sensible size.
const MAX_PLAYLIST_IMPORT = 500;
const MAX_SAVED_LISTS = 50; // shared Lists per room
// Videos added while the player is locked wait for the host (see suggestVideo): at most this many
// per person, and in all.
const MAX_WAITING_PER_USER = 3;
const MAX_WAITING = 30;

/**
 * Resolves a raw URL/ID or partial video metadata object into a standardized, fully populated video object.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting resolution.
 * @param {string|Object} v - URL string, YouTube ID, or partially populated video object.
 * @returns {Promise<Object>} The resolved video object with title, duration, link, and thumbnail.
 * @throws {Error} If video resolution fails or link is untrusted/invalid.
 */
async function resolveVideoData(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<ResolvedVideoItem> {
  // What the device that looked a Tubi title up said of its rating counts only when the server
  // can't look it up itself (see media.screenMature).
  const raw = v as ResolvedVideoItem | null | undefined;
  const said = raw && typeof raw === 'object' && typeof raw.mature === 'boolean' ? raw.mature : undefined;
  let input: unknown = v;
  if (raw && typeof raw === 'object') {
    const copy = { ...raw };
    delete copy.mature;
    input = copy;
  }
  const item = await resolveVideoLink(app, ws, input);
  // Kept whole or not at all (see media.MAX_LINK_LENGTH): a shortened link may not play.
  if (item && typeof item.link === 'string' && item.link.length > media.MAX_LINK_LENGTH) throw new Error('That link is too long.');
  return media.screenMature(ws, item, said);
}

/** resolveVideoData, before the item is checked against the world's mature-links setting. */
async function resolveVideoLink(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<ResolvedVideoItem> {
  if (typeof v === 'string') {
    const videoId = app.getYoutubeId(v);
    if (!videoId) {
      if (media.detect(v) && !media.allowedFor(ws, v)) throw new Error(media.UNTRUSTED_MESSAGE);
      // Twitch, Vimeo, a file or stream; a live stream at a sound file's address on plain http
      // comes back as a station (marked #radio), which is checked as one.
      const other = await media.resolveMediaLink(v);
      if (other) {
        if (/#radio$/.test(other.link) && !media.allowedFor(ws, other.link)) throw new Error(media.UNTRUSTED_MESSAGE);
        return other as ResolvedVideoItem;
      }
      // A link that turns out to be a radio station (a radio .m3u, or a stream's own address).
      const station = /^https?:\/\//i.test(v.trim()) ? await media.sniffRadio(v) : null;
      if (station) {
        if (!media.allowedFor(ws, station.link)) throw new Error(media.UNTRUSTED_MESSAGE);
        return station as ResolvedVideoItem;
      }
      throw new Error("Invalid YouTube URL or ID");
    }
    const resolved = await videoById(videoId);
    return resolved as ResolvedVideoItem;
  }

  if (v && typeof v === 'object') {
    // Whether it's live comes from YouTube's answer here, never from the one adding it.
    const obj: ResolvedVideoItem = { ...(v as ResolvedVideoItem) };
    delete obj.live;
    let link = obj.link || obj.url;
    // A Drive or Dropbox share link is kept as the address of the file itself (see media.detect).
    const detected = link ? media.detect(link) : null;
    if (detected && detected.type === 'file' && detected.url) link = detected.url;
    // A Twitch, Vimeo or direct link, as its search result described it. Only links the player
    // can play are accepted, and titles are kept to a sensible length.
    if (link && !app.getYoutubeId(link)) {
      if (!media.detect(link)) throw new Error("That link can't be played here.");
      if (!media.allowedFor(ws, link)) throw new Error(media.UNTRUSTED_MESSAGE);
      // An Internet Archive search result links to the item's page: play one of its files. A Tubi
      // series (a search result) plays its first episode, and a Library of Congress page its film's
      // file: their pages aren't videos.
      const kind = media.detect(link)!;
      if (kind.type === 'archive' || kind.type === 'loc' || kind.type === 'eso' || (kind.type === 'tubi' && kind.kind === 'series')) {
        const file = await media.resolveMediaLink(link);
        return { ...obj, ...file, duration: file!.duration || (Number(obj.duration) > 0 ? Number(obj.duration) : 0) } as ResolvedVideoItem;
      }
      if (!obj.title) return { ...obj, ...(await media.resolveMediaLink(link)) } as ResolvedVideoItem;
      return { ...obj, link, title: String(obj.title).slice(0, 200), duration: Number(obj.duration) > 0 ? Number(obj.duration) : 0 };
    }
    if (link && (!obj.title || obj.title === 'Unknown Title' || !obj.duration)) {
      const videoId = app.getYoutubeId(link);
      if (videoId) {
        const resolved = await videoById(videoId);
        return { ...obj, ...resolved } as ResolvedVideoItem;
      }
    }
    return obj;
  }
  return v as ResolvedVideoItem;
}

/**
 * Adds a video to the end of the playlist for the client's room.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the addition.
 * @param {string|Object} v - Video URL or partial object to add.
 * @param {boolean} [skipUpdate] - If true, skips broadcasting ITEM_APPENDED to clients.
 * @param {boolean} [isYoutubeWebsite] - Whether the request originated from the web search.
 * @returns {Promise<void>}
 */
/**
 * Runs `job` after this client's earlier ones, so videos it adds one after another (a list's
 * episodes) go into the playlist in the order it sent them, however long each lookup takes.
 */
function inOrder<T>(ws: PlaylistSocket, job: () => T | Promise<T>): Promise<T> {
  const run = (ws.addTail || Promise.resolve()).then(job);
  ws.addTail = run.catch(() => {});
  return run;
}

function addToPlaylist(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown, skipUpdate?: unknown, isYoutubeWebsite?: unknown): Promise<void> {
  // The room it was asked in: a socket that has moved to another room since doesn't add there.
  const room = ws.i;
  // And the playlist it was asked for: one cleared or replaced since (+ All's queued episodes
  // included) doesn't get it.
  const asked = app.videoPlayers[room];
  const gen = asked && asked.gen;
  return inOrder(ws, () => (ws.i === room && app.videoPlayers[room] === asked && (!asked || asked.gen === gen)
    ? addNow(app, ws, v, skipUpdate, isYoutubeWebsite, room) : undefined));
}

async function addNow(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown, skipUpdate?: unknown, isYoutubeWebsite?: unknown, room = ws.i): Promise<void> {
  const player = app.videoPlayers[room];
  if (player) {
    // Locked, in playlist mode: someone else's video waits for the host to approve it.
    if (player.locked && !player.isKaraoke && ws.u && ws.u.id && player.host && player.host.id !== ws.u.id) {
      await suggestVideo(app, ws, v, isYoutubeWebsite, room);
      return;
    }
    await app.onlyIfHost(ws, async () => {
      // The mode and playlist it was allowed for, checked again after the lookup.
      const karaoke = !!player.isKaraoke;
      const gen = player.gen;
      let resolvedV: ResolvedVideoItem;
      try {
        resolvedV = await resolveVideoData(app, ws, v);
      } catch (err) {
        app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${(err as Error).message}` });
        return;
      }

      if (app._isDuplicateVideo(player, resolvedV.link)) {
        app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
        return;
      }
      // The socket moved to another room during the lookup: not added anywhere.
      if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;
      if (!!player.isKaraoke !== karaoke) {
        app.send(ws, Commands.ERROR, { message: 'The player switched mode meanwhile. Add the video again.' });
        return;
      }
      // The same limit as a list added to the end.
      if (player.playlist.length >= MAX_PLAYLIST_IMPORT) {
        app.send(ws, Commands.ERROR, { message: `The playlist is full (${MAX_PLAYLIST_IMPORT}).` });
        return;
      }
      // Checked again: the host may have locked the player during the lookup.
      if (player.locked && !(player.host && player.host.id === ws.u!.id)) {
        app.send(ws, Commands.ERROR, { message: "The player was locked meanwhile. Add the video again to ask the host." });
        return;
      }
      appendVideo(app, room, app._createVideoObject(resolvedV, ws.u, 'scraper', isYoutubeWebsite as boolean | undefined), skipUpdate);
      noteRefused(app, ws, resolvedV);
      dropWaiting(app, room, resolvedV.link);
      await app.savePlayerState(room);
    }, player.locked);
  }
}

/**
 * Puts a video at the end of the playlist and tells everyone (unless `skipUpdate`). The first video
 * of an empty playlist is sent as a track change, so the screens start playing it.
 */
function appendVideo(app: PlaylistAppLike, instanceId: string, video: VideoItem, skipUpdate?: unknown): void {
  const player = app.videoPlayers[instanceId]!;
  const wasEmpty = !player.playlist.length;
  if (wasEmpty) {
    player.currentTrack = 0;
    player.currentTime = 0;
    player.lastStartTime = new Date().getTime() / 1000;
  }
  player.playlist.push(video);
  if (skipUpdate) return;
  if (wasEmpty) {
    app.holdForReady(player);
    player.sockets.forEach(socket => app.send(socket, Commands.TRACK_CHANGED, {
      newTrackIndex: player.currentTrack, track: video, paused: player.paused,
      newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist
    }));
  } else {
    player.sockets.forEach(socket => app.send(socket, Commands.ITEM_APPENDED, { video }));
  }
}

/** The waiting videos as the UIs get them: { v: video, id, name, p: when it was added }. */
function waitingFor(player: Pick<PlaylistPlayerState, 'waiting'>): WaitingVideoItem[] {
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
function dropWaiting(app: PlaylistAppLike, instanceId: string, link?: string): void {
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
async function suggestVideo(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown, isYoutubeWebsite?: unknown, room = ws.i): Promise<void> {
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
async function approveVideo(app: PlaylistAppLike, ws: PlaylistSocket, link: unknown): Promise<void> {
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
async function rejectVideo(app: PlaylistAppLike, ws: PlaylistSocket, link: unknown): Promise<void> {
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
function approveAllVideos(app: PlaylistAppLike, instanceId: string): boolean {
  const player = app.videoPlayers[instanceId];
  if (!player || !Array.isArray(player.waiting) || !player.waiting.length) return false;
  const waiting = player.waiting;
  player.waiting = [];
  waiting.forEach(w => addApproved(app, instanceId, w.video));
  broadcastWaiting(app, instanceId);
  return true;
}

/**
 * Reorders a playlist item to a new position.
 * Preserves the currently playing track's identity across the move.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the move.
 * @param {Object} params - Movement parameters.
 * @param {string} params.url - URL link of the item to move.
 * @param {number} params.index - Destination index in the playlist.
 * @returns {Promise<void>}
 */
async function movePlaylistItem(app: PlaylistAppLike, ws: PlaylistSocket, { url, index }: MovePlaylistItemData): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      const playlist = player.playlist;
      const oldIndex = playlist.findIndex(d => d.link === url);

      if (oldIndex > -1) {
        const currentTrackLink = playlist[player.currentTrack].link;
        const [itemToMove] = playlist.splice(oldIndex, 1);
        playlist.splice(index as number, 0, itemToMove);
        player.currentTrack = playlist.findIndex(v => v.link === currentTrackLink);
        player.sockets.forEach(socket => {
          app.send(socket, Commands.ITEM_MOVED, { oldIndex, newIndex: index, newCurrentTrack: player.currentTrack });
        });
        await app.savePlayerState(ws.i);
      } else {
        app.send(ws, Commands.DOES_NOT_EXIST);
      }
    }); // the host's, even under Everyone (anyone may add, only the host changes the playlist)
  }
}

/**
 * Removes an item from the playlist at the specified index.
 * Adjusts `currentTrack` if the removed track came before it.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting removal.
 * @param {number} index - Index of the item to remove.
 * @returns {Promise<void>}
 */
async function removePlaylistItem(app: PlaylistAppLike, ws: PlaylistSocket, index: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      const idx = index as number;
      if (idx < 0 || idx >= player.playlist.length) return;

      player.playlist.splice(idx, 1);

      if (idx < player.currentTrack) {
        player.currentTrack--;
      }
      player.sockets.forEach(socket => {
        app.send(socket, Commands.ITEM_REMOVED, { index: idx, newCurrentTrack: player.currentTrack });
      });
      await app.savePlayerState(ws.i);
    }); // the host's, even under Everyone (anyone may add, only the host changes the playlist)
  }
}

/**
 * Loads a playlist source for a client: a YouTube playlist, or a list (a text file of links, a
 * Google Doc, a Drive folder or an archive.org item, see server/lists.js). Links this world
 * doesn't allow for the client (see media.allowedFor) are left out and counted.
 *
 * @param {Object} ws - Client WebSocket the list is for.
 * @param {string} id - The playlist link or id.
 * @returns {Promise<{title: string, items: Object[], skipped: number, truncated: boolean}>}
 * @throws {Error} With a message to show when the list can't be loaded.
 */
async function loadPlaylistSource(ws: PlaylistSocket, id: string): Promise<LoadedPlaylistSource> {
  const list = await lists.loadAny(id, MAX_PLAYLIST_IMPORT);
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
function noteRefused(app: PlaylistAppLike, ws: PlaylistSocket, item: ResolvedVideoItem | null | undefined): void {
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
async function fromPlaylist(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as FromPlaylistData | null | undefined;
  const id = req && typeof req.id === 'string' ? req.id.trim() : '';
  if (!id || !lists.isPlaylistSource(id)) {
    app.send(ws, Commands.ERROR, { message: "That is not a YouTube playlist or a list of links." });
    return;
  }
  const player = app.videoPlayers[ws.i];
  if (!player) return;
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
        list = await loadPlaylistSource(ws, id);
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
      list = await loadPlaylistSource(ws, id);
    } catch (error) {
      console.error(`Error loading playlist ${id}:`, (error as Error).message);
      app.send(ws, Commands.ERROR, { message: lists.errorMessage(error) });
      return;
    }
    // Checked again: the room may have switched to karaoke while the list loaded, and the one
    // asking must still be its host, in the same room, with the same playlist.
    if (req!.fromPlayer === true && player.isKaraoke) return;
    if (!still(gen) || !(player.host && ws.u && player.host.id === ws.u.id)) return;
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
      app.holdForReady(player);
      player.sockets.forEach(socket => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
      });
    } else {
      app.updateClients(ws.i); // This is fine, sends an empty playlist.
    }
    await app.savePlayerState(ws.i);
  });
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
async function previewList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  const req = data as PreviewListData | null | undefined;
  const id = req && typeof req.id === 'string' ? req.id.trim().slice(0, 2000) : '';
  const reply = (body: Record<string, unknown>): void => app.send(ws, Commands.LIST_PREVIEW_RESULT, { id, ...body });
  if (!id || !lists.isPlaylistSource(id)) {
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
    const list = await loadPlaylistSource(ws, id);
    reply({ title: list.title, items: list.items, skipped: list.skipped, truncated: list.truncated, partial: list.partial, station: list.station || undefined });
  } catch (error) {
    console.error(`Error previewing playlist ${id}:`, (error as Error).message);
    reply({ error: lists.errorMessage(error) });
  } finally {
    ws.listPreviews--;
  }
}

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
async function saveList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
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
async function removeList(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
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

/**
 * Clears all items from the current instance's playlist.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the clear.
 * @param {boolean} [skipUpdate] - If true, skips broadcasting the PLAYLIST_UPDATED command.
 * @returns {Promise<void>}
 */
async function clearPlaylist(app: PlaylistAppLike, ws: PlaylistSocket, skipUpdate?: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      console.log("clearPlaylist", roomForLog(ws.i), ws.u);
      app.resetPlaylist(ws);
      if (!skipUpdate) {
        app.videoPlayers[ws.i]!.sockets.forEach(socket => {
          app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: [], currentTrack: 0 });
        });
      }
      await app.savePlayerState(ws.i);
    }); // the host's, even under Everyone
  }
}

/**
 * Puts the playlist in a random order. The playing video keeps playing and goes to the top, so
 * every other video comes after it. With voting on, votes still decide the order, and only videos
 * with the same number of votes are shuffled among themselves.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the shuffle.
 * @returns {Promise<void>}
 */
async function shufflePlaylist(app: PlaylistAppLike, ws: PlaylistSocket): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    return app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      const playlist = player.playlist;
      if (playlist.length < 3) {
        app.send(ws, Commands.ERROR, { message: 'Shuffling needs at least 2 videos besides the one playing.' });
        return;
      }
      // Nothing in it when the playing video was the last one and was just removed. The room then
      // stays past the end of the list, as it was: another video made current here would take on
      // the removed one's time, with no screen told to load it.
      const playing = playlist.splice(player.currentTrack, 1);
      // The order they would have played in: the ones after it, then round to the start.
      const before = [...playlist.slice(player.currentTrack), ...playlist.slice(0, player.currentTrack)];
      for (let i = playlist.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [playlist[i], playlist[j]] = [playlist[j], playlist[i]];
      }
      // A short playlist often comes out in the order it had, as if the button did nothing.
      if (playlist.every((v, i) => v === before[i])) playlist.push(playlist.shift()!);
      playlist.unshift(...playing);
      if (playing.length) player.currentTrack = 0;
      app.updateVotes(ws.i);
      player.sockets.forEach(socket => {
        app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
      });
      await app.savePlayerState(ws.i);
    }); // the host's, even under Everyone
  }
}

/**
 * Whether a requested video is the song a singer queued: the same YouTube video, or the same link.
 * No request (nothing named) counts as the queued song; a link that isn't text never matches.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string|Object} requested - The video link or object the client sent.
 * @param {Object} queued - The singer's queued video.
 * @returns {boolean}
 */
function isSameSong(app: PlaylistAppLike, requested: unknown, queued: VideoItem | null | undefined): boolean {
  const reqObj = requested as { link?: unknown; url?: unknown } | null | undefined;
  const link = typeof requested === 'string' ? requested : reqObj && (reqObj.link || reqObj.url);
  if (!link) return true;
  const queuedLink = queued && queued.link;
  if (typeof link !== 'string' || typeof queuedLink !== 'string' || !queuedLink) return false;
  const a = app.getYoutubeId(link);
  const b = app.getYoutubeId(queuedLink);
  return a || b ? a === b : link.trim() === queuedLink.trim();
}

/**
 * Appends a video to the playlist and immediately switches playback to it.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting immediate playback.
 * @param {string|Object} v - Video link or object.
 * @returns {Promise<void>}
 */
async function addAndPlay(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      // Karaoke turns: besides the host, only the next singer, and only when no song is playing.
      if (player.isKaraoke && player.host!.id !== ws.u!.id) {
        const karaoke = require('./karaokeHandler.js') as KaraokeLateModule;
        const next = player.singers.find(karaoke.isApproved);
        let message: string | null = null;
        if (player.playlist.length > 0) message = "Wait for the current song to finish.";
        else if (!next || next.user.id !== ws.u!.id) message = "Only the host or the next singer can start a song.";
        else if (!isSameSong(app, v, next.video)) message = "Add and Play starts the song you queued. To sing a different one, change your song in the singer list first.";
        if (message) {
          app.send(ws, Commands.ERROR, { message });
          return;
        }
        // The next singer starts their queued song the karaoke way, which takes it off the queue
        // (otherwise auto-advance would play it again).
        const before = player.playlist[0];
        await karaoke.playKaraokeTrack(app, ws);
        if (player.playlist.length > 0 && player.playlist[0] !== before) app.resetBrowserIfNeedBe(player, 0);
        return;
      }
      // The room and playlist it was asked for, checked again after the lookup (as in addNow).
      const room = ws.i, gen = player.gen;
      let resolvedV: ResolvedVideoItem;
      try {
        resolvedV = await resolveVideoData(app, ws, v);
      } catch (err) {
        app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${(err as Error).message}` });
        return;
      }
      if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;

      if (app._isDuplicateVideo(player, resolvedV.link)) {
        app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
        return;
      }
      const newVideo = app._createVideoObject(resolvedV, ws.u, 'scraper');
      player.playlist.push(newVideo);
      noteRefused(app, ws, resolvedV);

      // Set it as the current track
      const newIndex = player.playlist.length - 1;
      player.currentTrack = newIndex;
      player.currentTime = 0;
      player.lastStartTime = new Date().getTime() / 1000;
      app.holdForReady(player);
      app.resetBrowserIfNeedBe(player, newIndex);
      dropWaiting(app, ws.i, newVideo.link);
      app.updateVotes(ws.i);
      player.sockets.forEach(socket => {
        app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
      });
      await app.savePlayerState(ws.i);
      // Karaoke turns are checked above, so karaoke goes by the lock; in playlist mode it's the
      // host's, even under Everyone.
    }, app.videoPlayers[ws.i]!.isKaraoke ? app.videoPlayers[ws.i]!.locked : true, true);
  }
}

/**
 * Inserts a video immediately following the current track (up next).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting play next.
 * @param {string|Object} v - Video link or object.
 * @returns {Promise<void>}
 */
async function addAndPlayNext(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      // The room and playlist it was asked for, checked again after the lookup (as in addNow).
      const room = ws.i, gen = player.gen;
      let resolvedV: ResolvedVideoItem;
      try {
        resolvedV = await resolveVideoData(app, ws, v);
      } catch (err) {
        app.send(ws, Commands.ERROR, { message: `Failed to resolve video: ${(err as Error).message}` });
        return;
      }
      if (ws.i !== room || app.videoPlayers[room] !== player || player.gen !== gen) return;

      if (app._isDuplicateVideo(player, resolvedV.link)) {
        app.send(ws, Commands.ERROR, { message: "This video is already in the playlist." });
        return;
      }
      const newVideo = app._createVideoObject(resolvedV, ws.u, 'scraper');
      const nextIndex = player.currentTrack + 1;
      player.playlist.splice(nextIndex, 0, newVideo);
      noteRefused(app, ws, resolvedV);
      // Send a granular ITEM_INSERTED command for efficiency.
      player.sockets.forEach(socket => {
        app.send(socket, Commands.ITEM_INSERTED, { video: newVideo, index: nextIndex });
      });
      dropWaiting(app, ws.i, newVideo.link);
      await app.savePlayerState(ws.i);
    }); // the host's, even under Everyone
  }
}

/**
 * Records an upvote or downvote on a playlist item by a connected user.
 * Cannot vote on the currently playing track. Triggers re-sorting if voting mode is active.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket casting the vote.
 * @param {string} link - URL link of the target video.
 * @param {boolean} isDown - True for downvote, false for upvote.
 * @returns {Promise<void>}
 */
async function setVote(app: PlaylistAppLike, ws: PlaylistSocket, link: unknown, isDown: boolean): Promise<void> {
  const player = app.videoPlayers[ws.i];
  const videoObject = player ? player.playlist.find(v => v.link === link) : null;

  if (player && videoObject && player.canVote) {
    // Prevent voting on the currently playing track
    if (player.playlist[player.currentTrack].link === link) {
      return;
    }
    // Remove any previous vote from this user for this video
    player.votes = player.votes.filter(d => !(d.u.id === ws.u!.id && d.video.link === link));
    // Add the new vote
    player.votes.push({ u: ws.u!, isDown, video: videoObject });
    updateVotes(app, ws.i);
    player.sockets.forEach(socket => {
      app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
    });
  }
}

/**
 * Recalculates vote tallies for all upcoming tracks and sorts the playlist in descending order of votes.
 * Preserves the current active track at index 0.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {void}
 */
function updateVotes(app: PlaylistAppLike, instanceId: string): void {
  const player = app.videoPlayers[instanceId];
  // Only sort if voting is on and there's something to sort.
  if (player && player.canVote && player.playlist.length > 1) {
    // Identify and temporarily remove the currently playing track.
    const playing = player.playlist.splice(player.currentTrack, 1);

    // Calculate votes for the rest of the playlist.
    player.playlist.forEach(d => {
      const downVotes = player.votes.filter(v => v.video === d && v.isDown).length;
      const upVotes = player.votes.filter(v => v.video === d && !v.isDown).length;
      d.votes = upVotes - downVotes;
    });

    // Sort the rest of the playlist based on votes.
    player.playlist.sort((a, b) => b.votes! - a.votes!);

    // Add the currently playing track back to the top, at index 0. There's none when it was the
    // last one and was just removed: the room then stays past the end of the list.
    if (playing.length) {
      player.playlist.unshift(playing[0]);
      player.currentTrack = 0;
    }
  }
}

export = {
  addToPlaylist,
  approveVideo,
  rejectVideo,
  approveAllVideos,
  waitingFor,
  movePlaylistItem,
  removePlaylistItem,
  fromPlaylist,
  previewList,
  saveList,
  removeList,
  clearPlaylist,
  shufflePlaylist,
  addAndPlay,
  addAndPlayNext,
  setVote,
  updateVotes
};
