/**
 * @fileoverview Streamable (https://streamable.com): short clips, by link only, as it has no search.
 * Its API gives a clip's title, length and picture with no key. The clip itself plays in Streamable's
 * own player, which its API's rules ask web pages to use (media-players/streamable-source.ts).
 * @module server/streamable
 */

import MediaSources = require('../public/media-sources.js');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');

interface StreamableItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
}

interface StreamableVideo {
  /** 2 once it can play; 0 and 1 while it's uploaded and made ready. */
  status?: unknown;
  title?: unknown;
  thumbnail_url?: unknown;
  files?: Record<string, { duration?: unknown } | null> | null;
}

const API = 'https://api.streamable.com/videos/';
const TIMEOUT_MS = 8000;
/** Its pictures' addresses only last about two hours. */
const TTL_MS = 10 * 60 * 1000;
const READY = 2;

const cache = new TtlCache<StreamableItem>({ maxEntries: 500 });

/** Streamable's addresses come as https://, as //, and (older clips) as https:https://. */
const address = (v: unknown): string => {
  const url = `https://${String(v || '').replace(/^(https?:)*\/\//, '')}`;
  return /^https:\/\/[a-z0-9.-]+\.streamable\.com\/\S+$/i.test(url) ? url : '';
};

/** A Streamable link as a playlist item. */
async function resolveLink(link: string): Promise<StreamableItem> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'streamable' || !media.id) throw new Error("That isn't a link to a Streamable clip.");
  const id = media.id;
  return cache.remember(id, TTL_MS, async () => {
    const down = "Couldn't reach Streamable. Try again in a moment.";
    let res;
    try {
      res = await fetch(API + id, { headers: { 'user-agent': 'karaoke-player/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new Error(down);
    }
    if ([401, 403, 404, 410].includes(res.status)) throw new Error("That clip isn't on Streamable. It may have been removed, or have expired.");
    if (!res.ok) throw new Error(down);
    const v = await res.json().catch(() => null) as StreamableVideo | null;
    if (!v || typeof v !== 'object') throw new Error(down);
    const status = Number(v.status);
    if (status < READY) throw new Error("Streamable is still getting that clip ready. Try again in a moment.");
    if (status !== READY) throw new Error("That Streamable clip can't be played.");
    const seconds = Math.max(0, ...Object.values(v.files || {}).map(f => Number(f && f.duration) || 0));
    return {
      title: String(v.title || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Streamable clip',
      thumbnail: address(v.thumbnail_url),
      duration: Math.round(seconds * 1000), // 0 for an old one: the player page learns it as it plays
      link: `https://streamable.com/${id}`
    };
  }) as Promise<StreamableItem>;
}

export = { resolveLink };
