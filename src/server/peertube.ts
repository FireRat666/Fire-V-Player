/**
 * @fileoverview PeerTube (https://joinpeertube.org): many separate video sites that run the same
 * free software, searched together through Framasoft's Sepia Search (https://sepiasearch.org), with
 * no key. A video plays from its own site, as an HLS stream or an .mp4.
 *
 * Anyone can run a PeerTube site, so only those in PeerTube's public directory
 * (https://instances.joinpeertube.org, which Sepia Search searches) are asked for a video: a link of
 * the same shape to any other address is refused here, both as it's added and as it plays. A video
 * its site marks as sensitive (nsfw) counts as for adults.
 * @module server/peertube
 */

import MediaSources = require('../public/media-sources.js');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');
/** lists.js needs media.js, which needs this file, so it's only read when it's used. */
const lists = (): typeof import('./lists.js') => require('./lists.js');

interface PeerTubeFile {
  fileUrl?: unknown;
  resolution?: { id?: unknown } | null;
}

interface PeerTubeVideo {
  uuid?: unknown;
  shortUUID?: unknown;
  name?: unknown;
  duration?: unknown;
  isLive?: unknown;
  nsfw?: unknown;
  thumbnailPath?: unknown;
  state?: { id?: unknown } | null;
  channel?: { displayName?: unknown; host?: unknown } | null;
  account?: { displayName?: unknown; host?: unknown } | null;
  files?: Array<PeerTubeFile | null> | null;
  streamingPlaylists?: Array<{ playlistUrl?: unknown } | null> | null;
}

interface PeerTubeItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  source: 'peertube';
  mature: boolean;
}

const SEARCH = 'https://sepiasearch.org/api/v1/search/videos';
const DIRECTORY = 'https://instances.joinpeertube.org/api/v1/instances/hosts';
const HEADERS = { 'user-agent': 'karaoke-player/1.0', accept: 'application/json' };
const TIMEOUT_MS = 8000;
const SEARCH_TTL_MS = 10 * 60 * 1000;
const VIDEO_TTL_MS = 10 * 60 * 1000;
const DIRECTORY_TTL_MS = 24 * 60 * 60 * 1000;
/** The directory gives up to 1000 sites at a time, and had 1700 in 2027. */
const DIRECTORY_PAGE = 1000;
const DIRECTORY_PAGES = 10;
const MAX_RESULTS = 40;
/** The sharpest .mp4 picked, of a video that only has those (a stream's sharpness follows the connection). */
const MAX_HEIGHT = 1080;
/** A live stream that hasn't started, and one that's over (PeerTube's VideoState). */
const WAITING = 4;
const ENDED = 5;

const cache = new TtlCache<unknown>({ maxEntries: 500 });
/** Whether each video is for adults, by its link: Sepia Search says so for a whole page of them. */
const ratings = new TtlCache<boolean>({ maxEntries: 5000 });

const text = (v: unknown, max = 200): string =>
  String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const https = (v: unknown): string => (/^https:\/\/\S+$/.test(String(v || '')) ? String(v) : '');

async function fetchJson(url: string, failed: string): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(failed);
  return res.json();
}

/** The sites in PeerTube's directory. Yesterday's list is used when today's can't be had. */
let known: { at: number; hosts: Set<string> } | null = null;
let asking: Promise<Set<string>> | null = null;
function directory(): Promise<Set<string>> {
  if (known && Date.now() - known.at < DIRECTORY_TTL_MS) return Promise.resolve(known.hosts);
  if (!asking) {
    asking = (async () => {
      try {
        const hosts = new Set<string>();
        for (let page = 0; page < DIRECTORY_PAGES; page++) {
          const body = await fetchJson(`${DIRECTORY}?count=${DIRECTORY_PAGE}&start=${page * DIRECTORY_PAGE}`, 'directory') as { total?: unknown; data?: Array<{ host?: unknown } | null> };
          const found = Array.isArray(body.data) ? body.data : [];
          for (const site of found) if (site && typeof site.host === 'string') hosts.add(site.host.toLowerCase());
          if (found.length < DIRECTORY_PAGE) break;
        }
        if (!hosts.size) throw new Error('directory');
        known = { at: Date.now(), hosts };
        return hosts;
      } catch (e) {
        if (known) return known.hosts;
        throw new Error("Couldn't check that link with PeerTube's directory. Try again in a moment.");
      } finally {
        asking = null;
      }
    })();
  }
  return asking;
}

/** The site and video a link is to, when it's one of PeerTube's. */
function videoOf(link: string): { host: string; id: string } {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'peertube' || !media.site || !media.id) throw new Error("That isn't a link to a PeerTube video.");
  return { host: media.site, id: media.id };
}

/** A video as its own site describes it. */
async function lookUp(link: string): Promise<{ host: string; video: PeerTubeVideo }> {
  const { host, id } = videoOf(link);
  const video = await cache.remember(`video|${host}|${id}`, VIDEO_TTL_MS, async () => {
    if (!(await directory()).has(host)) throw new Error(`${host} isn't in PeerTube's directory, so its videos can't play here.`);
    const gone = `That video isn't on ${host}, or isn't public.`;
    const unreachable = `Couldn't reach ${host}. Try again in a moment.`;
    let res;
    // Through the same guard as a list's address: the directory has whatever address a site gave it.
    try {
      res = await lists().fetchPublic(`https://${host}/api/v1/videos/${id}`, { httpsOnly: true, headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new Error(unreachable);
    }
    if ([400, 401, 403, 404].includes(res.status)) throw new Error(gone);
    if (!res.ok) throw new Error(unreachable);
    const body = await res.json().catch(() => null) as PeerTubeVideo | null;
    if (!body || typeof body !== 'object' || !body.name) throw new Error(gone);
    return body;
  }) as PeerTubeVideo;
  return { host, video };
}

/** A video as a playlist item. `host` is the site it's on. */
function item(host: string, v: PeerTubeVideo): PeerTubeItem | null {
  const id = [v.shortUUID, v.uuid].find(x => typeof x === 'string' && x);
  const link = `https://${host}/w/${id}`;
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'peertube') return null;
  const mature = v.nsfw === true;
  ratings.set(link, mature, VIDEO_TTL_MS);
  const by = v.channel || v.account;
  const live = v.isLive === true;
  return {
    title: text(v.name) || 'PeerTube video',
    thumbnail: typeof v.thumbnailPath === 'string' && v.thumbnailPath[0] === '/' ? https(`https://${host}${v.thumbnailPath}`) : '',
    duration: !live && Number(v.duration) > 0 ? Math.round(Number(v.duration) * 1000) : 0, // a live one plays until someone skips
    link,
    channel: { name: [text(by && by.displayName, 80), host].filter(Boolean).join(', '), link },
    source: 'peertube',
    mature
  };
}

/** Searches every site in the directory, through Sepia Search. Videos marked as sensitive are left out. */
function search(term: string): Promise<PeerTubeItem[]> {
  const q = String(term || '').trim().slice(0, 200);
  return cache.remember(`search|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const body = await fetchJson(`${SEARCH}?search=${encodeURIComponent(q)}&count=${MAX_RESULTS}&nsfw=false`, "PeerTube couldn't search for that.") as { data?: PeerTubeVideo[] };
    return (Array.isArray(body.data) ? body.data : [])
      .map(v => (v && v.channel && typeof v.channel.host === 'string' ? item(v.channel.host.toLowerCase(), v) : null))
      .filter((v): v is PeerTubeItem => !!v && !v.mature);
  }) as Promise<PeerTubeItem[]>;
}

/** A PeerTube link as a playlist item. */
async function resolveLink(link: string): Promise<Omit<PeerTubeItem, 'channel' | 'source'>> {
  const { host, video } = await lookUp(link);
  const found = item(host, video);
  if (!found) throw new Error("That PeerTube video can't be played here.");
  const { channel, source, ...rest } = found;
  return rest;
}

/** Whether a video is marked as sensitive by its site. Rejects when it can't be looked up. */
async function isMature(link: string): Promise<boolean> {
  const { host, id } = videoOf(link);
  const rated = await ratings.get(`https://${host}/w/${id}`);
  return typeof rated === 'boolean' ? rated : (await lookUp(link)).video.nsfw === true;
}

/** Where the player page gets a video, for /api/stream: its HLS stream, or else its best .mp4. */
async function streamFor(link: string): Promise<{ url: string; type?: 'file'; live?: true; mature: boolean }> {
  const { video } = await lookUp(link);
  const mature = video.nsfw === true;
  const live = video.isLive === true;
  const state = Number(video.state && video.state.id);
  if (live && state === WAITING) throw new Error("This PeerTube live stream hasn't started.");
  if (live && state === ENDED) throw new Error('This PeerTube live stream is over.');
  const hls = (video.streamingPlaylists || []).map(p => https(p && p.playlistUrl)).find(Boolean);
  if (hls) return { url: hls, mature, ...(live ? { live } : {}) };
  const height = (f: PeerTubeFile | null): number => Number(f && f.resolution && f.resolution.id) || 0;
  const files = (video.files || []).filter(f => https(f && f.fileUrl)).sort((a, b) => height(b) - height(a));
  const file = files.find(f => height(f) <= MAX_HEIGHT) || files[files.length - 1];
  if (!file) throw new Error("That PeerTube video can't be played here.");
  return { url: https(file.fileUrl), type: 'file', mature };
}

export = { search, resolveLink, isMature, streamFor };
