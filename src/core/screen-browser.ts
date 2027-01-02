// The screen's browser: making it, keeping a spare, and taking it away.

import type { BSBrowserComponent, BSGameObject } from '../shared';
import {
  BROWSER_TEXTURE_WAIT_MS,
  LAYER_UI,
  RESTING_PAGE_SIZE,
  SCREEN_PIXELS_PER_M,
  SPARE_BROWSER_MS
} from './constants';
import type { BrowserState, CoreState, SpaceSurfaceState, SpareBrowser } from './types';

type ComponentCtor = new (...args: unknown[]) => unknown;
export async function setupBrowserElement(core: CoreState, url: string): Promise<void> {
  core.initialUrl = url;
  if (!core.inWorld()) {
    console.log('Not in a world with the BS SDK. Creating a fallback 2D player.');
    const iframe = document.createElement('iframe');
    iframe.src = url;
    iframe.style.width = '80vw';
    iframe.style.height = '80vh';
    iframe.style.border = 'none';
    iframe.style.position = 'fixed';
    iframe.style.top = '10vh';
    iframe.style.left = '10vw';
    iframe.style.zIndex = '1000';
    document.body.appendChild(iframe);

    core.showToast('Player is in 2D mode.', 5000);
    return;
  }
  // Second screens show the loading picture until the screen is up (see syncSecondScreens).
  try {
    core.syncSecondScreens();
  } catch (e) {
    console.warn('[Core] Could not set up second screens yet:', e);
  }
  // In Altspace the screen can be the space page's own browser (see claimSpaceSurface). Finding
  // out can take a few seconds, so it runs while the buttons are made.
  const claim = core.spaceSurface
    ? Promise.resolve()
    : core.claimSpaceSurface().catch(e => {
        console.warn('[Core] Could not use the space page as the screen:', e);
        core.releaseSpaceSurface();
      });
  try {
    await core.setupBrowserUi();
  } catch (e) {
    console.error('[Core] Could not create the in-world buttons:', e);
  }
  await claim;
  if (core.destroyed) return; // cleaned up while the buttons were being made
  // The screen itself: the browser, or the world's video player when a file is playing.
  core.screenReady = true;
  core.updateScreen();
  // Second screens in the Unity scene may still be loading, or come later: keep looking.
  // A scan with nothing to change touches nothing.
  if (!core.secondScreenTimer) {
    core.secondScreenTimer = setInterval(() => {
      if (!core.destroyed) core.syncSecondScreens();
    }, 5000);
  }
}

// The browser page's address, with the mode, captions, mute and volume as they are now.
export function browserUrl(core: CoreState): string {
  const volume = core.blocked ? core.params.volume : core.heardVolume();
  core.defaultResumeUrl = null; // set again below if this address carries it
  const url = String(core.initialUrl || '')
    .replace(/([?&]mode=)[^&]*/, `$1${core.getMode()}`)
    .replace(/([?&]captions=)[^&]*/, `$1${core.captions !== false}${core.lyrics && core.lyrics !== 'auto' ? `&lyrics=${core.lyrics}` : ''}`)
    .replace(/([?&]mute=)[^&]*/, `$1${core.params.mute}`)
    .replace(/([?&]volume=)[^&]*/, `$1${volume}`)
    // The default video going on from where the world's video player left it (see updateScreen).
    // Kept for a page built in its place (a space-page screen, say) until one takes it: its page's
    // first message (see onBrowserMessage) uses it up, and later builds start as usual.
    .replace(/([?&]start=)[^&]*/, (all, key) => {
      const r = core.defaultResume;
      if (!r || core.currentLink() || r.link !== core.defaultLink() || !Number.isFinite(r.start) || r.start < 0) return all;
      core.defaultResumeUrl = r; // for the browser built with this address (createBrowser)
      return `${key}${r.start}`;
    })
    .replace(/&notice=[^&]*/, '')
    .replace(/&notice-until=[^&]*/, '');
  // A notice the page shows when it loads (a message sent before then would be lost), until it
  // would have gone (notice-until, ms since 1970), so the page connecting again later doesn't.
  const notice = core.currentNotice();
  const until = notice && core.screenNotice ? Math.round(Date.now() + core.screenNotice.until - performance.now()) : 0;
  return notice && url
    ? `${url}${url.includes('?') ? '&' : '?'}notice=${encodeURIComponent(notice.slice(0, 300))}&notice-until=${until}`
    : url;
}

// `keep`: another kind of screen takes over, so a browser is kept for the next video that needs one.
export function removeBrowser(core: CoreState, keep?: boolean): void {
  const browser = core.browser;
  if (!browser) return;
  // A screen still being built destroys itself when it sees this.
  browser.removed = true;
  clearTimeout(browser.textureTimer);
  (browser.repointTimers || []).forEach(clearTimeout);
  if (!keep || !keepBrowser(core, browser)) core.destroyObject(browser.go);
  // The space-page screen's page goes too, so it doesn't play on behind the world's video
  // player. The space page itself stays claimed for the next screen (see restSpacePage).
  if (browser.iframe) {
    try {
      browser.iframe.src = 'about:blank';
    } catch (e) {}
    browser.iframe.remove();
    browser.iframe = null;
  }
  core.browser = null;
  core.embedCaptions = null; // its caption languages (this viewer's choices are kept)
  core.embedCapsAsked = null; // the next page is asked for their choice afresh (twice at most)
  // Messages still waiting for the old page will never be answered.
  core.browserAcks = {};
}

// Keeps a browser that isn't the screen any more: a blank page as small as they come, out of sight,
// for the next video that needs one. Making a browser is slow and makes the world stutter. False
// when it can't be kept (it isn't finished, or this client can't move it).
export function keepBrowser(core: CoreState, browser: BrowserState): boolean {
  const { go, component, link } = browser;
  if (
    browser.surface ||
    !go ||
    !component ||
    !link ||
    core.destroyed ||
    typeof go.SetLocalPosition !== 'function' ||
    typeof go.SetLocalScale !== 'function'
  ) {
    return false;
  }
  dropSpareBrowser(core);
  link.browser = null; // the old page's last messages go nowhere
  try {
    component.url = 'about:blank';
    component.pageWidth = RESTING_PAGE_SIZE[0];
    component.pageHeight = RESTING_PAGE_SIZE[1];
    if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(false);
    // As for the lookup pages (youtube-native.js): below the screen, and too small to see. Not a
    // scale of 0, nor switched off, which the SDK's objects don't all come back from.
    const p = core.screenTransform().position;
    const quiet = (r: Promise<void> | void): void => {
      Promise.resolve(r).catch(() => {});
    };
    quiet(go.SetLocalPosition(new BS.Vector3(p.x, p.y - 50, p.z)));
    quiet(go.SetLocalScale(new BS.Vector3(0.0001, 0.0001, 0.0001)));
  } catch (e) {
    console.warn('[Core] Could not keep the browser for later:', e);
    return false;
  }
  core.spareBrowser = { go, component, link, timer: setTimeout(() => dropSpareBrowser(core), SPARE_BROWSER_MS) };
  console.log('[Core] The browser is kept, small and blank, for the next video that needs one.');
  return true;
}
export function dropSpareBrowser(core: CoreState): void {
  const spare = core.spareBrowser;
  if (!spare) return;
  core.spareBrowser = null;
  clearTimeout(spare.timer);
  core.destroyObject(spare.go);
}

// The screen: a BS Browser showing the player page. It's built in the background; actions sent
// before it's ready wait in `queue`.
// In Altspace, when this player has the space page (claimSpaceSurface), the page is an iframe
// on it instead, and the screen draws the space page's texture.
export function createBrowser(core: CoreState, url: string, surface: SpaceSurfaceState | null = core.spaceSurface ?? null): void {
  const browser: BrowserState = (core.browser = {
    url,
    go: null,
    component: null,
    queue: [],
    removed: false,
    surface: surface || null
  });
  browser.resume = core.defaultResumeUrl || null; // the default video's start it was built with (see browserUrl)
  core.defaultResumeUrl = null;
  // A preview handed over from the world's player goes on from where it was: kept for a page
  // built in its place until one is up (see onBrowserMessage), as the default video's is.
  browser.previewResume = (core.previewVideo && core.previewResume) || null;
  const build = browser.surface ? core.buildSpaceScreen(browser) : core.buildBrowser(browser);
  browser.ready = build.catch(e => {
    console.error('[Core] Could not create the browser screen:', e);
    core.showToast("Couldn't create the screen.", 6000);
  });
}
export async function buildBrowser(core: CoreState, browser: BrowserState): Promise<void> {
  const p = core.params;
  const t = core.screenTransform();
  if (core.spareBrowser) {
    useSpareBrowser(core, browser, core.spareBrowser);
    return;
  }
  const go = (browser.go = await core.makeObject('FireVPlayer_Screen', {
    position: t.position,
    rotation: t.rotation,
    scale: core.browserScale(),
    layer: LAYER_UI
  }));
  if (browser.removed) {
    core.destroyObject(go);
    return;
  }
  // The screen its messages are for: another one once it's been kept and used again (see keepBrowser).
  const link: { browser: BrowserState | null } = (browser.link = { browser });
  go.On('browser-message', e => {
    if (!link.browser) return;
    core.browserTextureReady(link.browser, 'the page answered');
    core.onBrowserMessage(e);
  });
  const url = browser.url;
  const [w, h] = (browser.size = core.screenPageSize());
  // pixelsPerUnit only matters to clients from before the SDK, which honour it.
  const ppu = SCREEN_PIXELS_PER_M;
  const component = (await core.addComponent(
    go,
    core.bsComponent(
      'Browser',
      { url, pageWidth: w, pageHeight: h, mipMaps: p['mip-maps'], pixelsPerUnit: ppu },
      'BanterBrowser',
      [url, p['mip-maps'], ppu, w, h, null]
    )
  )) as BSBrowserComponent;
  if (browser.removed) {
    core.destroyObject(go);
    return;
  }
  browser.component = component;
  startBrowser(core, browser, component, url, w);
  if (p.geometry && p.geometry !== 'false') await core.addScreenShape(go);
}

// The kept browser as the screen again, in its place and at its size, with this screen's page.
function useSpareBrowser(core: CoreState, browser: BrowserState, spare: SpareBrowser): void {
  core.spareBrowser = null;
  clearTimeout(spare.timer);
  const { go, component } = spare;
  browser.go = go;
  browser.component = component;
  browser.link = spare.link;
  spare.link.browser = browser;
  const [w, h] = (browser.size = core.screenPageSize());
  component.pageWidth = w;
  component.pageHeight = h;
  component.url = browser.url;
  Promise.all([go.SetLocalScale!(core.browserScale()), go.SetLocalPosition!(core.screenTransform().position)]).catch(e => {
    // It didn't come back to the screen's place: a new browser instead.
    console.warn('[Core] Could not use the kept browser again, so a new one is made:', e);
    if (browser.removed || core.destroyed || core.browser !== browser) return;
    core.removeBrowser();
    core.updateScreen();
  });
  console.log('[Core] The browser kept from before is the screen again.');
  startBrowser(core, browser, component, browser.url, w);
}

// What a browser needs once it's there, new or used again.
function startBrowser(core: CoreState, browser: BrowserState, component: BSBrowserComponent, url: string, w: number): void {
  // Second screens show the loading picture until the page answers (see secondScreenTexture).
  browser.textureTimer = setTimeout(
    () => core.browserTextureReady(browser, `after ${BROWSER_TEXTURE_WAIT_MS / 1000}s`),
    BROWSER_TEXTURE_WAIT_MS
  );
  // Clicks on the page, except for a blacklisted person (see setBlocked).
  core.setScreenInteraction(!core.blocked);
  // The sound plays from the screen at the same volume everywhere (the SDK's Flat fade); the
  // `spatial` setting does its own fade. On PC it's heard from the screen's direction unless
  // the `audio` setting says otherwise (see applyAudio); on Quest the page plays its own sound,
  // which isn't placed.
  if ('rolloffMode' in component || core.modernSdk()) component.rolloffMode = 0;
  core.applyAudio(true);
  // A size picked meanwhile in the panel.
  if (core.screenPageSize()[0] !== w) core.applyScreenResolution();
  // The address may have changed while the screen was being made.
  if (browser.url !== url) component.url = browser.url;
  browser.queue.splice(0).forEach(json => component.RunActions && component.RunActions(json));
  core.syncSecondScreens();
}

// The optional `geometry` setting: a white shape at the screen, in A-Frame's geometry syntax
// ("primitive: box; width: 1.1; height: 0.6; depth: 0.05").
export async function addScreenShape(core: CoreState, parent: BSGameObject): Promise<void> {
  const g: Record<string, string> = {};
  String(core.params.geometry)
    .split(';')
    .forEach(part => {
      const i = part.indexOf(':');
      if (i > 0) g[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    });
  const n = (key: string, def: number): number => (Number.isFinite(parseFloat(g[key])) ? parseFloat(g[key]) : def);
  const shapes: Record<string, [string, Record<string, number>]> = {
    box: ['Box', { width: n('width', 1), height: n('height', 1), depth: n('depth', 1) }],
    plane: ['Plane', { width: n('width', 1), height: n('height', 1) }],
    sphere: ['Sphere', { radius: n('radius', 1) }],
    cylinder: ['Cylinder', { radiusTop: n('radius', 1), radiusBottom: n('radius', 1), height: n('height', 1) }]
  };
  const shape = shapes[String(g.primitive || 'box').toLowerCase()];
  const shapeCtor = shape ? BS[shape[0]] : undefined;
  if (!shape || !core.modernSdk() || typeof shapeCtor !== 'function') {
    console.warn(`[Core] Can't make the geometry "${core.params.geometry}" in this client.`);
    return;
  }
  const go = await core.makeObject('FireVPlayer_ScreenShape', { parent });
  await core.addComponent(go, new (shapeCtor as ComponentCtor)(shape[1]));
  if (BS.Material) await core.addComponent(go, new BS.Material({ shaderName: 'Unlit/Diffuse', color: core.white() }));
}
