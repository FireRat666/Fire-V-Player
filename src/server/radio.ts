/**
 * @fileoverview Internet radio: Shoutcast's station directory (its search and its stations'
 * tune-in links), Radio Browser's, SomaFM's and internet-radio.com's (its search and its station
 * pages), radio playlist files (.pls, .m3u, .xspf) and the streams they name.
 *
 * A station in the playlist keeps the link it was added by (a Shoutcast tune-in link, or the
 * playlist file's), as a station's stream address can change. The player asks for the stream
 * when it plays (/api/stream, as for Tubi). Most stations stream over plain http, which a player
 * page served over https can't load, so a station plays from its https address when it answers
 * there. One that doesn't can't play, unless the server's host turns on the relay through this
 * server (/api/radio) with RADIO_RELAY=on: it's off unless that is set, as it uses the server's
 * data transfer. Only the server's own settings can turn it on; nothing in a world or panel can.
 * It only passes on audio types, and the MPEG-TS and generic binary types some stations send
 * sound as (which could hold a picture too: what's in them isn't checked).
 *
 * Only addresses on the public internet are read or relayed (see lists.fetchPublic).
 * @module server/radio
 */

const { Readable } = require('stream') as typeof import('stream');
import httpsLib = require('https');
const { TtlCache } = require('./cache.js') as typeof import('./cache.js');
import MediaSources = require('../public/media-sources.js');
import type { Request, Response as ExpressResponse } from 'express';
import type { DetectedMedia } from '../shared/common.js';

interface PublicResponse extends Response {
  finalUrl?: string;
}

interface ListsModuleLike {
  ListError: new (message?: string) => Error;
  listSource(src: string): { kind: string } | null;
  fetchPublic(url: string, opts?: {
    signal?: AbortSignal;
    httpsOnly?: boolean;
    headers?: Record<string, string>;
  }): Promise<PublicResponse>;
}

interface ParsedPlaylistStream {
  url: string;
  title: string;
}

interface ParsedPlaylist {
  title: string;
  streams: ParsedPlaylistStream[];
  format: 'pls' | 'xspf' | 'm3u';
}

interface StationInfo {
  title: string;
  streams: string[];
  named?: boolean;
}

interface RadioPlaylistItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  refused?: boolean;
}

interface SoundProbeInfo {
  status?: number;
}

interface HttpsVersionResult {
  url: string;
  type: string;
  refused?: boolean;
}

interface RadioStreamResult {
  url: string;
  live: true;
  audio?: true;
  type?: 'mpegts';
}

interface RadioSearchItem {
  id: string;
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  description: string;
  source: 'shoutcast' | 'radiobrowser' | 'somafm' | 'internetradio';
}

interface ShoutcastRecord {
  ID?: string | number;
  Name?: unknown;
  Genre?: unknown;
  Bitrate?: unknown;
  Listeners?: unknown;
  CurrentTrack?: unknown;
}

interface RadioBrowserServerRecord {
  name?: unknown;
}

interface RadioBrowserRecord {
  stationuuid?: string;
  name?: unknown;
  url?: unknown;
  url_resolved?: unknown;
  tags?: unknown;
  countrycode?: unknown;
  bitrate?: unknown;
  favicon?: unknown;
  ssl_error?: unknown;
  clickcount?: unknown;
}

interface SomaChannelRecord {
  id?: string;
  title?: unknown;
  genre?: unknown;
  description?: unknown;
  dj?: unknown;
  listeners?: unknown;
  largeimage?: unknown;
  image?: unknown;
}

interface InternetRadioButtonInfo {
  streams: string[];
  title?: string;
  meta?: string;
}

interface NowPlayingResult {
  text: string;
  endsAt?: number;
}

interface SpoonPlayersResponse {
  data?: {
    channel?: {
      playingnow?: {
        current?: {
          metadata?: {
            artist?: unknown;
            title?: unknown;
          };
          start_time?: string;
          duration_ms?: number | string;
        };
      };
    };
  };
}

interface OndaCastResponse {
  data?: {
    name?: unknown;
    stream_url?: unknown;
  };
}

interface RbRequestOptions extends httpsLib.RequestOptions {
  autoSelectFamily?: boolean;
  autoSelectFamilyAttemptTimeout?: number;
}

/** Sound files, which a station's list may give as its stream. */
const AUDIO_FILE = /\.(mp3|m4a|aac|wav|flac|opus|ogg|oga)$/i;

const SHOUTCAST = 'https://directory.shoutcast.com';
const INTERNET_RADIO = 'https://www.internet-radio.com';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
/**
 * The relay's name to stations. A Shoutcast server sends its HTML status page, not the stream, to
 * anything that says it's a browser ("Mozilla"), at its root address.
 */
const RELAY_UA = 'FireVPlayer/1.0 (radio relay)';
const TIMEOUT_MS = 10000;
const SEARCH_TTL_MS = 10 * 60 * 1000;
/** A station's stream addresses, and whether its stream answers over https. */
const STATION_TTL_MS = 10 * 60 * 1000;
const HTTPS_TTL_MS = 60 * 60 * 1000;
/** How long a stream that sent no sound is taken at its word before it's asked again. */
const RETRY_TTL_MS = 60 * 1000;
const MAX_RESULTS = 40;
/** The biggest radio playlist file read. Real ones are a few hundred bytes. */
const MAX_PLAYLIST_BYTES = 64 * 1024;
/** Relayed streams at once, in all and per address, and the longest one relay lasts. */
const MAX_RELAYS = Number(process.env.RADIO_RELAY_MAX) > 0 ? Number(process.env.RADIO_RELAY_MAX) : 40;
const MAX_RELAYS_PER_IP = 3;
const MAX_RELAY_MS = 8 * 60 * 60 * 1000;
/** The longest one of a station's streams gets to send its first sound to the relay. */
const ATTEMPT_MS = 6000;
/** What a stream may be sent as: sound, or a type that some servers send sound as. */
const AUDIO_TYPE = /^(audio\/|application\/ogg|video\/mp2t|application\/octet-stream)/i;
/** A playlist's types, which are sent as audio/... too. */
const PLAYLIST_TYPE = /mpegurl|scpls|xspf|x-pls/i;
/** HLS's types (an .m3u8), which an HLS station's stream is sent as. */
const HLS_TYPE = /^(application|audio)\/(vnd\.apple\.mpegurl|x-mpegurl|mpegurl)$/i;
/** How a playlist (HLS, M3U, PLS, XSPF) starts, which a stream sent as binary may be instead of sound. */
const PLAYLIST_START = /^\s*(#EXTM3U|\[playlist\]|<\?xml|<playlist[\s>]|https?:\/\/)/i;
/** Whether a body's first bytes (read as latin1) are a playlist's start, a UTF-8 BOM or not. */
const startsPlaylist = (head: unknown): boolean => PLAYLIST_START.test(String(head || '').replace(/^\ufeff|^\xef\xbb\xbf/, ''));
/** What answersWithSound gives for an HLS stream (it plays with hls.js, not as sound). */
const HLS = 'application/vnd.apple.mpegurl';

const cache = new TtlCache({ maxEntries: 500 });
const relays = { total: 0, byIp: new Map<string, number>() };

// lists.js needs media.js, which needs this module, so it's read when first used.
const lists = (): ListsModuleLike => require('./lists.js') as ListsModuleLike;

const clean = (s: unknown, max = 200): string =>
  String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const decodeEntities = (s: unknown): string => String(s || '')
  .replace(/&#(\d+);/g, (m, n: string) => (Number(n) > 0 && Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
  .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => (parseInt(n, 16) > 0 && parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** A response's body, read at most `max` bytes: past that it's cancelled and this rejects. */
async function readLimited(res: Response, max: number, tooBig: string): Promise<Buffer> {
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      try { await reader.cancel(); } catch (e) {}
      throw new Error(tooBig);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Whether the relay is on: only when the server's RADIO_RELAY setting is on (off by default). */
function relayOn(): boolean {
  return /^(on|true|1|yes)$/i.test(String(process.env.RADIO_RELAY || '').trim());
}

/** A Shoutcast station's tune-in link, the link a station is kept by. */
function stationLink(id: string | number): string {
  return `${SHOUTCAST}/sbin/tunein-station.m3u?id=${id}`;
}

// ------------------------------------------------------------------ playlist files

/**
 * The streams in a radio playlist file: PLS ([playlist], File1=...), XSPF (XML, <location>) or
 * M3U (one address per line, #EXTINF titles).
 * @param {string} text
 * @returns {{title: string, streams: {url: string, title: string}[], format: 'pls'|'xspf'|'m3u'}}
 */
function parsePlaylist(text: unknown): ParsedPlaylist {
  const body = String(text || '').replace(/^\ufeff/, '');
  const isUrl = (s: string): boolean => /^https?:\/\/\S+$/i.test(s);
  if (/^\s*<\?xml|<playlist[\s>]/i.test(body) && /<location>/i.test(body)) {
    const streams: ParsedPlaylistStream[] = [];
    for (const m of body.matchAll(/<track>([\s\S]*?)<\/track>/gi)) {
      const url = decodeEntities(((/<location>([\s\S]*?)<\/location>/i.exec(m[1]) || [])[1] || '').trim());
      const title = decodeEntities(((/<title>([\s\S]*?)<\/title>/i.exec(m[1]) || [])[1] || '').trim());
      if (isUrl(url)) streams.push({ url, title: clean(title) });
    }
    // The playlist's own title is the first one outside its tracks.
    const outside = body.replace(/<trackList>[\s\S]*<\/trackList>/i, '');
    const title = decodeEntities(((/<title>([\s\S]*?)<\/title>/i.exec(outside) || [])[1] || '').trim());
    return { title: clean(title) || (streams[0] && streams[0].title) || '', streams, format: 'xspf' };
  }
  if (/^\s*\[playlist\]/i.test(body)) {
    const files: Record<string, string> = {};
    const titles: Record<string, string> = {};
    for (const raw of body.split(/\r?\n/)) {
      const m = /^\s*(File|Title)(\d+)\s*=\s*(.*?)\s*$/i.exec(raw);
      if (!m) continue;
      (m[1].toLowerCase() === 'file' ? files : titles)[m[2]] = m[3];
    }
    const streams = Object.keys(files).sort((a, b) => Number(a) - Number(b)).filter(n => isUrl(files[n]))
      .map(n => ({ url: files[n], title: clean(titles[n]) }));
    return { title: (streams[0] && streams[0].title) || '', streams, format: 'pls' };
  }
  const streams: ParsedPlaylistStream[] = [];
  let pending = '';
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const inf = /^#EXTINF:[^,]*,(.*)$/i.exec(line);
      if (inf) pending = inf[1].trim();
      continue;
    }
    if (isUrl(line)) streams.push({ url: line, title: clean(pending) });
    pending = '';
  }
  return { title: (streams[0] && streams[0].title) || '', streams, format: 'm3u' };
}

/**
 * Whether a list file's text (and the type it was sent as) is a radio station rather than a list
 * of videos: a PLS or XSPF file, or an M3U whose addresses aren't ones the player knows (a
 * station's stream has no file name, like http://host:8000/).
 */
function looksLikeRadio(text: unknown, type?: string): boolean {
  const parsed = parsePlaylist(text);
  if (!parsed.streams.length) return false;
  if (parsed.format !== 'm3u') return true;
  // Each address with a name of its own (#EXTINF) is a list of stations, each its own item; one
  // station's .m3u lists its addresses under one name, or none.
  if (new Set(parsed.streams.map(s => s.title.toLowerCase()).filter(Boolean)).size > 1) return false;
  // Links the player knows (videos, and sound files too: an .m3u of songs is a playlist, as a file
  // name alone doesn't show a stream is live) make it a list, not a station.
  if (parsed.streams.some(s => { const d = MediaSources.detect(s.url); return !!d && d.type !== 'radio'; })) return false;
  // So do lists (a Tubi category, a NASA+ series, an archive.org item...): each is read as a list.
  if (parsed.streams.some(s => { const l = lists().listSource(s.url); return !!l && l.kind !== 'file'; })) return false;
  return /mpegurl|scpls/i.test(type || '') || parsed.streams.length <= 10;
}

/**
 * What an address gives: a playlist file's streams, or the stream itself when it's sound.
 * @returns {Promise<{title: string, streams: string[]}>}
 */
async function readStation(url: string, asPlayer?: boolean): Promise<StationInfo> {
  // A Shoutcast server sends a browser its status page at its root address, so an address with no
  // playlist on it is asked again as a player (RELAY_UA), which gets the stream.
  const res = await lists().fetchPublic(url, { headers: { 'User-Agent': asPlayer ? RELAY_UA : UA, 'Accept': '*/*' } });
  const type = String(res.headers.get('content-type') || '').toLowerCase();
  const cancel = async (): Promise<void> => { try { await res.body?.cancel(); } catch (e) {} };
  if (!res.ok) {
    await cancel();
    throw new Error(res.status === 404 ? "That station doesn't exist (any more)." : `The station's site answered ${res.status}.`);
  }
  const stream = async (): Promise<StationInfo> => {
    // The stream itself: its name comes from its icy-name header.
    await cancel();
    return { title: clean(res.headers.get('icy-name'), 120), streams: [url] };
  };
  const sound = AUDIO_TYPE.test(type) && !PLAYLIST_TYPE.test(type);
  // A generic type (application/octet-stream) is sent for playlist files too: its first bytes say
  // which it is. Any other sound type is the stream (its body is cancelled before it's locked).
  if (sound && !/^application\/octet-stream/i.test(type)) return stream();
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (sound) {
    // The start may come split over chunks ("[" then "playlist]"), so 512 bytes (or the whole
    // body, if shorter) are read before deciding.
    let done = false;
    while (total < 512 && !done) {
      const next = await reader.read();
      done = next.done;
      if (next.value) { chunks.push(next.value); total += next.value.length; }
    }
    if (!startsPlaylist(Buffer.concat(chunks).toString('latin1', 0, 512))) {
      try { await reader.cancel(); } catch (e) {}
      return { title: clean(res.headers.get('icy-name'), 120), streams: [url] };
    }
    // A playlist, held to its size limit from its first bytes (one chunk can be big).
    if (total > MAX_PLAYLIST_BYTES) {
      try { await reader.cancel(); } catch (e) {}
      throw new Error("That isn't a radio station's playlist (it's too big).");
    }
    if (done) return finish();
  }
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_PLAYLIST_BYTES) {
      try { await reader.cancel(); } catch (e) {}
      throw new Error("That isn't a radio station's playlist (it's too big).");
    }
    chunks.push(value);
  }
  return finish();
  function finish(): StationInfo | Promise<StationInfo> {
    // Shoutcast's .pls and .m3u say they are ISO-8859-1; the others are UTF-8 in practice.
    const latin = /charset=iso-8859-1/i.test(type) && !/xspf/i.test(type);
    const text = Buffer.concat(chunks).toString(latin ? 'latin1' : 'utf8');
    const parsed = parsePlaylist(text);
    if (!parsed.streams.length) {
      if (!asPlayer && /text\/html/i.test(type)) return readStation(url, true);
      throw new Error("That link has no radio stream in it.");
    }
    // An .m3u whose addresses each have a name of their own is a list of them (see looksLikeRadio).
    const named = parsed.format === 'm3u' && new Set(parsed.streams.map(s => s.title.toLowerCase()).filter(Boolean)).size > 1;
    return { title: parsed.title, streams: parsed.streams.map(s => s.url).slice(0, 10), named };
  }
}

/** A radio link's address to read: the link without its #radio mark. */
function fetchAddress(link: string, media: DetectedMedia): string {
  if (media.site === 'shoutcast') return `${SHOUTCAST}/sbin/tunein-station.xspf?id=${media.id}`; // its title is UTF-8
  const u = new URL(link);
  u.hash = '';
  return u.href;
}

/** A radio link's station: its name and stream addresses, kept for a few minutes. */
function station(link: string): Promise<StationInfo> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'radio') return Promise.reject(new Error("That isn't a radio station's link."));
  const key = media.site ? `${media.site}:${media.id}` : `link:${fetchAddress(link, media)}`;
  return cache.remember(`station:${key}`, STATION_TTL_MS, async () => {
    try {
      if (media.site === 'radiobrowser') return await radioBrowserStation(media.id!);
      if (media.site === 'internetradio' && media.listed) return await readStation(media.id!);
      if (media.site === 'internetradio') return await internetRadioStation(media.id!);
      // A sound file's address marked as a station (see soundStation) is the stream itself, named
      // by its icy-name header when it answers this server and that's a name ("Spoon Acoustic
      // Rock"), not the server's own label for it ("FM_RMC_aac_segrate": the file's name then).
      if (!media.site && AUDIO_FILE.test(new URL(link).pathname)) {
        const stream = fetchAddress(link, media);
        const named = await readStation(stream).then(st => st.title, () => '');
        const title = /^[\w.-]*_[\w.-]*$/.test(named) ? '' : named;
        return { title, streams: [stream] };
      }
      // rcast.net's own stream address for the station, which sends a player on to the stream.
      if (media.site === 'rcast') return await readStation(`https://stream.rcast.net/${media.id}`);
      if (media.site === 'rmc') return await rmcStation(media.id!);
      if (media.site === 'ondacast') return await ondacastStation(media.id!);
      if (media.site === 'somafm') {
        const s = await readStation(`https://api.somafm.com/${media.id}.pls`);
        // "SomaFM: Groove Salad (#1): A nicely chilled plate of..." is each stream's title.
        return { title: s.title.replace(/\s*\(#\d+\).*$/, ''), streams: s.streams };
      }
      return await readStation(fetchAddress(link, media));
    } catch (e) {
      const msg = (e as { message?: string }).message;
      console.warn(`[RADIO] ${key}: ${msg}`);
      throw new Error(e instanceof lists().ListError || /station|radio|answered/.test(msg || '') ? msg : "Couldn't reach that radio station. Try again in a moment.");
    }
  }) as Promise<StationInfo>;
}

/** Shoutcast's titles start with its rank, "(#1 - 32959/35000) ", in its .m3u and .pls. */
const stationTitle = (t: unknown): string => clean(String(t || '').replace(/^\(#\d+\s*-\s*\d+\/\d+\)\s*/, ''), 120);

/**
 * A radio link as a playlist item (a Shoutcast tune-in link of any of its three kinds is kept as
 * its .m3u one), or null when it isn't one.
 */
async function resolveLink(link: string): Promise<RadioPlaylistItem | null> {
  const media = MediaSources.detect(link);
  if (!media || media.type !== 'radio') return null;
  const s = await station(link);
  const keep = media.site === 'shoutcast' ? stationLink(media.id!)
    : media.site === 'radiobrowser' ? `https://www.radio-browser.info/history/${media.id}`
      : media.site === 'somafm' ? `https://somafm.com/${media.id}/`
        : media.site === 'internetradio' ? (media.listed ? `${media.id}#internet-radio` : internetRadioLink(media.id!))
          : media.site === 'rcast' ? `https://www.rcast.net/dir/${media.id}`
            : media.site === 'rmc' ? `${RMC}/${media.id}/`
              : media.site === 'ondacast' ? `https://ondacast.com/station/${media.id}` : String(link).trim();
  return { title: `${stationTitle(s.title) || MediaSources.nameFromLink(keep)} (radio)`, thumbnail: '', duration: 0, link: keep };
}

/**
 * Whether a link (one the player doesn't know) is a radio station or stream, found from what it
 * sends: a radio playlist, or sound. The playlist item's link gets a #radio mark, so the player
 * knows it from then on.
 * @returns {Promise<Object|null>} A playlist item, or null.
 */
function isStationStream(url: string): boolean {
  const m = MediaSources.detect(url);
  if (!m || m.type === 'radio') return true;
  const p = MediaSources.parseUrl(m.url || url);
  return m.type === 'file' && !!p && AUDIO_FILE.test(p.pathname);
}

/**
 * A live stream at a sound file's address (a live .mp3 or .aac, like Q101's on StreamTheWorld or
 * Spoon Radio's) as a station, or null. One on plain http can't play as a file on an https page,
 * but as a station it plays from its https address, or through the relay; one on https plays as a
 * station rather than a file with a black picture. Its link gets a #radio mark.
 */
async function soundStation(link: string): Promise<RadioPlaylistItem | null> {
  const m = MediaSources.detect(link);
  const u = MediaSources.parseUrl(link);
  if (!m || m.type !== 'file' || m.url || m.archive || m.loc || m.eso || !u || !/^https?:$/.test(u.protocol) || !AUDIO_FILE.test(u.pathname)) return null;
  // Only a live stream: a recording stays a file, so it can be sought. One on http that refuses
  // this server can't be told apart, so it's taken as a station (with REFUSED_NOTE): a viewer's own
  // device may be let in where this server isn't. One on https plays as a file anyway, so it's
  // only a station when it's surely live: then it plays as one (live, with the station's card on
  // the screen instead of a black picture, and its song).
  // Marked, it has to fit the 1000 characters a link may be (/api/stream cuts it there, which would
  // cut off its mark): one that doesn't stays a file, whole.
  const marked = new URL(u.href);
  marked.hash = 'radio';
  if (marked.href.length > 1000) return null;
  const live = await isLive(u.href);
  if (!live || (live === 'refused' && u.protocol === 'https:')) return null;
  try {
    const item = await resolveLink(marked.href);
    return item && live === 'refused' ? { ...item, refused: true } : item;
  } catch (e) { return null; }
}

/**
 * Whether a sound file's address is a live stream: it answers as a station does (icy- headers),
 * or with sound of no length that can't be read in parts. One that can't be asked counts as a file.
 * 'refused' when it turned this server away (401, 403, 451), as stations streaming only to some
 * countries do.
 */
async function isLive(url: string): Promise<boolean | 'refused'> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const headers = { 'User-Agent': RELAY_UA, 'Accept': '*/*', 'Accept-Encoding': 'identity', 'Icy-MetaData': '0' };
    const res = await lists().fetchPublic(url, { signal: controller.signal, headers });
    const h = res.headers;
    try { await res.body?.cancel(); } catch (e) {}
    // A storage service's error document (S3's, Google Cloud's: XML or JSON) is a missing or
    // private file, not a station turning a country away.
    if ([401, 403, 451].includes(res.status)) return /xml|json/i.test(h.get('content-type') || '') ? false : 'refused';
    if (!res.ok) return false;
    // A length and byte ranges make it a recording that can be sought, whatever else it sends.
    if (h.get('content-length') && /bytes/i.test(h.get('accept-ranges') || '')) return false;
    if ([...h.keys()].some(k => /^icy-/i.test(k))) return true;
    // No icy- headers: sound of no length that says it can't be read in parts, and isn't (a
    // request for its first byte doesn't get just that byte).
    const type = String(h.get('content-type') || '');
    if (!AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type) || h.get('content-length') || /bytes/i.test(h.get('accept-ranges') || '')) return false;
    const probe = await lists().fetchPublic(url, { signal: controller.signal, headers: { ...headers, Range: 'bytes=0-0' } });
    try { await probe.body?.cancel(); } catch (e) {}
    // Live only if it's still sound, whole (200): a part (206) is a file, and anything else can't tell.
    const probeType = String(probe.headers.get('content-type') || '');
    return probe.status === 200 && AUDIO_TYPE.test(probeType) && !PLAYLIST_TYPE.test(probeType);
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function sniff(link: string): Promise<RadioPlaylistItem | null> {
  const u = MediaSources.parseUrl(link);
  if (!u || MediaSources.detect(link)) return null;
  u.hash = 'radio';
  try {
    // A list of videos (an .m3u of video links) isn't a station. Its streams may be the station's
    // own addresses (unknown links), radio links, or sound files (a live .mp3 stream). HLS (.m3u8)
    // and MPEG-TS (.ts) streams can carry video, and play as those links themselves, so a list of
    // them isn't one either.
    const s = await station(u.href);
    if (s.named || !s.streams.every(isStationStream)) return null;
    // A playlist naming sound files (not the address itself sending sound) is a station only if
    // they're live: an .m3u of recordings is a list of them (see looksLikeRadio).
    const addr = fetchAddress(u.href, MediaSources.detect(u.href)!);
    const files = s.streams.filter(x => x !== addr && (MediaSources.detect(x) || ({} as DetectedMedia)).type === 'file');
    if (files.length && !(await Promise.all(files.map(isLive))).every(Boolean)) return null;
    return await resolveLink(u.href);
  } catch (e) {
    return null;
  }
}

/**
 * The type a stream answers at `url` with, to a browser (or to `ua`, such as the relay's), when it's sound ('' when it answers with
 * something else), or HLS when it's an HLS stream (by its type and its first lines, whatever its
 * address: a station's may have no .m3u8). A PLS, XSPF or plain .m3u list isn't either. It throws
 * when the station can't be reached at all, which isn't kept.
 */
async function answersWithSound(
  url: string,
  ua = UA,
  httpsOnly = /^https:/i.test(url),
  info: SoundProbeInfo = {}
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    // The https probe (for playing it directly) must stay on https: one redirected to http
    // couldn't play there either. The relay's may go where the relay would (see relayType).
    const res = await lists().fetchPublic(url, { signal: controller.signal, httpsOnly, headers: { 'User-Agent': ua, 'Accept': '*/*', 'Accept-Encoding': 'identity' } });
    info.status = res.status;
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    // An .m3u8 address is read as one whatever its type (some servers send text/plain).
    // So is a generic binary type, which an HLS playlist with no .m3u8 may be sent as too.
    const generic = type === 'application/octet-stream';
    // An address that redirects to an .m3u8 counts as one too.
    const m3u8 = [url, res.finalUrl || url].some(u => /\.m3u8($|\?)/i.test(u));
    if (res.ok && (HLS_TYPE.test(type) || m3u8 || generic)) {
      // An HLS playlist has #EXT-X- tags; a radio .m3u (the same types) doesn't.
      let head = '';
      try {
        const reader = res.body!.getReader();
        while (head.length < 2048) {
          const { done, value } = await reader.read();
          if (done) break;
          head += Buffer.from(value).toString('latin1');
        }
        try { await reader.cancel(); } catch (e) {}
      } catch (e) {}
      controller.abort();
      if (/^\s*#EXTM3U[\s\S]*#EXT-X-/.test(head)) return HLS;
      // Sent as binary with nothing in time: can't tell, so asked again (it isn't kept).
      if (generic && !head) throw new Error('The stream sent nothing in time.');
      // Sent as binary and not a playlist of any kind: the sound itself.
      return generic && !startsPlaylist(head) ? type : '';
    }
    if (!(res.ok && AUDIO_TYPE.test(type) && !PLAYLIST_TYPE.test(type))) {
      controller.abort();
      try { await res.body?.cancel(); } catch (e) {}
      return '';
    }
    // Sound only if some comes (within the same 5 s): one that answers and sends nothing may be a
    // passing failure, so it throws (not kept) and the next address gets its turn.
    let got = false;
    try {
      const reader = res.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length) { got = true; break; }
      }
      try { await reader.cancel(); } catch (e) {}
    } catch (e) {}
    controller.abort();
    if (!got) throw new Error('The stream sent no sound.');
    return type;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The https address a browser can play a stream at, and the type it's sent as, if the station
 * answers over https, or null. A Shoutcast server's root address gives a browser its status page,
 * but "/;" gives the stream. An https stream found is kept for HTTPS_TTL_MS, none found for
 * RETRY_TTL_MS; when the station couldn't be reached over https at all, it's asked again next time.
 */
async function httpsVersion(url: string, onUnreachable?: (err: unknown) => void): Promise<HttpsVersionResult | null> {
  const key = `https:${url}`;
  try {
    // No https stream found by a fresh check may be a passing failure (a 503): kept a minute, not
    // an hour, as for relayType.
    let fresh = false;
    const found = await cache.remember(key, HTTPS_TTL_MS, async () => {
      fresh = true;
      const u = new URL(url);
      u.protocol = 'https:';
      if (u.port === '80') u.port = '';
      const tries = [u.href];
      if (u.pathname === '/' && !u.search) tries.push(`${u.origin}/;`);
      let unreachable: unknown = null;
      let refused: string | null = null;
      for (const t of tries) {
        try {
          const info: SoundProbeInfo = {};
          const type = await answersWithSound(t, UA, undefined, info);
          if (type) return { url: t, type };
          if (!refused && info.status !== undefined && [401, 403, 451].includes(info.status)) refused = t;
        } catch (e) {
          unreachable = e;
        }
      }
      // It refused this server (many stations only stream to their own country), but it's there
      // over https: the viewer's own device may be let in (see streamFor).
      if (refused) return { url: refused, type: '', refused: true };
      if (unreachable) throw unreachable; // not kept (see TtlCache.remember)
      return null;
    }) as HttpsVersionResult | null;
    if (!found && fresh) cache.set(key, null, RETRY_TTL_MS);
    return found;
  } catch (e) {
    // Couldn't tell (a timeout, a connection that failed): not the same as "no https stream".
    if (onUnreachable) onUnreachable(e);
    return null;
  }
}

/**
 * The stream to play for a radio link: the station's own https address, or the relay's.
 * @param {string} link
 * @returns {Promise<{url: string, live: true, audio?: true, type?: 'mpegts'}>} An MPEG-TS stream
 *   (video/mp2t) is played by mpegts.js (type 'mpegts'); sound by the browser itself (audio).
 */
async function streamFor(link: string): Promise<RadioStreamResult> {
  const s = await station(link);
  let unsure = false; // some stream's https check couldn't be finished
  let refused: string | null = null; // an https address that refused this server
  for (const url of s.streams.slice(0, 3)) {
    // A station that streams HLS (some on Radio Browser) plays as an HLS stream, over https only:
    // one on http plays from its https address when it has one there, and not at all otherwise
    // (the relay passes on sound, not a playlist and its pieces).
    // An https one is checked first: it has to answer there, and not by sending the player to http.
    const m3u8 = /\.m3u8($|\?)/i.test(url);
    // A station on a port of its own (http://host:8000/) never speaks https there, so a failed
    // check of that port says "no https", not "try again".
    const ownPort = /^http:/i.test(url) && !!new URL(url).port;
    const https = await httpsVersion(url, () => { if (!ownPort) unsure = true; });
    // Refused to this server: tried last, by the viewer's own device.
    if (https && https.refused) { refused = refused || https.url; continue; }
    if (m3u8 && /^https:/i.test(url)) {
      if (https) return { url: https.url, live: true };
      continue;
    }
    if (https && https.type === HLS) return { url: https.url, live: true };
    if (m3u8) continue;
    if (https) return /^video\/mp2t$/i.test(https.type) ? { url: https.url, live: true, type: 'mpegts' } : { url: https.url, live: true, audio: true };
  }
  // A live sound file on https (see soundStation) played from its address as a file before: when its
  // check couldn't be finished (a timeout), it still does. One on http still needs https or the relay.
  const media = MediaSources.detect(link);
  if (unsure && !refused && media && !media.site && AUDIO_FILE.test(new URL(link).pathname) && /^https:/i.test(s.streams[0] || '')) {
    return { url: s.streams[0], live: true, audio: true };
  }
  // An https address that refused this server, for the viewer's own device to try: after the
  // relay, which is known to work when it's on and the station answers it.
  const guess = (): RadioStreamResult => (/\.m3u8($|\?)/i.test(refused!) ? { url: refused!, live: true } : { url: refused!, live: true, audio: true });
  if (refused && !relayOn()) return guess();
  if (!relayOn() && unsure) throw new Error("Couldn't reach that station over https just now. Try again in a moment.");
  if (!relayOn()) throw new Error("This station only streams over http, which can't play here (only https streams can). Try another station.");
  // The relay sends the stream as the station does: an MPEG-TS one is played by mpegts.js. The
  // player is told the kind of the first stream that answers with sound, and the relay sends only
  // streams of that kind, starting with that one (see relay).
  // Only sound the relay passes on (not an HLS playlist): with none, it can't play.
  let first = -1, type = '';
  for (let i = 0; i < Math.min(3, s.streams.length); i++) {
    const t = await relayType(s.streams[i]);
    if (t && t !== HLS && AUDIO_TYPE.test(t) && !PLAYLIST_TYPE.test(t)) { first = i; type = t; break; }
  }
  if (first < 0 && refused) return guess();
  if (first < 0) throw new Error("This station's stream couldn't be reached as sound, so it can't play here. Try another station.");
  const ts = /^video\/mp2t$/i.test(type);
  // The stream picked goes by its address, not its place in the list, which may change by the time
  // the relay reads the station again.
  const relayed: RadioStreamResult = { url: `/api/radio?link=${encodeURIComponent(link)}&u=${encodeURIComponent(s.streams[first])}&kind=${ts ? 'ts' : 'audio'}`, live: true };
  return ts ? { ...relayed, type: 'mpegts' } : { ...relayed, audio: true };
}

/**
 * The type a station's http stream is sent to the relay as ('' if unknown), kept as long as the
 * https check. Asked as the relay asks (RELAY_UA): a Shoutcast server sends a browser its status
 * page at its root address, and the relay its stream.
 */
async function relayType(url: string): Promise<string> {
  const key = `relaytype:${url}`;
  try {
    // As the relay fetches (it follows redirects to http too). No sound from a fresh check may be
    // a passing failure (a 503): it's asked again in a minute, not an hour. Reading that answer
    // back doesn't put the next check off.
    let fresh = false;
    const type = await cache.remember(key, HTTPS_TTL_MS, () => { fresh = true; return answersWithSound(url, RELAY_UA, false); }) as string;
    if (!type && fresh) cache.set(key, '', RETRY_TTL_MS);
    return type;
  } catch (e) {
    return '';
  }
}

/**
 * Sends a station's stream on to the player page (GET /api/radio?link=<radio link>). Only a
 * radio link that `allowed(link)` says yes to (one in a room's playlist) is taken, and its stream
 * comes from the station's own playlist, so this relays those stations only, not any address.
 */
async function relay(req: Request, res: ExpressResponse, allowed: (link: string) => boolean): Promise<void> {
  const link = String(req.query.link || '');
  const ip = String(req.ip || '');
  // Not cut short (that could drop its #radio mark): the playlist's links are no longer than this.
  if (link.length > 1000) { res.status(422).json({ error: 'That link is too long.' }); return; }
  if (!relayOn()) { res.status(403).json({ error: 'The radio relay is turned off on this server.' }); return; }
  if (!allowed(link)) { res.status(403).json({ error: 'Only stations in a playlist here are relayed.' }); return; }
  if (relays.total >= MAX_RELAYS || (relays.byIp.get(ip) || 0) >= MAX_RELAYS_PER_IP) {
    res.status(429).json({ error: 'Too many radio streams at once. Try again in a moment.' });
    return;
  }
  // The slot is taken before the station is looked up, so requests waiting on the same lookup
  // see it and are held to the limits too.
  relays.total++;
  relays.byIp.set(ip, (relays.byIp.get(ip) || 0) + 1);
  const controller = new AbortController();
  let released = false;
  let longest: ReturnType<typeof setTimeout> | undefined;
  const release = (): void => {
    if (released) return;
    released = true;
    controller.abort();
    clearTimeout(longest);
    relays.total--;
    const n = (relays.byIp.get(ip) || 1) - 1;
    if (n > 0) relays.byIp.set(ip, n); else relays.byIp.delete(ip);
  };
  // The reply's close is the viewer leaving (or the reply ending).
  res.on('close', release);
  let s: StationInfo;
  try {
    s = await station(link);
  } catch (e) {
    release();
    if (!res.headersSent && !res.destroyed) res.status(422).json({ error: (e as { message?: string }).message });
    return;
  }
  if (released || res.destroyed) { release(); return; }
  // At the limit the viewer's reply is closed too: a paused pipe wouldn't notice the upstream stop.
  longest = setTimeout(() => { release(); res.destroy(); }, MAX_RELAY_MS);
  let lastError = 'The station sent no sound.';
  // The stream streamFor picked first, then the others, as long as they're the kind the player
  // was told (MPEG-TS or plain sound), which it was set up to play. Each gets up to ATTEMPT_MS (and
  // all of them TIMEOUT_MS) to send its first sound; only then does the viewer's reply start, so
  // one that answers and sends nothing gives way to the next.
  const streams = s.streams.slice(0, 3);
  // The stream streamFor picked (u), which must still be one of the station's; an older address
  // that gives its place (s) is taken as it was.
  const picked = typeof req.query.u === 'string' ? req.query.u : null;
  if (picked !== null && !streams.includes(picked)) {
    release();
    if (!res.headersSent) res.status(409).json({ error: "The station's streams changed. Play it again." });
    return;
  }
  const from = picked !== null ? streams.indexOf(picked) : Math.max(0, Math.min(streams.length - 1, parseInt(String(req.query.s || ''), 10) || 0));
  const kind = req.query.kind === 'ts' || req.query.kind === 'audio' ? req.query.kind : '';
  const startBy = Date.now() + TIMEOUT_MS;
  for (const url of [streams[from], ...streams.filter((u, i) => i !== from)].filter(Boolean)) {
    if (released) return;
    const left = startBy - Date.now();
    if (left <= 0) { lastError = "The station didn't answer."; break; }
    const attempt = new AbortController();
    const stop = (): void => attempt.abort();
    controller.signal.addEventListener('abort', stop);
    const timer = setTimeout(stop, Math.min(left, ATTEMPT_MS));
    let started = false;
    try {
      const upstream = await lists().fetchPublic(url, { signal: attempt.signal, headers: { 'User-Agent': RELAY_UA, 'Accept': '*/*', 'Accept-Encoding': 'identity' } });
      const type = String(upstream.headers.get('content-type') || '');
      const wrongKind = kind && (/^video\/mp2t/i.test(type) ? 'ts' : 'audio') !== kind;
      if (!upstream.ok || !AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type) || wrongKind) {
        lastError = !upstream.ok ? `The station answered ${upstream.status}.` : wrongKind ? "The station's stream isn't the kind it was a moment ago." : "The station's stream isn't sound.";
        try { await upstream.body?.cancel(); } catch (e) {}
        continue;
      }
      const reader = upstream.body!.getReader();
      // Its first sound. Sent as binary, 512 bytes (or all of it, if shorter) are read first, as a
      // playlist's start may come split over chunks; all of it is passed on.
      const generic = /^application\/octet-stream/i.test(type);
      const got: Buffer[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length) { got.push(Buffer.from(value)); size += value.length; }
        if (size && (!generic || size >= 512)) break;
      }
      const first = size ? Buffer.concat(got) : null;
      if (!first) { lastError = 'The station sent no sound.'; continue; }
      // Sent as binary, but a playlist (an HLS one, say), not sound: not passed on.
      if (generic && startsPlaylist(first.toString('latin1', 0, 512))) {
        lastError = "The station's stream isn't sound.";
        try { await reader.cancel(); } catch (e) {}
        continue;
      }
      if (released || res.destroyed) { try { await reader.cancel(); } catch (e) {} return; }
      started = true;
      clearTimeout(timer);
      // AAC+ is sent as audio/aacp, which browsers don't all take: it's AAC to them.
      const sent = type.split(';')[0].trim().replace(/^audio\/aacp$/i, 'audio/aac');
      res.status(200).set({ 'Content-Type': sent, 'Cache-Control': 'no-store' });
      async function* sound(): AsyncGenerator<Buffer, void, unknown> {
        try {
          yield first!;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) return;
            if (value && value.length) yield Buffer.from(value);
          }
        } finally {
          reader.cancel().catch(() => {});
        }
      }
      const body = Readable.from(sound());
      body.on('error', () => { release(); res.destroy(); });
      body.on('end', () => { release(); res.end(); });
      body.pipe(res);
      return;
    } catch (e) {
      const err = e as { name?: string; message?: string } | null;
      lastError = err && err.name === 'AbortError' ? "The station didn't answer." : (err && err.message) || "Couldn't reach the station.";
    } finally {
      if (!started) { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); }
    }
  }
  release();
  if (!res.headersSent) res.status(502).json({ error: lastError });
}

// ------------------------------------------------------------------ Shoutcast

/** A station from Shoutcast's search as a search result. */
function shoutcastItem(st: ShoutcastRecord): RadioSearchItem {
  const bits = [clean(st.Genre, 40), st.Bitrate ? `${st.Bitrate} kbps` : '', st.Listeners ? `${st.Listeners} listening` : ''].filter(Boolean);
  return {
    id: String(st.ID),
    title: `${clean(st.Name, 120) || 'Radio station'} (radio)`,
    thumbnail: '',
    duration: 0,
    link: stationLink(st.ID!),
    channel: { name: bits.length ? `Shoutcast: ${bits.join(', ')}` : 'Shoutcast', link: '' },
    description: clean(st.CurrentTrack, 200),
    source: 'shoutcast'
  };
}

/** Searches Shoutcast's directory (station names, genres and what they're playing). */
function searchShoutcast(term: unknown): Promise<RadioSearchItem[]> {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  return cache.remember(`search:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const res = await fetch(`${SHOUTCAST}/Search/UpdateSearch`, {
      method: 'POST',
      headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' },
      body: new URLSearchParams({ query: q }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = await res.json();
    return (Array.isArray(list) ? list as ShoutcastRecord[] : [])
      .filter(st => st && /^\d{1,12}$/.test(String(st.ID)))
      .slice(0, MAX_RESULTS).map(shoutcastItem);
  }) as Promise<RadioSearchItem[]>;
}

// ------------------------------------------------------------------ Radio Browser

/** Radio Browser asks its users to say who they are. */
const RB_UA = 'FireVPlayer/1.0';
/** Its API servers, looked up from all.api.radio-browser.info (these if that fails). */
const RB_FALLBACK = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];

/**
 * JSON from a Radio Browser server. Its servers have IPv6 addresses that some hosts can't reach,
 * and fetch() waits on those, so this tries IPv6 and IPv4 side by side (autoSelectFamily).
 */
function rbJson(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // The whole answer within TIMEOUT_MS (the socket's own timeout is only for a quiet spell), so a
    // slow server gives way to the next one.
    const deadline = setTimeout(() => req.destroy(new Error('Timed out')), TIMEOUT_MS);
    const done = <T>(fn: (v: T) => void) => (v: T): void => { clearTimeout(deadline); fn(v); };
    const ok = done(resolve);
    const fail = done(reject);
    const opts: RbRequestOptions = {
      headers: { 'user-agent': RB_UA, accept: 'application/json' },
      autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 500, timeout: TIMEOUT_MS
    };
    const req = httpsLib.get(url, opts, res => {
      if (res.statusCode !== 200) { res.resume(); fail(new Error(`HTTP ${res.statusCode}`)); return; }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (c: Buffer) => {
        total += c.length;
        if (total > 4 * 1024 * 1024) { req.destroy(new Error('Too big')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { fail(e); }
      });
      res.on('error', fail);
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', fail);
  });
}

function radioBrowserServers(): Promise<string[]> {
  return cache.remember('rb:servers', 24 * 60 * 60 * 1000, async () => {
    try {
      const raw = await rbJson('https://all.api.radio-browser.info/json/servers') as RadioBrowserServerRecord[];
      const list = raw.map(x => String(x && x.name || '')).filter(n => /^[a-z0-9.-]+\.api\.radio-browser\.info$/.test(n));
      const unique = [...new Set(list)];
      return unique.length ? unique : RB_FALLBACK;
    } catch (e) {
      return RB_FALLBACK;
    }
  }) as Promise<string[]>;
}

/** A Radio Browser API answer (path like "stations/search?..."), from the first server that answers. */
async function radioBrowserApi(path: string): Promise<unknown> {
  let lastError: unknown;
  for (const host of (await radioBrowserServers()).slice(0, 3)) {
    try {
      return await rbJson(`https://${host}/json/${path}`);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error("Couldn't reach Radio Browser.");
}

async function radioBrowserStation(id: string): Promise<StationInfo> {
  const list = await radioBrowserApi(`stations/byuuid/${id}`);
  const st = Array.isArray(list) ? (list[0] as RadioBrowserRecord | undefined) : undefined;
  if (!st) throw new Error("That Radio Browser station doesn't exist (any more).");
  const streams = [st.url_resolved, st.url].map(u => String(u || '')).filter(u => /^https?:\/\//i.test(u));
  if (!streams.length) throw new Error('That Radio Browser station has no stream.');
  return { title: clean(st.name, 120), streams: [...new Set(streams)] };
}

function radioBrowserItem(st: RadioBrowserRecord): RadioSearchItem {
  const tags = String(st.tags || '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 3).join(', ');
  const bits = [tags, st.countrycode, Number(st.bitrate) > 0 ? `${st.bitrate} kbps` : ''].filter(Boolean);
  const icon = String(st.favicon || '');
  return {
    id: String(st.stationuuid),
    title: `${clean(st.name, 120) || 'Radio station'} (radio)`,
    thumbnail: /^https:\/\//i.test(icon) ? icon : '',
    duration: 0,
    link: `https://www.radio-browser.info/history/${st.stationuuid}`,
    channel: { name: bits.length ? `Radio Browser: ${clean(bits.join(', '), 120)}` : 'Radio Browser', link: '' },
    description: '',
    source: 'radiobrowser'
  };
}

/**
 * Searches Radio Browser's stations by name and by tag (genre), most listened to first. With the
 * relay off (the default), only stations that stream over https are asked for, as no other can play.
 */
function searchRadioBrowser(term: unknown): Promise<RadioSearchItem[]> {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  const https = relayOn() ? '' : '&is_https=true';
  return cache.remember(`rb:search:${https}:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const common = `limit=${MAX_RESULTS}&hidebroken=true&order=clickcount&reverse=true${https}`;
    const [byName, byTag] = await Promise.all([
      radioBrowserApi(`stations/search?name=${encodeURIComponent(q)}&${common}`),
      radioBrowserApi(`stations/search?tag=${encodeURIComponent(q.toLowerCase())}&${common}`).catch(() => [])
    ]);
    const seen = new Map<string, RadioBrowserRecord>();
    for (const st of [...(Array.isArray(byName) ? byName as RadioBrowserRecord[] : []), ...(Array.isArray(byTag) ? byTag as RadioBrowserRecord[] : [])]) {
      if (!st || !/^[0-9a-f-]{36}$/i.test(String(st.stationuuid)) || seen.has(st.stationuuid!)) continue;
      if (Number(st.ssl_error) && !relayOn()) continue; // its https certificate is broken
      seen.set(st.stationuuid!, st);
    }
    return [...seen.values()].sort((a, b) => (Number(b.clickcount) || 0) - (Number(a.clickcount) || 0))
      .slice(0, MAX_RESULTS).map(radioBrowserItem);
  }) as Promise<RadioSearchItem[]>;
}

// ------------------------------------------------------------------ SomaFM

/** SomaFM's channels (about 50), kept for ten minutes. */
function somaChannels(): Promise<SomaChannelRecord[]> {
  return cache.remember('soma:channels', SEARCH_TTL_MS, async () => {
    const res = await fetch('https://api.somafm.com/channels.json', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { channels?: SomaChannelRecord[] } | null;
    const list = (body || {}).channels;
    return (Array.isArray(list) ? list : []).filter(c => c && /^[a-z0-9]{2,40}$/.test(String(c.id)));
  }) as Promise<SomaChannelRecord[]>;
}

function somaItem(c: SomaChannelRecord): RadioSearchItem {
  const listeners = Number(c.listeners) || 0;
  const bits = [clean(c.genre, 60).replace(/\|/g, ', '), listeners ? `${listeners} listening` : ''].filter(Boolean);
  return {
    id: String(c.id),
    title: `SomaFM: ${clean(c.title, 100)} (radio)`,
    thumbnail: String(c.largeimage || c.image || ''),
    duration: 0,
    link: `https://somafm.com/${c.id}/`,
    channel: { name: bits.length ? `SomaFM: ${bits.join(', ')}` : 'SomaFM', link: '' },
    description: clean(c.description, 200),
    source: 'somafm'
  };
}

/**
 * Searches SomaFM's channels by name, genre, description and DJ, most listened to first. "somafm"
 * (or "soma") lists them all.
 */
async function searchSomaFM(term: unknown): Promise<RadioSearchItem[]> {
  const words = clean(term, 100).toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = await somaChannels();
  const everything = words.every(w => /^(soma|somafm|all|\*)$/.test(w));
  const text = (c: SomaChannelRecord): string => [c.title, c.genre, c.description, c.dj, c.id].map(x => String(x || '').toLowerCase()).join(' ');
  return all.filter(c => everything || words.every(w => text(c).includes(w)))
    .sort((a, b) => (Number(b.listeners) || 0) - (Number(a.listeners) || 0))
    .slice(0, 100).map(somaItem); // all of them: SomaFM has about 50
}

// ------------------------------------------------------------------ internet-radio.com

/** An internet-radio.com station's page, the link its stations are kept by. */
const internetRadioLink = (id: string): string => `${INTERNET_RADIO}/station/${id}/`;

/** A page of internet-radio.com, as text (its pages are about 100 KB). */
async function internetRadioPage(url: string): Promise<{ url: string; text: string }> {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error("That internet-radio.com station doesn't exist (any more).");
  }
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error(`internet-radio.com answered ${res.status}.`);
  }
  const text = (await readLimited(res, 2 * 1024 * 1024, "internet-radio.com's page is too big.")).toString('utf8');
  return { url: res.url || url, text };
}

/**
 * What a station's Play button on internet-radio.com plays: its stream (often internet-radio.com's
 * own https proxy of it) and the station's own address, its name and what it's playing.
 */
function internetRadioButton(html: string): InternetRadioButtonInfo {
  const attr = (name: string): string => decodeEntities(((new RegExp(`\\b${name}="([^"]*)"`)).exec(html) || [])[1] || '').trim();
  const streams = [...new Set([attr('data-stream-url'), attr('data-fallback-url')].filter(u => /^https?:\/\/\S+$/i.test(u)))];
  return { streams, title: clean(attr('data-title'), 120), meta: clean(attr('data-meta'), 200) };
}

/** A station's name and streams, from its page (the Play button at its top). */
async function internetRadioStation(id: string): Promise<StationInfo> {
  const { text } = await internetRadioPage(internetRadioLink(id));
  // The page's top band is the station; the stations under "You might also like" aren't.
  const start = text.indexOf('class="station-band"');
  const end = start < 0 ? -1 : text.indexOf('</section>', start);
  const band = start < 0 ? '' : text.slice(start, end < 0 ? undefined : end);
  const button = /<button\b[^>]*data-stream-url="[^>]*>/i.exec(band);
  const st: InternetRadioButtonInfo = button ? internetRadioButton(button[0]) : { streams: [] };
  if (!st.streams.length) throw new Error('That internet-radio.com station has no stream.');
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(band);
  return { title: st.title || clean(decodeEntities(h1 ? h1[1].replace(/<[^>]*>/g, ' ') : ''), 120), streams: st.streams };
}

/**
 * A station row of internet-radio.com's search or genre pages as a search result, or null. A
 * station it hosts has a page there, which it's kept by; one it only lists has none, so it's kept
 * by its stream's address, marked #internet-radio.
 */
function internetRadioItem(row: string): RadioSearchItem | null {
  const slug = /href="\/station\/([a-z0-9][a-z0-9._-]{0,79})\/"/i.exec(row);
  const button = /<button\b[^>]*data-stream-url="[^>]*>/i.exec(row);
  if (!button) return null;
  const st = internetRadioButton(button[0]);
  if (!slug && !st.streams.length) return null;
  const link = slug ? internetRadioLink(slug[1].toLowerCase()) : `${st.streams[0].replace(/#.*$/, '')}#internet-radio`;
  const id = slug ? slug[1].toLowerCase() : link;
  const text = (s: unknown): string => clean(decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')), 200);
  const genres = /Genres:([\s\S]*?)<\/div>/i.exec(row);
  const listeners = /([\d,]+)\s+listeners?\b/i.exec(row);
  const kbps = /(\d+)\s*kbps/i.exec(row);
  const bits = [genres ? text(genres[1]).split(/\s+/).slice(0, 3).join(', ') : '', kbps ? `${kbps[1]} kbps` : '',
    listeners ? `${listeners[1]} listening` : ''].filter(Boolean);
  const name = st.title || text((/<strong>([\s\S]*?)<\/strong>/i.exec(row) || [])[1]) || 'Radio station';
  const item: RadioSearchItem = {
    id,
    title: `${clean(name, 120)} (radio)`,
    thumbnail: '',
    duration: 0,
    link,
    channel: { name: bits.length ? `internet-radio.com: ${bits.join(', ')}` : 'internet-radio.com', link: '' },
    description: st.meta || '',
    source: 'internetradio'
  };
  return item;
}

/**
 * Searches internet-radio.com's stations (names, genres and what they're playing), as its own
 * search does. A genre's name (jazz) goes to that genre's page, which is asked for 50 stations.
 */
function searchInternetRadio(term: unknown): Promise<RadioSearchItem[]> {
  const q = clean(term, 100);
  // Its search takes 3 letters or more.
  if (q.length < 3) return Promise.resolve([]);
  return cache.remember(`ir:search:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    let page = await internetRadioPage(`${INTERNET_RADIO}/search/?radio=${encodeURIComponent(q)}&size=50`);
    const genre = /^https:\/\/www\.internet-radio\.com\/stations\/[^/?#]+\/$/i.test(page.url);
    if (genre) page = await internetRadioPage(`${page.url}?size=50`);
    const seen = new Set<string>();
    const items: RadioSearchItem[] = [];
    for (const row of page.text.split(/<tr\b[^>]*class="station-row/i).slice(1)) {
      const item = internetRadioItem(row.split(/<\/tr>/i)[0]);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return items.slice(0, 50);
  }) as Promise<RadioSearchItem[]>;
}

// ------------------------------------------------------------------ now playing

/** How long a station's song is kept, so every room and viewer playing it shares one read. */
const NOW_PLAYING_TTL_MS = 12 * 1000;
/** How long a station whose stream has no song titles (no icy-metaint) is taken at its word. */
const NO_SONG_TTL_MS = 5 * 60 * 1000;
/** The longest one read of a stream's song title takes, and the most sound read before it. */
const NOW_PLAYING_TIMEOUT_MS = 10000;
const MAX_METAINT = 128 * 1024;

/** How far a dated StreamTitle's start may be from now and still be the song playing (time zones and clock differences). */
const SONG_DATE_SLACK_MS = 3 * 60 * 60 * 1000;

/**
 * The song title a StreamTitle gives, tidied: Radio Monte Carlo's (and others on the same
 * software) is "a~b~album~year~isrc~seconds~start~...", whose first two are the song and its
 * artist, in either order. null when that start is hours or days from now: its web radios' servers
 * (and rcast.net's copies of them) send the title they had when they started, and never a new one.
 */
function songText(raw: unknown): string | null {
  // The whole record (an ICY block is at most 4080 bytes), so its date is read before it's cut short.
  let t = clean(raw, 4080);
  if (/~/.test(t)) {
    const f = t.split('~').map(x => x.trim());
    const start = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(f[6] || '') ? Date.parse(`${f[6]}Z`) : NaN;
    const secs = Number(f[5]) || 0;
    if (Number.isFinite(start) && (start > Date.now() + SONG_DATE_SLACK_MS || start + secs * 1000 < Date.now() - SONG_DATE_SLACK_MS)) return null;
    t = f.slice(0, 2).filter(Boolean).map(x => x.slice(0, 150)).join(' - '); // the title and artist fields only
  }
  // Placeholders some stations send between songs.
  if (/^(-|unknown|n\/a|null|undefined|\s)*$/i.test(t)) return '';
  return t.slice(0, 160);
}

/**
 * The song a stream is playing, from its ICY metadata (Shoutcast and Icecast servers send it in
 * the stream every icy-metaint bytes when asked with Icy-MetaData: 1): '' when it sends none just
 * now, null when it has none at all (no icy-metaint) or only one that's out of date (see songText). Reads at most one block of sound and one of
 * metadata, then hangs up.
 */
async function icySong(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOW_PLAYING_TIMEOUT_MS);
  try {
    const res = await lists().fetchPublic(url, { signal: controller.signal,
      headers: { 'User-Agent': RELAY_UA, 'Accept': '*/*', 'Accept-Encoding': 'identity', 'Icy-MetaData': '1' } });
    const metaint = Number(res.headers.get('icy-metaint'));
    const type = String(res.headers.get('content-type') || '');
    if (!res.ok || !(metaint > 0) || metaint > MAX_METAINT || !AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type)) {
      try { await res.body?.cancel(); } catch (e) {}
      // One that turned this server away says nothing about the station's other streams.
      if (!res.ok) throw new Error(`The stream answered ${res.status}.`);
      return null;
    }
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      // The sound before the first metadata block, its length byte and the block (at most 255 * 16 bytes).
      for (;;) {
        const head = total > metaint ? Buffer.concat(chunks) : null;
        if (head && total >= metaint + 1 + head[metaint] * 16) break;
        if (total > metaint + 1 + 255 * 16) break;
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
      }
    } finally {
      try { await reader.cancel(); } catch (e) {}
    }
    const buf = Buffer.concat(chunks);
    // A stream that ended before its whole block came is a failed read (another stream is tried),
    // not a title cut short.
    if (buf.length <= metaint || buf.length < metaint + 1 + buf[metaint] * 16) throw new Error('The stream ended before its song title.');
    const block = buf.subarray(metaint + 1, metaint + 1 + buf[metaint] * 16);
    let text = block.toString('utf8');
    // Not UTF-8: older servers send ISO-8859-1.
    if (text.includes('\ufffd')) text = block.toString('latin1');
    const m = /StreamTitle='([\s\S]*?)';/.exec(text) || /StreamTitle='([^\u0000]*)/.exec(text);
    return m ? songText(m[1]) : '';
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

/**
 * Spoon Radio's channels: their streams' hosts (spoonradio<name>.ice.infomaniak.ch, -hd and -sd)
 * and the ids its site asks its now-playing data by (fetchPlayers.php, as its own players do).
 */
const SPOON_PLAYERS: Record<string, string> = {
  acousticrock: '5fc8fa038291380019741fc3', alternativerock: '5fc8f9eeb0791f001a98424f', classicrock: '5c48784c1cef2800172ebe69',
  hardrock: '5fc8f9d05ac635001a994e1d', modernrock: '5fc8fa66b0791f001a98426b', rockballads: '5fc8f8e45ac635001a994dd4'
};
/** The most a now-playing answer from a station's own site is read. Spoon Radio's is about 4 KB. */
const MAX_SONG_INFO_BYTES = 256 * 1024;

/** Spoon Radio's player id for one of its channel's streams, or ''. */
function spoonPlayer(url: string): string {
  const m = /^spoonradio([a-z]+)\.ice\.infomaniak\.ch$/i.exec((MediaSources.parseUrl(url) || ({} as { hostname?: string })).hostname || '');
  return m && Object.prototype.hasOwnProperty.call(SPOON_PLAYERS, m[1].toLowerCase()) ? SPOON_PLAYERS[m[1].toLowerCase()] : '';
}

/**
 * The song a Spoon Radio channel is playing, from its site's data: its artist and title, and when
 * it ends (its start_time plus duration_ms), so the next one is asked for then. '' when it says none.
 */
async function spoonSong(player: string): Promise<NowPlayingResult | ''> {
  const res = await fetch(`https://www.spoonradio.com/fetchPlayers.php/?playerid=${player}`,
    { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(NOW_PLAYING_TIMEOUT_MS) });
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error(`Spoon Radio answered ${res.status}.`);
  }
  const body = JSON.parse((await readLimited(res, MAX_SONG_INFO_BYTES, "Spoon Radio's answer is too big.")).toString('utf8')) as SpoonPlayersResponse;
  const current = body && body.data && body.data.channel && body.data.channel.playingnow && body.data.channel.playingnow.current;
  const meta = current && current.metadata;
  if (!meta) return '';
  const artist = clean(meta.artist, 120);
  const title = clean(meta.title, 160);
  const text = artist && title ? `${artist} - ${title}` : artist || title;
  if (!text) return '';
  const ends = Date.parse(current.start_time || '') + Number(current.duration_ms);
  return { text: text.slice(0, 160), endsAt: Number.isFinite(ends) ? ends : undefined };
}

/** Whether a link is a station, or a sound file's address (a live .mp3 or .aac stream played as a file). */
function nowPlayingKind(link: string): 'radio' | 'file' | null {
  const m = MediaSources.detect(link);
  if (!m) return null;
  if (m.type === 'radio') return 'radio';
  const u = MediaSources.parseUrl(link);
  return m.type === 'file' && !m.url && u && AUDIO_FILE.test(u.pathname) ? 'file' : null;
}

/** The now-playing lookups still running, by cache key. */
const nowPlayingLookups = new Map<string, Promise<NowPlayingResult | null>>();

/**
 * The song a station (or a live sound file) is playing just now, for the stations that say: one
 * read of its stream's ICY metadata, kept a few seconds for everyone playing it. A station with
 * none, or that can't be reached, gives null (and isn't asked again for a while), never an error.
 * @param {string} link - The playlist item's link.
 * Spoon Radio's channels are asked through its site instead, which says when the song ends.
 * @returns {Promise<{text: string, endsAt?: number}|null>} The song, usually "Artist - Title", and
 *   when known, when it ends (ms since 1970): the next one is looked up then (see app.tickNowPlaying).
 */
async function nowPlaying(link: string): Promise<NowPlayingResult | null> {
  const kind = nowPlayingKind(link);
  if (!kind) return null;
  const key = `np:${link}`;
  const hit = cache.get(key) as NowPlayingResult | null | undefined;
  if (hit !== undefined) return hit;
  // A lookup still running is shared however long it takes (two streams' reads can outlast the
  // cache's 12 seconds), so a second one never starts beside it and writes over its answer.
  const running = nowPlayingLookups.get(key);
  if (running) return running;
  let ttl = NOW_PLAYING_TTL_MS;
  const lookup = (async (): Promise<NowPlayingResult | null> => {
    let streams: string[];
    let name = '';
    try {
      const s = kind === 'radio' ? await station(link) : { title: '', streams: [link.replace(/#.*$/, '')] };
      streams = s.streams;
      name = stationTitle(s.title).toLowerCase();
    } catch (e) {
      return null;
    }
    // An HLS station's playlist has no ICY metadata. The first two of its streams are tried, as
    // its first may not answer this server.
    let sawNone = false;
    let failed = false;
    // A station whose site says what it plays, and until when (Spoon Radio's channels).
    const spoon = streams.map(spoonPlayer).find(Boolean);
    if (spoon) {
      try {
        const song = await spoonSong(spoon);
        if (song && song.endsAt !== undefined && song.endsAt > Date.now()) ttl = Math.min(Math.max(song.endsAt - Date.now() + 1000, 5000), 5 * 60 * 1000); // a room asks again within 5 minutes (app.js NOW_PLAYING_MAX_S)
        // One that has ended (the site hasn't moved on yet) is no song: the stream's own title says.
        if (song && !(song.endsAt !== undefined && song.endsAt <= Date.now())) return song;
      } catch (e) {} // its stream's own song title, then
    }
    for (const url of streams.filter(u => !/\.m3u8($|\?)/i.test(u)).slice(0, 2)) {
      try {
        const song = await icySong(url);
        if (song === null) { sawNone = true; continue; }
        // Only the station's own name (sent between songs) says nothing new.
        return song && song.toLowerCase() !== name ? { text: song } : null;
      } catch (e) { failed = true; }
    }
    // The long wait only when every stream tried said it has no titles: one that couldn't be read
    // may have them, so it's asked again soon. Nor for Spoon Radio, whose site may name the next song soon.
    if (sawNone && !failed && !spoon) ttl = NO_SONG_TTL_MS;
    return null;
  })().catch(() => null).then(found => {
    cache.set(key, found, ttl);
    return found;
  }).finally(() => nowPlayingLookups.delete(key));
  nowPlayingLookups.set(key, lookup);
  return lookup;
}

// ------------------------------------------------------------------ Radio Monte Carlo

const RMC = 'https://www.radiomontecarlo.net';
/** Radio Monte Carlo's main station, which its own player plays when its page doesn't name it. */
const RMC_MAIN_STREAM = 'https://icy.unitedradio.it/RMC.aac';

/**
 * A page of radiomontecarlo.net, as text (about 250 KB), or null when it isn't there. `exact`: null
 * too when the site sends it to another page (it guesses one for an address it doesn't have).
 */
async function rmcPage(path: string, exact?: boolean): Promise<string | null> {
  const res = await fetch(`${RMC}/${path}/`, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    if (res.status === 404) return null;
    throw new Error(`Radio Monte Carlo's site answered ${res.status}.`);
  }
  if (exact && res.url && new URL(res.url).pathname.replace(/\/+$/, '') !== `/${path}`) {
    try { await res.body?.cancel(); } catch (e) {}
    return null;
  }
  return (await readLimited(res, 2 * 1024 * 1024, "Radio Monte Carlo's page is too big.")).toString('utf8');
}

/** The stream a Radio Monte Carlo page's player plays (on icy.unitedradio.it), or ''. */
const rmcStream = (html: string | null): string =>
  ((/https:\\?\/\\?\/icy\.unitedradio\.it\\?\/[A-Za-z0-9._-]{1,80}/.exec(html || '') || [])[0] || '').replace(/\\/g, '');

/** A Radio Monte Carlo page's name, without the site's own (" - Radio Monte Carlo"). */
const rmcTitle = (html: string | null): string =>
  clean(decodeEntities((/<meta property="og:title" content="([^"]*)"/.exec(html || '') || [])[1] || '')
    .replace(/\s*-\s*Radio Monte Carlo\s*$/i, ''), 120);

/**
 * A Radio Monte Carlo station from its site's page: a web radio's (web-radio/<name>), whose page
 * names its stream, or the main station's (radio-onair). A playlist page (playlist/<name>) is the
 * web radio of that name's, or else one of the main station's shows, so the main station.
 */
async function rmcStation(id: string): Promise<StationInfo> {
  const [kind, slug] = id.split('/');
  if (kind === 'web-radio' || kind === 'playlist') {
    // Only that very page: the site sends a name it doesn't have to another station's page.
    const html = await rmcPage(`web-radio/${slug}`, true);
    const stream = rmcStream(html);
    if (stream) return { title: rmcTitle(html) || 'Radio Monte Carlo', streams: [stream] };
    if (kind === 'web-radio') throw new Error(html ? "That Radio Monte Carlo page has no radio stream in it." : "That Radio Monte Carlo station doesn't exist (any more).");
  }
  // The main station: its live page names its stream.
  let stream = '';
  try { stream = rmcStream(await rmcPage('radio-onair')); } catch (e) {}
  return { title: 'Radio Monte Carlo', streams: [stream || RMC_MAIN_STREAM] };
}

/** An OndaCast station, from its site's station data (by the name in its page's address): its name and stream. */
async function ondacastStation(slug: string): Promise<StationInfo> {
  const res = await fetch(`https://ondacast.com/api/v2/stations/${encodeURIComponent(slug)}`,
    { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error("That OndaCast station doesn't exist (any more).");
  }
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error(`OndaCast answered ${res.status}.`);
  }
  const body = JSON.parse((await readLimited(res, 256 * 1024, "OndaCast's answer is too big.")).toString('utf8')) as OndaCastResponse;
  const st = body && body.data;
  const stream = String((st && st.stream_url) || '');
  if (!/^https?:\/\//i.test(stream)) throw new Error('That OndaCast station has no stream.');
  return { title: clean(st!.name, 120) || 'OndaCast station', streams: [stream] };
}

/** What the one adding a station is told when its address refused this server (see soundStation). */
const REFUSED_NOTE = "That station's server refused this server, so it may only stream in some regions, or none. It was added anyway, so each viewer's device can try it.";

export = {
  REFUSED_NOTE, parsePlaylist, looksLikeRadio, resolveLink, sniff, soundStation, streamFor, relay, stationLink, nowPlaying, nowPlayingKind, songText,
  searchShoutcast, searchRadioBrowser, searchSomaFM, searchInternetRadio
};
