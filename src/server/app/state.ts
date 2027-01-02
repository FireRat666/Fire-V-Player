// Sending a room's state to its viewers.

import { Commands, playlistHandler, karaokeHandler, VERSION } from './deps.js';
import type { AppSocket, VideoObjectPayload, GetVideoObjectOptions, SyncTimeRequestData } from './types.js';
import { App } from './app-class.js';

/**
 * Compiles the client-facing video state object for an instance.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @param {Object} [options] - Inclusions config.
 * @param {boolean} [options.includePlaylist=true] - Whether to include the full playlist array.
 * @param {boolean} [options.includeSingers=false] - Whether to include formatted singers list.
 * @returns {Object|undefined} Compiled video state object.
 */
export function getVideoObject(app: App, instanceId: string, { includePlaylist = true, includeSingers = false }: GetVideoObjectOptions = {}): VideoObjectPayload | undefined {
  if (app.videoPlayers[instanceId]) {
    const player = app.videoPlayers[instanceId];

    const videoObject: VideoObjectPayload = {
      currentTime: player.currentTime,
      currentTrack: player.currentTrack,
      lastStartTime: player.lastStartTime,
      locked: player.locked,
      canTakeOver: player.canTakeOver,
      canVote: player.canVote,
      host: player.host,
      duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration! / 1000 : 0,
      autoAdvance: player.autoAdvance, // Ensure autoAdvance state is always included
      isKaraoke: !!player.isKaraoke,
      paused: player.paused,
      repeat: !!player.repeat
    };

    if (includePlaylist) {
      videoObject.playlist = player.playlist;
      videoObject.lists = player.lists || [];
      videoObject.waiting = playlistHandler.waitingFor(player);
    }

    // Optionally include the singer list for karaoke mode.
    if (includeSingers && player.singers) {
      // The client expects the list under the key 'players'
      videoObject.players = player.singers.map(s => ({
        name: s.user.name,
        p: s.timestamp,
        id: s.user.id!,
        v: s.video,
        a: karaokeHandler.isApproved(s)
      }));
    }

    return videoObject;
  }
}

/**
 * Sends the full player state payload to a client WebSocket (used on room join or desync refresh).
 *
 * @param {Object} ws - Client WebSocket.
 * @returns {void}
 */
export function sendFullState(app: App, ws: AppSocket): void {
  if (!ws.i || !app.videoPlayers[ws.i]) return;
  app.syncWsTime(ws, ws.i);
  app.send(ws, Commands.PLAYBACK_UPDATE, {
    video: app.getVideoObject(ws.i, { includePlaylist: true, includeSingers: true }),
    type: 'initial-sync',
    version: VERSION
  });
}

/**
 * Broadcasts a `PLAYBACK_UPDATE` command with updated state to all connected sockets in an instance.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @param {string} type - Update event type descriptor.
 * @param {Object} [options={}] - Options passed to `getVideoObject`.
 * @returns {void}
 */
export function updateClients(app: App, instanceId: string, type?: string, options: GetVideoObjectOptions = {}): void {
  if (app.videoPlayers[instanceId]) {
    const player = app.videoPlayers[instanceId];
    // For Karaoke mode, we should always include the singer list in general updates
    // to ensure the UI stays in sync, as it's the primary view.
    // This prevents the list from disappearing on a non-host's UI after a generic event.
    if (player.isKaraoke && options.includeSingers === undefined) {
      options.includeSingers = true;
    }
    const video = app.getVideoObject(instanceId, options);
    player.sockets.forEach(socket => {
      app.send(socket, Commands.PLAYBACK_UPDATE, { video, type });
    });
  }
}

/**
 * Calculates on-demand precise playback time and transmits `SYNC_TIME` to player sockets.
 *
 * @param {Object} socket - Target player socket.
 * @param {string} key - Room/instance identifier.
 * @param {Object} [data] - Optional client timestamp data.
 * @param {number} [data.clientTimestamp] - Client's roundtrip echo timestamp.
 * @param {boolean} [data.native] - True if requested by native video element in 3D space.
 * @returns {void}
 */
export function syncWsTime(app: App, socket: AppSocket, key: string, data: SyncTimeRequestData = {}): void {
  // This command is specifically for the video player element to correct its time.
  // The playlist/UI pages use the lastStartTime from PLAYBACK_UPDATE to calculate time.
  // Therefore, we only send this to the 'player' type socket (or a world's native video player).
  // The world's own connection ('space') asks too while a file plays on its native video player
  // (public/native-video.js), as there is no browser page then.
  const asker = socket.type === "player" || (socket.type === "space" && data && data.native === true);
  if (app.videoPlayers[key] && app.videoPlayers[key].playlist.length && asker) {
    // --- FIX: Calculate current time on-demand for accuracy ---
    // The server's main loop updates currentTime only once per second.
    // For an accurate sync, we must calculate the exact time at the moment of sending.
    const player = app.videoPlayers[key];
    const now = new Date().getTime() / 1000;
    const preciseCurrentTime = player.paused ? player.currentTime : (now - player.lastStartTime);

    app.send(socket, Commands.SYNC_TIME, {
      currentTrack: player.currentTrack,
      clientTimestamp: data.clientTimestamp,
      currentTime: preciseCurrentTime, // Use the precise time
      duration: player.playlist.length && player.playlist[player.currentTrack] ? player.playlist[player.currentTrack].duration! / 1000 : 0
    });
  }
}

/**
 * Broadcasts `SINGER_LIST_UPDATED` containing the active singer queue to all clients in an instance.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @returns {void}
 */
export function broadcastSingerList(app: App, instanceId: string): void {
  const player = app.videoPlayers[instanceId];
  if (!player) return;

  // Create the payload with the current singer list.
  const singers = player.singers.map(s => ({
    name: s.user.name,
    p: s.timestamp,
    id: s.user.id,
    v: s.video,
    a: karaokeHandler.isApproved(s)
  }));

  // Send the specific update to all connected UIs.
  player.sockets.forEach(socket => app.send(socket, Commands.SINGER_LIST_UPDATED, { players: singers }));
}
