// Constants for public/youtube-native.js: hidden browser URL, script version, timeouts,
// cache limits, short-name retry schedule, and user agent for block diagnostics.

/** The page the hidden browser sits on: on YouTube's own site, and tiny. */
export const PAGE_URL = 'https://www.youtube.com/robots.txt';
/** Bump when yt-resolve.js changes, so browsers don't keep an old copy. */
export const SCRIPT_VERSION = 14;
/** How often the loader is put on the page until it says it's ready, and for how long. */
export const INJECT_EVERY_MS = 500;
export const READY_TIMEOUT_MS = 20000;
/** The longest one lookup may take. */
export const REQUEST_TIMEOUT_MS = 15000;
/**
 * The user agent of the second browser testBlock makes: Safari's, which fits the lookup (it asks
 * as a Vision Pro), as yt-dlp sends with the same kind of ask. Apps too old for
 * useCustomUserAgent ignore it; the test's log line says which one the page really had.
 */
export const FITTING_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
/** The longest testBlock waits for one browser: starting (the second one only), then its asks. */
export const BLOCK_TEST_TIMEOUT_MS = 30000;
/** How long a lookup is kept: YouTube's addresses last about 6 hours. */
export const CACHE_MS = 60 * 60 * 1000;
/** The most lookups kept (each with its captions): the oldest go first. */
export const CACHE_MAX = 40;
// The longest playlist address given to the world's player: the AltspaceVR client's refuses one
// over 4,096 characters ("the address isn't an http or https URL"), and the packed `m` can be
// 14,000. A longer one goes by the server's short name for it (server/youtube/hls.js keep).
export const MAX_PLAYER_URL = 4000;
/** The client's own limit: with no time to ask for a short name, an address up to it is still tried. */
export const PLAYER_URL_LIMIT = 4096;
/**
 * How long each ask for a short name waits for the server (see shortName). Together well inside
 * the world's player's 20 s for a YouTube video's lookup and loading (native-video.js).
 */
export const SHORT_NAME_WAITS_MS: readonly number[] = [4000, 6000];
/**
 * With a deadline (resolve's), the time kept after the last ask for a short name for the world's
 * player to load the video, and the shortest ask worth making: a lookup that took long leaves
 * less, and the asks are cut to fit, or not made.
 */
export const SHORT_NAME_LOAD_RESERVE_MS = 4000;
export const SHORT_NAME_MIN_WAIT_MS = 1000;

/** How long the hidden browser is kept with nothing to look up. The next lookup makes it again. */
export const IDLE_MS = 10 * 60 * 1000;
/** How many times in a row it may fail to start again before YouTube goes to the browser for the visit. */
export const MAX_WAKE_FAILURES = 2;

export function nativeErrorText(e: unknown): string {
  if (e && (typeof e === 'object' || typeof e === 'function') && 'message' in e) {
    const m = (e as { message?: unknown }).message;
    if (m) return String(m);
  }
  return String(e);
}
