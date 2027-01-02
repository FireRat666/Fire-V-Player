// Where the panel can go: in front of the player, by the Singers button, or a place of its own.

import type { BSVector3, PoseSample, Vec3Tuple } from './external';
import { qEuler, qMul, qRotate, toUnityEuler, toUnityPos, vec3 } from './math';
import type { FixedPlace, PanelState } from './types';

// ---------------------------------------------------------------- placement

/**
 * A place of its own for the panel, in the world, from a position setting and a rotation
 * setting (A-Frame values, like playlist-panel-position). The position sets the panel's middle.
 */
export function fixedPlace(panel: PanelState, posAttr: string, rotAttr: string, defRot: Vec3Tuple): FixedPlace | null {
  const p = panel.core.params;
  const pos = vec3(p[posAttr], null);
  if (!pos || (pos.every(x => x === 0) && !panel.core.positionIsSet(posAttr))) return null;
  const r = vec3(p[rotAttr], null);
  const moverRot = toUnityEuler(r && r.some(x => x !== 0) ? r : defRot);
  const centre = toUnityPos(pos);
  const down = qRotate(qEuler(moverRot), [0, -(panel.handleDrop || 0), 0]);
  return { moverPos: new BS.Vector3(centre.x + down[0], centre.y + down[1], centre.z + down[2]), moverRot };
}

/**
 * Calculates the target world position and yaw angle to place the panel directly in front of the local player.
 */
export function frontPose(panel: PanelState, fromHand?: boolean): { yaw: number; source?: string; position: BSVector3 } | null {
  const head = panel.core.headPose();
  if (!head || !head.position) return null;
  const p = head.position;
  let yaw: number | null = null;
  // Toward the hand only when the head comes from pose-update, whose facing can't be trusted.
  // The head marker's own facing is what the player sees, and it's in the same space as its
  // position; the hand's pose comes another way, and aiming at it put the panel to one side
  // (desktop players' hands don't follow their view) or off where the play space had moved.
  const hand = panel.core.handPose;
  if (fromHand && head.source !== 'marker' && hand && hand.position) {
    const dx = hand.position.x - p.x;
    const dz = hand.position.z - p.z;
    if (Math.hypot(dx, dz) > 0.05) yaw = Math.atan2(dx, dz);
  }
  const q = head.rotation;
  if (yaw === null && q) {
    // The head's forward (+Z) flattened onto the floor.
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    if (Math.abs(fx) + Math.abs(fz) > 1e-6) yaw = Math.atan2(fx, fz);
  }
  if (yaw === null) return null;
  const d = 0.9;
  // pose-update's height on Quest is about the floor under the player, not their eyes, so the
  // panel goes at standing chest height above it (playlist-panel-front-height).
  const frontHeight = parseFloat(String(panel.core.params['playlist-panel-front-height'] || ''));
  const lift = head.source === 'pose-update' ? (Number.isFinite(frontHeight) ? frontHeight : 1.4) : -0.1;
  return {
    yaw: (yaw * 180) / Math.PI,
    source: head.source,
    position: new BS.Vector3(p.x + Math.sin(yaw) * d, p.y + lift, p.z + Math.cos(yaw) * d)
  };
}

/**
 * Checks whether the player's head has rotated more than 45 degrees away from the panel.
 */
export function lookedAway(panel: PanelState): boolean {
  const now = frontPose(panel, true);
  if (!now || panel.frontYaw === undefined) return false;
  const diff = Math.abs((((now.yaw - panel.frontYaw) % 360) + 540) % 360 - 180);
  return diff > 45;
}

/**
 * Calculates the position and yaw angle to place the panel just above karaoke's Singers button.
 */
export function singerPose(panel: PanelState): { yaw: number; position: BSVector3 } | null {
  const s = panel.core.singerPose || singerPoseFromLayout(panel);
  if (!s || !s.position) return null;
  const q = s.rotation;
  let yaw = 0;
  if (q) {
    // The button's forward (+Z) flattened onto the floor.
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    if (Math.abs(fx) + Math.abs(fz) > 1e-6) yaw = (Math.atan2(fx, fz) * 180) / Math.PI;
    // The panel is seen from its -Z, like the button's front. The button reads from both
    // sides, so a player on its back (+Z) side gets the panel turned round to face them.
    const head = panel.core.headPose();
    if (head && head.position && (head.position.x - s.position.x) * fx + (head.position.z - s.position.z) * fz > 0) yaw += 180;
  }
  return { yaw, position: new BS.Vector3(s.position.x, s.position.y, s.position.z) };
}

// The Singers button's world pose from its settings, for when Unity hasn't reported it (it
// only does when the button moves): its own values, or offsets from the buttons under the screen.
export function singerPoseFromLayout(panel: PanelState): PoseSample | null {
  const l = panel.core.singerLayout;
  if (!l || !l.position) return null;
  const v = (o: BSVector3): Vec3Tuple => [o.x, o.y, o.z];
  let pos = v(l.position);
  let q = qEuler(l.rotation);
  if (!l.world && l.parent) {
    const P = l.parent;
    const sc = v(P.scale);
    const pq = qEuler(P.rotation);
    const r = qRotate(pq, [pos[0] * sc[0], pos[1] * sc[1], pos[2] * sc[2]]);
    pos = [P.position.x + r[0], P.position.y + r[1], P.position.z + r[2]];
    q = qMul(pq, q);
  }
  return { position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: q[0], y: q[1], z: q[2], w: q[3] } };
}
