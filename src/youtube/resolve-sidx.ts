// Fragment index (sidx box) parser, googlevideo alr=yes redirect follower,
// fallback server retry, and bounded video/audio stream index probing.

import {
  INDEX_MIN_MS,
  INDEX_TIMEOUT_MS,
  MAX_HOPS,
  USUAL_RESERVE_MS,
  errorText,
  isAbortError
} from './resolve-constants';
import { labelOf } from './resolve-streams';
import type {
  AudioAltsList,
  ResolvedStreamIndex,
  SidxData,
  SidxRef,
  YtAdaptiveFormat
} from './resolve-types';

// The first sidx box in buf (which starts at byte idxStart of the file): each fragment's size in
// bytes and length in ms, and the byte where the first one starts.
export function parseSidx(buf: ArrayBuffer, idxStart: number): SidxData | null {
  var dv = new DataView(buf);
  var off = 0;
  while (off + 8 <= dv.byteLength) {
    var size = dv.getUint32(off);
    var type = String.fromCharCode(dv.getUint8(off + 4), dv.getUint8(off + 5), dv.getUint8(off + 6), dv.getUint8(off + 7));
    if (type === 'sidx') break;
    if (size < 8) return null;
    off += size;
  }
  if (off + 8 > dv.byteLength) return null;
  var boxSize = dv.getUint32(off);
  if (boxSize < 8 || off + boxSize > dv.byteLength) return null; // cut short: asked for again
  var q = off + 8;
  var version = dv.getUint8(q); q += 8;            // version + flags, reference_ID
  var timescale = dv.getUint32(q); q += 4;
  if (!timescale) return null;
  var firstOffset: number;
  if (version === 0) { q += 4; firstOffset = dv.getUint32(q); q += 4; }
  else { q += 8; firstOffset = Number(dv.getBigUint64(q)); q += 8; }
  q += 2;                                           // reserved
  var count = dv.getUint16(q); q += 2;
  var refs: SidxRef[] = [];
  for (var i = 0; i < count && q + 12 <= off + boxSize; i++) {
    // A reference to another sidx (its top bit set), not to a fragment: not an index this reads.
    if (dv.getUint32(q) >>> 31) return null;
    refs.push([dv.getUint32(q) & 0x7fffffff, Math.max(1, Math.round(dv.getUint32(q + 4) * 1000 / timescale))]);
    q += 12;
  }
  // Every fragment it lists, or none: a partial index would cut the video short.
  return refs.length && refs.length === count ? { first: idxStart + off + boxSize + firstOffset, refs: refs } : null;
}

// The stream's address on its next server, as YouTube's own player falls back to it: the server
// named second in `mn`, as rr<fvip>---<server>, marked fallback_count=1. Null when it names none.
export function fallbackUrl(url: string | undefined): string | null {
  try {
    var u = new URL(String(url || ''));
    var p = u.searchParams;
    var next = String(p.get('mn') || '').split(',')[1];
    var fvip = p.get('fvip');
    if (!next || !/^[a-z0-9-]+$/i.test(next) || !/^\d+$/.test(fvip || '') || p.get('fallback_count')) return null;
    u.hostname = 'rr' + fvip + '---' + next + '.googlevideo.com';
    p.set('fallback_count', '1');
    return u.href;
  } catch (e) { return null; }
}

// The address an alr=yes answer names in its body, or null when it's the index itself (a sidx box
// never starts with "https://"). Only another of YouTube's stream servers is followed, and with
// the same byte range.
export function redirectTarget(buf: ArrayBuffer, range: string): string | null {
  var head = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
  var headStr = '';
  for (var i = 0; i < head.length; i++) headStr += String.fromCharCode(head[i]);
  if (headStr !== 'https://') return null;
  var u: URL;
  try {
    u = new URL(new TextDecoder().decode(buf).trim());
  } catch (e) { return null; }
  if (u.protocol !== 'https:' || !/\.googlevideo\.com$/i.test(u.hostname) || u.pathname !== '/videoplayback') return null;
  // The same bytes, as the answer is read from the index's start: a range it names must be
  // that one (one missing is filled in); another can't be read as this index.
  var named = u.searchParams.get('range');
  if (named && named !== range) throw new Error('The stream index moved to another byte range (' + named + ').');
  if (!named) u.searchParams.set('range', range);
  if (!u.searchParams.get('alr')) u.searchParams.set('alr', 'yes');
  return u.href;
}

export function readIndexOnce(f: YtAdaptiveFormat, deadline: number, log: (msg: string) => void): Promise<SidxData> {
  var indexRange = f.indexRange!;
  var start = Number(indexRange.start);
  var end = Number(indexRange.end);
  var range = start + '-' + end;
  // Aborting stops the request and the reading of its answer alike.
  var controller = new AbortController();
  var wait = Math.max(INDEX_MIN_MS, Math.min(INDEX_TIMEOUT_MS, (deadline || Infinity) - Date.now()));
  var timer = setTimeout(function () { controller.abort(); }, wait);
  function ask(url: string, hops: number): Promise<ArrayBuffer> {
    return fetch(url, { credentials: 'omit', signal: controller.signal })
      .then(function (r) {
        if (!r.ok) throw new Error('The stream index answered ' + r.status + '.');
        return r.arrayBuffer();
      })
      .then(function (buf) {
        var next = redirectTarget(buf, range);
        if (!next) return buf;
        if (hops >= MAX_HOPS) throw new Error('The stream was sent on too many times.');
        log('The stream index is on another server (' + new URL(next).hostname + '), asking it there.');
        return ask(next, hops + 1);
      });
  }
  var baseUrl = String(f.url || '');
  var first = baseUrl + (/[?&]alr=/.test(baseUrl) ? '' : '&alr=yes') + '&range=' + range;
  return ask(first, 0)
    .then(function (buf) {
      var sidx = parseSidx(buf, start);
      if (!sidx) throw new Error("Couldn't read the stream's index.");
      return sidx;
    })
    .finally(function () { clearTimeout(timer); });
}

// A stream's index, asked for again once if it fails quickly: YouTube sometimes sends the request
// on to another of its servers, which the browser doesn't let this page read (the request loses
// its origin on the way), so the second try asks that next server itself, and the stream plays
// from there if it answers. One that was slow (timed out) isn't asked again, and neither is one
// with no time left before `deadline`.
export function readIndex(f: YtAdaptiveFormat, deadline: number, log: (msg: string) => void, retried?: boolean): Promise<SidxData> {
  return readIndexOnce(f, deadline, log).catch(function (e: unknown) {
    if (retried || isAbortError(e) || deadline - Date.now() < INDEX_MIN_MS + 400) throw e;
    var next = fallbackUrl(f.url);
    log('The stream index failed (' + errorText(e) + '), asking ' + (next ? 'its next server' : 'again') + '.');
    if (!next) return new Promise<void>(function (r) { setTimeout(r, 400); }).then(function () { return readIndex(f, deadline, log, true); });
    var nextUrl: string = next;
    var g = Object.assign({}, f, { url: nextUrl });
    return readIndex(g, deadline, log, true).then(function (sidx) { f.url = nextUrl; return sidx; });
  });
}

// The video stream and its index: the first of `choices` whose index loads (at most 4 tried, and
// none started past `deadline`).
export function firstVideo(choices: YtAdaptiveFormat[], deadline: number, log: (msg: string) => void, i?: number): Promise<ResolvedStreamIndex> {
  var idx = i || 0;
  var f = choices[idx];
  return readIndex(f, deadline, log).then(function (sidx) { return { f: f, sidx: sidx }; }, function (e: unknown) {
    if (idx + 1 >= Math.min(choices.length, 4) || deadline - Date.now() < INDEX_MIN_MS) throw e;
    log('Trying another stream (' + (labelOf(choices[idx + 1]) || '?') + 'p) instead.');
    return firstVideo(choices, deadline, log, idx + 1);
  });
}

// The sound stream and its index: the first of `alts` (see audioChoice) whose index loads.
// A chosen track's tries stop USUAL_RESERVE_MS early, so a stalled one leaves time for the
// usual sound's (alts.usualAt): a whole try (INDEX_MIN_MS) and the moments a timed-out try takes
// to give way to it. With no other sound to fall back on, they get all of it.
export function firstAudio(alts: AudioAltsList, deadline: number, log: (msg: string) => void, i?: number): Promise<ResolvedStreamIndex> {
  var idx = i || 0;
  // The usual sound's tries keep the same time for another track's (alts.otherAt), but only when
  // both fit at the outset: a whole try of its own (INDEX_TIMEOUT_MS) and the reserve; else it
  // gets all of it. Decided once (alts.reserve), so later tries keep to it.
  if (alts.reserve === undefined) alts.reserve = alts.usualAt > 0 || (alts.otherAt > 0 && deadline - Date.now() >= INDEX_TIMEOUT_MS + USUAL_RESERVE_MS);
  var at = alts.usualAt > 0 ? alts.usualAt : alts.otherAt > 0 && alts.reserve ? alts.otherAt : -1;
  var until = function (k: number): number { return at > 0 && k < at ? deadline - USUAL_RESERVE_MS : deadline; };
  // No time left for the chosen track's first try either: straight to the usual sound's.
  if (idx === 0 && alts.usualAt > 0 && until(0) - Date.now() < INDEX_MIN_MS && deadline - Date.now() >= INDEX_MIN_MS) idx = alts.usualAt;
  var f = alts[idx];
  return readIndex(f, until(idx), log).then(function (sidx) { return { f: f, sidx: sidx }; }, function (e: unknown) {
    var next = idx + 1;
    // No time for another of the chosen track's: on to the usual sound's, with the full deadline.
    if (at > 0 && next < at && until(next) - Date.now() < INDEX_MIN_MS) next = at;
    if (next >= Math.min(alts.length, 4) || until(next) - Date.now() < INDEX_MIN_MS) throw e;
    log('Trying another sound stream instead.');
    return firstAudio(alts, deadline, log, next);
  });
}
