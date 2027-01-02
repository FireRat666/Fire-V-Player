// Looking up the video a viewer asks for.

import { videoById, media } from './deps.js';
import type { PlaylistSocket, ResolvedVideoItem, PlaylistAppLike } from './types.js';

/**
 * Resolves a raw URL/ID or partial video metadata object into a standardized, fully populated video object.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket requesting resolution.
 * @param {string|Object} v - URL string, YouTube ID, or partially populated video object.
 * @returns {Promise<Object>} The resolved video object with title, duration, link, and thumbnail.
 * @throws {Error} If video resolution fails or link is untrusted/invalid.
 */
export async function resolveVideoData(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<ResolvedVideoItem> {
  // What the device that looked a Tubi title up said of its rating counts only when the server
  // can't look it up itself (see media.screenMature).
  const raw = v as ResolvedVideoItem | null | undefined;
  const said = raw && typeof raw === 'object' && typeof raw.mature === 'boolean' ? raw.mature : undefined;
  let input: unknown = v;
  if (raw && typeof raw === 'object') {
    const copy = { ...raw };
    delete copy.mature;
    input = copy;
  }
  const item = await resolveVideoLink(app, ws, input);
  // Kept whole or not at all (see media.MAX_LINK_LENGTH): a shortened link may not play.
  if (item && typeof item.link === 'string' && item.link.length > media.MAX_LINK_LENGTH) throw new Error('That link is too long.');
  return media.screenMature(ws, item, said);
}

/** resolveVideoData, before the item is checked against the world's mature-links setting. */
async function resolveVideoLink(app: PlaylistAppLike, ws: PlaylistSocket, v: unknown): Promise<ResolvedVideoItem> {
  if (typeof v === 'string') {
    const videoId = app.getYoutubeId(v);
    if (!videoId) {
      if (media.detect(v) && !media.allowedFor(ws, v)) throw new Error(media.UNTRUSTED_MESSAGE);
      // Twitch, Vimeo, a file or stream; a live stream at a sound file's address on plain http
      // comes back as a station (marked #radio), which is checked as one.
      const other = await media.resolveMediaLink(v);
      if (other) {
        if (/#radio$/.test(other.link) && !media.allowedFor(ws, other.link)) throw new Error(media.UNTRUSTED_MESSAGE);
        return other as ResolvedVideoItem;
      }
      // A link that turns out to be a radio station (a radio .m3u, or a stream's own address).
      const station = /^https?:\/\//i.test(v.trim()) ? await media.sniffRadio(v) : null;
      if (station) {
        if (!media.allowedFor(ws, station.link)) throw new Error(media.UNTRUSTED_MESSAGE);
        return station as ResolvedVideoItem;
      }
      throw new Error("Invalid YouTube URL or ID");
    }
    const resolved = await videoById(videoId);
    return resolved as ResolvedVideoItem;
  }

  if (v && typeof v === 'object') {
    // Whether it's live comes from YouTube's answer here, never from the one adding it.
    const obj: ResolvedVideoItem = { ...(v as ResolvedVideoItem) };
    delete obj.live;
    let link = obj.link || obj.url;
    if (!link || typeof link !== 'string') throw new Error("That link can't be played here.");
    if (obj.title) obj.title = String(obj.title).slice(0, 200);
    // A Drive or Dropbox share link is kept as the address of the file itself (see media.detect).
    const detected = link ? media.detect(link) : null;
    if (detected && detected.type === 'file' && detected.url) link = detected.url;
    // A Twitch, Vimeo or direct link, as its search result described it. Only links the player
    // can play are accepted, and titles are kept to a sensible length.
    if (link && !app.getYoutubeId(link)) {
      if (!media.detect(link)) throw new Error("That link can't be played here.");
      if (!media.allowedFor(ws, link)) throw new Error(media.UNTRUSTED_MESSAGE);
      // An Internet Archive search result links to the item's page: play one of its files. A Tubi
      // series (a search result) plays its first episode, and a Library of Congress page its film's
      // file: their pages aren't videos. A PeerTube or Streamable page
      // offered by Browse gets its length and its own title, and an Owncast stream its name.
      const kind = media.detect(link)!;
      if (kind.type === 'archive' || kind.type === 'loc' || kind.type === 'eso' || ((kind.type === 'peertube' || kind.type === 'streamable') && !(Number(obj.duration) > 0)) || kind.type === 'owncast' || (kind.type === 'tubi' && kind.kind === 'series')) {
        const file = await media.resolveMediaLink(link);
        return { ...obj, ...file, duration: file!.duration || (Number(obj.duration) > 0 ? Number(obj.duration) : 0) } as ResolvedVideoItem;
      }
      if (!obj.title) return { ...obj, ...(await media.resolveMediaLink(link)) } as ResolvedVideoItem;
      return { ...obj, link, title: String(obj.title).slice(0, 200), duration: Number(obj.duration) > 0 ? Number(obj.duration) : 0 };
    }
    if (link && (!obj.title || obj.title === 'Unknown Title' || !obj.duration)) {
      const videoId = app.getYoutubeId(link);
      if (videoId) {
        const resolved = await videoById(videoId);
        return { ...obj, ...resolved } as ResolvedVideoItem;
      }
    }
    return obj;
  }
  return v as ResolvedVideoItem;
}
