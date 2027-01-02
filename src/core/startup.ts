// Starting the player in a world or on a page: its settings, its viewer and its room.

import { markPlayerStarting } from '../shared';
import { Core } from './core';

interface CancelledError extends Error {
  cancelled?: boolean;
}

export async function init(core: Core): Promise<void> {
  markPlayerStarting(false);
  // For setVolumeScale. Here, not when it's made: core.js loaded twice (an old copy, then a fresh
  // one, see base-player.js) makes two, and only the one used is started.
  Core.volumeShare().cores.add(core);
  core.checkBuildMarks();
  await core.setupToastify();
  // Check the URL for the 'mode' parameter to determine behavior (e.g., skip times).
  core.isKaraoke = core.urlParams.get('mode') === 'karaoke';
  core.imIn = false;
  // The button icons' defaults, each of which a snippet attribute can replace: Material icons on
  // a disc, in the UI Kit's colours (assets/world-icons). The earlier dotted pictures are still
  // there (assets/*.png, such as https://firer.at/files/fvp/VolUp.png) for a snippet that sets them.
  core.setOrDefault('data-playlist-icon-url', core.assetUrl('world-icons/Playlist.png'));
  core.setOrDefault('data-vol-up-icon-url', core.assetUrl('world-icons/VolUp.png'));
  core.setOrDefault('data-vol-down-icon-url', core.assetUrl('world-icons/VolDown.png'));
  core.setOrDefault('data-mute-icon-url', core.assetUrl('world-icons/Mute.png'));
  core.setOrDefault('data-controls-show-icon-url', core.assetUrl('world-icons/ControlsShow.png'));
  core.setOrDefault('data-controls-hide-icon-url', core.assetUrl('world-icons/ControlsHide.png'));
  core.setOrDefault('data-skip-forward-icon-url', core.assetUrl('world-icons/Forward.png'));
  core.setOrDefault('data-skip-backward-icon-url', core.assetUrl('world-icons/Backwards.png'));
  core.setOrDefault('data-reload-icon-url', core.assetUrl('world-icons/Reload.png'));
  core.setOrDefault('data-unmute-icon-url', core.assetUrl('world-icons/Unmute.png'));
  core.setOrDefault('data-play-icon-url', core.assetUrl('world-icons/Play.png'));
  core.setOrDefault('data-pause-icon-url', core.assetUrl('world-icons/Pause.png'));

  if (core.params.announce === 'true') {
    // this.setupSayNamesScript();
  }
  if (window.isBanter) {
    // Populate window.user from the scene's localUser identity.
    // This is the reliable source after unity-loaded, whereas window.user
    // may not be populated yet by the SDK on all platforms (e.g. Quest 3).
    try {
      const banterScene = core.banterScene();
      if (banterScene && banterScene.localUser) {
        window.user = {
          id: banterScene.localUser.uid,
          name: banterScene.localUser.name || 'User'
        };
      }
    } catch (e) {
      console.warn('[Core] Could not get user from the scene:', e);
    }
    // Before anything uses the room: a private (or event) instance has a room of its own.
    await core.joinInstanceRoom();
    // Cleaned up while waiting for the room: the player's start stops too (no websocket after it).
    if (core.destroyed) {
      const e: CancelledError = new Error('The player was removed while it was starting.');
      e.cancelled = true;
      throw e;
    }

    core.setupSpatial();
    core.trackHead();
    core.setupHeadMarker().catch(e => console.warn('[Core] Could not follow the head:', e));
    // By the time this runs, window.user is already set by the entry-point script
    // (playlist.js / karaoke.js) which waited for bs-loaded + unity-loaded before
    // loading anything. No further waiting is needed here.
    if (core.params['hand-controls'] === 'true') {
      core.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
    }
  } else {
    try {
      if (!window.user) {
        if (core.urlParams.has('user')) {
          const userStr = (core.urlParams.get('user') || '').split('-_-');
          window.user = {
            id: userStr[0],
            name: decodeURIComponent(userStr[1])
          };
        } else {
          core.generateGuestUser();
        }
      }
    } catch {
      core.generateGuestUser();
    }
  }
}
