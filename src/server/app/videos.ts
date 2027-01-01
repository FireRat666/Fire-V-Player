// A room's videos: making one, telling them apart, their length, and replacing one that can't play.

import { searchVideos, MediaSources, Commands, playlistHandler } from './deps.js';
import type { PlayerUser, VideoItem } from '../../shared/common.js';
import type {
  AppSocket,
  RoomVideoItem,
  RawVideoDataInput,
  ReplaceVideoData,
  MediaDurationData,
  VideoUnavailableData
} from './types.js';
import { MIN_MEDIA_DURATION_S } from './settings.js';
import { App } from './app-class.js';

/**
 * Standardizes incoming video data into a consistent internal video object.
 *
 * @param {Object} videoData - Raw video metadata from scraper or playlist fetcher.
 * @param {Object} userObject - User identity object who queued the item.
 * @param {'ytfps'|'scraper'} source - Source parser type.
 * @param {boolean} [isYoutubeWebsite=false] - Origin flag.
 * @returns {Object} Standardized internal video item.
 * @private
 */
export function _createVideoObject(
  app: App,
  videoData: RawVideoDataInput,
  userObject: PlayerUser | null | undefined,
  source: string,
  isYoutubeWebsite = false
): RoomVideoItem {
  // A length in ms: a number (or numeric text), or { milis }. Anything else (a client can send
  // anything) is 0, an unknown length.
  const ms = (d: unknown): number => {
    const raw = (typeof d === 'object' && d !== null) ? (d as { milis?: unknown }).milis : d;
    const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  // Its lyrics as they were last corrected (see setLyrics).
  const fixed = app.lyricsMemory.get(videoData.link || videoData.url);
  // Standardizes video objects from different sources (ytfps, scraper)
  if (source === 'ytfps') {
    return {
      title: videoData.title as string | undefined,
      thumbnail: videoData.thumbnail_url,
      duration: ms(videoData.milis_length),
      link: videoData.url!,
      votes: 0,
      user: userObject,
      is_youtube_website: isYoutubeWebsite,
      ...(fixed ? { lyrics: fixed } : {})
    };
  }
  // Default to 'scraper' source
  return {
    title: videoData.title as string | undefined,
    thumbnail: videoData.thumbnail,
    duration: ms(videoData.duration),
    link: videoData.link!,
    votes: 0,
    user: userObject,
    is_youtube_website: isYoutubeWebsite,
    // Streaming now: the screens play it from the live point, not the room's time (see player.js).
    ...(videoData.live === true ? { live: true } : fixed ? { lyrics: fixed } : {})
  };
}

/**
 * Checks whether a video link is already in the player playlist.
 * Compares 11-char YouTube IDs for YouTube links or direct URLs for others.
 *
 * @param {Object} player - Room player instance.
 * @param {string} videoLink - URL to check.
 * @returns {boolean} True if video is already present in the playlist.
 * @private
 */
export function _isDuplicateVideo(app: App, player: { playlist: VideoItem[] }, videoLink?: string): boolean {
  const newVideoId = app.getYoutubeId(videoLink as string);
  // Other links (Twitch, Vimeo, files) are the same video when the link is the same.
  if (!newVideoId) return !!videoLink && player.playlist.some(v => v.link === videoLink);
  return player.playlist.some(existingVideo => app.getYoutubeId(existingVideo.link) === newVideoId);
}

/**
 * Extracts a YouTube playlist ID from a URL or raw ID string.
 *
 * @param {string} urlOrId - Full URL or bare playlist ID.
 * @returns {string|null} The playlist ID starting with 'PL', or null if invalid.
 * @private
 */
export function _getPlaylistId(app: App, urlOrId: string | null | undefined): string | null {
  if (!urlOrId) {
    return null;
  }
  // First, check if the input is just a valid playlist ID.
  if (urlOrId.startsWith('PL') && !urlOrId.includes('/') && !urlOrId.includes('?')) {
    return urlOrId;
  }

  // If it's a URL, try to extract the 'list' parameter.
  const regex = /[?&]list=([^#&?]+)/;
  const match = urlOrId.match(regex);

  if (match && match[1] && match[1].startsWith('PL')) {
    return match[1];
  }

  return null;
}

/**
 * Extracts an 11-character YouTube video ID from a URL or bare string.
 *
 * @param {string} url - YouTube URL or string.
 * @returns {string|false} 11-char ID or false if invalid.
 */
export function getYoutubeId(app: App, url: string): string | false {
  return MediaSources.youtubeId(url);
}

/**
 * Recalculates playlist ordering based on votes in the specified instance.
 *
 * @param {string} instanceId - Room/instance identifier.
 * @returns {void}
 */
export function updateVotes(app: App, instanceId: string): void {
  // This is now a proxy to the real logic inside the playlist handler.
  playlistHandler.updateVotes(app, instanceId);
}

/**
 * Populates the duration of non-YouTube media once first reported by a player.
 * Broadcasts updated duration to all clients and persists state.
 *
 * @param {Object} ws - Client WebSocket reporting the duration.
 * @param {Object} data - Payload containing media link and duration.
 * @param {string} data.link - Media link.
 * @param {number} data.duration - Reported duration in seconds.
 * @returns {Promise<void>}
 */
export async function setMediaDuration(app: App, ws: AppSocket, data: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  const req = data as MediaDurationData | null | undefined;
  const seconds = req && Number(req.duration);
  if (!player || !req || typeof req.link !== 'string' || !(seconds! > 0 && seconds! < 24 * 3600)) return;
  // Only a screen, for the track it's playing (as it reports it, see player.js reportMediaDuration):
  // the length ends the track for everyone. That's the browser's screen, or for a file the world's
  // own video player, whose report comes over the space page's socket (native-video.js reportDuration).
  const playing = player.playlist[player.currentTrack];
  const native = ws.type === 'space' && req.native === true;
  if (!(ws.type === 'player' || native) || !playing || playing.link !== req.link) return;
  // From the browser, under a second is a player that hadn't loaded it yet, not a length: the track
  // would end at once. The world's player has none until Unity knows the file's, so a short clip's is real.
  if (!native && seconds! < MIN_MEDIA_DURATION_S) return;
  // A YouTube video's length normally comes with it from YouTube. One looked up while YouTube
  // refused the server (oEmbed has no lengths) gets it from the screen, so it ends. A live
  // video has none, and plays until someone moves on.
  let changed = false;
  const current = player.playlist[player.currentTrack];
  const currentWasUnknown = !!current && current.link === req.link && !current.duration && !current.live;
  player.playlist.forEach(v => {
    if (v.link === req.link && !v.duration && !v.live) { v.duration = Math.round(seconds! * 1000); changed = true; }
  });
  if (!changed) return;
  // The track's time ran on while its length wasn't known (in an empty room, say), so it may be
  // far past its end. It ended at its length, not then: the next track starts from its beginning,
  // instead of the ticker spending the extra time on a run of tracks, each skipped seconds in as
  // its own length comes in.
  if (currentWasUnknown) {
    const length = current.duration! / 1000;
    const now = new Date().getTime() / 1000;
    const elapsed = player.paused ? player.currentTime : now - player.lastStartTime;
    if (elapsed > length) {
      player.currentTime = length;
      if (!player.paused) player.lastStartTime = now - length;
    }
  }
  player.sockets.forEach(socket => {
    app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
  });
  await app.savePlayerState(ws.i);
}

/**
 * Handles notification that a video failed or is unavailable for a user.
 * Searches YouTube for alternatives and prompts the host to approve a replacement.
 *
 * @param {Object} data - Payload containing failed video link.
 * @param {string} data.link - Unavailable video link.
 * @param {Object} ws - Client WebSocket reporting unavailable video.
 * @returns {Promise<void>}
 */
export async function handleVideoUnavailable(app: App, data: unknown, ws: AppSocket): Promise<void> {
  const player = app.videoPlayers[ws.i];
  if (!player) return;

  const req = data as VideoUnavailableData;
  const blockedVideo = player.playlist.find(v => v.link === req.link);
  if (!blockedVideo) return;

  console.log(`Video '${blockedVideo.title}' is unavailable for ${ws.u!.name}. Searching for alternative.`);

  // Search for a replacement using the title
  // Only YouTube videos have YouTube alternatives.
  if (!app.getYoutubeId(blockedVideo.link)) return;
  const { videos } = await searchVideos(blockedVideo.title);
  if (videos.length > 0) {
    // The first result that isn't the video itself, by its id: its links come in several forms.
    const id = app.getYoutubeId(blockedVideo.link);
    const alternative = videos.find(v => app.getYoutubeId(v.link) !== id);
    if (!alternative) return;

    console.log(`Found alternative: '${alternative.title}'. Prompting host.`);

    // Find all of the host's sockets to send the prompt to.
    const hostSockets = player.sockets.filter(s => s.u!.id === player.host.id);

    if (hostSockets.length > 0) {
      hostSockets.forEach(socket => {
        app.send(socket, Commands.SHOW_REPLACE_PROMPT, {
          original: blockedVideo,
          alternative: alternative // This is a raw scraper object
        });
      });
    }
  }
}

/**
 * Applies host's confirmation to replace a blocked or unavailable video with an alternative.
 *
 * @param {Object} data - Replacement details with `originalLink` and `alternativeVideo`.
 * @param {Object} ws - Host WebSocket.
 * @returns {Promise<void>}
 */
export async function handleReplaceVideo(app: App, data: unknown, ws: AppSocket): Promise<void> {
  app.onlyIfHost(ws, async () => {
    const player = app.videoPlayers[ws.i];
    if (!player) return;

    const { originalLink, alternativeVideo } = data as ReplaceVideoData;
    const videoIndex = player.playlist.findIndex(v => v.link === originalLink);

    if (videoIndex > -1) {
      const originalVideo = player.playlist[videoIndex];
      // Create a standardized video object from the raw scraper data
      const newVideo = app._createVideoObject(alternativeVideo!, originalVideo.user, 'scraper');

      // Replace the old video with the new one
      player.playlist[videoIndex] = newVideo;

      console.log(`Host ${ws.u!.name} replaced '${originalVideo.title}' with '${newVideo.title}'.`);

      // If the replaced video was the one currently playing, we need to send a SET_TRACK command
      // to force clients to reload the video source. Otherwise, a simple update is fine.
      const wasCurrentTrack = (videoIndex === player.currentTrack);
      if (wasCurrentTrack) {
        player.lastStartTime = new Date().getTime() / 1000;
        player.currentTime = 0;
        app.holdForReady(player);
        player.sockets.forEach(socket => {
          app.send(socket, Commands.TRACK_CHANGED, { newTrackIndex: player.currentTrack, track: player.playlist[player.currentTrack], paused: player.paused, newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime, playlist: player.playlist });
        });
      } else {
        player.sockets.forEach(socket => {
          // Send a granular ITEM_REPLACED message instead of the whole playlist.
          app.send(socket, Commands.ITEM_REPLACED, { index: videoIndex, newVideo: newVideo });
        });
      }
      await app.savePlayerState(ws.i);
    }
  });
}
