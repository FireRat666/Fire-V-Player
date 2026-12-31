// NASA+: its videos, series and search.

import { MediaSources } from './deps.js';
import type {
  StreamingSearchItem,
  CategoryListResult,
  StreamResult,
  NasaVideoRecord,
  NasaSeriesTerm
} from './types.js';
import { UA, TIMEOUT_MS, MAX_RESULTS, cache, clean, decodeEntities } from './common.js';

const NASA_TTL_MS = 60 * 60 * 1000;

// ------------------------------------------------------------------ NASA+

const NASA_API = 'https://plus.nasa.gov/wp-json/wp/v2';
const NASA_FIELDS = '_fields=id,link,title,meta,featured_image,date';
async function nasaApi(path: string): Promise<unknown> {
  const res = await fetch(`${NASA_API}/${path}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error("Couldn't reach NASA+. Try again in a moment.");
  return res.json();
}

/** A NASA+ video's stream: its HLS link on NASA's own servers, or its YouTube copy. */
function nasaStreamOf(v: NasaVideoRecord | null | undefined): { url: string; youtube?: undefined } | { youtube: string; url?: undefined } | null {
  const meta = (v && v.meta) || {};
  const url = String(meta['video-url'] || '');
  const u = MediaSources.parseUrl(url);
  if (u && u.protocol === 'https:' && /(^|\.)(nasa\.gov|akamaized\.net)$/i.test(u.hostname) && /\.m3u8$/i.test(u.pathname)) return { url };
  const yt = MediaSources.youtubeId(String(meta['youtube-url'] || ''));
  return yt ? { youtube: `https://www.youtube.com/watch?v=${yt}` } : null;
}
export function nasaItem(v: NasaVideoRecord): StreamingSearchItem {
  const meta = v.meta || {};
  const stream = nasaStreamOf(v);
  const year = String(v.date || '').slice(0, 4);
  return {
    id: String(v.id),
    title: clean(decodeEntities(v.title && v.title.rendered)) || 'NASA+ video',
    thumbnail: typeof v.featured_image === 'string' ? v.featured_image : '',
    duration: Math.max(0, Math.round(Number(meta.runtime) || 0)) * 1000,
    // A video NASA+ only has on YouTube plays from YouTube.
    link: stream && stream.youtube ? stream.youtube : String(v.link || ''),
    channel: { name: year ? `NASA+, ${year}` : 'NASA+', link: '' },
    description: '',
    source: 'nasa'
  };
}

/** A NASA+ video by the name in its address. */
export function nasaVideo(slug: string): Promise<NasaVideoRecord> {
  return cache.remember(`nasa:video:${slug}`, NASA_TTL_MS, async () => {
    const list = await nasaApi(`video?slug=${encodeURIComponent(slug)}&${NASA_FIELDS}`);
    if (!Array.isArray(list) || !list[0]) throw new Error("That NASA+ video doesn't exist.");
    return list[0] as NasaVideoRecord;
  }) as Promise<NasaVideoRecord>;
}
export async function nasaStream(slug: string): Promise<StreamResult> {
  const stream = nasaStreamOf(await nasaVideo(slug));
  if (!stream || !stream.url) throw new Error("That NASA+ video has no stream that can play here.");
  // NASA+'s servers refuse requests that say another site sent them (a Referer), but not ones that don't.
  return { url: stream.url, live: false, noReferrer: true };
}

/** Searches NASA+ videos. */
export function searchNasa(term: unknown): Promise<StreamingSearchItem[]> {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  return cache.remember(`nasa:search:${q.toLowerCase()}`, NASA_TTL_MS, async () => {
    const list = await nasaApi(`video?search=${encodeURIComponent(q)}&per_page=${MAX_RESULTS}&${NASA_FIELDS}`);
    return (Array.isArray(list) ? list as NasaVideoRecord[] : []).filter(v => nasaStreamOf(v)).map(nasaItem);
  }) as Promise<StreamingSearchItem[]>;
}

/** The videos of a NASA+ series (plus.nasa.gov/video_series/<name>/). */
export function nasaSeries(slug: string): Promise<CategoryListResult> {
  return cache.remember(`nasa:series:${slug}`, NASA_TTL_MS, async () => {
    const terms = await nasaApi(`series?slug=${encodeURIComponent(slug)}&_fields=id,name`);
    if (!Array.isArray(terms) || !terms[0]) throw new Error("That NASA+ series doesn't exist.");
    const first = terms[0] as NasaSeriesTerm;
    const list = await nasaApi(`video?series=${first.id}&per_page=100&${NASA_FIELDS}`);
    const items = (Array.isArray(list) ? list as NasaVideoRecord[] : []).filter(v => nasaStreamOf(v)).map(nasaItem).reverse();
    return { title: clean(`NASA+: ${decodeEntities(first.name)}`, 120), items };
  }) as Promise<CategoryListResult>;
}
