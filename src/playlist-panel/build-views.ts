// Panel construction (GameObjects, header, now playing, search, info, settings/More, rows), row growth, progress seeking and teardown.

import { closeDonate } from './browse';
import { ACCENTS } from './constants';
import { buildDragBar, endPanelDrag } from './drag';
import { div, label } from './elements';
import { warnMixedFiles } from './logs-qr';
import { addGrabHandle, showContents } from './placement';
import { hideTip } from './tips';
import type { PanelState } from './types';
import { checkAlive } from './build-common';
import type { RowBuilder } from './build-common';
import { buildObjects } from './build-objects';
import { buildHeader } from './build-header';
import { buildNowPlaying } from './build-now-playing';
import { buildPrompts } from './build-prompts';
import { buildSearch, buildPhoneCard, buildSearchTools } from './build-search';
import { growRows, buildTabs, buildList } from './build-list';
import { buildInfo } from './build-info';
import { buildKitMore } from './build-settings';

export { checkAlive } from './build-common';
export { addProgressSeek } from './build-now-playing';
export { buildPageNav, makeRow, setRowLines, growRows, resetScroll } from './build-list';
export { buildKitMore } from './build-settings';

/**
 * Triggers asynchronous construction of the in-world UI Toolkit panel if not already built.
 */
export function build(panel: PanelState): Promise<void> {
  if (!panel.buildPromise) {
    panel.buildPromise = buildInternal(panel).catch(e => {
      if (panel.destroyed) return;
      console.error('[PlaylistPanel] Failed to build the in-world playlist panel:', e);
      panel.failed = true;
    });
  }
  return panel.buildPromise;
}

/**
 * Internal implementation that instantiates GameObjects, mover handles, and UI hierarchies.
 */
export async function buildInternal(panel: PanelState): Promise<void> {
  await buildObjects(panel);

  const rootEl = await div(panel, undefined, {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(18, 18, 24, 0.96)',
    borderRadius: '24px',
    borderWidth: '3px',
    borderColor: '#555555',
    paddingLeft: '18px',
    paddingRight: '18px',
    paddingTop: '14px',
    paddingBottom: '14px'
  });
  // The kit's classes, and its accent class, for everything inside (see applyTheme).
  if (rootEl.AddClass) rootEl.AddClass('alt');
  panel.themeRoot = rootEl;
  const kitClass = (ACCENTS[panel.accent] || ACCENTS.teal).kit;
  if (kitClass && rootEl.AddClass) rootEl.AddClass(kitClass);
  const row: RowBuilder = (parent, styles) =>
    div(panel, parent, Object.assign({ display: 'flex', flexDirection: 'row', alignItems: 'center', flexShrink: 0 }, styles || {}));

  await buildHeader(panel, rootEl, row);
  await buildNowPlaying(panel, rootEl, row);
  await buildPrompts(panel, rootEl, row);

  // ---- Main view: playlist / search
  panel.mainView = await div(panel, rootEl, { display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, overflow: 'hidden' });

  await buildTabs(panel, row);
  await buildSearch(panel, row);
  await buildPhoneCard(panel, row);
  await buildSearchTools(panel, row);
  await buildList(panel);

  // ---- Lyrics view: the lyrics that fit the playing song, filled when it's first opened (see lyrics-list.ts).
  panel.lyricsView = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    overflow: 'hidden',
    marginTop: '6px'
  });

  await buildInfo(panel, rootEl, row);
  await buildKitMore(panel, rootEl, row);

  // Footer
  const footer = await row(rootEl, { marginTop: '4px' });
  panel.statusLabel = await label(panel, footer, '', {
    fontSize: '20px',
    color: '#ffcc66',
    flexGrow: 1,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });

  checkAlive(panel);
  try {
    await buildDragBar(panel);
  } catch (e) {
    if (panel.destroyed) throw e;
    console.warn('[PlaylistPanel] Could not make the drag bar:', e);
  }
  checkAlive(panel);
  try {
    await addGrabHandle(panel);
  } catch (e) {
    if (panel.destroyed) throw e;
    console.warn('[PlaylistPanel] Could not make the panel grabbable, so it stays where it opens:', e);
    panel.body = null;
  }
  checkAlive(panel);
  panel.built = true;
  if (!panel.visible) showContents(panel, false); // until it's opened
  panel.render();
  console.log('[PlaylistPanel] Ready.');
  growRows(panel);
  warnMixedFiles(panel);
}

// Removes the panel from the world and stops its timers and message listener.
// Safe to call while the panel is still building: the Unity objects are removed once it stops.
export function destroy(panel: PanelState): void {
  if (panel.destroyed) return;
  panel.destroyed = true;
  if (panel.i18n) panel.i18n.cancel(); // a language still loading doesn't change it after this
  panel.built = false;
  panel.visible = false;
  if (panel.core && panel.core.previewVideo && typeof panel.core.stopPreview === 'function') panel.core.stopPreview();
  if (panel.lyricsFeed) panel.lyricsFeed.stop();
  const timers = [
    panel.tickTimer,
    panel.renderTimer,
    panel.statusTimer,
    panel.searchTimer,
    panel.scrollTimer,
    panel.listExpiryTimer,
    panel.radioCheckTimer,
    panel.nudgeTimer
  ];
  hideTip(panel);
  timers.forEach(t => {
    if (t != null) {
      clearTimeout(t);
      clearInterval(t);
    }
  });
  panel.tickTimer =
    panel.renderTimer =
    panel.statusTimer =
    panel.searchTimer =
    panel.scrollTimer =
    panel.listExpiryTimer =
    panel.radioCheckTimer =
    panel.nudgeTimer =
      null;
  (panel.thumbTimers || []).forEach(t => clearTimeout(t));
  panel.thumbTimers = [];
  if (typeof panel.core.removeMessageListener === 'function') panel.core.removeMessageListener(panel.onMessageFn);
  if (panel.speechTimer) clearTimeout(panel.speechTimer);
  if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
  if (panel.siteBrowser) {
    panel.siteBrowser.destroy();
    panel.siteBrowser = null;
  }
  closeDonate(panel);
  if (panel.stopLogListen) {
    panel.stopLogListen();
    panel.stopLogListen = null;
  }
  // The drag's own objects aren't under the root: the screen for desktop and the hand markers.
  endPanelDrag(panel);
  for (const go of [panel.catchPlane, ...(panel.handMarkers || [])]) {
    try {
      if (go && typeof go.Destroy === 'function') go.Destroy();
    } catch (e) {}
  }
  panel.catchPlane = null;
  panel.handMarkers = [];
  panel.handPoses = {};
  panel.handGen = (panel.handGen || 0) + 1;
  if (panel.handRejoinTimer) clearTimeout(panel.handRejoinTimer);
  {
    const scene = panel.core.banterScene && panel.core.banterScene();
    try {
      if (scene && typeof scene.Off === 'function' && panel.onHandUserLeft) {
        scene.Off('user-left', panel.onHandUserLeft);
        if (panel.onHandUserJoined) scene.Off('user-joined', panel.onHandUserJoined);
      }
    } catch (e) {}
    panel.onHandUserLeft = panel.onHandUserJoined = null;
    try {
      if (scene && typeof scene.Off === 'function' && panel.onButtonPressed) {
        scene.Off('button-pressed', panel.onButtonPressed);
        if (panel.onButtonReleased) scene.Off('button-released', panel.onButtonReleased);
      }
    } catch (e) {}
    panel.onButtonPressed = panel.onButtonReleased = null;
  }
  if (panel.logTimer) clearTimeout(panel.logTimer);
  if (panel.onTranscription) {
    const scene = panel.core.banterScene();
    try {
      if (scene && typeof scene.Off === 'function') scene.Off('transcription', panel.onTranscription);
    } catch (e) {}
  }
  const removeObjects = (): void => {
    try {
      if (panel.root && typeof panel.root.Destroy === 'function') panel.root.Destroy();
    } catch (e) {
      console.warn('[PlaylistPanel] Could not remove the panel objects:', e);
    }
    panel.root = panel.mover = panel.panelObj = panel.ui = panel.body = null;
  };
  if (panel.buildPromise) panel.buildPromise.then(removeObjects, removeObjects);
  else removeObjects();
  console.log('[PlaylistPanel] Destroyed.');
}
