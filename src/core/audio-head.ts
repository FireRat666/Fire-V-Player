// Head tracking, head attachment marker, spatial distance volume fade,
// and 2D/3D Unity AudioSource speaker configuration.

import type {
  BSGameObject,
  BSQuaternion,
  BSUnityAudioSource,
  BSUnityGameObject,
  BSUnityTransform,
  BSVector3,
  HeadPose,
  PoseSample
} from '../shared';
import { AUDIO_CHECK_MS, AUDIO_PREF_KEY, FADE_PREF_KEY } from './constants';
import type { CoreState, SpeakerPlace } from './types';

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

export function setupSpatial(core: CoreState): void {
  const scene = core.banterScene();
  if (!scene || core.onPoseUpdate) return;
  core.loadAudioPref();
  core.spatialSentAt = Date.now();
  core.onPoseUpdate = (e: { detail?: { head?: PoseSample } }) => {
    // The head marker when it reports (pose-update's values don't match the world on Quest, see
    // setupHeadMarker); its own reports also update the fade.
    const marker = core.headMarkerPose;
    const head = marker && marker.position ? marker : e && e.detail && e.detail.head;
    core.updateSpatialVolume(head && head.position);
  };
  if (scene.On) scene.On('pose-update', core.onPoseUpdate);
  if ((core.audioMode() === '2d' || core.hasAudioPosition()) && !core.canSetSpeakers()) {
    console.warn(
      '[Core] audio-3d="false" (2D) and the audio positions need the SDK\'s typed API (BS.Unity), which this app doesn\'t have: they do nothing here.'
    );
  }
  // Looks at the speakers often for a while after the screen or the choice changes (the SDK
  // makes them as the sound starts), then only now and then: each look is a search of the
  // screen's children in Unity, which a Quest in a heavy world shouldn't do every second.
  core.audioTimer = setInterval(() => {
    core.audioTick = (core.audioTick || 0) + 1;
    if (Date.now() < (core.audioBusyUntil || 0) || core.audioTick % 6 === 0) core.applyAudio(false);
  }, AUDIO_CHECK_MS);
}

// Fades the volume for the head at `position` (world space), at most every 500 ms, and sends it
// only when the volume heard changes. `now` skips the wait (the sound setting just changed).
export function updateSpatialVolume(core: CoreState, position: BSVector3 | null | undefined, now?: boolean): void {
  if (position) core.spatialHead = position;
  position = position || core.spatialHead;
  if (core.blocked) return;
  const at = Date.now();
  if (!now && at - (core.spatialSentAt || 0) <= 500) return;
  core.spatialSentAt = at;
  if (core.fadesVolume() && position) {
    const from = core.audioWorldPosition();
    const minDistance = Number(core.params['spatial-min-distance']);
    const maxDistance = Number(core.params['spatial-max-distance']);
    const a = position.x - from.x;
    const b = position.y - from.y;
    const c = position.z - from.z;
    const distance = Math.sqrt(a * a + b * b + c * c);
    const fade = Math.max(0, Math.min(1, (maxDistance - (distance - minDistance)) / maxDistance));
    core.spatialFade = Number.isFinite(fade) ? fade : 1;
  } else {
    core.spatialFade = 1;
  }
  const roundedVolume = core.heardVolume();
  // Nothing to send before the first fade: the screen starts at the volume setting.
  if (core.tempVolume != roundedVolume && (core.tempVolume !== undefined || core.fadesVolume())) {
    // Rejected while there's no screen yet, which is fine: the next pose tries again.
    Promise.resolve(core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: roundedVolume, type: 'spatial' })).catch(
      () => {}
    );
  }
  core.tempVolume = roundedVolume;
}

// ---------------------------------------------------------------- 2D or 3D sound
// The `audio-3d` setting (`true` = 3D, `false` = 2D), or the viewer's own choice in the panel:
//   2d    the same in both ears.
//   3d    from where the screen is (or `audio-position`).
// Whether it gets quieter with distance is the separate `spatial` setting (see fadeOn), between
// spatial-min-distance and spatial-max-distance past it, for both.
// 2d and 3d are real where the sound plays through Unity Audio Sources the page can reach with
// the SDK's typed API (BS.Unity): a BS Browser's speakers on PC, and the world's video player
// on PC and Quest. Elsewhere (a BS Browser on Quest, whose page plays its own sound, and the
// space-page screen) the sound stays as the SDK plays it.
export function audioMode(core: CoreState): '2d' | '3d' {
  if (core.viewerAudio === '2d' || core.viewerAudio === '3d') return core.viewerAudio;
  return String(core.params['audio-3d']).toLowerCase() === 'false' ? '2d' : '3d';
}

// Where the sound comes from, in Unity's axes: `audio-position`, else the screen. A speaker
// that plays both sides (a browser's) goes here; it can't be split between the left and right
// places, which are for speakers that play one side each (the video player's).
export function audioWorldPosition(core: CoreState): BSVector3 {
  const p = core.vec3(core.params['audio-position'], null) || core.vec3(core.params.position, [0, 0, 0]);
  return { x: p[0], y: p[1], z: -p[2] };
}

// `audio-position-left` or `audio-position-right` in Unity's axes, or null.
export function audioSidePosition(core: CoreState, side: string): BSVector3 | null {
  const p = core.vec3(core.params['audio-position-' + side], null);
  return p ? { x: p[0], y: p[1], z: -p[2] } : null;
}

export function hasAudioPosition(core: CoreState): boolean {
  return !!(core.vec3(core.params['audio-position'], null) || core.audioSidePosition('left') || core.audioSidePosition('right'));
}

// Whether this app lets a page set speakers at all: the SDK's typed API (BS.Unity).
export function canSetSpeakers(): boolean {
  const U = typeof BS !== 'undefined' && BS.Unity;
  return !!(U && U.AudioSource);
}

// Whether the sound chosen needs speakers the page can set (see applyAudio).
export function wantsRealAudio(core: CoreState): boolean {
  return core.canSetSpeakers() && (core.audioMode() === '2d' || core.hasAudioPosition());
}

// Whether the sound gets quieter with distance: the `spatial` setting, or the viewer's own
// choice in the panel. It's separate from 2D or 3D, so either can fade or not.
export function fadeOn(core: CoreState): boolean {
  return core.viewerFade ? core.viewerFade === 'on' : core.params.spatial === 'true';
}

// Whether this page fades the volume by distance itself. Real 3D sound is faded by Unity.
export function fadesVolume(core: CoreState): boolean {
  return core.fadeOn() && !(core.audioMode() === '3d' && core.realAudio);
}

export function loadAudioPref(core: CoreState): '2d' | '3d' {
  try {
    const saved = localStorage.getItem(AUDIO_PREF_KEY);
    if (saved === '2d' || saved === '3d') core.viewerAudio = saved;
    const fade = localStorage.getItem(FADE_PREF_KEY);
    if (fade === 'on' || fade === 'off') core.viewerFade = fade;
  } catch (e) {}
  return core.audioMode();
}

// 'on' or 'off'. The snippet's own `spatial` setting isn't kept as the viewer's choice, so a
// viewer who agrees with it follows the space if its setting changes.
export function setFade(core: CoreState, fade: string): void {
  if (core.blocked) return;
  const space = core.params.spatial === 'true' ? 'on' : 'off';
  core.viewerFade = (fade === 'on' || fade === 'off') && fade !== space ? fade : null;
  try {
    if (core.viewerFade) localStorage.setItem(FADE_PREF_KEY, core.viewerFade);
    else localStorage.removeItem(FADE_PREF_KEY);
  } catch (e) {}
  core
    .applyAudio(true)
    .then(() => core.showToast(`Distance fade: ${core.fadeOn() ? 'on' : 'off'}${core.viewerFade ? '' : " (the space's setting)"}`, 4000));
}

export function fadeLabel(core: CoreState): string {
  return (core.fadeOn() ? 'On' : 'Off') + (core.viewerFade ? '' : ' (default)');
}

// The distances real 3D sound fades between; with the fade off, too far away to matter.
export function audioFadeRange(core: CoreState): [number, number] {
  if (!core.fadeOn()) return [100000, 100001];
  const min = Math.max(0.01, Number(core.params['spatial-min-distance']) || 0.01);
  return [min, min + Math.max(0.01, Number(core.params['spatial-max-distance']) || 0.01)];
}

// '2d' or '3d'. The snippet's own `audio-3d` setting isn't kept as the viewer's choice, so a
// viewer who agrees with it follows the space if its setting changes.
export function setAudioMode(core: CoreState, mode: string): void {
  if (core.blocked) return;
  const space = String(core.params['audio-3d']).toLowerCase() === 'false' ? '2d' : '3d';
  core.viewerAudio = (mode === '2d' || mode === '3d') && mode !== space ? mode : null;
  try {
    if (core.viewerAudio) localStorage.setItem(AUDIO_PREF_KEY, core.viewerAudio);
    else localStorage.removeItem(AUDIO_PREF_KEY);
  } catch (e) {}
  core.updateScreen(); // the space-page screen can't do 2D, a browser can
  core.applyAudio(true).then(() => {
    const now = core.audioMode();
    // Say so when this app can't do it, so nobody thinks they're hearing what they chose.
    if (!core.canSetSpeakers()) {
      return core.showToast(
        `This app can't change where sound comes from yet, so ${now.toUpperCase()} does nothing here.`,
        7000
      );
    }
    core.showToast(`Sound: ${now.toUpperCase()}${core.viewerAudio ? '' : " (the space's setting)"}`, 4000);
  });
}

export function audioModeLabel(core: CoreState): string {
  return core.audioMode().toUpperCase() + (core.viewerAudio ? '' : ' (default)');
}

// The object whose children are the speakers of whatever is playing, or null when there are
// none the page can reach (the space-page screen, or no SDK with BS.Unity).
export function audioScreenObject(core: CoreState): BSGameObject | null {
  const U = typeof BS !== 'undefined' && BS.Unity;
  if (!U || !U.AudioSource) return null;
  const go = core.nativeScreen
    ? core.nativeScreen.go
    : core.browser && !core.browser.surface
      ? core.browser.go
      : null;
  return go && typeof go.GetComponentsInChildrenAsync === 'function' ? go : null;
}

// Sets the screen's speakers to the sound chosen. The SDK makes new speakers whenever a video
// or the page's sound starts, so this runs every few seconds: it sets them again when they,
// the screen or the choice have changed (`force`: now), and every fifth look anyway.
export async function applyAudio(core: CoreState, force?: boolean): Promise<void> {
  if (force) core.audioBusyUntil = Date.now() + 20000;
  if (core.destroyed || core.audioApplying) {
    if (force) core.audioAgain = true;
    return;
  }
  core.audioApplying = true;
  try {
    const mode = core.audioMode();
    const browser = core.browser;
    // A BS Browser's own fade, which its speakers get as the SDK makes them.
    if (browser && browser.component && !browser.surface && ('rolloffMode' in browser.component || core.modernSdk())) {
      const linear = mode === '3d' && core.fadeOn();
      const [min, max] = core.audioFadeRange();
      const fade = linear ? `2|${min}|${max}` : '0';
      if (browser.audioFade !== fade) {
        browser.audioFade = fade;
        browser.component.rolloffMode = linear ? 2 : 0; // the SDK's Linear and Flat
        if (linear) {
          browser.component.maxDistance = max;
          browser.component.minDistance = min;
        }
      }
    }
    const go = core.audioScreenObject();
    const moved = core.hasAudioPosition();
    let real = false;
    if (go) {
      let sources: BSUnityAudioSource[] = [];
      try {
        sources = (await go.GetComponentsInChildrenAsync!<BSUnityAudioSource>(BS.Unity!.AudioSource)) || [];
      } catch (e) {
        sources = [];
      }
      const p = core.params;
      // The speakers by their handles (a Unity object's id, never reused), so a new set of the same
      // number is set at once too, not on the fifth look; just the number where there are none.
      const ids = sources.map(s => s && (s.handle != null ? s.handle : s.unityId));
      const speakers = ids.every(id => id != null) ? ids.join(',') : sources.length;
      const key = `${mode}|${core.fadeOn()}|${
        moved ? [p['audio-position'], p['audio-position-left'], p['audio-position-right']].join('/') : ''
      }|${speakers}`;
      core.audioLooks = (core.audioLooks || 0) + 1;
      if (sources.length && (force || core.audioTouched !== go || core.audioKey !== key || core.audioLooks % 5 === 0)) {
        const places = await core.speakerPlaces(go, sources.length);
        const set = await Promise.all(sources.map((source, i) => core.setSpeaker(source, mode, moved, places[i])));
        core.audioSides = set.map(r => r.label);
        core.audioSet = set.some(r => r.side !== 'failed'); // at least one speaker took it
        if (core.audioTouched !== go || core.audioKey !== key) {
          console.log(
            `[Core] Sound: ${mode}${moved ? ', placed' : ''}, on ${sources.length} speaker(s): ${(core.audioSides || []).join(', ')}.`
          );
        }
        core.audioTouched = go;
        core.audioKey = key;
      }
      // Only speakers that took the setting count: if every one failed, the page keeps fading.
      real = sources.length > 0 && core.audioTouched === go && !!core.audioSet;
    }
    // Unity fades real 3D sound, so this page's own fade stops (and starts again without it).
    if (real !== !!core.realAudio || force) {
      core.realAudio = real;
      core.updateSpatialVolume(null, true);
    }
  } catch (e) {
    console.warn('[Core] Could not set the sound:', e);
  } finally {
    core.audioApplying = false;
    core.syncHeadWatch(); // Unity may do the fade now, or no longer
    if (core.audioAgain) {
      core.audioAgain = false;
      core.applyAudio(true);
    }
  }
}

// One Unity Audio Source: 2D or 3D, how it fades, and where it is.
export async function setSpeaker(
  core: CoreState,
  sourceRaw: unknown,
  mode: '2d' | '3d',
  moved: boolean,
  place: SpeakerPlace | undefined
): Promise<{ side: string; label: string }> {
  const source = sourceRaw as BSUnityAudioSource;
  try {
    await source.SetSpatialBlend(mode === '3d' ? 1 : 0);
    if (mode === '3d' && core.nativeScreen) {
      // A BS Browser sets its speakers' fade itself (see applyAudio); the video player's get it here.
      const [min, max] = core.audioFadeRange();
      const modes = BS.Unity && BS.Unity.AudioRolloffMode;
      await source.SetRolloffMode(modes && modes.Linear !== undefined ? modes.Linear : 1);
      // Unity keeps the minimum at or below the maximum, so the minimum goes down first.
      await source.SetMinDistance(0.01);
      await source.SetMaxDistance(max);
      await source.SetMinDistance(min);
    }
    // The left and right speakers (the SDK names them: "Video Sound FrontLeft"...) go to their
    // own places when they have one; a speaker that plays both sides goes between them.
    const name = String(place ? place.name : typeof source.GetName === 'function' ? await source.GetName() : '');
    const side = /left/i.test(name) ? 'left' : /right/i.test(name) ? 'right' : 'both';
    if (moved) {
      const at = (side !== 'both' && core.audioSidePosition(side)) || core.audioWorldPosition();
      const transform = place ? place.transform : await core.speakerTransform(source);
      if (transform) await transform.SetPosition(new BS.Vector3(at.x, at.y, at.z));
      else if (!core.audioWarned) {
        core.audioWarned = true;
        console.warn('[Core] This app gives no way to move a speaker.');
      }
    }
    return { side, label: `${name || 'speaker'} (${side})` };
  } catch (e) {
    if (!core.audioWarned) {
      core.audioWarned = true;
      console.warn('[Core] Could not set a speaker:', e);
    }
    return { side: 'failed', label: 'failed' };
  }
}

// The speakers' Transforms and names under the screen object, in the speakers' order: the SDK
// names them ("OraSpeaker" for a browser's, "Video Sound FrontLeft"... for the video player's).
// Empty when they can't be matched to the `count` speakers found.
export async function speakerPlaces(go: BSGameObject, count: number): Promise<SpeakerPlace[]> {
  try {
    const all = (await go.GetComponentsInChildrenAsync!<BSUnityTransform>(BS.Unity!.Transform)) || [];
    const named = await Promise.all(
      all.map(async transform => ({
        transform,
        name: String(typeof transform.GetName === 'function' ? await transform.GetName() : '')
      }))
    );
    const speakers = named.filter(
      (p): p is SpeakerPlace => /speaker|sound/i.test(p.name) && typeof p.transform.SetPosition === 'function'
    );
    return speakers.length === count ? speakers : [];
  } catch (e) {
    return [];
  }
}

// A speaker's Transform from the speaker itself, where the app's typed API gives it.
export async function speakerTransform(
  sourceRaw: unknown
): Promise<{ SetPosition(pos: BSVector3): Promise<void> | void } | null> {
  const source = sourceRaw as BSUnityAudioSource | null;
  const callGetTransform = async (
    o: { GetTransform?: () => Promise<BSUnityTransform | null> | BSUnityTransform | null } | null | undefined
  ): Promise<BSUnityTransform | null> => (o && typeof o.GetTransform === 'function' ? await o.GetTransform() : null);
  const callGetGameObject = async (
    o: { GetGameObject?: () => Promise<BSUnityGameObject | null> | BSUnityGameObject | null } | null | undefined
  ): Promise<BSUnityGameObject | null> => (o && typeof o.GetGameObject === 'function' ? await o.GetGameObject() : null);
  let t = await callGetTransform(source);
  if (!t) {
    const go = await callGetGameObject(source);
    t =
      (await callGetTransform(go)) ||
      (go && typeof go.GetComponentAsync === 'function' && BS.Unity && BS.Unity.Transform
        ? await go.GetComponentAsync<BSUnityTransform>(BS.Unity.Transform)
        : null);
  }
  return t && typeof t.SetPosition === 'function'
    ? (t as { SetPosition(pos: BSVector3): Promise<void> | void })
    : null;
}
