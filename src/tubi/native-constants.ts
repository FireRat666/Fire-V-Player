// Constants for public/tubi-native.js: hidden browser URL, script version, timeouts,
// and stream/series cache durations.

/** The page the hidden browser sits on: on Tubi's own site, and tiny. */
export const PAGE_URL = 'https://tubitv.com/robots.txt';
/** Bump when tubi-resolve.js changes, so browsers don't keep an old copy. */
export const SCRIPT_VERSION = 11;
export const INJECT_EVERY_MS = 500;
export const READY_TIMEOUT_MS = 20000;
/** The longest a search, and any other lookup, may take. */
export const SEARCH_TIMEOUT_MS = 25000;
export const REQUEST_TIMEOUT_MS = 15000;
/** A series reads a page for each episode after its first season, a few at a time. */
export const SERIES_TIMEOUT_MS = 90000;
/** How long a stream is kept (Tubi's stream links last about a week), and a series' episodes. */
export const STREAM_CACHE_MS = 60 * 60 * 1000;
export const SERIES_CACHE_MS = 30 * 60 * 1000;

/** How long the hidden browser is kept with nothing to look up. The next lookup makes it again. */
export const IDLE_MS = 10 * 60 * 1000;

export function nativeErrorText(e: unknown): string {
  if (e && (typeof e === 'object' || typeof e === 'function') && 'message' in e) {
    const m = (e as { message?: unknown }).message;
    if (m) return String(m);
  }
  return String(e);
}
