// Trust and maturity policies for MediaSources.

import type { DetectedMedia } from '../shared';
import {
  MATURE_MESSAGE,
  SUITABLE_RATINGS,
  TRUSTED,
  UNRATED_SITE_MESSAGE
} from './constants';
import { detect } from './detect';

/**
 * Checks whether a detected media source is from an inherently trusted service.
 */
export function isTrusted(media: DetectedMedia | null): boolean {
  return !!media && (TRUSTED.has(media.type) || (media.type === 'file' && (!!media.archive || !!media.loc || !!media.eso))
    || (media.type === 'radio' && !!media.site));
}

/**
 * Whether a Tubi title is for adults, from its ratings (its page data's `ratings`, [{value}], or
 * a rating's text such as "TV-MA", or a list of them). No rating counts as adult.
 */
export function tubiMature(ratings: unknown): boolean {
  const list = (Array.isArray(ratings) ? ratings : [ratings])
    .map(r => {
      const obj = r && typeof r === 'object' ? (r as { value?: unknown; code?: unknown }) : null;
      return String((obj ? obj.value || obj.code : r) || '').trim().toUpperCase();
    })
    .filter(Boolean);
  return !list.length || list.some(r => !SUITABLE_RATINGS.has(r));
}

/**
 * Whether a detected link is from a site with adult titles among the rest (Tubi, the Internet
 * Archive, BeatSaver's, PeerTube's and Owncast's marked ones), whose rating is looked up before it's added or played. Bilibili's videos have no
 * rating, so they count as for adults.
 */
export function needsRating(media: DetectedMedia | null): boolean {
  return !!media && (media.type === 'tubi' || media.type === 'archive' || media.type === 'bilibili' || media.type === 'beatsaver' || media.type === 'peertube' || media.type === 'owncast' || (media.type === 'file' && (!!media.archive || !!media.bilibili)));
}

/**
 * Why a link for adults is refused: MATURE_MESSAGE, or UNRATED_SITE_MESSAGE for a Bilibili video.
 */
export function matureMessage(media: DetectedMedia | string | null): string {
  const m = typeof media === 'string' ? detect(media) : media;
  return m && (m.type === 'bilibili' || m.bilibili) ? UNRATED_SITE_MESSAGE : MATURE_MESSAGE;
}
