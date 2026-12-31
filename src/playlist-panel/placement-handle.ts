// The ball people pick the panel up by, and following where they carry it.

import { checkAlive } from './build-views';
import { endPanelDrag } from './drag';
import type { QuatTuple, Vec3Tuple } from './external';
import { qMul, qRotate, withTimeout } from './math';
import type { PanelState, Pose } from './types';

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
