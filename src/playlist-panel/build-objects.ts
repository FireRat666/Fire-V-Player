// The panel's objects in the world, and where they go.

import { DRAG_BAR_H } from './constants';
import type { Vec3Tuple } from './external';
import { poseOf, qEuler, qRotate, toUnityEuler, toUnityPos, vec3, withTimeout } from './math';
import { fixedPlace } from './placement';
import type { PanelState } from './types';
import { checkAlive } from './build-common';

// The panel's objects in the world (its root, the mover people carry it by, the UI itself), its places, and its language.
export async function buildObjects(panel: PanelState): Promise<void> {
  const p = panel.core.params;
  const screenPos = vec3(p.position, [0, 0, 0]);
  const screenRot = vec3(p.rotation, [0, 0, 0]);
  const screenScale = vec3(p.scale, [1, 1, 1]);
  const panelScale = parseFloat(String(p['playlist-panel-scale'] || '')) || 1;
  // 1.4 m for every 1000 pixels, so a wider panel keeps the same size of text and buttons.
  const panelWidthM = (panel.panelWidthM = 1.4 * (panel.W / 1000) * panelScale);
  // Either a world position (and world rotation, default the screen's), or an offset from the
  // screen. The screen is 1 unit wide at scale 1, so the default offset is just past its right edge.
  const worldPos = vec3(p['playlist-panel-position'], null);
  const offset = worldPos || vec3(p['playlist-panel-offset'], [screenScale[0] * 0.5 + 0.1 + panelWidthM * 0.5, 0, 0.15]);
  const rot = vec3(p['playlist-panel-rotation'], worldPos ? screenRot : [0, -20, 0]);

  console.log('[PlaylistPanel] Building...');
  panel.root = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistRoot',
      localPosition: worldPos ? new BS.Vector3(0, 0, 0) : toUnityPos(screenPos),
      localEulerAngles: worldPos ? new BS.Vector3(0, 0, 0) : toUnityEuler(screenRot)
    }).Async(),
    15000,
    'Creating the panel root object'
  );
  checkAlive(panel);
  panel.rootLocal = poseOf(worldPos ? [0, 0, 0] : toUnityPos(screenPos), worldPos ? [0, 0, 0] : toUnityEuler(screenRot));

  const UIClass = BS.UI || BS.BanterUI;
  // root (the screen, or the world) > mover (the grab handle: a ball just under the
  // panel's bottom edge, which players pick up to carry it) > panel (the UI, above the ball).
  // Closing sends the mover and the panel out of sight; opening puts them back.
  const panelHeightM = (panelWidthM * panel.H) / panel.W;
  // The drag bar's middle, just under the panel's bottom edge, by its own half height at this
  // scale (the bar scales with the panel), and the handle (the ball, 0.045 m) clear under the bar.
  // At the default scale: 0.04 and 0.13 m under the panel's bottom edge.
  const barHalf = ((DRAG_BAR_H / 2) * panelWidthM) / panel.W;
  const barBelow = 0.0092 + barHalf;
  panel.handleDrop = panelHeightM / 2 + Math.max(0.13, barBelow + barHalf + 0.014 + 0.045); // from the panel's middle down to the handle
  panel.barY = panel.handleDrop - panelHeightM / 2 - barBelow;
  // Where it sits by the screen, to go back to after being opened in front of a player.
  const moverRot = toUnityEuler(rot);
  const centre = toUnityPos(offset);
  const down = qRotate(qEuler(moverRot), [0, -panel.handleDrop, 0]);
  panel.home = {
    rootLocalPos: worldPos ? new BS.Vector3(0, 0, 0) : toUnityPos(screenPos),
    rootLocalRot: worldPos ? new BS.Vector3(0, 0, 0) : toUnityEuler(screenRot),
    moverPos: new BS.Vector3(centre.x + down[0], centre.y + down[1], centre.z + down[2]),
    moverRot
  };
  // Places of their own for the other buttons that open the panel: an extra row's Playlist
  // button (playlist-panel-N-position, turned like its row unless set) and karaoke's Singers
  // button (singer-panel-position, turned like the screen unless set). Keyed by what
  // Core.openPlaylist is given.
  panel.places = {};
  // The row's turn exactly as Core.setupBrowserUi works it out: the screen's only for an empty
  // or exactly "0 0 0" setting; any other zero (or unreadable) value is a world zero there too.
  const rowRot = (n: number): Vec3Tuple => {
    const raw = p[`button-${n}-rotation`];
    return vec3(!raw || raw === '0 0 0' ? p.rotation : raw, [0, 0, 0]);
  };
  for (const n of panel.core.extraButtonRowNumbers || []) {
    const placeItem = fixedPlace(panel, `playlist-panel-${n}-position`, `playlist-panel-${n}-rotation`, rowRot(n));
    if (placeItem) panel.places[`row${n}`] = placeItem;
  }
  const singerPlace = fixedPlace(panel, 'singer-panel-position', 'singer-panel-rotation', screenRot);
  if (singerPlace) panel.places.singer = singerPlace;
  panel.moverHidden = true;
  // 'home' (by the screen) | 'front' (in front of the player) | 'singer' (above karaoke's Singers
  // button, or its own place) | 'rowN' (an extra row's own place) | 'moved' (carried)
  panel.placement = 'home';
  panel.shownPos = new BS.Vector3(0, panel.handleDrop, 0);
  panel.hiddenPos = new BS.Vector3(0, -1000, 0);
  panel.mover = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistMover',
      parent: panel.root,
      localPosition: new BS.Vector3(0, -1000, 0), // out of sight until opened (moverHidden)
      localEulerAngles: panel.home.moverRot
    }).Async(),
    15000,
    'Creating the panel mover object'
  );
  checkAlive(panel);
  const s = panelWidthM / (panel.W / 100); // a panel is 100 pixels per metre
  panel.panelObj = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistPanel',
      parent: panel.mover,
      localPosition: panel.hiddenPos,
      localScale: new BS.Vector3(s, s, s)
    }).Async(),
    15000,
    'Creating the panel object'
  );
  checkAlive(panel);

  const ui = new UIClass!(new BS.Vector2(panel.W, panel.H), false);
  panel.ui = (await withTimeout(panel.panelObj.AddComponent(ui), 15000, 'Adding the UI panel component')) || ui;
  checkAlive(panel);
  console.log('[PlaylistPanel] UI panel added, creating elements...');
  if (typeof panel.ui.SetBackgroundColor === 'function') {
    panel.ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
  }
  // Core.shouldUsePlaylistPanel only makes the panel in an app with the UI Kit.
  if (typeof panel.ui.CreateKitButton !== 'function') throw new Error('This app has no UI Kit');
  // The language saved on this device. A missing file leaves it in English.
  if (panel.i18n) {
    try {
      console.log(
        `[PlaylistPanel] Device language: ${navigator.language} (${(navigator.languages || []).join(', ')}), saved: ${localStorage.getItem('fvpLanguage') || 'none'}, using ${FvpI18n.savedLanguage()}.`
      );
    } catch (e) {}
    try {
      await withTimeout(panel.i18n.use(FvpI18n.savedLanguage()), 8000, 'Loading the panel language');
    } catch (e) {
      // A reply after this would change the language of a panel half built in English.
      panel.i18n.cancel();
      console.warn('[PlaylistPanel] Staying in English:', e);
    }
  }
}
