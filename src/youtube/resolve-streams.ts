// Stream selection (H.264 video ladder, AAC audio & dubbing track choice),
// track metadata building, fragment joining, deflate-raw packing, and IP family detection.

import type { YouTubeTrackEntry } from '../shared';
import {
  JOINS,
  LINES_PER_REF,
  MAX_PARAM,
  MAX_PLAYLIST,
  MAX_REFS,
  MAX_UNPACKED,
  QUALITIES
} from './resolve-constants';
import type {
  AudioAltsList,
  AudioSelection,
  PackedStreamSpec,
  PackedTrack,
  SidxData,
  SidxRef,
  YtAdaptiveFormat
} from './resolve-types';

export function playlistFits(t: PackedTrack): boolean {
  return t.refs.length * (new TextEncoder().encode(String(t.u)).length + LINES_PER_REF) <= MAX_PLAYLIST;
}

export function labelOf(f: YtAdaptiveFormat): number {
  var q = parseInt(f.qualityLabel == null ? '' : String(f.qualityLabel), 10);
  return Number.isFinite(q) ? q : Number(f.height) || 0;
}

export function hasRanges(f: YtAdaptiveFormat | null | undefined): boolean {
  return !!(f && f.url && f.indexRange && f.initRange);
}

// The video stream: H.264 in MP4, as sharp as allowed. By the label, not the height (a widescreen
// film's "1080p" is 1920x804), and never taller than wide (Shorts, which a 16:9 screen stretches).
// Within a quality, the lowest frame rate, then the lowest bitrate.
// Every usable stream, the best choice first, then the rest of that quality, then
// the qualities below: a stream whose index won't load is passed over for the next (see resolve).
export function videoChoices(formats: YtAdaptiveFormat[], maxHeight: number): YtAdaptiveFormat[] {
  var usable = formats.filter(function (f) {
    return hasRanges(f) && /^video\/mp4/.test(f.mimeType || '') && /avc1/.test(f.mimeType || '')
      && !(Number(f.width) < Number(f.height));
  });
  var ladder = QUALITIES.filter(function (q) { return q <= maxHeight; });
  if (!ladder.length) ladder = [QUALITIES[QUALITIES.length - 1]];
  var out: YtAdaptiveFormat[] = [];
  ladder.forEach(function (q) {
    var at = usable.filter(function (f) { return labelOf(f) === q; });
    at.sort(function (a, b) {
      return (Number(a.fps) || 0) - (Number(b.fps) || 0) || (Number(a.bitrate) || 0) - (Number(b.bitrate) || 0);
    });
    out = out.concat(at);
  });
  return out;
}

// The sound: AAC in MP4 (itag 140). A video YouTube has dubbed has one for each language, each
// with its audioTrack, and YouTube may list a dubbed one first (or call it the default, for a
// viewer it takes to speak that language), so the original is looked for: "acont=original" in
// the address's xtags, as YouTube's own player marks it, then audioIsDefault, then any not
// marked dubbed or described. The track the viewer chose (`want`, an audioTrack id) comes first
// when it's there. Within a track, the one without YouTube's loudness levelling (isDrc).
export function audioMarks(f: YtAdaptiveFormat): { acont: string; isDefault: boolean } {
  var x = '';
  try { x = new URL(String(f.url || '')).searchParams.get('xtags') || ''; } catch (e) {}
  var acont = /(?:^|:)acont=([a-z-]+)/.exec(x);
  return { acont: acont ? acont[1] : '', isDefault: !!(f.audioTrack && f.audioTrack.audioIsDefault) };
}

export function audioRank(f: YtAdaptiveFormat): number {
  var k = audioMarks(f);
  if (k.acont === 'original') return 0;
  if (k.isDefault && k.acont !== 'dubbed' && k.acont !== 'dubbed-auto' && k.acont !== 'descriptive') return 1;
  if (!k.acont) return 2;
  return k.isDefault ? 3 : 4;
}

export function audioTrackId(f: YtAdaptiveFormat | null | undefined): string {
  return String((f && f.audioTrack && f.audioTrack.id) || '');
}

export function audioChoice(formats: YtAdaptiveFormat[], want: string): AudioSelection {
  var aac = formats.filter(function (f) { return Number(f.itag) === 140 && hasRanges(f); });
  var ranked = aac.map(function (f, i) { return { f: f, i: i, r: audioRank(f) }; });
  ranked.sort(function (x, y) { return x.r - y.r || (x.f.isDrc ? 1 : 0) - (y.f.isDrc ? 1 : 0) || x.i - y.i; });
  var best = ranked.map(function (x) { return x.f; });
  // '-': the stream with no track name (one that played while the others have names), as the
  // world asks for it again (native-video.js UNLABELLED_AUDIO); '' is none chosen.
  var chosen = want === '-' ? best.filter(function (f) { return !audioTrackId(f); })[0] || null
    : want ? best.filter(function (f) { return audioTrackId(f) === want; })[0] : null;
  // A stream with no track name is '-' while others have names (an unnamed original beside its
  // dubs), so it can be chosen and asked for again; with none named, there's nothing to choose.
  var named = best.some(function (f) { return !!audioTrackId(f); });
  var idOf = function (f: YtAdaptiveFormat | null | undefined): string {
    return f ? audioTrackId(f) || (named ? '-' : '') : '';
  };
  // Each track once (its best stream), for the viewer to choose from: none when there's just one.
  var seen: Record<string, boolean> = {};
  var tracks: YouTubeTrackEntry[] = [];
  best.forEach(function (f) {
    var id = idOf(f);
    if (!id || seen[id]) return;
    seen[id] = true;
    var marks = audioMarks(f);
    var name = f.audioTrack && f.audioTrack.displayName ? f.audioTrack.displayName : marks.acont === 'original' || id === '-' ? 'Original' : id;
    tracks.push({ id: id, name: String(name).slice(0, 80), original: marks.acont === 'original' });
  });
  var a = chosen || best[0];
  // To try in turn if a stream's index won't load (at most 4, see firstAudio): that track's
  // streams, best first (its levelled one, isDrc, too). For a chosen track other than the usual
  // one, the tries it doesn't use go to the usual sound's streams, at least one (the world then
  // tells the viewer their choice didn't load).
  var streamsOf = function (f: YtAdaptiveFormat | undefined): YtAdaptiveFormat[] {
    return f ? best.filter(function (g) { return audioTrackId(g) === audioTrackId(f); }) : [];
  };
  var own = streamsOf(a);
  var usual = chosen && best[0] && audioTrackId(best[0]) !== audioTrackId(chosen) ? streamsOf(best[0]) : [];
  // Other tracks' streams after those, while tries are left (chosen first, then the usual sound).
  var others = best.filter(function (f) {
    return !!(a && audioTrackId(f) !== audioTrackId(a) && (!usual.length || audioTrackId(f) !== audioTrackId(best[0])));
  });
  // The usual sound (chosen or not): at most 3 of its own when there's another sound, so one of those gets a try.
  var mine = own.slice(0, usual.length || others.length ? 3 : 4);
  // With none chosen, tries the usual sound's streams leave go to the other tracks' (in the same
  // order), so a dubbed video whose original won't load plays with another sound before the browser.
  // The same when the one chosen is the usual sound.
  // Where the usual sound's tries start (none: -1), for firstAudio to keep time for them; and,
  // for the usual sound (chosen or not), where another track's start (the usual sound still first).
  var alts: AudioAltsList = Object.assign(mine.concat(usual, others).slice(0, 4), {
    usualAt: usual.length ? mine.length : -1,
    otherAt: !usual.length && others.length ? mine.length : -1
  });
  return { a: a, alts: alts, tracks: tracks.length > 1 ? tracks : [], id: idOf(a), idOf: idOf };
}

export function track(f: YtAdaptiveFormat, sidx: SidxData, video: boolean): PackedTrack {
  var codecs = /codecs="([^"]+)"/.exec(f.mimeType || '');
  var initRange = f.initRange!;
  var indexRange = f.indexRange!;
  var t: PackedTrack = {
    u: String(f.url || ''),
    init: [Number(initRange.start), Number(initRange.end)],
    idx: [Number(indexRange.start), Number(indexRange.end)],
    codecs: codecs ? codecs[1].replace(/\s+/g, '') : (video ? 'avc1.4d401f' : 'mp4a.40.2'),
    bw: Number(f.bitrate) || 0,
    first: sidx.first,
    refs: sidx.refs
  };
  if (video) { t.w = Number(f.width) || 0; t.h = Number(f.height) || 0; }
  return t;
}

// JSON, deflated (raw), as unpadded base64url: the server's `m` parameter.
export function pack(spec: PackedStreamSpec): Promise<string> {
  if (typeof CompressionStream !== 'function') return Promise.reject(new Error("This browser can't compress the stream's details."));
  var stream = new Blob([JSON.stringify(spec)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Response(stream).arrayBuffer().then(function (buf) {
    var bytes = new Uint8Array(buf);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      var end = Math.min(i + 0x8000, bytes.length);
      var chunk: number[] = [];
      for (var j = i; j < end; j++) chunk.push(bytes[j]);
      bin += String.fromCharCode.apply(null, chunk);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  });
}

// Each `k` fragments in a row as one segment: their sizes and lengths added up.
export function joinRefs(refs: SidxRef[], k: number): SidxRef[] {
  if (k <= 1) return refs;
  var out: SidxRef[] = [];
  for (var i = 0; i < refs.length; i += k) {
    var size = 0;
    var ms = 0;
    for (var j = i; j < Math.min(i + k, refs.length); j++) { size += refs[j][0]; ms += refs[j][1]; }
    out.push([size, ms]);
  }
  return out;
}

// Packs the spec, joining fragments as much as it takes to fit (see JOINS).
export function packToFit(spec: PackedStreamSpec, log: (msg: string) => void, i?: number): Promise<string> {
  var idx = i || 0;
  var k = JOINS[idx];
  var joined: PackedStreamSpec = {
    v: Object.assign({}, spec.v, { refs: joinRefs(spec.v.refs, k) }),
    a: Object.assign({}, spec.a, { refs: joinRefs(spec.a.refs, k) }),
    durMs: spec.durMs
  };
  var fits = joined.v.refs.length <= MAX_REFS && joined.a.refs.length <= MAX_REFS
    && playlistFits(joined.v) && playlistFits(joined.a)
    && new TextEncoder().encode(JSON.stringify(joined)).length <= MAX_UNPACKED;
  return (fits ? pack(joined) : Promise.resolve(null)).then(function (m) {
    if (m && m.length <= MAX_PARAM) {
      if (k > 1) log('Joined each ' + k + ' fragments to fit.');
      return m;
    }
    if (idx + 1 >= JOINS.length) throw new Error("It's too long to play on the world's video player.");
    return packToFit(spec, log, idx + 1);
  });
}

// Which kind of IP address YouTube tied the stream to (4 or 6), from its `ip`: logged by the
// world, as one tied to IPv6 doesn't play for a player that fetches it over IPv4.
export function ipFamily(u: string | undefined): number {
  var ip = '';
  try { ip = new URL(String(u || '')).searchParams.get('ip') || ''; } catch (e) {}
  return ip.indexOf(':') >= 0 ? 6 : /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? 4 : 0;
}
