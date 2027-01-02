// What Browse's window has open that can be added, and adding it.

import { addWaits, canAdd, isHost, send } from './actions';
import { RADIO_CHECK_RETRY_MS } from './constants';
import type { DetectedMedia, SiteBrowserMessage, VideoItem } from './external';
import { browseList } from './saved-lists';
import { doSearch, setSearchText } from './search';
import type { BrowseOffer, PanelState } from './types';
import { closeBrowse } from './browse-window';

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
  if (msg.type === 'playing') {
    const before = panel.browsePlaying;
    panel.browsePlaying = Array.isArray(msg.links) && msg.links.length ? msg : null;
    if (!offerPlaying(panel) && !(before && before.pressed)) dropStopped(panel);
    return;
  }
  if (msg.type !== 'page') return;
  panel.browsePage = msg;
  // A page that is nothing's own offers what still plays on it, or else nothing. Moving to another
  // page leaves a Shoutcast station's offer up, but not a Tubi title's.
  panel.browsePageOffers = offerPage(panel, msg);
  if (panel.browsePageOffers || offerPlaying(panel)) return;
  if (panel.browseOffer && panel.browseOffer.kind !== 'station') setBrowseOffer(panel, null);
}

// Offers what plays on the page, by the first of its links that is a video's, song's or station's
// (see PAGE_SCRIPT). One only near it doesn't replace the offer of the page it's on. Whether one was.
function offerPlaying(panel: PanelState): boolean {
  const playing = panel.browsePlaying;
  const offered = !!playing && playing.links!.slice(0, 40).some(l => !!l && !(l.weak && panel.browsePageOffers) && offerPage(panel, { type: 'page', url: l.url, title: l.title }));
  if (offered) panel.browsePlayingLink = panel.browseOffer ? panel.browseOffer.link : '';
  return offered;
}

// What played has stopped: its offer gives way to the page's own, if it has one. One closed (✕), or
// made by something else since, stays as it is, and so does a song only pressed to play, which
// never played here (see PAGE_SCRIPT).
function dropStopped(panel: PanelState): void {
  const o = panel.browseOffer;
  const link = panel.browsePlayingLink;
  panel.browsePlayingLink = '';
  if (!o || !link || o.link !== link) return;
  if (!(panel.browsePageOffers && panel.browsePage && offerPage(panel, panel.browsePage))) setBrowseOffer(panel, null);
}

// Offers the video, song or station a page is the own page of. Whether it is one.
function offerPage(panel: PanelState, msg: SiteBrowserMessage): boolean {
  const media = window.MediaSources ? MediaSources.detect(String(msg.url || '')) : null;
  // An internet-radio.com station's own page offers that station ("Name - Internet Radio").
  if (media && media.type === 'radio' && media.site === 'internetradio') {
    const link = `https://www.internet-radio.com/station/${media.id}/`;
    if (panel.browseOffer && panel.browseOffer.link === link) return true;
    const name =
      String(msg.title || '')
        .replace(/\s+-\s+Internet Radio\s*$/i, '')
        .trim()
        .slice(0, 120) || panel.tr('Radio station');
    setBrowseOffer(panel, { link, title: name, kind: 'station', check: 'checking' });
    askRadioCheck(panel, link);
    return true;
  }
  // A song's own page on SoundCloud or Audiomack offers the song: "Stream Song by Artist | Listen
  // online for free on SoundCloud", "Song by Artist: Listen on Audiomack".
  if (media && (media.type === 'soundcloud' || media.type === 'audiomack')) {
    const link = media.type === 'soundcloud' ? `https://soundcloud.com/${media.id}` : `https://audiomack.com/${String(media.id).replace('/', '/song/')}`;
    if (panel.browseOffer && panel.browseOffer.link === link) return true;
    const title =
      String(msg.title || '')
        .replace(/^Stream\s+/i, '')
        .replace(/\s*\|\s*(Listen online|Audiomack|SoundCloud).*$/i, '')
        .replace(/:\s*Listen on Audiomack.*$/i, '')
        .trim()
        .slice(0, 120) || panel.tr('Song');
    setBrowseOffer(panel, { link, title, kind: 'song' });
    return true;
  }
  const found = media ? pageOffer(panel, media, msg) : null;
  if (found) {
    const old = panel.browseOffer;
    if (old && old.link === found.link) {
      // The same page, whose title came late (YouTube sets it after the address).
      if (old.title !== found.title) setBrowseOffer(panel, Object.assign({}, old, { title: found.title }));
      return true;
    }
    setBrowseOffer(panel, found);
    if (found.kind === 'station') askRadioCheck(panel, found.link);
    return true;
  }
  if (!media || media.type !== 'tubi') return false;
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
  return true;
}

// The sites whose own pages of a video, song or station are offered by their address alone.
const PAGE_TYPES = ['twitch', 'twitchclip', 'vimeo', 'loc', 'nasa', 'eso', 'bilibili', 'beatsaver', 'audius', 'mixcloud', 'hayasaka', 'monochrome', 'peertube', 'owncast', 'streamable'];
const SONG_TYPES = ['beatsaver', 'audius', 'mixcloud', 'hayasaka', 'monochrome'];
// What sites put round a page's own name in its title.
const TITLE_EXTRAS = [
  /^\(\d+\)\s+/, // YouTube's count of notifications
  /^SomaFM( Player)?\s*[:|-]\s*/i,
  /\s+-\s+Song Download.*$/i, // JioSaavn
  /\s+:\s+Free Download.*$/i, // the Internet Archive
  /_(哔哩哔哩.*|Bilibili)$/i,
  /\s+on Vimeo$/i,
  /\s*[-–|•·@]\s*(YouTube|Twitch|Vimeo|Library of Congress|NASA\+?|ESO|ESA\/Hubble|BeatSaver(\.com)?|Audius|Mixcloud|JioSaavn|radio-browser\.info|SomaFM|Rcast(\.net)?|OndaCast)\s*$/i
];
const ONLY_A_SITE = /^(YouTube|Twitch|Vimeo|NASA\+?|ESO|BeatSaver(\.com)?|Audius\b.*|Mixcloud|JioSaavn|radio-browser\.info|SomaFM|Rcast(\.net)?|OndaCast|Internet Archive.*|Just a moment\.*)$/i;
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
  // An unlisted Vimeo video only plays with its key, which can be in what's left off here (?h=).
  if (media.type === 'vimeo' && media.hash && !u.pathname.split('/').includes(media.hash)) {
    return { link: `https://vimeo.com/${media.id}/${media.hash}`, title: pageTitle(panel, msg.title, 'Video'), kind: 'link' };
  }
  if (media.type === 'peertube') {
    // "<video> - <the site's own name>", and there are too many sites to know their names.
    return { link: page, title: pageTitle(panel, String(msg.title || '').replace(/\s+-\s+(?:(?!\s-\s).)+$/, ''), 'Video'), kind: 'link' };
  }
  if (media.type === 'owncast') {
    return { link: `${page}#owncast`, title: pageTitle(panel, msg.title, 'Live stream'), kind: 'link' };
  }
  if (media.type === 'bilibili') {
    // Without the site's language (/zh-Hans/video/...), as the server keeps it.
    const part = Number(media.part) > 1 ? `?p=${media.part}` : '';
    return { link: `https://www.bilibili.com/video/${media.id}/${part}`, title: pageTitle(panel, msg.title, 'Video'), kind: 'link' };
  }
  return { link: page, title: pageTitle(panel, msg.title, song ? 'Song' : 'Video'), kind: song ? 'song' : 'link' };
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
    doSearch(panel, o.kind === 'album');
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
