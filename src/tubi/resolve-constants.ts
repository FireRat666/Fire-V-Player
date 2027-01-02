// Constants and pure text/duration helpers for public/tubi-resolve.js.

export var MAX_RESULTS = 40;
export var MAX_EPISODES = 300;
// Episode pages read at a time, for a series' seasons after the first.
export var EPISODES_AT_ONCE = 4;
// The longest those pages are read for: tubi-native.js waits 90 s for a series. Episodes not read
// by then are listed by link, with their season and number for a title (partial: true).
export var SERIES_DEADLINE_MS = 60000;
// The whole of a series' answer, its own page included, so the reply is sent before
// tubi-native.js stops waiting (90 s); a few seconds are kept for sending it.
export var SERIES_BUDGET_MS = 85000;
// The longest one page may take, its headers and its body.
export var PAGE_TIMEOUT_MS = 15000;
export var SEARCH_TIMEOUT_MS = 20000;

export function clean(s: unknown, max?: number): string {
  return String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200);
}

export function httpsUrl(u: unknown): string {
  var str = String(u || '');
  return str.indexOf('//') === 0 ? 'https:' + str : str;
}

// "1h 56m" or "45m" as milliseconds.
export function parseLength(text: unknown): number {
  var m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i.exec(String(text || '').trim());
  if (!m || (!m[1] && !m[2])) return 0;
  return ((Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60) * 1000;
}

export function errorText(e: unknown): string {
  if (e && (typeof e === 'object' || typeof e === 'function') && 'message' in e) {
    var m = (e as { message?: unknown }).message;
    if (m) return String(m);
  }
  return String(e);
}
