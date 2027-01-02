// What each message from a viewer does.

import { roomForLog, radio, MediaSources, Commands, playlistHandler, karaokeHandler, hostHandler } from './deps.js';
import type { AppSocket, IncomingWsMessage, SyncTimeRequestData } from './types.js';
import { App } from './app-class.js';

/**
 * Primary incoming command dispatcher for client WebSocket messages.
 * Routes playback commands, playlist edits, karaoke requests, votes, and searches.
 *
 * @param {Object} msg - Parsed message object.
 * @param {string} msg.path - Command route path.
 * @param {any} [msg.data] - Command payload.
 * @param {Object} ws - Originating client WebSocket.
 * @returns {Promise<void>}
 */
export async function parseMessage(app: App, msg: IncomingWsMessage, ws: AppSocket): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    console.log(`[RECV] user: ${ws.u ? ws.u.name : 'N/A'}, instance: ${roomForLog(ws.i) || 'N/A'}, type: ${ws.type || 'N/A'}, path: ${msg.path}`);
  }
  // Blacklisted: every control is ignored without a reply, so the player just looks frozen.
  if (app.blacklist.refuses(msg as Parameters<typeof app.blacklist.refuses>[0], ws)) {
    console.log(`[BLACKLIST] Ignored ${msg.path} from ${ws.u ? ws.u.name : 'unknown'} (${ws.u ? ws.u.id : 'N/A'}).`);
    return;
  }
  // A page sends its first messages together. While its room loads from the database, the rest
  // wait: the host's "space" would otherwise find no room, and the host count as away.
  if (ws.joining && msg.path !== Commands.INSTANCE) {
    await ws.joining;
    // It closed meanwhile, and has been taken out of the room: a host who left isn't back.
    if (ws.readyState === 3) return;
  }
  switch (msg.path) {
    case Commands.INSTANCE:
      // Not a name every object already has ("__proto__"): the rooms are kept by name in one.
      if (msg.u && !Object.prototype.hasOwnProperty.call(Object.prototype, String(msg.data))) {
        const instanceId = msg.data as string;
        ws.u = msg.u;
        ws.i = instanceId;
        // The world's snippet may allow links from any site (untrusted-links="true").
        ws.allowUntrusted = msg.untrusted === true;
        // And titles for adults from Tubi and the Internet Archive (mature-links="true"), which
        // untrusted-links allows too: a file from any site has no rating to check.
        ws.allowMature = msg.mature === true || ws.allowUntrusted;
        // The space and player pages also name the room its code used before (core.js setRoom),
        // so the old room is copied whichever of them joins first.
        // And the snippet's playlist-reset-after (only the space page sends it; undefined from
        // the others, which leave the room's saved one).
        const resetAfter = msg.resetAfter === undefined ? undefined : App.resetAfterMs(msg.resetAfter);
        const joining = app.createVideoPlayer(instanceId, msg.u, ws, typeof msg.legacy === 'string' ? msg.legacy : null, resetAfter);
        const joined = ws.joining = joining.catch(() => {});
        try {
          await joining;
        } finally {
          if (ws.joining === joined) ws.joining = null;
        }
        // It closed while the room loaded, before it was in the room: taken out again now, or
        // the room would never count as empty.
        if (ws.readyState === 3) {
          app.handleClose(ws, 1006, '');
          break;
        }
        // The snippet's ready-delay, from the space page (see holdForReady). The latest one to
        // join sets it; a world's copies of the snippet normally agree.
        const readyDelay = App.readyDelay(msg.readyDelay);
        if (readyDelay !== null && app.videoPlayers[instanceId]) app.videoPlayers[instanceId].readyDelay = readyDelay;
        app.blacklist.seen(msg.u, instanceId);
        // Always, so a player that missed an unblock while disconnected is unfrozen.
        app.blacklist.tell(ws);
        console.log(`${App.who(msg.u)} connected ${roomForLog(instanceId)} host: ${App.who(app.videoPlayers[instanceId].host)}`);
        app.getUserVideoPlayer(ws);
        // Takeover cancellation logic is now handled in SET_WS_TYPE,
        // as the socket type is not known at this point in the connection lifecycle.
      } else {
        app.send(ws, 'error');
      }
      break;
    case Commands.SET_WS_TYPE:
      ws.type = msg.data as string;
      // Also update the socket's user identity in case Banter resolved it after the initial connect.
      if (msg.u) ws.u = msg.u;
      const player = app.videoPlayers[ws.i];
      // A new visit since the host cleared the playlist: their screen may load the default one. Not
      // the same visit connecting again (`again`), after a dropped connection or an update.
      if (player && player.clearedFor && ws.type === 'space' && ws.u && msg.again !== true && player.clearedFor.delete(String(ws.u.id))) {
        app.savePlayerState(ws.i);
      }
      // If the host establishes a "space" connection, they are considered fully connected.
      // This is the correct place to cancel any pending takeover.
      if (player && player.host.id === ws.u!.id && ws.type === 'space') {
        clearTimeout(player.takeoverTimeout!);
        player.takeoverTimeout = null;
        player.hostConnected = true;
        console.log(`${ws.u!.name || 'Unknown'} (host) returned to space, takeover not enabled.`);
      }
      break;
    case Commands.REQUEST_STATE:
      app.sendFullState(ws);
      break;
    case Commands.SET_TIME:
      await hostHandler.setVideoTime(app, ws, msg.data);
      break;
    case Commands.SET_TRACK:
      await hostHandler.setVideoTrack(app, ws, msg.data);
      break;
    case Commands.TOGGLE_LOCK:
      await hostHandler.toggleLock(app, ws, msg.data);
      break;
    case Commands.TOGGLE_CAN_TAKE_OVER:
      await hostHandler.toggleCanTakeOver(app, ws, msg.data);
      break;
    case Commands.SET_CONTROL:
      await hostHandler.setControl(app, ws, msg.data);
      break;
    case Commands.TAKE_OVER:
      await hostHandler.takeOver(app, ws);
      break;
    case Commands.ADMIN_TAKE_OVER:
      await hostHandler.adminTakeOver(app, ws);
      break;
    case Commands.TOGGLE_PAUSE:
      await hostHandler.togglePause(app, ws);
      break;
    case Commands.ADD_TO_PLAYLIST:
      await playlistHandler.addToPlaylist(app, ws, msg.data, msg.skipUpdate, msg.isYoutubeWebsite);
      break;
    case Commands.MOVE_PLAYLIST_ITEM:
      await playlistHandler.movePlaylistItem(app, ws, msg.data as Parameters<typeof playlistHandler.movePlaylistItem>[2]);
      break;
    case Commands.REMOVE_PLAYLIST_ITEM:
      await playlistHandler.removePlaylistItem(app, ws, msg.data);
      break;
    case Commands.SEARCH:
      await app.search(msg.data, ws);
      break;
    case Commands.RADIO_CHECK: {
      // Whether a station Browse found can play here: what /api/stream would give (kept a while).
      // The reply names the link exactly as it came, which the panel matches its offer by.
      const radioData = msg.data as { link?: unknown } | null | undefined;
      const link = String(radioData && radioData.link || '');
      if (link.length > 1000) {
        app.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That station's link is too long." });
        break;
      }
      const kind = MediaSources.detect(link);
      // Every check gets an answer, so the panel's offer doesn't wait on one that never comes.
      if (!kind || kind.type !== 'radio') {
        app.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: "That isn't a radio station's link." });
        break;
      }
      radio.streamFor(link).then(
        () => app.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: true }),
        e => app.send(ws, Commands.RADIO_CHECK_RESULT, { link, ok: false, error: String(e && (e as Error).message || "Couldn't reach that radio station.") }));
      break;
    }
    case Commands.PASTE_CODE_REQUEST:
      app.pasteCodes.issue(ws);
      break;
    case Commands.FROM_PLAYLIST:
      await playlistHandler.fromPlaylist(app, ws, msg.data);
      break;
    case Commands.LIST_PREVIEW:
      await playlistHandler.previewList(app, ws, msg.data);
      break;
    case Commands.SAVE_LIST:
      await playlistHandler.saveList(app, ws, msg.data);
      break;
    case Commands.REMOVE_LIST:
      await playlistHandler.removeList(app, ws, msg.data);
      break;
    case Commands.CLEAR_PLAYLIST:
      await playlistHandler.clearPlaylist(app, ws, msg.skipUpdate);
      break;
    case Commands.SHUFFLE_PLAYLIST:
      await playlistHandler.shufflePlaylist(app, ws);
      break;
    case Commands.USER_VIDEO_PLAYER:
      ws.is_video_player = true;
      app.setUserVideoPlayer(msg.data, ws);
      break;
    case Commands.STOP:
      await hostHandler.stop(app, ws);
      break;
    case Commands.AUTO_SYNC:
      app.setAutoSync(msg.data, ws);
      break;
    case Commands.REQUEST_SYNC:
      app.syncWsTime(ws, ws.i, msg.data as SyncTimeRequestData | undefined);
      break;
    case Commands.CLICK_BROWSER:
      app.sendBrowserClick(msg.data, ws);
      break;
    case Commands.TOGGLE_VOTE:
      await hostHandler.toggleVote(app, ws);
      break;
    case Commands.SET_REPEAT:
      await hostHandler.setRepeat(app, ws, msg.data);
      break;
    case Commands.DOWN_VOTE:
      await playlistHandler.setVote(app, ws, msg.data, true);
      break;
    case Commands.UP_VOTE:
      await playlistHandler.setVote(app, ws, msg.data, false);
      break;
    case Commands.ADD_TO_PLAYERS:
      await karaokeHandler.addToPlayers(app, ws, msg.data);
      break;
    case Commands.REMOVE_FROM_PLAYERS:
      await karaokeHandler.removeFromPlayers(app, ws, msg.data);
      break;
    case Commands.ADD_AND_PLAY:
      await playlistHandler.addAndPlay(app, ws, msg.data);
      break;
    case Commands.ADD_AND_PLAY_NEXT:
      await playlistHandler.addAndPlayNext(app, ws, msg.data);
      break;
    case Commands.MOVE_SINGER:
      await karaokeHandler.moveSinger(app, ws, msg.data as Parameters<typeof karaokeHandler.moveSinger>[2]);
      break;
    case Commands.APPROVE_SINGER:
      await karaokeHandler.approveSinger(app, ws, msg.data);
      break;
    case Commands.APPROVE_VIDEO:
      await playlistHandler.approveVideo(app, ws, msg.data);
      break;
    case Commands.REJECT_VIDEO:
      await playlistHandler.rejectVideo(app, ws, msg.data);
      break;
    case Commands.PLAY_KARAOKE_TRACK:
      await karaokeHandler.playKaraokeTrack(app, ws, msg.data);
      break;
    case Commands.RESTART_SONG:
      await karaokeHandler.restartSong(app, ws);
      break;
    case Commands.SET_LYRICS:
      await app.setLyrics(ws, msg.data);
      break;
    case Commands.TOGGLE_AUTO_ADVANCE:
      await karaokeHandler.toggleAutoAdvance(app, ws);
      break;
    case Commands.AUTO_SYNC_STATE_CHANGED:
      // This message comes from the player when it disables auto-sync internally.
      // We need to broadcast this to the user's UI(s).
      const playerInstance = app.videoPlayers[ws.i];
      if (playerInstance) {
        playerInstance.sockets.forEach(socket => {
          // Send only to the same user's in-world socket (for the playlist panel)
          if (socket.u!.id === ws.u!.id && socket.type === 'space') {
            app.send(socket, Commands.AUTO_SYNC_STATE_CHANGED, msg.data);
          }
        });
      }
      break;
    case Commands.HOST_SKIP_BACK:
      await hostHandler.hostSkip(app, ws, false);
      break;
    case Commands.HOST_SKIP_FORWARD:
      await hostHandler.hostSkip(app, ws, true);
      break;
    case Commands.LOCAL_SKIP_BACK:
      app.localSkip(ws, false);
      break;
    case Commands.LOCAL_SKIP_FORWARD:
      app.localSkip(ws, true);
      break;
    case Commands.SET_INSTANCE_MODE:
      await app.requestInstanceMode(ws, msg);
      break;
    case Commands.VIDEO_UNAVAILABLE:
      await app.handleVideoUnavailable(msg.data, ws);
      break;
    case Commands.REPLACE_VIDEO:
      await app.handleReplaceVideo(msg.data, ws);
      break;
    case Commands.MEDIA_DURATION:
      await app.setMediaDuration(ws, msg.data);
      break;
    case Commands.LIVE_POSITION:
      await app.setLivePosition(ws, msg.data);
      break;
    case Commands.TRACK_READY:
      app.trackReady(ws, msg.data);
      break;
  }
}
