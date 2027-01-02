/**
 * @fileoverview Timed lyrics from LRCLIB (https://lrclib.net), a free, open lyrics database, for any
 * song the player plays. A song is looked up by its title and length, as the player only knows
 * those: the title is cleaned of words that aren't the song's ("Official Video", "Karaoke Version"),
 * searched for, and the results are put in order of how well they fit.
 *
 * LRCLIB asks clients to name themselves, to send one request at a time and to wait when it says
 * to (429 and 503 with Retry-After), so every lookup goes through one queue here and is kept a while.
 *
 * A song LRCLIB has no timed words for is asked of lrcmux (https://lrcmux.dev), which looks through
 * several other lyrics sites.
 * @module server/lyrics
 */

const { TtlCache } = require('./cache.js') as typeof import('./cache.js');

interface LrclibRecord {
  id?: unknown;
  trackName?: unknown;
  artistName?: unknown;
  duration?: unknown;
  instrumental?: unknown;
  syncedLyrics?: unknown;
  lyricsfile?: unknown;
}

/** A word of a line: when it starts (ms), and its text with the space after it. */
type LyricWord = [number, string];

/** A line of lyrics: when it starts and ends (ms), its text, and its words when they are timed. */
type LyricLine = [number, number, string] | [number, number, string, LyricWord[]];

interface LyricsMatch {
  id: number;
  track: string;
  artist: string;
  duration: number;
  lines: LyricLine[];
  /** Where the words are from. */
  from: 'LRCLIB' | 'lrcmux';
}

interface LrcmuxAnswer {
  track?: { title?: unknown; artist?: unknown; duration?: unknown } | null;
  meta?: { instrumental?: unknown } | null;
  lines?: Array<{ text?: unknown; start?: unknown; end?: unknown; words?: Array<{ text?: unknown; start?: unknown }> | null }> | null;
}

const API = 'https://lrclib.net/api/search';
const BY_ID = 'https://lrclib.net/api/get/';
// LRCLIB asks apps to say which they are, with a link.
const HEADERS = { 'user-agent': 'Fire-V-Player (https://github.com/FireRat666/Fire-V-Player)', accept: 'application/json' };
const LRCMUX = 'https://api.lrcmux.dev/get';
// A general name: which player this is isn't told to other sites.
const LRCMUX_HEADERS = { 'user-agent': 'karaoke-player/1.0', accept: 'application/json' };
const TIMEOUT_MS = 10000;
const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
/** Songs with no lyrics are asked for again sooner, as LRCLIB gets new ones all the time. */
const MISSING_TTL_MS = 60 * 60 * 1000;
/** The pause between requests that LRCLIB asks for. */
const GAP_MS = 250;
/** Lookups waiting at once; more than this are refused rather than kept for minutes. */
const MAX_WAITING = 40;
const MAX_MATCHES = 10;
/** The same song by the same artist is in LRCLIB many times over; this many leave room for others. */
const MAX_SAME_SONG = 4;
/** How long lrcmux not answering, or having none, is kept. */
const NO_OTHER_TTL_MS = 5 * 60 * 1000;
/** The number lrcmux's lyrics go by: it has none of its own, and gives one match. */
const LRCMUX_ID = -1;
/** How long a line stays up when nothing says when it ends. */
const LAST_LINE_MS = 8000;

const cache = new TtlCache<LyricsMatch[]>({ maxEntries: 500 });
const byId = new TtlCache<LyricsMatch | null>({ maxEntries: 200 });
const others = new TtlCache<LyricsMatch | null>({ maxEntries: 200 });

/** Words in a title that say what kind of video it is, not which song. */
const KIND = 'official|video|audio|music video|lyrics?|lyric|karaoke|instrumental|version|visuali[sz]er|hd|hq|4k|1080p|720p|mv|m\\/v|remaster(?:ed)?|sing[ -]?along|with|on[ -]?screen|full|backing track|no (?:lead )?vocals?|zoom|karafun|sing king|in the style of|made famous by|originally performed by|as made famous';
const NOISE = new RegExp(`\\b(?:${KIND})\\b`, 'gi');
/** The same at the end of a name. Anywhere else a single one can be the song's own ("Video Games", "With or Without You"). */
const NOISE_AT_END = new RegExp(`(?:(?:^|[\\s,.:;+&*~-]+)(?:${KIND}))+[\\s,.:;!*~-]*$`, 'i');
/** Ones that are never the song's own, wherever they are. */
const NOISE_ANYWHERE = /\b(official (?:(?:music|lyrics?|hd|4k) )*(?:video|audio|visuali[sz]er)|(?:music|lyrics?) video|karaoke version|backing track|with lyrics|no (?:lead )?vocals?|sing king(?: karaoke)?|zoom karaoke|karafun|in the style of|made famous by|originally performed by|as made famous)\b/gi;

/** Lower case, without accents, and only letters and digits of any script. */
function plain(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/**
 * A video's title with only what names the song left in it. `all`: without every word that can say
 * what kind of video it is, also where it could be the song's own.
 */
function cleanTitle(title: string, all = false): string {
  const noisy = (inner: string): boolean => { NOISE.lastIndex = 0; return NOISE.test(inner); };
  const named = title
    // A bracket goes when it says what kind of video it is; "(Remix)" or a song's own stay.
    .replace(/[([{【「]([^)\]}】」]*)[)\]}】」]/g, (match, inner: string) => (noisy(inner) || /^\s*\d{4}\s*$/.test(inner) ? ' ' : ` ${inner} `))
    // "| Karaoke Version | KaraFun": everything after the first bar that isn't the song.
    .split(/\s+[|｜]\s+|\s*\/\/\s*/).filter((part, i) => i === 0 || !noisy(part)).slice(0, 2).join(' ')
    .replace(all ? NOISE : NOISE_ANYWHERE, ' ');
  // Each side of a dash on its own. A word that is all there is on its side stays: "Drake - Karaoke".
  const sides = all ? [named] : named.split(/\s+[-–—]\s+/).map(side => side.replace(NOISE_AT_END, '').trim() || side.trim()).filter(Boolean);
  return sides.join(' - ')
    .replace(/\b(feat|ft|featuring)\b\.?/gi, ' ')
    .replace(/["“”]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** How much of `words` is in `inside`, 0 to 1. */
function coverage(words: string, inside: Set<string>): number {
  const list = words.split(' ').filter(Boolean);
  return list.length ? list.filter(w => inside.has(w)).length / list.length : 0;
}

/** A YAML scalar as it's written in a Lyricsfile, or null for a form this doesn't read. */
function scalar(raw: string): string | null {
  const s = raw.trim();
  if (s.startsWith("'")) return s.length > 1 && s.endsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : null;
  if (s.startsWith('"')) {
    try { return String(JSON.parse(s)); } catch (e) { return null; }
  }
  return /^[|>&*!]/.test(s) ? null : s;
}

/**
 * The timed words of a Lyricsfile (LRCLIB's YAML format), by the lines they're in. Reads only the
 * `lines` part, as LRCLIB writes it; [] when there is none or it's written another way, and the
 * song's LRC lyrics are used then.
 */
function parseLyricsfile(text: string): LyricLine[] {
  const rows = text.split(/\r?\n/);
  const from = rows.indexOf('lines:');
  if (from < 0) return [];
  const lines: Array<{ text: string; start: number; end: number; words: LyricWord[] }> = [];
  let inWords = false;
  for (const row of rows.slice(from + 1)) {
    if (!row.trim()) continue;
    if (/^\S/.test(row) && !row.startsWith('- ')) break; // the next part of the file
    const m = /^(\s*)(- )?(text|start_ms|end_ms|words):(?: (.*))?$/.exec(row);
    if (!m) return [];
    const [, indent, dash, key, value = ''] = m;
    if (dash && !indent) {
      lines.push({ text: '', start: NaN, end: NaN, words: [] });
      inWords = false;
    }
    const line = lines[lines.length - 1];
    if (!line) return [];
    if (key === 'words') { inWords = true; continue; }
    if (dash && indent) {
      if (!inWords) return [];
      line.words.push([NaN, '']);
    }
    const read = scalar(value);
    if (read === null) return [];
    const word = inWords ? line.words[line.words.length - 1] : null;
    if (key === 'text') { if (word) word[1] = read; else line.text = read; }
    else if (key === 'start_ms') { if (word) word[0] = Number(read); else line.start = Number(read); }
    else if (!word) line.end = Number(read);
  }
  if (!lines.length || lines.some(l => !Number.isFinite(l.start))) return [];
  return lines.map((l, i): LyricLine => {
    const next = lines[i + 1];
    const end = l.end > l.start ? l.end : next ? next.start : l.start + LAST_LINE_MS;
    const timed = l.words.length > 0 && l.words.every(w => Number.isFinite(w[0]));
    return timed ? [l.start, end, l.text.trim(), l.words] : [l.start, end, l.text.trim()];
  }).filter(l => l[2]);
}

/** The lines of LRC lyrics ("[01:02.34] words"), in order. An empty one ends the line before it. */
function parseLrc(text: string): LyricLine[] {
  const marks: Array<[number, string]> = [];
  for (const row of text.split(/\r?\n/)) {
    const times = [...row.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!times.length) continue;
    const words = row.replace(/\[[^\]]*\]/g, '').replace(/<\d+:[\d.]+>/g, '').replace(/\s+/g, ' ').trim();
    for (const t of times) marks.push([Math.round((Number(t[1]) * 60 + Number(t[2].replace(':', '.'))) * 1000), words]);
  }
  marks.sort((a, b) => a[0] - b[0]);
  return marks
    .map(([at, words], i): LyricLine => [at, i + 1 < marks.length ? marks[i + 1][0] : at + LAST_LINE_MS, words])
    .filter(l => l[2]);
}

/** An LRCLIB record as lyrics, or null for one with no times or no words. */
function readRecord(r: LrclibRecord | null): LyricsMatch | null {
  if (!r || r.instrumental === true || !Number.isInteger(r.id)) return null;
  const lines = parseLyricsfile(String(r.lyricsfile || ''));
  const best = lines.length ? lines : parseLrc(String(r.syncedLyrics || ''));
  if (!best.length) return null; // words with no times can't follow the song
  return { id: r.id as number, track: String(r.trackName || ''), artist: String(r.artistName || ''), duration: Number(r.duration) || 0, lines: best, from: 'LRCLIB' };
}

/** The results that fit a song, best first. `length` is in seconds, 0 when it isn't known. */
function rank(records: unknown, title: string, length: number): LyricsMatch[] {
  if (!Array.isArray(records)) return [];
  const inTitle = new Set(plain(title).split(' '));
  const scored: Array<{ score: number; match: LyricsMatch }> = [];
  for (const r of records as Array<LrclibRecord | null>) {
    const named = r ? coverage(plain(String(r.trackName || '')), inTitle) : 0;
    if (named < 0.6) continue; // another song with a word or two the same
    const match = readRecord(r);
    if (!match) continue;
    const duration = match.duration;
    const off = length > 0 && duration > 0 ? Math.abs(length - duration) : 20;
    const fit = off <= 2 ? 3 : off <= 5 ? 2 : off <= 15 ? 1 : off <= 45 ? 0 : -2;
    const score = named * 3 + coverage(plain(match.artist), inTitle) * 3 + fit + (match.lines.some(l => l.length > 3) ? 0.5 : 0);
    scored.push({ score, match });
  }
  const same = new Map<string, number>();
  return scored.sort((a, b) => b.score - a.score).map(s => s.match).filter(m => {
    const name = `${plain(m.artist)}|${plain(m.track)}`;
    same.set(name, (same.get(name) || 0) + 1);
    return same.get(name)! <= MAX_SAME_SONG;
  }).slice(0, MAX_MATCHES);
}

/** lrcmux's answer as lyrics, or null when it's another song or has no times. */
function readLrcmux(answer: unknown, title: string, length: number): LyricsMatch | null {
  const a = (answer || {}) as LrcmuxAnswer;
  const rows = Array.isArray(a.lines) ? a.lines : [];
  const track = String((a.track && a.track.title) || '');
  const artist = String((a.track && a.track.artist) || '');
  const duration = Number(a.track && a.track.duration) || 0;
  if ((a.meta && a.meta.instrumental === true) || !rows.length) return null;
  // It answers with its nearest song, which can be another one.
  const inTitle = new Set(plain(title).split(' '));
  if (coverage(plain(track), inTitle) < 0.6 || coverage(plain(artist), inTitle) < 0.5) return null;
  if (length > 0 && duration > 0 && Math.abs(length - duration) > 45) return null;
  const lines = rows.map((l, i): LyricLine | null => {
    const start = Number(l && l.start);
    const text = String((l && l.text) || '').trim();
    if (!l || l.start == null || !Number.isFinite(start) || !text) return null;
    const next = rows.slice(i + 1).find(n => n && n.start != null);
    const end = Number(l.end) > start ? Number(l.end) : next ? Number(next.start) : start + LAST_LINE_MS;
    const words = (l.words || []).map((w): LyricWord => [w.start == null ? NaN : Number(w.start), String(w.text || '')]);
    const timed = words.length > 0 && words.every(w => Number.isFinite(w[0])) && plain(words.map(w => w[1]).join('')) === plain(text);
    return timed ? [start, end, text, words] : [start, end, text];
  }).filter((l): l is LyricLine => !!l);
  return lines.length ? { id: LRCMUX_ID, track, artist, duration, lines, from: 'lrcmux' } : null;
}

/** The song from lrcmux, which needs its artist and name apart. Null when it has none, or doesn't answer. */
async function askLrcmux(query: string, length: number): Promise<LyricsMatch | null> {
  const [artist, ...rest] = query.split(/\s+[-–—]\s+/);
  const title = rest.join(' ');
  if (plain(artist).length < 1 || plain(title).length < 1 || Date.now() < lrcmuxPausedUntil) return null;
  try {
    const ask = new URLSearchParams({ artist, title, format: 'json', level: 'line', ...(length ? { duration: String(length) } : {}) });
    const res = await fetch(`${LRCMUX}?${ask}`, { headers: LRCMUX_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 429 || res.status === 503) {
      lrcmuxPausedUntil = Date.now() + Math.min(600, Math.max(1, Number(res.headers.get('retry-after')) || 30)) * 1000;
    }
    return res.ok ? readLrcmux(await res.json(), query, length) : null;
  } catch (e) {
    console.warn("[Lyrics] lrcmux didn't answer:", (e as Error).message);
    return null;
  }
}

let lrcmuxPausedUntil = 0;
let last: Promise<unknown> = Promise.resolve();
let waiting = 0;
let pausedUntil = 0;

/** One request to LRCLIB, after the ones before it: a search, or `url`, which is null when it isn't there. */
function ask(query: string, url?: string): Promise<unknown> {
  if (waiting >= MAX_WAITING || Date.now() < pausedUntil) {
    return Promise.reject(new Error('The lyrics site is busy. Try again in a moment.'));
  }
  waiting++;
  const run = last.then(async () => {
    if (Date.now() < pausedUntil) throw new Error('The lyrics site is busy. Try again in a moment.');
    const res = await fetch(url || `${API}?q=${encodeURIComponent(query)}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 429 || res.status === 503) {
      // Asking again before then can get this server banned.
      const wait = Math.min(600, Math.max(1, Number(res.headers.get('retry-after')) || 30));
      pausedUntil = Date.now() + wait * 1300;
    }
    if (url && res.status === 404) return null;
    if (!res.ok) throw new Error(`Couldn't reach the lyrics site (it answered ${res.status}). Try again in a moment.`);
    return res.json();
  }).finally(() => { waiting--; });
  last = run.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve, GAP_MS)));
  return run;
}

/**
 * The timed lyrics that fit a song, best first, or [] when there are none.
 * @param {string} title - The video's title.
 * @param {number} durationMs - Its length in ms, or 0 when it isn't known.
 * @returns {Promise<LyricsMatch[]>}
 */
async function matches(title: string, durationMs: number): Promise<LyricsMatch[]> {
  const query = cleanTitle(String(title || '').slice(0, 300)).slice(0, 150);
  if (plain(query).length < 2) return [];
  const length = Math.round((Number(durationMs) || 0) / 1000);
  const key = `${plain(query)}|${length}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const lookup = (async () => {
    let found = rank(await ask(query), query, length);
    // A word that wasn't the song's after all can hide it.
    const shorter = cleanTitle(String(title || '').slice(0, 300), true).slice(0, 150);
    if (!found.length && plain(shorter) !== plain(query) && plain(shorter).length > 1) found = rank(await ask(shorter), query, length);
    // A name LRCLIB doesn't have can hide the song: its words before or after a dash, on their own.
    const parts = query.split(/\s+[-–—]\s+/).filter(p => plain(p).length > 1);
    if (!found.length && parts.length > 1) {
      for (const part of [parts[1], parts[0]]) {
        found = rank(await ask(part), query, length);
        if (found.length) break;
      }
    }
    if (!found.length) {
      const other = await askLrcmux(query, length);
      if (other) found = [other];
    }
    return found;
  })();
  // Shared by everyone in the room asking for the same song at once.
  cache.set(key, lookup, FOUND_TTL_MS);
  try {
    return cache.set(key, await lookup, (await lookup).length ? FOUND_TTL_MS : MISSING_TTL_MS);
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}

/** All there is to pick from for a song: the matches, and lrcmux's as well, which matches() has only without others. */
async function options(title: string, durationMs: number): Promise<LyricsMatch[]> {
  let list: LyricsMatch[] = [];
  let failed: Error | null = null;
  try {
    list = await matches(title, durationMs);
  } catch (e) {
    failed = e as Error; // lrcmux may still answer
  }
  if (!list.some(m => m.id === LRCMUX_ID)) {
    const query = cleanTitle(String(title || '').slice(0, 300)).slice(0, 150);
    const length = Math.round((Number(durationMs) || 0) / 1000);
    const key = `${plain(query)}|${length}`;
    let other = others.get(key);
    if (other === undefined) {
      const asked = askLrcmux(query, length);
      others.set(key, asked, NO_OTHER_TTL_MS); // shared by everyone asking at once
      other = others.set(key, await asked, (await asked) ? FOUND_TTL_MS : NO_OTHER_TTL_MS);
    }
    const found = await other;
    if (found) list = [...list, found];
  }
  if (!list.length && failed) throw failed;
  return list;
}

/** One of LRCLIB's lyrics by its number, or null when it's gone or has no times. */
async function record(id: number): Promise<LyricsMatch | null> {
  const hit = byId.get(String(id));
  if (hit !== undefined) return hit;
  try {
    // Kept before it's here, as everyone in the room asks at once.
    return await byId.set(String(id), ask('', BY_ID + id).then(r => readRecord(r as LrclibRecord | null)), FOUND_TTL_MS);
  } catch (e) {
    byId.delete(String(id));
    throw e;
  }
}

/**
 * A song's lyrics as the players get them: the match with this `id` (one the singer or the host
 * picked), or the best one. A picked one may not be among the matches any more: they change with
 * LRCLIB, and with the song's length once that's known.
 */
async function find(title: string, durationMs: number, id?: number) {
  const list = id === LRCMUX_ID ? await options(title, durationMs) : await matches(title, durationMs);
  if (id && id > 0 && Number.isInteger(id) && !list.some(m => m.id === id)) {
    const picked = await record(id);
    if (picked) return { found: true as const, ...picked, index: 0, count: list.length };
  }
  const at = Math.max(0, list.findIndex(m => m.id === id));
  return list.length ? { found: true as const, ...list[at], index: at, count: list.length } : { found: false as const };
}

export = { find, matches, options, cleanTitle, parseLrc, parseLyricsfile, rank, readLrcmux };
