// Who is the host, and who may control the player.

import { Commands, roomForLog } from './deps.js';
import type {
  HostSocket,
  HostAppLike,
  KaraokeApprovalModule,
  PlaylistApprovalModule,
  ControlSettingData
} from './types.js';

/**
 * Toggles the locked status of the player instance, restricting non-host controls.
 * Broadcasts the lock state change to all clients in the instance.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the action.
 * @param {boolean} locked - The new locked state.
 * @returns {Promise<void>}
 */
export async function toggleLock(app: HostAppLike, ws: HostSocket, locked: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    player.locked = locked as boolean;
    // Unlocked, anyone can add, so songs waiting for approval go ahead.
    if (!player.locked) {
      (require('../karaokeHandler.js') as KaraokeApprovalModule).approveAll(app, ws.i);
      (require('../playlistHandler.js') as PlaylistApprovalModule).approveAllVideos(app, ws.i);
    }
    // Instead of sending the whole state, broadcast a small, specific message.
    player.sockets.forEach(socket => {
      app.send(socket, Commands.LOCK_STATE_CHANGED, { locked: player.locked });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Enables or disables the ability for other users to take over host privileges.
 * Host must be connected to the 3D space to disable takeover.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the action.
 * @param {boolean} canTakeOver - Whether non-hosts are permitted to assume host role.
 * @returns {Promise<void>}
 */
export async function toggleCanTakeOver(app: HostAppLike, ws: HostSocket, canTakeOver: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;

    // To prevent a stuck state, only a host who is "present" in the 3D space
    // can disable the takeover functionality. A host can always enable it.
    if (canTakeOver === false && !player.hostConnected) {
      app.send(ws, Commands.ERROR, { message: "You must be in the 3D space to disable takeover." });
      return;
    }

    player.canTakeOver = canTakeOver as boolean;
    player.sockets.forEach(socket => {
      app.send(socket, Commands.CAN_TAKE_OVER_STATE_CHANGED, { canTakeOver: player.canTakeOver });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Sets the lock and Take Over together (the panel's "who controls the player" choice), so one
 * can't change without the other: both are checked first, then both are set and saved, and
 * everyone is told what they are now.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the change.
 * @param {{locked: boolean, canTakeOver: boolean}} data - The two settings wanted.
 * @returns {Promise<void>}
 */
export async function setControl(app: HostAppLike, ws: HostSocket, data: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    const control = data as ControlSettingData | null | undefined;
    if (!control || typeof control.locked !== 'boolean' || typeof control.canTakeOver !== 'boolean') {
      app.send(ws, Commands.ERROR, { message: "That isn't a control setting." });
      return;
    }
    // As for toggleCanTakeOver: only a host who is in the space can turn Take Over off.
    if (player.canTakeOver && !control.canTakeOver && !player.hostConnected) {
      app.send(ws, Commands.ERROR, { message: "You must be in the 3D space to disable takeover." });
      return;
    }
    const unlocking = !!player.locked && !control.locked;
    player.locked = control.locked;
    player.canTakeOver = control.canTakeOver;
    // Unlocked, anyone can add, so songs and videos waiting for approval go ahead (as toggleLock).
    if (unlocking) {
      (require('../karaokeHandler.js') as KaraokeApprovalModule).approveAll(app, ws.i);
      (require('../playlistHandler.js') as PlaylistApprovalModule).approveAllVideos(app, ws.i);
    }
    player.sockets.forEach(socket => {
      app.send(socket, Commands.LOCK_STATE_CHANGED, { locked: player.locked });
      app.send(socket, Commands.CAN_TAKE_OVER_STATE_CHANGED, { canTakeOver: player.canTakeOver });
    });
    await app.savePlayerState(ws.i);
  });
}

/**
 * Transfers host permissions to the requesting user if takeover is permitted.
 * Updates host state, resets any active takeover grace timeout, and alerts clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting to take over host role.
 * @returns {Promise<void>}
 */
export async function takeOver(app: HostAppLike, ws: HostSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  // Anyone can take over from a blacklisted host.
  const hostBlocked = !!(player && player.host && app.blacklist && app.blacklist.has(player.host.id));
  if (player && (player.canTakeOver || hostBlocked)) {
    const oldHostName = player.host ? player.host.name : 'nobody';
    player.host = ws.u;

    if (player.takeoverTimeout) {
      clearTimeout(player.takeoverTimeout);
      player.takeoverTimeout = null;
    }

    const newHostHasSpaceConnection = player.sockets.some(
      s => s.u && s.u.id === player.host!.id && s.type === "space"
    );

    player.canTakeOver = true;
    player.hostConnected = newHostHasSpaceConnection;

    console.log(`User ${ws.u!.name} took over from ${oldHostName}. New host has space connection: ${player.hostConnected}. Can Take Over is now: ${player.canTakeOver}`);

    app.updateClients(ws.i, 'host-changed');
    await app.savePlayerState(ws.i);
  } else {
    app.send(ws, Commands.ERROR);
  }
}

/**
 * A space admin takes control, even when the player is locked or take over is off.
 *
 * Only a space admin can write the protected space state key the in-world player watches
 * (fire-v-player-admin, see Core.adminTakeOver), and only the player of the person it names sends
 * this. The server can't check who is a space admin, so like every other identity here it trusts
 * the player that sends it.
 *
 * While they're in the space nobody else can take over (Take Over is turned off). When they leave,
 * the usual rule applies: 42 seconds later anyone can take over again (see App.handleClose).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - The admin's in-world socket.
 * @returns {Promise<void>}
 */
export async function adminTakeOver(app: HostAppLike, ws: HostSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  // Only from the in-world player, which is the one that saw the space admin's write.
  if (!player || !ws.u || !ws.u.id || ws.type !== 'space') return;
  const oldHostName = player.host ? player.host.name : 'nobody';
  player.host = ws.u;
  if (player.takeoverTimeout) {
    clearTimeout(player.takeoverTimeout);
    player.takeoverTimeout = null;
  }
  player.hostConnected = player.sockets.some(s => s.u && s.u.id === ws.u!.id && s.type === 'space');
  // Only a host who is in the space can keep others out (as for toggleCanTakeOver).
  player.canTakeOver = !player.hostConnected;
  console.log(`[ADMIN] Space admin ${ws.u.name} (${ws.u.id}) took control from ${oldHostName} in ${roomForLog(ws.i)}. Locked: ${player.locked}, Can Take Over: ${player.canTakeOver}`);
  app.updateClients(ws.i, 'host-changed');
  await app.savePlayerState(ws.i);
}

/**
 * Toggles whether voting mode is active for the current room instance.
 * When enabled, resets existing votes and notifies clients.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting vote toggle.
 * @returns {Promise<void>}
 */
export async function toggleVote(app: HostAppLike, ws: HostSocket): Promise<void> {
  if (app.videoPlayers[ws.i]) {
    app.onlyIfHost(ws, async () => {
      const player = app.videoPlayers[ws.i]!;
      player.canVote = !player.canVote;
      // When turning voting on, clear all existing votes to start fresh.
      // Also, broadcast a playlist update to ensure clients' UIs reflect the cleared votes.
      if (player.canVote) {
        player.votes = [];
        app.updateVotes(ws.i); // This resets the vote counts on the video objects to 0.
        player.sockets.forEach(socket => {
          app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
        });
      }
      player.sockets.forEach(socket => {
        app.send(socket, Commands.VOTING_STATE_CHANGED, { canVote: player.canVote });
      });
      await app.savePlayerState(ws.i);
    });
  }
}

/**
 * Turns repeating the playing video on or off (playlist mode): when it ends it starts again,
 * instead of the next one (see the ticker). The host can still skip to another video, which then
 * repeats. Clearing or replacing the playlist turns it off (see resetPlaylist).
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting the change.
 * @param {boolean} repeat - Whether the playing video repeats.
 * @returns {Promise<void>}
 */
export async function setRepeat(app: HostAppLike, ws: HostSocket, repeat: unknown): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i]!;
    player.repeat = repeat === true;
    player.sockets.forEach(socket => {
      app.send(socket, Commands.REPEAT_CHANGED, { repeat: player.repeat });
    });
    await app.savePlayerState(ws.i);
  });
}
