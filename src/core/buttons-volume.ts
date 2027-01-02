// Volume, mute, and skipping back and forward.

import { VOLUME_SAME_PRESS_MS, VOLUME_STEPS_DOWN, VOLUME_STEPS_UP, VOLUME_STREAK_MS } from './constants';
import type { CoreState } from './types';
import { volumeShare } from './world';

// ---------------------------------------------------------------- volume, mute, skip controls

export function setVolume(core: CoreState, isUp: boolean, amount?: number): void {
  if (isUp) {
    core.params.volume += amount || 1;
    if (core.params.volume > 100) {
      core.params.volume = 100;
    }
  } else {
    core.params.volume -= amount || 3;
    if (core.params.volume < 0) {
      core.params.volume = 0;
    }
  }
}

// The volume this viewer hears: the setting, faded by their distance while `spatial` is on, and
// scaled by the world's script (setVolumeScale).
export function heardVolume(core: CoreState): number {
  const fade = core.fadesVolume() && Number.isFinite(core.spatialFade) ? (core.spatialFade as number) : 1;
  return Math.round(core.params.volume * fade * volumeShare().scale);
}

/**
 * For world scripts: scales the volume heard here, such as fading the music out as the viewer
 * leaves a room. It multiplies the viewer's volume and any distance fade, and leaves their volume
 * setting as it is. It applies to every player on the page, and to ones made later, until the page
 * reloads. It can be called every frame: the screen is only told when the volume changes.
 */
export function setVolumeScale(scale: number): void {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) {
    console.warn('[Core] setVolumeScale needs a number from 0 to 1, so it was ignored.');
    return;
  }
  const share = volumeShare();
  share.used = true;
  share.scale = Math.max(0, Math.min(1, scale));
  share.cores.forEach(c => c.applyVolumeScale());
}

// Sends the screen the volume with the world's scale, when that changes it. A blocked viewer's
// stays full (see forceFullVolume); the scale is back with their next fade or volume change.
export function applyVolumeScale(core: CoreState): void {
  if (core.blocked || core.destroyed || !core.params) return;
  const volume = core.heardVolume();
  if (volume === core.tempVolume) return;
  // Rejected while there's no screen: the next one starts at this volume (see browserUrl).
  Promise.resolve(core.sendVolume('world')).catch(() => {});
}

// Sends the screen the volume this viewer hears. The buttons go through here, so with `spatial`
// on a press changes the faded volume; sending the setting itself was louder until the next
// head movement faded it again, which sounded like the volume dropping by itself.
export function sendVolume(core: CoreState, type?: string): Promise<void> | undefined {
  core.updateHandVolume();
  core.tempVolume = core.heardVolume();
  return core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: core.tempVolume, type });
}
export function setAbsoluteVolume(core: CoreState, amount: number): void {
  if (core.blocked) return;
  core.params.volume = amount;
  if (core.params.volume > 100) {
    core.params.volume = 100;
  } else if (core.params.volume < 0) {
    core.params.volume = 0;
  }
  core.sendVolume();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}
export function setVolumeIncrement(core: CoreState, amount: number): void {
  if (core.blocked) return;
  core.params.volume += amount;
  if (core.params.volume > 100) {
    core.params.volume = 100;
  } else if (core.params.volume < 0) {
    core.params.volume = 0;
  }
  core.sendVolume();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}
export function volume(core: CoreState, isUp: boolean): void {
  if (core.blocked) return;
  const step = core.volumeStep(isUp);
  if (step == null) return; // the same press again (see volumeStep)
  core.setVolume(isUp, step);
  if (isUp && core.params.mute == 'true') {
    core.params.mute = 'false';
    core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
    core.updateScreenButtons();
  }
  core.sendVolume();
  // The panel shows the volume, and the buttons under the screen change it too.
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

// How far a press of a volume button moves the volume: a small step at first, and a bigger one
// for each quick press after it the same way (VOLUME_STEPS_UP / VOLUME_STEPS_DOWN). A pause of
// VOLUME_STREAK_MS, or a press the other way, starts again from the small step. A second press
// within VOLUME_SAME_PRESS_MS is the same press arriving twice (pointer and trigger): null, so
// it doesn't move the volume again or make the next step bigger.
export function volumeStep(core: CoreState, isUp: boolean): number | null {
  const now = Date.now();
  const s = core.volumeStreak;
  const steps = isUp ? VOLUME_STEPS_UP : VOLUME_STEPS_DOWN;
  // The same press again keeps the streak as the first left it, its time too, so duplicates
  // don't stretch it past VOLUME_STREAK_MS.
  if (s && s.up === isUp && now - s.at < VOLUME_SAME_PRESS_MS) return null;
  let n = 0;
  if (s && s.up === isUp && now - s.at < VOLUME_STREAK_MS) n = s.n + 1;
  core.volumeStreak = { up: isUp, at: now, n };
  return steps[Math.min(n, steps.length - 1)];
}

// This viewer's volume from a slider (the panel's, the hand controls' bar), 0 to 100. Turning it
// up while muted unmutes, as the volume up button does.
export function setOwnVolume(core: CoreState, value: number): void {
  if (core.blocked) return;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return;
  const volume = Math.max(0, Math.min(100, n));
  const up = volume > core.params.volume;
  core.params.volume = volume;
  if (up && core.params.mute == 'true') {
    core.params.mute = 'false';
    core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
    core.updateScreenButtons();
  }
  core.sendVolume();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}
export function mute(core: CoreState): void {
  if (core.blocked) return;
  core.params.mute = core.params.mute == 'true' ? 'false' : 'true';
  core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
  core.updateScreenButtons();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}
export function back(core: CoreState): void {
  if (core.blocked) return;
  const isHostNow = core.player && core.player.host && window.user && core.player.host.id === window.user.id;
  // The host can only perform a global skip in playlist mode.
  // In karaoke mode, their skip is local, just like any other user.
  if (isHostNow && !core.isKaraoke) {
    // If the host skips, send a command to the server to sync everyone.
    core.sendMessage({ path: Commands.HOST_SKIP_BACK });
  } else {
    // If a regular user skips, or if the host is in karaoke mode, it's a local-only adjustment.
    core.sendBrowserMessage({ path: Commands.SKIP_BACK });
  }
}
export function forward(core: CoreState): void {
  if (core.blocked) return;
  const isHostNow = core.player && core.player.host && window.user && core.player.host.id === window.user.id;
  // The host can only perform a global skip in playlist mode.
  // In karaoke mode, their skip is local, just like any other user.
  if (isHostNow && !core.isKaraoke) {
    core.sendMessage({ path: Commands.HOST_SKIP_FORWARD });
  } else {
    core.sendBrowserMessage({ path: Commands.SKIP_FORWARD });
  }
}
export function vol(core: CoreState, num: number): void {
  if (core.blocked) return;
  core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: num });
}
