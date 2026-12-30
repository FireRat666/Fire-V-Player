/**
 * @fileoverview Songs from music sites, by their official APIs and players:
 * - Audius (https://audius.co): search and streams, with no key.
 * - Jamendo (https://www.jamendo.com): search and streams, with the server owner's own free key
 *   (JAMENDO_CLIENT_ID).
 * - Mixcloud (https://www.mixcloud.com): search, with no key. Plays in Mixcloud's own player.
 * - SoundCloud and Audiomack: links only, as their search needs a key. They play in the sites' own
 *   players, and the panel searches them on the sites themselves (see src/site-browser).
 * No sound goes through this server.
 * @module server/music
 */

import MediaSources = require('../public/media-sources.js');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');

type MusicSite = 'audius' | 'jamendo' | 'mixcloud' | 'soundcloud' | 'audiomack';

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

interface JamendoTrack {
  id?: unknown;
  name?: unknown;
  duration?: unknown;
  artist_name?: unknown;
  image?: unknown;
  audio?: unknown;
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

const NAMES: Record<MusicSite, string> = {
  audius: 'Audius', jamendo: 'Jamendo', mixcloud: 'Mixcloud', soundcloud: 'SoundCloud', audiomack: 'Audiomack'
};
const AUDIUS = 'https://api.audius.co/v1';
const APP = 'karaoke-player';
const HEADERS = { 'user-agent': `${APP}/1.0`, accept: 'application/json' };
const TIMEOUT_MS = 8000;
const SEARCH_TTL_MS = 10 * 60 * 1000;
const ITEM_TTL_MS = 60 * 60 * 1000;
const MAX_RESULTS = 40;
const NO_KEY = "Jamendo isn't set up on this server: its owner needs to add a free Jamendo key (JAMENDO_CLIENT_ID).";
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

function jamendoItem(t: JamendoTrack | null | undefined): MusicItem | null {
  const id = String((t && t.id) || '');
  if (!t || !/^\d{1,12}$/.test(id) || !picture(t.audio)) return null;
  return item('jamendo', `https://www.jamendo.com/track/${id}`, songTitle(t.name, t.artist_name), t.artist_name, picture(t.image), ms(t.duration));
}

function mixcloudItem(s: MixcloudShow | null | undefined): MusicItem | null {
  const key = String((s && s.key) || '');
  if (!s || !/^\/[^/\s]+\/[^/\s]+\/$/.test(key)) return null;
  const by = s.user && s.user.name;
  return item('mixcloud', `https://www.mixcloud.com${key}`, text(s.name), by, picture(s.pictures && s.pictures.large), ms(s.audio_length));
}

/** One of Jamendo's API's answers. The key goes only to Jamendo, and never into an error. */
async function jamendo(params: Record<string, string>): Promise<JamendoTrack[]> {
  const key = String(process.env.JAMENDO_CLIENT_ID || '').trim();
  if (!key) throw new Error(NO_KEY);
  const query = new URLSearchParams({ client_id: key, format: 'json', type: 'single albumtrack', audioformat: 'mp32', imagesize: '300', ...params });
  const body = await fetchJson('jamendo', `https://api.jamendo.com/v3.0/tracks/?${query}`, "That Jamendo song isn't there.") as
    { headers?: { status?: unknown; code?: unknown }; results?: JamendoTrack[] } | null;
  if (!body || !body.headers || body.headers.status !== 'success') {
    const code = Number(body && body.headers && body.headers.code) || 0;
    throw new Error(code === 5 ? "Jamendo didn't accept this server's key (JAMENDO_CLIENT_ID)." : "Jamendo couldn't answer. Try again in a moment.");
  }
  return Array.isArray(body.results) ? body.results : [];
}

/**
 * Searches Audius, Jamendo or Mixcloud.
 * @param {'audius'|'jamendo'|'mixcloud'} site
 * @param {string} term
 */
function search(site: 'audius' | 'jamendo' | 'mixcloud', term: string): Promise<MusicItem[]> {
  const q = String(term || '').trim().slice(0, 200);
  return cache.remember(`search|${site}|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const none = `${NAMES[site]} couldn't search for that.`;
    let found: Array<MusicItem | null>;
    if (site === 'audius') {
      const body = await fetchJson(site, `${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=${MAX_RESULTS}&app_name=${APP}`, none) as { data?: AudiusTrack[] };
      found = (Array.isArray(body.data) ? body.data : []).map(audiusItem);
    } else if (site === 'mixcloud') {
      const body = await fetchJson(site, `https://api.mixcloud.com/search/?q=${encodeURIComponent(q)}&type=cloudcast&limit=${MAX_RESULTS}`, none) as { data?: MixcloudShow[] };
      found = (Array.isArray(body.data) ? body.data : []).map(mixcloudItem);
    } else {
      found = (await jamendo({ search: q, limit: String(MAX_RESULTS) })).map(jamendoItem);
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

function jamendoTrack(id: string): Promise<JamendoTrack> {
  return cache.remember(`jamendo|${id}`, ITEM_TTL_MS, async () => {
    const track = (await jamendo({ id }))[0];
    if (!track) throw new Error("That Jamendo song isn't there.");
    return track;
  }) as Promise<JamendoTrack>;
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

/**
 * A song's link as a playlist item.
 * @param {string} link
 */
async function resolveLink(link: string): Promise<MusicItem> {
  const { site, id } = mediaOf(link);
  if (site === 'soundcloud' || site === 'audiomack') {
    return cache.remember(`${site}|${id}`, ITEM_TTL_MS, () => embedItem(site, id)) as Promise<MusicItem>;
  }
  const found = site === 'audius' ? audiusItem(await audiusTrack(id))
    : site === 'jamendo' ? jamendoItem(await jamendoTrack(id))
      : mixcloudItem(await cache.remember(`mixcloud|${id}`, ITEM_TTL_MS,
        () => fetchJson('mixcloud', `https://api.mixcloud.com/${id}/`, "That Mixcloud show isn't there.")) as MixcloudShow);
  if (!found) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return found;
}

/** Where the player page gets an Audius or Jamendo song's sound, for /api/stream. */
async function streamFor(link: string): Promise<{ url: string; live: false; audio: true }> {
  const { site, id } = mediaOf(link);
  let url = '';
  if (site === 'audius') {
    const track = await audiusTrack(id);
    if (audiusItem(track)) url = `${AUDIUS}/tracks/${encodeURIComponent(String(track.id))}/stream?app_name=${APP}`;
  } else if (site === 'jamendo') url = picture((await jamendoTrack(id)).audio);
  if (!url) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return { url, live: false, audio: true };
}

export = { search, resolveLink, streamFor };
