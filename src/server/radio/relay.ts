// The relay through this server (/api/radio), off unless RADIO_RELAY=on.

import { Readable } from './deps.js';
import type { Request, Response as ExpressResponse } from 'express';
import type { StationInfo } from './types.js';
import {
  RELAY_UA,
  TIMEOUT_MS,
  HTTPS_TTL_MS,
  RETRY_TTL_MS,
  AUDIO_TYPE,
  PLAYLIST_TYPE,
  startsPlaylist,
  cache,
  lists
} from './common.js';
import { station } from './stations.js';
import { relayOn, answersWithSound } from './streams.js';

/** Relayed streams at once, in all and per address, and the longest one relay lasts. */
const MAX_RELAYS = Number(process.env.RADIO_RELAY_MAX) > 0 ? Number(process.env.RADIO_RELAY_MAX) : 40;
const MAX_RELAYS_PER_IP = 3;
const MAX_RELAY_MS = 8 * 60 * 60 * 1000;
/** The longest one of a station's streams gets to send its first sound to the relay. */
const ATTEMPT_MS = 6000;
const relays = { total: 0, byIp: new Map<string, number>() };

/**
 * The type a station's http stream is sent to the relay as ('' if unknown), kept as long as the
 * https check. Asked as the relay asks (RELAY_UA): a Shoutcast server sends a browser its status
 * page at its root address, and the relay its stream.
 */
export async function relayType(url: string): Promise<string> {
  const key = `relaytype:${url}`;
  try {
    // As the relay fetches (it follows redirects to http too). No sound from a fresh check may be
    // a passing failure (a 503): it's asked again in a minute, not an hour. Reading that answer
    // back doesn't put the next check off.
    let fresh = false;
    const type = await cache.remember(key, HTTPS_TTL_MS, () => { fresh = true; return answersWithSound(url, RELAY_UA, false); }) as string;
    if (!type && fresh) cache.set(key, '', RETRY_TTL_MS);
    return type;
  } catch (e) {
    return '';
  }
}

/**
 * Sends a station's stream on to the player page (GET /api/radio?link=<radio link>). Only a
 * radio link that `allowed(link)` says yes to (one in a room's playlist) is taken, and its stream
 * comes from the station's own playlist, so this relays those stations only, not any address.
 */
export async function relay(req: Request, res: ExpressResponse, allowed: (link: string) => boolean): Promise<void> {
  const link = String(req.query.link || '');
  const ip = String(req.ip || '');
  // Not cut short (that could drop its #radio mark): the playlist's links are no longer than this.
  if (link.length > 1000) { res.status(422).json({ error: 'That link is too long.' }); return; }
  if (!relayOn()) { res.status(403).json({ error: 'The radio relay is turned off on this server.' }); return; }
  if (!allowed(link)) { res.status(403).json({ error: 'Only stations in a playlist here are relayed.' }); return; }
  if (relays.total >= MAX_RELAYS || (relays.byIp.get(ip) || 0) >= MAX_RELAYS_PER_IP) {
    res.status(429).json({ error: 'Too many radio streams at once. Try again in a moment.' });
    return;
  }
  // The slot is taken before the station is looked up, so requests waiting on the same lookup
  // see it and are held to the limits too.
  relays.total++;
  relays.byIp.set(ip, (relays.byIp.get(ip) || 0) + 1);
  const controller = new AbortController();
  let released = false;
  let longest: ReturnType<typeof setTimeout> | undefined;
  const release = (): void => {
    if (released) return;
    released = true;
    controller.abort();
    clearTimeout(longest);
    relays.total--;
    const n = (relays.byIp.get(ip) || 1) - 1;
    if (n > 0) relays.byIp.set(ip, n); else relays.byIp.delete(ip);
  };
  // The reply's close is the viewer leaving (or the reply ending).
  res.on('close', release);
  let s: StationInfo;
  try {
    s = await station(link);
  } catch (e) {
    release();
    if (!res.headersSent && !res.destroyed) res.status(422).json({ error: (e as { message?: string }).message });
    return;
  }
  if (released || res.destroyed) { release(); return; }
  // At the limit the viewer's reply is closed too: a paused pipe wouldn't notice the upstream stop.
  longest = setTimeout(() => { release(); res.destroy(); }, MAX_RELAY_MS);
  let lastError = 'The station sent no sound.';
  // The stream streamFor picked first, then the others, as long as they're the kind the player
  // was told (MPEG-TS or plain sound), which it was set up to play. Each gets up to ATTEMPT_MS (and
  // all of them TIMEOUT_MS) to send its first sound; only then does the viewer's reply start, so
  // one that answers and sends nothing gives way to the next.
  const streams = s.streams.slice(0, 3);
  // The stream streamFor picked (u), which must still be one of the station's; an older address
  // that gives its place (s) is taken as it was.
  const picked = typeof req.query.u === 'string' ? req.query.u : null;
  if (picked !== null && !streams.includes(picked)) {
    release();
    if (!res.headersSent) res.status(409).json({ error: "The station's streams changed. Play it again." });
    return;
  }
  const from = picked !== null ? streams.indexOf(picked) : Math.max(0, Math.min(streams.length - 1, parseInt(String(req.query.s || ''), 10) || 0));
  const kind = req.query.kind === 'ts' || req.query.kind === 'audio' ? req.query.kind : '';
  const startBy = Date.now() + TIMEOUT_MS;
  for (const url of [streams[from], ...streams.filter((u, i) => i !== from)].filter(Boolean)) {
    if (released) return;
    const left = startBy - Date.now();
    if (left <= 0) { lastError = "The station didn't answer."; break; }
    const attempt = new AbortController();
    const stop = (): void => attempt.abort();
    controller.signal.addEventListener('abort', stop);
    const timer = setTimeout(stop, Math.min(left, ATTEMPT_MS));
    let started = false;
    try {
      const upstream = await lists().fetchPublic(url, { signal: attempt.signal, headers: { 'User-Agent': RELAY_UA, 'Accept': '*/*', 'Accept-Encoding': 'identity' } });
      const type = String(upstream.headers.get('content-type') || '');
      const wrongKind = kind && (/^video\/mp2t/i.test(type) ? 'ts' : 'audio') !== kind;
      if (!upstream.ok || !AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type) || wrongKind) {
        lastError = !upstream.ok ? `The station answered ${upstream.status}.` : wrongKind ? "The station's stream isn't the kind it was a moment ago." : "The station's stream isn't sound.";
        try { await upstream.body?.cancel(); } catch (e) {}
        continue;
      }
      const reader = upstream.body!.getReader();
      // Its first sound. Sent as binary, 512 bytes (or all of it, if shorter) are read first, as a
      // playlist's start may come split over chunks; all of it is passed on.
      const generic = /^application\/octet-stream/i.test(type);
      const got: Buffer[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length) { got.push(Buffer.from(value)); size += value.length; }
        if (size && (!generic || size >= 512)) break;
      }
      const first = size ? Buffer.concat(got) : null;
      if (!first) { lastError = 'The station sent no sound.'; continue; }
      // Sent as binary, but a playlist (an HLS one, say), not sound: not passed on.
      if (generic && startsPlaylist(first.toString('latin1', 0, 512))) {
        lastError = "The station's stream isn't sound.";
        try { await reader.cancel(); } catch (e) {}
        continue;
      }
      if (released || res.destroyed) { try { await reader.cancel(); } catch (e) {} return; }
      started = true;
      clearTimeout(timer);
      // AAC+ is sent as audio/aacp, which browsers don't all take: it's AAC to them.
      const sent = type.split(';')[0].trim().replace(/^audio\/aacp$/i, 'audio/aac');
      res.status(200).set({ 'Content-Type': sent, 'Cache-Control': 'no-store' });
      async function* sound(): AsyncGenerator<Buffer, void, unknown> {
        try {
          yield first!;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) return;
            if (value && value.length) yield Buffer.from(value);
          }
        } finally {
          reader.cancel().catch(() => {});
        }
      }
      const body = Readable.from(sound());
      body.on('error', () => { release(); res.destroy(); });
      body.on('end', () => { release(); res.end(); });
      body.pipe(res);
      return;
    } catch (e) {
      const err = e as { name?: string; message?: string } | null;
      lastError = err && err.name === 'AbortError' ? "The station didn't answer." : (err && err.message) || "Couldn't reach the station.";
    } finally {
      if (!started) { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); }
    }
  }
  release();
  if (!res.headersSent) res.status(502).json({ error: lastError });
}
