// Stations read from their own sites: RMC and OndaCast.

import type { StationInfo, OndaCastResponse } from './types.js';
import { UA, TIMEOUT_MS, clean, decodeEntities, readLimited } from './common.js';

// ------------------------------------------------------------------ Radio Monte Carlo

export const RMC = 'https://www.radiomontecarlo.net';
/** Radio Monte Carlo's main station, which its own player plays when its page doesn't name it. */
const RMC_MAIN_STREAM = 'https://icy.unitedradio.it/RMC.aac';

/**
 * A page of radiomontecarlo.net, as text (about 250 KB), or null when it isn't there. `exact`: null
 * too when the site sends it to another page (it guesses one for an address it doesn't have).
 */
async function rmcPage(path: string, exact?: boolean): Promise<string | null> {
  const res = await fetch(`${RMC}/${path}/`, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    if (res.status === 404) return null;
    throw new Error(`Radio Monte Carlo's site answered ${res.status}.`);
  }
  if (exact && res.url && new URL(res.url).pathname.replace(/\/+$/, '') !== `/${path}`) {
    try { await res.body?.cancel(); } catch (e) {}
    return null;
  }
  return (await readLimited(res, 2 * 1024 * 1024, "Radio Monte Carlo's page is too big.")).toString('utf8');
}

/** The stream a Radio Monte Carlo page's player plays (on icy.unitedradio.it), or ''. */
const rmcStream = (html: string | null): string =>
  ((/https:\\?\/\\?\/icy\.unitedradio\.it\\?\/[A-Za-z0-9._-]{1,80}/.exec(html || '') || [])[0] || '').replace(/\\/g, '');

/** A Radio Monte Carlo page's name, without the site's own (" - Radio Monte Carlo"). */
const rmcTitle = (html: string | null): string =>
  clean(decodeEntities((/<meta property="og:title" content="([^"]*)"/.exec(html || '') || [])[1] || '')
    .replace(/\s*-\s*Radio Monte Carlo\s*$/i, ''), 120);

/**
 * A Radio Monte Carlo station from its site's page: a web radio's (web-radio/<name>), whose page
 * names its stream, or the main station's (radio-onair). A playlist page (playlist/<name>) is the
 * web radio of that name's, or else one of the main station's shows, so the main station.
 */
export async function rmcStation(id: string): Promise<StationInfo> {
  const [kind, slug] = id.split('/');
  if (kind === 'web-radio' || kind === 'playlist') {
    // Only that very page: the site sends a name it doesn't have to another station's page.
    const html = await rmcPage(`web-radio/${slug}`, true);
    const stream = rmcStream(html);
    if (stream) return { title: rmcTitle(html) || 'Radio Monte Carlo', streams: [stream] };
    if (kind === 'web-radio') throw new Error(html ? "That Radio Monte Carlo page has no radio stream in it." : "That Radio Monte Carlo station doesn't exist (any more).");
  }
  // The main station: its live page names its stream.
  let stream = '';
  try { stream = rmcStream(await rmcPage('radio-onair')); } catch (e) {}
  return { title: 'Radio Monte Carlo', streams: [stream || RMC_MAIN_STREAM] };
}

/** An OndaCast station, from its site's station data (by the name in its page's address): its name and stream. */
export async function ondacastStation(slug: string): Promise<StationInfo> {
  const res = await fetch(`https://ondacast.com/api/v2/stations/${encodeURIComponent(slug)}`,
    { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error("That OndaCast station doesn't exist (any more).");
  }
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new Error(`OndaCast answered ${res.status}.`);
  }
  const body = JSON.parse((await readLimited(res, 256 * 1024, "OndaCast's answer is too big.")).toString('utf8')) as OndaCastResponse;
  const st = body && body.data;
  const stream = String((st && st.stream_url) || '');
  if (!/^https?:\/\//i.test(stream)) throw new Error('That OndaCast station has no stream.');
  return { title: clean(st!.name, 120) || 'OndaCast station', streams: [stream] };
}
