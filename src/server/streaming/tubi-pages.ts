// Tubi's pages: their data, pictures, titles and streams.

import { TtlCache, MediaSources } from './deps.js';
import type {
  FetchInfo,
  TubiSeasonRaw,
  TubiContentRecord,
  TubiPageData,
  ReactQueryState,
  StreamingSearchItem,
  TubiPictureResult,
  StreamResult
} from './types.js';
import { UA, TIMEOUT_MS, cache, clean, readLimited, https, fetchText } from './common.js';

/** A Tubi page's streams are good for about a week; its titles and lists change more often. */
export const PAGE_TTL_MS = 3 * 60 * 60 * 1000;
/** Episodes read from their own pages (a long series has hundreds), kept apart from the pages. */
const episodeCache = new TtlCache({ maxEntries: 3000 });

// ------------------------------------------------------------------ Tubi

/** The site data on a Tubi page. Its script is JavaScript, close to JSON but with `undefined`. */
export function parseTubiData(html: string): TubiPageData {
  const start = html.indexOf('window.__data=');
  if (start < 0) throw new Error("Couldn't read that Tubi page.");
  const end = html.indexOf('</script>', start);
  const body = html.slice(start + 'window.__data='.length, end).trim().replace(/;\s*$/, '')
    .replace(/:undefined(?=[,}\]])/g, ':null');
  return JSON.parse(body) as TubiPageData;
}

/**
 * Every season of a Tubi series page, from the page's query state (window.__REACT_QUERY_STATE__):
 * [{number, episodes: [{id, num}]}], or null. The site data has the details of the first season's
 * episodes only (and at most 20 of them); this lists every season's episodes, by id.
 */
function parseTubiSeasons(html: string): TubiSeasonRaw[] | null {
  const start = html.indexOf('window.__REACT_QUERY_STATE__=');
  if (start < 0) return null;
  const end = html.indexOf('</script>', start);
  try {
    // Its `undefined`s are in lists too ("[undefined]"), not only after a name.
    const body = html.slice(start + 'window.__REACT_QUERY_STATE__='.length, end).trim().replace(/;\s*$/, '')
      .replace(/([:[,])undefined(?=[,}\]])/g, '$1null');
    const parsed = JSON.parse(body) as ReactQueryState;
    const query = (parsed.queries || []).find(q => q && Array.isArray(q.queryKey) && q.queryKey[0] === 'seriesPaginationInfo');
    const seasons = query && query.state && query.state.data && query.state.data.seasons;
    return Array.isArray(seasons) ? seasons : null;
  } catch (e) {
    return null;
  }
}

/** A Tubi page's data (path like "movies/123" or "category/westerns"), not cached. */
export async function fetchTubiPage(path: string): Promise<TubiPageData> {
  let html: string;
  const info: FetchInfo = {};
  try {
    html = await fetchText(`https://tubitv.com/${path}`, info);
  } catch (e) {
    const msg = (e as { message?: string }).message;
    console.warn(`[TUBI] ${path}: ${msg}${info.url ? ` from ${info.url}` : ''}`);
    throw new Error(/HTTP 404/.test(msg || '') ? "That Tubi page doesn't exist (or isn't available here)." : "Couldn't reach Tubi. Try again in a moment.");
  }
  if (html.indexOf('window.__data=') < 0) {
    // Tubi answered with some other page. Log what it was, so a server Tubi treats differently
    // (another country, or an address it won't serve) can be told apart from a page change.
    const pageTitle = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
    const words = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    console.warn(`[TUBI] ${path}: no page data. HTTP ${info.status} from ${info.url}, ${html.length} bytes, title "${clean(pageTitle, 80)}", text "${clean(words, 300)}"`);
    if (/not (yet )?available in your|isn't available in your|unavailable in your|outside (of )?the|your (country|region|location)/i.test(words)) {
      throw new Error("Tubi isn't available in the country this server is in.");
    }
    throw new Error("Tubi sent this server a different page than usual, so its titles can't be read. It may not serve this server.");
  }
  const data = parseTubiData(html);
  if (/^series\//.test(path)) data.fvpSeasons = parseTubiSeasons(html);
  return data;
}

/**
 * A movie, episode or series page's data, cached whole (a stream is read from it later). A
 * category page is much bigger and only its titles are needed, so it isn't kept (see tubiCategory).
 */
export function tubiPage(path: string): Promise<TubiPageData> {
  return cache.remember(`tubi:${path}`, PAGE_TTL_MS, () => fetchTubiPage(path)) as Promise<TubiPageData>;
}
function tubiPicture(c: TubiContentRecord | null | undefined): string {
  const list = (c && (c.thumbnails || c.landscape_images || c.posterarts)) || [];
  return https(list[0] || '');
}

/** Tubi's picture server, and the biggest picture sent on from it. */
const TUBI_PICTURES = /^https:\/\/canvas-lb\.tubitv\.com\/[A-Za-z0-9_=\/.-]{1,400}$/;
const MAX_PICTURE_BYTES = 3 * 1024 * 1024;
const pictureCache = new TtlCache({ maxEntries: 400 });

/**
 * A Tubi picture as a JPEG (or PNG), for the world's panel (/api/tubi-picture). Tubi's picture
 * server sends WebP to anything that doesn't ask for something else, and Unity can't show WebP,
 * so the panel's thumbnails come through here, asking for a JPEG.
 * @returns {Promise<{type: string, body: Buffer}>}
 */
export function tubiPictureFile(url: unknown): Promise<TubiPictureResult> {
  const strUrl = String(url || '');
  if (!TUBI_PICTURES.test(strUrl)) return Promise.reject(new Error("That isn't a Tubi picture."));
  return pictureCache.remember(strUrl, PAGE_TTL_MS, async () => {
    const res = await fetch(strUrl, { headers: { 'user-agent': UA, accept: 'image/jpeg,image/png;q=0.9' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!res.ok) throw new Error(`Tubi answered ${res.status}.`);
    if (type !== 'image/jpeg' && type !== 'image/png') throw new Error(`Tubi sent ${type || 'something else'}.`);
    const body = await readLimited(res, MAX_PICTURE_BYTES, 'That picture is too big.');
    return { type, body };
  }) as Promise<TubiPictureResult>;
}

/** A Tubi movie or episode (content type 'v') or series ('s') as a playlist item or search result. */
export function tubiItem(c: TubiContentRecord, kind?: string): StreamingSearchItem {
  const isSeries = kind === 'series' || c.type === 's';
  const path = isSeries ? 'series' : kind === 'episode' ? 'tv-shows' : 'movies';
  const year = c.year ? String(c.year).slice(0, 4) : '';
  return {
    id: String(c.id),
    title: clean(isSeries ? `${c.title} (series)` : c.title) || 'Tubi video',
    thumbnail: tubiPicture(c),
    duration: isSeries ? 0 : Math.max(0, Math.round(Number(c.duration) || 0)) * 1000,
    link: `https://tubitv.com/${path}/${c.id}`,
    channel: { name: year ? `Tubi, ${year}` : 'Tubi', link: '' },
    description: clean(c.description, 300),
    source: 'tubi',
    // R, TV-MA, not rated (see MediaSources.tubiMature): only where the world allows them.
    mature: MediaSources.tubiMature(c.ratings)
  };
}

/** A Tubi movie or episode's details from its own page. */
export async function tubiContent(kind: string, id: string): Promise<TubiContentRecord> {
  const data = await tubiPage(`${kind === 'episode' ? 'tv-shows' : 'movies'}/${id}`);
  const c = data.video && data.video.byId && data.video.byId[id];
  if (!c) throw new Error("That Tubi video isn't available.");
  return c;
}

/**
 * Whether a Tubi series is for adults, by its own rating (an episode of one is, whatever its own).
 * Rejects when its page can't be read.
 */
export async function tubiSeriesMature(id: string): Promise<boolean> {
  const data = await tubiPage(`series/${id}`);
  const byId = (data.video && data.video.byId) || {};
  const series = byId[`0${id}`] || byId[id];
  if (!series) throw new Error("That Tubi series isn't available.");
  return MediaSources.tubiMature(series.ratings);
}

/** Whether a movie or episode is for adults: its own rating, or (an episode) its series'. */
export async function contentMature(c: TubiContentRecord): Promise<boolean> {
  if (MediaSources.tubiMature(c.ratings)) return true;
  const series = String(c.series_id || '').replace(/^0/, '');
  return /^\d{1,12}$/.test(series) ? tubiSeriesMature(series) : false;
}

/** The playable stream of a Tubi movie or episode: a plain HLS one, H.264 if there is one. */
export async function tubiStream(kind: string, id: string): Promise<StreamResult> {
  const c = await tubiContent(kind, id);
  const plain = (c.video_resources || []).filter(r => r && r.manifest && r.manifest.url
    && /^hls/i.test(r.type || '') && !/widevine|playready|fairplay|drm/i.test(r.type || '') && !r.license_server);
  const pick = plain.find(r => /264|avc/i.test(r.codec || '')) || plain.find(r => !/265|hevc/i.test(r.codec || '')) || plain[0];
  if (!pick) {
    if (c.needs_login) throw new Error('Tubi only plays this one for signed-in viewers.');
    throw new Error("Tubi only offers this one with copy protection, which can't play here.");
  }
  // Its series' rating counts too; if that can't be read, it counts as for adults (it plays only
  // where the world allows them), never as not.
  const mature = await contentMature(c).catch(() => true);
  return { url: pick.manifest!.url!, live: false, mature };
}

/**
 * An episode's playlist item from its own page, for the ones a series page has no details of
 * (every season after the first). Only the item is kept, not the page.
 */
export function tubiEpisode(id: string): Promise<StreamingSearchItem> {
  return episodeCache.remember(`tubi:episode:${id}`, PAGE_TTL_MS, async () => {
    const data = await fetchTubiPage(`tv-shows/${id}`);
    const c = data.video && data.video.byId && data.video.byId[id];
    if (!c) throw new Error("That Tubi episode isn't available.");
    return tubiItem(c, 'episode');
  }) as Promise<StreamingSearchItem>;
}
