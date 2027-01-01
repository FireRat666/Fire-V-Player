/**
 * @fileoverview Songs from music sites, by their APIs and players:
 * - am-hook and Fantastic: catalog metadata for pasted links, played on the site's song page.
 * - Audius (https://audius.co): search and streams, with no key.
 * - Mixcloud (https://www.mixcloud.com): search, with no key. Plays in Mixcloud's own player.
 * - Hayasaka (hayasaka.8man.in, a JioSaavn proxy): search, and streams from JioSaavn's CDN.
 *   A song's link is its JioSaavn page (www.jiosaavn.com/song/...), as the site has no song pages.
 * - Monochrome (monochrome.st): search, and streams from its own CDN behind a Turnstile playback
 *   session. A song's link is its track page (monochrome.st/track/<id>).
 * - SoundCloud and Audiomack: links only, as their search needs a key. They play in the sites' own
 *   players, and the panel searches them on the sites themselves (see src/site-browser).
 * No sound goes through this server.
 * @module server/music
 */

import MediaSources = require('../public/media-sources.js');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');

type MusicSite = 'audius' | 'mixcloud' | 'soundcloud' | 'audiomack' | 'hayasaka' | 'monochrome' | 'amhook' | 'fantastic';

interface MusicItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  source: MusicSite;
}

interface AudiusTrack {
  id?: unknown;
  title?: unknown;
  duration?: unknown;
  permalink?: unknown;
  is_streamable?: unknown;
  is_stream_gated?: unknown;
  is_delete?: unknown;
  is_unlisted?: unknown;
  artwork?: Record<string, unknown> | null;
  user?: { name?: unknown } | null;
}

interface MixcloudShow {
  key?: unknown;
  name?: unknown;
  audio_length?: unknown;
  pictures?: Record<string, unknown> | null;
  user?: { name?: unknown } | null;
}

interface OEmbed {
  title?: unknown;
  author_name?: unknown;
  thumbnail_url?: unknown;
}

interface SaavnSong {
  id?: unknown;
  name?: unknown;
  title?: unknown;
  url?: unknown;
  image?: unknown;
  duration?: unknown;
  primaryArtists?: unknown;
  artists?: { primary?: Array<{ name?: unknown } | null | undefined> | null | undefined } | null | undefined;
  downloadUrl?: unknown;
}

const NAMES: Record<MusicSite, string> = {
  audius: 'Audius', mixcloud: 'Mixcloud', soundcloud: 'SoundCloud', audiomack: 'Audiomack',
  hayasaka: 'Hayasaka', monochrome: 'Monochrome', amhook: 'am-hook / Fantastic', fantastic: 'Fantastic'
};
const JUKEBOX = 'https://api.jukebox.work';
const MONO = 'https://apiv2.monochrome.st';
const AUDIUS = 'https://api.audius.co/v1';
const SAAVN = 'https://saavn-home.8man.in/api';
const APP = 'karaoke-player';
const HEADERS = { 'user-agent': `${APP}/1.0`, accept: 'application/json' };
const TIMEOUT_MS = 8000;
const SEARCH_TTL_MS = 10 * 60 * 1000;
const ITEM_TTL_MS = 60 * 60 * 1000;
const MAX_RESULTS = 40;
const cache = new TtlCache<unknown>({ maxEntries: 500 });

const text = (v: unknown, max = 200): string =>
  String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const picture = (v: unknown): string => (/^https:\/\/\S+$/.test(String(v || '')) ? String(v) : '');
const ms = (seconds: unknown): number => (Number(seconds) > 0 ? Math.round(Number(seconds) * 1000) : 0);

/** Fetches JSON from `site`; `gone` is what to say when it isn't there. */
async function fetchJson(site: MusicSite, url: string, gone: string): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404 || res.status === 403) throw new Error(gone);
  if (!res.ok) throw new Error(`Couldn't reach ${NAMES[site]} (it answered ${res.status}). Try again in a moment.`);
  return res.json();
}

/**
 * "Artist - Song", so its lyrics can be found by it. A title that has a dash already names its
 * artist, and a karaoke version's uploader isn't who the song is by.
 */
function songTitle(name: unknown, by: unknown): string {
  const song = text(name);
  const artist = text(by, 100);
  if (!song || !artist || /\s[-–—]\s/.test(song) || song.toLowerCase().includes(artist.toLowerCase())
    || /karaoke|in the style of|made famous by|originally performed/i.test(song)) return song;
  return `${artist} - ${song}`.slice(0, 200);
}

function item(site: MusicSite, link: string, title: string, by: unknown, thumbnail: string, duration: number): MusicItem {
  return {
    title: title || `${NAMES[site]} song`, thumbnail, duration, link,
    channel: { name: text(by, 80) || NAMES[site], link }, source: site
  };
}

function audiusItem(t: AudiusTrack | null | undefined): MusicItem | null {
  const path = String((t && t.permalink) || '');
  if (!t || !/^\/[^/\s]+\/[^/\s]+$/.test(path) || t.is_streamable === false || t.is_stream_gated === true
    || t.is_delete === true || t.is_unlisted === true) return null;
  const by = t.user && t.user.name;
  return item('audius', `https://audius.co${path}`, songTitle(t.title, by), by, picture(t.artwork && t.artwork['480x480']), ms(t.duration));
}

function mixcloudItem(s: MixcloudShow | null | undefined): MusicItem | null {
  const key = String((s && s.key) || '');
  if (!s || !/^\/[^/\s]+\/[^/\s]+\/$/.test(key)) return null;
  const by = s.user && s.user.name;
  return item('mixcloud', `https://www.mixcloud.com${key}`, text(s.name), by, picture(s.pictures && s.pictures.large), ms(s.audio_length));
}

const JIOSAAVN_SONG = /^https:\/\/(?:www\.)?jiosaavn\.com\/song\/[^\s/?#]+\/[^\s/?#]+$/;

function hayasakaItem(s: SaavnSong | null | undefined): MusicItem | null {
  const link = text(s && s.url);
  if (!s || !JIOSAAVN_SONG.test(link)) return null;
  const primary = s.artists && s.artists.primary && s.artists.primary[0] && s.artists.primary[0].name;
  const by = text(primary || s.primaryArtists, 100);
  const images = Array.isArray(s.image) ? s.image : [];
  const biggest = images.length ? images[images.length - 1] : null;
  return item('hayasaka', link, songTitle(s.name || s.title, by), by, picture(biggest && biggest.url), ms(s.duration));
}

interface MonoTrack {
  trackId?: unknown;
  id?: unknown;
  title?: unknown;
  duration?: unknown;
  artwork?: unknown;
  playable?: unknown;
  artistNames?: unknown;
  artists?: Array<{ name?: unknown; displayName?: unknown } | null | undefined> | null;
}

function monochromeItem(t: MonoTrack | null | undefined): MusicItem | null {
  const id = String((t && (t.trackId || t.id)) || '');
  if (!t || !/^\d{17,20}$/.test(id) || t.playable === false) return null;
  const names = Array.isArray(t.artistNames) ? t.artistNames : [];
  const first = t.artists && t.artists[0];
  const by = text(names[0] || (first && (first.name || first.displayName)), 100);
  const duration = Number(t.duration);
  return item('monochrome', `https://monochrome.st/track/${id}`, songTitle(text(t.title, 300), by), by,
    picture(t.artwork), duration > 0 ? Math.round(duration) : 0);
}

/** The track a Monochrome id is, from its catalog. */
function monochromeTrack(id: string): Promise<MonoTrack> {
  return cache.remember(`mono|${id}`, ITEM_TTL_MS,
    () => fetchJson('monochrome', `${JUKEBOX}/catalog/tracks/${encodeURIComponent(id)}`, "That Monochrome song isn't there.")) as Promise<MonoTrack>;
}

/** The whole song a JioSaavn link is to, from hayasaka's proxy. */
function saavnSong(link: string): Promise<SaavnSong> {
  return cache.remember(`saavn|${link}`, ITEM_TTL_MS, async () => {
    const gone = "That Hayasaka song isn't there.";
    const body = await fetchJson('hayasaka', `${SAAVN}/songs?link=${encodeURIComponent(link)}`, gone) as { data?: unknown };
    const song = Array.isArray(body.data) ? body.data[0] : null;
    if (!song) throw new Error(gone);
    return song as SaavnSong;
  }) as Promise<SaavnSong>;
}

/** The best of JioSaavn's quality ladder, as a file the player can load. */
function saavnStreamUrl(song: SaavnSong): string {
  const downloads = Array.isArray(song.downloadUrl) ? song.downloadUrl as Array<{ quality?: unknown; url?: unknown }> : [];
  const https = (v: unknown): boolean => /^https:\/\/\S+$/.test(String(v || ''));
  for (const quality of ['320kbps', '160kbps', '96kbps', '48kbps', '12kbps']) {
    const hit = downloads.find(d => d && String(d.quality) === quality && https(d.url));
    if (hit) return String(hit.url);
  }
  const any = downloads.find(d => d && https(d.url));
  return any ? String(any.url) : '';
}

/**
 * Searches Audius, Mixcloud or Hayasaka.
 * @param {'audius'|'mixcloud'|'hayasaka'|'monochrome'} site
 * @param {string} term
 */
function search(site: 'audius' | 'mixcloud' | 'hayasaka' | 'monochrome' | 'amhook' | 'fantastic', term: string): Promise<MusicItem[]> {
  const q = String(term || '').trim().slice(0, 200);
  return cache.remember(`search|${site}|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const none = `${NAMES[site]} couldn't search for that.`;
    let found: Array<MusicItem | null>;
    if (site === 'audius') {
      const body = await fetchJson(site, `${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=${MAX_RESULTS}&app_name=${APP}`, none) as { data?: AudiusTrack[] };
      found = (Array.isArray(body.data) ? body.data : []).map(audiusItem);
    } else if (site === 'amhook' || site === 'fantastic') {
      const host = site === 'amhook' ? 'music.zhaarey.cn' : 'music.1412520.xyz';
      const body = await fetchJson(site, `https://${host}/amp/v1/catalog/us/search?term=${encodeURIComponent(q)}&types=songs&limit=${MAX_RESULTS}`, none) as { results?: { songs?: { data?: AmSong[] } } };
      const songs = body.results && body.results.songs && body.results.songs.data;
      found = (Array.isArray(songs) ? songs : []).map(s => amHookSearchItem(site, host, s));
    } else if (site === 'monochrome') {
      const body = await fetchJson(site, `${JUKEBOX}/default/search?q=${encodeURIComponent(q)}`, none) as { tracks?: MonoTrack[] };
      found = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, MAX_RESULTS).map(monochromeItem);
    } else if (site === 'hayasaka') {
      const body = await fetchJson(site, `${SAAVN}/search?query=${encodeURIComponent(q)}`, none) as { data?: unknown };
      const songs = body.data && typeof body.data === 'object' ? (body.data as { songs?: unknown }).songs : null;
      const results = songs && typeof songs === 'object' ? (songs as { results?: unknown }).results : null;
      found = (Array.isArray(results) ? results : []).map(hayasakaItem as (v: SaavnSong) => MusicItem | null);
    } else {
      const body = await fetchJson(site, `https://api.mixcloud.com/search/?q=${encodeURIComponent(q)}&type=cloudcast&limit=${MAX_RESULTS}`, none) as { data?: MixcloudShow[] };
      found = (Array.isArray(body.data) ? body.data : []).map(mixcloudItem);
    }
    return found.filter((v): v is MusicItem => !!v);
  }) as Promise<MusicItem[]>;
}

/** The song a link is to, from its site. */
function mediaOf(link: string): { site: MusicSite; id: string } {
  const media = MediaSources.detect(link);
  if (!media || !(media.type in NAMES) || !media.id) throw new Error("That isn't a link to a song I can play.");
  return { site: media.type as MusicSite, id: media.id };
}

function audiusTrack(id: string): Promise<AudiusTrack> {
  return cache.remember(`audius|${id}`, ITEM_TTL_MS, async () => {
    const gone = "That Audius song isn't there.";
    const url = encodeURIComponent(`https://audius.co/${id}`);
    const body = await fetchJson('audius', `${AUDIUS}/resolve?url=${url}&app_name=${APP}`, gone) as { data?: AudiusTrack | AudiusTrack[] };
    const track = Array.isArray(body.data) ? body.data[0] : body.data;
    if (!track || !track.id) throw new Error(gone);
    return track;
  }) as Promise<AudiusTrack>;
}

/** SoundCloud's and Audiomack's own description of a page, for sites that show their player. */
async function embedItem(site: 'soundcloud' | 'audiomack', id: string): Promise<MusicItem> {
  const link = site === 'soundcloud' ? `https://soundcloud.com/${id}` : `https://audiomack.com/${id.replace('/', '/song/')}`;
  const api = site === 'soundcloud' ? 'https://soundcloud.com/oembed' : 'https://creators.audiomack.com/oembed';
  const info = await fetchJson(site, `${api}?format=json&url=${encodeURIComponent(link)}`,
    `That ${NAMES[site]} song isn't there, or its owner doesn't let other sites play it.`) as OEmbed;
  const by = text(info.author_name, 100);
  let title = text(info.title, 300);
  // SoundCloud's titles end in who posted it: "bad guy by Billie Eilish".
  if (by && title.endsWith(` by ${by}`)) title = title.slice(0, -(by.length + 4));
  let thumbnail = picture(info.thumbnail_url);
  // Audiomack's pictures are WebP, which Unity can't show, unless asked for as JPEG.
  if (site === 'audiomack' && /^https:\/\/i\.audiomack\.com\/[^?]+$/.test(thumbnail)) thumbnail += '?width=320&format=jpg';
  // Neither says how long it is: the first player to load it does.
  return item(site, link, songTitle(title, by), by, thumbnail, 0);
}

interface AmSong { id?: unknown; type?: unknown; attributes?: { name?: unknown; artistName?: unknown; durationInMillis?: unknown; artwork?: { url?: unknown } } }

/** A search hit, linked to the song's page on the site that was searched. */
function amHookSearchItem(site: MusicSite, host: string, s: AmSong | null | undefined): MusicItem | null {
  const id = String((s && s.id) || '');
  const a = s && s.attributes;
  if (!s || s.type !== 'songs' || !/^[1-9]\d{0,19}$/.test(id) || !a || !text(a.name)) return null;
  const art = picture(a.artwork && a.artwork.url);
  const cover = /^https:\/\/is[0-9]+-ssl\.mzstatic\.com\//.test(art) ? art.replace('{w}', '320').replace('{h}', '320') : '';
  const duration = Number(a.durationInMillis);
  return item(site, `https://${host}/https://music.apple.com/us/song/_/${id}`, songTitle(text(a.name, 300), a.artistName), a.artistName, cover,
    Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0);
}

/** The site plays the full song on its own page. Catalog audio URLs are previews. */
async function amHookItem(link: string): Promise<MusicItem> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'amhook' || !media.url) throw new Error('Invalid song link.');
  const { site, storefront, id, url } = media;
  return cache.remember(`amhook|${url}`, ITEM_TTL_MS, async () => {
    const gone = "That song isn't available in this storefront.";
    const res = await fetch(`https://${site}/amp/v1/catalog/${storefront}/songs/${id}`, {
      headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error'
    });
    if (res.status === 404) throw new Error(gone);
    if (!res.ok) throw new Error(`Couldn't reach ${site} (HTTP ${res.status}).`);
    const body = await res.json() as { data?: Array<{ type?: string; id?: string; attributes?: {
      name?: string; artistName?: string; durationInMillis?: number; artwork?: { url?: string }
    } }> };
    const song = body?.data?.[0];
    const a = song?.attributes;
    if (song?.type !== 'songs' || song.id !== id || !a || !text(a.name)) throw new Error(gone);
    const art = picture(a.artwork?.url);
    const cover = /^https:\/\/is[0-9]+-ssl\.mzstatic\.com\//.test(art) ? art.replace('{w}', '320').replace('{h}', '320') : '';
    const duration = Number(a.durationInMillis);
    return item('amhook', url, songTitle(a.name, a.artistName), a.artistName, cover,
      Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0);
  }) as Promise<MusicItem>;
}

/**
 * A song's link as a playlist item.
 * @param {string} link
 */
async function resolveLink(link: string): Promise<MusicItem> {
  const { site, id } = mediaOf(link);
  if (site === 'amhook') return amHookItem(link);
  if (site === 'monochrome') {
    const found = monochromeItem(await monochromeTrack(id));
    if (!found) throw new Error("That Monochrome song can't be played here.");
    return found;
  }
  if (site === 'hayasaka') {
    const found = hayasakaItem(await saavnSong(link));
    if (!found) throw new Error("That Hayasaka song can't be played here.");
    return found;
  }
  if (site === 'soundcloud' || site === 'audiomack') {
    return cache.remember(`${site}|${id}`, ITEM_TTL_MS, () => embedItem(site, id)) as Promise<MusicItem>;
  }
  const found = site === 'audius' ? audiusItem(await audiusTrack(id))
    : mixcloudItem(await cache.remember(`mixcloud|${id}`, ITEM_TTL_MS,
        () => fetchJson('mixcloud', `https://api.mixcloud.com/${id}/`, "That Mixcloud show isn't there.")) as MixcloudShow);
  if (!found) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return found;
}

/** Where the player page gets an Audius or Hayasaka song's sound, for /api/stream. */
async function streamFor(link: string): Promise<{ url: string; live: false; audio: true; type?: 'monochrome' }> {
  const { site, id } = mediaOf(link);
  let url = '';
  if (site === 'audius') {
    const track = await audiusTrack(id);
    if (audiusItem(track)) url = `${AUDIUS}/tracks/${encodeURIComponent(String(track.id))}/stream?app_name=${APP}`;
  } else if (site === 'monochrome') {
    if (!monochromeItem(await monochromeTrack(id))) throw new Error(`That ${NAMES[site]} song can't be played here.`);
    return { url: `${MONO}/default/track/${id}`, live: false, audio: true, type: 'monochrome' };
  } else if (site === 'hayasaka') {
    url = saavnStreamUrl(await saavnSong(link));
  }
  if (!url) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return { url, live: false, audio: true };
}

export = { search, resolveLink, streamFor };
