// Reading an address on the public internet, and never one on a private network.

import { dns, net, http, https, zlib, Readable } from './deps.js';
import type { FetchPublicOptions, PublicResponse, FetchedListText } from './types.js';
import { MAX_LIST_BYTES, FETCH_TIMEOUT_MS, USER_AGENT, ListError, stripExtension } from './common.js';

// ------------------------------------------------------------------ fetching

/**
 * An IPv6 address as its 8 16-bit words (a dotted IPv4 tail is read as the last two), or null if
 * it isn't one.
 */
function ipv6Words(ip: unknown): number[] | null {
  let s = String(ip).toLowerCase().split('%')[0];
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    if (!net.isIPv4(tail[2])) return null;
    const [a, b, c, d] = tail[2].split('.').map(Number);
    s = `${tail[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 2 && fill === 0)) return null;
  const parts = [...head, ...Array<string>(fill).fill('0'), ...rest];
  if (parts.length !== 8 || parts.some(h => !/^[0-9a-f]{1,4}$/.test(h))) return null;
  return parts.map(h => parseInt(h, 16));
}

/**
 * Whether an address is private, loopback, link-local or otherwise not on the public internet.
 * An IPv6 address that carries an IPv4 one (mapped ::ffff:a.b.c.d, also written ::ffff:7f00:1;
 * the old ::a.b.c.d form; NAT64 64:ff9b::; 6to4 2002::) is judged by that IPv4 address.
 * Anything that can't be read is treated as private.
 */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
  }
  const w = ipv6Words(ip);
  if (!w) return true;
  const v4 = (hi: number, lo: number): string => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  const firstFiveZero = w.slice(0, 5).every(x => x === 0);
  if (firstFiveZero && w[5] === 0xffff) return isPrivateAddress(v4(w[6], w[7])); // IPv4-mapped
  if (firstFiveZero && w[5] === 0) return (w[6] === 0 && w[7] <= 1) || isPrivateAddress(v4(w[6], w[7])); // ::, ::1, IPv4-compatible
  if (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every(x => x === 0)) return isPrivateAddress(v4(w[6], w[7])); // NAT64
  if (w[0] === 0x64 && w[1] === 0xff9b && w[2] === 1) return true; // local-use NAT64
  if (w[0] === 0x2002) return isPrivateAddress(v4(w[1], w[2])); // 6to4
  if (w[0] === 0x2001 && w[1] === 0) return true; // Teredo
  return (w[0] & 0xfe00) === 0xfc00 // unique local
    || (w[0] & 0xffc0) === 0xfe80 // link-local
    || (w[0] & 0xffc0) === 0xfec0 // site-local (deprecated)
    || (w[0] & 0xff00) === 0xff00; // multicast
}

/**
 * Refuses links that can't be public before any connection: not http(s), a local name, or an IP
 * address that is private. Names are checked when they're looked up for the connection itself
 * (publicLookup), so the address checked is the one connected to.
 */
function assertPublicUrl(url: string): void {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new ListError('Only http and https links can be loaded.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new ListError('That link is not on the public internet.');
  if (net.isIP(host) && isPrivateAddress(host)) throw new ListError('That link is not on the public internet.');
}

/**
 * The DNS lookup for list fetches' connections: refuses a name if any of its addresses is private,
 * so a name can't pass a check and then resolve somewhere else for the connection.
 */
type PublicLookupCallback = (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void;
function publicLookup(
  hostname: string,
  options: dns.LookupOptions | PublicLookupCallback,
  callback?: PublicLookupCallback
): void {
  let opts: dns.LookupOptions;
  let cb: PublicLookupCallback;
  if (typeof options === 'function') {
    cb = options;
    opts = {};
  } else {
    opts = options || {};
    cb = callback!;
  }
  dns.lookup(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return cb(new ListError(`Could not find ${hostname}.`));
    if (!addresses.length || addresses.some(a => isPrivateAddress(a.address))) {
      return cb(new ListError('That link is not on the public internet.'));
    }
    if (opts && opts.all) return cb(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
}

/** One request through publicLookup, as a fetch Response (redirects not followed). */
function requestPublic(url: string, signal: AbortSignal, extraHeaders?: Record<string, string>): Promise<PublicResponse> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, {
      method: 'GET',
      lookup: publicLookup as http.RequestOptions['lookup'],
      signal,
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/plain, */*;q=0.8', 'Accept-Encoding': 'gzip, deflate, br', ...(extraHeaders || {}) }
    }, res => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(res.headers)) {
        ([] as Array<string | undefined>).concat(value).forEach(v => headers.append(name, String(v)));
      }
      const status = res.statusCode || 0;
      if (status < 200 || status > 599 || [204, 205, 304].includes(status)) {
        res.resume();
        resolve(new Response(null, { status: status >= 200 && status <= 599 ? status : 502, headers }));
        return;
      }
      const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
      const unzip = encoding === 'gzip' ? zlib.createGunzip() : encoding === 'deflate' ? zlib.createInflate() : encoding === 'br' ? zlib.createBrotliDecompress() : null;
      const body = unzip ? res.pipe(unzip) : res;
      if (unzip) { res.on('error', e => unzip.destroy(e)); headers.delete('content-encoding'); headers.delete('content-length'); }
      resolve(new Response(Readable.toWeb(body) as ConstructorParameters<typeof Response>[0], { status, headers }));
    });
    req.on('error', err => reject(err instanceof ListError ? err
      : err && err.name === 'AbortError' ? new ListError('That link took too long to answer.')
      : new ListError("Could not load that link.")));
    req.end();
  });
}

/**
 * Fetches a public link, following up to 5 redirects and checking each one. `opts.signal` replaces
 * the 10-second limit on the whole request (a radio stream, which never ends, brings its own), and
 * `opts.headers` adds request headers.
 */
export async function fetchPublic(url: string, opts: FetchPublicOptions = {}): Promise<PublicResponse> {
  const signal = opts.signal || AbortSignal.timeout(FETCH_TIMEOUT_MS);
  for (let hop = 0; hop < 6; hop++) {
    assertPublicUrl(url);
    // opts.httpsOnly: every address on the way must be https (a redirect to http is refused).
    if (opts.httpsOnly && !/^https:/i.test(url)) throw new ListError('That link redirects away from https.');
    const res = await requestPublic(url, signal, opts.headers);
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      try { await res.body?.cancel(); } catch (e) {}
      url = new URL(location, url).href;
      continue;
    }
    // The address it ended at, after any redirects.
    try { res.finalUrl = url; } catch (e) {}
    return res;
  }
  throw new ListError('That link redirects too many times.');
}

/** The name a download gives its file (Content-Disposition), without the extension. */
function dispositionName(res: Response): string {
  const cd = res.headers.get('content-disposition') || '';
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd);
  let name = '';
  if (star) { try { name = decodeURIComponent(star[1]); } catch (e) {} }
  if (!name) name = ((/filename\s*=\s*"([^"]*)"/.exec(cd) || /filename\s*=\s*([^;]+)/.exec(cd) || [])[1] || '').trim();
  return stripExtension(name);
}

/** Whether bytes are binary (sound, video), not text: control bytes other than tabs and line ends. */
function looksBinary(bytes: Uint8Array): boolean {
  if (!bytes.length) return false;
  let odd = 0;
  for (const b of bytes) if (b === 0 || (b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12)) odd++;
  return odd / bytes.length > 0.02;
}

/** A list file's text, refusing media, web pages and anything over MAX_LIST_BYTES. */
export async function fetchListText(url: string): Promise<FetchedListText> {
  const res = await fetchPublic(url);
  const cancel = async (): Promise<void> => { try { await res.body?.cancel(); } catch (e) {} };
  if (!res.ok) {
    await cancel();
    if (res.status === 404) throw new ListError('List file not found.');
    if (res.status === 401 || res.status === 403) throw new ListError('That list file is not shared publicly.');
    throw new ListError(`The list file's site answered ${res.status}.`);
  }
  const type = (res.headers.get('content-type') || '').toLowerCase();
  // An .m3u list is often sent as audio/x-mpegurl, so that one counts as text.
  if (/^(video|audio|image)\//.test(type) && !/mpegurl|scpls/.test(type)) {
    await cancel();
    throw new ListError('That link is a media file, not a list of links.');
  }
  if (Number(res.headers.get('content-length') || 0) > MAX_LIST_BYTES) {
    await cancel();
    throw new ListError('That list file is too big (256 KB at most).');
  }
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  // A generic binary type is sent for text files (Google Drive's downloads) and for streams with
  // no file name (a radio station): its first bytes say which. A stream isn't read on as a list,
  // so loadList can take it for a station (its "media file" error).
  let checked = !/^application\/octet-stream/.test(type);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_LIST_BYTES) {
      try { await reader.cancel(); } catch (e) {}
      throw new ListError('That list file is too big (256 KB at most).');
    }
    chunks.push(value);
    if (!checked && total >= 512) {
      checked = true;
      if (looksBinary(Buffer.concat(chunks).subarray(0, 512))) {
        try { await reader.cancel(); } catch (e) {}
        throw new ListError('That link is a media file, not a list of links.');
      }
    }
  }
  if (!checked && looksBinary(Buffer.concat(chunks))) throw new ListError('That link is a media file, not a list of links.');
  const text = Buffer.concat(chunks).toString('utf8');
  if (/^\s*<(!doctype|html)/i.test(text)) throw new ListError('That link opens a web page, not a text file of links. Share it publicly, or use its direct or download link.');
  return { text, name: dispositionName(res), type };
}
export async function fetchJson(url: string): Promise<unknown> {
  const res = await fetchPublic(url);
  if (!res.ok) {
    try { await res.body?.cancel(); } catch (e) {}
    throw new ListError(`The site answered ${res.status}.`);
  }
  return res.json();
}
