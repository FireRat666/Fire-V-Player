// What a pasted text or link is: a list of links, a playlist, a folder or one video.

import { MediaSources, streaming, loc, eso } from './deps.js';
import type { ParsedEntry, ParsedLinkList, ListSourceResult } from './types.js';
import { stripExtension } from './common.js';

// ------------------------------------------------------------------ parsing

/**
 * One entry per line. Blank lines and `#` comments are skipped, except an m3u
 * `#EXTINF:<seconds>,<title>` line, which titles the link after it, and `#PLAYLIST:<title>`,
 * which names the list. Text next to a link on the same line ("https://... Opening night") is
 * its title too.
 *
 * @param {string} text - The list file's text.
 * @returns {{title: string, entries: {input: string, title?: string}[]}}
 */
export function parseLinkList(text: unknown): ParsedLinkList {
  const entries: ParsedEntry[] = [];
  let title = '';
  let pendingTitle = '';
  for (const raw of String(text || '').replace(/^\ufeff/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const inf = /^#EXTINF:[^,]*,(.*)$/i.exec(line);
      if (inf) pendingTitle = inf[1].trim();
      const name = /^#PLAYLIST:(.*)$/i.exec(line);
      if (name && !title) title = name[1].trim();
      continue;
    }
    const tokens = line.split(/\s+/);
    const at = Math.max(0, tokens.findIndex(t => /^(https?|rtspt?):\/\//i.test(t)));
    const inline = tokens.filter((_, i) => i !== at).join(' ').replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, '');
    const itemTitle = pendingTitle || inline;
    entries.push(itemTitle ? { input: tokens[at], title: itemTitle } : { input: tokens[at] });
    pendingTitle = '';
  }
  return { title, entries };
}

// ------------------------------------------------------------------ sources

/**
 * A YouTube playlist id from a link or a bare id, or null. Like app._getPlaylistId, but also
 * takes the other kinds of playlist id (OLAK5uy_ albums, UU uploads and so on), not mixes (RD),
 * which have no fixed list.
 * @param {string} input
 * @returns {string|null}
 */
export function youtubePlaylistId(input: unknown): string | null {
  const s = String(input || '').trim();
  if (/^(PL|OLAK5uy_|UU|FL|LL)[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  const u = MediaSources.parseUrl(s);
  const detected = u ? MediaSources.detect(s) : null;
  if (!u || !detected || detected.type !== 'youtube') return null;
  const list = u.searchParams.get('list') || '';
  return /^(PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]{10,}$/.test(list) ? list : null;
}

/** The 11-character id of a YouTube video link (or a bare id), or null. */
export function youtubeVideoId(input: string): string | null {
  return MediaSources.youtubeId(input) || null;
}

/**
 * What kind of list a link is, and where its text (or listing) is read from, or null when it
 * isn't a list (a YouTube link, a video or stream, or not a web link).
 *
 * @param {string} input
 * @returns {{kind: 'file'|'drivefolder'|'archive'|'streaming'|'loc'|'eso', url?: string, id?: string, name: string}|null}
 */
export function listSource(input: unknown): ListSourceResult | null {
  const s = String(input || '').trim();
  const u = MediaSources.parseUrl(s);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const parts = u.pathname.split('/').filter(Boolean);
  const detected = MediaSources.detect(s);
  if (detected && detected.type === 'youtube') return null;
  // A Tubi category or series, or a NASA+ series.
  const site = streaming.listSource(u);
  if (site) return site;
  // A Library of Congress free-to-use page (its public-domain films, say).
  const locPage = loc.listSource(u);
  if (locPage) return locPage;
  // An ESO or ESA/Hubble archive page (a category such as Fulldome, or a search).
  const esoPage = eso.listSource(u);
  if (esoPage) return esoPage;

  if (host === 'docs.google.com' && parts[0] === 'document' && parts[1] === 'd' && parts[2]) {
    return { kind: 'file', url: `https://docs.google.com/document/d/${encodeURIComponent(parts[2])}/export?format=txt`, name: 'Google Doc' };
  }
  if (host === 'drive.google.com') {
    const folder = parts.indexOf('folders');
    const folderId = folder >= 0 ? parts[folder + 1] : (parts[0] === 'embeddedfolderview' ? u.searchParams.get('id') : '');
    if (folderId && /^[A-Za-z0-9_-]{10,}$/.test(folderId)) return { kind: 'drivefolder', id: folderId, name: 'Google Drive folder' };
    // A text file kept on Drive (drive.google.com/file/d/<id>/view or open?id=<id>).
    const fileId = (parts[0] === 'file' && parts[1] === 'd') ? parts[2] : u.searchParams.get('id');
    if (fileId && /^[A-Za-z0-9_-]{10,}$/.test(fileId)) {
      return { kind: 'file', url: `https://drive.usercontent.google.com/download?id=${fileId}&export=download`, name: 'Google Drive file' };
    }
    return null;
  }
  if (host === 'archive.org' && parts[0] === 'details' && parts[1]) {
    return { kind: 'archive', id: parts[1], name: parts[1] };
  }
  const fileName = (): string => {
    let name = parts[parts.length - 1] || u.hostname;
    try { name = decodeURIComponent(name); } catch (e) {}
    return stripExtension(name);
  };
  if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
    // dl=1 gives the file itself instead of Dropbox's page about it.
    const url = new URL(u.href);
    if (host === 'dropbox.com') { url.searchParams.delete('raw'); url.searchParams.set('dl', '1'); }
    return { kind: 'file', url: url.href, name: fileName() };
  }
  // A video or stream link, not a list of them. (.m3u is a list; .m3u8 is an HLS stream.)
  if (detected) return null;
  return { kind: 'file', url: u.href, name: fileName() };
}

/** Whether a playlist setting or import is a list this module loads (not a YouTube playlist). */
export function isListSource(input: unknown): boolean {
  return !!listSource(input);
}

/**
 * Whether this is one video or stream link (a YouTube video, a Twitch channel, a .m3u8 or VRCDN
 * stream...), not a playlist or a list. The playlists setting can hold these as examples: each
 * loads as a list of just that video.
 */
export function isSingleLink(src: unknown): boolean {
  const s = String(src || '').trim();
  if (!MediaSources.parseUrl(s) || youtubePlaylistId(s) || isListSource(s)) return false;
  return !!youtubeVideoId(s) || !!MediaSources.detect(s);
}

/** Whether the player can load this as a playlist (a YouTube playlist, a list, or one video). */
export function isPlaylistSource(src: unknown): boolean {
  return !!youtubePlaylistId(src) || isListSource(src) || isSingleLink(src);
}
