/**
 * @fileoverview YouTube scraper and search client built on Innertube (youtubei.js).
 * Parses search results and individual video metadata into application structures.
 * @module server/youtube/scraper
 */

import Util = require('./util.js');
const { getInnertube } = require('./youtubeiService.js') as typeof import('./youtubeiService.js');

interface OEmbedResponse {
  title?: unknown;
  author_name?: string;
  author_url?: string;
}

interface ScrapedVideo {
  description: string;
  duration: number;
  duration_raw: string;
  uploaded: unknown;
  views: number;
  channel: {
    name: string;
    link: string;
    verified: boolean;
  };
  id: string;
  link: string;
  thumbnail: string;
  title: string;
  shareLink: string;
}

interface ScrapedPlaylist {
  id: string;
  link: string;
  thumbnail: string;
  title: string;
  videoCount: number;
}

interface VideoLookup {
  title: string;
  live?: boolean;
  link: string;
  thumbnail: string;
  duration: number;
  id: string;
  channel: {
    name: string;
    id: string;
  };
}

interface SearchResults {
  channels: unknown[];
  playlists: ScrapedPlaylist[];
  streams: unknown[];
  videos: ScrapedVideo[];
}

interface RawSearchNode {
  type?: string;
  id?: string;
  videoId?: string;
  video_id?: string;
  playlistId?: string;
  playlist_id?: string;
  title?: string | { text?: string; toString(): string };
  description?: { text?: string };
  description_snippet?: { text?: string };
  length_text?: { text?: string };
  duration?: { text?: string; seconds?: number } | number;
  thumbnails?: Array<{ url: string }>;
  thumbnail?: { url?: string } | string;
  author?: {
    name?: string;
    id?: string;
    url?: string;
    is_verified?: boolean;
    is_verified_artist?: boolean;
    is_artist?: boolean;
  };
  published?: { text?: string } | string;
  view_count?: { text?: string };
  video_count?: number;
  channel?: { name?: string };
}

interface RawSearchResponse {
  results?: RawSearchNode[];
  contents?: RawSearchNode[];
  videos?: RawSearchNode[];
}

interface RawBasicInfo {
  thumbnail?: Array<{ url: string }> | { url?: string; thumbnails?: Array<{ url: string }> };
  title?: string;
  is_live?: boolean;
  duration?: number;
  channel?: { name?: string; id?: string };
  channelId?: string;
}

interface RawVideoInfo {
  basic_info?: RawBasicInfo;
  primary_info?: { title?: { toString(): string } };
  secondary_info?: { owner?: { author?: { name?: { toString(): string }; id?: string } } };
}

/**
 * Until when (ms) YouTube is taken to be refusing youtubei.js's /next and /player requests, as it
 * does a server it takes for a bot (a 403 or 429). Meanwhile lookups skip what it would refuse:
 * each try costs seconds, and the 20 s youtubei.js startup the first time.
 */
const refused = { next: 0, player: 0 };
const REFUSED_PAUSE_MS = 10 * 60 * 1000;
const isRefusal = (err: unknown): boolean => /status code (403|429)\b/.test(String(err && (err as { message?: unknown }).message));

/**
 * A video's title, channel and thumbnail from YouTube's public oEmbed page, which answers when
 * youtubei.js is refused. It has no length: 0, until the screen playing it reports one (see
 * setMediaDuration in app.js). A private or missing video gets an error there, so null.
 *
 * @param {string} videoId - YouTube video id.
 * @returns {Promise<VideoLookup|null>}
 */
async function oembedVideo(videoId: string): Promise<VideoLookup | null> {
  const link = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const info = await res.json() as OEmbedResponse | null;
    if (!info || !info.title) return null;
    const channelId = /\/channel\/([\w-]+)/.exec(info.author_url || '');
    return {
      title: String(info.title),
      link,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      duration: 0,
      id: videoId,
      channel: { name: info.author_name || 'Unknown Channel', id: channelId ? channelId[1] : '' }
    };
  } catch (_) {
    return null;
  }
}

/**
 * Scraper class for interacting with YouTube search and video metadata extraction.
 */
class Scraper {
  _lang: string;

  /**
   * Initializes a new Scraper instance with optional language setting.
   * @param {string} [language = 'en'] - An IANA Language Subtag.
   */
  constructor(language = 'en') {
    this._lang = language;
  }

  /**
   * Searches YouTube for videos and playlists matching a query string.
   *
   * @param {string} query - The search terms.
   * @param {Object} [options = {}] - Optional search configuration.
   * @returns {Promise<SearchResults>} Parsed search results containing lists of videos and playlists.
   */
  async search(query: string, options: Record<string, unknown> = {}): Promise<SearchResults> {
    try {
      const yt = await getInnertube();
      const searchResults = await yt.search(query) as RawSearchResponse;

      const parsedResults: SearchResults = {
        channels: [],
        playlists: [],
        streams: [],
        videos: []
      };

      const items = (searchResults.results && Array.isArray(searchResults.results))
        ? searchResults.results
        : ((searchResults.contents && Array.isArray(searchResults.contents)) ? searchResults.contents : []);

      items.forEach(node => {
        if (node.type === 'Video' || node.type === 'CompactVideo') {
          const videoId = node.id || node.videoId || node.video_id;
          if (!videoId) return;

          // Extract title
          const title = (node.title && typeof node.title === 'object' && typeof node.title.text === 'string')
            ? node.title.text
            : (typeof node.title === 'string' ? node.title : 'Unknown Title');

          // Extract description
          const description = (node.description && typeof node.description.text === 'string')
            ? node.description.text
            : (node.description_snippet && typeof node.description_snippet.text === 'string'
                ? node.description_snippet.text
                : (node.description_snippet && typeof node.description_snippet === 'object' && typeof node.description_snippet.text === 'string'
                    ? node.description_snippet.text
                    : ''));

          // Extract duration
          let durationSec = 0;
          let duration_raw = '00:00';
          const durObj = node.duration && typeof node.duration === 'object' ? node.duration : null;
          const lenText = node.length_text?.text || durObj?.text || '';
          if (lenText) {
            duration_raw = lenText;
            const parts = duration_raw.split(':').map(Number);
            if (parts.length === 2) {
              durationSec = parts[0] * 60 + parts[1];
            } else if (parts.length === 3) {
              durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
            }
          } else if (durObj && typeof durObj.seconds === 'number') {
            durationSec = durObj.seconds;
            const hrs = Math.floor(durationSec / 3600);
            const mins = Math.floor((durationSec % 3600) / 60);
            const secs = durationSec % 60;
            duration_raw = hrs > 0
              ? `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
              : `${mins}:${secs.toString().padStart(2, '0')}`;
          }

          // Extract thumbnail
          let thumbnail_url = '';
          if (Array.isArray(node.thumbnails) && node.thumbnails.length > 0) {
            thumbnail_url = node.thumbnails[node.thumbnails.length - 1].url;
          } else if (node.thumbnail && typeof node.thumbnail === 'object' && typeof node.thumbnail.url === 'string') {
            thumbnail_url = node.thumbnail.url;
          } else {
            thumbnail_url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
          }

          // Extract author info
          const channelName = node.author?.name || 'Unknown Channel';
          const channelId = node.author?.id || '';
          const channelLink = channelId ? `https://www.youtube.com/channel/${channelId}` : (node.author?.url || '');
          const verified = !!node.author?.is_verified || !!node.author?.is_verified_artist || !!node.author?.is_artist;

          const published = (node.published && typeof node.published === 'object' && node.published.text) || node.published || '';

          const videoItem: ScrapedVideo = {
            description,
            duration: durationSec * 1000,
            duration_raw,
            uploaded: published,
            views: node.view_count?.text ? parseInt(node.view_count.text.replace(/[^0-9]/g, ''), 10) || 0 : 0,
            channel: {
              name: channelName,
              link: channelLink,
              verified
            },
            id: videoId,
            link: `https://www.youtube.com/watch?v=${videoId}`,
            thumbnail: thumbnail_url,
            title: title,
            shareLink: `https://youtu.be/${videoId}`
          };

          parsedResults.videos.push(videoItem);
        } else if (node.type === 'Playlist') {
          const playlistId = node.id || node.playlistId || node.playlist_id;
          if (!playlistId) return;

          const title = (node.title && typeof node.title === 'object' && typeof node.title.text === 'string')
            ? node.title.text
            : (typeof node.title === 'string' ? node.title : 'Unknown Playlist');

          parsedResults.playlists.push({
            id: playlistId,
            link: `https://www.youtube.com/playlist?list=${playlistId}`,
            thumbnail: Array.isArray(node.thumbnails) && node.thumbnails.length > 0 ? node.thumbnails[node.thumbnails.length - 1].url : '',
            title,
            videoCount: node.video_count || 0
          });
        }
      });

      return parsedResults;
    } catch (error) {
      const e = error as { message?: unknown };
      console.error(`YouTube search failed for "${query}":`, e.message);
      return {
        channels: [],
        playlists: [],
        streams: [],
        videos: []
      };
    }
  }

  /**
   * Fetches metadata for a single video by full URL or ID.
   *
   * @param {string} url - The full YouTube URL or watch link.
   * @returns {Promise<VideoLookup>} The video's metadata.
   * @throws {Error} If URL is invalid or video cannot be found/accessed.
   */
  async getVideoByUrl(url: string): Promise<VideoLookup> {
    try {
      const videoId = Util.getYoutubeId(url);
      if (!videoId) {
        throw new Error('Invalid YouTube URL');
      }

      // YouTube refusing the player request too: oEmbed alone, without waiting on youtubei.js.
      if (Date.now() < refused.player) {
        const fromOembed = await oembedVideo(videoId);
        if (fromOembed) return fromOembed;
        throw new Error('not found by oEmbed, and YouTube is refusing the player request');
      }
      const yt = await getInnertube();
      let videoInfo: RawVideoInfo;
      try {
        // getInfo also asks /next (related videos, the owner), which YouTube refuses on its own when
        // it takes the server for a bot. /player alone has what's needed, and oEmbed the rest.
        if (Date.now() < refused.next) videoInfo = await yt.getBasicInfo(videoId) as RawVideoInfo;
        else videoInfo = await yt.getInfo(videoId) as RawVideoInfo;
      } catch (err) {
        const e1 = err as { message?: unknown };
        if (isRefusal(err)) refused.next = Date.now() + REFUSED_PAUSE_MS;
        console.warn(`[YT] Video lookup failed for ${videoId} (${e1.message}); trying the player request alone.`);
        try {
          videoInfo = await yt.getBasicInfo(videoId) as RawVideoInfo;
        } catch (err2) {
          const e2 = err2 as { message?: unknown };
          if (isRefusal(err2)) {
            refused.player = Date.now() + REFUSED_PAUSE_MS;
            console.warn(`[YT] YouTube is refusing the player request; video lookups use oEmbed alone for ${REFUSED_PAUSE_MS / 60000} minutes.`);
          }
          console.warn(`[YT] getBasicInfo failed for ${videoId} (${e2.message}); trying oEmbed.`);
          const fromOembed = await oembedVideo(videoId);
          if (fromOembed) return fromOembed;
          throw err;
        }
      }
      const details = videoInfo.basic_info || {};

      // Extract thumbnail
      let thumbnail_url = '';
      if (details.thumbnail) {
        if (Array.isArray(details.thumbnail) && details.thumbnail.length > 0) {
          thumbnail_url = details.thumbnail[details.thumbnail.length - 1].url;
        } else if (!Array.isArray(details.thumbnail) && typeof details.thumbnail.url === 'string') {
          thumbnail_url = details.thumbnail.url;
        } else if (!Array.isArray(details.thumbnail) && Array.isArray(details.thumbnail.thumbnails) && details.thumbnail.thumbnails.length > 0) {
          thumbnail_url = details.thumbnail.thumbnails[details.thumbnail.thumbnails.length - 1].url;
        }
      }
      if (!thumbnail_url) {
        thumbnail_url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      }

      let title = details.title || videoInfo.primary_info?.title?.toString();
      // A live stream has no length (it's where its live point is), whatever YouTube reports.
      const live = details.is_live === true;
      let duration = live ? 0 : (details.duration || 0) * 1000;

      let channelName = details.channel?.name || videoInfo.secondary_info?.owner?.author?.name?.toString() || 'Unknown Channel';
      let channelId = details.channel?.id || details.channelId || videoInfo.secondary_info?.owner?.author?.id || '';

      if (!title || title === 'Unknown Title' || duration === 0) {
        try {
          const searchResults = await yt.search(videoId) as RawSearchResponse;
          const found = searchResults?.videos?.find(v => v.id === videoId || v.videoId === videoId) || searchResults?.videos?.[0];
          if (found && (found.id === videoId || found.videoId === videoId)) {
            if (!title || title === 'Unknown Title') {
              title = found.title?.toString();
            }
            if (duration === 0 && !live) {
              const seconds = (found.duration && typeof found.duration === 'object') ? found.duration.seconds : found.duration;
              if (typeof seconds === 'number') {
                duration = seconds * 1000;
              }
            }
            if (thumbnail_url.includes('hqdefault.jpg') && found.thumbnail) {
              thumbnail_url = found.thumbnail as string;
            }
            if (channelName === 'Unknown Channel' && found.channel?.name) {
              channelName = found.channel.name;
            }
          }
        } catch (_) {}
      }

      if (!title) title = 'Unknown Title';

      return {
        title: title,
        live,
        link: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail: thumbnail_url,
        duration: duration,
        id: videoId,
        channel: {
          name: channelName,
          id: channelId,
        }
      };
    } catch (error) {
      console.error(`--- YouTube.js Error Diagnostics ---`);
      console.error(`Failed to fetch video info for URL: ${url}`);
      console.error('Full error from YouTube.js:', error);
      console.error(`------------------------------------`);
      throw new Error('Video not found or is private/unavailable.');
    }
  }
}

export = Scraper;
