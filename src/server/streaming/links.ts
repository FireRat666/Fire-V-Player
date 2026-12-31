// What a Tubi or NASA+ link is, and its video, stream or list.

import { MediaSources } from './deps.js';
import type {
  StreamingSearchItem,
  StrippedItem,
  SeriesListResult,
  CategoryListResult,
  StreamResult,
  StreamingListSource,
  LoadedStreamingList
} from './types.js';
import { tubiItem, tubiContent, tubiSeriesMature, contentMature, tubiStream } from './tubi-pages.js';
import { tubiSeries, tubiCategory } from './tubi-lists.js';
import { nasaItem, nasaVideo, nasaStream, nasaSeries } from './nasa.js';

// ------------------------------------------------------------------ shared

/**
 * A Tubi or NASA+ link as a playlist item (a series gives its first episode), or null for other links.
 * @param {string} link
 * @returns {Promise<Object|null>}
 */
export async function resolveLink(link: string): Promise<StrippedItem | null> {
  const media = MediaSources.detect(link);
  if (!media) return null;
  if (media.type === 'tubi') {
    if (media.kind === 'series') {
      // Only the first episode is read, not the rest of its season.
      const { items } = await tubiSeries(media.id!, media.season != null ? media.season : 'first', 1);
      if (!items.length) throw new Error('That Tubi series has no episodes here.');
      return strip(items[0]);
    }
    const c = await tubiContent(media.kind!, media.id!);
    const item = strip(tubiItem(c, media.kind));
    // An episode of a series for adults is for adults too. If the series can't be read, it has no
    // rating yet, so it's checked when it's added (see media.screenMature).
    try { item.mature = await contentMature(c); } catch (e) { delete item.mature; }
    return item;
  }
  if (media.type === 'nasa') return strip(nasaItem(await nasaVideo(media.slug!)));
  return null;
}

/** Like resolveLink, but a Tubi series gives every episode. */
export async function resolveLinks(link: string): Promise<StrippedItem[]> {
  const media = MediaSources.detect(link);
  if (media && media.type === 'tubi' && media.kind === 'series') return (await tubiSeries(media.id!, media.season)).items.map(strip);
  const one = await resolveLink(link);
  return one ? [one] : [];
}

/**
 * A playlist item has a title, picture, length and link (search results carry more), and whether
 * it's for adults, which is taken off before it goes in the playlist (see media.screenMature).
 */
function strip(item: StreamingSearchItem): StrippedItem {
  const kept: StrippedItem = { title: item.title, thumbnail: item.thumbnail, duration: item.duration, link: item.link };
  if (typeof item.mature === 'boolean') kept.mature = item.mature;
  return kept;
}

/**
 * Whether a Tubi link's title is for adults (see MediaSources.tubiMature): a movie or episode by
 * its own rating, a series by its own.
 * @param {string} link
 * @returns {Promise<boolean>}
 */
export async function isMature(link: string): Promise<boolean> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'tubi') throw new Error("That isn't a Tubi link.");
  if (media.kind === 'series') return tubiSeriesMature(media.id!);
  return contentMature(await tubiContent(media.kind!, media.id!));
}

/**
 * The stream to play for a Tubi movie or episode, or a NASA+ video.
 * @param {string} link
 * @returns {Promise<{url: string, live: boolean, noReferrer?: boolean}>} noReferrer: load it
 *   without saying which page asked (see NoReferrerLoader in public/media-players.js).
 */
export function streamFor(link: string): Promise<StreamResult> {
  const media = MediaSources.detect(link);
  if (media && media.type === 'tubi' && media.kind !== 'series') return tubiStream(media.kind!, media.id!);
  if (media && media.type === 'nasa') return nasaStream(media.slug!);
  return Promise.reject(new Error("That link doesn't have a stream to look up."));
}

/**
 * A Tubi category or series, or a NASA+ series, as a list for Lists and the playlist settings:
 * {kind: 'streaming', site, path}, or null.
 */
export function listSource(u: URL): StreamingListSource | null {
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const parts = u.pathname.split('/').filter(Boolean);
  if (host === 'tubitv.com' && parts[0] === 'category' && /^[a-z0-9_-]{1,80}$/.test(parts[1] || '')) return { kind: 'streaming', site: 'tubi-category', id: parts[1], name: 'Tubi category' };
  if (host === 'tubitv.com' && parts[0] === 'series' && /^\d{1,12}$/.test(parts[1] || '')) {
    // A season's page (series/<id>/<name>/season-2) is that season alone.
    const season = MediaSources.detect(u.href);
    return { kind: 'streaming', site: 'tubi-series', id: parts[1], season: season && season.season, name: 'Tubi series' };
  }
  if (host === 'plus.nasa.gov' && parts[0] === 'video_series' && /^[a-z0-9-]{1,200}$/.test(parts[1] || '')) return { kind: 'streaming', site: 'nasa-series', id: parts[1], name: 'NASA+ series' };
  return null;
}

/** Loads a list from listSource: {title, items}. */
export async function loadList(source: StreamingListSource): Promise<LoadedStreamingList> {
  const list: SeriesListResult | CategoryListResult = source.site === 'tubi-category' ? await tubiCategory(source.id)
    : source.site === 'tubi-series' ? await tubiSeries(source.id, source.season)
      : await nasaSeries(source.id);
  // A list's videos go into the playlist as they are, and a series isn't one video (its link in a
  // search result is looked up when added, which picks its first episode).
  const videos = list.items.filter(item => !/^https:\/\/tubitv\.com\/series\//.test(item.link));
  // partial: some of a series' episodes are listed without their details (see readTubiSeries).
  // truncated: a series with more episodes than are listed (see readTubiSeries).
  return { title: list.title, items: videos.map(strip), partial: !!list.partial, truncated: !!list.truncated };
}
