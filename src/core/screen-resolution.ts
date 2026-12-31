// The screen's resolution: the world's, the viewer's own, and what the device can take.

import type { BSVector3 } from '../shared';
import {
  RESOLUTION_PREF_KEY,
  SCREEN_MAX_RESOLUTION,
  SCREEN_MIN_RESOLUTION,
  SCREEN_PIXELS_PER_M,
  SCREEN_RESOLUTIONS,
  SCREEN_STANDALONE_MAX_RESOLUTION,
  SCREEN_WIDTH_M
} from './constants';
import type { CoreState } from './types';

// ---------------------------------------------------------------- screen resolution
// `resolution` is the page's width in pixels (16:9). Each viewer can pick another in the panel,
// remembered on their device, as their screen is their own browser.
export function clampResolution(value: unknown): number | null {
  const w = Math.round(Number(value));
  if (!Number.isFinite(w) || w <= 0) return null;
  return Math.max(SCREEN_MIN_RESOLUTION, Math.min(SCREEN_MAX_RESOLUTION, w));
}
export function defaultResolution(core: CoreState): number {
  return core.clampResolution(core.params.resolution) || 1600;
}

// A standalone headset (Quest, Pico) or phone. The app's browser on a Quest gives a Windows
// user agent, so the platform is looked at too: "Linux aarch64" there, with Android as the
// user agent data's platform.
export function isStandaloneDevice(): boolean {
  try {
    const data = navigator.userAgentData;
    return (
      /Android|Quest|OculusBrowser|Pico|Mobile/i.test(navigator.userAgent || '') ||
      /Android|aarch64|arm/i.test(navigator.platform || '') ||
      !!(data && /Android/i.test(data.platform || ''))
    );
  } catch (e) {
    return false;
  }
}

// A standalone headset (Quest, Pico), not a phone. The Quest app's browser gives a Windows user
// agent on an ARM Linux platform, which no phone does: a phone says Android or Mobile.
export function isStandaloneHeadset(): boolean {
  try {
    const ua = navigator.userAgent || '';
    if (/Quest|OculusBrowser|Pico/i.test(ua)) return true;
    const data = navigator.userAgentData;
    return (
      !/Android|Mobile/i.test(ua) &&
      (/aarch64|arm/i.test(navigator.platform || '') || !!(data && /Android/i.test(data.platform || '')))
    );
  } catch (e) {
    return false;
  }
}

// The highest resolution a viewer can pick for themselves on this device (the snippet's own
// `resolution` still goes up to SCREEN_MAX_RESOLUTION for everyone).
export function viewerMaxResolution(core: CoreState): number {
  return core.isStandaloneDevice() ? SCREEN_STANDALONE_MAX_RESOLUTION : SCREEN_MAX_RESOLUTION;
}

// The panel's choices on this device, without the snippet's own (that's the "default" step).
export function screenResolutionChoices(core: CoreState): number[] {
  const max = core.viewerMaxResolution();
  return SCREEN_RESOLUTIONS.filter(w => w <= max && w !== core.defaultResolution());
}
export function screenResolution(core: CoreState): number {
  return core.viewerResolution || core.defaultResolution();
}
export function screenPageSize(core: CoreState): [number, number] {
  const w = core.screenResolution();
  return [w, Math.round((w * 9) / 16)];
}

// The screen object's scale: the snippet's, times what keeps the page SCREEN_WIDTH_M wide.
export function browserScale(core: CoreState): BSVector3 {
  const k = (SCREEN_WIDTH_M * SCREEN_PIXELS_PER_M) / core.screenPageSize()[0];
  const [x, y, z] = core.vec3(core.params.scale, [1, 1, 1]);
  return new BS.Vector3(x * k, y * k, z);
}
export function loadResolutionPref(core: CoreState): number {
  try {
    const saved = core.clampResolution(localStorage.getItem(RESOLUTION_PREF_KEY));
    if (saved) core.viewerResolution = Math.min(saved, core.viewerMaxResolution());
  } catch (e) {}
  return core.screenResolution();
}

// null goes back to the snippet's resolution.
export function setScreenResolution(core: CoreState, width: number | null): void {
  const picked = core.clampResolution(width);
  const w = picked && Math.min(picked, core.viewerMaxResolution());
  core.viewerResolution = w && w !== core.defaultResolution() ? w : null;
  try {
    if (core.viewerResolution) localStorage.setItem(RESOLUTION_PREF_KEY, String(core.viewerResolution));
    else localStorage.removeItem(RESOLUTION_PREF_KEY);
  } catch (e) {}
  core.applyScreenResolution();
  const [pw, ph] = core.screenPageSize();
  core.showToast(`Screen resolution ${pw} x ${ph}`);
}

// Resizes the page and rescales the screen, so it stays the same size in the world.
export function applyScreenResolution(core: CoreState): void {
  // A YouTube video on the world's player starts again at the quality the new size wants.
  const native = core.nativeScreen;
  if (native && native.youtubeId && native.maxHeight && native.maxHeight !== core.youtubeMaxHeight()) {
    core.rebuildNativeScreen();
  }
  // A Bilibili page on the screen takes the new size itself (see native-video.js).
  if (native && native.bilibili) native.applyResolution();
  const browser = core.browser;
  if (browser && browser.surface) {
    // The space page is the page: it's resized, and the screen keeps its size in metres.
    const [w, h] = (browser.size = core.screenPageSize());
    core.setSpacePageSize(w, h).then(ok => {
      if (ok) console.log(`[Core] Screen page is now ${w} x ${h}.`);
    });
    return;
  }
  if (!browser || !browser.component) return;
  const [w, h] = (browser.size = core.screenPageSize());
  browser.component.pageWidth = w;
  browser.component.pageHeight = h;
  if (browser.go && typeof browser.go.SetLocalScale === 'function') browser.go.SetLocalScale(core.browserScale());
  console.log(`[Core] Screen page is now ${w} x ${h}.`);
}
