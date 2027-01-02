// Search execution, Tubi local search fallback, search helpers, and clearing results/history.

import { send } from './actions';
import { canBrowse, openBrowse } from './browse';
import { resetScroll } from './build-views';
import { SEARCH_SOURCES, SITE_SEARCHES } from './constants';
import type { VideoItem } from './external';
import { askAboutList } from './saved-lists';
import { cachedSearch, keptResults, markShown, saveRecent, searchKey, withoutMature } from './storage';
import type { BrowseSiteKey, PanelState, SearchSourceKey } from './types';

export interface SearchRequestData {
  term: string;
  searchId: number;
  source?: SearchSourceKey;
}

// Puts text in the search box (and searchQuery, which normally follows the box's OnChange).
export function setSearchText(panel: PanelState, text: string): void {
  panel.searchQuery = text;
  if (panel.searchField) {
    try {
      panel.searchField.value = text;
    } catch (e) {}
  }
}

// One of karaoke's quick search options: "silence" searches for a silent track (to sing over
// nothing, or for a pause between songs); any other adds its words to the search.
export function searchOption(panel: PanelState, option: string): void {
  if (String(option).trim().toLowerCase() === 'silence') {
    setSearchText(panel, 'silence');
    doSearch(panel);
    return;
  }
  addSearchWord(panel, option);
}

// Karaoke channels among the quick options: a search is for one of them, so picking one takes the
// place of another.
const KARAOKE_CHANNELS = ['zoom karaoke', 'edkara'];

// Karaoke's helper words: adds one to the end of the search, once.
export function addSearchWord(panel: PanelState, word: string): void {
  let q = (panel.searchQuery || '').trim();
  // The words may be the space owner's (karaoke-search-options), so taken as plain text.
  const escaped = String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'i').test(q)) return;
  if (KARAOKE_CHANNELS.includes(String(word).toLowerCase())) {
    for (const other of KARAOKE_CHANNELS) q = q.replace(new RegExp(`(^|\\s)${other}(?=\\s|$)`, 'gi'), '').trim();
  }
  setSearchText(panel, q ? `${q} ${word}` : word);
  if (panel.searchField && typeof panel.searchField.Focus === 'function') {
    try {
      panel.searchField.Focus();
    } catch (e) {}
  }
}

// Search's results go, and a search still waiting is dropped: Search shows what it does before a
// search. They stay kept on this device (searching the same again is quick), but opening the
// panel again doesn't bring them back.
export function clearResults(panel: PanelState): void {
  if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
  panel.searchTimer = null;
  panel.searchId++; // a search still waiting doesn't bring results back when it's answered
  panel.pendingSearchKey = null;
  panel.searchResults = [];
  panel.searchHidden = 0;
  panel.searchPage = 0;
  try {
    localStorage.setItem(`${panel.searchCacheKey}:cleared`, String(Date.now()));
  } catch (e) {}
  resetScroll(panel);
  panel.setStatus('');
  panel.render();
}

export function clearRecent(panel: PanelState): void {
  panel.recentSearches = [];
  try {
    localStorage.removeItem(panel.recentKey);
  } catch (e) {}
  try {
    localStorage.removeItem(panel.searchCacheKey);
  } catch (e) {}
  panel.render();
}

// `songs`: to pick from what the link holds (Browse's album), so it isn't asked about as a list.
export function doSearch(panel: PanelState, songs = false): void {
  const q = (panel.searchQuery || '').trim();
  if (q.length < 2) {
    panel.setStatus('Type at least two characters to search.');
    return;
  }
  // A playlist link or ID asks whether to replace the playlist, add it all, or save it to Lists.
  if (songs) panel.pendingList = null;
  else if (askAboutList(panel, q)) return;
  saveRecent(panel, q);
  panel.tab = 'search';
  panel.sourceGridOpen = false; // the results show in its place
  // A search made recently on this device shows its kept results straight away. Links are
  // always looked up again (a stream may have gone live or offline).
  // A screen share room is looked up each time too, as it's a link made from the code.
  // A bare 11-character word is a YouTube id only when searching YouTube: on Tubi and the rest
  // it's a search (a pasted YouTube link still goes to the server, whatever the source).
  const bareId = !/[\/.]/.test(q);
  const isLink =
    /^(https?|rtspt?):\/\//i.test(q) ||
    (!!panel.core.getId(q) && (!bareId || panel.searchSource === 'youtube')) ||
    panel.searchSource === 'screen';
  // SoundCloud, Audiomack, Twitch and some others are searched on their own sites, beside the panel.
  if (!isLink && (SITE_SEARCHES as readonly string[]).includes(panel.searchSource)) {
    if (canBrowse(panel)) openBrowse(panel, panel.searchSource as BrowseSiteKey, q);
    else {
      panel.setStatus(
        panel.tr('Search {site} on its own site, then paste the song\'s link here.', { site: SEARCH_SOURCES[panel.searchSource].label }),
        8000
      );
      panel.render();
    }
    return;
  }
  const key = searchKey(panel, q, panel.searchSource);
  const hit = !isLink ? cachedSearch(panel, key) : null;
  const kept = hit ? keptResults(panel, hit) : null;
  if (kept) {
    if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
    panel.searchTimer = null;
    panel.searchId++; // a search still waiting doesn't replace these when it's answered
    panel.pendingSearchKey = null;
    panel.searchResults = kept.results;
    panel.searchHidden = Number(kept.hidden) || 0;
    panel.searchPage = 0;
    markShown(panel, key);
    resetScroll(panel);
    const n = kept.results.length;
    panel.setStatus(
      panel.tr(n === 1 ? '{count} result (from your recent searches)' : '{count} results (from your recent searches)', { count: n })
    );
    panel.render();
    return;
  }
  // Each search has an ID that comes back on its reply, so an earlier search answered late is
  // neither shown nor kept under this one's words.
  const searchId = ++panel.searchId;
  panel.pendingSearchKey = isLink ? null : { key, query: q };
  const data: SearchRequestData = { term: q, searchId };
  if (panel.searchSource !== 'youtube') data.source = panel.searchSource;
  // Tubi is searched from this device first, as its own site does (the server may be in a
  // country Tubi doesn't serve), then by the server.
  if (panel.searchSource === 'tubi' && !isLink && window.isBanter && typeof panel.core.tubiResolver === 'function') {
    searchTubiHere(panel, q, data);
  } else if (!askServer(panel, data)) {
    return;
  }
  console.log(`[PlaylistPanel] Searching for "${q}"...`);
  panel.setStatus('Searching...', 0);
  // The first search after the server starts can take a while, so count up instead of giving up early.
  if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
  const started = Date.now();
  panel.searchTimer = setInterval(() => {
    const secs = Math.round((Date.now() - started) / 1000);
    if (secs >= 120) {
      if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
      panel.searchTimer = null;
      console.warn('[PlaylistPanel] No search results from the server after 120s.');
      panel.setStatus('No reply from the server for that search. Try again.');
      panel.renderSoon(); // the search spinner stops
    } else {
      panel.setStatus(`${panel.tr('Searching...')} ${secs}s`, 0);
    }
  }, 1000);
  panel.tab = 'search';
  panel.render();
}

// A Tubi search from this device (tubi-native.js); the server's search if it finds nothing or can't.
export async function searchTubiHere(panel: PanelState, q: string, data: SearchRequestData): Promise<void> {
  let results: VideoItem[] | null = null;
  try {
    const tubi = panel.core.tubiResolver ? await panel.core.tubiResolver() : null;
    if (tubi) results = await tubi.search(q);
  } catch (e) {
    console.warn('[PlaylistPanel] Tubi search on this device failed:', e);
  }
  if (panel.destroyed || data.searchId !== panel.searchId) return; // a newer search replaced it
  // Titles for adults are left out where the world doesn't allow them (as the server does),
  // and the note under the results says how many.
  if (results && results.length) {
    const allowed = withoutMature(panel, results);
    panel.onMessage({ path: Commands.SEARCH_RESULTS, data: allowed, searchId: data.searchId, hidden: results.length - allowed.length });
    return;
  }
  console.log('[PlaylistPanel] No Tubi results from this device, so the server searches.');
  askServer(panel, data);
}

// Sends a search to the server. Not connected, it's over (send says so): no counting up to a reply
// that can't come.
function askServer(panel: PanelState, data: SearchRequestData): boolean {
  if (send(panel, Commands.SEARCH, data) !== false) return true;
  if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
  panel.searchTimer = null;
  panel.pendingSearchKey = null;
  panel.render();
  return false;
}
