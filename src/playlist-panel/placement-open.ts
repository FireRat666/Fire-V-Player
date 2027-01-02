// Opening and closing the panel.

import { currentStart, refresh, stopPreview } from './actions';
import { closeBrowse, closeDonate } from './browse';
import { build, resetScroll } from './build-views';
import { endPanelDrag } from './drag';
import { showLog } from './logs-qr';
import { updateTime } from './render';
import { hideTip } from './tips';
import type { PanelState } from './types';
import { setKinematic, stopDrift } from './placement-handle';
import { frontPose, lookedAway, singerPose } from './placement-spots';
import { moveTo, place, setLocal, followPlayer } from './placement-move';

// ---------------------------------------------------------------- show / hide

/**
 * Toggles the visibility of the in-world playlist panel or positions it.
 */
export async function toggle(panel: PanelState, where?: string): Promise<void> {
  if (!panel.built && !panel.failed) console.log('[PlaylistPanel] Still building, will open when ready.');
  await build(panel);
  if (panel.destroyed) return;
  if (panel.failed) {
    if (typeof panel.core.playlistUnavailable === 'function') {
      panel.core.playlistUnavailable('failed');
    } else {
      console.warn('[PlaylistPanel] Cannot open the playlist panel: the panel failed to build.');
    }
    return;
  }
  // Refresh the head pose before checking frontPose / lookedAway so opening in front works even
  // before WatchTransform or pose-update has fired (standing still), and turning away uses the live pose.
  let fresh = false;
  if (where === 'front' && !(panel.places && panel.places[where])) {
    await panel.core.freshHeadPose();
    if (panel.destroyed) return;
    fresh = true;
  } else if (where === 'singer') {
    await panel.core.freshHeadPose(); // which side of the button the player is on (see singerPose)
    if (panel.destroyed) return;
  }
  let want = 'home';
  if (where && panel.places && panel.places[where]) want = where;
  else if (where === 'front' && frontPose(panel, true)) want = 'front';
  else if (where === 'singer' && singerPose(panel)) want = 'singer';
  // A drag's writes on their way first: whether the panel moved decides it (see dragTick).
  if (panel.dragWrites) await Promise.resolve(panel.dragWrites).catch(() => {});
  if (panel.destroyed) return;
  if (panel.visible && panel.placement === want && want !== 'front') return close(panel);
  // In front, a press while it's open in front closes it only when the player hasn't turned
  // away from it; otherwise it comes round to where they're looking.
  if (panel.visible && want === 'front' && panel.placement === 'front' && !lookedAway(panel)) return close(panel);
  await place(panel, want, true, fresh);
  if (!panel.visible) await open(panel);
}

/**
 * Reveals the panel, triggers render, and starts the playback ticker timer.
 */
export async function open(panel: PanelState, keepView?: boolean): Promise<void> {
  if (panel.destroyed) return;
  panel.visible = true;
  showContents(panel, true);
  followPlayer(panel);
  refresh(panel, false);
  // Opens on the main page's playlist, where the Search tab is plain to see, not on Settings,
  // Info or a tab left open last time. Not a panel built again on the same view (a mode change),
  // nor Search that something opened while the panel was closed (a link from the phone).
  if (!keepView) {
    panel.view = 'main';
    if (panel.tab !== 'playlist' && !panel.searchWhileClosed) {
      panel.tab = 'playlist';
      resetScroll(panel);
    }
  }
  panel.searchWhileClosed = false;
  // Start at the current track.
  const player = panel.core.player;
  if (panel.tab === 'playlist' && !panel.karaoke && player && typeof player.currentTrack === 'number') {
    panel.page = currentStart(panel);
    resetScroll(panel); // also back to the top if it was scrolled before closing
  }
  panel.render();
  // Opened on Info: its log has moved on while the panel was hidden (showLogSoon waits then).
  if (panel.view === 'info') showLog(panel);
  // Closed, or just built (as after a mode change): it needs a place first.
  if (panel.moverHidden && panel.places && panel.placement && panel.places[panel.placement]) await place(panel, panel.placement, false);
  if (panel.moverHidden && panel.placement === 'front') await place(panel, 'front', false);
  if (panel.moverHidden && panel.placement === 'singer') await place(panel, 'singer', false);
  if (panel.moverHidden) await place(panel, 'home', false); // also when the head isn't known
  await moveTo(panel, panel.shownPos);
  if (panel.tickTimer !== null) clearInterval(panel.tickTimer);
  panel.tickTimer = setInterval(() => updateTime(panel), 1000);
}

/**
 * Hides the panel, releases active grab holds, and stops the ticker timer.
 */
export async function close(panel: PanelState): Promise<void> {
  stopPreview(panel, true);
  // The Browse window closes with the panel: on Quest its sound isn't placed, so it would carry on.
  if (panel.siteBrowser || panel.browseOpening) closeBrowse(panel);
  // So does the donate window, and one still opening is let go (toggleDonate then neither shows
  // it nor opens the page outside).
  if (panel.donateWindow || panel.donateOpening) closeDonate(panel);
  endPanelDrag(panel);
  if (panel.held && panel.mover && typeof panel.mover.ReleaseGrab === 'function') {
    try {
      await panel.mover.ReleaseGrab();
    } catch (e) {}
  }
  panel.held = false;
  setKinematic(panel, true);
  panel.visible = false;
  hideTip(panel);
  followPlayer(panel);
  if (panel.tickTimer !== null) clearInterval(panel.tickTimer);
  panel.tickTimer = null;
  await moveTo(panel, panel.hiddenPos);
  // The handle goes too; opening always places it again first. After a drag's writes still on
  // their way, so none lands after it and brings it back.
  if (panel.dragWrites) await panel.dragWrites.catch(() => {});
  if (panel.mover) {
    await setLocal(panel, panel.mover, new BS.Vector3(0, -1000, 0), null);
    panel.moverHidden = true;
    stopDrift(panel);
  }
  if (!panel.visible) showContents(panel, false); // not opened again meanwhile
}

/**
 * Shows or hides everything in the panel and its drag bar. Out of sight isn't enough on its own:
 * Unity's UI Toolkit still lays out and draws a panel nobody can see. With its contents hidden
 * there's nothing to do, and they come straight back. The panel is never shrunk to nothing or
 * switched off instead: the SDK drops a panel whose scale is 0, and one switched off loses its contents.
 */
export function showContents(panel: PanelState, on: boolean): void {
  try {
    panel.display(panel.themeRoot, on);
    panel.display(panel.dragBar, on);
  } catch (e) {
    console.warn(`[PlaylistPanel] Could not ${on ? 'show' : 'hide'} the panel's contents:`, e);
  }
}
