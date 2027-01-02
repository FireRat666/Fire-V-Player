// What the Tubi and NASA+ parts share: settings, the caches, and small text and reading helpers.

import { TtlCache } from './deps.js';
import type { FetchInfo } from './types.js';

export const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
export const TIMEOUT_MS = 12000;
export const MAX_RESULTS = 40;
export const cache = new TtlCache({ maxEntries: 400 });
export const clean = (s: unknown, max = 200): string =>
  String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const decodeEntities = (s: unknown): string => String(s || '')
  .replace(/&#(\d+);/g, (m, n: string) => (Number(n) > 0 && Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
  .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => (parseInt(n, 16) > 0 && parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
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
export const https = (url: unknown): string => (String(url || '').startsWith('//') ? `https:${url}` : String(url || ''));
export async function fetchText(url: string, info?: FetchInfo): Promise<string> {
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (info) { info.status = res.status; info.url = res.url; }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
