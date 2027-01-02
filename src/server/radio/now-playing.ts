// The song a station says it is playing.

import { MediaSources } from './deps.js';
import type { NowPlayingResult, SpoonPlayersResponse } from './types.js';
import { AUDIO_FILE, UA, RELAY_UA, AUDIO_TYPE, PLAYLIST_TYPE, cache, lists, clean, readLimited } from './common.js';
import { station, stationTitle } from './stations.js';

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
export function songText(raw: unknown): string | null {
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
export function nowPlayingKind(link: string): 'radio' | 'file' | null {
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
export async function nowPlaying(link: string): Promise<NowPlayingResult | null> {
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
