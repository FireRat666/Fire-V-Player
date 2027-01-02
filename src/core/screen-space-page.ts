// The space page as the screen (Altspace's own page for a space).

import {
  RESTING_PAGE_SIZE,
  SCREEN_WIDTH_M,
  SET_WORLD_BROWSER_SIZE,
  SPACE_BROWSER_TEXTURE,
  SPACE_SIZE_CONFIRM_MS,
  SURFACE_FLIP_X,
  SURFACE_FLIP_Y
} from './constants';
import type { BrowserState, CoreState, SpaceSurfaceState, TimerHandle } from './types';

// The space page while something else is the screen: as small as it goes. It's sized again when
// it's the screen next (see buildSpaceScreen).
export function restSpacePage(core: CoreState): void {
  const surface = core.spaceSurface;
  const [w, h] = RESTING_PAGE_SIZE;
  if (!surface || !surface.sized || (surface.size && surface.size[0] === w)) return;
  if (!core.requestSpacePageSize(w, h)) return;
  surface.size = [w, h];
  console.log(`[Core] The space page isn't the screen now, so it's ${w} x ${h}.`);
}

// ---------------------------------------------------------------- space-page screen (Altspace)
//
// The Altspace client renders the space page (the page this script runs in) in a browser of its
// own that nobody sees, and lets a material draw it through the SPACE_BROWSER_TEXTURE asset. So
// the player page can run in an iframe laid over the whole space page, and the screen is a plane
// with that texture: no second browser is opened. There is one space page, so one player per
// space can have it (window.__vpSurfaceOwner, shared with other players that do the same); any
// other gets the BS Browser screen. Used only where the client can size the space page and the
// size shows up as this window's size, unless the `space-screen` setting turns it off.

export function spaceScreenSetting(core: CoreState): 'off' | 'auto' {
  const v = String(core.params['space-screen'] || 'auto').trim().toLowerCase();
  if (v === 'false' || v === 'off' || v === 'no') return 'off';
  return 'auto';
}
export function spacePageIs(w: number, h: number): boolean {
  return Math.abs(window.innerWidth - w) <= 2 && Math.abs(window.innerHeight - h) <= 2;
}

// Asks the client to make the space page w x h. False when it has no way to.
export function requestSpacePageSize(core: CoreState, w: number, h: number): boolean {
  const scene = core.banterScene();
  if (!scene) return false;
  try {
    if (typeof scene.SetWorldBrowserSize === 'function') {
      scene.SetWorldBrowserSize(w, h);
      return true;
    }
    // Clients without the named call still carry the wire command: SetProp sends it as it is.
    if (typeof scene.SetProp === 'function') {
      scene.SetProp(SET_WORLD_BROWSER_SIZE, { w: String(w), h: String(h) });
      return true;
    }
  } catch (e) {
    console.warn('[Core] Could not size the space page:', e);
  }
  return false;
}

// Sizes the space page, true once this window really is that size.
export function setSpacePageSize(core: CoreState, w: number, h: number): Promise<boolean> {
  const surface = core.spaceSurface;
  if (!core.requestSpacePageSize(w, h)) return Promise.resolve(false);
  if (surface) {
    surface.sized = true;
    surface.size = [w, h];
  }
  return new Promise(resolve => {
    if (core.spacePageIs(w, h)) {
      resolve(true);
      return;
    }
    let timer: TimerHandle | null = null;
    const done = (ok: boolean): void => {
      window.removeEventListener('resize', onResize);
      if (timer !== null) clearTimeout(timer);
      if (!ok) {
        console.warn(`[Core] The space page never became ${w} x ${h} (it's ${window.innerWidth} x ${window.innerHeight}).`);
      }
      resolve(ok);
    };
    const onResize = (): void => {
      if (core.spacePageIs(w, h)) done(true);
    };
    timer = setTimeout(() => done(core.spacePageIs(w, h)), SPACE_SIZE_CONFIRM_MS);
    window.addEventListener('resize', onResize);
  });
}

// Takes the space page for the screen, or leaves this.spaceSurface null when it can't be used.
export async function claimSpaceSurface(core: CoreState): Promise<SpaceSurfaceState | null> {
  if (core.spaceScreenSetting() === 'off') {
    console.log('[Core] space-screen is off: using a browser for the screen.');
    return null;
  }
  const scene = core.banterScene();
  const named = !!scene && typeof scene.SetWorldBrowserSize === 'function';
  if (
    !scene ||
    !core.modernSdk() ||
    typeof BS.Plane !== 'function' ||
    typeof BS.Material !== 'function' ||
    (!named && typeof scene.SetProp !== 'function')
  ) {
    return null; // not a client that can share its space page (Banter)
  }
  if (window.__vpSurfaceOwner) {
    console.log(
      `[Core] Another player (${core.roomForLog(window.__vpSurfaceOwner)}) has the space page, so this one uses a browser for its screen.`
    );
    return null;
  }
  const owner = (window.__vpSurfaceOwner = `fire-v-player:${core.params.instance}`);
  const surface: SpaceSurfaceState = (core.spaceSurface = {
    owner,
    sized: false,
    size: null,
    named,
    layer: null,
    onMessage: null,
    original: [window.innerWidth, window.innerHeight]
  });
  const [w, h] = core.screenPageSize();
  let ok = true;
  // SetProp sends the command whether or not the client knows it, so a page that already has
  // the size proves nothing: move it off that size first and see it come back.
  if (!named && core.spacePageIs(w, h)) ok = await core.setSpacePageSize(w, h - 16);
  if (ok && core.spaceSurface === surface) ok = await core.setSpacePageSize(w, h);
  if (core.destroyed || core.spaceSurface !== surface) {
    if (core.spaceSurface === surface) core.releaseSpaceSurface();
    return null;
  }
  if (!ok) {
    console.log('[Core] This client did not size the space page, so the screen is a browser.');
    core.releaseSpaceSurface();
    return null;
  }
  // Over everything the space page shows: the whole page is the screen.
  const layer = (surface.layer = document.createElement('div'));
  layer.setAttribute('data-fire-v-player-screen', owner);
  Object.assign(layer.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '100vw',
    height: '100vh',
    margin: '0',
    padding: '0',
    overflow: 'hidden',
    background: '#000',
    zIndex: '2147483647'
  });
  (document.body || document.documentElement).appendChild(layer);
  surface.onMessage = e => core.onSpaceScreenMessage(e);
  window.addEventListener('message', surface.onMessage);
  console.log(`[Core] The screen is the space page (${w} x ${h}).`);
  return surface;
}

// Gives the space page back: no layer, its own size, and no owner.
export function releaseSpaceSurface(core: CoreState): void {
  const surface = core.spaceSurface;
  if (!surface) return;
  core.spaceSurface = null;
  if (surface.onMessage) window.removeEventListener('message', surface.onMessage);
  if (surface.layer) surface.layer.remove();
  if (surface.sized) {
    const scene = core.banterScene();
    try {
      // An empty request puts the space page back to the client's own size.
      if (scene && typeof scene.SetProp === 'function') scene.SetProp(SET_WORLD_BROWSER_SIZE, {});
      else if (scene && typeof scene.SetWorldBrowserSize === 'function') {
        scene.SetWorldBrowserSize(surface.original[0], surface.original[1]);
      }
    } catch (e) {
      console.warn('[Core] Could not put the space page back to its size:', e);
    }
  }
  if (window.__vpSurfaceOwner === surface.owner) delete window.__vpSurfaceOwner;
}

// Logs anything that could make the space screen's page count as hidden to an embed that checks
// (Twitch won't autoplay then): what is drawn on top at the centre, and see-through or
// transformed elements above the iframe.
export function logSpaceScreenCover(iframe: HTMLIFrameElement): void {
  try {
    const describe = (el: Element): string =>
      el === iframe
        ? 'the player'
        : `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${
            el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''
          }`;
    const top = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2).slice(0, 3).map(describe);
    const odd: string[] = [];
    for (let el: Element | null = iframe; el; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (Number(s.opacity) < 1 || s.transform !== 'none' || s.filter !== 'none' || s.visibility !== 'visible') {
        odd.push(`${describe(el)} (opacity ${s.opacity}, transform ${s.transform}, filter ${s.filter}, visibility ${s.visibility})`);
      }
    }
    console.log(
      `[Core] Space screen: on top at the centre ${top.join(' > ')}; page ${document.visibilityState}; ${
        odd.length ? 'styled above it: ' + odd.join(', ') : 'nothing see-through or transformed above it'
      }.`
    );
  } catch (e) {
    console.log('[Core] Could not check the space screen:', e);
  }
}

// The player page's origin, the only one the iframe's messages are taken from or sent to.
export function playerPageOrigin(core: CoreState): string {
  try {
    return new URL(core.initialUrl || '', location.href).origin;
  } catch (e) {
    return '';
  }
}

// The player page's address in the iframe: it's told to talk to this page by postMessage.
export function spaceScreenUrl(core: CoreState, url: string): string {
  let origin = '';
  try {
    origin = new URL(url, location.href).origin;
  } catch (e) {}
  if (!origin || origin !== core.playerPageOrigin()) return url; // some other page (SET_BROWSER_URL)
  return `${url}${url.includes('?') ? '&' : '?'}embed=space&po=${encodeURIComponent(location.origin)}`;
}
export async function buildSpaceScreen(core: CoreState, browser: BrowserState): Promise<void> {
  const surface = browser.surface!;
  const p = core.params;
  browser.origin = core.playerPageOrigin();
  const iframe = (browser.iframe = document.createElement('iframe'));
  iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  // The client passes the pointer to the space page wherever it is, so the player page would
  // always have a mouse over it, and YouTube would keep its title, share button and play
  // button up. The screen can't be clicked anyway, so the page gets no pointer at all.
  Object.assign(iframe.style, { width: '100%', height: '100%', border: '0', display: 'block', pointerEvents: 'none' });
  // Messages sent before the page has loaded wait for it.
  iframe.addEventListener('load', () => {
    if (browser.removed || browser.iframe !== iframe) return;
    browser.loaded = true;
    browser.queue.splice(0).forEach(data => core.postToSpaceScreen(browser, data));
    setTimeout(() => core.logSpaceScreenCover(iframe), 3000);
  });
  iframe.src = core.spaceScreenUrl(browser.url);
  if (surface.layer) surface.layer.appendChild(iframe);
  // A size picked while the world's video player had the screen.
  const [w, h] = core.screenPageSize();
  browser.size = surface.size || [w, h];
  if (browser.size[0] !== w || browser.size[1] !== h) core.applyScreenResolution();
  const t = core.screenTransform();
  const [sx, sy, sz] = core.vec3(p.scale, [1, 1, 1]);
  const go = (browser.go = await core.makeObject('FireVPlayer_SpaceScreen', {
    position: t.position,
    rotation: t.rotation,
    scale: new BS.Vector3(SURFACE_FLIP_X * sx, SURFACE_FLIP_Y * sy, sz)
  }));
  if (browser.removed) {
    core.destroyObject(go);
    return;
  }
  // The same size as the browser screen: SCREEN_WIDTH_M wide, 16:9, before the snippet's scale.
  if (BS.Plane) await core.addComponent(go, new BS.Plane({ width: SCREEN_WIDTH_M, height: (SCREEN_WIDTH_M * 9) / 16 }));
  if (BS.Material) {
    await core.addComponent(
      go,
      new BS.Material({ shaderName: 'Unlit/Texture', texture: SPACE_BROWSER_TEXTURE, color: core.white() })
    );
  }
  if (browser.removed) return;
  core.syncSecondScreens();
  if (p.geometry && p.geometry !== 'false') await core.addScreenShape(go);
}

// Sends one message (a JSON string) to the iframe's page, pinned to the player page's origin.
export function postToSpaceScreen(browser: BrowserState, data: string): void {
  if (browser.removed) return;
  const target = browser.iframe && browser.iframe.contentWindow;
  if (!browser.loaded || !target) {
    browser.queue.push(data);
    return;
  }
  try {
    target.postMessage(data, browser.origin || '');
  } catch (e) {
    console.warn('[Core] Could not message the screen:', e);
  }
}

// Messages from the iframe's page, as the BS Browser's browser-message events.
export function onSpaceScreenMessage(core: CoreState, e: MessageEvent): void {
  const browser = core.browser;
  if (!browser || !browser.iframe || e.source !== browser.iframe.contentWindow) return;
  if (e.origin !== browser.origin || typeof e.data !== 'string') return;
  core.onBrowserMessage({ detail: e.data });
}
