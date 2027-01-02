// Taking the player away: its timers, connection, screens and objects in the world.

import { markPlayerDestroyed } from '../shared';
import * as screenMod from './screen';
import { Core } from './core';

export function destroy(core: Core): void {
  // To Use : window.cleanupVideoPlayer();
  console.log('Cleaning up Fire-V-Player instance...');
  // Builds still running (buttons, screen, hand controls) stop when they see this.
  core.destroyed = true;
  markPlayerDestroyed();
  Core.volumeShare().cores.delete(core);
  clearInterval(core.audioTimer);
  clearTimeout(core.handRejoinTimer);
  clearTimeout(core.headRejoinTimer);
  if (core.blockedTimer) clearInterval(core.blockedTimer);
  clearInterval(core.secondScreenTimer);
  core.blockedTimer = null;
  if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
  core.adminWriteTimer = null;
  if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
  core.modeWriteTimer = null;
  core.removeJoinLeaveButton();
  core.previewVideo = null;

  if (core.playlistPanel) {
    core.playlistPanel.destroy();
    core.playlistPanel = null;
  }

  clearInterval(core.heartbeatTimer);
  clearTimeout(core.silenceTimer);
  clearTimeout(core.reconnectTimer);
  if (core.ws) {
    core.ws.onclose = null; // prevent reconnection logic
    core.ws.close();
    console.log('WebSocket disconnected.');
  }

  core.createdElements.forEach(element => {
    if (element.parentNode) {
      element.parentNode.removeChild(element as Node);
    }
  });
  core.createdElements = [];
  console.log('Removed created DOM elements.');

  if (core.nativeScreen) {
    core.nativeScreen.destroy();
    core.nativeScreen = null;
  }
  if (core.tubiLookup) {
    core.tubiLookup.destroy();
    core.tubiLookup = null;
  }
  if (core.ytResolver) {
    core.ytResolver.destroy();
    core.ytResolver = null;
  }
  core.screenReady = false;

  // The world's objects: the screen, buttons, hand controls and anything else made here.
  core.removeBrowser();
  screenMod.dropSpareBrowser(core);
  core.releaseSecondScreens(); // black, and findable by the next player
  // The space page goes back to how it was (Altspace's space-page screen).
  core.releaseSpaceSurface();
  core.removeHandControls();
  core.worldObjects.slice().forEach(go => core.destroyObject(go));
  core.worldObjects = [];
  const scene = core.banterScene();
  if (scene && typeof scene.Off === 'function') {
    if (core.onPoseUpdate) scene.Off('pose-update', core.onPoseUpdate);
    if (core.onHeadPose) scene.Off('pose-update', core.onHeadPose);
    if (core.onHandUserLeft) scene.Off('user-left', core.onHandUserLeft);
    if (core.onHandUserJoined) scene.Off('user-joined', core.onHandUserJoined);
    if (core.onHeadUserLeft) scene.Off('user-left', core.onHeadUserLeft);
    if (core.onHeadUserJoined) scene.Off('user-joined', core.onHeadUserJoined);
    if (core.onSpaceStateChanged) scene.Off('space-state-changed', core.onSpaceStateChanged);
    if (core.onSpaceStateError) scene.Off('space-state-error', core.onSpaceStateError);
  }
  core.onSpaceStateChanged = core.onSpaceStateError = null;
  core.onPoseUpdate =
    core.onHeadPose =
    core.onHandUserLeft =
    core.onHandUserJoined =
    core.onHeadUserLeft =
    core.onHeadUserJoined =
      null;
  core.watchingHandUser = false;
  console.log("Removed the world's objects.");

  // Remove any global references to this instance
  core.browser = null;
  core.playlistContainer = null;
  core.playlistButtonHolder = null;
  core.playlistButtonText = null;
  core.muteButton = core.playPauseButton = null;
  core.extraButtonRows = null;
  core.ws = null;
  if (window.playlistPlayerInstance) {
    window.playlistPlayerInstance = null;
  }
  if (window.karaokePlayerInstance) {
    window.karaokePlayerInstance = null;
  }
  // Nullify the other global instances to allow for complete garbage collection.
  if (window.playerInstance) {
    window.playerInstance = null;
  }
  window.videoPlayerCore = null;

  // Remove event listeners from the window, if any were added directly.
  // This is a general cleanup step.
  window.onYouTubeIframeAPIReady = null;
  // You might have other global event listeners. Add them here as needed.

  console.log('Clean up complete.');
}
