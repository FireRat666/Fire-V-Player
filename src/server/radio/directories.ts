// The station directories' searches and stations: Shoutcast, Radio Browser, SomaFM and internet-radio.com.

import { httpsLib } from './deps.js';
import type {
  StationInfo,
  RadioSearchItem,
  ShoutcastRecord,
  RadioBrowserServerRecord,
  RadioBrowserRecord,
  SomaChannelRecord,
  InternetRadioButtonInfo,
  RbRequestOptions
} from './types.js';
import {
  SHOUTCAST,
  INTERNET_RADIO,
  UA,
  TIMEOUT_MS,
  SEARCH_TTL_MS,
  MAX_RESULTS,
  cache,
  clean,
  decodeEntities,
  readLimited
} from './common.js';
import { stationLink } from './stations.js';
import { relayOn } from './streams.js';

// ------------------------------------------------------------------ Shoutcast

/** A station from Shoutcast's search as a search result. */
function shoutcastItem(st: ShoutcastRecord): RadioSearchItem {
  const bits = [clean(st.Genre, 40), st.Bitrate ? `${st.Bitrate} kbps` : '', st.Listeners ? `${st.Listeners} listening` : ''].filter(Boolean);
  return {
    id: String(st.ID),
    title: `${clean(st.Name, 120) || 'Radio station'} (radio)`,
    thumbnail: '',
    duration: 0,
    link: stationLink(st.ID!),
    channel: { name: bits.length ? `Shoutcast: ${bits.join(', ')}` : 'Shoutcast', link: '' },
    description: clean(st.CurrentTrack, 200),
    source: 'shoutcast'
  };
}

/** Searches Shoutcast's directory (station names, genres and what they're playing). */
export function searchShoutcast(term: unknown): Promise<RadioSearchItem[]> {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  return cache.remember(`search:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const res = await fetch(`${SHOUTCAST}/Search/UpdateSearch`, {
      method: 'POST',
      headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' },
      body: new URLSearchParams({ query: q }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = await res.json();
    return (Array.isArray(list) ? list as ShoutcastRecord[] : [])
      .filter(st => st && /^\d{1,12}$/.test(String(st.ID)))
      .slice(0, MAX_RESULTS).map(shoutcastItem);
  }) as Promise<RadioSearchItem[]>;
}

// ------------------------------------------------------------------ Radio Browser

/** Radio Browser asks its users to say who they are. */
const RB_UA = 'FireVPlayer/1.0';
/** Its API servers, looked up from all.api.radio-browser.info (these if that fails). */
const RB_FALLBACK = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];

/**
 * JSON from a Radio Browser server. Its servers have IPv6 addresses that some hosts can't reach,
 * and fetch() waits on those, so this tries IPv6 and IPv4 side by side (autoSelectFamily).
 */
function rbJson(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // The whole answer within TIMEOUT_MS (the socket's own timeout is only for a quiet spell), so a
    // slow server gives way to the next one.
    const deadline = setTimeout(() => req.destroy(new Error('Timed out')), TIMEOUT_MS);
    const done = <T>(fn: (v: T) => void) => (v: T): void => { clearTimeout(deadline); fn(v); };
    const ok = done(resolve);
    const fail = done(reject);
    const opts: RbRequestOptions = {
      headers: { 'user-agent': RB_UA, accept: 'application/json' },
      autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 500, timeout: TIMEOUT_MS
    };
    const req = httpsLib.get(url, opts, res => {
      if (res.statusCode !== 200) { res.resume(); fail(new Error(`HTTP ${res.statusCode}`)); return; }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (c: Buffer) => {
        total += c.length;
        if (total > 4 * 1024 * 1024) { req.destroy(new Error('Too big')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { fail(e); }
      });
      res.on('error', fail);
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', fail);
  });
}
function radioBrowserServers(): Promise<string[]> {
  return cache.remember('rb:servers', 24 * 60 * 60 * 1000, async () => {
    try {
      const raw = await rbJson('https://all.api.radio-browser.info/json/servers') as RadioBrowserServerRecord[];
      const list = raw.map(x => String(x && x.name || '')).filter(n => /^[a-z0-9.-]+\.api\.radio-browser\.info$/.test(n));
      const unique = [...new Set(list)];
      return unique.length ? unique : RB_FALLBACK;
    } catch (e) {
      return RB_FALLBACK;
    }
  }) as Promise<string[]>;
}

/** A Radio Browser API answer (path like "stations/search?..."), from the first server that answers. */
async function radioBrowserApi(path: string): Promise<unknown> {
  let lastError: unknown;
  for (const host of (await radioBrowserServers()).slice(0, 3)) {
    try {
      return await rbJson(`https://${host}/json/${path}`);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error("Couldn't reach Radio Browser.");
}
export async function radioBrowserStation(id: string): Promise<StationInfo> {
  const list = await radioBrowserApi(`stations/byuuid/${id}`);
  const st = Array.isArray(list) ? (list[0] as RadioBrowserRecord | undefined) : undefined;
  if (!st) throw new Error("That Radio Browser station doesn't exist (any more).");
  const streams = [st.url_resolved, st.url].map(u => String(u || '')).filter(u => /^https?:\/\//i.test(u));
  if (!streams.length) throw new Error('That Radio Browser station has no stream.');
  return { title: clean(st.name, 120), streams: [...new Set(streams)] };
}
function radioBrowserItem(st: RadioBrowserRecord): RadioSearchItem {
  const tags = String(st.tags || '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 3).join(', ');
  const bits = [tags, st.countrycode, Number(st.bitrate) > 0 ? `${st.bitrate} kbps` : ''].filter(Boolean);
  const icon = String(st.favicon || '');
  return {
    id: String(st.stationuuid),
    title: `${clean(st.name, 120) || 'Radio station'} (radio)`,
    thumbnail: /^https:\/\//i.test(icon) ? icon : '',
    duration: 0,
    link: `https://www.radio-browser.info/history/${st.stationuuid}`,
    channel: { name: bits.length ? `Radio Browser: ${clean(bits.join(', '), 120)}` : 'Radio Browser', link: '' },
    description: '',
    source: 'radiobrowser'
  };
}

/**
 * Searches Radio Browser's stations by name and by tag (genre), most listened to first. With the
 * relay off (the default), only stations that stream over https are asked for, as no other can play.
 */
export function searchRadioBrowser(term: unknown): Promise<RadioSearchItem[]> {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  const https = relayOn() ? '' : '&is_https=true';
  return cache.remember(`rb:search:${https}:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const common = `limit=${MAX_RESULTS}&hidebroken=true&order=clickcount&reverse=true${https}`;
    const [byName, byTag] = await Promise.all([
      radioBrowserApi(`stations/search?name=${encodeURIComponent(q)}&${common}`),
      radioBrowserApi(`stations/search?tag=${encodeURIComponent(q.toLowerCase())}&${common}`).catch(() => [])
    ]);
    const seen = new Map<string, RadioBrowserRecord>();
    for (const st of [...(Array.isArray(byName) ? byName as RadioBrowserRecord[] : []), ...(Array.isArray(byTag) ? byTag as RadioBrowserRecord[] : [])]) {
      if (!st || !/^[0-9a-f-]{36}$/i.test(String(st.stationuuid)) || seen.has(st.stationuuid!)) continue;
      if (Number(st.ssl_error) && !relayOn()) continue; // its https certificate is broken
      seen.set(st.stationuuid!, st);
    }
    return [...seen.values()].sort((a, b) => (Number(b.clickcount) || 0) - (Number(a.clickcount) || 0))
      .slice(0, MAX_RESULTS).map(radioBrowserItem);
  }) as Promise<RadioSearchItem[]>;
}

// ------------------------------------------------------------------ SomaFM

/** SomaFM's channels (about 50), kept for ten minutes. */
function somaChannels(): Promise<SomaChannelRecord[]> {
  return cache.remember('soma:channels', SEARCH_TTL_MS, async () => {
    const res = await fetch('https://api.somafm.com/channels.json', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { channels?: SomaChannelRecord[] } | null;
    const list = (body || {}).channels;
    return (Array.isArray(list) ? list : []).filter(c => c && /^[a-z0-9]{2,40}$/.test(String(c.id)));
  }) as Promise<SomaChannelRecord[]>;
}
function somaItem(c: SomaChannelRecord): RadioSearchItem {
  const listeners = Number(c.listeners) || 0;
  const bits = [clean(c.genre, 60).replace(/\|/g, ', '), listeners ? `${listeners} listening` : ''].filter(Boolean);
  return {
    id: String(c.id),
    title: `SomaFM: ${clean(c.title, 100)} (radio)`,
    thumbnail: String(c.largeimage || c.image || ''),
    duration: 0,
    link: `https://somafm.com/${c.id}/`,
    channel: { name: bits.length ? `SomaFM: ${bits.join(', ')}` : 'SomaFM', link: '' },
    description: clean(c.description, 200),
    source: 'somafm'
  };
}

/**
 * Searches SomaFM's channels by name, genre, description and DJ, most listened to first. "somafm"
 * (or "soma") lists them all.
 */
export async function searchSomaFM(term: unknown): Promise<RadioSearchItem[]> {
  const words = clean(term, 100).toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = await somaChannels();
  const everything = words.every(w => /^(soma|somafm|all|\*)$/.test(w));
  const text = (c: SomaChannelRecord): string => [c.title, c.genre, c.description, c.dj, c.id].map(x => String(x || '').toLowerCase()).join(' ');
  return all.filter(c => everything || words.every(w => text(c).includes(w)))
    .sort((a, b) => (Number(b.listeners) || 0) - (Number(a.listeners) || 0))
    .slice(0, 100).map(somaItem); // all of them: SomaFM has about 50
}

// ------------------------------------------------------------------ internet-radio.com

/** An internet-radio.com station's page, the link its stations are kept by. */
export const internetRadioLink = (id: string): string => `${INTERNET_RADIO}/station/${id}/`;

/** A page of internet-radio.com, as text (its pages are about 100 KB). */
async function internetRadioPage(url: string): Promise<{ url: string; text: string }> {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error("That internet-radio.com station doesn't exist (any more).");
  }
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error(`internet-radio.com answered ${res.status}.`);
  }
  const text = (await readLimited(res, 2 * 1024 * 1024, "internet-radio.com's page is too big.")).toString('utf8');
  return { url: res.url || url, text };
}

/**
 * What a station's Play button on internet-radio.com plays: its stream (often internet-radio.com's
 * own https proxy of it) and the station's own address, its name and what it's playing.
 */
function internetRadioButton(html: string): InternetRadioButtonInfo {
  const attr = (name: string): string => decodeEntities(((new RegExp(`\\b${name}="([^"]*)"`)).exec(html) || [])[1] || '').trim();
  const streams = [...new Set([attr('data-stream-url'), attr('data-fallback-url')].filter(u => /^https?:\/\/\S+$/i.test(u)))];
  return { streams, title: clean(attr('data-title'), 120), meta: clean(attr('data-meta'), 200) };
}

/** A station's name and streams, from its page (the Play button at its top). */
export async function internetRadioStation(id: string): Promise<StationInfo> {
  const { text } = await internetRadioPage(internetRadioLink(id));
  // The page's top band is the station; the stations under "You might also like" aren't.
  const start = text.indexOf('class="station-band"');
  const end = start < 0 ? -1 : text.indexOf('</section>', start);
  const band = start < 0 ? '' : text.slice(start, end < 0 ? undefined : end);
  const button = /<button\b[^>]*data-stream-url="[^>]*>/i.exec(band);
  const st: InternetRadioButtonInfo = button ? internetRadioButton(button[0]) : { streams: [] };
  if (!st.streams.length) throw new Error('That internet-radio.com station has no stream.');
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(band);
  return { title: st.title || clean(decodeEntities(h1 ? h1[1].replace(/<[^>]*>/g, ' ') : ''), 120), streams: st.streams };
}

/**
 * A station row of internet-radio.com's search or genre pages as a search result, or null. A
 * station it hosts has a page there, which it's kept by; one it only lists has none, so it's kept
 * by its stream's address, marked #internet-radio.
 */
function internetRadioItem(row: string): RadioSearchItem | null {
  const slug = /href="\/station\/([a-z0-9][a-z0-9._-]{0,79})\/"/i.exec(row);
  const button = /<button\b[^>]*data-stream-url="[^>]*>/i.exec(row);
  if (!button) return null;
  const st = internetRadioButton(button[0]);
  if (!slug && !st.streams.length) return null;
  const link = slug ? internetRadioLink(slug[1].toLowerCase()) : `${st.streams[0].replace(/#.*$/, '')}#internet-radio`;
  const id = slug ? slug[1].toLowerCase() : link;
  const text = (s: unknown): string => clean(decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')), 200);
  const genres = /Genres:([\s\S]*?)<\/div>/i.exec(row);
  const listeners = /([\d,]+)\s+listeners?\b/i.exec(row);
  const kbps = /(\d+)\s*kbps/i.exec(row);
  const bits = [genres ? text(genres[1]).split(/\s+/).slice(0, 3).join(', ') : '', kbps ? `${kbps[1]} kbps` : '',
    listeners ? `${listeners[1]} listening` : ''].filter(Boolean);
  const name = st.title || text((/<strong>([\s\S]*?)<\/strong>/i.exec(row) || [])[1]) || 'Radio station';
  const item: RadioSearchItem = {
    id,
    title: `${clean(name, 120)} (radio)`,
    thumbnail: '',
    duration: 0,
    link,
    channel: { name: bits.length ? `internet-radio.com: ${bits.join(', ')}` : 'internet-radio.com', link: '' },
    description: st.meta || '',
    source: 'internetradio'
  };
  return item;
}

/**
 * Searches internet-radio.com's stations (names, genres and what they're playing), as its own
 * search does. A genre's name (jazz) goes to that genre's page, which is asked for 50 stations.
 */
export function searchInternetRadio(term: unknown): Promise<RadioSearchItem[]> {
  const q = clean(term, 100);
  // Its search takes 3 letters or more.
  if (q.length < 3) return Promise.resolve([]);
  return cache.remember(`ir:search:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    let page = await internetRadioPage(`${INTERNET_RADIO}/search/?radio=${encodeURIComponent(q)}&size=50`);
    const genre = /^https:\/\/www\.internet-radio\.com\/stations\/[^/?#]+\/$/i.test(page.url);
    if (genre) page = await internetRadioPage(`${page.url}?size=50`);
    const seen = new Set<string>();
    const items: RadioSearchItem[] = [];
    for (const row of page.text.split(/<tr\b[^>]*class="station-row/i).slice(1)) {
      const item = internetRadioItem(row.split(/<\/tr>/i)[0]);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return items.slice(0, 50);
  }) as Promise<RadioSearchItem[]>;
}
