// Following the player's hands and their trigger, and picking the hand that drags.

import type { BSGameObject, BSSceneButtonEvent, BSSceneUserEvent, Vec3Tuple } from './external';
import { q4, qRotate, v3 } from './math';
import type { PanelState, TriggerState } from './types';
import { endPanelDrag } from './drag-move';

export function localUid(panel: PanelState): string | null {
  const scene = panel.core.banterScene && panel.core.banterScene();
  return (scene && scene.localUser && scene.localUser.uid) || (window.user && window.user.id) || null;
}

// An empty object on each hand, whose world pose Unity reports as the hand moves. As for the hand
// controls, the SDK is given a moment before attaching, and the hand's Z runs toward the fingers.
// The SDK drops attachments when the player leaves, so the markers (and the hands' last poses)
// go then, ending a drag, and are made again when they come back, as the head marker is.
export async function setupHandMarkers(panel: PanelState): Promise<void> {
  const scene = panel.core.banterScene && panel.core.banterScene();
  const uid = localUid(panel);
  const PN = BS.PN || BS.PropertyName;
  if (!scene || !uid || typeof scene.LegacyAttachObject !== 'function' || !PN) return;
  if (!panel.onHandUserLeft && typeof scene.On === 'function') {
    const onLeft = (e: BSSceneUserEvent): void => {
      if (e && e.detail && e.detail.isLocal) removeHandMarkers(panel);
    };
    const onJoined = (e: BSSceneUserEvent): void => {
      if (!(e && e.detail && e.detail.isLocal) || panel.destroyed) return;
      if (panel.handRejoinTimer) clearTimeout(panel.handRejoinTimer);
      panel.handRejoinTimer = setTimeout(
        () => setupHandMarkers(panel).catch(err => console.warn('[PlaylistPanel] Could not follow the hands:', err)),
        5000
      );
    };
    panel.onHandUserLeft = onLeft;
    panel.onHandUserJoined = onJoined;
    scene.On('user-left', panel.onHandUserLeft);
    scene.On('user-joined', panel.onHandUserJoined);
  }
  removeHandMarkers(panel);
  const gen = panel.handGen; // markers made for an earlier arrival stop reporting
  const LAP = BS.LegacyAttachmentPosition || {};
  await new Promise<void>(resolve => setTimeout(resolve, 1000));
  const sides: Array<['left' | 'right', number]> = [
    ['left', LAP.LEFT_HAND !== undefined ? LAP.LEFT_HAND : 2],
    ['right', LAP.RIGHT_HAND !== undefined ? LAP.RIGHT_HAND : 3]
  ];
  for (const [side, attach] of sides) {
    if (panel.destroyed || panel.handGen !== gen) return;
    // Each hand on its own: one that can't be attached or watched loses its marker, and the other still gets one.
    let go: BSGameObject | null = null;
    try {
      go = await new BS.GameObject({ name: `FireVPlayer_PlaylistHand_${side}` }).Async();
      if (panel.destroyed || panel.handGen !== gen) {
        try {
          if (go.Destroy) go.Destroy();
        } catch (e) {}
        return;
      }
      panel.handMarkers!.push(go);
      await scene.LegacyAttachObject(go, uid, attach);
      if (panel.destroyed || panel.handGen !== gen) return;
      (panel.handSides || (panel.handSides = new Map())).set(go, side);
      watchHands(panel);
    } catch (e) {
      console.warn(`[PlaylistPanel] Could not follow the ${side} hand:`, e);
      if (go) {
        panel.handMarkers = (panel.handMarkers || []).filter(m => m !== go);
        try {
          if (typeof go.Destroy === 'function') go.Destroy();
        } catch (x) {}
      }
    }
  }
  console.log('[PlaylistPanel] Following the hands, for dragging the panel.');
}

// Has Unity report the hands while the panel is open, and stop once it's closed. Asking again
// brings where they are now straight away. The app has one watcher for each object, and an empty
// list stops it; that isn't waited for, as older apps never answer it.
export function watchHands(panel: PanelState): void {
  const PN = BS.PN || BS.PropertyName;
  const on = !!panel.visible && !panel.destroyed;
  const watched = panel.handsWatched || (panel.handsWatched = new Set());
  if (!on) panel.handPoses = {}; // not used once they're old
  for (const go of panel.handMarkers || []) {
    const side = panel.handSides && panel.handSides.get(go);
    if (!side || !PN || typeof go.WatchTransform !== 'function' || watched.has(go) === on) continue;
    if (on) watched.add(go);
    else watched.delete(go);
    const gen = panel.handGen;
    const watch = go.WatchTransform.bind(go);
    Promise.resolve()
      .then(() =>
        watch(on ? [PN.position, PN.rotation] : [], t => {
          if (panel.handGen === gen && watched.has(go) && t && t.position && t.rotation) {
            panel.handPoses![side] = { pos: v3(t.position), q: q4(t.rotation) };
          }
        })
      )
      .catch(e => {
        if (!on) return;
        watched.delete(go); // the next opening tries again
        console.warn(`[PlaylistPanel] Could not follow the ${side} hand:`, e);
      });
  }
}

// The hand markers gone (the player left, or they're made again): a drag ends, and no pose of
// theirs is used after.
export function removeHandMarkers(panel: PanelState): void {
  panel.handGen = (panel.handGen || 0) + 1;
  if (panel.panelDrag && panel.panelDrag.mode === 'hand') endPanelDrag(panel);
  for (const go of panel.handMarkers || []) {
    try {
      if (go && typeof go.Destroy === 'function') go.Destroy();
    } catch (e) {}
  }
  panel.handMarkers = [];
  panel.handPoses = {};
  panel.handSides = new Map();
  panel.handsWatched = new Set();
}

// Which hand pressed: the client's trigger events say so where it sends them. They also let go
// of a drag when that hand's trigger is let go, wherever its pointer is then.
export function watchButtons(panel: PanelState): void {
  const scene = panel.core.banterScene && panel.core.banterScene();
  if (!scene || panel.onButtonPressed) return;
  const sideOf = (d: { side?: unknown }): 'left' | 'right' | null => {
    const HS = BS.HandSide;
    if (HS && d.side === HS.LEFT) return 'left';
    if (HS && d.side === HS.RIGHT) return 'right';
    if (d.side === 'left' || d.side === 'right') return d.side;
    return null;
  };
  const isTrigger = (d: { button?: unknown }): boolean =>
    !!(BS.ButtonType && BS.ButtonType.TRIGGER !== undefined && d.button === BS.ButtonType.TRIGGER);
  const onPressed = (e: BSSceneButtonEvent): void => {
    const d = e && e.detail;
    if (!d) return;
    if (!panel.loggedButton) {
      panel.loggedButton = true;
      console.log('[PlaylistPanel] First controller button event:', JSON.stringify(d));
    }
    const side = sideOf(d);
    if (!side || !isTrigger(d)) return;
    panel.lastTrigger = { side, at: Date.now() };
    // The holding hand's next trigger press puts the panel down, wherever it points.
    const drag = panel.panelDrag;
    if (drag && drag.mode === 'hand' && drag.hand === side && Date.now() - drag.at > 400) endPanelDrag(panel);
  };
  panel.onButtonPressed = onPressed;
  panel.onButtonReleased = () => {};
  try {
    if (scene.On) {
      scene.On('button-pressed', panel.onButtonPressed);
      scene.On('button-released', panel.onButtonReleased);
    }
  } catch (e) {}
}

// The hand that pressed the bar: the one whose trigger just went down, else the one pointing
// most nearly at it. Null without both hands' poses (then the drag follows the head).
// `t`, `at`: the trigger and time of the press, for a drag that starts later (see startPanelDrag).
export function pickHand(
  panel: PanelState,
  grab: Vec3Tuple,
  t: TriggerState | undefined = panel.lastTrigger,
  at = Date.now()
): 'left' | 'right' | null {
  const poses = panel.handPoses || {};
  // The hand whose trigger it was, even with no pose for it yet (then the head), never the other.
  if (t && at - t.at < 800 && (t.side === 'left' || t.side === 'right')) return poses[t.side] ? t.side : null;
  let best: 'left' | 'right' | null = null;
  let bestDot = -2;
  const sides: Array<'left' | 'right'> = ['left', 'right'];
  for (const side of sides) {
    const h = poses[side];
    if (!h) continue;
    const f = qRotate(h.q, [0, 0, 1]);
    const v: Vec3Tuple = [grab[0] - h.pos[0], grab[1] - h.pos[1], grab[2] - h.pos[2]];
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    const dot = (f[0] * v[0] + f[1] * v[1] + f[2] * v[2]) / len;
    if (dot > bestDot) {
      bestDot = dot;
      best = side;
    }
  }
  return best;
}
