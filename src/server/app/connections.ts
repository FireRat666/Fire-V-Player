// Viewers' connections: opening, closing, and messages to a viewer's own pages.

import { roomForLog, errorForLog, Commands, traffic } from './deps.js';
import type { PlayerUser } from '../../shared/common.js';
import type { AppSocket, IncomingWsMessage } from './types.js';
import { App } from './app-class.js';

/**
 * Attaches WebSocket connection listeners, ping/pong health-checks,
 * message parsing dispatchers, and close cleanup callbacks.
 * @returns {void}
 */
export function attachWebsocketListeners(app: App): void {
  // This logic is now separate and will be called only when the server is listening.
  app.wss.on('connection', async (rawWs, req) => {
    const ws = rawWs as AppSocket;
    ws.t = new Date().getTime();
    traffic.track(req.socket);
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    // A broken frame, or a connection that drops: ws closes it itself (handleClose follows). With
    // nothing listening, the error would stop the whole server.
    ws.on('error', (e) => {
      console.log(`Connection error from ${App.who(ws.u || null)}:`, errorForLog(e));
    });
    ws.on('message', async (message) => {
      // Anyone can send anything here. What isn't a message is ignored: an error outside the try
      // below would be an unhandled rejection, which stops the whole server.
      let msg: IncomingWsMessage;
      try {
        msg = JSON.parse(String(message)) as IncomingWsMessage;
      } catch (e) {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.path !== 'string') return;
      // Answered straight away and not logged: a page asks every 20 s (core.js setupWebsocket).
      if (msg.path === Commands.HEARTBEAT) return app.send(ws, Commands.HEARTBEAT);
      if (msg.path !== 'spatial' && msg.path !== 'playback-update') {
        // "instance" is the first message on a connection: it carries who and which room, so
        // the socket doesn't know them yet.
        const who = ws.u || (msg.path === 'instance' && msg.u) || null;
        const where = ws.i || (msg.path === 'instance' && msg.data) || 'unset';
        console.log(`[CMD] ${msg.path} from ${App.who(who)} for instance ${roomForLog(where)}`);
      }
      try {
        await app.parseMessage(msg, ws);
      } catch (e) {
        // Not the message itself: it may carry a private instance's key, people's ids and links.
        console.log(`Parse error in ${msg.path.slice(0, 40)} from ${App.who(ws.u || null)} for instance ${roomForLog(ws.i || 'unset')}:`, errorForLog(e));
      }
    });
    ws.on('close', (code, reason) => {
      app.handleClose(ws, code, reason);
    });
  });

  // The ping/pong interval should also start only when the server is live.
  const interval = setInterval(() => {
    app.wss.clients.forEach(function each(rawWs) {
      const ws = rawWs as AppSocket;
      if (ws.isAlive === false) return ws.terminate(); // This triggers the 'close' event
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  app.server.on('close', () => {
    clearInterval(app.mainLoop!);
    clearInterval(interval);
    clearInterval(app.cleanupLoop!);
    traffic.stop();
  });
  traffic.start();
}

/**
 * Cleans up state when a client WebSocket disconnects.
 * Handles host absence (initiates 42s takeover timer), clears user votes,
 * and starts a 3-minute grace period before cleaning empty room instances.
 *
 * @param {Object} ws - Disconnecting WebSocket client.
 * @param {number} code - WebSocket close status code.
 * @param {Buffer|string} reason - Disconnect reason.
 * @returns {void}
 */
export function handleClose(app: App, ws: AppSocket, code: number, reason: Buffer | string): void {
  app.pasteCodes.drop(ws);
  // Convert the reason buffer to a string for readable logging, handling empty reasons.
  const reasonString = reason && reason.length > 0 ? reason.toString() : 'No reason given';
  console.log(`${App.who(ws.u)} disconnected from ${ws.type || 'N/A'}. Code: ${code}, Reason: ${reasonString}`);
  const instanceId = ws.i;
  if (!instanceId || !app.videoPlayers[instanceId]) {
    return; // Socket was not in an instance, nothing to do.
  }
  const videoPlayer = app.videoPlayers[instanceId];
  const wasHostSocket = ws.u && videoPlayer.host.id === ws.u.id;
  const wasSpaceSocket = ws.type === "space";

  // Remove the disconnected socket
  videoPlayer.sockets = videoPlayer.sockets.filter(_ws => _ws !== ws);
  // A viewer who left can't load the track the room is waiting on. One still here with their
  // other page (the browser page goes as the world's video player takes its place) still can.
  if (videoPlayer.readyGate && App.isScreenSocket(ws)) {
    const key = App.viewerKey(ws);
    const left = videoPlayer.sockets.filter(s => App.isScreenSocket(s) && App.viewerKey(s) === key);
    if (!left.length) {
      videoPlayer.readyGate.waiting.delete(key);
      app.releaseIfReady(instanceId);
    } else if (videoPlayer.readyGate.acked && videoPlayer.readyGate.acked.get(key) === ws) {
      // The page that said it had loaded went (the world's video player taking its place, or a
      // reload): that doesn't count any more, so they're waited on until a screen still here
      // reports. A report from their other socket still stands.
      videoPlayer.readyGate.acked.delete(key);
      videoPlayer.readyGate.waiting.add(key);
    }
  }

  // Handle host disconnection. This logic is specifically for when the host leaves the 3D space.
  // A host with only a playlist UI open is not considered "present" for retaining control.
  if (wasHostSocket && wasSpaceSocket) {
    // Check if the host has any *other* connections of type "space" remaining.
    const hostHasAnotherSpaceConnection = videoPlayer.sockets.some(
      s => s.u && s.u.id === videoPlayer.host.id && s.type === "space"
    );

    if (!hostHasAnotherSpaceConnection) {
      // The host's last "space" connection has dropped. Start the takeover timer.
      console.log(`${ws.u!.name || 'Unknown'} (host) has left the space. Enabling takeover in 42 secs.`);
      videoPlayer.hostConnected = false; // This flag is checked by the timeout and on reconnect
      videoPlayer.takeoverTimeout = setTimeout(async () => {
        // The check is simple: has the host re-established a space connection?
        if (!videoPlayer.hostConnected) {
          console.log(`${ws.u!.name || 'Unknown'} takeover enabled after 42 secs`);
          videoPlayer.canTakeOver = true;
          app.updateClients(instanceId, 'takeover-enabled', { includePlaylist: false });
          await app.savePlayerState(instanceId);
        }
      }, 42 * 1000);
    }
  }

  // If the user had votes, remove them, once their last connection has gone: a screen reload or
  // a closed panel leaves them in the room.
  if (ws.u && !videoPlayer.sockets.some(s => s.u && s.u.id === ws.u!.id)) {
    const voteCount = videoPlayer.votes.length;
    videoPlayer.votes = videoPlayer.votes.filter(vote => vote.u.id !== ws.u!.id);
    // If the disconnected user had active votes, we need to update the clients.
    if (voteCount > videoPlayer.votes.length) {
      app.updateVotes(instanceId); // Recalculate vote counts on each video.
      // Broadcast the updated playlist to all clients in the instance.
      videoPlayer.sockets.forEach(socket => {
        app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: videoPlayer.playlist, currentTrack: videoPlayer.currentTrack });
      });
    }
  }
  app.updateClients(instanceId, 'user-left', { includePlaylist: false }); // This lightweight message can remain.

  // If the instance is now empty, schedule it for cleanup.
  if (videoPlayer.sockets.length === 0) {
    videoPlayer.emptySince = Date.now(); // for playlist-reset-after (see createVideoPlayer)
    // Saved now, so the room's lastSeen is when the last viewer left, even if the server stops
    // before the cleanup below (an earlier save, such as the host's takeover timer, may have
    // noted a time when others were still here).
    app.savePlayerState(instanceId);
    console.log(`Instance ${roomForLog(instanceId)} is empty. Scheduling cleanup in 3 minutes.`);
    clearTimeout(videoPlayer.deleteTimeout!);
    const timer = videoPlayer.deleteTimeout = setTimeout(async () => {
      console.log(`Cleaning up inactive instance: ${roomForLog(instanceId)}`);
      // Saved before the player goes, not debounced: a debounced save would run after the
      // delete below, find no player and save nothing.
      clearTimeout(videoPlayer.saveStateTimeout!);
      await app._performSave(instanceId);
      // Not if someone came back while it saved, nor if they left again since: then a newer
      // cleanup (its own timer) is the one to remove it.
      if (app.videoPlayers[instanceId] === videoPlayer && videoPlayer.sockets.length === 0 && videoPlayer.deleteTimeout === timer) {
        videoPlayer.deleteTimeout = null;
        delete app.videoPlayers[instanceId];
      }
    }, 1000 * 60 * 3); // 3-minute grace period
  }
}

/**
 * Serializes and transmits a JSON command message to a client WebSocket.
 *
 * @param {Object} socket - Target WebSocket connection.
 * @param {string} path - Command action path (e.g. from Commands constants).
 * @param {any} [data] - Command payload data.
 * @param {Object} [extra] - More top-level fields for the message (e.g. a search's `searchId`).
 * @returns {void}
 */
export function send(app: App, socket: { send?: (data: string) => void; u?: PlayerUser | null; i?: string; type?: string }, path: string, data?: unknown, extra?: Record<string, unknown>): void {
  const payload = JSON.stringify(extra ? { path, data, ...extra } : { path, data });
  // Heartbeat answers aren't logged either (see the heartbeat in the message handler).
  if (process.env.NODE_ENV !== 'production' && path !== Commands.HEARTBEAT) {
    console.log(`[SEND] user: ${socket.u ? socket.u.name : 'N/A'}, instance: ${roomForLog(socket.i) || 'N/A'}, type: ${socket.type || 'N/A'}, path: ${path}, payload_size: ${payload.length}`);
  }
  traffic.message(path, payload);
  socket.send!(payload);
}

/**
 * Relays a skip command from a client UI to that user's specific local player instance.
 *
 * @param {Object} ws - UI WebSocket.
 * @param {boolean} isForward - True to skip forward, false for back.
 * @returns {void}
 */
export function localSkip(app: App, ws: AppSocket, isForward: boolean): void {
  // This function relays a skip command from a UI to that user's specific player instance.
  const command = isForward ? Commands.SKIP_FORWARD : Commands.SKIP_BACK;
  app.userScreens(ws).forEach(screen => app.send(screen, command));
}

/**
 * The sockets that play a user's screen: their browser page (user_video, see
 * setUserVideoPlayer) while it's open, or else their space pages, which run the world's video
 * player while it takes the browser page's place (core.js passes these on to it). A browser
 * page that comes back registers again, and is the user's player once more.
 * @param {Object} ws - A socket of the user's (their in-world connection).
 * @returns {Object[]}
 */
export function userScreens(app: App, ws: AppSocket): AppSocket[] {
  if (ws.user_video && ws.user_video.readyState === 1) return [ws.user_video];
  const player = app.videoPlayers[ws.i];
  if (!player || !ws.u || ws.u.id == null) return [];
  return player.sockets.filter(s => s.type === 'space' && s.u && s.u.id === ws.u!.id && s.readyState === 1);
}

/**
 * Updates auto-sync preferences on the user's connected video player socket.
 *
 * @param {boolean} autoSync - New auto-sync status.
 * @param {Object} ws - Client WebSocket.
 * @returns {void}
 */
export function setAutoSync(app: App, autoSync: unknown, ws: AppSocket): void {
  app.userScreens(ws).forEach(screen => app.send(screen, Commands.AUTO_SYNC, autoSync));
}

/**
 * Relays browser click coordinates to non-video sockets of the same user.
 *
 * @param {Object} click - Click coordinate payload.
 * @param {Object} video_ws - Video player WebSocket.
 * @returns {void}
 */
export function sendBrowserClick(app: App, click: unknown, video_ws: AppSocket): void {
  if (app.videoPlayers[video_ws.i]) {
    app.videoPlayers[video_ws.i].sockets.forEach(ws => {
      if (video_ws.u!.id === ws.u!.id && !ws.is_video_player) {
        app.send(ws, Commands.CLICK_BROWSER, click);
      }
    });
  }
}

/**
 * Finds and associates a newly connected user's video player socket.
 *
 * @param {Object} new_ws - Newly connected UI socket.
 * @returns {void}
 */
export function getUserVideoPlayer(app: App, new_ws: AppSocket): void {
  if (app.videoPlayers[new_ws.i]) {
    app.videoPlayers[new_ws.i].sockets.forEach(ws => {
      if (ws.is_video_player) {
        app.setUserVideoPlayer(new_ws.u, ws);
      }
    });
  }
}

/**
 * Stores the video player socket reference on all UI sockets matching the user.
 *
 * @param {Object} data - User identity data.
 * @param {Object} user_video - Player WebSocket instance.
 * @returns {void}
 */
export function setUserVideoPlayer(app: App, data: unknown, user_video: AppSocket): void {
  if (app.videoPlayers[user_video.i]) {
    app.videoPlayers[user_video.i].sockets.forEach(ws => {
      if (ws.u && ws.u.id === user_video.u!.id) {
        ws.user_video = user_video;
      }
    });
  }
}
