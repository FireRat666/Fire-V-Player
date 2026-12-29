// Generated from src/server/youtube/scraper.ts by `npm run build`. Do not edit directly.

const Util = require("./util.js");
const { getInnertube } = require("./youtubeiService.js");
const refused = { next: 0, player: 0 };
const REFUSED_PAUSE_MS = 10 * 60 * 1e3;
const isRefusal = (err) => /status code (403|429)\b/.test(String(err && err.message));
async function oembedVideo(videoId) {
  const link = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`, { signal: AbortSignal.timeout(1e4) });
    if (!res.ok) return null;
    const info = await res.json();
    if (!info || !info.title) return null;
    const channelId = /\/channel\/([\w-]+)/.exec(info.author_url || "");
    return {
      title: String(info.title),
      link,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      duration: 0,
      id: videoId,
      channel: { name: info.author_name || "Unknown Channel", id: channelId ? channelId[1] : "" }
    };
  } catch (_) {
    return null;
  }
}
class Scraper {
  /**
   * Initializes a new Scraper instance with optional language setting.
   * @param {string} [language = 'en'] - An IANA Language Subtag.
   */
  constructor(language = "en") {
    this._lang = language;
  }
  /**
   * Searches YouTube for videos and playlists matching a query string.
   *
   * @param {string} query - The search terms.
   * @param {Object} [options = {}] - Optional search configuration.
   * @returns {Promise<SearchResults>} Parsed search results containing lists of videos and playlists.
   */
  async search(query, options = {}) {
    try {
      const yt = await getInnertube();
      const searchResults = await yt.search(query);
      const parsedResults = {
        channels: [],
        playlists: [],
        streams: [],
        videos: []
      };
      const items = searchResults.results && Array.isArray(searchResults.results) ? searchResults.results : searchResults.contents && Array.isArray(searchResults.contents) ? searchResults.contents : [];
      items.forEach((node) => {
        if (node.type === "Video" || node.type === "CompactVideo") {
          const videoId = node.id || node.videoId || node.video_id;
          if (!videoId) return;
          const title = node.title && typeof node.title === "object" && typeof node.title.text === "string" ? node.title.text : typeof node.title === "string" ? node.title : "Unknown Title";
          const description = node.description && typeof node.description.text === "string" ? node.description.text : node.description_snippet && typeof node.description_snippet.text === "string" ? node.description_snippet.text : node.description_snippet && typeof node.description_snippet === "object" && typeof node.description_snippet.text === "string" ? node.description_snippet.text : "";
          let durationSec = 0;
          let duration_raw = "00:00";
          const durObj = node.duration && typeof node.duration === "object" ? node.duration : null;
          const lenText = node.length_text?.text || durObj?.text || "";
          if (lenText) {
            duration_raw = lenText;
            const parts = duration_raw.split(":").map(Number);
            if (parts.length === 2) {
              durationSec = parts[0] * 60 + parts[1];
            } else if (parts.length === 3) {
              durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
            }
          } else if (durObj && typeof durObj.seconds === "number") {
            durationSec = durObj.seconds;
            const hrs = Math.floor(durationSec / 3600);
            const mins = Math.floor(durationSec % 3600 / 60);
            const secs = durationSec % 60;
            duration_raw = hrs > 0 ? `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}` : `${mins}:${secs.toString().padStart(2, "0")}`;
          }
          let thumbnail_url = "";
          if (Array.isArray(node.thumbnails) && node.thumbnails.length > 0) {
            thumbnail_url = node.thumbnails[node.thumbnails.length - 1].url;
          } else if (node.thumbnail && typeof node.thumbnail === "object" && typeof node.thumbnail.url === "string") {
            thumbnail_url = node.thumbnail.url;
          } else {
            thumbnail_url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
          }
          const channelName = node.author?.name || "Unknown Channel";
          const channelId = node.author?.id || "";
          const channelLink = channelId ? `https://www.youtube.com/channel/${channelId}` : node.author?.url || "";
          const verified = !!node.author?.is_verified || !!node.author?.is_verified_artist || !!node.author?.is_artist;
          const published = node.published && typeof node.published === "object" && node.published.text || node.published || "";
          const videoItem = {
            description,
            duration: durationSec * 1e3,
            duration_raw,
            uploaded: published,
            views: node.view_count?.text ? parseInt(node.view_count.text.replace(/[^0-9]/g, ""), 10) || 0 : 0,
            channel: {
              name: channelName,
              link: channelLink,
              verified
            },
            id: videoId,
            link: `https://www.youtube.com/watch?v=${videoId}`,
            thumbnail: thumbnail_url,
            title,
            shareLink: `https://youtu.be/${videoId}`
          };
          parsedResults.videos.push(videoItem);
        } else if (node.type === "Playlist") {
          const playlistId = node.id || node.playlistId || node.playlist_id;
          if (!playlistId) return;
          const title = node.title && typeof node.title === "object" && typeof node.title.text === "string" ? node.title.text : typeof node.title === "string" ? node.title : "Unknown Playlist";
          parsedResults.playlists.push({
            id: playlistId,
            link: `https://www.youtube.com/playlist?list=${playlistId}`,
            thumbnail: Array.isArray(node.thumbnails) && node.thumbnails.length > 0 ? node.thumbnails[node.thumbnails.length - 1].url : "",
            title,
            videoCount: node.video_count || 0
          });
        }
      });
      return parsedResults;
    } catch (error) {
      const e = error;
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
  async getVideoByUrl(url) {
    try {
      const videoId = Util.getYoutubeId(url);
      if (!videoId) {
        throw new Error("Invalid YouTube URL");
      }
      if (Date.now() < refused.player) {
        const fromOembed = await oembedVideo(videoId);
        if (fromOembed) return fromOembed;
        throw new Error("not found by oEmbed, and YouTube is refusing the player request");
      }
      const yt = await getInnertube();
      let videoInfo;
      try {
        if (Date.now() < refused.next) videoInfo = await yt.getBasicInfo(videoId);
        else videoInfo = await yt.getInfo(videoId);
      } catch (err) {
        const e1 = err;
        if (isRefusal(err)) refused.next = Date.now() + REFUSED_PAUSE_MS;
        console.warn(`[YT] Video lookup failed for ${videoId} (${e1.message}); trying the player request alone.`);
        try {
          videoInfo = await yt.getBasicInfo(videoId);
        } catch (err2) {
          const e2 = err2;
          if (isRefusal(err2)) {
            refused.player = Date.now() + REFUSED_PAUSE_MS;
            console.warn(`[YT] YouTube is refusing the player request; video lookups use oEmbed alone for ${REFUSED_PAUSE_MS / 6e4} minutes.`);
          }
          console.warn(`[YT] getBasicInfo failed for ${videoId} (${e2.message}); trying oEmbed.`);
          const fromOembed = await oembedVideo(videoId);
          if (fromOembed) return fromOembed;
          throw err;
        }
      }
      const details = videoInfo.basic_info || {};
      let thumbnail_url = "";
      if (details.thumbnail) {
        if (Array.isArray(details.thumbnail) && details.thumbnail.length > 0) {
          thumbnail_url = details.thumbnail[details.thumbnail.length - 1].url;
        } else if (!Array.isArray(details.thumbnail) && typeof details.thumbnail.url === "string") {
          thumbnail_url = details.thumbnail.url;
        } else if (!Array.isArray(details.thumbnail) && Array.isArray(details.thumbnail.thumbnails) && details.thumbnail.thumbnails.length > 0) {
          thumbnail_url = details.thumbnail.thumbnails[details.thumbnail.thumbnails.length - 1].url;
        }
      }
      if (!thumbnail_url) {
        thumbnail_url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      }
      let title = details.title || videoInfo.primary_info?.title?.toString();
      const live = details.is_live === true;
      let duration = live ? 0 : (details.duration || 0) * 1e3;
      let channelName = details.channel?.name || videoInfo.secondary_info?.owner?.author?.name?.toString() || "Unknown Channel";
      let channelId = details.channel?.id || details.channelId || videoInfo.secondary_info?.owner?.author?.id || "";
      if (!title || title === "Unknown Title" || duration === 0) {
        try {
          const searchResults = await yt.search(videoId);
          const found = searchResults?.videos?.find((v) => v.id === videoId || v.videoId === videoId) || searchResults?.videos?.[0];
          if (found && (found.id === videoId || found.videoId === videoId)) {
            if (!title || title === "Unknown Title") {
              title = found.title?.toString();
            }
            if (duration === 0 && !live) {
              const seconds = found.duration && typeof found.duration === "object" ? found.duration.seconds : found.duration;
              if (typeof seconds === "number") {
                duration = seconds * 1e3;
              }
            }
            if (thumbnail_url.includes("hqdefault.jpg") && found.thumbnail) {
              thumbnail_url = found.thumbnail;
            }
            if (channelName === "Unknown Channel" && found.channel?.name) {
              channelName = found.channel.name;
            }
          }
        } catch (_) {
        }
      }
      if (!title) title = "Unknown Title";
      return {
        title,
        live,
        link: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail: thumbnail_url,
        duration,
        id: videoId,
        channel: {
          name: channelName,
          id: channelId
        }
      };
    } catch (error) {
      console.error(`--- YouTube.js Error Diagnostics ---`);
      console.error(`Failed to fetch video info for URL: ${url}`);
      console.error("Full error from YouTube.js:", error);
      console.error(`------------------------------------`);
      throw new Error("Video not found or is private/unavailable.");
    }
  }
}
module.exports = Scraper;
