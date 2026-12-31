// Moving the panel to a spot.

import { endPanelDrag, watchHands } from './drag';
import type { BSGameObject, BSVector3 } from './external';
import { poseOf, qEuler } from './math';
import type { PanelState, Pose } from './types';
import { moverLocalPose, stopDrift } from './placement-handle';
import { frontPose, singerPose } from './placement-spots';

type LocalPoseKey = 'moverLocal' | 'rootLocal';
type LocalTurnKey = 'moverLocalTurn' | 'rootLocalTurn';

/**
 * Moves the panel root GameObject to show (shownPos) or hide (hiddenPos) it.
 */
export async function moveTo(panel: PanelState, pos: BSVector3 | undefined): Promise<void> {
  const o = panel.panelObj;
  if (!o || !pos) return;
  await setLocal(panel, o, pos, null);
}

/**
 * Positions and orients the playlist panel root and mover GameObjects.
 */
// No drag starts while the panel is being placed (it may wait for a fresh head pose first).
export async function place(panel: PanelState, where: string, fromHand?: boolean, fresh?: boolean): Promise<void> {
  panel.placing = (panel.placing || 0) + 1;
  try {
    await placeNow(panel, where, fromHand, fresh);
  } finally {
    panel.placing--;
  }
}
export async function placeNow(panel: PanelState, where: string, fromHand?: boolean, fresh?: boolean): Promise<void> {
  const root = panel.root;
  const mover = panel.mover;
  if (!root || !mover) return;
  // The ball grabbed since placing began: the panel is the hand's, so placing stops (writes
  // already sent stand, nothing is undone) and isn't recorded.
  // Or the panel destroyed meanwhile.
  // Or placed again since (a later press): the newer placing wins, so this one stops too.
  const grabs = panel.grabs || 0;
  const gen = (panel.placeGen = (panel.placeGen || 0) + 1);
  const grabbed = (): boolean => !!panel.destroyed || (panel.grabs || 0) !== grabs || panel.placeGen !== gen;
  // A drag's ticks write the mover in world values, with the root at the origin: placing moves
  // the root, so the drag ends first, and its writes on their way land before placing's.
  endPanelDrag(panel);
  if (panel.dragWrites) await panel.dragWrites.catch(() => {});
  if (grabbed()) return;
  const fixed = panel.places && panel.places[where];
  if (fixed) {
    // The root at the world's origin, so the mover's values are world ones.
    if (grabbed() || !(await setLocal(panel, root, new BS.Vector3(0, 0, 0), new BS.Vector3(0, 0, 0)))) return; // grabbed meanwhile: not placed
    if (grabbed() || !(await setLocal(panel, mover, fixed.moverPos, fixed.moverRot))) return;
  } else if (where === 'front') {
    if (!fresh) await panel.core.freshHeadPose(); // where the player looks now, not at the last report
    if (grabbed()) return;
    const pose = frontPose(panel, fromHand);
    if (!pose) return;
    panel.frontYaw = pose.yaw;
    const f = (n: number): string => Number(n).toFixed(2);
    const head = panel.core.headPose()!;
    const hp = head.position!;
    console.log(
      `[PlaylistPanel] In front: head (${head.source}) ${f(hp.x)} ${f(hp.y)} ${f(hp.z)}, facing ${Math.round(pose.yaw)} degrees${fromHand && head.source !== 'marker' ? ' (toward the hand)' : ''}.`
    );
    if (panel.core.params['screen-debug'] === 'true') {
      panel.setStatus(`Head (${head.source}) ${f(hp.x)} ${f(hp.y)} ${f(hp.z)}, facing ${Math.round(pose.yaw)}°`, 15000);
    }
    // The panel is seen from -Z, so facing the same way as the player turns its front to them.
    if (grabbed() || !(await setLocal(panel, root, pose.position, new BS.Vector3(0, pose.yaw, 0)))) return; // grabbed meanwhile: not placed
    if (grabbed() || !(await setLocal(panel, mover, new BS.Vector3(0, -(panel.handleDrop || 0), 0), new BS.Vector3(0, 0, 0)))) return;
  } else if (where === 'singer') {
    const pose = singerPose(panel);
    if (!pose) return;
    // The grab handle sits just above the button, and the panel above the handle.
    if (grabbed() || !(await setLocal(panel, root, pose.position, new BS.Vector3(0, pose.yaw, 0)))) return; // grabbed meanwhile: not placed
    if (grabbed() || !(await setLocal(panel, mover, new BS.Vector3(0, 0.3, 0), new BS.Vector3(0, 0, 0)))) return;
  } else {
    const h = panel.home!;
    if (grabbed() || !(await setLocal(panel, root, h.rootLocalPos, h.rootLocalRot))) return; // grabbed meanwhile: not placed
    if (grabbed() || !(await setLocal(panel, mover, h.moverPos, h.moverRot))) return;
  }
  if (grabbed()) return;
  stopDrift(panel);
  panel.moverHidden = false;
  panel.placement = where;
  await moveTo(panel, panel.visible ? panel.shownPos : panel.hiddenPos);
}

/**
 * Applies local position and Euler angles to a Banter GameObject.
 * Returns false when grabbed or turned again on the way, so its rotation wasn't written.
 */
export async function setLocal(
  panel: PanelState,
  o: BSGameObject,
  pos?: BSVector3 | null,
  euler?: BSVector3 | null,
  onPos?: () => void
): Promise<boolean> {
  // The mover's and the root's poses are kept, for dragging by the bar (see moverLocalPose).
  // Kept as written straight away (a drag reads them before Unity answers); a write that fails
  // puts back what it changed, so the pose kept is the last one Unity took.
  let key: LocalPoseKey | null = null;
  let before: Pose | undefined;
  let carried = false;
  let kept: Pose | null = null;
  let was: Pose | null = null;
  let grabs = 0;
  let turn = 0;
  let turnKey: LocalTurnKey | null = null;
  if (o && (o === panel.mover || o === panel.root)) {
    key = o === panel.mover ? 'moverLocal' : 'rootLocal';
    turnKey = (key + 'Turn') as LocalTurnKey;
    before = panel[key];
    carried = !!panel.moverCarried;
    grabs = panel.grabs || 0; // a grab while it's on its way carries the panel: kept then
    // After a carry, the mover's pose is the one Unity reports (its rotation, for a position-only write).
    was = (key === 'moverLocal' && panel.moverCarried && moverLocalPose(panel)) || panel[key] || poseOf([0, 0, 0], [0, 0, 0]);
    kept = panel[key] = { pos: pos ? [pos.x, pos.y, pos.z] : was.pos, q: euler ? qEuler(euler) : was.q };
    if (o === panel.mover && pos) panel.moverCarried = false;
    if (euler) turn = panel[turnKey] = (panel[turnKey] || 0) + 1;
  }
  // This rotation never reached Unity: it goes from this pose (in place, as a newer write that
  // fails puts it back) and from the one kept now, if a newer write took it over from this one.
  const unturn = (): void => {
    if (key && kept && was) {
      const current = panel[key];
      if (current && current.q === kept.q) current.q = was.q;
      kept.q = was.q;
    }
  };
  let step: 'pos' | 'euler' = 'pos';
  try {
    if (pos) {
      if (typeof o.SetLocalPosition === 'function') await o.SetLocalPosition(pos);
      else if (o.transform) o.transform.localPosition = pos;
      if (onPos) onPos(); // taken (see dragTick)
    }
    step = 'euler';
    // The ball grabbed since this began: the panel is the hand's now, so no rotation is sent after
    // it (the position, already on its way, stands); the rotation kept is the one it had. The
    // same when a newer write turns it (placed again meanwhile): this older rotation, sent now,
    // could land after the newer one.
    if (euler && key && turnKey && ((panel.grabs || 0) !== grabs || panel[turnKey] !== turn)) {
      unturn();
      return false; // cut short: placing stops (see placeNow)
    }
    if (euler) {
      if (typeof o.SetLocalEulerAngles === 'function') await o.SetLocalEulerAngles(euler);
      else if (o.transform) o.transform.localEulerAngles = euler;
    }
    return true;
  } catch (e) {
    // Not if a later write has been kept since (it stands for itself).
    if (key && kept && was && panel[key] === kept) {
      if (step === 'pos' && pos) {
        panel[key] = before;
        if (key === 'moverLocal' && (panel.grabs || 0) === grabs) panel.moverCarried = carried;
      } else if (euler) {
        // Its position was taken, its rotation not: the rotation it had (was, after a carry the
        // one Unity reported).
        panel[key] = { pos: kept.pos, q: was.q };
      } else {
        panel[key] = before;
      }
    } else if (key && kept && was) {
      // That later write puts this pose back if it fails too, so it says what Unity has.
      if (step === 'pos' && pos) kept.pos = was.pos;
      if (euler) unturn();
    }
    try {
      if (e && typeof e === 'object') (e as { fvpStep?: string }).fvpStep = step;
    } catch (x) {} // which write failed, for the caller
    throw e;
  }
}

// Unity reports the player's hands and head only while something here uses them (each report is a
// message to this page for every frame they move): the hands while the panel is open, for its drag bar.
export function followPlayer(panel: PanelState): void {
  watchHands(panel);
  if (typeof panel.core.syncHeadWatch === 'function') panel.core.syncHeadWatch();
}
