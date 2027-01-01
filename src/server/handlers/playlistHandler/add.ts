// Adding videos to the playlist, and playing one now or next.

import { Commands } from './deps.js';
import type { VideoItem } from '../../../shared/common.js';
import type { PlaylistSocket, ResolvedVideoItem, PlaylistAppLike, KaraokeLateModule } from './types.js';
import { resolveVideoData } from './resolve.js';
import { dropWaiting, suggestVideo } from './waiting.js';
import { MAX_PLAYLIST_IMPORT, noteRefused } from './load-list.js';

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
export function addToPlaylist(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown, skipUpdate?: unknown, isYoutubeWebsite?: unknown): Promise<void> {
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
export function appendVideo(app: PlaylistAppLike, instanceId: string, video: VideoItem, skipUpdate?: unknown): void {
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
export async function addAndPlay(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      // Karaoke turns: besides the host, only the next singer, and only when no song is playing.
      if (player.isKaraoke && player.host!.id !== ws.u!.id) {
        const karaoke = require('../karaokeHandler.js') as KaraokeLateModule;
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
      player.paused = false; // it plays now, also when the last one was paused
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
export async function addAndPlayNext(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<void> {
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
      // Nothing to play after: it starts now, as the first video added does.
      if (!player.playlist.length) {
        appendVideo(app, room, newVideo);
        noteRefused(app, ws, resolvedV);
        dropWaiting(app, room, newVideo.link);
        await app.savePlayerState(room);
        return;
      }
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
