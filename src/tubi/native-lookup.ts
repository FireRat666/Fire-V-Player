// Search, stream, and series lookup methods and result caching for public/tubi-native.js.

import type { TubiSeriesResult, TubiStreamResult } from '../shared';
import type {
  TubiSearchResultMessage,
  TubiSeriesResultMessage,
  TubiStreamResultMessage
} from './messages';
import {
  REQUEST_TIMEOUT_MS,
  SEARCH_TIMEOUT_MS,
  SERIES_CACHE_MS,
  SERIES_TIMEOUT_MS,
  STREAM_CACHE_MS
} from './native-constants';
import type {
  TubiCachedAnswer,
  TubiResolverInternal,
  TubiSearchItem
} from './native-types';

export function cached(self: TubiResolverInternal, key: string, ms: number): TubiCachedAnswer | null {
  const hit = self.cache.get(key);
  return hit && Date.now() - hit.at < ms ? hit.answer : null;
}

/**
 * Searches Tubi as its own site does, from this device.
 */
export async function search(self: TubiResolverInternal, term: string): Promise<TubiSearchItem[] | null> {
  const started = performance.now();
  const msg = await self.ask({ type: 'search', term: String(term || '').slice(0, 100) }, SEARCH_TIMEOUT_MS);
  if (!msg.ok || !('items' in msg) || !Array.isArray(msg.items)) {
    const reason = 'reason' in msg ? msg.reason : '';
    console.warn(`[TubiNative] Search ${JSON.stringify(term)}: ${reason || 'no answer'}`);
    return null;
  }
  const okMsg = msg as TubiSearchResultMessage;
  console.log(`[TubiNative] Search ${JSON.stringify(term)}: ${okMsg.items.length} results in ${Math.round(performance.now() - started)} ms.`);
  return okMsg.items.filter(x => x && /^\d{1,12}$/.test(String(x.id))).map(x => {
    const isSeries = x.kind === 'series';
    const path = isSeries ? 'series' : x.kind === 'episode' ? 'tv-shows' : 'movies';
    const year = /^\d{4}$/.test(String(x.year || '')) ? x.year : '';
    return {
      id: String(x.id),
      title: `${String(x.title || 'Tubi video').slice(0, 150)}${isSeries ? ' (series)' : ''}`,
      thumbnail: /^https:\/\//.test(String(x.thumbnail || '')) ? x.thumbnail : '',
      duration: isSeries ? 0 : Math.max(0, Number(x.duration) || 0),
      link: `https://tubitv.com/${path}/${x.id}`,
      channel: { name: [year ? `Tubi, ${year}` : 'Tubi', String(x.tags || '').replace(/\u00a0/g, ' ')].filter(Boolean).join(': ').slice(0, 160), link: '' },
      description: '',
      source: 'tubi',
      // R, TV-MA, not rated (see MediaSources.tubiMature): left out where the world doesn't allow them.
      mature: MediaSources.tubiMature!(x.rating)
    };
  });
}

/**
 * A movie or episode's stream, and its title, length, picture and whether it's for adults,
 * looked up from this device.
 */
export async function stream(self: TubiResolverInternal, link: string): Promise<TubiStreamResult> {
  const media = window.MediaSources ? MediaSources.detect(link) : null;
  if (!media || media.type !== 'tubi' || media.kind === 'series' || !media.kind || !media.id) {
    return { ok: false, reason: "That isn't a Tubi movie or episode." };
  }
  const key = `stream:${media.kind}:${media.id}`;
  const hit = self.cached(key, STREAM_CACHE_MS);
  if (hit) return hit as TubiStreamResult;
  const msg = await self.ask({ type: 'stream', kind: media.kind, id: media.id }, REQUEST_TIMEOUT_MS);
  if (!msg.ok || !('url' in msg) || !/^https:\/\//.test(String(msg.url || ''))) {
    const reason = 'reason' in msg ? msg.reason : '';
    console.warn(`[TubiNative] Stream for ${link}: ${reason || 'no address'}`);
    return { ok: false, reason: String(reason || "Couldn't find the stream.") };
  }
  const okMsg = msg as TubiStreamResultMessage;
  const answer: TubiStreamResult = {
    ok: true,
    url: okMsg.url,
    title: String(okMsg.title || '').slice(0, 200),
    duration: Math.max(0, Number(okMsg.duration) || 0),
    thumbnail: /^https:\/\//.test(String(okMsg.thumbnail || '')) ? okMsg.thumbnail : '',
    // Its own rating, or its series' (unknown, when the series couldn't be read: for adults).
    mature: MediaSources.tubiMature!(okMsg.ratings)
      || ('seriesRatings' in okMsg && (okMsg.seriesRatings === null || MediaSources.tubiMature!(okMsg.seriesRatings)))
  };
  self.cache.set(key, { at: Date.now(), answer });
  return answer;
}

/**
 * A series' episodes, looked up from this device. Each is marked `mature` if it or the series
 * is for adults (an episode without its details goes by the series).
 */
export async function series(self: TubiResolverInternal, link: string): Promise<TubiSeriesResult | null> {
  const media = window.MediaSources ? MediaSources.detect(link) : null;
  if (!media || media.type !== 'tubi' || media.kind !== 'series' || !media.id) return null;
  // Season 0 (specials) is a season; no season asks for them all.
  const one = Number.isInteger(media.season);
  const key = `series:${media.id}:${one ? media.season : 'all'}`;
  const hit = self.cached(key, SERIES_CACHE_MS);
  if (hit) return hit as TubiSeriesResult;
  const msg = await self.ask(
    Object.assign({ type: 'series' as const, id: media.id }, one ? { season: media.season } : {}),
    SERIES_TIMEOUT_MS
  );
  if (!msg.ok || !('items' in msg) || !Array.isArray(msg.items)) {
    const reason = 'reason' in msg ? msg.reason : '';
    console.warn(`[TubiNative] Series ${link}: ${reason || 'no answer'}`);
    return null;
  }
  const okMsg = msg as TubiSeriesResultMessage;
  const seriesMature = MediaSources.tubiMature!(okMsg.ratings);
  const answer: TubiSeriesResult = {
    title: String(okMsg.title || 'Tubi series').slice(0, 120),
    mature: seriesMature,
    // Some episodes listed without their details: the panel reads it again next time.
    partial: !!okMsg.partial,
    // More episodes than are listed: the first ones.
    truncated: !!okMsg.truncated,
    items: okMsg.items.filter(x => x && /^https:\/\/tubitv\.com\/tv-shows\/\d{1,12}$/.test(String(x.link))).map(x => ({
      title: String(x.title || 'Tubi video').slice(0, 200),
      thumbnail: /^https:\/\//.test(String(x.thumbnail || '')) ? x.thumbnail : '',
      duration: Math.max(0, Number(x.duration) || 0),
      link: x.link,
      // Without its ratings (its details weren't read) it counts as for adults, as Tubi's
      // "not rated" does, so it isn't shown where the world doesn't allow them.
      mature: seriesMature || (Array.isArray(x.ratings) ? MediaSources.tubiMature!(x.ratings) : true)
    }))
  };
  // Missing some episodes' details: not kept, so the next look reads them again.
  if (!okMsg.partial) self.cache.set(key, { at: Date.now(), answer });
  return answer;
}
