/**
 * @fileoverview Owncast (https://owncast.online): live streams, each on its streamer's own site, that
 * run the same free software. Owncast's directory (https://owncast.directory) lists the ones
 * whose streamers want to be found, says which are live, and marks the ones for adults. No key.
 *
 * Anyone can run an Owncast site, and its address looks like any other, so only those in the
 * directory play: a pasted address is looked up there (find), and its link is then kept marked
 * (#owncast), and looked up again as it's added and as it plays. A stream the directory marks as
 * sensitive (nsfw) counts as for adults.
 * @module server/owncast
 */

import MediaSources = require('../public/media-sources.js');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');
/** lists.js needs media.js, which needs this file, so it's only read when it's used. */
const lists = (): typeof import('./lists.js') => require('./lists.js');

interface DirectoryStream {
  name?: unknown;
  description?: unknown;
  streamTitle?: unknown;
  url?: unknown;
  tags?: Array<{ name?: unknown } | null> | null;
  nsfw?: unknown;
}

interface Stream {
  host: string;
  name: string;
  /** What's on, in the streamer's words. */
  on: string;
  /** Everything a search looks in. */
  words: string;
  live: boolean;
  mature: boolean;
}

interface OwncastItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  source: 'owncast';
  mature: boolean;
}

const DIRECTORY = 'https://owncast.directory/api/home';
/** The directory's own name for the streams that are on. Its other section has the rest. */
const LIVE_NOW = "What's Streaming Now";
const HEADERS = { 'user-agent': 'karaoke-player/1.0', accept: 'application/json' };
const TIMEOUT_MS = 8000;
/** Who is live changes often. An older list still tells which sites are Owncast's. */
const FRESH_MS = 2 * 60 * 1000;
const RETRY_MS = 30 * 1000;
const STATUS_TTL_MS = 20 * 1000;
const MAX_RESULTS = 100;
/** Searches that show every stream that's on. */
const ALL = /^(owncast|live|all|\*)$/;

const status = new TtlCache<boolean>({ maxEntries: 500 });

const text = (v: unknown, max = 200): string =>
  String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

let known: { at: number; streams: Map<string, Stream> } | null = null;
let asking: Promise<Map<string, Stream>> | null = null;

/** Every stream in the directory that a page on https can play, by its site's host. */
function directory(): Promise<Map<string, Stream>> {
  if (known && Date.now() - known.at < FRESH_MS) return Promise.resolve(known.streams);
  if (!asking) {
    asking = (async () => {
      try {
        const res = await fetch(DIRECTORY, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error('directory');
        const body = await res.json() as { sections?: Array<{ name?: unknown; instances?: Array<DirectoryStream | null> } | null> };
        const streams = new Map<string, Stream>();
        for (const section of Array.isArray(body.sections) ? body.sections : []) {
          for (const s of (section && section.instances) || []) {
            const u = s && MediaSources.parseUrl(String(s.url || ''));
            // One at a path of its own, or on http or a port, can't be told by its marked address.
            if (!s || !u || u.protocol !== 'https:' || u.port || u.pathname !== '/' || streams.has(u.hostname)) continue;
            const name = text(s.name, 80) || u.hostname;
            const on = text(s.streamTitle, 120);
            const tags = (Array.isArray(s.tags) ? s.tags : []).map(t => text(t && t.name, 60));
            streams.set(u.hostname, {
              host: u.hostname, name, on,
              words: [name, on, text(s.description, 1000), ...tags].join(' ').toLowerCase(),
              live: section!.name === LIVE_NOW,
              mature: s.nsfw === true
            });
          }
        }
        if (!streams.size) throw new Error('directory');
        known = { at: Date.now(), streams };
        return streams;
      } catch (e) {
        if (!known) throw new Error("Couldn't reach Owncast's directory. Try again in a moment.");
        // The last list does until the directory can be had again.
        known.at = Date.now() - FRESH_MS + RETRY_MS;
        return known.streams;
      } finally {
        asking = null;
      }
    })();
  }
  return asking;
}

function item(s: Stream): OwncastItem {
  const link = `https://${s.host}/#owncast`;
  return {
    title: text(s.on && s.on.toLowerCase() !== s.name.toLowerCase() ? `${s.name}: ${s.on}` : s.name),
    thumbnail: `https://${s.host}/thumbnail.jpg`,
    duration: 0, // live: plays until someone skips
    link,
    channel: { name: `Owncast, ${s.host}`, link },
    source: 'owncast',
    mature: s.mature
  };
}

/** The live streams with every word of a search in their name, title, tags or description. */
async function search(term: string): Promise<OwncastItem[]> {
  const q = String(term || '').trim().toLowerCase().slice(0, 200);
  const words = ALL.test(q) ? [] : q.split(/\s+/).filter(Boolean);
  return [...(await directory()).values()]
    .filter(s => s.live && words.every(w => s.words.includes(w)))
    .slice(0, MAX_RESULTS)
    .map(item);
}

/** The stream a marked link is to. Rejects when its site isn't in the directory. */
async function streamOf(link: string): Promise<Stream> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'owncast' || !media.site) throw new Error("That isn't a link to an Owncast stream.");
  const s = (await directory()).get(media.site);
  if (!s) throw new Error(`${media.site} isn't in Owncast's directory, so its stream can't play here.`);
  return s;
}

/** An Owncast link as a playlist item. */
async function resolveLink(link: string): Promise<Omit<OwncastItem, 'channel' | 'source'>> {
  const { channel, source, ...rest } = item(await streamOf(link));
  return rest;
}

/** The stream at an unmarked address (its site, or its embedded player's page), or null if it isn't one of Owncast's. */
async function find(link: string): Promise<Omit<OwncastItem, 'channel' | 'source'> | null> {
  const u = MediaSources.parseUrl(link);
  if (!u || u.protocol !== 'https:' || u.port || !/^\/(embed\/video\/?)?$/.test(u.pathname)) return null;
  try {
    return await resolveLink(`https://${u.hostname}/#owncast`);
  } catch (e) {
    return null;
  }
}

/** Whether the directory marks a stream as sensitive. Rejects when it can't be looked up. */
async function isMature(link: string): Promise<boolean> {
  return (await streamOf(link)).mature;
}

/** Where the player page gets a stream, for /api/stream. Its site says whether it's on. */
async function streamFor(link: string): Promise<{ url: string; live: true; mature: boolean }> {
  const s = await streamOf(link);
  const on = await status.remember(s.host, STATUS_TTL_MS, async () => {
    const unreachable = `Couldn't reach ${s.host}. Try again in a moment.`;
    let res;
    // Through the same guard as a list's address: the directory has whatever address a site gave it.
    try {
      res = await lists().fetchPublic(`https://${s.host}/api/status`, { httpsOnly: true, headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new Error(unreachable);
    }
    const body = res.ok ? await res.json().catch(() => null) as { online?: unknown } | null : null;
    if (!body) throw new Error(unreachable);
    return body.online === true;
  });
  if (!on) throw new Error(`${s.name} isn't live right now.`);
  return { url: `https://${s.host}/hls/stream.m3u8`, live: true, mature: s.mature };
}

export = { search, resolveLink, find, isMature, streamFor };
