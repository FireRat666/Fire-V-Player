// What the radio parts share: settings, the cache, and small text and reading helpers.

import { TtlCache } from './deps.js';
import type { ListsModuleLike } from './types.js';

/** Sound files, which a station's list may give as its stream. */
export const AUDIO_FILE = /\.(mp3|m4a|aac|wav|flac|opus|ogg|oga)$/i;
export const SHOUTCAST = 'https://directory.shoutcast.com';
export const INTERNET_RADIO = 'https://www.internet-radio.com';
export const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
/**
 * The relay's name to stations. A Shoutcast server sends its HTML status page, not the stream, to
 * anything that says it's a browser ("Mozilla"), at its root address.
 */
export const RELAY_UA = 'FireVPlayer/1.0 (radio relay)';
export const TIMEOUT_MS = 10000;
export const SEARCH_TTL_MS = 10 * 60 * 1000;
/** A station's stream addresses, and whether its stream answers over https. */
export const STATION_TTL_MS = 10 * 60 * 1000;
export const HTTPS_TTL_MS = 60 * 60 * 1000;
/** How long a stream that sent no sound is taken at its word before it's asked again. */
export const RETRY_TTL_MS = 60 * 1000;
export const MAX_RESULTS = 40;
/** The biggest radio playlist file read. Real ones are a few hundred bytes. */
export const MAX_PLAYLIST_BYTES = 64 * 1024;
/** What a stream may be sent as: sound, or a type that some servers send sound as. */
export const AUDIO_TYPE = /^(audio\/|application\/ogg|video\/mp2t|application\/octet-stream)/i;
/** A playlist's types, which are sent as audio/... too. */
export const PLAYLIST_TYPE = /mpegurl|scpls|xspf|x-pls/i;
/** HLS's types (an .m3u8), which an HLS station's stream is sent as. */
export const HLS_TYPE = /^(application|audio)\/(vnd\.apple\.mpegurl|x-mpegurl|mpegurl)$/i;
/** How a playlist (HLS, M3U, PLS, XSPF) starts, which a stream sent as binary may be instead of sound. */
const PLAYLIST_START = /^\s*(#EXTM3U|\[playlist\]|<\?xml|<playlist[\s>]|https?:\/\/)/i;
/** Whether a body's first bytes (read as latin1) are a playlist's start, a UTF-8 BOM or not. */
export const startsPlaylist = (head: unknown): boolean => PLAYLIST_START.test(String(head || '').replace(/^\ufeff|^\xef\xbb\xbf/, ''));
/** What answersWithSound gives for an HLS stream (it plays with hls.js, not as sound). */
export const HLS = 'application/vnd.apple.mpegurl';
export const cache = new TtlCache({ maxEntries: 500 });

// lists.js needs media.js, which needs this module, so it's read when first used.
export const lists = (): ListsModuleLike => require('../lists.js') as ListsModuleLike;
export const clean = (s: unknown, max = 200): string =>
  String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const decodeEntities = (s: unknown): string => String(s || '')
  .replace(/&#(\d+);/g, (m, n: string) => (Number(n) > 0 && Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
  .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => (parseInt(n, 16) > 0 && parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** A response's body, read at most `max` bytes: past that it's cancelled and this rejects. */
export async function readLimited(res: Response, max: number, tooBig: string): Promise<Buffer> {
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
