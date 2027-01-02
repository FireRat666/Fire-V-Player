/**
 * @fileoverview BeatSaver (https://beatsaver.com) songs: its public API searches the maps people
 * make for Beat Saber, and each map's .zip has the whole song in it, as Ogg Vorbis.
 *
 * The player page takes the song out of the .zip itself (see src/media-players/beatsaver.ts), as
 * BeatSaver's download server lets any page fetch it: no sound goes through this server.
 * A song's link is its map's page, https://beatsaver.com/maps/<id>.
 * @module server/beatsaver
 */

import MediaSources = require('../public/media-sources.js');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');

interface BeatSaverMap {
  id?: unknown;
  name?: unknown;
  nsfw?: unknown;
  uploader?: { name?: unknown } | null;
  metadata?: { duration?: unknown; songName?: unknown; songSubName?: unknown; songAuthorName?: unknown } | null;
  stats?: { upvotes?: unknown } | null;
  versions?: Array<{ state?: unknown; downloadURL?: unknown; coverURL?: unknown } | null>;
}

interface BeatSaverItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  source: 'beatsaver';
  mature: boolean;
}

const API = 'https://api.beatsaver.com';
const HEADERS = { 'user-agent': 'karaoke-player/1.0', accept: 'application/json' };
const TIMEOUT_MS = 8000;
const SEARCH_TTL_MS = 10 * 60 * 1000;
const MAP_TTL_MS = 60 * 60 * 1000;
/** Maps of a clip of a song rather than the song. */
const SHORT_S = 60;
const cache = new TtlCache<unknown>({ maxEntries: 300 });

async function fetchJson(path: string): Promise<unknown> {
  const res = await fetch(`${API}/${path}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) throw new Error("That BeatSaver map doesn't exist.");
  if (!res.ok) throw new Error(`Couldn't reach BeatSaver (it answered ${res.status}). Try again in a moment.`);
  return res.json();
}

const text = (v: unknown): string => String(v || '').replace(/\s+/g, ' ').trim();

/** The published version of a map, which has its files. */
const versionOf = (map: BeatSaverMap) => {
  const list = (map.versions || []).filter(v => !!v);
  return list.find(v => v!.state === 'Published') || list[0] || null;
};

/** An address on BeatSaver's own servers, or ''. */
function ownUrl(v: unknown): string {
  try {
    const u = new URL(String(v || ''));
    return u.protocol === 'https:' && /(^|\.)beatsaver\.com$/.test(u.hostname) ? u.href : '';
  } catch (e) {
    return '';
  }
}

/** A map as a playlist item: "Artist - Song", so its lyrics can be found by it. Null if it can't play. */
function toItem(map: BeatSaverMap | null | undefined): BeatSaverItem | null {
  const id = text(map && map.id).toLowerCase();
  const version = map && versionOf(map);
  if (!map || !/^[0-9a-f]{1,8}$/.test(id) || !version || !ownUrl(version.downloadURL)) return null;
  const meta = map.metadata || {};
  const artist = text(meta.songAuthorName);
  // Some maps put the artist in the subtitle too ("- Queen").
  const sub = text(meta.songSubName).replace(/^[-–—]\s*/, '');
  const song = [text(meta.songName), sub && sub.toLowerCase() !== artist.toLowerCase() ? sub : ''].filter(Boolean).join(' ');
  const title = (song ? (artist ? `${artist} - ${song}` : song) : text(map.name)).slice(0, 200) || `BeatSaver map ${id}`;
  const link = `https://beatsaver.com/maps/${id}`;
  return {
    title,
    thumbnail: ownUrl(version.coverURL),
    duration: Number(meta.duration) > 0 ? Number(meta.duration) * 1000 : 0,
    link,
    channel: { name: `Map by ${text(map.uploader && map.uploader.name) || 'someone'}`.slice(0, 80), link },
    source: 'beatsaver',
    mature: map.nsfw === true
  };
}

/**
 * Searches BeatSaver's songs. A popular song has many maps with the same sound in them, so only
 * the best-liked map of each is given, and clips of songs come after the whole ones.
 * @param {string} query
 * @returns {Promise<BeatSaverItem[]>}
 */
function search(query: string): Promise<BeatSaverItem[]> {
  const q = String(query || '').trim().slice(0, 200);
  return cache.remember(`search|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    // Two pages of 20, as many maps are of the same song. The second failing leaves the first.
    const page = async (n: number): Promise<BeatSaverMap[]> => {
      const body = await fetchJson(`search/text/${n}?q=${encodeURIComponent(q)}&sortOrder=Relevance`) as { docs?: BeatSaverMap[] };
      return Array.isArray(body.docs) ? body.docs : [];
    };
    const [first, second] = await Promise.all([page(0), page(1).catch(() => [])]);
    const kept: Array<{ item: BeatSaverItem; key: string; likes: number }> = [];
    for (const map of [...first, ...second]) {
      const item = toItem(map);
      if (!item) continue;
      const key = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const likes = Number(map.stats && map.stats.upvotes) || 0;
      const same = kept.find(k => k.key === key && Math.abs(k.item.duration - item.duration) <= 5000);
      if (!same) kept.push({ item, key, likes });
      else if (likes > same.likes) Object.assign(same, { item, likes });
    }
    // BeatSaver also looks through the maps' descriptions: songs with every word in their name first.
    const flat = (s: string): string => s.toLowerCase().replace(/['’]/g, '');
    const words = flat(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const missing = (i: BeatSaverItem): number => words.filter(w => !flat(i.title).includes(w)).length;
    const short = (i: BeatSaverItem): number => (i.duration > 0 && i.duration < SHORT_S * 1000 ? 1 : 0);
    return kept.map(k => k.item).sort((a, b) => short(a) - short(b) || missing(a) - missing(b));
  }) as Promise<BeatSaverItem[]>;
}

/** The map a link is to. */
function mapOf(link: string): Promise<BeatSaverMap> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'beatsaver') return Promise.reject(new Error("That isn't a BeatSaver map link."));
  return cache.remember(`map|${media.id}`, MAP_TTL_MS, () => fetchJson(`maps/id/${media.id}`)) as Promise<BeatSaverMap>;
}

/** A BeatSaver link as a playlist item. */
async function resolveLink(link: string): Promise<BeatSaverItem> {
  const item = toItem(await mapOf(link));
  if (!item) throw new Error("That BeatSaver map can't be played here.");
  return item;
}

/** Whether a map is marked as for adults. */
async function isMature(link: string): Promise<boolean> {
  return (await mapOf(link)).nsfw === true;
}

/** The .zip the player page takes the song from, for /api/stream. */
async function streamFor(link: string): Promise<{ url: string; live: false; audio: true; type: 'beatsaver' }> {
  const version = versionOf(await mapOf(link));
  const url = version ? ownUrl(version.downloadURL) : '';
  if (!url) throw new Error("That BeatSaver map can't be played here.");
  return { url, live: false, audio: true, type: 'beatsaver' };
}

export = { search, resolveLink, isMature, streamFor };
