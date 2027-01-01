// Browse's window beside the panel: opening, moving and closing it.

import { BROWSE_PLACES, BROWSE_SITES, SEARCH_SOURCES } from './constants';
import type { BSVector3 } from './external';
import { withTimeout } from './math';
import { loadSetting, saveSetting } from './storage';
import type { BrowsePlace, BrowseSiteKey, PanelState } from './types';
import { onBrowseMessage, setBrowseOffer } from './browse-offer';

// What to do in each site's window, where there's more to say than openedText's own words.
const BROWSE_OPENED: Partial<Record<BrowseSiteKey, string>> = {
  tubi: 'Tubi is open beside the panel. Open a movie or a series there to add it.',
  internetradio: "internet-radio.com is open beside the panel. Press Play on a station there, or open a station's page, to add it.",
  shoutcast: 'Shoutcast is open beside the panel. Press Play on a station there to add it.',
  soundcloud: "SoundCloud is open beside the panel. Press a song's name there to open it, then pick it. Most official uploads there are cut short or copy-protected, so pick another.",
  audiomack: "Audiomack is open beside the panel. Press a song's name there to open it, then pick it."
};
function openedText(panel: PanelState, site: BrowseSiteKey): string {
  return BROWSE_OPENED[site] || panel.tr('{site} is open beside the panel. Open something there to add it.', { site: SITE_NAMES[site] || SEARCH_SOURCES[site].label });
}

// Hayasaka has no pages for its songs, which are JioSaavn's, so Browse opens JioSaavn.
const SITE_NAMES: Partial<Record<BrowseSiteKey, string>> = { hayasaka: 'JioSaavn', monochrome: 'Monochrome', amhook: 'am-hook', fantastic: 'Fantastic' };

// Whether this client can open a site in a browser window (a BS Browser).
export function canBrowse(panel: PanelState): boolean {
  return typeof BS !== 'undefined' && (typeof BS.Browser === 'function' || typeof BS.BanterBrowser === 'function');
}

// Opens the picked source's site in a window beside the panel, or closes the
// one that's open.
export async function toggleBrowse(panel: PanelState): Promise<void> {
  if (panel.siteBrowser || panel.browseOpening) {
    closeBrowse(panel);
    return;
  }
  const site = panel.searchSource;
  if (!(BROWSE_SITES as readonly string[]).includes(site)) {
    panel.setStatus('That one has no site to browse. Pick another.');
    return;
  }
  await openBrowse(panel, site as BrowseSiteKey);
}

// Opens a site beside the panel, or its search for `query` (in the window that's open, if one is).
export async function openBrowse(panel: PanelState, site: BrowseSiteKey, query?: string): Promise<void> {
  if (!canBrowse(panel)) {
    panel.setStatus("This app can't open a browser window here.");
    return;
  }
  panel.sourceGridOpen = false;
  if (panel.siteBrowser) {
    setBrowseOffer(panel, null);
    panel.siteBrowser.open(site, query).catch(() => {});
    panel.setStatus(openedText(panel, site), 8000);
    return;
  }
  if (typeof FireSiteBrowser === 'undefined') {
    panel.setStatus('Opening the browser...', 0);
    // This opening's own token: a Close (or a newer opening) meanwhile takes it away.
    const token = (panel.browseOpening = {});
    panel.render();
    try {
      await withTimeout(panel.core.setupScript(null, 'site-browser'), 20000, 'Loading the browser');
    } catch (e) {
      const msg = e instanceof Error ? e.message : e;
      console.warn('[PlaylistPanel]', msg);
    }
    if (panel.browseOpening !== token) return;
    panel.browseOpening = false;
    if (panel.destroyed) return;
    panel.render();
    if (typeof FireSiteBrowser === 'undefined') {
      panel.setStatus("Couldn't open the browser.");
      return;
    }
  }
  // Beside the panel (or in front of it: see moveBrowse), in the panel's mover so it moves with it.
  const browser = (panel.siteBrowser = new FireSiteBrowser(panel.core, {
    parent: panel.mover,
    position: browsePosition(panel, browsePlace()),
    onMessage: msg => onBrowseMessage(panel, msg),
    // The site's own sound plays at the volume this viewer hears the Fire Player at.
    getVolume: () => (typeof panel.core.heardVolume === 'function' ? panel.core.heardVolume() : 100)
  }));
  try {
    await browser.open(site, query);
  } catch (e) {
    // The failed attempt's window goes, and only while it's still the open one does it say so:
    // a Close, or a newer Browse, since then has its own say.
    const ours = panel.siteBrowser === browser;
    if (ours) panel.siteBrowser = null;
    try {
      browser.destroy();
    } catch (err) {}
    if (!ours) return;
    panel.setStatus("Couldn't open the browser.");
    panel.render();
    return;
  }
  if (panel.siteBrowser !== browser || panel.destroyed) return;
  panel.setStatus(openedText(panel, site), 8000);
  panel.render();
}

// Where Browse's window goes, kept on this device for this world (its page's own storage): 'right'
// of the panel, 'left' of it (when the panel sits left of the screen, the right is behind the
// screen), or 'front', nearer the viewer and low enough that the panel's top (Close Browser,
// Move Browser) shows above it.
export function browsePlace(): BrowsePlace {
  return loadSetting('fvpBrowsePlace', BROWSE_PLACES, 'right');
}
export function browsePosition(panel: PanelState, place: BrowsePlace): BSVector3 {
  const beside = (panel.panelWidthM || 0) / 2 + 0.06 + FireSiteBrowser.width() / 2;
  const drop = panel.handleDrop || 0;
  if (place === 'left') return new BS.Vector3(-beside, drop, 0);
  if (place === 'front') return new BS.Vector3(0, drop - FireSiteBrowser.height() / 2 - 0.1, -0.45);
  return new BS.Vector3(beside, drop, 0);
}
export function moveBrowse(panel: PanelState): void {
  const browser = panel.siteBrowser;
  if (!browser) return;
  const place = BROWSE_PLACES[(BROWSE_PLACES.indexOf(browsePlace()) + 1) % BROWSE_PLACES.length];
  saveSetting('fvpBrowsePlace', place);
  browser.moveTo(browsePosition(panel, place));
  const messages: Record<BrowsePlace, string> = {
    right: 'The browser is on the right of the panel.',
    left: 'The browser is on the left of the panel.',
    front: 'The browser is in front of the panel.'
  };
  panel.setStatus(messages[place], 4000);
}

// Closes the browser window. The panel forgets it first, so Close works even if removing the
// window fails.
export function closeBrowse(panel: PanelState): void {
  panel.browseOpening = false;
  const browser = panel.siteBrowser;
  panel.siteBrowser = null;
  panel.browseOffer = null;
  panel.browsePlaying = null;
  panel.browsePlayingLink = '';
  panel.browsePage = null;
  panel.browsePageOffers = false;
  if (browser) {
    try {
      browser.destroy();
    } catch (e) {
      console.warn('[PlaylistPanel] Could not close the browser window:', e);
    }
    console.log('[PlaylistPanel] Closed the browser window.');
  }
  panel.renderSoon();
}
