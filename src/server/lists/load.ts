// Loading a list: its items, looked up a few at a time.

import { MediaSources, media, streaming, radio, loc, eso } from './deps.js';
import type { ParsedEntry, FetchedListText, ListPlaylistItem, LoadedListResult, ResolveState } from './types.js';
import { MAX_ITEMS, CONCURRENCY, LIST_TTL, PARTIAL_LIST_TTL, listCache, ListError, clean } from './common.js';
import { parseLinkList, youtubePlaylistId, youtubeVideoId, listSource, isSingleLink } from './links.js';
import { fetchListText } from './public-fetch.js';
import { youtubeVideo, youtubePlaylist } from './youtube.js';
import { archiveItem, driveFolder } from './folders.js';

/** One line of a list file as zero or more playlist items. Lines that can't play are dropped. */
async function resolveEntry(entry: ParsedEntry, limit: number, state: ResolveState = {}): Promise<ListPlaylistItem[]> {
  const input = entry.input;
  if (!input || input.length > 2048) return [];
  const titled = (item: ListPlaylistItem): ListPlaylistItem =>
    (entry.title ? { ...item, title: clean(entry.title) || item.title } : item);
  const playlistId = youtubePlaylistId(input);
  const videoId = youtubeVideoId(input);
  if (playlistId && !videoId) return (await youtubePlaylist(playlistId, limit)).items;
  if (videoId) {
    try {
      return [titled(await youtubeVideo(videoId))];
    } catch (e) {
      return []; // private, removed or not found
    }
  }
  const source = listSource(input);
  if (source && source.kind === 'streaming') {
    const list = await streaming.loadList(source);
    // A series with episodes not read in time makes the whole list partial (kept only briefly).
    if (list.partial) state.partial = true;
    if (list.truncated) state.truncated = true;
    return list.items.slice(0, limit);
  }
  if (source && source.kind === 'loc') return (await loc.loadList(source)).items.slice(0, limit);
  if (source && source.kind === 'eso') return (await eso.loadList(source)).items.slice(0, limit);
  if (source && source.kind === 'archive') {
    const item = await archiveItem(source.id, limit);
    return item.items.length === 1 ? [titled(item.items[0])] : item.items;
  }
  // A radio station's stream (an address the player doesn't know, or a live sound file on plain
  // http, which resolveMediaLink gives as a station): a station, named as the list names it.
  const named = (st: ListPlaylistItem): ListPlaylistItem[] =>
    [entry.title ? { ...st, title: `${clean(entry.title, 190)} (radio)` } : st];
  const detected = MediaSources.detect(input);
  const station = !detected ? await media.sniffRadio(input) : null;
  if (station) return named(station);
  if (!detected) return []; // a list inside a list, a web page, or nonsense
  const item = await media.resolveMediaLink(input);
  if (item && /#radio$/.test(item.link)) return named(item);
  return item ? [titled({
    title: clean(item.title),
    thumbnail: item.thumbnail || '',
    duration: Number(item.duration) || 0,
    link: item.link,
    ...(typeof item.mature === 'boolean' ? { mature: item.mature } : {})
  })] : [];
}
async function resolveEntries(
  entries: ParsedEntry[],
  limit: number
): Promise<{ items: ListPlaylistItem[]; truncated: boolean; dropped: number; partial: boolean }> {
  const results: ListPlaylistItem[][] = new Array(entries.length);
  const state: ResolveState = { partial: false };
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < entries.length) {
      const i = next++;
      try {
        results[i] = await resolveEntry(entries[i], limit, state);
      } catch (e) {
        results[i] = [];
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, entries.length) }, worker));
  // The same video twice is skipped, as the playlist refuses duplicates anyway.
  const seen = new Set<string>();
  const items: ListPlaylistItem[] = [];
  for (const item of results.flat()) {
    const key = youtubeVideoId(item.link) || item.link;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return {
    items: items.slice(0, limit),
    truncated: items.length > limit || !!state.truncated,
    dropped: entries.length - results.filter(r => r && r.length).length,
    partial: !!state.partial
  };
}

/**
 * Loads a list (not a YouTube playlist: see youtubePlaylist) as playlist items.
 *
 * @param {string} src - A list file link, Google Doc, Drive folder or archive.org item.
 * @param {number} [limit] - The most items to return.
 * @returns {Promise<{title: string, items: Object[], truncated: boolean, dropped: number}>}
 */
export function loadList(src: string, limit = MAX_ITEMS): Promise<LoadedListResult> {
  const source = listSource(src);
  if (!source) return Promise.reject(new ListError('That link is not a playlist, a list file of links, a Google Doc, a Drive folder or an archive.org item.'));
  limit = Math.max(1, Math.min(MAX_ITEMS, limit));
  const key = `list:${limit}:${src}`;
  const loaded = listCache.remember(key, LIST_TTL, async (): Promise<LoadedListResult> => {
    if (source.kind === 'drivefolder') return { dropped: 0, ...(await driveFolder(source.id, limit)) };
    if (source.kind === 'archive') return { dropped: 0, ...(await archiveItem(source.id, limit)) };
    if (source.kind === 'streaming' || source.kind === 'loc' || source.kind === 'eso') {
      const list: { title: string; items: ListPlaylistItem[]; truncated?: boolean; partial?: boolean } =
        source.kind === 'loc' ? await loc.loadList(source) : source.kind === 'eso' ? await eso.loadList(source) : await streaming.loadList(source);
      if (!list.items.length) throw new ListError('That list has nothing in it that can play here.');
      return { title: list.title, items: list.items.slice(0, limit), truncated: !!list.truncated || list.items.length > limit, dropped: 0, partial: !!list.partial };
    }
    let fetched: FetchedListText;
    try {
      fetched = await fetchListText(source.url);
    } catch (e) {
      // The address of a radio stream itself: that station, as one item.
      const msg = (e as { message?: string }).message;
      const station = /media file/.test(msg || '') ? await media.sniffRadio(src) : null;
      if (station) return { title: clean(station.title, 120), items: [station], truncated: false, dropped: 0, station: true };
      throw e;
    }
    const { text, name, type } = fetched;
    // A radio station's .m3u (its streams have no file name the player knows): the station, as one
    // item marked #radio (see server/radio.js).
    if (radio.looksLikeRadio(text, type)) {
      const station = await media.sniffRadio(src);
      if (station) return { title: clean(station.title, 120), items: [station], truncated: false, dropped: 0, station: true };
    }
    const parsed = parseLinkList(text);
    const entries = parsed.entries.slice(0, MAX_ITEMS);
    if (!entries.length) throw new ListError('That file has no links in it.');
    const { items, truncated, dropped, partial } = await resolveEntries(entries, limit);
    if (!items.length) throw new ListError('None of the links in that file can be played.');
    return { title: clean(parsed.title || name || source.name, 120) || 'Playlist', items, truncated: truncated || parsed.entries.length > MAX_ITEMS, dropped, partial };
  });
  // A list with some of it missing is loaded again soon, not kept for LIST_TTL.
  loaded.then(list => { if (list && list.partial) listCache.shorten(key, PARTIAL_LIST_TTL, loaded); }, () => {});
  return loaded;
}

/**
 * Loads any playlist the player takes: a YouTube playlist (id or link) or a list (see loadList).
 *
 * @param {string} src
 * @param {number} [youtubeMax] - The most videos taken from a YouTube playlist.
 */
export function loadAny(src: string, youtubeMax = 500): Promise<LoadedListResult> {
  const s = String(src || '').trim();
  const playlistId = youtubePlaylistId(s);
  if (playlistId) return youtubePlaylist(playlistId, youtubeMax);
  if (isSingleLink(s)) return loadSingle(s);
  return loadList(s);
}

/** A single video or stream link as a list of one. */
function loadSingle(src: string, limit = MAX_ITEMS): Promise<LoadedListResult> {
  return listCache.remember(`single:${src}`, LIST_TTL, async () => {
    const { items } = await resolveEntries([{ input: src }], limit);
    if (!items.length) throw new ListError("That video or stream can't be found or played.");
    return { title: clean(items.length === 1 ? items[0].title : src, 120) || 'Video', items, truncated: false, dropped: 0 };
  });
}
