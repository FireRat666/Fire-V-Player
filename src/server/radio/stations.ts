// Reading a station's link: its playlist file, its name and its streams.

import { MediaSources } from './deps.js';
import type { DetectedMedia } from '../../shared/common.js';
import type { ParsedPlaylistStream, ParsedPlaylist, StationInfo, RadioPlaylistItem } from './types.js';
import {
  AUDIO_FILE,
  SHOUTCAST,
  UA,
  RELAY_UA,
  STATION_TTL_MS,
  MAX_PLAYLIST_BYTES,
  AUDIO_TYPE,
  PLAYLIST_TYPE,
  startsPlaylist,
  cache,
  lists,
  clean,
  decodeEntities
} from './common.js';
import { radioBrowserStation, internetRadioLink, internetRadioStation } from './directories.js';
import { RMC, rmcStation, ondacastStation } from './station-sites.js';

/** A Shoutcast station's tune-in link, the link a station is kept by. */
export function stationLink(id: string | number): string {
  return `${SHOUTCAST}/sbin/tunein-station.m3u?id=${id}`;
}

// ------------------------------------------------------------------ playlist files

/**
 * The streams in a radio playlist file: PLS ([playlist], File1=...), XSPF (XML, <location>) or
 * M3U (one address per line, #EXTINF titles).
 * @param {string} text
 * @returns {{title: string, streams: {url: string, title: string}[], format: 'pls'|'xspf'|'m3u'}}
 */
export function parsePlaylist(text: unknown): ParsedPlaylist {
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
export function looksLikeRadio(text: unknown, type?: string): boolean {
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
export function station(link: string): Promise<StationInfo> {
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
export const stationTitle = (t: unknown): string => clean(String(t || '').replace(/^\(#\d+\s*-\s*\d+\/\d+\)\s*/, ''), 120);

/**
 * A radio link as a playlist item (a Shoutcast tune-in link of any of its three kinds is kept as
 * its .m3u one), or null when it isn't one.
 */
export async function resolveLink(link: string): Promise<RadioPlaylistItem | null> {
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
export async function soundStation(link: string): Promise<RadioPlaylistItem | null> {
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
export async function sniff(link: string): Promise<RadioPlaylistItem | null> {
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

/** What the one adding a station is told when its address refused this server (see soundStation). */
export const REFUSED_NOTE = "That station's server refused this server, so it may only stream in some regions, or none. It was added anyway, so each viewer's device can try it.";
