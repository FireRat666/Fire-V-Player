// Generated from src/server/lyrics.ts by `npm run build`. Do not edit directly.

const { TtlCache } = require("./cache.js");
const API = "https://lrclib.net/api/search";
const HEADERS = { "user-agent": "Fire-V-Player (https://github.com/FireRat666/Fire-V-Player)", accept: "application/json" };
const LRCMUX = "https://api.lrcmux.dev/get";
const LRCMUX_HEADERS = { "user-agent": "karaoke-player/1.0", accept: "application/json" };
const TIMEOUT_MS = 1e4;
const FOUND_TTL_MS = 24 * 60 * 60 * 1e3;
const MISSING_TTL_MS = 60 * 60 * 1e3;
const GAP_MS = 250;
const MAX_WAITING = 40;
const MAX_MATCHES = 8;
const LAST_LINE_MS = 8e3;
const cache = new TtlCache({ maxEntries: 500 });
const NOISE = /\b(official|video|audio|music video|lyrics?|lyric|karaoke|instrumental|version|visuali[sz]er|hd|hq|4k|1080p|720p|mv|m\/v|remaster(ed)?|sing[ -]?along|with|on[ -]?screen|full|backing track|no (lead )?vocals?|zoom|karafun|sing king|in the style of|made famous by|originally performed by|as made famous)\b/gi;
function plain(text) {
  return text.normalize("NFKD").replace(new RegExp("\\p{M}+", "gu"), "").toLowerCase().replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function cleanTitle(title) {
  const noisy = (inner) => {
    NOISE.lastIndex = 0;
    return NOISE.test(inner);
  };
  return title.replace(/[([{【「]([^)\]}】」]*)[)\]}】」]/g, (all, inner) => noisy(inner) || /^\s*\d{4}\s*$/.test(inner) ? " " : ` ${inner} `).split(/\s+[|｜]\s+|\s*\/\/\s*/).filter((part, i) => i === 0 || !noisy(part)).slice(0, 2).join(" ").replace(NOISE, " ").replace(/\b(feat|ft|featuring)\b\.?/gi, " ").replace(/["“”]/g, " ").replace(/\s+/g, " ").trim();
}
function coverage(words, inside) {
  const list = words.split(" ").filter(Boolean);
  return list.length ? list.filter((w) => inside.has(w)).length / list.length : 0;
}
function scalar(raw) {
  const s = raw.trim();
  if (s.startsWith("'")) return s.length > 1 && s.endsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : null;
  if (s.startsWith('"')) {
    try {
      return String(JSON.parse(s));
    } catch (e) {
      return null;
    }
  }
  return /^[|>&*!]/.test(s) ? null : s;
}
function parseLyricsfile(text) {
  const rows = text.split(/\r?\n/);
  const from = rows.indexOf("lines:");
  if (from < 0) return [];
  const lines = [];
  let inWords = false;
  for (const row of rows.slice(from + 1)) {
    if (!row.trim()) continue;
    if (/^\S/.test(row) && !row.startsWith("- ")) break;
    const m = /^(\s*)(- )?(text|start_ms|end_ms|words):(?: (.*))?$/.exec(row);
    if (!m) return [];
    const [, indent, dash, key, value = ""] = m;
    if (dash && !indent) {
      lines.push({ text: "", start: NaN, end: NaN, words: [] });
      inWords = false;
    }
    const line = lines[lines.length - 1];
    if (!line) return [];
    if (key === "words") {
      inWords = true;
      continue;
    }
    if (dash && indent) {
      if (!inWords) return [];
      line.words.push([NaN, ""]);
    }
    const read = scalar(value);
    if (read === null) return [];
    const word = inWords ? line.words[line.words.length - 1] : null;
    if (key === "text") {
      if (word) word[1] = read;
      else line.text = read;
    } else if (key === "start_ms") {
      if (word) word[0] = Number(read);
      else line.start = Number(read);
    } else if (!word) line.end = Number(read);
  }
  if (!lines.length || lines.some((l) => !Number.isFinite(l.start))) return [];
  return lines.map((l, i) => {
    const next = lines[i + 1];
    const end = l.end > l.start ? l.end : next ? next.start : l.start + LAST_LINE_MS;
    const timed = l.words.length > 0 && l.words.every((w) => Number.isFinite(w[0]));
    return timed ? [l.start, end, l.text.trim(), l.words] : [l.start, end, l.text.trim()];
  }).filter((l) => l[2]);
}
function parseLrc(text) {
  const marks = [];
  for (const row of text.split(/\r?\n/)) {
    const times = [...row.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!times.length) continue;
    const words = row.replace(/\[[^\]]*\]/g, "").replace(/<\d+:[\d.]+>/g, "").replace(/\s+/g, " ").trim();
    for (const t of times) marks.push([Math.round((Number(t[1]) * 60 + Number(t[2].replace(":", "."))) * 1e3), words]);
  }
  marks.sort((a, b) => a[0] - b[0]);
  return marks.map(([at, words], i) => [at, i + 1 < marks.length ? marks[i + 1][0] : at + LAST_LINE_MS, words]).filter((l) => l[2]);
}
function rank(records, title, length) {
  if (!Array.isArray(records)) return [];
  const inTitle = new Set(plain(title).split(" "));
  const scored = [];
  for (const r of records) {
    if (!r || r.instrumental === true || !Number.isInteger(r.id)) continue;
    const track = String(r.trackName || "");
    const artist = String(r.artistName || "");
    const named = coverage(plain(track), inTitle);
    if (named < 0.6) continue;
    const lines = parseLyricsfile(String(r.lyricsfile || ""));
    const best = lines.length ? lines : parseLrc(String(r.syncedLyrics || ""));
    if (!best.length) continue;
    const duration = Number(r.duration) || 0;
    const off = length > 0 && duration > 0 ? Math.abs(length - duration) : 20;
    const fit = off <= 2 ? 3 : off <= 5 ? 2 : off <= 15 ? 1 : off <= 45 ? 0 : -2;
    const score = named * 3 + coverage(plain(artist), inTitle) * 3 + fit + (best.some((l) => l.length > 3) ? 0.5 : 0);
    scored.push({ score, match: { id: r.id, track, artist, duration, lines: best, from: "LRCLIB" } });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, MAX_MATCHES).map((s) => s.match);
}
function readLrcmux(answer, title, length) {
  const a = answer || {};
  const rows = Array.isArray(a.lines) ? a.lines : [];
  const track = String(a.track && a.track.title || "");
  const artist = String(a.track && a.track.artist || "");
  const duration = Number(a.track && a.track.duration) || 0;
  if (a.meta && a.meta.instrumental === true || !rows.length) return null;
  const inTitle = new Set(plain(title).split(" "));
  if (coverage(plain(track), inTitle) < 0.6 || coverage(plain(artist), inTitle) < 0.5) return null;
  if (length > 0 && duration > 0 && Math.abs(length - duration) > 45) return null;
  const lines = rows.map((l, i) => {
    const start = Number(l && l.start);
    const text = String(l && l.text || "").trim();
    if (!l || l.start == null || !Number.isFinite(start) || !text) return null;
    const next = rows.slice(i + 1).find((n) => n && n.start != null);
    const end = Number(l.end) > start ? Number(l.end) : next ? Number(next.start) : start + LAST_LINE_MS;
    const words = (l.words || []).map((w) => [w.start == null ? NaN : Number(w.start), String(w.text || "")]);
    const timed = words.length > 0 && words.every((w) => Number.isFinite(w[0])) && plain(words.map((w) => w[1]).join("")) === plain(text);
    return timed ? [start, end, text, words] : [start, end, text];
  }).filter((l) => !!l);
  return lines.length ? { id: -1, track, artist, duration, lines, from: "lrcmux" } : null;
}
async function askLrcmux(query, length) {
  const [artist, ...rest] = query.split(/\s+[-–—]\s+/);
  const title = rest.join(" ");
  if (plain(artist).length < 1 || plain(title).length < 1 || Date.now() < lrcmuxPausedUntil) return null;
  try {
    const ask2 = new URLSearchParams({ artist, title, format: "json", level: "line", ...length ? { duration: String(length) } : {} });
    const res = await fetch(`${LRCMUX}?${ask2}`, { headers: LRCMUX_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 429 || res.status === 503) {
      lrcmuxPausedUntil = Date.now() + Math.min(600, Math.max(1, Number(res.headers.get("retry-after")) || 30)) * 1e3;
    }
    return res.ok ? readLrcmux(await res.json(), query, length) : null;
  } catch (e) {
    console.warn("[Lyrics] lrcmux didn't answer:", e.message);
    return null;
  }
}
let lrcmuxPausedUntil = 0;
let last = Promise.resolve();
let waiting = 0;
let pausedUntil = 0;
function ask(query) {
  if (waiting >= MAX_WAITING || Date.now() < pausedUntil) {
    return Promise.reject(new Error("The lyrics site is busy. Try again in a moment."));
  }
  waiting++;
  const run = last.then(async () => {
    if (Date.now() < pausedUntil) throw new Error("The lyrics site is busy. Try again in a moment.");
    const res = await fetch(`${API}?q=${encodeURIComponent(query)}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 429 || res.status === 503) {
      const wait = Math.min(600, Math.max(1, Number(res.headers.get("retry-after")) || 30));
      pausedUntil = Date.now() + wait * 1300;
    }
    if (!res.ok) throw new Error(`Couldn't reach the lyrics site (it answered ${res.status}). Try again in a moment.`);
    return res.json();
  }).finally(() => {
    waiting--;
  });
  last = run.catch(() => {
  }).then(() => new Promise((resolve) => setTimeout(resolve, GAP_MS)));
  return run;
}
async function matches(title, durationMs) {
  const query = cleanTitle(String(title || "").slice(0, 300)).slice(0, 150);
  if (plain(query).length < 2) return [];
  const length = Math.round((Number(durationMs) || 0) / 1e3);
  const key = `${plain(query)}|${length}`;
  const hit = cache.get(key);
  if (hit !== void 0) return hit;
  const lookup = (async () => {
    let found = rank(await ask(query), query, length);
    const parts = query.split(/\s+[-–—]\s+/).filter((p) => plain(p).length > 1);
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
  cache.set(key, lookup, FOUND_TTL_MS);
  try {
    return cache.set(key, await lookup, (await lookup).length ? FOUND_TTL_MS : MISSING_TTL_MS);
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}
async function find(title, durationMs, id) {
  const list = await matches(title, durationMs);
  const at = Math.max(0, list.findIndex((m) => m.id === id));
  return list.length ? { found: true, ...list[at], index: at, count: list.length } : { found: false };
}
module.exports = { find, matches, cleanTitle, parseLrc, parseLyricsfile, rank, readLrcmux };
