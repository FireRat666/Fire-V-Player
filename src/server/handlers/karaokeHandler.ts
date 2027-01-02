/**
 * @fileoverview WebSocket command handlers for Karaoke mode.
 * Manages singer queues, track selection, queue reordering, track progression,
 * and auto-advance settings.
 * @module server/handlers/karaokeHandler
 */

import Commands = require('../../public/commands.js');
const { roomForLog } = require('../room-log.js') as typeof import('../room-log.js');
import hostHandler = require('./hostHandler.js');
import media = require('../media.js');
const { videoById } = require('../youtube/search.js') as typeof import('../youtube/search.js');
import type { LyricsChoice, PlayerUser, VideoItem } from '../../shared/common.js';

type HostAppLike = Parameters<typeof hostHandler.internalStop>[0];
type HostPlayerState = NonNullable<HostAppLike['videoPlayers'][string]>;
type HostSocket = Parameters<typeof hostHandler.toggleLock>[1];

interface KaraokeSocket extends HostSocket {
  allowUntrusted?: boolean;
  allowMature?: boolean;
}

interface KaraokeSinger {
  user: PlayerUser;
  video: VideoItem;
  timestamp: number;
  approved?: boolean;
}

interface KaraokePlayerState extends HostPlayerState {
  singers: KaraokeSinger[];
  autoAdvance?: boolean;
}

interface KaraokeAppLike extends HostAppLike {
  videoPlayers: Record<string, KaraokePlayerState | undefined>;
  getYoutubeId(url: string): string | false;
  _createVideoObject(videoData: VideoItem, userObject: PlayerUser, source: string, isYoutubeWebsite?: boolean): VideoItem;
  broadcastSingerList(instanceId: string): void;
  lyricsMemory?: {
    get(link: string): LyricsChoice | null;
    settle(room: string, link: string, choice: LyricsChoice, still: () => boolean, player: { paused?: boolean; sockets: unknown[]; lastStartTime: number }): void;
  };
}

interface MoveSingerData {
  userId?: unknown;
  direction?: unknown;
}

interface PlayKaraokeTrackData {
  userId?: unknown;
}

/**
 * Whether a queued singer's song may play. A song added by someone other than the host while the
 * player is locked waits for the host to approve it. Singers saved before approvals existed have
 * no flag and count as approved.
 *
 * @param {Object} singer - A singer queue entry.
 * @returns {boolean}
 */
const isApproved = (singer: KaraokeSinger): boolean => singer.approved !== false;

/** The lyrics a singer set in their preview, as they came from their panel, or null when they set none. */
function lyricsSet(sent: unknown): LyricsChoice | null {
  if (!sent || typeof sent !== 'object') return null;
  const { id, offset, auto } = sent as LyricsChoice;
  const shift = typeof offset === 'number' && Number.isFinite(offset) ? Math.max(-120, Math.min(120, Math.round(offset * 100) / 100)) : 0;
  return { ...(Number.isSafeInteger(id) && id ? { id } : {}), ...(shift ? { offset: shift } : {}), ...(auto === true ? { auto } : {}) };
}

/**
 * Starts a song with the lyrics its singer set in their preview. They're remembered for the next time
 * as a correction made while it plays is, unless they're only how the song comes.
 */
function useLyricsSet(app: KaraokeAppLike, room: string, player: KaraokePlayerState, track: VideoItem, sent: unknown): void {
  const set = track.live ? null : lyricsSet(sent);
  if (!set) return;
  const { auto, ...choice } = set;
  track.lyrics = choice;
  const kept = app.lyricsMemory && app.lyricsMemory.get(track.link);
  if (!app.lyricsMemory || auto || (kept && kept.id === choice.id && (kept.offset || 0) === (choice.offset || 0))) return;
  app.lyricsMemory.settle(room, track.link, choice, () => app.videoPlayers[room] === player && player.playlist[player.currentTrack] === track && track.lyrics === choice, player);
}

/**
 * Seconds a karaoke song counts down before it starts. The song is sent with its time at minus
 * this, counting up to 0. The room also waits for everyone's screen to load the song, for up to
 * the snippet's ready-delay, and then counts this down in full (see App.holdForReady).
 */
const KARAOKE_COUNTDOWN_S = 3;

/**
 * The singer whose song plays next: the first approved one in the queue.
 *
 * @param {Object} player - The room's player state.
 * @returns {number} Their index in the queue, or -1.
 */
const nextSingerIndex = (player: KaraokePlayerState): number => player.singers.findIndex(isApproved);

/**
 * Adds a user and their selected karaoke track to the instance singer queue.
 * Validates link permissions, ensures no duplicate user queues, and broadcasts
 * `SINGER_ADDED` to connected clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting to join the queue.
 * @param {Object} video - Karaoke track data containing link, title, duration.
 * @returns {Promise<void>}
 */
async function addToPlayers(app: KaraokeAppLike, ws: KaraokeSocket, video: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;

  let song = video as VideoItem | null | undefined;
  // What the device said of a Tubi song's rating counts only when the server can't look it up.
  const said = song && typeof song.mature === 'boolean' ? song.mature : undefined;
  if (song && typeof song === 'object') {
    song = { ...song };
    delete song.mature;
    // Kept with the song for when it plays (see useLyricsSet).
    const set = lyricsSet(song.lyrics);
    if (set) song.lyrics = set;
    else delete song.lyrics;
  }
  // Songs from other sites follow the same rules as the playlist (see media.allowedFor).
  let link = song && song.link;
  if (!link || (!app.getYoutubeId(link) && (!media.detect(link) || !media.allowedFor(ws, link)))) {
    app.send(ws, Commands.ERROR, { message: media.detect(link as string) ? media.UNTRUSTED_MESSAGE : "That song's link can't be played here." });
    return;
  }
  // An Internet Archive item's page isn't playable itself: use one of its files.
  if (!app.getYoutubeId(link) && media.detect(link)!.type === 'archive') {
    try {
      song = { ...song, ...(await media.resolveMediaLink(link)) } as VideoItem;
      link = song.link;
    } catch (err) {
      app.send(ws, Commands.ERROR, { message: (err as Error).message });
      return;
    }
  }
  // A song for adults (Tubi, the Internet Archive) only where the world allows them.
  try {
    song = await media.screenMature(ws, song!, said);
  } catch (err) {
    app.send(ws, Commands.ERROR, { message: (err as Error).message });
    return;
  }
  // A YouTube song without its title or length (a pasted link) gets them now, as the playlist's
  // videos do, so the server knows when it ends. If the lookup fails the song is queued as it is.
  const youtubeId = app.getYoutubeId(link);
  if (youtubeId && (!song.title || song.title === 'Unknown Title' || !song.duration)) {
    try {
      const found = await videoById(youtubeId);
      // A lookup without a length (a live or missing video) keeps the one the song came with.
      const duration = Number(found && found.duration) > 0 ? found.duration : song.duration;
      song = { ...song, ...found, duration };
      link = song.link;
    } catch (err) {
      console.warn(`Couldn't look up karaoke song ${youtubeId}: ${(err as Error).message}`);
    }
  }

  // Prevent a user from adding themselves to the queue more than once.
  if (player.singers.some(singer => singer.user.id === ws.u!.id)) {
    app.send(ws, Commands.ERROR, { message: "You are already in the singer list." });
    return;
  }

  // Add a singer object to the persistent queue.
  const approved = !player.locked || player.host!.id === ws.u!.id;
  player.singers.push({
    user: ws.u!,
    video: song,
    timestamp: new Date().getTime(),
    approved
  });

  // Send a granular update instead of the whole list for efficiency.
  const newSingerPayload = { name: ws.u!.name, p: player.singers[player.singers.length - 1].timestamp, id: ws.u!.id, v: song, a: approved };
  player.sockets.forEach(socket => app.send(socket, Commands.SINGER_ADDED, { player: newSingerPayload }));
  console.log(`${ws.u!.name} was added to the singer list. Broadcasting SINGER_ADDED.`);
  await app.savePlayerState(ws.i);
}

/**
 * Removes a user from the singer queue or stops playback if they are currently singing.
 * Allowed for the host or the user themselves.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting removal.
 * @param {string} uid - User ID to remove.
 * @returns {Promise<void>}
 */
async function removeFromPlayers(app: KaraokeAppLike, ws: KaraokeSocket, uid: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;

  const isHost = player.host!.id === ws.u!.id;
  const isSelf = uid === ws.u!.id;

  if (isHost || isSelf) {
    const singerIndex = player.singers.findIndex(s => s.user.id === uid);

    // Correctly determine if the user being removed is the one currently singing.
    // The current singer is defined by who is in the active playlist, not the upcoming queue.
    // Only in karaoke: in playlist mode that's whoever added the first video, and stopping would
    // empty the whole playlist.
    const singing = player.isKaraoke ? player.playlist[0] : undefined;
    const isCurrentSinger = !!(singing && singing.user && singing.user.id === uid);

    // If the person removed was the one currently singing, stop the main player.
    // This must be checked first and independently of the singer queue.
    if (isCurrentSinger) {
      console.log(`Current singer was removed. Stopping player for instance ${roomForLog(ws.i)}.`);
      await hostHandler.internalStop(app, ws.i);
    }

    // Now, handle removing the user from the upcoming singer queue if they are in it.
    if (singerIndex > -1) {
      const removedSinger = player.singers.splice(singerIndex, 1)[0];
      console.log(`${ws.u!.name} removed ${removedSinger.user.name} from the singer list.`);

      // Send a granular update for efficiency.
      player.sockets.forEach(socket => app.send(socket, Commands.SINGER_REMOVED, { userId: uid }));
      console.log(`Broadcasting SINGER_REMOVED for user ${uid}.`);

      // Only save state here if the player wasn't already stopped (which also saves state).
      if (!isCurrentSinger) {
        await app.savePlayerState(ws.i);
      }
    }
  } else {
    app.send(ws, Commands.ERROR);
  }
}

/**
 * Reorders a singer up or down in the karaoke queue. Host-only action.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the move.
 * @param {Object} params - Movement parameters.
 * @param {string} params.userId - Target singer user ID.
 * @param {'up'|'down'} params.direction - Direction to shift singer in queue.
 * @returns {Promise<void>}
 */
async function moveSinger(app: KaraokeAppLike, ws: KaraokeSocket, { userId, direction }: MoveSingerData): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (!player) return;

    const oldIndex = player.singers.findIndex(s => s.user.id === userId);

    if (oldIndex === -1) {
      return; // Singer not found
    }

    let newIndex: number;
    if (direction === 'up' && oldIndex > 0) {
      newIndex = oldIndex - 1;
    } else if (direction === 'down' && oldIndex < player.singers.length - 1) {
      newIndex = oldIndex + 1;
    } else {
      return; // Invalid move
    }

    // Swap the singers by removing the item and re-inserting it at the new position.
    const [singerToMove] = player.singers.splice(oldIndex, 1);
    player.singers.splice(newIndex, 0, singerToMove);

    // Send a granular update for efficiency instead of the whole list.
    player.sockets.forEach(socket => {
      app.send(socket, Commands.SINGER_MOVED, { oldIndex, newIndex });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Transitions to the next song in the karaoke queue.
 * Clears current playlist, promotes the next singer, resets timestamps,
 * and notifies all clients via `TRACK_CHANGED` and `SINGER_REMOVED`.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {Promise<void>}
 */
async function playNextKaraokeSong(app: KaraokeAppLike, instanceId: string): Promise<void> {
  const player = app.videoPlayers[instanceId];
  if (!player) return;
  const index = nextSingerIndex(player);
  if (index === -1) return;

  // The first approved singer in the queue is next.
  const nextSinger = player.singers[index];
  const videoToPlay = nextSinger.video;
  if (!videoToPlay) return;

  // Atomically update the player state on the server
  player.playlist = []; // Clear the main playlist
  player.currentTrack = 0;
  player.currentTime = -KARAOKE_COUNTDOWN_S;
  // A new song always plays, as a skip or picking a track does. Otherwise a pause left over
  // from before (e.g. from playlist mode) loads every song paused, on a black screen.
  player.paused = false;
  const newVideo = app._createVideoObject(videoToPlay, nextSinger.user, 'scraper');
  useLyricsSet(app, instanceId, player, newVideo, videoToPlay.lyrics);
  player.playlist.push(newVideo);

  player.lastStartTime = (new Date().getTime() / 1000) + KARAOKE_COUNTDOWN_S;
  // Waits for everyone's screen too (a Quest takes longest), so nobody starts the song late.
  app.holdForReady(player, KARAOKE_COUNTDOWN_S);

  // Remove the singer from the upcoming queue *after* getting their info.
  player.singers.splice(index, 1);

  console.log(`Karaoke track started for ${nextSinger.user.name} in instance ${roomForLog(instanceId)}`);

  // --- Granular WebSocket Updates ---
  // 1. Send a TRACK_CHANGED message to start the new song on all clients.
  //    This message only contains the new playlist, not the singer list.
  player.sockets.forEach(socket => {
    app.send(socket, Commands.TRACK_CHANGED, {
      newTrackIndex: 0,
      track: player.playlist[0], paused: player.paused,
      newLastStartTime: player.lastStartTime,
      newCurrentTime: player.currentTime,
      playlist: player.playlist
      // The 'singers' payload is no longer bundled here.
    });
  });

  // 2. Send a separate, specific SINGER_REMOVED message.
  //    This tells all UIs to remove the user who is now singing from the queue.
  player.sockets.forEach(socket => {
    app.send(socket, Commands.SINGER_REMOVED, { userId: nextSinger.user.id });
  });
  console.log(`Broadcasting SINGER_REMOVED for user ${nextSinger.user.id} who is now singing.`);

  await app.savePlayerState(instanceId);
}

/**
 * Initiates playback of a karaoke song.
 * Can start the next singer at the top of the queue (by host or current singer)
 * or jump to a specific queued singer (host only).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting playback.
 * @param {Object} [data] - Optional payload.
 * @param {string} [data.userId] - Optional target singer user ID to play immediately.
 * @returns {Promise<void>}
 */
async function playKaraokeTrack(app: KaraokeAppLike, ws: KaraokeSocket, data: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;

  const isHost = player.host!.id === ws.u!.id;
  const playData = data as PlayKaraokeTrackData | null | undefined;
  const singerToPlayId = playData ? playData.userId : null;

  if (singerToPlayId) {
    // A specific singer was requested. Only the host can do this.
    if (!isHost) {
      app.send(ws, Commands.ERROR, { message: "Only the host can play a specific singer." });
      return;
    }

    const singerIndex = player.singers.findIndex(s => s.user.id === singerToPlayId);
    if (singerIndex === -1) {
      app.send(ws, Commands.ERROR, { message: "Singer not found." });
      return;
    }

    // The host playing a waiting song approves it. Move the singer to the front of the queue.
    player.singers[singerIndex].approved = true;
    if (singerIndex > 0) {
      const [singerToPlay] = player.singers.splice(singerIndex, 1);
      player.singers.unshift(singerToPlay);
    }
  } else {
    // No specific singer: play the next approved one. The host can always start it. Anyone
    // else only while the player is unlocked, when it's their turn, and no song is playing, so
    // nobody can cut into someone's song.
    const index = nextSingerIndex(player);
    if (index === -1) return; // No one to play
    if (!isHost) {
      let message: string | null = null;
      if (player.locked) message = "The player is locked: only the host can start songs.";
      else if (player.singers[index].user.id !== ws.u!.id) message = "Only the host or the next singer can start the song.";
      else if (player.playlist.length > 0) message = "Wait for the current song to finish.";
      if (message) {
        app.send(ws, Commands.ERROR, { message });
        return;
      }
    }
  }
  // Now that the correct singer is at the front, play the song.
  await playNextKaraokeSong(app, ws.i);
}

/**
 * Approves a song waiting in the singer queue (added while the player was locked). Host-only.
 * Rejecting one is removeFromPlayers.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the approval.
 * @param {string} userId - The waiting singer's user ID.
 * @returns {Promise<void>}
 */
async function approveSinger(app: KaraokeAppLike, ws: KaraokeSocket, userId: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    const singer = player && player.singers.find(s => s.user.id === userId);
    if (!singer || isApproved(singer)) return;
    singer.approved = true;
    app.broadcastSingerList(ws.i);
    await app.savePlayerState(ws.i);
  });
}

/**
 * Approves every waiting song, for when the host unlocks the player (anyone can add then).
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {boolean} Whether any song was waiting.
 */
function approveAll(app: KaraokeAppLike, instanceId: string): boolean {
  const player = app.videoPlayers[instanceId];
  const waiting = player ? player.singers.filter(s => !isApproved(s)) : [];
  waiting.forEach(s => { s.approved = true; });
  if (waiting.length) app.broadcastSingerList(instanceId);
  return waiting.length > 0;
}

/**
 * Restarts the currently playing karaoke track from time 0.
 * Allowed for the host or the singer currently performing.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting restart.
 * @returns {Promise<void>}
 */
async function restartSong(app: KaraokeAppLike, ws: KaraokeSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player || !player.playlist.length) return;

  const currentVideo = player.playlist[player.currentTrack];
  const isHost = player.host!.id === ws.u!.id;
  const isCurrentSinger = !!(player.isKaraoke && currentVideo && currentVideo.user && currentVideo.user.id === ws.u!.id);

  if (isHost || isCurrentSinger) {
    player.lastStartTime = (new Date().getTime() / 1000) + KARAOKE_COUNTDOWN_S;
    player.currentTime = -KARAOKE_COUNTDOWN_S;
    player.paused = false; // a restart plays from the start, like a new song
    app.holdForReady(player, KARAOKE_COUNTDOWN_S);

    player.sockets.forEach(socket => {
      app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime });
    });
    await app.savePlayerState(ws.i);
  }
}

/**
 * Toggles the autoAdvance setting in karaoke mode.
 * When enabled, the player automatically transitions to the next singer upon song end.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the toggle (host-only).
 * @returns {Promise<void>}
 */
async function toggleAutoAdvance(app: KaraokeAppLike, ws: KaraokeSocket): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    player.autoAdvance = !player.autoAdvance;
    // Send a specific, granular message instead of a full playback update.
    // This ensures the client UI updates correctly without needing a full state refresh.
    player.sockets.forEach(socket => {
      app.send(socket, Commands.AUTO_ADVANCE_STATE_CHANGED, { autoAdvance: player.autoAdvance });
    });
    await app.savePlayerState(ws.i);
  });
}

export = {
  addToPlayers,
  removeFromPlayers,
  moveSinger,
  playKaraokeTrack,
  restartSong,
  toggleAutoAdvance,
  playNextKaraokeSong,
  approveSinger,
  approveAll,
  isApproved
};
