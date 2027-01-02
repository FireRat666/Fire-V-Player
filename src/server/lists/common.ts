// What the list parts share: limits, caches, and small text helpers.

import type { ListPlaylistItem, LoadedListResult } from './types.js';

/** The most links read from one list file (and the most items one list file gives). */
export const MAX_ITEMS = 300;
/** The biggest list file read. */
export const MAX_LIST_BYTES = 256 * 1024;
/** Links looked up at once while resolving a list file. */
export const CONCURRENCY = 4;
/** How long a loaded list is kept: short, so an edited file shows on the next load. */
export const LIST_TTL = 5 * 60 * 1000;
/** A Tubi series listed with some episodes' details missing is kept only this long (see streaming.js). */
export const PARTIAL_LIST_TTL = 60 * 1000;
/** How long a YouTube video's title and length are kept. */
export const VIDEO_TTL = 6 * 60 * 60 * 1000;
export const FETCH_TIMEOUT_MS = 10000;
export const USER_AGENT = 'Mozilla/5.0 (compatible; Fire-V-Player)';

/** A small time-limited cache that also shares a lookup still running. */
class TtlCache<T = unknown> {
  max: number;
  map: Map<string, { value: Promise<T>; expires: number }>;

  constructor(max: number) {
    this.max = max;
    this.map = new Map();
  }

  remember<R extends T = T>(key: string, ttl: number, fn: () => R | Promise<R>): Promise<R> {
    const hit = this.map.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as Promise<R>;
    const value = Promise.resolve().then(fn);
    this.map.set(key, { value, expires: Date.now() + ttl });
    // A failed lookup isn't kept, so the next try asks again.
    value.catch(() => { if (this.map.get(key) && this.map.get(key)!.value === value) this.map.delete(key); });
    if (this.map.size > this.max) {
      const oldest = this.map.keys().next();
      if (!oldest.done) this.map.delete(oldest.value);
    }
    return value;
  }

  /**
   * Keeps `key` for at most `ttl` from now (a list loaded with some of it missing), while it's still
   * `value` (the load that was partial), not one that has replaced it since.
   */
  shorten(key: string, ttl: number, value?: Promise<T>): void {
    const hit = this.map.get(key);
    if (hit && (value === undefined || hit.value === value)) hit.expires = Math.min(hit.expires, Date.now() + ttl);
  }
}
export const listCache = new TtlCache<LoadedListResult>(100);
export const videoCache = new TtlCache<ListPlaylistItem>(3000);

/** An error whose message can be shown to the person who asked. */
export class ListError extends Error {}
export function decodeEntities(text: unknown): string {
  return String(text || '')
    .replace(/&#(\d+);/g, (m, n: string) => (Number(n) > 0 && Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
    .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => (parseInt(n, 16) > 0 && parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
export const clean = (s: unknown, max = 200): string =>
  String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const stripExtension = (name: unknown): string => String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '');

/** A message for an error from loading a list: its own, or a general one. */
export function errorMessage(err: unknown): string {
  return err instanceof ListError ? err.message : 'Could not load that playlist.';
}
