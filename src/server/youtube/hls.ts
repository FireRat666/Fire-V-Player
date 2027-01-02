/**
 * @fileoverview HLS playlists for a YouTube video on the world's own video player (native-video.js).
 * Each viewer's device looks the video up itself (public/yt-resolve.js, in a hidden browser on
 * youtube.com), as YouTube ties the stream addresses to the address that asked. It packs what it
 * found (the video-only H.264 stream, the AAC stream, and each one's fragment index) into one
 * parameter, `m`, and this turns that into playlists with byte ranges. Nothing is stored, and the
 * video itself goes straight from googlevideo.com to the viewer: this server is not a relay.
 *
 *   GET /yt-hls/master.m3u8?m=…   the video and its sound, together
 *   GET /yt-hls/video.m3u8?m=…    the video stream's fragments
 *   GET /yt-hls/audio.m3u8?m=…    the sound's
 *   GET /yt-hls/seen?m=…          whether the world's player asked for them over the wrong IP
 *   POST /yt-hls/keep (body: m)   a short name (k) for `m`, for the playlists' addresses (?k=…) in
 *                                 place of ?m=…, for players that refuse a long address (see KEEP_MS);
 *                                 also GET /yt-hls/keep?m=…, for older pages
 *
 * YouTube ties each address to the IP address that looked it up, IPv4 or IPv6. One looked up over
 * IPv6 answers 403 to a player that fetches it over IPv4 (one looked up over IPv4 works over
 * either). The hidden lookup browser and the world's video player can each pick either on a
 * computer that has both, and neither can be told which. So this notes what the player came
 * over when it fetches the playlists, and the screen asks (seen) when the video won't load.
 *
 * The three are in one folder, as the master playlist points at the others by relative address.
 * @module server/youtube/hls
 */

import crypto = require('crypto');
import zlib = require('zlib');
import express = require('express');
import type { Express, NextFunction, Request, Response } from 'express';

type ByteRange = [number, number];
type FragmentRef = [number, number];

interface HlsTrack {
  u: string;
  init: ByteRange;
  idx: ByteRange;
  codecs: string;
  bw: number;
  first: number;
  refs: FragmentRef[];
  w?: number;
  h?: number;
}

interface HlsVideoTrack extends HlsTrack {
  w: number;
  h: number;
}

interface HlsSpec {
  v: HlsVideoTrack;
  a: HlsTrack;
  durMs?: number;
}

interface SeenEntry {
  client: number;
  bound: number;
  at: number;
}

interface SeenResult {
  seen: boolean;
  mismatch: boolean;
  client?: number;
  bound?: number;
}

interface KeptEntry {
  m: string;
  at: number;
}

/** The longest `m` taken: about as long as an address can be before Node refuses the request. */
const MAX_PARAM = 14000;
/** The most an unpacked `m` may be. */
const MAX_UNPACKED = 200000;
/** The most fragments one stream may have (about 8 hours of 5-second fragments). */
const MAX_REFS = 6000;
/** The most one stream's playlist may be: each fragment repeats the stream's address. */
const MAX_PLAYLIST = 16 * 1024 * 1024;
/** Per fragment, the playlist lines around its address (#EXTINF and #EXT-X-BYTERANGE), at most. */
const LINES_PER_REF = 80;

/** How long what the player came over is kept for each `m`, and for how many at most. */
const SEEN_MS = 10 * 60 * 1000, SEEN_MAX = 2000;

/**
 * How long a short name for `m` (see keep) is kept since it was last used, and for how many at most.
 * Some players refuse a long address (the AltspaceVR client's takes 4,096 characters at most), and
 * `m` can be 14,000, so the page asks for a short name when the address would be too long. Longer
 * than the longest video (MAX_REFS), as the name is used again for each playlist and each seek.
 */
const KEEP_MS = 9 * 60 * 60 * 1000, KEEP_MAX = 1000;

/** The playlists this answers, by file name. */
const PLAYLISTS = new Map<string, 'master' | 'video' | 'audio'>([
  ['master.m3u8', 'master'],
  ['video.m3u8', 'video'],
  ['audio.m3u8', 'audio']
]);

/** A whole number from 0 up to the largest a byte offset can safely be. */
function isCount(n: unknown): n is number {
  return Number.isSafeInteger(n) && (n as number) >= 0;
}

/** A [start, end] byte range. */
function isRange(r: unknown): r is ByteRange {
  return Array.isArray(r) && r.length === 2 && isCount(r[0]) && isCount(r[1]) && r[1] >= r[0];
}

/**
 * True for an https address on googlevideo.com (or one of its hosts): the only place these
 * playlists may point, so the endpoint can't be made to write playlists for anywhere else.
 * @param {string} u
 */
function isGoogleVideo(u: unknown): u is string {
  if (typeof u !== 'string' || u.length > 4000) return false;
  try {
    const url = new URL(u);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password
      && (host === 'googlevideo.com' || host.endsWith('.googlevideo.com'));
  } catch (e) {
    return false;
  }
}

/**
 * One stream from the spec, checked, or null.
 * @param {Object} t - { u, init, idx, codecs, bw, first, refs, w?, h? }
 * @param {boolean} video - Whether it's the video stream, which also has w and h.
 */
function checkTrack(t: unknown, video: true): HlsVideoTrack | null;
function checkTrack(t: unknown, video: false): HlsTrack | null;
function checkTrack(t: unknown, video: boolean): HlsTrack | null {
  if (!t || typeof t !== 'object') return null;
  const track = t as Partial<HlsTrack>;
  if (!isGoogleVideo(track.u)) return null;
  if (!isRange(track.init) || !isRange(track.idx) || !isCount(track.first) || !isCount(track.bw)) return null;
  if (typeof track.codecs !== 'string' || !/^[A-Za-z0-9.]{1,40}$/.test(track.codecs)) return null;
  if (!Array.isArray(track.refs) || !track.refs.length || track.refs.length > MAX_REFS) return null;
  if (track.refs.length * (Buffer.byteLength(safeUri(track.u)) + LINES_PER_REF) > MAX_PLAYLIST) return null;
  if (!track.refs.every((r): r is FragmentRef => Array.isArray(r) && r.length === 2 && isCount(r[0]) && r[0] > 0 && isCount(r[1]) && r[1] > 0)) return null;
  if (video && !(isCount(track.w) && track.w > 0 && isCount(track.h) && track.h > 0)) return null;
  // The last fragment's end, as each fragment's offset is the sum of those before it.
  if (!isCount(track.refs.reduce((end, r) => end + r[0], track.first))) return null;
  return track as HlsTrack;
}

/**
 * Unpacks and checks `m`: JSON, deflated (raw), in unpadded base64url. Null when it isn't a spec.
 * @param {string} m
 * @returns {{v: Object, a: Object, durMs?: number}|null}
 */
function unpack(m: unknown): HlsSpec | null {
  if (typeof m !== 'string' || !m || m.length > MAX_PARAM || !/^[A-Za-z0-9_-]+$/.test(m)) return null;
  let spec: unknown;
  try {
    const raw = zlib.inflateRawSync(Buffer.from(m, 'base64url'), { maxOutputLength: MAX_UNPACKED });
    spec = JSON.parse(raw.toString('utf8'));
  } catch (e) {
    return null;
  }
  if (!spec || typeof spec !== 'object') return null;
  const candidate = spec as Partial<HlsSpec>;
  if (!checkTrack(candidate.v, true) || !checkTrack(candidate.a, false)) return null;
  return candidate as HlsSpec;
}

/** An address as an HLS attribute's quoted value, or a URI line: nothing that ends either. */
function safeUri(u: string): string {
  return String(u).replace(/["\r\n]/g, encodeURIComponent);
}

/** A stream's peak bitrate, in bits a second: its busiest segment (as joined), by its size and length. */
function peakBandwidth(t: HlsTrack): number {
  return Math.ceil(t.refs.reduce((max, [size, ms]) => Math.max(max, size * 8000 / ms), 0));
}

/**
 * The master playlist: the video stream, with the sound as its audio group.
 * @param {Object} spec
 * @param {string} m - The parameter, as it came (the other two playlists get it too).
 * @param {string} [ref] - What the other two playlists' addresses carry: `m=…`, or `k=…` when it
 *   came by its short name.
 */
function masterPlaylist(spec: HlsSpec, m: string, ref = `m=${m}`): string {
  const { v, a } = spec;
  return [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-INDEPENDENT-SEGMENTS',
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="audio.m3u8?${ref}"`,
    `#EXT-X-STREAM-INF:BANDWIDTH=${peakBandwidth(v) + peakBandwidth(a)},CODECS="${v.codecs},${a.codecs}",RESOLUTION=${v.w}x${v.h},AUDIO="a"`,
    `video.m3u8?${ref}`,
    ''
  ].join('\n');
}

/**
 * One stream's playlist: its init section, then each fragment as a byte range of the same file.
 * @param {Object} t - The stream (spec.v or spec.a).
 */
function mediaPlaylist(t: HlsTrack): string {
  const u = safeUri(t.u);
  const longest = t.refs.reduce((max, r) => Math.max(max, r[1]), 0);
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    `#EXT-X-TARGETDURATION:${Math.max(1, Math.ceil(longest / 1000))}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-INDEPENDENT-SEGMENTS',
    `#EXT-X-MAP:URI="${u}",BYTERANGE="${t.init[1] - t.init[0] + 1}@${t.init[0]}"`
  ];
  let offset = t.first;
  for (const [size, ms] of t.refs) {
    lines.push(`#EXTINF:${(ms / 1000).toFixed(3)},`, `#EXT-X-BYTERANGE:${size}@${offset}`, u);
    offset += size;
  }
  lines.push('#EXT-X-ENDLIST', '');
  return lines.join('\n');
}

/**
 * 4 or 6 for an IP address (an IPv4 address written as IPv6, ::ffff:1.2.3.4, is 4), 0 for anything else.
 * @param {string} ip
 */
function familyOf(ip: unknown): number {
  const s = String(ip || '').trim();
  if (/^(::ffff:)?\d{1,3}(\.\d{1,3}){3}$/i.test(s)) return 4;
  return /^[0-9a-f:]+$/i.test(s) && s.includes(':') ? 6 : 0;
}

/** Which kind of IP address a googlevideo address is tied to (its `ip`), or 0. */
function boundFamily(u: string): number {
  try { return familyOf(new URL(u).searchParams.get('ip')); } catch (e) { return 0; }
}

/**
 * The address the request came from: Cloudflare's note of it when it's in front (the hop before
 * this server is then Cloudflare), else Express's (behind Render's proxy, see app.js).
 * Only this viewer's own screen acts on what this says, so a made-up header fools nobody else.
 */
function clientAddress(req: Request): string {
  return String(req.get('cf-connecting-ip') || req.ip || (req.socket && req.socket.remoteAddress) || '');
}

/** What the world's player came over, by a hash of `m`: { client, bound, at }. */
const seen = new Map<string, SeenEntry>();
const seenKey = (m: string): string => crypto.createHash('sha256').update(m).digest('base64url');

function noteSeen(m: string, spec: HlsSpec, req: Request): void {
  const now = Date.now();
  for (const [k, v] of seen) { if (now - v.at < SEEN_MS) break; seen.delete(k); }
  const key = seenKey(m);
  const client = familyOf(clientAddress(req));
  const prev = seen.get(key);
  seen.delete(key);
  // IPv4 once is enough: a player that came over IPv4 for one playlist may well for the video.
  seen.set(key, { client: prev && prev.client === 4 ? 4 : client, bound: boundFamily(spec.v.u), at: now });
  while (seen.size > SEEN_MAX) {
    const oldest = seen.keys().next();
    if (oldest.done) break;
    seen.delete(oldest.value);
  }
}

/**
 * Whether the playlists for `m` were fetched, and over IPv4 while the addresses are tied to IPv6:
 * those the world's player can't play (YouTube answers 403).
 * @param {string} m
 * @returns {{seen: boolean, mismatch: boolean, client?: number, bound?: number}}
 */
function seenFor(m: string): SeenResult {
  const v = seen.get(seenKey(m));
  if (!v || Date.now() - v.at >= SEEN_MS) return { seen: false, mismatch: false };
  return { seen: true, mismatch: v.bound === 6 && v.client === 4, client: v.client, bound: v.bound };
}

/**
 * FVP_HLS_DEBUG=1 logs each playlist the world's player asks for: which one, by ?m= or ?k=, over
 * IPv4 or IPv6 (never the address itself), what the stream's addresses are tied to, its player's
 * user agent, and what was sent back, or why it was refused. Off by default: it's a line per request.
 */
const DEBUG = process.env.FVP_HLS_DEBUG === '1';

function debugLog(
  req: Request,
  name: 'master' | 'video' | 'audio',
  ref: string,
  spec: HlsSpec | null,
  bytes: number,
  refused: string
): void {
  const family = familyOf(clientAddress(req));
  // By the request, not ref, which is empty for a short name this server doesn't have.
  const k = typeof req.query.k === 'string' && req.query.k;
  // Only a well-formed name is shown (its start): anything else, a line break included, isn't.
  const via = k ? (/^[A-Za-z0-9_-]{43}$/.test(k) ? `?k=${k.slice(0, 8)}...` : '?k= (not a valid name)')
    : `?m= (${String(req.query.m || '').length} characters)`;
  const from = `over ${family ? `IPv${family}` : 'an unknown IP'}, user agent ${JSON.stringify(String(req.get('user-agent') || '').slice(0, 120))}`;
  if (refused) {
    console.warn(`[yt-hls] ${name}.m3u8 ${via} ${from}: refused, ${refused}.`);
    return;
  }
  const s = spec!;
  const t = name === 'audio' ? s.a : s.v;
  const ipName = (n: number): string => (n ? `IPv${n}` : 'no IP');
  // Each stream's own: the master playlist names both when they differ.
  const bv = boundFamily(s.v.u), ba = boundFamily(s.a.u);
  const bound = name === 'master' ? (bv === ba ? ipName(bv) : `${ipName(bv)} (video) and ${ipName(ba)} (audio)`) : ipName(boundFamily(t.u));
  const what = name === 'master'
    ? `${s.v.w}x${s.v.h}, ${s.v.codecs} + ${s.a.codecs}`
    : `${t.refs.length} fragments, ${Math.round(t.refs.reduce((sum, r) => sum + r[1], 0) / 1000)}s, from ${new URL(t.u).hostname}`;
  console.log(`[yt-hls] ${name}.m3u8 ${via} ${from}, tied to ${bound}: ${what}, ${bytes} bytes sent.`);
}

/** Short names for `m` (see KEEP_MS), by the same hash as `seen`: { m, at }. */
const kept = new Map<string, KeptEntry>();

/** A short name for `m`, kept KEEP_MS since it was last used. */
function keep(m: string): string {
  const now = Date.now();
  for (const [k, v] of kept) { if (now - v.at < KEEP_MS) break; kept.delete(k); }
  const key = seenKey(m);
  kept.delete(key);
  kept.set(key, { m, at: now });
  while (kept.size > KEEP_MAX) {
    const oldest = kept.keys().next();
    if (oldest.done) break;
    kept.delete(oldest.value);
  }
  return key;
}

/**
 * The `m` a playlist request is for, and what its playlists' addresses carry: by its short name
 * (?k=, see keep), which counts as using it, or as it came (?m=). m is '' for a name not kept.
 */
function requested(req: Request): { m: string; ref: string } {
  const k = typeof req.query.k === 'string' ? req.query.k : '';
  if (k) {
    const v = /^[A-Za-z0-9_-]{43}$/.test(k) ? kept.get(k) : null;
    if (!v || Date.now() - v.at >= KEEP_MS) return { m: '', ref: '' };
    kept.delete(k);
    v.at = Date.now();
    kept.set(k, v);
    return { m: v.m, ref: `k=${k}` };
  }
  const m = typeof req.query.m === 'string' ? req.query.m : '';
  return { m, ref: `m=${m}` };
}

/**
 * Adds the playlist routes to the Express app.
 * @param {import('express').Express} app
 */
function setupRoutes(app: Express): void {
  // Asked by the space page, which is on the world's own site.
  app.get('/yt-hls/seen', (req: Request, res: Response) => {
    const m = typeof req.query.m === 'string' ? req.query.m : '';
    res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    if (!unpack(m)) { res.status(400).json({ error: 'Not a YouTube stream this server can describe.' }); return; }
    res.json(seenFor(m));
  });
  // Asked by the space page too, before giving the world's player a playlist address that would be too long.
  // POSTed, `m` as the plain-text body (a simple request, so no preflight): `m` is long, and a proxy
  // in front of this server may refuse an address that long (nginx's default is 8 KB). GET with
  // ?m= stays for pages from before that.
  const answerKeep = (m: string, res: Response): void => {
    res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    if (!unpack(m)) { res.status(400).json({ error: 'Not a YouTube stream this server can describe.' }); return; }
    res.json({ k: keep(m) });
  };
  app.get('/yt-hls/keep', (req: Request, res: Response) => answerKeep(typeof req.query.m === 'string' ? req.query.m : '', res));
  app.post(
    '/yt-hls/keep',
    express.text({ type: () => true, limit: MAX_PARAM + 1024 }),
    (req: Request, res: Response) => answerKeep(typeof req.body === 'string' ? req.body.trim() : '', res),
    // A body too big or unreadable is refused quietly, without Express's stack trace in the log.
    // eslint-disable-next-line no-unused-vars
    (err: unknown, req: Request, res: Response, next: NextFunction) => {
      const e = err as { status?: number } | null;
      res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
      res.status(e && e.status === 413 ? 413 : 400).json({ error: 'Not a YouTube stream this server can describe.' });
    }
  );
  app.get('/yt-hls/:file', (req: Request, res: Response, next: NextFunction) => {
    const file = typeof req.params.file === 'string' ? req.params.file : '';
    const name = PLAYLISTS.get(file);
    if (!name) { next(); return; }
    const { m, ref } = requested(req);
    const spec = unpack(m);
    res.set('Cache-Control', 'no-store');
    if (!spec) {
      if (DEBUG) debugLog(req, name, ref, null, 0, typeof req.query.k === 'string' && !m ? 'a short name this server no longer has' : 'not a stream it can describe');
      res.status(400).type('text/plain').send('Not a YouTube stream this server can describe.');
      return;
    }
    noteSeen(m, spec, req);
    const body = name === 'master' ? masterPlaylist(spec, m, ref) : mediaPlaylist(name === 'video' ? spec.v : spec.a);
    if (DEBUG) debugLog(req, name, ref, spec, Buffer.byteLength(body), '');
    res.set('Content-Type', 'application/vnd.apple.mpegurl').send(body);
  });
}

export = { setupRoutes, unpack, masterPlaylist, mediaPlaylist, familyOf, seenFor };
