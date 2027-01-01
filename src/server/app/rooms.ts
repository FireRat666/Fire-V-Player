// Making a room (or loading its saved state), its mode, and who may change it.

import { roomForLog, errorForLog, Commands, models, VERSION } from './deps.js';
import type { PlayerUser } from '../../shared/common.js';
import type {
  AppSocket,
  RoomSavedList,
  RoomPlayerState,
  LeanVideoItem,
  SavedPlayerData,
  PlayerStateModelLike,
  IncomingWsMessage
} from './types.js';
import { App } from './app-class.js';

/**
 * Initializes or reconnects to an instance room player.
 * Loads persisted state from the database if present, rehydrates lean models,
 * sets host status, attaches client socket, and sends initial sync payload.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @param {Object} user - Connecting user identity object.
 * @param {Object} ws - Client WebSocket.
 * @param {string|null} [legacyId] - The room's code's old room, copied when this one has nothing saved.
 * @param {number|null} [resetAfter] - The joining snippet's playlist-reset-after (see
 *   App.resetAfterMs), saved for the room's next reset; undefined to keep the room's saved one.
 *   Whether the room resets as it loads goes by the saved one, never this.
 * @returns {Promise<void>}
 */
export async function createVideoPlayer(
  app: App,
  instanceId: string,
  user: PlayerUser,
  ws: AppSocket,
  legacyId?: string | null,
  resetAfter?: number | null
): Promise<void> {
  // Someone else's join is loading the room: it's joined once it's there. Two loading it at once
  // (everyone reconnecting after a restart) would each make it, the second in place of the first,
  // whose viewer would then be in no room.
  const loads = app.roomLoads || (app.roomLoads = new Map<string, Promise<void>>());
  while (!app.videoPlayers[instanceId] && loads.has(instanceId)) await loads.get(instanceId);
  if (!app.videoPlayers[instanceId]) {
    let loaded = (): void => {};
    if (app.dbConnected) loads.set(instanceId, new Promise<void>(resolve => { loaded = resolve; }));
    let existingState: SavedPlayerData | null = null;
    let copiedFrom: string | null = null;
    let keptLists: RoomSavedList[] | null = null; // a reset room's saved lists (see playlist-reset-after below)
    let keptVideos: RoomPlayerState['listVideos']; // the videos of those saved from the room itself
    let keptResetMs: number | null = null; // the playlist-reset-after the reset used, kept for the next save
    if (app.dbConnected) {
      try {
        let result = await (models.PlayerState as PlayerStateModelLike).findByPk(instanceId);
        // A room with nothing saved yet starts with what was saved under the room its code
        // used before. The old room is kept, as other worlds may still use it.
        // Only that code's own old room: the code is everything after the first " room:" in the
        // new room's name (the page address has no spaces), and must be exactly legacyId.
        const at = instanceId.indexOf(' room:');
        const code = at === -1 ? null : instanceId.slice(at + 6);
        if (!result && legacyId && code === legacyId) {
          result = await (models.PlayerState as PlayerStateModelLike).findByPk(legacyId);
          if (result) copiedFrom = legacyId;
        }
        if (result) {
          existingState = result.playerData;

          // --- Data Re-hydration and Migration ---
          // This logic handles both the new "lean" format and the old "fat" format,
          // ensuring seamless migration of old data.
          if (existingState.playlist && Array.isArray(existingState.playlist)) {
            const userMap = existingState.userMap || {};

            // If we loaded an old record, build the userMap from the fat data.
            if (!existingState.userMap) {
              if (existingState.host) userMap[existingState.host.id!] = existingState.host.name;
              existingState.playlist.forEach(video => {
                if (video.user) userMap[video.user.id!] = video.user.name;
              });
            }

            const hydrate = (video: LeanVideoItem): LeanVideoItem => {
              // Re-hydrate thumbnail if missing (from lean format)
              if (!video.thumbnail) {
                const videoId = app.getYoutubeId(video.link);
                video.thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
              }

              // Re-hydrate user object if missing (from lean format)
              if (!video.user && video.userId && userMap[video.userId]) {
                video.user = { id: video.userId, name: userMap[video.userId] };
              } else if (!video.user) {
                video.user = { id: null, name: 'Unknown' };
              }

              // Always reset non-persistent state
              video.votes = 0;
              return video;
            };
            existingState.playlist = existingState.playlist.map(hydrate);
            if (existingState.savedPlaylist && Array.isArray(existingState.savedPlaylist.playlist)) {
              existingState.savedPlaylist.playlist = existingState.savedPlaylist.playlist.map(hydrate);
            }

            // Re-hydrate host object if missing (from lean format)
            if (!existingState.host && existingState.hostId && userMap[existingState.hostId]) {
              existingState.host = { id: existingState.hostId, name: userMap[existingState.hostId] };
            }
          }
          console.log(`Loaded state for instance: ${roomForLog(instanceId)}`);
          // The snippet's playlist-reset-after: nobody has been here for that long, so the room
          // starts afresh, as a new one would, with the snippet's own playlist (player.js
          // playPlaylist). The room's saved lists stay; they're saved on purpose.
          // Always the room's saved setting (from its last visit), whichever page connects first:
          // only the space page sends the snippet's own, and it may come after the screen page or
          // panel has loaded the room, too late for a reset already made (or not) by another
          // duration. A changed setting is saved as the space page joins, and counts from the next visit.
          const resetMs = existingState.resetAfterMs;
          const away = existingState.lastSeen ? Date.now() - existingState.lastSeen : 0;
          // Only from a known departure: a room last saved with people in it (the server stopped
          // before they left) may have had them for long after, so it isn't reset that time. The
          // next time everyone leaves, the departure is saved, and it counts from then.
          const departed = existingState.lastSeenOccupied !== true;
          if (resetMs && departed && away > resetMs) {
            console.log(`Instance ${roomForLog(instanceId)}: nobody here for ${Math.round(away / 60000)} min (playlist-reset-after ${Math.round(resetMs / 60000)} min). Starting afresh.`);
            keptLists = Array.isArray(existingState.lists) ? existingState.lists : [];
            keptVideos = existingState.listVideos;
            keptResetMs = resetMs; // the setting stays, though the rest of the state goes
            existingState = null;
            copiedFrom = null;
          }
        }
      } catch (err) {
        console.error(`Error loading player state for instance ${roomForLog(instanceId)}:`, errorForLog(err));
      }
    }

    // Create the new player object, defaulting the connecting user as host.
    // This will be overwritten by existingState if a host is already saved.
    app.videoPlayers[instanceId] = {
      singers: [],
      playlist: [],
      votes: [],
      currentTrack: 0,
      currentTime: 0,
      locked: false,
      host: user,
      hostConnected: false, // Default to false. Will be set true upon "space" connection.
      sockets: [ws],
      autoAdvance: false,
      isKaraoke: false, // Default to playlist mode. Will be set by the client.
      canTakeOver: true,
      canVote: false,
      currentPlayerUrl: "",
      lastStartTime: new Date().getTime() / 1000,
      saveStateTimeout: null, // For debouncing database writes
      lastSyncTime: 0,
      paused: false,
      lists: [], // the room's shared saved lists (see playlistHandler.saveList)
      waiting: [] // videos added while locked, waiting for the host (see playlistHandler.suggestVideo)
    };

    if (existingState) {
      Object.assign(app.videoPlayers[instanceId], existingState);
      if (Array.isArray(existingState.clearedIds)) app.videoPlayers[instanceId].clearedFor = new Set(existingState.clearedIds);
      // Ensure the singers array exists if loading older state from the DB.
      if (!app.videoPlayers[instanceId].singers) {
        app.videoPlayers[instanceId].singers = [];
      }
      if (!Array.isArray(app.videoPlayers[instanceId].lists)) {
        app.videoPlayers[instanceId].lists = [];
      }
      if (!Array.isArray(app.videoPlayers[instanceId].waiting)) {
        app.videoPlayers[instanceId].waiting = [];
      }
    }

    loads.delete(instanceId);
    loaded();
    const player = app.videoPlayers[instanceId];
    player.emptySince = null;
    if (resetAfter !== undefined) player.resetAfterMs = resetAfter;
    else if (keptLists) player.resetAfterMs = keptResetMs;
    // Saved as occupied now: the saved state says when the room was last left, and if the server
    // stopped before anything else saved it, that old departure would count the time people
    // were here as time away (see playlist-reset-after).
    if (existingState) app.savePlayerState(instanceId);
    if (keptLists) {
      player.lists = keptLists;
      if (keptVideos) player.listVideos = keptVideos;
      app.savePlayerState(instanceId); // so the old state doesn't come back if nothing else changes
    }
    if (copiedFrom) {
      // Saved now, not after the usual delay, so the new room has its own record from the start.
      // If that fails the old room is still there, and the next join copies it again.
      if (await app._performSave(instanceId)) {
        console.log(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, and saved it.`);
      } else {
        console.warn(`Instance ${roomForLog(instanceId)} started from the saved state of ${roomForLog(copiedFrom)}, but couldn't save it; the copy will be tried again next time.`);
      }
    }

    // --- FIX for stuck takeover state on load ---
    // If an instance is loaded from the database with an absent host and takeover disabled,
    // there is no automatic trigger to re -enable it. This check fixes that.
    // A blacklisted host (blocked while this room was unloaded) can't keep others out.
    if (existingState && player.canTakeOver === false && player.host && app.blacklist.has(player.host.id)) {
      console.log(`Instance ${roomForLog(instanceId)} loaded with a blacklisted host. Enabling takeover.`);
      player.canTakeOver = true;
      app.savePlayerState(instanceId);
    }
    if (existingState && player.canTakeOver === false) {
      // We assume the host is not connected because the instance was dormant. The `hostConnected`
      // flag is already correctly `false` by default. We start  the same 42-second timer that
      // `handleClose` uses. If the host joins the space within this time, the `SET_WS_TYPE`
      // handler will correctly cancel this timeout.
      if (player.host) {
        console.log(`Instance ${roomForLog(instanceId)} loaded with takeover disabled. Starting 42s timer for host ${player.host.name}.`);
        player.takeoverTimeout = setTimeout(async () => {
          if (!player.hostConnected) {
            console.log(`Host for ${roomForLog(instanceId)} did not return. Enabling takeover.`);
            player.canTakeOver = true;
            app.updateClients(instanceId, 'takeover-enabled');
            await app.savePlayerState(instanceId);
          }
        }, 42 * 1000);
      }
    }
    // For a brand new instance (no state loaded from DB), the creator is the host and is connected.
    if (!existingState) {
      app.videoPlayers[instanceId].hostConnected = true;
    }
    console.log(app.videoPlayers[instanceId].host.name, 'is host');
  } else {
    const wasEmpty = app.videoPlayers[instanceId].emptySince != null;
    // If a user reconnects to an instance that was scheduled for deletion, cancel the deletion.
    if (app.videoPlayers[instanceId].deleteTimeout) {
      console.log(`User reconnected to instance ${roomForLog(instanceId)}. Cancelling cleanup.`);
      clearTimeout(app.videoPlayers[instanceId].deleteTimeout!);
      app.videoPlayers[instanceId].deleteTimeout = null;
    }
    app.videoPlayers[instanceId].emptySince = null;
    if (resetAfter !== undefined) app.videoPlayers[instanceId].resetAfterMs = resetAfter;
    if (!app.videoPlayers[instanceId].sockets.includes(ws)) {
      app.videoPlayers[instanceId].sockets.push(ws);
    }
    // Back in a room that was empty: saved as occupied, as above, so the departure saved when it
    // emptied doesn't stand for a room people are in.
    if (wasEmpty) app.savePlayerState(instanceId);
  }
  app.syncWsTime(ws, instanceId);
  // Send a single, comprehensive update including the singer list for karaoke mode.
  // This prevents race conditions on the client and ensures all data is available on connect.
  app.send(ws, Commands.PLAYBACK_UPDATE, {
    video: app.getVideoObject(instanceId, { includePlaylist: true, includeSingers: true }),
    type: 'initial-sync',
    version: VERSION
  });
}

/**
 * Guards an action, executing callback only if client is the host or if instance is unlocked.
 *
 * @param {Object} ws - Client WebSocket attempting the action.
 * @param {Function} callback - Action to run if permitted.
 * @param {boolean} [locked] - Optional override for lock check.
 * @param {boolean} [inKaraoke] - Also let anyone do it in karaoke mode while unlocked.
 * @returns {void}
 */
export function onlyIfHost(app: App, ws: AppSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke = false): Promise<void> | undefined {
  if (ws.u && ws.u.id && ws.i) {
    const player = app.videoPlayers[ws.i];
    // Unlocked, anyone may do what the caller opens this way (adding videos, saved lists).
    // Playback and playlist changes don't pass a lock, so they stay the host's. In karaoke an
    // unlocked action stays the host's too unless the caller says otherwise, so nobody can stop,
    // seek, restart or remove someone's song.
    const open = locked === false && (!player || !player.isKaraoke || inKaraoke);
    if (player && (player.host.id === ws.u.id || open)) {
      // The callbacks are async and nothing waits for them, so an error in one is caught and
      // logged here: an unhandled rejection would stop the whole server, not just this action.
      const failed = (err: unknown): void => {
        console.error(`[ERROR] Action by ${App.who(ws.u)} in ${roomForLog(ws.i)} failed:`, err);
        try { app.send(ws, Commands.ERROR, { message: "That didn't work. Try again." }); } catch (e) { /* socket gone */ }
      };
      // The action's promise, for a caller that waits for it (nothing when it isn't allowed).
      try {
        return Promise.resolve(callback()).catch(failed);
      } catch (err) {
        failed(err);
      }
    } else {
      app.send(ws, Commands.ERROR);
    }
  }
}

/**
 * Toggles the room between standard Playlist and Karaoke mode.
 * Preserves and restores regular playlists across karaoke sessions.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @param {boolean} karaoke - True for karaoke mode, false for playlist mode.
 * @returns {Promise<void>}
 */
/**
 * A player's mode message. Each in-world player follows the space admin's mode (the protected
 * space state, which only admins can write) by itself, and sends its mode when it connects or
 * changes. Only a change an admin made to that setting (`switch`) switches the room. Otherwise
 * the mode is only used when nobody else is in the space (the room is starting): a player that
 * sees something different for some reason must not switch everyone else.
 *
 * @param {Object} ws - The player's socket.
 * @param {Object} msg - The message: `data` is 'karaoke' or 'playlist'.
 * @returns {Promise<void>}
 */
export async function requestInstanceMode(app: App, ws: AppSocket, msg: IncomingWsMessage): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;
  const karaoke = msg.data === 'karaoke';
  if (!!player.isKaraoke === karaoke) return;
  if (msg.switch !== true) {
    const othersHere = player.sockets.some(s => s !== ws && s.type === 'space' && s.u && (!ws.u || s.u.id !== ws.u.id));
    if (othersHere) {
      console.log(`[MODE] ${App.who(ws.u)} is in ${karaoke ? 'karaoke' : 'playlist'} mode; ${roomForLog(ws.i)} stays in ${player.isKaraoke ? 'karaoke' : 'playlist'} mode.`);
      return;
    }
  }
  await app.setInstanceMode(ws.i, karaoke);
}
export async function setInstanceMode(app: App, instanceId: string, karaoke: boolean): Promise<void> {
  const player = app.videoPlayers[instanceId];
  if (!player || !!player.isKaraoke === karaoke) return;
  console.log(`Instance ${roomForLog(instanceId)} switching to ${karaoke ? 'karaoke' : 'playlist'} mode.`);
  // Adds still waiting from the other mode are dropped (see addToPlaylist).
  player.gen = (player.gen || 0) + 1;
  player.votes = [];
  player.currentTime = 0;
  player.lastStartTime = new Date().getTime() / 1000;
  if (karaoke) {
    player.savedPlaylist = { playlist: player.playlist, currentTrack: player.currentTrack };
    player.playlist = [];
    player.currentTrack = 0;
  } else {
    const saved = player.savedPlaylist;
    player.playlist = saved && Array.isArray(saved.playlist) ? saved.playlist : [];
    player.currentTrack = saved && saved.currentTrack > -1 && saved.currentTrack < player.playlist.length ? saved.currentTrack : 0;
    player.savedPlaylist = null;
  }
  player.isKaraoke = karaoke;
  player.paused = false; // a pause from the other mode would start the next song paused

  if (player.playlist.length) {
    app.updateClients(instanceId, 'mode-changed', { includeSingers: true });
    app.resetBrowserIfNeedBe(player, player.currentTrack);
    player.sockets.forEach(socket => {
      app.send(socket, Commands.TRACK_CHANGED, {
        newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused,
        newLastStartTime: player.lastStartTime, playlist: player.playlist
      });
    });
  } else {
    // Nothing to play: the same as a stop, so every screen goes back to its idle video.
    app.updateClients(instanceId, 'stop', { includeSingers: true });
  }
  await app.savePlayerState(instanceId);
}

/**
 * Clears the current instance's playlist array and resets track indices.
 *
 * @param {Object} ws - Client WebSocket.
 * @returns {void}
 */
export function resetPlaylist(app: App, ws: AppSocket): void {
  app.videoPlayers[ws.i].playlist.length = 0;
  app.videoPlayers[ws.i].currentTrack = 0;
  app.videoPlayers[ws.i].currentTime = 0;
  // Adds asked for before this (still waiting their turn) don't go into the new playlist.
  app.videoPlayers[ws.i].gen = (app.videoPlayers[ws.i].gen || 0) + 1;
  // Repeat was for what played before: a new playlist's first video would otherwise never end.
  const player = app.videoPlayers[ws.i];
  if (player.repeat) {
    player.repeat = false;
    player.sockets.forEach(socket => app.send(socket, Commands.REPEAT_CHANGED, { repeat: false }));
  }
}

/**
 * Signals connected 3D space clients to reset their embedded browser or load web pages.
 *
 * @param {Object} player - Room player instance.
 * @param {number} index - Active track index.
 * @returns {void}
 */
export function resetBrowserIfNeedBe(app: App, player: RoomPlayerState, index: number): void {
  const users = [...new Set(player.sockets.map(ws => ws.u!.id))];
  users.forEach(uid => {
    const userSockets = player.sockets.filter(ws => ws.u!.id === uid);
    userSockets.forEach(socket => {
      if (socket.type === "space") {
        if (player.playlist[index].is_youtube_website) {
          app.send(socket, Commands.SET_BROWSER_URL, player.playlist[index]);
        } else {
          const videoPlayer = userSockets.filter(ws => ws.type === "player");
          if (!videoPlayer.length) {
            app.send(socket, Commands.RESET_BROWSER, {});
          }
        }
      }
    });
  });
}
