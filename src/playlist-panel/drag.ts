// Dragging the panel by the bar under it: VR hand tracking, controller triggers, and desktop catch plane.

import { checkAlive } from './build-views';
import {
  CATCH_DEPTH_M,
  CATCH_PX,
  CATCH_W_M,
  DRAG_BAR_H,
  DRAG_BAR_W,
  DRAG_GRIP_HOVER,
  DRAG_GRIP_IDLE
} from './constants';
import type {
  BSGameObject,
  BSSceneButtonEvent,
  BSSceneUserEvent,
  BSUIMouseEvent,
  QuatTuple,
  Vec3Tuple
} from './external';
import { q4, qEuler, qInv, qMul, qRotate, qToEuler, v3, withTimeout } from './math';
import { moverLocalPose, setLocal, watchMover } from './placement';
import { themeColour } from './theme';
import type { DragPlaneState, DragState, PanelState, TriggerState } from './types';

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

// The drag is the panel's at once (a second click ends it), but starts after an earlier drag's
// writes still on their way (see dragWrites), from the pose they left.
export function startPanelDrag(panel: PanelState, e?: BSUIMouseEvent): void {
  if (panel.core.blocked || !panel.visible || panel.held || panel.placing || !panel.mover || panel.moverHidden || !panel.root) return;
  // The trigger that pressed the bar, kept for after earlier writes land (a later press may be the other hand's).
  const d: DragState = { busy: true, moved: false, yaw: null, at: Date.now(), grabs: panel.grabs || 0, trigger: panel.lastTrigger };
  panel.panelDrag = d;
  showGrip(panel);
  d.pending = panel.dragWrites = Promise.resolve(panel.dragWrites)
    .then(() => beginPanelDrag(panel, d, e))
    .catch(() => {})
    .then(() => {
      d.busy = false;
    });
}

export async function beginPanelDrag(panel: PanelState, d: DragState, e?: BSUIMouseEvent): Promise<void> {
  // Ended meanwhile (let go, or the ball grabbed): the mover, and whether it's carried, stay as they are.
  if (panel.panelDrag !== d) return;
  const local = moverLocalPose(panel);
  const r = panel.rootLocal;
  if (!local || !r || !panel.mover || !panel.root) {
    endPanelDrag(panel);
    return;
  }
  // The mover's world pose, and the point on the bar that was pressed.
  const rotLocal = qRotate(r.q, local.pos);
  const moverPos: Vec3Tuple = [rotLocal[0] + r.pos[0], rotLocal[1] + r.pos[1], rotLocal[2] + r.pos[2]];
  const moverQ = qMul(r.q, local.q);
  d.start = { pos: moverPos.slice() as Vec3Tuple, q: moverQ.slice() as QuatTuple }; // where it is: a first tick that doesn't change it isn't a move
  const metresPerPx = (panel.panelWidthM || 0) / panel.W;
  const x = e && Number(e.clientX);
  // On the bar: its pixels first (a pointer reported past its ends), then metres.
  const bx = Number.isFinite(x) ? Math.max(0, Math.min(DRAG_BAR_W, x as number)) : DRAG_BAR_W / 2;
  const grabOff: Vec3Tuple = [Math.max(-0.5, Math.min(0.5, (bx - DRAG_BAR_W / 2) * metresPerPx)), panel.barY || 0, 0];
  const rotGrab = qRotate(moverQ, grabOff);
  const grab: Vec3Tuple = [rotGrab[0] + moverPos[0], rotGrab[1] + moverPos[1], rotGrab[2] + moverPos[2]];
  d.grabOff = grabOff;
  const hand = panel.vr ? pickHand(panel, grab, d.trigger, d.at) : null;
  if (hand && panel.handPoses && panel.handPoses[hand]) {
    const h = panel.handPoses[hand]!;
    d.mode = 'hand';
    d.hand = hand;
    d.local = qRotate(qInv(h.q), [grab[0] - h.pos[0], grab[1] - h.pos[1], grab[2] - h.pos[2]]);
  } else {
    const head = panel.core.headPose();
    if (!head || !head.position || !head.rotation) {
      endPanelDrag(panel);
      return;
    }
    const hp = v3(head.position);
    const hq = q4(head.rotation);
    const v: Vec3Tuple = [grab[0] - hp[0], grab[1] - hp[1], grab[2] - hp[2]];
    d.mode = 'head';
    // The direction by its own length; the distance as taken, so picking it up doesn't move it
    // (the wheel keeps it within its limits from then on). On the eyes: straight ahead.
    const len = Math.hypot(v[0], v[1], v[2]);
    d.dist = len > 1e-6 ? len : 0.3;
    d.dir = len > 1e-6 ? qRotate(qInv(hq), [v[0] / len, v[1] / len, v[2] / len]) : [0, 0, 1];
    ensureCatchPlane(panel).catch(err => console.warn('[PlaylistPanel] Could not make the drag screen:', err));
  }
  console.log(`[PlaylistPanel] Dragging by the bar, following the ${d.mode === 'hand' ? `${hand} hand` : 'head and cursor'}.`);
  // The root goes to the world's origin, so the mover's values are world ones; the mover is put
  // where it is in the world, so nothing moves yet. Its ticks start only once both are in place.
  // If either fails (even in part), and the drag is still the panel's, it ends and both are put
  // back as they were, position and rotation, so the panel stays where it was.
  const rootWas = { pos: r.pos.slice() as Vec3Tuple, q: r.q.slice() as QuatTuple };
  const moverWas = { pos: local.pos.slice() as Vec3Tuple, q: local.q.slice() as QuatTuple };
  const euler = (q: QuatTuple) => qToEuler(q);
  const vec = (p: Vec3Tuple) => new BS.Vector3(p[0], p[1], p[2]);
  const [root, mover] = await Promise.allSettled([
    setLocal(panel, panel.root, new BS.Vector3(0, 0, 0), new BS.Vector3(0, 0, 0)),
    setLocal(panel, panel.mover, vec(moverPos), euler(moverQ))
  ]);
  if (root.status === 'fulfilled' && mover.status === 'fulfilled') {
    // Both in place, which leaves the panel where it was, so a drag ended meanwhile needs nothing.
    if (panel.panelDrag === d) d.timer = setInterval(() => dragTick(panel), 33);
    return;
  }
  // Failed in part. Put back (before dragWrites lets anything else go on) unless the ball has been
  // grabbed since this drag began (held or dropped by now). A drag just ended (a second click) is
  // put back too, and so is one ended for placing: placing waits for this, then puts the panel
  // where it goes, or, if it finds nowhere (in front, with no head pose), leaves it where it was.
  // A newer drag waits for this too, so it starts from where the panel is put back.
  if (panel.held || (panel.grabs || 0) !== d.grabs) return;
  console.warn('[PlaylistPanel] Could not start the drag, so the panel stays where it was.');
  if (panel.panelDrag === d) endPanelDrag(panel);
  // Positions, then rotations, unless the ball is grabbed in between (it's theirs then).
  // Not all put back, and still this drag's to put back: where it is isn't where it was placed,
  // so the next placing puts it there again (see toggle).
  const ok = (rs: PromiseSettledResult<boolean>[]): boolean => rs.every(x => x.status === 'fulfilled' && x.value !== false);
  // A newer drag waits for this (dragWrites), so it doesn't take the panel from it: only a grab does.
  const owned = (): boolean => !panel.held && (panel.grabs || 0) === d.grabs;
  const pos = await Promise.allSettled([
    setLocal(panel, panel.root, vec(rootWas.pos), null),
    setLocal(panel, panel.mover, vec(moverWas.pos), null)
  ]);
  if (!owned()) return;
  // Both rotations are put back even if a position wasn't; the placement stands only if all were.
  const rot = await Promise.allSettled([
    setLocal(panel, panel.root, null, euler(rootWas.q)),
    setLocal(panel, panel.mover, null, euler(moverWas.q))
  ]);
  if ((!ok(pos) || !ok(rot)) && owned()) panel.placement = null;
}

// Puts the panel where the hand or the cursor's line has it now. One write at a time.
export function dragTick(panel: PanelState): void {
  const d = panel.panelDrag;
  if (!d || d.busy || panel.destroyed || !d.grabOff) return;
  const head = panel.core.headPose();
  const hp = head && head.position ? v3(head.position) : null;
  let target: Vec3Tuple;
  let plane: DragPlaneState | null = null;
  if (d.mode === 'hand') {
    const h = panel.handPoses && d.hand ? panel.handPoses[d.hand] : undefined;
    if (!h || !d.local) return;
    const rh = qRotate(h.q, d.local);
    target = [rh[0] + h.pos[0], rh[1] + h.pos[1], rh[2] + h.pos[2]];
  } else {
    if (!hp || !head || !head.rotation || !d.dir || d.dist == null) return;
    const hq = q4(head.rotation);
    const rd = qRotate(hq, d.dir);
    target = [hp[0] + rd[0] * d.dist, hp[1] + rd[1] * d.dist, hp[2] + rd[2] * d.dist];
    // The invisible screen stays just in front of the eyes, square to them.
    if (panel.catchPlane) {
      const rp = qRotate(hq, [0, 0, CATCH_DEPTH_M]);
      plane = { pos: [rp[0] + hp[0], rp[1] + hp[1], rp[2] + hp[2]], q: hq, head: { pos: hp, q: hq } };
    }
  }
  // Upright, turned to face the player (seen from -Z, so facing the way they look at it).
  if (hp) {
    const dx = target[0] - hp[0];
    const dz = target[2] - hp[2];
    if (Math.hypot(dx, dz) > 0.05) d.yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
  }
  if (d.yaw == null) d.yaw = 0;
  const yaw = d.yaw;
  const q = qEuler([0, yaw, 0]);
  const rg = qRotate(q, d.grabOff);
  const pos: Vec3Tuple = [target[0] - rg[0], target[1] - rg[1], target[2] - rg[2]];
  const last = d.last;
  const still =
    !!last &&
    Math.hypot(pos[0] - last.pos[0], pos[1] - last.pos[1], pos[2] - last.pos[2]) < 0.002 &&
    Math.abs(yaw - last.yaw) < 0.5;
  if (still && !plane) return;
  d.busy = true;
  const writes: Promise<unknown>[] = [];
  if (!still && panel.mover) {
    d.moved = true;
    // Kept as the last place only once Unity has taken it, so a failed one is tried again.
    const at = { pos, yaw };
    // A failed one forgets the last place, so the next tick writes again (Unity may have taken part of it).
    // Moved only by a write that changes where it is or how it's turned, against the last place
    // taken (or where the drag found it): a first tick that leaves it as it was keeps Home.
    // Not once the ball has been grabbed since (the panel is the hand's then).
    const base = last ? { pos: last.pos, q: qEuler([0, last.yaw, 0]) } : d.start;
    const posChanged = !base || Math.hypot(pos[0] - base.pos[0], pos[1] - base.pos[1], pos[2] - base.pos[2]) >= 0.002;
    const dot = base
      ? Math.min(1, Math.abs(q[0] * base.q[0] + q[1] * base.q[1] + q[2] * base.q[2] + q[3] * base.q[3]))
      : 0;
    const rotChanged = !base || (2 * Math.acos(dot) * 180) / Math.PI >= 0.5;
    const mark = (hasChanged: boolean): void => {
      if (hasChanged && (panel.grabs || 0) === d.grabs) panel.placement = 'moved';
    };
    // Its position taken, its rotation still on its way (or failing after): moved already.
    writes.push(
      setLocal(panel, panel.mover, new BS.Vector3(pos[0], pos[1], pos[2]), new BS.Vector3(0, yaw, 0), () => mark(posChanged)).then(
        () => {
          d.last = at;
          mark(posChanged || rotChanged);
        },
        (err: unknown) => {
          d.last = null;
          // A position that didn't take leaves it where it was.
          if (err && typeof err === 'object' && (err as { fvpStep?: string }).fvpStep === 'euler') mark(posChanged);
          throw err;
        }
      )
    );
  }
  // The screen's place is used for the cursor only once Unity has taken all of it; until a write
  // of it does, the cursor isn't followed (its place may be anywhere).
  if (plane && panel.catchPlane) {
    const targetPlane = plane;
    writes.push(
      setLocal(
        panel,
        panel.catchPlane,
        new BS.Vector3(targetPlane.pos[0], targetPlane.pos[1], targetPlane.pos[2]),
        qToEuler(targetPlane.q)
      ).then(
        () => {
          d.plane = targetPlane;
        },
        (err: unknown) => {
          d.plane = null;
          throw err;
        }
      )
    );
  }
  // Kept past the drag's end too (dragWrites), so placing or a new drag waits for it: every
  // write settled, so one that fails doesn't let it go while the others are on their way.
  d.pending = panel.dragWrites = Promise.allSettled(writes).then(() => {
    d.busy = false;
  });
}

// The invisible screen for a drag on desktop: made the first time, then kept out of sight
// between drags. Where the cursor is on it gives the line from the eyes the panel stays on.
export async function ensureCatchPlane(panel: PanelState): Promise<void> {
  if (panel.catchPlane || panel.catchMaking) return;
  const UIClass = BS.UI || BS.BanterUI;
  if (!UIClass) return;
  panel.catchMaking = true;
  let go: BSGameObject | null = null;
  try {
    const k = CATCH_W_M / (CATCH_PX / 100); // a UI is 100 pixels per metre at scale 1
    go = await new BS.GameObject({
      name: 'FireVPlayer_PlaylistDragScreen',
      localPosition: new BS.Vector3(0, -1000, 0),
      localScale: new BS.Vector3(k, k, k)
    }).Async();
    if (panel.destroyed) {
      try {
        if (go.Destroy) go.Destroy();
      } catch (e) {}
      return;
    }
    panel.catchPlane = go; // kept from here, so destroy() removes it while it's being made
    const ui = new UIClass(new BS.Vector2(CATCH_PX, CATCH_PX), false);
    const catchUi = (await go.AddComponent(ui)) || ui;
    if (panel.destroyed) {
      try {
        if (go.Destroy) go.Destroy();
      } catch (e) {}
      return;
    }
    if (typeof catchUi.SetBackgroundColor === 'function') catchUi.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    const el = await catchUi.CreateVisualElement();
    // All but invisible: still something for the pointer to land on.
    el.SetStyles({ width: '100%', height: '100%', backgroundColor: 'rgba(0, 0, 0, 0.01)' });
    const m = CATCH_W_M / CATCH_PX;
    if (el.OnMouseMove) {
      el.OnMouseMove(e => {
        const d = panel.panelDrag;
        const pl = d && d.plane;
        if (!d || d.mode !== 'head' || !pl) return;
        const x = e && Number(e.clientX);
        const y = e && Number(e.clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        // The cursor's place on the screen, in the world, then as a line from the eyes.
        const rw = qRotate(pl.q, [((x as number) - CATCH_PX / 2) * m, -((y as number) - CATCH_PX / 2) * m, 0]);
        const w: Vec3Tuple = [rw[0] + pl.pos[0], rw[1] + pl.pos[1], rw[2] + pl.pos[2]];
        const v: Vec3Tuple = [w[0] - pl.head.pos[0], w[1] - pl.head.pos[1], w[2] - pl.head.pos[2]];
        const len = Math.hypot(v[0], v[1], v[2]);
        if (len < 1e-6) return;
        d.dir = qRotate(qInv(pl.head.q), [v[0] / len, v[1] / len, v[2] / len]);
      });
    }
    // The next click, wherever the cursor is, puts the panel down.
    if (el.OnMouseDown) {
      el.OnMouseDown(e => {
        if (e && e.button) return;
        const d = panel.panelDrag;
        if (d && d.mode === 'head' && Date.now() - d.at > 300) endPanelDrag(panel);
      });
    }
    if (typeof el.OnWheel === 'function') {
      el.OnWheel(e => {
        const d = panel.panelDrag;
        const dy = e && Number(e.deltaY);
        if (!d || d.mode !== 'head' || !Number.isFinite(dy) || !dy || d.dist == null) return;
        d.dist = Math.max(0.4, Math.min(15, d.dist * Math.pow(1.1, -Math.sign(dy as number))));
      });
    }
  } catch (err) {
    // Not left half made: the next drag makes it again.
    if (go) {
      try {
        if (go.Destroy) go.Destroy();
      } catch (e) {}
    }
    if (panel.catchPlane === go) panel.catchPlane = null;
    throw err;
  } finally {
    panel.catchMaking = false;
  }
}

// The grip: the accent while the panel is held, lighter under the pointer, else grey.
export function showGrip(panel: PanelState): void {
  const c = panel.panelDrag ? themeColour(panel, 'accent') : panel.barHover ? DRAG_GRIP_HOVER : DRAG_GRIP_IDLE;
  try {
    if (panel.dragGrip) panel.dragGrip.SetStyles({ backgroundColor: c });
  } catch (e) {}
}

export function endPanelDrag(panel: PanelState): void {
  const d = panel.panelDrag;
  if (!d) return;
  panel.panelDrag = null;
  panel.dragEndedAt = Date.now();
  if (d.timer) clearInterval(d.timer);
  showGrip(panel);
  // The drag screen goes out of sight after the drag's writes still on their way, so none puts it
  // back in front of the eyes (unless another drag on desktop has it by then).
  Promise.resolve(panel.dragWrites)
    .then(() => {
      const next = panel.panelDrag;
      if (panel.destroyed || !panel.catchPlane || (next && next.mode === 'head')) return;
      const plane = panel.catchPlane;
      return setLocal(panel, plane, new BS.Vector3(0, -1000, 0), null).catch(err => {
        // Couldn't be put out of sight: it's let go (unless a newer drag on desktop has it by now),
        // so it can't catch the pointer, and the next drag makes it again.
        const now = panel.panelDrag;
        if (panel.catchPlane !== plane || (now && now.mode === 'head')) return;
        console.warn('[PlaylistPanel] Could not hide the drag screen, so it is made again next time:', err);
        panel.catchPlane = null;
        try {
          if (plane.Destroy) plane.Destroy();
        } catch (e) {}
      });
    })
    .catch(() => {});
  if (d.moved && d.last) {
    const f = (n: number): string => n.toFixed(2);
    console.log(
      `[PlaylistPanel] Dragged to ${f(d.last.pos[0])} ${f(d.last.pos[1])} ${f(d.last.pos[2])}, facing ${Math.round(d.last.yaw)} degrees.`
    );
  }
}
