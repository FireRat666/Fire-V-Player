// A station's stream as it plays: which address answers with sound, over https where it can.

import { MediaSources } from './deps.js';
import type { SoundProbeInfo, HttpsVersionResult, RadioStreamResult } from './types.js';
import {
  AUDIO_FILE,
  UA,
  HTTPS_TTL_MS,
  RETRY_TTL_MS,
  AUDIO_TYPE,
  PLAYLIST_TYPE,
  HLS_TYPE,
  startsPlaylist,
  HLS,
  cache,
  lists
} from './common.js';
import { station } from './stations.js';
import { relayType } from './relay.js';

/** Whether the relay is on: only when the server's RADIO_RELAY setting is on (off by default). */
export function relayOn(): boolean {
  return /^(on|true|1|yes)$/i.test(String(process.env.RADIO_RELAY || '').trim());
}

/**
 * The type a stream answers at `url` with, to a browser (or to `ua`, such as the relay's), when it's sound ('' when it answers with
 * something else), or HLS when it's an HLS stream (by its type and its first lines, whatever its
 * address: a station's may have no .m3u8). A PLS, XSPF or plain .m3u list isn't either. It throws
 * when the station can't be reached at all, which isn't kept.
 */
export async function answersWithSound(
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
export async function streamFor(link: string): Promise<RadioStreamResult> {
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
