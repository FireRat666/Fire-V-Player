// The bar under the panel that starts a drag, and its look while one is on.

import { checkAlive } from './build-views';
import { DRAG_BAR_H, DRAG_BAR_W, DRAG_GRIP_HOVER, DRAG_GRIP_IDLE } from './constants';
import { withTimeout } from './math';
import { watchMover } from './placement';
import { themeColour } from './theme';
import type { PanelState } from './types';
import { setupHandMarkers, watchButtons } from './drag-hands';
import { startPanelDrag, ensureCatchPlane, endPanelDrag } from './drag-move';

// ---------------------------------------------------------------- dragging by the bar
// A bar of its own under the panel, above the ball. A click on it picks the panel up and takes
// it along, in 3D, until the next click puts it down:
// - In VR, the panel is held by the hand that pressed, as if on the end of its pointer: it
//   swings with the hand, comes closer or goes further as the hand pulls or pushes, and walks
//   along with the player. The pointer stays on the bar, as the bar moves with the pointer.
// - On desktop, an invisible screen goes up just in front of the eyes, so the cursor is always
//   on something that says where it is (as the World Space Locator's drag plane does). The
//   panel stays on the cursor's line at the distance it was taken at, and that line turns and
//   walks with the player. The scroll wheel brings it closer or sends it further.
// While dragged, the panel stays upright and turns to face the player.
export async function buildDragBar(panel: PanelState): Promise<void> {
  const UIClass = BS.UI || BS.BanterUI;
  if (!UIClass || !panel.mover) return;
  const s = (panel.panelWidthM || 0) / (panel.W / 100); // the panel's scale: a UI is 100 pixels per metre
  // On the mover beside the panel, not inside it: a UI on a child of the panel's UI object
  // didn't show. The mover goes out of sight when the panel closes, so the bar goes with it.
  panel.barObj = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistDragBar',
      parent: panel.mover,
      localPosition: new BS.Vector3(0, panel.barY || 0, 0),
      localScale: new BS.Vector3(s, s, s)
    }).Async(),
    15000,
    'Creating the drag bar object'
  );
  checkAlive(panel);
  const ui = new UIClass(new BS.Vector2(DRAG_BAR_W, DRAG_BAR_H), false);
  const barUi = (await withTimeout(panel.barObj.AddComponent(ui), 15000, 'Adding the drag bar UI')) || ui;
  checkAlive(panel);
  if (typeof barUi.SetBackgroundColor === 'function') barUi.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
  const bar = (panel.dragBar = await barUi.CreateVisualElement());
  bar.SetStyles({
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(0, 0, 0, 0)'
  });
  // Just a grey pill, like the one under the menu's browser placed in the world. The bar around
  // it is clear, but still there to point at, so it's easy to hit.
  panel.dragGrip = await barUi.CreateVisualElement(bar);
  panel.dragGrip.SetStyles({ width: '340px', height: '18px', borderRadius: '9px', backgroundColor: DRAG_GRIP_IDLE });
  if (typeof bar.OnMouseDown !== 'function') return; // an SDK without mouse events
  // A click picks the panel up and the next click puts it down: no holding the button.
  bar.OnMouseDown(e => {
    if (e && e.button) return; // the main button / trigger only
    if (Date.now() - (panel.dragEndedAt || 0) < 400) return; // the click that just put it down
    if (panel.panelDrag) {
      endPanelDrag(panel);
      return;
    }
    startPanelDrag(panel, e);
  });
  if (typeof bar.OnMouseEnter === 'function' && typeof bar.OnMouseLeave === 'function') {
    bar.OnMouseEnter(() => {
      panel.barHover = true;
      showGrip(panel);
    });
    bar.OnMouseLeave(() => {
      panel.barHover = false;
      showGrip(panel);
    });
  }
  // What kind of viewer this is, and in VR, where each hand is (the hand that presses holds it).
  // Not waited for: the client can take a few seconds to say.
  watchButtons(panel);
  panel.core
    .isVR()
    .then(vr => {
      panel.vr = vr;
      if (panel.destroyed) return;
      if (vr) return setupHandMarkers(panel);
      // Made now, so the first drag on desktop follows the cursor straight away.
      return ensureCatchPlane(panel);
    })
    .catch(e => console.warn('[PlaylistPanel] Could not follow the hands, so a drag in VR follows the head:', e));
  watchMover(panel);
  console.log('[PlaylistPanel] The bar under the panel drags it.');
}

// The grip: the accent while the panel is held, lighter under the pointer, else grey.
export function showGrip(panel: PanelState): void {
  const c = panel.panelDrag ? themeColour(panel, 'accent') : panel.barHover ? DRAG_GRIP_HOVER : DRAG_GRIP_IDLE;
  try {
    if (panel.dragGrip) panel.dragGrip.SetStyles({ backgroundColor: c });
  } catch (e) {}
}
