// FireSiteBrowser class: manages the in-world BS Browser window beside the playlist panel,
// injects the helper page script, syncs volume, handles page messages, and shows offer bars.

import type {
  BSBrowserComponent,
  BSBrowserMessageEvent,
  BSGameObject,
  BSVector3,
  FireSiteBrowserInstance,
  SiteBrowserMessage,
  SiteBrowserOffer
} from '../shared';
import {
  CHECK_EVERY_MS,
  INJECT_EVERY_MS,
  PAGE_H,
  PAGE_W,
  PIXELS_PER_M,
  RESEND_EVERY,
  SITES,
  WIDTH_M
} from './constants';
import { PAGE_SCRIPT, volumeCheckScript } from './page-script';
import type { SiteBrowserCore, SiteBrowserOptions, SiteDef } from './types';

export class FireSiteBrowser implements FireSiteBrowserInstance {
  core: SiteBrowserCore;
  opts: SiteBrowserOptions;
  site: string;
  ready: Promise<void>;
  failed?: boolean;
  go?: BSGameObject | null;
  component?: BSBrowserComponent | null;
  scriptIn?: boolean;
  injectTimer?: ReturnType<typeof setTimeout>;
  destroyed?: boolean;

  constructor(core: SiteBrowserCore, opts: SiteBrowserOptions) {
    this.core = core;
    this.opts = opts;
    this.site = '';
    this.ready = this.create().catch((e: unknown) => {
      console.warn('[SiteBrowser] Could not make the browser window:', e);
      this.failed = true;
      throw e;
    });
  }

  static sites(): Record<string, SiteDef> { return SITES; }
  /** The window's size in the world, in metres. */
  static width(): number { return WIDTH_M; }
  static height(): number { return WIDTH_M * PAGE_H / PAGE_W; }

  /** Moves the window to `position` in its parent (BS.Vector3, its middle), now or once it's made. */
  async moveTo(position: BSVector3): Promise<void> {
    this.opts.position = position;
    try { await this.ready; } catch (e) { return; }
    const go = this.go;
    if (!go || this.destroyed) return;
    try {
      if (typeof go.SetLocalPosition === 'function') await go.SetLocalPosition(position);
      else if (go.transform) go.transform.localPosition = position;
    } catch (e) {
      console.warn('[SiteBrowser] Could not move the window:', e);
    }
  }

  async create(): Promise<void> {
    const core = this.core;
    const k = WIDTH_M * PIXELS_PER_M / PAGE_W;
    const go = this.go = await core.makeObject('FireVPlayer_BrowseWindow', {
      parent: this.opts.parent, position: this.opts.position, rotation: new BS.Vector3(0, 0, 0),
      scale: new BS.Vector3(k, k, 1), layer: 5
    });
    if (this.destroyed) { core.destroyObject(go); return; }
    go.On('browser-message', e => this.onMessage(e));
    const url = 'about:blank';
    const component = this.component = await core.addComponent(go, core.bsComponent('Browser',
      { url, pageWidth: PAGE_W, pageHeight: PAGE_H, pixelsPerUnit: PIXELS_PER_M },
      'BanterBrowser', [url, false, PIXELS_PER_M, PAGE_W, PAGE_H, null]));
    if (this.destroyed) { core.destroyObject(go); return; }
    try { if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(true); } catch (e) {}
    // The whole script goes until the page says it has it ('hello'); after that only a tiny
    // check, which says when a new page has lost it ('gone'), and the volume. A busy page (a
    // headset's browser starting a stream) isn't sent 5 KB every second that way.
    this.scriptIn = false;
    let ticks = 0;
    const inject = (): void => {
      if (this.destroyed) return;
      // The page's sound follows the Fire Player's volume (see __fvpSetVolume in PAGE_SCRIPT).
      let volume = 1;
      try { volume = Math.max(0, Math.min(100, Number(this.opts.getVolume()))) / 100; } catch (e) {}
      if (!Number.isFinite(volume)) volume = 1;
      const actions: Array<{ actionType: string; strParam1: string }> = [];
      if (!this.scriptIn || ++ticks % RESEND_EVERY === 0) actions.push({ actionType: 'runscript', strParam1: PAGE_SCRIPT });
      actions.push({ actionType: 'runscript', strParam1: volumeCheckScript(volume) });
      try { if (component.RunActions) component.RunActions(JSON.stringify({ actions })); } catch (e) {}
      this.injectTimer = setTimeout(inject, this.scriptIn ? CHECK_EVERY_MS : INJECT_EVERY_MS);
    };
    inject();
  }

  /** Opens a site (a key of SITES) in the window, or its search for `query`. */
  async open(site: string, query?: string): Promise<void> {
    const s = SITES[site];
    if (!s) return;
    this.site = site;
    await this.ready;
    if (this.component) this.component.url = query && s.search ? s.search + encodeURIComponent(query) : s.url;
  }

  /** Shows the page's offer bar (see PAGE_SCRIPT), or hides it when `offer` is null. */
  offer(offer: SiteBrowserOffer | null): void {
    if (!this.component) return;
    const msg = Object.assign({ type: 'offer' }, offer || {});
    const json = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify(msg) }] });
    try { if (this.component.RunActions) this.component.RunActions(json); } catch (e) {}
  }

  onMessage(e: BSBrowserMessageEvent): void {
    let raw: unknown = e && e.detail;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (err) { return; }
    }
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as SiteBrowserMessage;
    if (msg.from !== 'fvp-browse') return;
    if (msg.type !== 'hello' && msg.type !== 'gone') {
      console.log(`[SiteBrowser] From the page: ${msg.type}${msg.url ? ` ${String(msg.url).slice(0, 120)}` : ''}${msg.id ? ` ${msg.id}` : ''}${msg.text ? ` ${String(msg.text).slice(0, 200)}` : ''}`);
    }
    if (msg.type === 'gone') { this.scriptIn = false; return; }
    if (msg.type === 'hello') { this.scriptIn = true; return; }
    try { this.opts.onMessage(msg); } catch (err) { console.warn('[SiteBrowser] Message failed:', err); }
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.injectTimer);
    const go = this.go;
    this.go = null;
    this.component = null;
    try { if (go) this.core.destroyObject(go); } catch (e) { console.warn('[SiteBrowser] Could not remove the window:', e); }
  }
}
