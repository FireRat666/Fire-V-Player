// Browse (site-browser.js) window management, offer bar, radio checks, and the in-world Donate window.

import { addWaits, canAdd, isHost, send } from './actions';
import {
  BROWSE_PLACES,
  BROWSE_SITES,
  DONATE_FRONT_M,
  DONATE_PAGE_H,
  DONATE_PAGE_W,
  DONATE_SAFE_HOSTS,
  DONATE_URL,
  RADIO_CHECK_RETRY_MS,
  SEARCH_SOURCES
} from './constants';
import { openLink } from './elements';
import type { BSBrowserMessageEvent, BSGameObject, BSVector3, DetectedMedia, SiteBrowserMessage, VideoItem } from './external';
import { withTimeout } from './math';
import { browseList } from './saved-lists';
import { doSearch, setSearchText } from './search';
import { loadSetting, saveSetting } from './storage';
import type { BrowseOffer, BrowsePlace, BrowseSiteKey, PanelState } from './types';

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
const SITE_NAMES: Partial<Record<BrowseSiteKey, string>> = { hayasaka: 'JioSaavn' };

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

// The donate panel (firer.at/donate) in a window in front of this panel, only for this viewer.
// A second press, or the page's own close button, closes it.
export async function toggleDonate(panel: PanelState): Promise<void> {
  if (panel.donateWindow || panel.donateOpening) {
    closeDonate(panel);
    return;
  }
  if (typeof BS === 'undefined' || (typeof BS.Browser !== 'function' && typeof BS.BanterBrowser !== 'function')) {
    openLink(panel, DONATE_URL.replace('?embed=1', ''));
    return;
  }
  const token = (panel.donateOpening = {});
  const core = panel.core;
  let go: BSGameObject | null = null; // once made, so a failure after can take it away again
  try {
    // The same size as Browse's window: 1.6 m wide. Level with the panel's middle, just in front
    // of it (DONATE_FRONT_M), so it covers the panel rather than hanging below it.
    const k = (1.6 * 1300) / DONATE_PAGE_W;
    go = await core.makeObject('FireVPlayer_DonateWindow', {
      parent: panel.mover,
      position: new BS.Vector3(0, panel.handleDrop || 0, -DONATE_FRONT_M),
      rotation: new BS.Vector3(0, 0, 0),
      scale: new BS.Vector3(k, k, 1),
      layer: 5
    });
    if (panel.donateOpening !== token || panel.destroyed) {
      core.destroyObject(go);
      return;
    }
    go.On('browser-message', e => onDonateMessage(panel, e));
    const component = await core.addComponent(
      go,
      core.bsComponent(
        'Browser',
        { url: DONATE_URL, pageWidth: DONATE_PAGE_W, pageHeight: DONATE_PAGE_H, pixelsPerUnit: 1300 },
        'BanterBrowser',
        [DONATE_URL, false, 1300, DONATE_PAGE_W, DONATE_PAGE_H, null]
      )
    );
    if (panel.donateOpening !== token || panel.destroyed) {
      core.destroyObject(go);
      return;
    }
    try {
      if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(true);
    } catch (e) {}
    panel.donateWindow = go;
    panel.donateOpening = false;
    panel.setText(panel.donateBtn, '✕ Close Donate');
  } catch (e) {
    console.warn('[PlaylistPanel] Could not open the donate window:', e);
    if (go && go !== panel.donateWindow) {
      try {
        core.destroyObject(go);
      } catch (err) {}
    }
    // Only for the opening still wanted: closed meanwhile (or the panel gone), nothing opens.
    if (panel.donateOpening !== token || panel.destroyed) return;
    panel.donateOpening = false;
    openLink(panel, DONATE_URL.replace('?embed=1', ''));
  }
}

export function onDonateMessage(panel: PanelState, e: BSBrowserMessageEvent): void {
  let msg: { from?: string; action?: string; url?: string } | null = null;
  try {
    msg = JSON.parse(String(e.detail)) as { from?: string; action?: string; url?: string };
  } catch (err) {
    return;
  }
  if (!msg || msg.from !== 'donate-panel') return;
  if (msg.action === 'close') closeDonate(panel);
  else if (msg.action === 'open') {
    try {
      const url = new URL(String(msg.url));
      if (url.protocol === 'https:' && DONATE_SAFE_HOSTS.test(url.hostname)) openLink(panel, url.href);
    } catch (err) {}
  }
}

export function closeDonate(panel: PanelState): void {
  panel.donateOpening = false;
  const go = panel.donateWindow;
  panel.donateWindow = null;
  if (go) {
    try {
      panel.core.destroyObject(go);
    } catch (e) {}
  }
  if (panel.donateBtn) panel.setText(panel.donateBtn, '♥ Donate');
}

// Closes the browser window. The panel forgets it first, so Close works even if removing the
// window fails.
export function closeBrowse(panel: PanelState): void {
  panel.browseOpening = false;
  const browser = panel.siteBrowser;
  panel.siteBrowser = null;
  panel.browseOffer = null;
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

// A message from the browser window's page: the page it moved to, or a station played there.
export function onBrowseMessage(panel: PanelState, msg: SiteBrowserMessage): void {
  // The bar's buttons act only on the offer they were shown for: one pressed as the offer changed
  // (another page, or a station played meanwhile), or a message that doesn't name the offer, is
  // ignored. The panel's own buttons are the ones to trust; the bar is the same offer on the page.
  if (msg.type === 'add' || msg.type === 'now' || msg.type === 'extra') {
    const o = panel.browseOffer;
    if (!o || msg.link !== o.link || msg.token !== o.token) {
      if (o) panel.setStatus('That offer changed. Press it again.');
      return;
    }
    if (msg.type === 'extra' && o.kind !== 'album') showEpisodes(panel, o.link);
    else addBrowseOffer(panel, msg.type === 'now');
    return;
  }
  if (msg.type === 'station' && msg.site === 'internetradio') {
    const name = String(msg.name || '').trim().slice(0, 120) || panel.tr('Radio station');
    const id = String(msg.id || '');
    const stream = String(msg.stream || '').replace(/#.*$/, '');
    // A station the site hosts is kept by its page; one it only lists, by its stream (marked).
    const link = /^[a-z0-9][a-z0-9._-]{0,79}$/.test(id)
      ? `https://www.internet-radio.com/station/${id}/`
      : /^https?:\/\/\S+$/i.test(stream)
        ? `${stream}#internet-radio`
        : '';
    if (!link) return;
    setBrowseOffer(panel, { link, title: name, kind: 'station', check: 'checking' });
    askRadioCheck(panel, link);
    return;
  }
  if (msg.type === 'station' && /^\d{1,12}$/.test(String(msg.id || ''))) {
    const name = String(msg.name || '').trim().slice(0, 120) || panel.tr('Radio station');
    const link = `https://directory.shoutcast.com/sbin/tunein-station.m3u?id=${msg.id}`;
    // The server says whether it can play here (an https stream, or the relay): RADIO_CHECK_RESULT.
    setBrowseOffer(panel, { link, title: name, kind: 'station', check: 'checking' });
    askRadioCheck(panel, link);
    return;
  }
  if (msg.type !== 'page') return;
  const media = window.MediaSources ? MediaSources.detect(String(msg.url || '')) : null;
  // An internet-radio.com station's own page offers that station ("Name - Internet Radio").
  if (media && media.type === 'radio' && media.site === 'internetradio') {
    const link = `https://www.internet-radio.com/station/${media.id}/`;
    if (panel.browseOffer && panel.browseOffer.link === link) return;
    const name =
      String(msg.title || '')
        .replace(/\s+-\s+Internet Radio\s*$/i, '')
        .trim()
        .slice(0, 120) || panel.tr('Radio station');
    setBrowseOffer(panel, { link, title: name, kind: 'station', check: 'checking' });
    askRadioCheck(panel, link);
    return;
  }
  // A song's own page on SoundCloud or Audiomack offers the song: "Stream Song by Artist | Listen
  // online for free on SoundCloud", "Song by Artist: Listen on Audiomack".
  if (media && (media.type === 'soundcloud' || media.type === 'audiomack')) {
    const link = media.type === 'soundcloud' ? `https://soundcloud.com/${media.id}` : `https://audiomack.com/${String(media.id).replace('/', '/song/')}`;
    if (panel.browseOffer && panel.browseOffer.link === link) return;
    const title =
      String(msg.title || '')
        .replace(/^Stream\s+/i, '')
        .replace(/\s*\|\s*(Listen online|Audiomack|SoundCloud).*$/i, '')
        .replace(/:\s*Listen on Audiomack.*$/i, '')
        .trim()
        .slice(0, 120) || panel.tr('Song');
    setBrowseOffer(panel, { link, title, kind: 'song' });
    return;
  }
  const found = media ? pageOffer(panel, media, msg) : null;
  if (found) {
    const old = panel.browseOffer;
    if (old && old.link === found.link) {
      // The same page, whose title came late (YouTube sets it after the address).
      if (old.title !== found.title) setBrowseOffer(panel, Object.assign({}, old, { title: found.title }));
      return;
    }
    setBrowseOffer(panel, found);
    if (found.kind === 'station') askRadioCheck(panel, found.link);
    return;
  }
  if (!media || media.type !== 'tubi') {
    // Moving to another page leaves a Shoutcast station's offer up, but not a Tubi title's.
    if (panel.browseOffer && panel.browseOffer.kind !== 'station') setBrowseOffer(panel, null);
    return;
  }
  // The page's title: "Name (2020) - Stream Free | Tubi" (a movie) or "Watch Name Streaming
  // Online | Tubi Free TV" (a series).
  const title =
    String(msg.title || '')
      .replace(/^Watch\s+/i, '')
      .replace(/\s*\|\s*Tubi.*$/i, '')
      .replace(/\s+[-–]\s+Stream(ing)? Free.*$/i, '')
      .replace(/\s+Streaming Online$/i, '')
      .replace(/\s*\(\d{4}\)\s*$/, '')
      .trim()
      .slice(0, 120) || panel.tr(media.kind === 'series' ? 'Tubi series' : 'Tubi video');
  const path = media.kind === 'series' ? 'series' : media.kind === 'episode' ? 'tv-shows' : 'movies';
  // A season picked on a series' page (its address ends in /season-2) offers that season alone.
  // Season 0 (specials) is a season too; a series with none named has no season part.
  const season = media.kind === 'series' && Number.isInteger(media.season) ? (media.season as number) : null;
  setBrowseOffer(panel, {
    link: `https://tubitv.com/${path}/${media.id}${season != null ? `/season-${season}` : ''}`,
    title: season != null && !/season\s*\d/i.test(title) ? `${title}, ${panel.tr('Season {n}', { n: season })}` : title,
    kind: media.kind === 'series' ? 'series' : 'video'
  });
}

// The sites whose own pages of a video, song or station are offered by their address alone.
const PAGE_TYPES = ['twitch', 'twitchclip', 'vimeo', 'loc', 'nasa', 'eso', 'bilibili', 'beatsaver', 'audius', 'mixcloud', 'hayasaka'];
const SONG_TYPES = ['beatsaver', 'audius', 'mixcloud', 'hayasaka'];
// What sites put round a page's own name in its title.
const TITLE_EXTRAS = [
  /^\(\d+\)\s+/, // YouTube's count of notifications
  /^SomaFM\s*[:|-]\s*/i,
  /\s+-\s+Song Download.*$/i, // JioSaavn
  /\s+:\s+Free Download.*$/i, // the Internet Archive
  /_哔哩哔哩.*$/,
  /\s+on Vimeo$/i,
  /\s*[-–|•·@]\s*(YouTube|Twitch|Vimeo|Library of Congress|NASA\+?|ESO|ESA\/Hubble|BeatSaver(\.com)?|Audius|Mixcloud|JioSaavn|radio-browser\.info|SomaFM|Rcast(\.net)?|OndaCast)\s*$/i
];
const ONLY_A_SITE = /^(YouTube|Twitch|Vimeo|NASA\+?|ESO|BeatSaver(\.com)?|Audius\b.*|Mixcloud|JioSaavn|radio-browser\.info|SomaFM|Rcast(\.net)?|OndaCast|Internet Archive.*)$/i;

function pageTitle(panel: PanelState, title: unknown, fallback: string): string {
  let t = String(title || '').trim();
  for (const extra of TITLE_EXTRAS) t = t.replace(extra, '').trim();
  return ONLY_A_SITE.test(t) ? panel.tr(fallback) : t.slice(0, 120) || panel.tr(fallback);
}

// What a page open in Browse offers, on the sites that need nothing special, or null when it isn't
// a video's, song's or station's own page. The link is the page's address without its extras.
function pageOffer(panel: PanelState, media: DetectedMedia, msg: SiteBrowserMessage): BrowseOffer | null {
  const u = MediaSources.parseUrl(String(msg.url || ''));
  if (!u) return null;
  const page = u.origin + u.pathname;
  if (media.type === 'youtube') {
    const id = MediaSources.youtubeId(u.href);
    if (!id) return null;
    const link = `https://www.youtube.com/${/^\/shorts\//.test(u.pathname) ? 'shorts/' : 'watch?v='}${id}`;
    return { link, title: pageTitle(panel, msg.title, 'Video'), kind: 'link' };
  }
  if (media.type === 'radio' && media.site) {
    return { link: page, title: pageTitle(panel, msg.title, 'Radio station'), kind: 'station', check: 'checking' };
  }
  if (media.type === 'archive' && media.id && u.hostname.replace(/^www\./, '') === 'archive.org') {
    const title = pageTitle(panel, msg.title, 'Video');
    // A song picked in an album has its file in the address.
    if (media.file) {
      const path = String(media.file).split('/').map(encodeURIComponent).join('/');
      return { link: `https://archive.org/download/${media.id}/${path}`, title, kind: 'link' };
    }
    const link = `https://archive.org/details/${media.id}`;
    if (msg.media === 'audio' || msg.media === 'etree') return { link, title, kind: 'album' };
    // Not a collection, a book or a picture. (No type came when the page couldn't ask for it.)
    return !msg.media || msg.media === 'movies' ? { link, title, kind: 'link' } : null;
  }
  if (!PAGE_TYPES.includes(media.type)) return null;
  if (media.type === 'bilibili' && panel.core.allowMature !== true) return null;
  const song = SONG_TYPES.includes(media.type);
  const part = media.type === 'bilibili' && Number(media.part) > 1 ? `?p=${media.part}` : '';
  return { link: page + part, title: pageTitle(panel, msg.title, song ? 'Song' : 'Video'), kind: song ? 'song' : 'link' };
}

// Asks the server whether a station can play here, and again every RADIO_CHECK_RETRY_MS while
// its offer still waits: a reply lost with the connection would leave it checking for good.
// The server keeps its answer a while, so asking again costs it little.
export function askRadioCheck(panel: PanelState, link: string): void {
  if (panel.radioCheckTimer) clearTimeout(panel.radioCheckTimer);
  send(panel, Commands.RADIO_CHECK, { link });
  panel.radioCheckTimer = setTimeout(() => {
    const o = panel.browseOffer;
    if (panel.destroyed || !o || o.link !== link || o.check !== 'checking') return;
    askRadioCheck(panel, link);
  }, RADIO_CHECK_RETRY_MS);
}

// Shows what Browse found, in the panel and as a bar on the page, or hides it (null).
export function setBrowseOffer(panel: PanelState, offer: BrowseOffer | null): void {
  // Each offer shown gets its own token, which the bar's buttons send back (see onBrowseMessage).
  if (offer && !offer.token) offer.token = Math.random().toString(36).slice(2, 12);
  panel.browseOffer = offer;
  panel.browseOfferHost = isHost(panel); // its buttons depend on it (Play Now is the host's)
  if (panel.siteBrowser) {
    // A station the server found can't play here (only over http, with the relay off) has no buttons.
    const bad = !!offer && offer.check === 'bad';
    // A station still being checked shows no buttons yet either.
    const ready = !!offer && !bad && offer.check !== 'checking';
    // More than one thing to add: they're picked in the panel.
    const many = !!offer && (offer.kind === 'series' || offer.kind === 'album');
    let question = panel.karaoke ? 'Sing "{title}"?' : 'Add "{title}" to the playlist?';
    if (offer && offer.kind === 'series') question = 'Add episodes of "{title}" to the playlist?';
    if (offer && offer.kind === 'album') question = 'Pick songs from "{title}"?';
    const note =
      !offer || offer.kind !== 'station'
        ? ''
        : bad
          ? offer.error || panel.tr("That station can't play here.")
          : offer.check === 'ok'
            ? panel.tr("The website can't play this station itself, but the Fire Player can: add it with the bar above.")
            : panel.tr("The website can't play this station itself. Checking whether the Fire Player can...");
    panel.siteBrowser.offer(
      offer
        ? {
            text: bad
              ? panel.tr('"{title}" can\'t play here.', { title: offer.title })
              : panel.tr(question, { title: offer.title }),
            now: ready && !many && isHost(panel) && !panel.karaoke ? panel.tr('Play Now') : '',
            add: !ready || many ? '' : panel.tr(panel.karaoke ? 'Pick This Song' : 'Add to Playlist'),
            extra: offer.kind === 'series' ? panel.tr('Pick Episodes') : many ? panel.tr('Pick Songs') : '',
            note,
            what: offer.kind,
            link: offer.link,
            token: offer.token || ''
          }
        : null
    );
  }
  panel.renderSoon();
}

// Adds what Browse found, or plays it now (the host). The server looks its title and length up,
// except a Tubi title's, which this device looks up when it can (the server may be in a country
// Tubi doesn't serve).
export async function addBrowseOffer(panel: PanelState, now: boolean): Promise<void> {
  const o = panel.browseOffer;
  if (!o) return;
  if (o.kind === 'series') {
    showEpisodes(panel, o.link);
    return;
  }
  // In karaoke the song becomes Search's result, with its Preview and Sing It buttons. An
  // album's songs are Search's results too, to pick from.
  if (panel.karaoke || o.kind === 'album') {
    closeBrowse(panel);
    setSearchText(panel, o.link);
    doSearch(panel);
    return;
  }
  if (o.check === 'bad') {
    panel.setStatus(o.error || "That station can't play here.");
    return;
  }
  if (o.check === 'checking') {
    panel.setStatus("The website can't play this station itself. Checking whether the Fire Player can...");
    return;
  }
  if (now && !isHost(panel)) {
    panel.setStatus('Only the host can play something now.');
    return;
  }
  if (!now && !canAdd(panel) && !addWaits(panel)) {
    panel.setStatus('The player is locked: only the host can add videos.');
    return;
  }
  if (!panel.core.connected()) {
    panel.setStatus('Not connected to the server. Reconnecting...', 4000);
    return;
  }
  let what: string | VideoItem = o.link;
  // The window this offer came from: a lookup below may outlast it (closed, or Browse opened again).
  const browser = panel.siteBrowser;
  // Only the latest Add or Now may close the window or put its offer back.
  const n = (panel.browseActionN = (panel.browseActionN || 0) + 1);
  const ours = (): boolean =>
    n === panel.browseActionN && !!browser && panel.siteBrowser === browser && (!panel.browseOffer || panel.browseOffer === o);
  if (o.kind === 'video' && window.isBanter && typeof panel.core.tubiResolver === 'function') {
    setBrowseOffer(panel, null);
    panel.setStatus(panel.tr('Looking up "{title}"...', { title: o.title }), 0);
    try {
      const tubi = await panel.core.tubiResolver();
      const found = tubi ? await tubi.stream(o.link) : null;
      if (found && found.ok) {
        what = { title: found.title || o.title, link: o.link, duration: found.duration, thumbnail: found.thumbnail, mature: found.mature };
      }
    } catch (e) {}
    if (panel.destroyed) return;
    // A newer Add or Now was pressed during the lookup: this one is dropped, so it can't start
    // playback (or add) after it.
    if (n !== panel.browseActionN) return;
  }
  if (!send(panel, now ? Commands.ADD_AND_PLAY : Commands.ADD_TO_PLAYLIST, what)) {
    // Not sent (the connection dropped): the offer stays, to press again once it's back.
    if (!panel.browseOffer && ours()) setBrowseOffer(panel, o);
    panel.setStatus('Not connected to the server. Reconnecting...', 4000);
    return;
  }
  // Sent, so done with the site: it closes (Browse opens it again for more), unless it's
  // another window now, or the same one with a newer offer.
  if (ours()) closeBrowse(panel);
  if (now) panel.setStatus(panel.tr('Playing "{title}"', { title: o.title }));
  else {
    panel.setStatus(
      addWaits(panel) ? panel.tr('Asking the host to add "{title}"...', { title: o.title }) : panel.tr('Adding "{title}"...', { title: o.title })
    );
  }
}

// A Tubi series' episodes, in the Lists tab: each one to add, play or play next, or all of them.
export function showEpisodes(panel: PanelState, link: string | null | undefined): void {
  if (!link) return;
  // Browse's series: its episodes are picked in the panel, so the site closes (Browse opens it again).
  // A series opened from Search leaves Browse's offer (another title, or a station) as it is.
  if (panel.browseOffer && panel.browseOffer.link === link) closeBrowse(panel);
  browseList(panel, link);
  panel.setStatus('The episodes are in Lists: add the ones you want, or + All.', 6000);
}
