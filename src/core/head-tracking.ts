// Where the viewer's head is.

import type { BSGameObject, BSQuaternion, BSUnityTransform, BSVector3, HeadPose, PoseSample } from '../shared';
import type { CoreState } from './types';

// ---------------------------------------------------------------- spatial volume
// With `spatial` on, the volume fades with the local player's distance from the screen. The
// SDK sends the head's world position as pose-update, only while the player moves.

// Keeps the local player's latest head pose (world space), for opening the panel in front of them.
export function trackHead(core: CoreState): void {
  const scene = core.banterScene();
  if (!scene || core.onHeadPose) return;
  core.onHeadPose = (e: { detail?: { head?: PoseSample } }) => {
    const head = e && e.detail && e.detail.head;
    if (head && head.position && head.rotation) core.lastHead = head;
  };
  if (scene.On) scene.On('pose-update', core.onHeadPose);
}

// An empty object on the local player's head. Unity reports where it is in the world, which is
// more dependable than pose-update (whose values didn't match the world on Quest: the panel
// opened behind the player and low).
// The SDK drops attachments when the player leaves, so the marker is removed then and made
// again when they come back, as the hand controls are.
export async function setupHeadMarker(core: CoreState): Promise<void> {
  const scene = core.banterScene();
  if (core.headMarker || core.destroyed || !scene || !core.inWorld()) return;
  if (!core.onHeadUserLeft) {
    core.onHeadUserLeft = (e: { detail?: { isLocal?: boolean } }) => {
      if (e && e.detail && e.detail.isLocal) core.removeHeadMarker();
    };
    core.onHeadUserJoined = (e: { detail?: { isLocal?: boolean } }) => {
      if (!(e && e.detail && e.detail.isLocal) || core.headMarker) return;
      // A moment after joining, as for the hand controls, so the SDK is ready.
      clearTimeout(core.headRejoinTimer);
      core.headRejoinTimer = setTimeout(
        () => core.setupHeadMarker().catch(err => console.warn('[Core] Could not follow the head:', err)),
        5000
      );
    };
    if (scene.On) {
      scene.On('user-left', core.onHeadUserLeft);
      scene.On('user-joined', core.onHeadUserJoined);
    }
  }
  const uid = (scene.localUser && scene.localUser.uid) || (window.user && window.user.id);
  if (!uid) return;
  const go = await core.makeObject('FireVPlayer_HeadMarker');
  if (core.headMarker || core.destroyed) {
    core.destroyObject(go);
    return;
  }
  core.headMarker = go;
  if (typeof BS.AttachedObject === 'function') {
    const head = BS.AvatarBoneName && BS.AvatarBoneName.HEAD !== undefined ? BS.AvatarBoneName.HEAD : 0;
    const attached = await core.addComponent(go, new BS.AttachedObject({ uid, avatarAttachmentPoint: head }));
    if (core.headMarker !== go) return; // removed meanwhile
    await attached.Attach(uid);
  } else if (
    typeof scene.LegacyAttachObject === 'function' &&
    BS.LegacyAttachmentPosition &&
    BS.LegacyAttachmentPosition.HEAD !== undefined
  ) {
    await scene.LegacyAttachObject(go, uid, BS.LegacyAttachmentPosition.HEAD);
  } else {
    console.log('[Core] No way to attach to the head here, so the panel uses pose-update.');
    return;
  }
  if (core.headMarker !== go) return;
  if (typeof go.WatchTransform !== 'function' || !(BS.PN || BS.PropertyName)) return;
  try {
    await watchHead(core, go);
  } catch (e) {
    console.warn('[Core] Could not watch the head marker:', e);
    return;
  }
  core.headWatched = go;
  console.log('[Core] Following the head.');
  core.syncHeadWatch();
}
async function watchHead(core: CoreState, go: BSGameObject): Promise<void> {
  const PN = (BS.PN || BS.PropertyName)!;
  await go.WatchTransform!([PN.position, PN.rotation], t => {
    if (core.headMarker !== go || !t || !t.position) return;
    core.headMarkerPose = { position: t.position, rotation: t.rotation };
    core.updateSpatialVolume(t.position);
  });
}

// Has Unity report the head only while it's used: for the distance fade when this page does it,
// and while the playlist panel is open. Each report is a message to this page for every frame the
// player moves. Only where the pose can be read when it's needed (freshHeadPose); otherwise the
// last report is all there is, so they go on. Asking again brings where the head is now.
export function syncHeadWatch(core: CoreState): void {
  const go = core.headMarker;
  if (!go || core.destroyed || typeof go.WatchTransform !== 'function') return;
  const U = typeof BS !== 'undefined' && BS.Unity;
  const readable = !!(U && U.Transform && typeof go.GetComponentAsync === 'function');
  const want = !readable || core.fadesVolume() || !!(core.playlistPanel && core.playlistPanel.visible);
  if (core.headWatched === undefined || (core.headWatched === go) === want) return;
  core.headWatched = want ? go : null;
  // Stopping isn't waited for: older apps never answer it.
  Promise.resolve()
    .then(() => (want ? watchHead(core, go) : go.WatchTransform!([], () => {})))
    .catch(e => {
      if (!want) return;
      if (core.headWatched === go) core.headWatched = null; // tried again at the next look
      console.warn('[Core] Could not watch the head marker:', e);
    });
}
export function removeHeadMarker(core: CoreState): void {
  clearTimeout(core.headRejoinTimer);
  if (core.headMarker) core.destroyObject(core.headMarker);
  core.headMarker = null;
  core.headWatched = undefined; // the next marker's first watch sets it
  core.headMarkerPose = null; // so headPose() uses pose-update until the new marker reports
}

// Keeps this[key] = { position, rotation } in world space as Unity moves the object.
export async function watchWorldPose(core: CoreState, go: BSGameObject, key: 'handPose'): Promise<void> {
  const PN = BS.PN || BS.PropertyName;
  if (!go || typeof go.WatchTransform !== 'function' || !PN) return;
  try {
    await go.WatchTransform([PN.position, PN.rotation], t => {
      if (t && t.position) core[key] = { position: t.position, rotation: t.rotation };
    });
  } catch (e) {
    console.warn(`[Core] Could not watch ${go.name}:`, e);
  }
}

// The local player's head in world space: from the head marker when it reports, else pose-update.
export function headPose(core: CoreState): HeadPose | null {
  const m = core.headMarkerPose;
  if (m && m.position) return Object.assign({ source: 'marker' }, m);
  return core.lastHead ? Object.assign({ source: 'pose-update' }, core.lastHead) : null;
}

// The head's pose read from Unity at this moment, where the app's typed API (BS.Unity) allows:
// the marker's reports can be a moment old, and a panel opened on a stale pose opens where the
// player was looking, not where they look now. Falls back to headPose().
export async function freshHeadPose(core: CoreState): Promise<HeadPose | null> {
  const marker = core.headMarker;
  const U = typeof BS !== 'undefined' && BS.Unity;
  try {
    if (marker && U && U.Transform && typeof marker.GetComponentAsync === 'function') {
      if (core.headTransformOf !== marker) {
        core.headTransform = await marker.GetComponentAsync<BSUnityTransform>(U.Transform);
        core.headTransformOf = marker;
      }
      const t = core.headTransform;
      if (t) {
        const [position, rotation]: [BSVector3 | null, BSQuaternion | null] = await Promise.all([
          t.GetPosition(),
          t.GetRotation()
        ]);
        if (position && rotation && core.headMarker === marker) core.headMarkerPose = { position, rotation };
      }
    }
  } catch (e) {
    // Not reported at the moment (see syncHeadWatch), so the pose kept may be old: pose-update's instead.
    if (core.headWatched === null) core.headMarkerPose = null;
  }
  return core.headPose();
}
