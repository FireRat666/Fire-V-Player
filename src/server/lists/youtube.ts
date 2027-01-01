// YouTube's playlists and single videos.

import { getInnertube, Scraper } from './deps.js';
import type { YT } from 'youtubei.js';
import type { ListPlaylistItem, LoadedListResult, YouTubeTextLike, YouTubePlaylistEntryRaw } from './types.js';
import { LIST_TTL, VIDEO_TTL, listCache, videoCache, ListError, clean } from './common.js';

const scraper = new Scraper();

// ------------------------------------------------------------------ resolving

/** A YouTube video's title, length and picture, kept for a while. Throws if it can't play. */
export function youtubeVideo(id: string): Promise<ListPlaylistItem> {
  return videoCache.remember(id, VIDEO_TTL, async () => {
    const v = await scraper.getVideoByUrl(`https://www.youtube.com/watch?v=${id}`);
    return { title: clean(v.title) || 'YouTube video', thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, duration: Number(v.duration) || 0, link: `https://www.youtube.com/watch?v=${id}` };
  });
}

/** Reads a playlist item's text field from YouTube.js, which has several shapes. */
const ytText = (t: unknown): string => {
  if (t == null) return '';
  if (typeof t === 'string') return t;
  const obj = t as YouTubeTextLike;
  if (typeof obj.text === 'string') return obj.text;
  return typeof obj.toString === 'function' && obj.toString() !== '[object Object]' ? obj.toString() : '';
};

/**
 * One item of a YouTube.js playlist as a playlist item, or null.
 * (Moved from playlistHandler.fromPlaylist, which handled the same shapes.)
 */
function youtubePlaylistEntry(raw: unknown): ListPlaylistItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as YouTubePlaylistEntryRaw;
  const videoId = v.id || v.videoId || v.content_id;
  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
  let title = v.title ? ytText(v.title) : (v.metadata && v.metadata.title ? ytText(v.metadata.title) : '');
  if (!title) title = 'Unknown Title';

  let durationMs = 0;
  let durationText = '';
  if (v.duration) {
    if (typeof v.duration === 'string') durationText = v.duration;
    else durationText = typeof v.duration.text === 'string' ? v.duration.text : '';
  } else if (v.content_image && Array.isArray(v.content_image.overlays)) {
    const bottomOverlay = v.content_image.overlays.find(o => o.type === 'ThumbnailBottomOverlayView');
    if (bottomOverlay && Array.isArray(bottomOverlay.badges) && bottomOverlay.badges.length > 0) {
      durationText = bottomOverlay.badges[0].text || '';
    }
  }
  if (durationText) {
    const parts = durationText.split(':').map(Number);
    if (parts.length === 2) durationMs = (parts[0] * 60 + parts[1]) * 1000;
    else if (parts.length === 3) durationMs = (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  } else if (v.duration && typeof v.duration === 'object' && typeof v.duration.seconds === 'number') {
    durationMs = v.duration.seconds * 1000;
  }
  if (!Number.isFinite(durationMs)) durationMs = 0;

  let thumbnail = '';
  if (Array.isArray(v.thumbnails) && v.thumbnails.length > 0) thumbnail = v.thumbnails[v.thumbnails.length - 1].url || '';
  else if (v.thumbnail && typeof v.thumbnail.url === 'string') thumbnail = v.thumbnail.url;
  else if (v.thumbnail && Array.isArray(v.thumbnail.thumbnails) && v.thumbnail.thumbnails.length > 0) thumbnail = v.thumbnail.thumbnails[v.thumbnail.thumbnails.length - 1].url || '';
  else if (v.content_image && Array.isArray(v.content_image.image) && v.content_image.image.length > 0) thumbnail = v.content_image.image[v.content_image.image.length - 1].url || '';
  else thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return { title: clean(title), thumbnail, duration: durationMs, link: `https://www.youtube.com/watch?v=${videoId}` };
}

/**
 * A YouTube playlist's title and up to `max` videos.
 * @param {string} playlistId
 * @param {number} max
 */
export function youtubePlaylist(playlistId: string, max: number): Promise<LoadedListResult> {
  return listCache.remember(`yt:${max}:${playlistId}`, LIST_TTL, async () => {
    const yt = await getInnertube();
    let page: YT.Playlist;
    try {
      page = await yt.getPlaylist(playlistId);
    } catch (e) {
      throw new ListError('Could not load that YouTube playlist. It might be private or empty.');
    }
    const title = clean((page.info && ytText(page.info.title)) || '') || 'YouTube playlist';
    let videos: unknown[] = [...(page.items || [])];
    let more = !!page.has_continuation;
    while (videos.length < max && more) {
      page = await page.getContinuation();
      if (!page.items || !page.items.length) { more = false; break; }
      videos = videos.concat(page.items);
      more = !!page.has_continuation;
    }
    const seen = new Set<string>();
    const items: ListPlaylistItem[] = [];
    for (const v of videos) {
      const item = youtubePlaylistEntry(v);
      if (!item || seen.has(item.link)) continue;
      seen.add(item.link);
      items.push(item);
      if (items.length >= max) break;
    }
    if (!items.length) throw new ListError('That YouTube playlist has no videos that can be played.');
    // Still more to read: cut short, even when the pages read come to exactly `max`.
    return { title, items, truncated: more || videos.length > max };
  });
}
