// Lookup resolution, caching, short-name registration, captions, late captions,
// seen/IPv6 check, and forget/destroy logic for public/youtube-native.js.

import type {
  YouTubeCaptionCue,
  YouTubeCaptionsResult,
  YouTubeLookupResult,
  YouTubeLookupSuccess,
  YouTubeSeenResult,
  YouTubeTrackChoice,
  YouTubeTrackEntry
} from '../shared';
import type {
  YtCaptionsForMessage,
  YtLateCaptionsMessage,
  YtResolveRequestMessage,
  YtResolveSuccessMessage
} from './messages';
import {
  CACHE_MAX,
  CACHE_MS,
  MAX_PLAYER_URL,
  PLAYER_URL_LIMIT,
  REQUEST_TIMEOUT_MS,
  SHORT_NAME_LOAD_RESERVE_MS,
  SHORT_NAME_MIN_WAIT_MS,
  SHORT_NAME_WAITS_MS,
  nativeErrorText
} from './native-constants';
import type { PendingResultPayload, YouTubeResolverInternal } from './native-types';

/**
 * Looks a video up for this viewer: the master playlist to play, or why it can't.
 */
export async function resolve(
  self: YouTubeResolverInternal,
  id: string,
  maxHeight: number,
  deadline?: number,
  choice?: YouTubeTrackChoice
): Promise<YouTubeLookupResult> {
  const audio = String((choice && choice.audio) || '');
  const caps = String((choice && choice.caps) || '');
  // Each choice of sound and captions is a lookup of its own.
  const key = `${id}@${maxHeight}@${audio}@${caps}`;
  const gen = self.generation(id);
  const cached = self.cache.get(key);
  const fresh = cached && Date.now() - cached.at < CACHE_MS ? cached.answer : null;
  // One whose captions came too late is looked up again (quick: the page keeps what it found),
  // so they come this time; that answer is kept if this one fails (unless it's been forgotten since).
  if (fresh && !fresh.capsLate) {
    // A short name (?k=) lives only in the server's memory, which a restart empties: named
    // again before it's used (the same name comes back), else YouTube is asked afresh.
    if (!/[?&]k=/.test(fresh.url)) return fresh;
    const k = await self.shortName(fresh.m, deadline);
    // Forgotten while it was named (YouTube refused its addresses): looked up afresh below.
    if (k === null && self.generation(id) === gen) {
      const direct = `${self.playlistBase()}?m=${fresh.m}`;
      return direct.length <= PLAYER_URL_LIMIT ? Object.assign({}, fresh, { url: direct }) : self.noTimeToShorten();
    }
    if (k && self.generation(id) === gen) {
      fresh.url = `${self.playlistBase()}?k=${k}`;
      return fresh;
    }
    self.cache.delete(key);
    return self.ask(id, maxHeight, key, false, deadline, audio, caps);
  }
  const found = await self.ask(id, maxHeight, key, false, deadline, audio, caps);
  if (found.ok || !fresh || self.generation(id) !== gen) return found;
  // The kept answer instead; one by a short name only once it's named again (see above).
  if (!/[?&]k=/.test(fresh.url)) return fresh;
  const k = await self.shortName(fresh.m, deadline);
  if (self.generation(id) !== gen) return found;
  if (!k) {
    // Not named again: its own address, if the client takes one that long.
    const direct = `${self.playlistBase()}?m=${fresh.m}`;
    return direct.length <= PLAYER_URL_LIMIT ? Object.assign({}, fresh, { url: direct }) : found;
  }
  fresh.url = `${self.playlistBase()}?k=${k}`;
  return fresh;
}

export async function ask(
  self: YouTubeResolverInternal,
  id: string,
  maxHeight: number,
  key: string,
  retried: boolean,
  deadline: number | undefined,
  audio: string,
  caps: string
): Promise<YouTubeLookupResult> {
  const gen = self.generation(id);
  if (!(await self.whenReady())) return { ok: false, reason: self.failed || 'The YouTube lookup page is gone.' };
  const n = ++self.n;
  const started = performance.now();
  // A retry after a forget is always fresh: the forget's marker may have gone with the first try.
  const marked = self.freshIds.delete(id);
  const fresh = marked || !!retried;
  const msg = await new Promise<PendingResultPayload>(res => {
    const timer = setTimeout(() => {
      self.pending.delete(n);
      self.handshake();
      res({ ok: false, reason: "YouTube didn't answer in time." });
    }, REQUEST_TIMEOUT_MS);
    self.pending.set(n, { resolve: res, timer });
    const req: YtResolveRequestMessage = {
      type: 'resolve',
      n,
      id,
      maxHeight,
      fresh,
      pot: self.allowsPoToken(),
      audio,
      caps
    };
    const json = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify(req) }] });
    try { self.component!.RunActions!(json); } catch (e) {
      clearTimeout(timer);
      self.pending.delete(n);
      if (marked) self.freshIds.add(id); // never asked: the next lookup still asks YouTube afresh
      res({ ok: false, reason: `Couldn't ask the lookup page: ${nativeErrorText(e)}` });
    }
  });
  if (!msg.ok) {
    // The page stops trying a PO token for the visit once it hasn't helped; kept here too, for
    // the page made again after this one is closed (see restWhenIdle, allowsPoToken).
    if (msg.botCheck && /^tried/.test(String(msg.pot || ''))) self.potFailed = true;
    // YouTube's bot check: what the PO-token try did is said too (yt-resolve.js potRetry).
    console.warn(`[YouTubeNative] ${id}: ${msg.reason}${msg.botCheck ? ` (PO token: ${msg.pot || 'no word from the lookup page'})` : ''}`);
    if (msg.botCheck && String(self.core.params['youtube-block-test']).toLowerCase() === 'true') self.testBlock(id);
    return {
      ok: false,
      reason: String(msg.reason || ''),
      unplayable: !!msg.unplayable,
      live: !!msg.live,
      shorts: !!msg.shorts,
      botCheck: !!msg.botCheck
    };
  }
  const okMsg = msg as YtResolveSuccessMessage;
  // Forgotten while it was asked (YouTube refused what it had): this answer has the old
  // addresses, so it isn't kept or used, and YouTube is asked afresh (once).
  if (self.generation(id) !== gen) {
    console.log(`[YouTubeNative] ${id}: forgotten while it was looked up, so asked again.`);
    return retried ? { ok: false, reason: 'The lookup was out of date.' } : self.ask(id, maxHeight, key, true, deadline, audio, caps);
  }
  const base = self.playlistBase();
  let url = `${base}?m=${okMsg.m}`;
  let late: YouTubeCaptionCue[] | null = null; // captions for this lookup that come while the short name is asked for
  // Too long for the world's player (see MAX_PLAYER_URL): the server's short name for it instead.
  if (url.length > MAX_PLAYER_URL) {
    self.awaitingName.set(n, null);
    let k: string | null;
    try { k = await self.shortName(String(okMsg.m), deadline); } finally {
      late = self.awaitingName.get(n) || null;
      self.awaitingName.delete(n);
    }
    // Forgotten meanwhile: as above.
    if (self.generation(id) !== gen) {
      console.log(`[YouTubeNative] ${id}: forgotten while it was looked up, so asked again.`);
      return retried ? { ok: false, reason: 'The lookup was out of date.' } : self.ask(id, maxHeight, key, true, deadline, audio, caps);
    }
    if (k === null && url.length > PLAYER_URL_LIMIT) return self.noTimeToShorten();
    if (k) url = `${base}?k=${k}`;
    else console.warn(`[YouTubeNative] ${id}: its playlist's address is ${url.length} characters, which some players refuse, and the server gave no shorter one${k === null ? ' in time' : ''}.`);
  }
  // Its captions, [startMs, durMs, text] each (see yt-resolve.js), for the world's player to show.
  const cues = late ? late : self.cleanCues(okMsg.cues);
  if (late) okMsg.capsLate = false;
  // n: which lookup it was, so captions that come later find it (see lateCaptions).
  // m: the packed streams, for asking the server what the world's player came over (see native-video.js).
  // audioTracks, captionTracks: what the viewer can choose from (see cleanTracks); audio, caption: what plays.
  const answer: YouTubeLookupSuccess = {
    ok: true,
    n,
    url,
    m: String(okMsg.m),
    height: Number(okMsg.height) || 0,
    title: String(okMsg.title || ''),
    cues,
    capsLate: !!okMsg.capsLate,
    audioTracks: self.cleanTracks(okMsg.audioTracks),
    audio: String(okMsg.audio || ''),
    captionTracks: self.cleanTracks(okMsg.captionTracks),
    caption: String(okMsg.caption || '')
  };
  if (answer.audioTracks.length) {
    const playing = answer.audioTracks.find(t => t.id === answer.audio);
    // Another than asked for: the one asked for isn't there, or its stream didn't load (audioFallback).
    const missing = audio && audio !== '-' && !answer.audioTracks.some(t => t.id === audio);
    const why = okMsg.audioFallback
      ? ` (${audio || 'the usual sound'}'s stream didn't load, so another plays)`
      : missing
        ? ` (${audio} was asked for, which it doesn't have)`
        : '';
    console.log(`[YouTubeNative] ${id}: ${answer.audioTracks.length} sound tracks, playing ${playing ? `"${playing.name}"` : answer.audio || 'the first'}${why}.`);
  }
  const ipv = Number(okMsg.ipv) === 4 || Number(okMsg.ipv) === 6 ? `, tied to IPv${okMsg.ipv}` : '';
  console.log(`[YouTubeNative] ${id}: ${answer.height}p${ipv}, ${fresh ? 'asked afresh' : 'looked up'} in ${Math.round(performance.now() - started)} ms.`);
  // Not kept without its short name: the next play asks the server for one again.
  // Nor one for a chosen sound or captions that has another: the next lookup for that choice
  // tries it again. Nor one that fell back to another sound than the one it went for (a
  // stream that failed in passing), so the next lookup tries that one again.
  if (url.length <= MAX_PLAYER_URL && !okMsg.audioFallback && (!audio || answer.audio === audio) && (!caps || answer.caption === caps)) {
    self.remember(key, answer);
  }
  return answer;
}

/**
 * Captions that came after their lookup's answer (capsLate): kept with it, and shown on the
 * screen playing that video, if it's still the one the lookup was for.
 */
export function lateCaptions(self: YouTubeResolverInternal, msg: YtLateCaptionsMessage): void {
  const id = String(msg.id || '');
  const cues = self.cleanCues(msg.cues);
  // Its lookup is still waiting for its short name, so it isn't kept yet: ask() takes them.
  if (self.awaitingName.has(msg.n)) { self.awaitingName.set(msg.n, cues); return; }
  for (const v of self.cache.values()) {
    if (v.answer && v.answer.n === msg.n) { v.answer.cues = cues; v.answer.capsLate = false; }
  }
  const screen = self.core.nativeScreen;
  if (screen && !screen.destroyed && screen.youtubeId === id && screen.lookupN === msg.n) {
    screen.cues = cues;
    screen.capsReady = true;
    // A choice carried from the screen this one replaced, the same track: kept now they've come.
    const carry = self.core.ytCapsCarry;
    if (carry && carry.id === id && screen.tracks && carry.trackId === screen.tracks.caption) {
      self.core.ytCapsCarry = null;
      self.core.chooseYouTubeTrack(id, 'caps', carry.trackId);
    }
    if (self.core.playlistPanel) self.core.playlistPanel.renderSoon(); // no Try again in Subtitles now
    console.log(`[YouTubeNative] ${id}: its captions came (${cues.length} lines).`);
  } else if (screen && !screen.destroyed && screen.youtubeId === id && screen.capsHeldN === msg.n) {
    screen.capsHeldCues = cues; // a caption change is on its way: shown if it fails
  }
}

/** A lookup's sound or caption tracks: { id, name, original } each, at most 60. */
export function cleanTracks(list: unknown): YouTubeTrackEntry[] {
  return (Array.isArray(list) ? list : [])
    .filter((t): t is { id: string; name?: unknown; original?: unknown } => !!(t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string' && (t as { id: string }).id))
    .slice(0, 60)
    .map(t => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80), original: !!t.original }));
}

/**
 * Just a video's captions, in the language this viewer chose (a caption track's id, from a
 * lookup's captionTracks): for the Subtitles choice, which doesn't need the video again.
 */
export async function captions(
  self: YouTubeResolverInternal,
  id: string,
  caps: string
): Promise<YouTubeCaptionsResult> {
  if (!(await self.whenReady())) return { ok: false, reason: self.failed || 'The YouTube lookup page is gone.' };
  const n = ++self.n;
  const msg = await new Promise<PendingResultPayload>(res => {
    const timer = setTimeout(() => {
      self.pending.delete(n);
      self.handshake(); // as in ask(): the page may have loaded again, without the script
      res({ ok: false, reason: "YouTube didn't answer in time." });
    }, REQUEST_TIMEOUT_MS);
    self.pending.set(n, { resolve: res, timer });
    const req: YtCaptionsForMessage = {
      type: 'captions-for',
      n,
      id,
      caps: String(caps || ''),
      pot: self.allowsPoToken()
    };
    const json = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify(req) }] });
    try { self.component!.RunActions!(json); } catch (e) {
      clearTimeout(timer);
      self.pending.delete(n);
      res({ ok: false, reason: `Couldn't ask the lookup page: ${nativeErrorText(e)}` });
    }
  });
  if (!msg.ok) {
    console.warn(`[YouTubeNative] ${id}: no captions (${msg.reason}).`);
    return { ok: false, reason: String(msg.reason || '') };
  }
  return { ok: true, cues: self.cleanCues(msg.cues), caption: String(msg.caption || '') };
}

/** Captions as the world's player shows them: [startMs, durMs, text] each, in order. */
export function cleanCues(list: unknown): YouTubeCaptionCue[] {
  return (Array.isArray(list) ? list : [])
    .filter((c): c is [unknown, unknown, string] => Array.isArray(c) && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && typeof c[2] === 'string')
    .map((c): YouTubeCaptionCue => [Number(c[0]), Number(c[1]), c[2].slice(0, 300)])
    .sort((x, y) => x[0] - y[0]);
}

/**
 * Drops what's kept for a video (every quality), here and on the lookup page, so the next
 * lookup asks YouTube afresh.
 */
export function forget(self: YouTubeResolverInternal, id: string): void {
  for (const k of [...self.cache.keys()]) if (k.startsWith(`${id}@`)) self.cache.delete(k);
  self.freshIds.add(id);
  self.generations.set(id, self.generation(id) + 1);
}

/**
 * What the world's player came over when it fetched a lookup's playlists, from the server
 * (server/youtube/hls.js): mismatch when it came over IPv4 and YouTube tied the addresses to
 * IPv6, which YouTube refuses. Null when the server couldn't be asked.
 */
export async function seen(self: YouTubeResolverInternal, m: string | undefined): Promise<YouTubeSeenResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const r = await fetch(
      `${self.core.getProtocol()}://${self.core.hostUrl}/yt-hls/seen?m=${encodeURIComponent(String(m))}`,
      { signal: controller.signal, credentials: 'omit' }
    );
    return r.ok ? (await r.json()) as YouTubeSeenResult : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The server's short name for a lookup's packed streams (see MAX_PLAYER_URL), or '' when it gave
 * none. Asked again, waiting longer each time (SHORT_NAME_WAITS_MS), when the server doesn't
 * answer or fails: a server that has just started can be busy for a while (it gets YouTube
 * ready the first time a room needs it), and without the name the world's player can't load
 * the video. Not when it refuses `m` (a 4xx answer), which asking again won't change.
 * With a deadline, each ask waits only as long as leaves the world's player time to load the
 * video before it (SHORT_NAME_LOAD_RESERVE_MS), and none is made once too little is left:
 * then it's null, as the address is too long to play and there's no time to ask for a name.
 */
export async function shortName(self: YouTubeResolverInternal, m: string, deadline?: number): Promise<string | null> {
  for (let i = 0; i < SHORT_NAME_WAITS_MS.length; i++) {
    if (self.destroyed) return '';
    let wait = SHORT_NAME_WAITS_MS[i];
    if (typeof deadline === 'number' && Number.isFinite(deadline)) {
      const left = deadline - performance.now() - SHORT_NAME_LOAD_RESERVE_MS;
      if (left < SHORT_NAME_MIN_WAIT_MS) {
        console.warn(`[YouTubeNative] No time left to ask the server for a short name${i ? ' again' : ''}.`);
        return null;
      }
      wait = Math.min(wait, left);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), wait);
    let why: string;
    try {
      // In the body, not the address: a proxy in front of the server may refuse an address this
      // long. Plain text keeps it a simple request (no preflight).
      const r = await fetch(`${self.core.getProtocol()}://${self.core.hostUrl}/yt-hls/keep`, {
        method: 'POST',
        body: m,
        headers: { 'Content-Type': 'text/plain' },
        signal: controller.signal,
        credentials: 'omit'
      });
      if (r.ok) {
        const payload = (await r.json()) as { k?: unknown };
        const k = payload.k;
        if (typeof k === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k)) return k;
        why = 'an answer without a name';
      } else {
        why = `HTTP ${r.status}`;
        if (r.status >= 400 && r.status < 500) {
          console.warn(`[YouTubeNative] The server refused a short name (${why}).`);
          return '';
        }
      }
    } catch (e) {
      why = controller.signal.aborted ? `no answer in ${Math.round(wait / 100) / 10}s` : nativeErrorText(e);
    } finally {
      clearTimeout(timer);
    }
    const again = i + 1 < SHORT_NAME_WAITS_MS.length;
    console.warn(`[YouTubeNative] No short name from the server (${why})${again ? ', asking again.' : '.'}`);
  }
  return '';
}

/** Keeps a lookup: expired ones go, and the oldest past CACHE_MAX (captions and all). */
export function remember(self: YouTubeResolverInternal, key: string, answer: YouTubeLookupSuccess): void {
  const now = Date.now();
  for (const [k, v] of self.cache) if (now - v.at >= CACHE_MS) self.cache.delete(k);
  self.cache.delete(key);
  self.cache.set(key, { at: now, answer });
  while (self.cache.size > CACHE_MAX) {
    const oldest = self.cache.keys().next().value;
    if (oldest !== undefined) self.cache.delete(oldest);
  }
}

export function destroy(self: YouTubeResolverInternal): void {
  self.destroyed = true;
  clearTimeout(self.idleTimer);
  clearTimeout(self.injectTimer);
  clearTimeout(self.readyTimer);
  self.pending.forEach(p => { clearTimeout(p.timer); p.resolve({ ok: false, reason: 'The player was removed.' }); });
  self.pending.clear();
  self.readyWaiters.splice(0).forEach(w => w(false));
  if (self.endBlockTest) self.endBlockTest();
  if (self.second) self.removeSecond(self.second);
  if (self.go) self.core.destroyObject(self.go);
  self.go = null;
  self.component = null;
}
