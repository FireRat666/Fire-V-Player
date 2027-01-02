// Caption track listing, picking, timedtext json3 fetching, and per-video caption cache.

import type { YouTubeCaptionCue, YouTubeTrackEntry } from '../shared';
import {
  CAPTIONS_TIMEOUT_MS,
  MAX_CUES,
  MAX_CUE_CHARS,
  MAX_CUE_TEXT,
  PLAYER_CACHE_MS
} from './resolve-constants';
import type {
  CaptionCacheEntry,
  YtCaptionTrackRaw,
  YtPlayerResponse,
  YtResolveState
} from './resolve-types';

interface TimedTextSeg {
  utf8?: string;
}

interface TimedTextEvent {
  tStartMs?: number | string;
  dDurationMs?: number | string;
  segs?: TimedTextSeg[];
}

interface TimedTextJson3 {
  events?: TimedTextEvent[];
}

export function captionTrackList(json: YtPlayerResponse | null | undefined): YtCaptionTrackRaw[] {
  return (((json && json.captions) || {}).playerCaptionsTracklistRenderer || {}).captionTracks || [];
}

// Its vssId, else as player.js names it (".en", "a.en" for automatic ones), so a choice holds on either player.
export function captionTrackId(t: YtCaptionTrackRaw | null | undefined): string {
  if (!t) return '';
  if (t.vssId) return String(t.vssId);
  return t.languageCode ? (t.kind === 'asr' ? 'a' : '') + '.' + String(t.languageCode) : '';
}

// The captions' languages, for the viewer to choose from.
export function captionTracks(json: YtPlayerResponse | null | undefined): YouTubeTrackEntry[] {
  return captionTrackList(json).map(function (t) {
    var n = t.name || {};
    var name = n.simpleText || (Array.isArray(n.runs) ? n.runs.map(function (r) { return (r && r.text) || ''; }).join('') : '');
    return { id: captionTrackId(t), name: String(name || t.languageCode || '?').slice(0, 80) };
  }).filter(function (t) { return !!t.id; });
}

// The track to show: the one chosen (`want`, its vssId) when it's there, else an English one.
export function pickCaption(json: YtPlayerResponse | null | undefined, want: string): YtCaptionTrackRaw | null {
  var list = captionTrackList(json);
  var chosen = want ? list.filter(function (t) { return captionTrackId(t) === want; })[0] : null;
  if (chosen) return chosen;
  var en = list.filter(function (t) { return /^en/i.test(String(t.languageCode || '')); });
  var own = function (ts: YtCaptionTrackRaw[]): YtCaptionTrackRaw | undefined {
    return ts.filter(function (t) { return t.kind !== 'asr'; })[0];
  };
  return own(en) || en[0] || own(list) || list[0] || null;
}

export function fetchCaptions(pick: YtCaptionTrackRaw | null): Promise<YouTubeCaptionCue[] | null> {
  if (!pick) return Promise.resolve([]); // none to show
  var url = String(pick.baseUrl || '');
  // A track whose address isn't YouTube's captions one can't be had (null), as in captionsOnly.
  if (!/^(https:\/\/www\.youtube\.com)?\/api\/timedtext\?/.test(url)) return Promise.resolve(null);
  // Stopped at the deadline (asking and reading alike), so a stalled one isn't left running.
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, CAPTIONS_TIMEOUT_MS);
  var got: Promise<YouTubeCaptionCue[] | null> = fetch(url + '&fmt=json3', { credentials: 'omit', signal: controller.signal })
    .then(function (r) { return r.ok ? r.json() as Promise<TimedTextJson3 | null> : null; })
    .then(function (js) {
      if (!js) return null;
      var cues: YouTubeCaptionCue[] = [];
      var chars = 0;
      ((js && js.events) || []).forEach(function (e) {
        if (!e || !e.segs || cues.length >= MAX_CUES || chars > MAX_CUE_CHARS) return;
        var text = e.segs.map(function (s) { return String((s && s.utf8) || ''); }).join('').replace(/[ \t]*\n[ \t]*/g, '\n').trim().slice(0, MAX_CUE_TEXT);
        if (!text) return;
        chars += text.length;
        cues.push([Math.max(0, Number(e.tStartMs) || 0), Math.max(0, Number(e.dDurationMs) || 0), text]);
      });
      return cues;
    });
  // null: they couldn't be had (they failed, or took too long), as opposed to none.
  return got.catch(function () { return null; }).finally(function () { clearTimeout(timer); });
}

// Each by video and the track chosen ('' for pickCaption's), for that player answer only: the
// track picked ({ pick, p }: the track, and a promise of its cues), kept with its cues.
export function captionsFor(
  state: YtResolveState,
  id: string,
  json: YtPlayerResponse,
  want: string
): { pick: YtCaptionTrackRaw | null; p: Promise<YouTubeCaptionCue[] | null> } {
  var key = id + '|' + (want || '');
  var hit = state.captionCache[key];
  if (hit && hit.p && hit.json === json && Date.now() - hit.at < PLAYER_CACHE_MS) {
    return { pick: hit.pick, p: hit.p };
  }
  Object.keys(state.captionCache).forEach(function (k) {
    if (Date.now() - state.captionCache[k].at >= PLAYER_CACHE_MS) delete state.captionCache[k];
  });
  // One that failed or timed out (null) isn't kept, so the next lookup asks again.
  var entry: CaptionCacheEntry = { at: Date.now(), json: json, pick: pickCaption(json, want) };
  // null (couldn't be had) is passed on, so the lookup says capsLate and the world asks again.
  var p = fetchCaptions(entry.pick).then(function (cues) {
    if (cues === null && state.captionCache[key] === entry) delete state.captionCache[key];
    return cues;
  });
  entry.p = p;
  state.captionCache[key] = entry;
  return { pick: entry.pick, p: p };
}
