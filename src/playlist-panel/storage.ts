// Device localStorage persistence: settings, recent searches, search result cache, and user-saved lists.

import { SEARCH_CACHE_MS, SEARCH_CACHE_SIZE, SEARCH_SOURCES } from './constants';
import type { SavedListItem, VideoItem } from './external';
import type { PanelState, SearchCacheEntry, SearchSourceKey } from './types';

export function loadSetting<T extends string>(key: string, choices: readonly T[], def: T): T {
  try {
    const v = localStorage.getItem(key);
    return v !== null && (choices as readonly string[]).includes(v) ? (v as T) : def;
  } catch (e) {
    return def;
  }
}

export function saveSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (e) {}
}

// The items this world allows: those marked for adults are left out unless it allows them.
export function withoutMature<T extends { mature?: boolean } | null | undefined>(panel: PanelState, items: T[]): T[] {
  return panel.core.allowMature === true ? items : items.filter(item => !(item && item.mature === true));
}

// The sources this world can use: a screen share needs links from other sites (untrusted-links),
// and Bilibili needs titles for adults (mature-links), as its videos have no ratings.
// Karaoke has the ones with songs.
export function searchSources(panel: PanelState): SearchSourceKey[] {
  if (panel.karaoke) return ['youtube', 'archiveaudio', 'audiomack', 'audius', 'beatsaver', 'hayasaka', 'monochrome', 'soundcloud'];
  return (Object.keys(SEARCH_SOURCES) as SearchSourceKey[]).filter(k => (k !== 'screen' || panel.core.allowUntrusted === true) && (k !== 'bilibili' || panel.core.allowMature === true));
}

export function loadRecent(panel: PanelState): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(panel.recentKey) || '[]');
    return Array.isArray(list)
      ? list.filter((q): q is string => typeof q === 'string' && !!q.trim()).slice(0, 5)
      : [];
  } catch (e) {
    return [];
  }
}

export function saveRecent(panel: PanelState, query: string): void {
  panel.recentSearches = [query, ...panel.recentSearches.filter(q => q.toLowerCase() !== query.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem(panel.recentKey, JSON.stringify(panel.recentSearches));
  } catch (e) {}
}

// ---- search results kept on this device

// Kept apart by whether the world allows titles for adults: the server's results have lost
// their marks, so results kept where they were allowed can't be filtered afterwards.
export function searchKey(panel: PanelState, query: string, source?: string): string {
  return `${source || 'youtube'}:${matureTag(panel)}:${String(query || '').trim().toLowerCase()}`;
}

export function matureTag(panel: PanelState): 'all' | 'safe' {
  return panel.core.allowMature === true ? 'all' : 'safe';
}

// Kept results as this world allows them (device results still have their marks), with the
// ones left out added to the hidden count.
export function keptResults(panel: PanelState, hit: SearchCacheEntry): { results: VideoItem[]; hidden: number } {
  const results = withoutMature(panel, hit.results);
  return { results, hidden: (Number(hit.hidden) || 0) + hit.results.length - results.length };
}

export function readSearchCache(panel: PanelState): Record<string, SearchCacheEntry> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(panel.searchCacheKey) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? (all as Record<string, SearchCacheEntry>) : {};
  } catch (e) {
    return {};
  }
}

// The saved results for a search, if it was made in the last SEARCH_CACHE_MS.
export function cachedSearch(panel: PanelState, key: string): SearchCacheEntry | null {
  const hit = readSearchCache(panel)[key];
  if (!hit || !Array.isArray(hit.results) || !hit.results.length) return null;
  if (Date.now() - (hit.at || 0) > SEARCH_CACHE_MS) return null;
  return hit;
}

// Keeps a successful search's results, the newest SEARCH_CACHE_SIZE searches only.
export function saveSearch(panel: PanelState, key: string, query: string, results: VideoItem[], hidden: number): void {
  const all = readSearchCache(panel);
  all[key] = { query, at: Date.now(), results, hidden: Number(hidden) || 0 };
  const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
  keys.slice(SEARCH_CACHE_SIZE).forEach(k => delete all[k]);
  try {
    localStorage.setItem(panel.searchCacheKey, JSON.stringify(all));
  } catch (e) {
    // Storage full: keep just this one.
    try {
      localStorage.setItem(panel.searchCacheKey, JSON.stringify({ [key]: all[key] }));
    } catch (e2) {}
  }
}

// A kept search shown again (searched for once more): when, apart from when its results came
// (`at`, which says how fresh they are), so the panel opened later shows it again.
export function markShown(panel: PanelState, key: string): void {
  const all = readSearchCache(panel);
  if (!all[key]) return;
  all[key].shown = Date.now();
  try {
    localStorage.setItem(panel.searchCacheKey, JSON.stringify(all));
  } catch (e) {}
}

// Opening the panel again shows the last search's results, if they were kept.
export function restoreLastSearch(panel: PanelState): void {
  const all = readSearchCache(panel);
  const tag = matureTag(panel);
  const last = (k: string): number => Math.max(all[k].at || 0, all[k].shown || 0);
  const newest = Object.keys(all).filter(k => k.split(':')[1] === tag).sort((a, b) => last(b) - last(a))[0];
  const hit = newest ? cachedSearch(panel, newest) : null;
  if (!hit) return;
  // Not results cleared since (see clearResults), unless searched for again after that.
  let cleared = 0;
  try {
    cleared = Number(localStorage.getItem(`${panel.searchCacheKey}:cleared`)) || 0;
  } catch (e) {}
  if (last(newest) <= cleared) return;
  const kept = keptResults(panel, hit);
  panel.searchResults = kept.results;
  panel.searchHidden = kept.hidden;
  panel.searchQuery = hit.query || '';
  const source = newest.split(':')[0] as SearchSourceKey;
  if (SEARCH_SOURCES[source] && searchSources(panel).includes(source)) panel.searchSource = source;
}

// ---- lists saved from a link (Lists tab), kept on this device for this world

export function loadUserLists(panel: PanelState): SavedListItem[] {
  try {
    let saved = localStorage.getItem(panel.userListsKey);
    if (saved == null && panel.legacyListsKey) saved = localStorage.getItem(panel.legacyListsKey);
    const list: unknown = JSON.parse(saved || '[]');
    return Array.isArray(list)
      ? list
          .filter((l): l is { id: string; label?: unknown } => !!l && typeof l === 'object' && typeof (l as { id?: unknown }).id === 'string')
          .map(l => ({ id: l.id, label: String(l.label || 'Playlist'), user: true }))
      : [];
  } catch (e) {
    return [];
  }
}

export function saveUserLists(panel: PanelState): void {
  try {
    localStorage.setItem(panel.userListsKey, JSON.stringify(panel.userLists.map(l => ({ id: l.id, label: l.label }))));
  } catch (e) {}
}
