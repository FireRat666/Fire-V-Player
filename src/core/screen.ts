// Browser screen, Altspace space-page screen, second screens, resolution preferences,
// and browser messaging.

import type {
  BSBrowserComponent,
  BSBrowserMessageEvent,
  BSGameObject,
  BSMaterialComponent,
  BSScene,
  BSVector3,
  OutgoingMessage,
  ServerMessage
} from '../shared';
import {
  BROWSER_TEXTURE_REPOINT_MS,
  BROWSER_TEXTURE_WAIT_MS,
  LAYER_UI,
  NOTICE_MS,
  RESTING_PAGE_SIZE,
  RESOLUTION_PREF_KEY,
  SCREEN_MAX_RESOLUTION,
  SCREEN_MIN_RESOLUTION,
  SCREEN_PIXELS_PER_M,
  SCREEN_RESOLUTIONS,
  SCREEN_STANDALONE_MAX_RESOLUTION,
  SCREEN_WIDTH_M,
  SECOND_SCREEN_TEXTURE,
  SET_WORLD_BROWSER_SIZE,
  SPARE_BROWSER_MS,
  SPACE_BROWSER_TEXTURE,
  SPACE_SIZE_CONFIRM_MS,
  SURFACE_FLIP_X,
  SURFACE_FLIP_Y
} from './constants';
import type { BrowserAction, BrowserState, CoreState, SpaceSurfaceState, SpareBrowser, TimerHandle } from './types';
import { volumeShare } from './world';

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

// Runs BS Browser actions on the screen. False when there is no browser screen.
export function runBrowserActions(core: CoreState, actions: BrowserAction[]): boolean {
  const browser = core.browser;
  if (!browser) return false;
  if (browser.surface) {
    // The iframe's page takes the same messages by postMessage. It can't be clicked.
    actions.forEach(a => {
      if (a.actionType === 'postmessage') core.postToSpaceScreen(browser, a.strParam1 || '');
      else console.log(`[Core] The space-page screen can't do the browser action "${a.actionType}".`);
    });
    return true;
  }
  const json = JSON.stringify({ actions });
  if (browser.component && browser.component.RunActions) browser.component.RunActions(json);
  else browser.queue.push(json);
  return true;
}

// Loads an address on the screen. Setting the same address again reloads the page.
export function setBrowserUrl(core: CoreState, url: string): void {
  const browser = core.browser;
  if (!browser) return;
  // A new page in the same browser: answers meant for the page before don't go to it (see answerTubiStream).
  browser.navigation = (browser.navigation || 0) + 1;
  // Its caption languages too: the new page reports its own, and is asked for this viewer's
  // choice afresh (the choice is kept).
  core.embedCaptions = null;
  core.embedCapsAsked = null;
  browser.url = url;
  if (browser.iframe) {
    browser.loaded = false;
    browser.iframe.src = core.spaceScreenUrl(url);
  }
  if (browser.component) browser.component.url = url;
}

// The preview playing, if any, for a page that has just come up, from where the world's player
// left it (previewResume).
export function sendPreviewToPage(core: CoreState): void {
  const video = core.previewVideo;
  const r = core.previewResume;
  if (!video || core.nativeScreen) return;
  const data = r && r.link === video.link && r.start > 0 ? Object.assign({}, video, { start: r.start }) : video;
  Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data })).catch(() => {});
}

// Messages from the screen's page (window.O.sendMessage), such as the answer to a volume change.
export function onBrowserMessage(core: CoreState, e: BSBrowserMessageEvent | null | undefined): void {
  let msg: unknown = e && e.detail;
  if (typeof msg === 'string') {
    try {
      msg = JSON.parse(msg);
    } catch {
      return;
    }
  }
  // The page built with the default video's start (browserUrl) is up: it has it now.
  const b = core.browser;
  if (b && b.resume && core.defaultResume === b.resume) core.defaultResume = null;
  // Ready for messages (once per page load), so it's given the preview now, from where the
  // world's player left it: one sent while it was loading would be lost. Its other messages
  // (a log line, say) can come before then, so they don't use up the resume point.
  const parsed = msg && typeof msg === 'object' ? (msg as ServerMessage) : null;
  if (b && parsed && parsed.path === Commands.SCREEN_PAGE_READY) {
    // A volume scale set while the page was loading was lost too (its address has the older volume).
    if (volumeShare().used && !core.blocked && !core.nativeScreen) {
      Promise.resolve(core.sendVolume('world')).catch(() => {});
    }
    core.sendPreviewToPage();
    if (b.previewResume && core.previewResume === b.previewResume) core.previewResume = null;
  }
  if (parsed) core.recieveBrowserMessage(parsed);
}

// `fx`/`fy` place the click as a fraction of the page (0.5 = the middle), as the page doesn't know
// its size in the browser's pixels; `x`/`y` are page pixels.
export function clickBrowser(core: CoreState, x?: number, y?: number, fx?: number, fy?: number): void {
  const browser = core.browser;
  if (!browser) return; // the world's video player is up instead
  const [w, h] = browser.size || core.screenPageSize();
  if (Number.isFinite(fx) && Number.isFinite(fy)) {
    x = Math.round(w * (fx as number));
    y = Math.round(h * (fy as number));
  }
  core.runBrowserActions([{ actionType: 'click2d', numParam1: x, numParam2: y }]);
}

// Turns clicks on the screen's page on or off (the SDK's input handler on the browser).
export function setScreenInteraction(core: CoreState, enabled: boolean): void {
  const component = core.browser && core.browser.component;
  if (!component || typeof component.ToggleInteraction !== 'function') return;
  try {
    component.ToggleInteraction(!!enabled);
  } catch (e) {
    console.warn('[Core] Could not change screen interaction:', e);
  }
}

export function recieveBrowserMessage(core: CoreState, msg: ServerMessage): void {
  if (msg.id && core.browserAcks && core.browserAcks[msg.id]) {
    core.browserAcks[msg.id]();
    delete core.browserAcks[msg.id];
  } else {
    const data = msg.data && typeof msg.data === 'object' ? (msg.data as Record<string, unknown>) : null;
    switch (msg.path) {
      case Commands.ERROR:
        if (data && data.preview) core.notifyListeners(msg);
        break;
      case Commands.TUBI_STREAM:
        core.answerTubiStream(data as { n?: unknown; link?: unknown } | null);
        break;
      case Commands.CAPTION_TRACKS:
        core.embedCaptionTracks(data);
        break;
      case Commands.NEEDS_CLICK: {
        // Only from the space-page screen showing this link: a BS Browser screen can be clicked already.
        const link = data && String(data.link || '');
        if (core.youtubeNeedsClick || !core.browser || !core.browser.surface || !link || link !== core.currentLink()) break;
        if (!(window.MediaSources && MediaSources.youtubeId(link))) break;
        core.youtubeGetsClickableScreen();
        break;
      }
      case Commands.BROWSER_YOUTUBE_STUCK:
        core.browserYouTubeStuck(data ? String(data.link || '') : '', {
          embed: !!(data && data.embed === true),
          unavailable: !!(data && data.unavailable === true),
          title: data && typeof data.title === 'string' ? data.title.slice(0, 200) : ''
        });
        break;
      case Commands.SCREEN_LOG: {
        // The screen page's console isn't the one a viewer watches: its notable lines come here.
        const text = `[Screen] ${String((data && data.text) || '').slice(0, 500)}`;
        if (data && data.warn) console.warn(text);
        else console.log(text);
        // One a viewer should see (the page shows it on the screen itself): on the panel too.
        const notice = data && typeof data.notice === 'string' ? data.notice.slice(0, 300) : '';
        if (notice && core.playlistPanel) core.playlistPanel.setStatus(notice, NOTICE_MS);
        break;
      }
    }
  }
}

// noAck: for a message the page doesn't send back, so no answer is waited for.
export function sendBrowserMessage(core: CoreState, msg: OutgoingMessage, noAck?: boolean): Promise<void> | undefined {
  if (!window.isBanter) {
    return;
  }
  core.browserAcks = core.browserAcks || {};
  msg.u = window.user;
  msg.i = core.params.instance;
  msg.id = core.getUniquId();
  msg.km = !!core.isKaraoke; // the current mode, which can change in world
  msg.cc = core.captions !== false; // this viewer's closed captions setting
  if (core.lyrics && core.lyrics !== 'auto') msg.ly = core.lyrics; // and whether they see lyrics
  // While a file plays on the world's video player there is no browser page: it takes these.
  if (core.nativeScreen) {
    core.nativeScreen.handle(msg);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (core.browser) {
      // Without an answer to wait for, done once it has gone (or failed to go).
      if (!noAck) core.browserAcks![msg.id!] = resolve;
      let sent = false;
      try {
        sent = core.runBrowserActions([{ actionType: 'postmessage', strParam1: JSON.stringify(msg) }]) !== false;
      } catch (e) {
        delete core.browserAcks![msg.id!];
        reject(e);
        return;
      }
      if (!sent) {
        delete core.browserAcks![msg.id!];
        reject(new Error('The browser screen is gone.'));
        return;
      }
      if (noAck) resolve();
    } else {
      reject(new Error('Browser element not initialized. Cannot send message.'));
    }
  });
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
