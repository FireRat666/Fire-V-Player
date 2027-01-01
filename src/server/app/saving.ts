// Saving rooms to the database, and forgetting the ones long unused.

import { roomForLog, errorForLog, Op, models } from './deps.js';
import type { RoomVideoItem, RoomPlayerState, LeanVideoItem, SavedPlayerData, PlayerStateModelLike } from './types.js';
import { ROOM_KEEP_DAYS, ROOM_KEEP_MS } from './settings.js';
import { App } from './app-class.js';

/**
 * Executes the actual database write for an instance's state.
 * Compresses the playlist and user data into a lean format for efficient storage.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @returns {Promise<boolean>} Whether the state was saved.
 * @private
 */
export function _performSave(app: App, instanceId: string): Promise<boolean> {
  if (!app.dbConnected) return Promise.resolve(false);
  const player = app.videoPlayers[instanceId];
  if (!player) return Promise.resolve(false);

  // Clear the timeout handle since we are now executing the save
  player.saveStateTimeout = null;
  // One room's saves run one after another, each reading the room as it is when it runs, so an
  // earlier one (the room as the last one left) can't finish after, and write over, a later one.
  const run = (): Promise<boolean> => app._writeState(instanceId, player);
  const save = (player.saving || Promise.resolve()).then(run, run);
  player.saving = save;
  return save;
}

/** The database write of _performSave, for one room at a time. @private */
export async function _writeState(app: App, instanceId: string, player: RoomPlayerState): Promise<boolean> {
  if (!app.dbConnected) return false;

  // This logic is now inside _performSave to be debounced.
  try {
    // Build a map of all unique users to avoid storing redundant names.
    const userMap: Record<string, string | undefined> = {};
    if (player.host) {
      userMap[player.host.id!] = player.host.name;
    }

    // Create a lean version of the playlist for storage.
    const lean = (list: RoomVideoItem[] | undefined): LeanVideoItem[] => (list || []).map(video => {
      if (video.user && video.user.id) {
        userMap[video.user.id] = video.user.name;
      }
      return {
        title: video.title,
        duration: video.duration,
        link: video.link,
        userId: video.user ? (video.user.id ?? null) : null,
        // A live video, and where its stream's position 0 was (see setLivePosition), so the
        // room's saved time still means the same point in it.
        ...(video.lyrics ? { lyrics: video.lyrics } : {}),
        ...(video.live ? { live: true as const } : {}),
        ...(video.live && video.liveStart ? { liveStart: video.liveStart } : {})
      };
    });
    const leanPlaylist = lean(player.playlist);
    // The playlist kept aside while the room is in karaoke mode (see setInstanceMode).
    const savedPlaylist = player.savedPlaylist
      ? { playlist: lean(player.savedPlaylist.playlist), currentTrack: player.savedPlaylist.currentTrack }
      : null;

    const stateToSave: SavedPlayerData = {
      playlist: leanPlaylist,
      userMap: userMap,
      singers: player.singers,
      currentTrack: player.currentTrack,
      lastStartTime: player.lastStartTime,
      currentTime: player.currentTime || 0, // where a paused track is held
      locked: player.locked,
      canTakeOver: player.canTakeOver,
      canVote: player.canVote,
      hostId: player.host ? (player.host.id ?? null) : null,
      autoAdvance: player.autoAdvance,
      isKaraoke: player.isKaraoke,
      savedPlaylist: savedPlaylist,
      paused: player.paused,
      lists: player.lists || [],
      ...(player.listVideos && Object.keys(player.listVideos).length ? { listVideos: player.listVideos } : {}),
      ...(player.repeat ? { repeat: true } : {}),
      waiting: (player.waiting || []).slice(0, 30), // videos waiting for the host (playlist mode)
      // The last time someone was in the room, and the snippet's playlist-reset-after, so the
      // room can go back to the snippet's playlist when it's next loaded (see createVideoPlayer).
      lastSeen: player.sockets && player.sockets.length ? Date.now() : (player.emptySince || Date.now()),
      // Whether lastSeen is only when someone was last seen here, not when the last one left: a
      // save while the room is full, if the server stopped before anyone left (see createVideoPlayer).
      lastSeenOccupied: !!(player.sockets && player.sockets.length),
      resetAfterMs: player.resetAfterMs || null,
      ...(player.clearedFor && player.clearedFor.size ? { clearedIds: [...player.clearedFor] } : {})
    };

    // Use Sequelize's "upsert" method to insert or update the record.
    await (models.PlayerState as PlayerStateModelLike).upsert({
      instanceId: instanceId,
      playerData: stateToSave
    });
    // The model has no timestamps (an older database being moved may lack the column, see
    // db.js), so an update never changed "updatedAt" and cleanupInactiveInstances forgot a room
    // a week after it was made, however much it was used. It's the time of the last save now.
    // The state is saved even if this fails.
    try {
      await models.sequelize!.query('UPDATE "player_state" SET "updatedAt" = NOW() WHERE "instance_id" = :id',
        { replacements: { id: instanceId } });
    } catch (err) {
      console.warn(`Couldn't note when instance ${roomForLog(instanceId)} was saved:`, (err as Error).message);
    }
    console.log(`[DEBOUNCED SAVE] Persisted state for instance ${roomForLog(instanceId)}.`);
    return true;
  } catch (err) {
    console.error(`Error saving state for instance ${roomForLog(instanceId)}:`, errorForLog(err));
    return false;
  }
}

/**
 * Debounces saving player state to the database (1.5s delay).
 *
 * @param {string} instanceId - Room/instance identifier.
 * @returns {Promise<void>}
 */
export async function savePlayerState(app: App, instanceId: string): Promise<void> {
  const player = app.videoPlayers[instanceId];
  // Something was added since the playlist was cleared: that's over (every change is saved).
  if (player && player.playlist && player.playlist.length) player.clearedFor = null;
  if (!app.dbConnected) return;
  if (!player) return;

  // If there's a pending save, clear it. We'll schedule a new one.
  if (player.saveStateTimeout) {
    clearTimeout(player.saveStateTimeout);
  }

  // Schedule the actual database write to happen after a short delay.
  // A shorter delay of 1.5 seconds provides a better balance between
  // responsiveness and reducing database load.
  const DEBOUNCE_DELAY_MS = 1500;
  player.saveStateTimeout = setTimeout(() => {
    app._performSave(instanceId);
  }, DEBOUNCE_DELAY_MS);
}

/**
 * Deletes database records for instances that have been inactive for more than ROOM_KEEP_DAYS.
 *
 * @returns {Promise<void>}
 */
export async function cleanupInactiveInstances(app: App): Promise<void> {
  if (!app.dbConnected) return;
  const cleanupThreshold = `${ROOM_KEEP_DAYS} days`; // The inactivity period before an instance is purged.
  console.log(`Running cleanup for instances inactive for more than ${cleanupThreshold}...`);
  const sevenDaysAgo = new Date(Date.now() - ROOM_KEEP_MS);
  try {
    const result = await (models.PlayerState as PlayerStateModelLike).destroy({
      where: { updatedAt: { [Op.lt]: sevenDaysAgo } }
    });
    if (result > 0) {
      console.log(`Database cleanup: Removed ${result} inactive instance(s).`);
    } else {
      console.log('Database cleanup: No inactive instances to remove.');
    }
  } catch (err) {
    console.error('Error during database cleanup of inactive instances:', err);
  }
}
