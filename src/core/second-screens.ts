// The world's second screens, which show the same picture.

import type { BSMaterialComponent, BSScene } from '../shared';
import { BROWSER_TEXTURE_REPOINT_MS, SECOND_SCREEN_TEXTURE, SPACE_BROWSER_TEXTURE } from './constants';
import type { BrowserState, CoreState } from './types';

// ---------------------------------------------------------------- second screens
//
// A world can show the screen on more surfaces: any object in its Unity scene with a BS Material
// whose Texture is "Fire-V-Player" (the Unity menu Fire-V-Player > Second Screen makes one).
// Their material follows whichever texture the screen draws: the space
// page's, the BS Browser's (whose reference is only known once it exists), or the world's video
// player's while it plays a file, from its first frame. While that screen has words over the
// file (loading, waiting for everyone, a karaoke countdown), they show the same words as
// pictures; on a client whose video player shares no texture, they go black after that. (The Unity video kit's walls and screens take the
// picture from a second screen.)

// The texture reference the screen draws now, or null when there isn't one to share.
export function secondScreenTexture(core: CoreState): string | null {
  // A file on the world's video player: the SDK shares its picture under this name (see
  // native-video.js's textureId), at the video's own size, so nothing is copied. While the
  // screen has words over the video (loading, waiting for everyone, a countdown), the same
  // words as a picture instead (see secondScreenPicture).
  if (core.nativeScreen) {
    if (core.destroyed) return null;
    const picture = core.nativeScreen.secondScreenPicture();
    return picture ? core.assetUrl(picture) : core.nativeScreen.textureId();
  }
  const browser = core.browser;
  if (core.destroyed || !browser || browser.removed) return null;
  if (browser.surface) return browser.go ? SPACE_BROWSER_TEXTURE : null;
  const id = browser.component && browser.component.unityId;
  // Only once the browser has started: before then Unity has no texture by that name, and a
  // second screen pointed at it stays white (see browserTextureReady).
  return id != null && id !== '' && browser.textureReady ? `asset_browser_${id}` : null;
}

// The BS Browser screen's page is up (it sent a message), or it has had BROWSER_TEXTURE_WAIT_MS:
// second screens can show its texture now. They're pointed at it again a few times after, as
// Unity only looks a texture up when it's set, and one set too early left them white until
// the viewer rejoined.
export function browserTextureReady(core: CoreState, browser: BrowserState | null | undefined, why: string): void {
  if (!browser || browser.textureReady || browser.removed || browser !== core.browser || core.destroyed) return;
  browser.textureReady = true;
  clearTimeout(browser.textureTimer);
  if (core.secondScreenCount) console.log(`[Core] Second screens show the browser screen (${why}).`);
  core.syncSecondScreens();
  browser.repointTimers = BROWSER_TEXTURE_REPOINT_MS.map(ms => setTimeout(() => core.repointSecondScreens(browser), ms));
}

// Sets the second screens' texture again, by way of the loading picture so the change can't be
// taken for no change, to have Unity look it up afresh.
export function repointSecondScreens(core: CoreState, browser: BrowserState): void {
  if (browser.removed || browser !== core.browser || core.destroyed || core.nativeScreen || !core.secondScreens) return;
  const texture = core.secondScreenTexture();
  if (!texture) return;
  core.secondScreens.forEach(material => {
    if (material.__fvpShowing !== texture) return;
    try {
      material.texture = core.secondScreenLoadingUrl();
      material.texture = texture;
    } catch (e) {
      delete material.__fvpShowing; // written again on the next scan (syncSecondScreens)
      console.warn('[Core] Could not update a second screen:', e);
    }
  });
}

// The picture second screens show while the player loads.
export function secondScreenLoadingUrl(core: CoreState): string {
  return core.assetUrl('SecondScreenLoading.png');
}

// The BS Materials of the scene's second screens. The page knows every object with a BS
// component, so these are among scene.objects.
export function findSecondScreens(core: CoreState): BSMaterialComponent[] {
  const scene = core.banterScene();
  if (!scene || !scene.objects || !core.modernSdk() || !BS.CT || BS.CT.Material == null) return [];
  // Once the player has set a screen's texture it no longer reads "Fire-V-Player", so screens
  // already found are remembered.
  const known = core.secondScreens || (core.secondScreens = new Set());
  const unasked: BSMaterialComponent[] = [];
  const materialCt = BS.CT.Material;
  Object.values(scene.objects).forEach(go => {
    let material: BSMaterialComponent | null = null;
    try {
      material = go && go.GetComponent ? go.GetComponent<BSMaterialComponent>(materialCt) : null;
    } catch (e) {}
    if (!material) return;
    // Its Texture says "Fire-V-Player", or its object's name starts with it. The name is the
    // dependable one: some clients load the world's BS Materials with an empty Texture.
    if (
      String(material.texture || '').trim().toLowerCase() === SECOND_SCREEN_TEXTURE ||
      String(go.name || '').trim().toLowerCase().startsWith(SECOND_SCREEN_TEXTURE)
    ) {
      known.add(material);
    } else if (!known.has(material) && !material.__fvpAsked && material.unityId) {
      unasked.push(material);
    }
  });
  core.askMaterialTextures(scene, unasked);
  return Array.from(known);
}

// A material from the Unity scene can reach the page without its values (it reads ""), so each
// one's Texture is asked of Unity once; the answer updates the material, then the screens sync.
export function askMaterialTextures(core: CoreState, scene: BSScene, materials: BSMaterialComponent[]): void {
  if (
    !materials.length ||
    typeof BS.ComponentQuery !== 'function' ||
    !BS.PN ||
    BS.PN.texture == null ||
    typeof scene.QueryComponents !== 'function'
  ) {
    return;
  }
  // Optional: a client whose query throws just goes without, and never breaks the screen build.
  let asked: unknown;
  try {
    const query = new BS.ComponentQuery();
    materials.forEach(material => {
      material.__fvpAsked = true;
      query.Add(material, [BS.PN!.texture]);
    });
    asked = scene.QueryComponents(query);
  } catch (e) {
    console.warn("[Core] Could not ask for the scene's material textures:", e);
    materials.forEach(material => {
      delete material.__fvpAsked;
    }); // a later scan asks again
    return;
  }
  Promise.resolve(asked)
    .then(() => {
      if (core.destroyed) return;
      core.syncSecondScreens();
      if (!core.secondScreenCount && !core.secondScreenAskLogged) {
        core.secondScreenAskLogged = true;
        console.log(
          `[Core] Still no second screen after asking Unity for ${materials.length} material(s). ${core.secondScreenSummary()}`
        );
      }
    })
    .catch(e => console.warn("[Core] Could not read the scene's material textures:", e));
}

// What the page can see of the scene's materials, for the log: says why no second screen was found.
export function secondScreenSummary(core: CoreState): string {
  try {
    const scene = core.banterScene();
    if (!core.modernSdk() || !BS.CT || BS.CT.Material == null) return '(this client has no BS.CT.Material)';
    const objects = Object.values((scene && scene.objects) || {});
    let count = 0;
    const textured: string[] = [];
    const materialCt = BS.CT.Material;
    objects.forEach(go => {
      const material = go && go.GetComponent ? go.GetComponent<BSMaterialComponent>(materialCt) : null;
      if (!material) return;
      count++;
      // Only the ones with a texture or a name that looks like a screen: there can be hundreds.
      const texture = String(material.texture || '');
      if (texture || /screen|fire-v/i.test(go.name || '')) textured.push(`${go.name || '?'}: "${texture}"`);
    });
    return `(${objects.length} objects, ${count} BS Materials; with a texture or "screen" in the name: ${
      textured.slice(0, 20).join(', ') || 'none'
    })`;
  } catch (e) {
    const err = e as { message?: string } | null;
    return `(could not list materials: ${err && err.message})`;
  }
}

// Points every second screen at the screen's texture (or black). Safe to call often: a screen
// already showing the right thing isn't touched.
export function syncSecondScreens(core: CoreState): void {
  if (!core.inWorld()) return;
  const screens = core.findSecondScreens();
  if (screens.length !== core.secondScreenCount) {
    core.secondScreenCount = screens.length;
    console.log(`[Core] ${screens.length} second screen(s) in the scene. ${core.secondScreenSummary()}`);
  }
  let texture = core.secondScreenTexture();
  // Until the screen has a texture to share, a picture saying the player is loading (instead of
  // the white Unity draws for the "Fire-V-Player" marker). A file on the world's video player
  // gives its own pictures while loading (secondScreenTexture), so it's black only when one
  // has no frame to share once its words have gone.
  if (!texture && !core.nativeScreen && !core.destroyed) texture = core.secondScreenLoadingUrl();
  screens.forEach(material => {
    if (material.__fvpShowing === texture) return;
    // Marked only once written, so one that failed is tried again on the next scan.
    try {
      material.texture = texture || '';
      material.color = texture ? core.white() : new BS.Vector4(0, 0, 0, 1);
      material.__fvpShowing = texture;
    } catch (e) {
      delete material.__fvpShowing;
      console.warn('[Core] Could not update a second screen:', e);
    }
  });
}

// Gives the second screens back their "Fire-V-Player" marker, black, so a player started later
// on this page can find them again.
export function releaseSecondScreens(core: CoreState): void {
  if (!core.secondScreens) return;
  core.secondScreens.forEach(material => {
    delete material.__fvpShowing;
    try {
      material.texture = SECOND_SCREEN_TEXTURE;
      material.color = new BS.Vector4(0, 0, 0, 1);
    } catch (e) {
      console.warn('[Core] Could not release a second screen:', e);
    }
  });
  core.secondScreens.clear();
}
