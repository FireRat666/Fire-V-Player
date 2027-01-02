// 2D or 3D sound, and the fade with distance.

import type { BSVector3, PoseSample } from '../shared';
import { AUDIO_CHECK_MS, AUDIO_PREF_KEY, FADE_PREF_KEY } from './constants';
import type { CoreState } from './types';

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
