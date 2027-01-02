// The screen's speakers in the world.

import type { BSGameObject, BSUnityAudioSource, BSUnityGameObject, BSUnityTransform, BSVector3 } from '../shared';
import type { CoreState, SpeakerPlace } from './types';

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
