// Grab handle setup, panel placement (home / front / singer / fixed rows), local transform tracking, and open/close/toggle.

import { currentStart, refresh, stopPreview } from './actions';
import { closeBrowse, closeDonate } from './browse';
import { build, checkAlive, resetScroll } from './build-views';
import { endPanelDrag, watchHands } from './drag';
import type { BSGameObject, BSVector3, PoseSample, QuatTuple, Vec3Tuple } from './external';
import { showLog } from './logs-qr';
import { poseOf, qEuler, qMul, qRotate, toUnityEuler, toUnityPos, vec3, withTimeout } from './math';
import { updateTime } from './render';
import type { FixedPlace, PanelState, Pose } from './types';

type LocalPoseKey = 'moverLocal' | 'rootLocal';
type LocalTurnKey = 'moverLocalTurn' | 'rootLocalTurn';

// Makes the mover the handle players pick up to carry the panel, as in the SDK docs: a shape,
// a collider, a Rigidbody, then Grababble (which adds the grab handle, a WorldObject and
// HeldEvents, and puts it on the Grabbable layer). The panel is the handle's child, so Unity
// carries it along. Without the Rigidbody and WorldObject the grab held on to the world like a
// climbing hold and pulled the player instead.
// The handle is a small ball. Its Rigidbody is kinematic except while it's held (as the World
// Space Locator's is), so a player walking into the panel or the ball can't push it about.
export async function addGrabHandle(panel: PanelState): Promise<void> {
  if (!BS.Rigidbody || !(BS.Grababble || BS.GrabHandle) || !BS.BoxCollider) {
    console.log('[PlaylistPanel] This client has no Rigidbody / Grababble, so the panel is not grabbable.');
    return;
  }
  const T = 15000;
  const handle = panel.mover!;
  const radius = 0.045;
  if (BS.Sphere) {
    await withTimeout(handle.AddComponent(new BS.Sphere({ radius, widthSegments: 24, heightSegments: 16 })), T, 'Adding the handle shape');
  } else if (BS.Box) {
    await withTimeout(handle.AddComponent(new BS.Box({ width: radius * 2, height: radius * 2, depth: radius * 2 })), T, 'Adding the handle shape');
  }
  if (BS.Material) {
    await withTimeout(
      handle.AddComponent(new BS.Material({ shaderName: 'Unlit/Diffuse', color: new BS.Vector4(0.85, 0.87, 0.9, 1) })),
      T,
      'Adding the handle material'
    );
  }
  // A little bigger than the ball, so it's easy to take hold of.
  if (BS.SphereCollider) {
    await withTimeout(handle.AddComponent(new BS.SphereCollider({ isTrigger: false, radius: radius + 0.015 })), T, 'Adding the handle collider');
  } else {
    await withTimeout(
      handle.AddComponent(
        new BS.BoxCollider({
          isTrigger: false,
          size: new BS.Vector3((radius + 0.015) * 2, (radius + 0.015) * 2, (radius + 0.015) * 2)
        })
      ),
      T,
      'Adding the handle collider'
    );
  }
  checkAlive(panel);
  // No gravity, and it only turns around the vertical, so the panel stays upright while held.
  panel.body =
    (await withTimeout(
      handle.AddComponent(
        new BS.Rigidbody({
          mass: 1,
          drag: 2,
          angularDrag: 10,
          useGravity: false,
          isKinematic: true,
          freezeRotationX: true,
          freezeRotationZ: true
        })
      ),
      T,
      'Adding the handle Rigidbody'
    )) || null;
  checkAlive(panel);
  // Each player's panel is their own, so its network id is too: no one else's handle matches it.
  const scene = panel.core.banterScene && panel.core.banterScene();
  const uid = (scene && scene.localUser && scene.localUser.uid) || (window.user && window.user.id) || Math.random().toString(36).slice(2);
  if (typeof handle.SetNetworkId === 'function') {
    try {
      await withTimeout(handle.SetNetworkId(`FireVPlayer_PlaylistHandle_${uid}`), T, 'Naming the handle');
    } catch (e) {}
  }
  const soft = BS.BSGrabType && BS.BSGrabType.Soft !== undefined ? BS.BSGrabType.Soft : 3;
  if (BS.Grababble) {
    await withTimeout(handle.AddComponent(new BS.Grababble({ grabType: soft, grabRadius: 0.01 })), T, 'Making the handle grabbable');
  } else if (BS.GrabHandle) {
    if (typeof handle.SetLayer === 'function') {
      await withTimeout(handle.SetLayer((BS.L && BS.L.Grabbable) || 20), T, 'Moving the handle to the Grabbable layer');
    }
    await withTimeout(handle.AddComponent(new BS.GrabHandle({ grabType: soft, grabRadius: 0.01 })), T, 'Adding the grab handle');
  }
  checkAlive(panel);
  // Where Unity has the handle, so a drag on the bar starts from where a carry left it. Not
  // waited for past T: the panel works without it (a drag then starts from where it was put).
  await withTimeout(watchMover(panel), T, 'Watching the handle').catch(e =>
    console.warn('[PlaylistPanel] Could not watch the handle, so a drag after carrying it may start from where it was:', e)
  );
  // Once carried, the screen's Playlist button brings it back beside the screen.
  handle.On('grab', () => {
    panel.held = true;
    panel.grabs = (panel.grabs || 0) + 1; // a drag starting meanwhile leaves the panel where it's dropped
    panel.placement = 'moved';
    panel.moverCarried = true;
    endPanelDrag(panel);
    setKinematic(panel, false);
  });
  handle.On('drop', () => {
    panel.held = false;
    stopDrift(panel);
    setKinematic(panel, true);
  });
  console.log('[PlaylistPanel] The ball under the panel can be grabbed to carry it.');
}

export function setKinematic(panel: PanelState, on: boolean): void {
  const b = panel.body;
  if (!b) return;
  try {
    b.isKinematic = on;
  } catch (e) {}
}

// Keeps the mover's world pose as Unity reports it (it changes when the ball is carried).
// One registration at a time: a call while one is on its way shares it; once it's taken, none
// again; one that failed leaves the next call to try again.
export function watchMover(panel: PanelState): Promise<void> {
  const go = panel.mover;
  const PN = BS.PN || BS.PropertyName;
  if (!go || typeof go.WatchTransform !== 'function' || !PN || panel.watchedMover === go) return Promise.resolve();
  if (panel.watchingMover && panel.watchingMover.go === go) return panel.watchingMover.p;
  const watch = go.WatchTransform.bind(go);
  const p = Promise.resolve()
    .then(() =>
      watch([PN.position, PN.rotation], t => {
        if (panel.mover === go && t && t.position && t.rotation) {
          panel.moverWorld = { position: t.position, rotation: t.rotation };
        }
      })
    )
    .then(
      () => {
        panel.watchedMover = go;
      },
      e => {
        console.warn('[PlaylistPanel] Could not watch the handle, so a drag after carrying it may start from where it was:', e);
      }
    )
    .then(() => {
      if (panel.watchingMover && panel.watchingMover.p === p) panel.watchingMover = null;
    });
  panel.watchingMover = { go, p };
  return p;
}

// The mover's pose in the root's space: as this script last put it, or, after a carry, from
// the world pose Unity reports, turned into the root's space.
export function moverLocalPose(panel: PanelState): Pose | null {
  const m = panel.moverLocal;
  const w = panel.moverWorld;
  const r = panel.rootLocal;
  if (panel.moverCarried && w && r) {
    const inv: QuatTuple = [-r.q[0], -r.q[1], -r.q[2], r.q[3]];
    const pos = qRotate(inv, [w.position.x - r.pos[0], w.position.y - r.pos[1], w.position.z - r.pos[2]]);
    const q = qMul(inv, [w.rotation.x, w.rotation.y, w.rotation.z, w.rotation.w]);
    return { pos, q };
  }
  return m ? { pos: m.pos.slice() as Vec3Tuple, q: m.q.slice() as QuatTuple } : null;
}

// Stops the panel sliding on after it's let go or moved by script.
export function stopDrift(panel: PanelState): void {
  const b = panel.body;
  if (!b) return;
  try {
    b.velocity = new BS.Vector3(0, 0, 0);
    b.angularVelocity = new BS.Vector3(0, 0, 0);
  } catch (e) {}
}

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
 * Moves the panel root GameObject to show (shownPos) or hide (hiddenPos) it.
 */
export async function moveTo(panel: PanelState, pos: BSVector3 | undefined): Promise<void> {
  const o = panel.panelObj;
  if (!o || !pos) return;
  await setLocal(panel, o, pos, null);
}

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

// Unity reports the player's hands and head only while something here uses them (each report is a
// message to this page for every frame they move): the hands while the panel is open, for its drag bar.
export function followPlayer(panel: PanelState): void {
  watchHands(panel);
  if (typeof panel.core.syncHeadWatch === 'function') panel.core.syncHeadWatch();
}
