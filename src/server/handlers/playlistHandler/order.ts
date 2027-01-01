// Moving, removing, clearing and shuffling the playlist's videos.

import { Commands, roomForLog } from './deps.js';
import type { PlaylistSocket, PlaylistAppLike, MovePlaylistItemData, RemovePlaylistItemData } from './types.js';

/**
 * Reorders a playlist item to a new position.
 * Preserves the currently playing track's identity across the move.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the move.
 * @param {Object} params - Movement parameters.
 * @param {string} params.url - URL link of the item to move.
 * @param {number} params.index - Destination index in the playlist.
 * @param {boolean} [params.next] - To right after the playing video, wherever that is by now, in
 *   place of an index.
 * @returns {Promise<void>}
 */
export async function movePlaylistItem(app: PlaylistAppLike, ws: PlaylistSocket, { url, index, next }: MovePlaylistItemData): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      const playlist = player.playlist;
      const oldIndex = playlist.findIndex(d => d.link === url);

      if (oldIndex > -1) {
        // Out of its old place first, so one from before the playing video moves that down by one.
        const after = player.currentTrack + (oldIndex > player.currentTrack ? 1 : 0);
        if (next === true && oldIndex === player.currentTrack) return;
        const newIndex = next === true ? Math.min(after, playlist.length - 1) : Math.floor(Number(index));
        if (!(newIndex >= 0 && newIndex < playlist.length)) return;
        // None when the playing video was the last one and was just removed (see shufflePlaylist).
        const current = playlist[player.currentTrack];
        const [itemToMove] = playlist.splice(oldIndex, 1);
        playlist.splice(newIndex, 0, itemToMove);
        if (current) player.currentTrack = playlist.indexOf(current);
        player.sockets.forEach(socket => {
          app.send(socket, Commands.ITEM_MOVED, { oldIndex, newIndex, newCurrentTrack: player.currentTrack });
        });
        await app.savePlayerState(ws.i);
      } else {
        app.send(ws, Commands.DOES_NOT_EXIST);
      }
    }); // the host's, even under Everyone (anyone may add, only the host changes the playlist)
  }
}

/**
 * Removes a video from the playlist: the one named by its link, wherever it is by now. The list may
 * have changed since the host's panel drew the row they pressed.
 * Adjusts `currentTrack` if the removed track came before it. If it's the one playing (it started
 * just as the host pressed its row), the next one plays from its start.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting removal.
 * @param {number|{index: number, link: string}} data - The video's place and link. A panel from
 *   before links were sent gives only the place.
 * @returns {Promise<void>}
 */
export async function removePlaylistItem(app: PlaylistAppLike, ws: PlaylistSocket, data: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      const playlist = player.playlist;
      const named = data && typeof data === 'object' ? data as RemovePlaylistItemData : null;
      let idx = (named ? named.index : data) as number;
      if (named) {
        const there = playlist[idx];
        if (!there || there.link !== named.link) idx = playlist.findIndex(v => v.link === named.link);
        if (idx < 0) {
          app.send(ws, Commands.DOES_NOT_EXIST);
          return;
        }
      }
      if (!Number.isInteger(idx) || idx < 0 || idx >= playlist.length) return;

      playlist.splice(idx, 1);

      if (idx === player.currentTrack) {
        player.currentTime = 0;
        player.paused = false;
        if (!playlist.length) {
          player.currentTrack = 0;
          app.updateClients(ws.i, 'stop');
        } else {
          player.currentTrack = idx % playlist.length;
          player.lastStartTime = new Date().getTime() / 1000;
          app.holdForReady(player);
          app.resetBrowserIfNeedBe(player, player.currentTrack);
          player.sockets.forEach(socket => {
            app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist });
          });
        }
        await app.savePlayerState(ws.i);
        return;
      }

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
 * Clears all items from the current instance's playlist.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the clear.
 * @param {boolean} [skipUpdate] - If true, skips broadcasting the PLAYLIST_UPDATED command.
 * @returns {Promise<void>}
 */
export async function clearPlaylist(app: PlaylistAppLike, ws: PlaylistSocket, skipUpdate?: unknown): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      console.log("clearPlaylist", roomForLog(ws.i), ws.u);
      app.resetPlaylist(ws);
      const player = app.videoPlayers[ws.i]!;
      player.clearedFor = new Set(player.sockets.filter(s => s.u && s.u.id).map(s => String(s.u!.id)));
      player.paused = false; // nothing is playing, so the next video shouldn't start paused
      // As a stop, so a screen in the browser doesn't play on.
      if (!skipUpdate) app.updateClients(ws.i, 'stop');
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
export async function shufflePlaylist(app: PlaylistAppLike, ws: PlaylistSocket): Promise<void> {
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
