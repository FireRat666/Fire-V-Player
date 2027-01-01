// Saved lists (Lists tab), pasted playlist prompts, preview queue, and local Tubi series resolution.

import { addWaits, canAdd, closeSearch, isHost, maxStart, send, showFrom } from './actions';
import { LIST_FRESH_MS, LIST_PREVIEWS_AT_ONCE, LIST_REPLY_MS } from './constants';
import type { ListPreviewResultPayload, SavedListItem, TubiSeriesResult, VideoItem } from './external';
import { saveUserLists, withoutMature } from './storage';
import type { ListEntry, PanelState, PendingList } from './types';

// The playlist or list of links in a pasted link, or null. A link to a video in a YouTube
// playlist (watch?v=...&list=PL...) counts, and the prompt offers just the video too.
export function listIn(panel: PanelState, text: string | null | undefined): PendingList | null {
  const q = String(text || '').trim();
  if (!q || panel.karaoke) return null;
  const id = panel.core.getPlaylistId(q) || (typeof panel.core.getListLink === 'function' ? panel.core.getListLink(q) : null);
  if (!id) return null;
  return { id, link: q, video: !!panel.core.getId(q) };
}

// Shows the Replace / Add All / Save to Lists question for a pasted playlist. True if it was one.
export function askAboutList(panel: PanelState, text: string): boolean {
  const found = listIn(panel, text);
  if (!found) return false;
  // A link already read as one radio station is that station (see onListPreview).
  const known = panel.listData.get(found.id);
  if (known && known.state === 'ready' && known.station && known.items.length === 1 && Date.now() - known.at < LIST_FRESH_MS) {
    showStation(panel, known.items[0]);
    return true;
  }
  // The search it answers: a station found later is only shown while no newer search has started.
  found.searchId = panel.searchId;
  panel.pendingList = found;
  requestList(panel, found.id, false); // its name and size, for the question
  panel.view = 'main';
  panel.render();
  return true;
}

// A pasted link that is one radio station, as the search's one result (it isn't kept as a search).
export function showStation(panel: PanelState, item: VideoItem): void {
  panel.pendingList = null;
  panel.pendingSearchKey = null;
  panel.onMessage({ path: Commands.SEARCH_RESULTS, data: [item], searchId: ++panel.searchId });
}

export function answerListPrompt(panel: PanelState, choice: 'replace' | 'append' | 'share' | 'save' | 'video' | null): void {
  const found = panel.pendingList;
  panel.pendingList = null;
  if (!found || !choice) {
    panel.render();
    return;
  }
  if (choice === 'replace') {
    replaceWithList(panel, found.id);
    closeSearch(panel);
  } else if (choice === 'append') {
    appendList(panel, found.id);
    closeSearch(panel);
  } else if (choice === 'share') {
    shareList(panel, found.id);
  } else if (choice === 'save') {
    saveList(panel, found.id);
  } else if (choice === 'video') {
    if (!canAdd(panel) && !addWaits(panel)) panel.setStatus('The player is locked: only the host can add videos.');
    else {
      send(panel, Commands.ADD_TO_PLAYLIST, found.link);
      panel.setStatus(addWaits(panel) ? 'Asking the host...' : 'Adding video...');
    }
  }
  panel.render();
}

// The room's shared lists, from the server (see playlistHandler.saveList), as Lists tab entries.
export function sharedLists(panel: PanelState): SavedListItem[] {
  const p = panel.core.player;
  const raw = p && Array.isArray(p.lists) ? p.lists : [];
  return raw
    .filter(l => l && typeof l.link === 'string' && typeof l.id === 'string')
    .map(l => {
      const room = /^room-list:/.test(l.link);
      return {
        id: l.link,
        label: room ? roomListName(panel, l.at) : String(l.title || 'Playlist'),
        shared: l.id,
        by: l.by && l.by.name ? String(l.by.name) : '',
        ...(room ? { room } : {})
      };
    });
}

// A playlist saved from the room has no name of its own: when it was saved tells them apart.
function roomListName(panel: PanelState, at: number | undefined): string {
  let when = '';
  try {
    when = new Date(Number(at)).toLocaleString((panel.i18n && panel.i18n.lang) || undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) {}
  return panel.tr('Saved playlist, {time}', { time: when });
}

// Saves the room's playlist as it is now to Lists, for a while (the host only; see the server's
// savePlaylist, which says so and answers with LISTS_UPDATED).
export function saveRoomPlaylist(panel: PanelState): void {
  if (send(panel, Commands.SAVE_LIST, { playlist: true })) panel.setStatus('Saving the playlist...', 0);
  else panel.setStatus('Not connected to the server. Reconnecting...', 4000);
}

// Saves a list to the room's shared Lists, for everyone here (the host, or anyone while unlocked).
// The server checks the list works first, and replies with LISTS_UPDATED and a message.
export function shareList(panel: PanelState, id: string): void {
  if (!canAdd(panel)) {
    panel.setStatus('The player is locked: only the host can save lists for everyone. Use Save for Me.');
    return;
  }
  send(panel, Commands.SAVE_LIST, { link: id });
  panel.setStatus('Saving the list for everyone...', 0);
  panel.view = 'main';
  panel.tab = 'lists';
}

// Takes a list out of the room's shared Lists (same rule as saving).
export function unshareList(panel: PanelState, list: SavedListItem): void {
  if (!canAdd(panel)) {
    panel.setStatus('The player is locked: only the host can remove shared lists.');
    return;
  }
  send(panel, Commands.REMOVE_LIST, { id: list.shared });
  if (panel.openListId === list.id) panel.openListId = null;
  panel.setStatus('Removed from the shared Lists.');
}

// Keeps a list in the Lists tab on this device ("My lists"), and shows it there.
export function saveList(panel: PanelState, id: string): void {
  const snippetLists = panel.savedLists || [];
  if (!panel.userLists.some(l => l.id === id) && !snippetLists.some(l => l.id === id)) {
    const data = panel.listData.get(id);
    const labelText =
      (data && data.state === 'ready' && data.title) ||
      (typeof panel.core.listLabel === 'function' ? panel.core.listLabel(id) : 'Playlist');
    panel.userLists.push({ id, label: labelText, user: true });
    saveUserLists(panel);
  }
  panel.extraLists = panel.extraLists.filter(l => l.id !== id);
  panel.setStatus('Saved to your own Lists, on this device.');
  panel.view = 'main';
  panel.openListId = null;
  toggleList(panel, id);
}

// Takes a list this viewer saved out of the Lists tab.
export function removeList(panel: PanelState, id: string): void {
  panel.userLists = panel.userLists.filter(l => l.id !== id);
  saveUserLists(panel);
  if (panel.openListId === id) panel.openListId = null;
  panel.setStatus('Removed from your own Lists.');
  panel.render();
}

// Takes a list opened for this visit out of the Lists tab.
export function removeExtraList(panel: PanelState, id: string): void {
  panel.extraLists = panel.extraLists.filter(l => l.id !== id);
  if (panel.openListId === id) panel.openListId = null;
  panel.render();
}

// The saved lists: the snippet's fixed ones (see Core.getSavedLists), the room's shared ones,
// this viewer's own (My lists), then any opened for this visit.
export function getLists(panel: PanelState): SavedListItem[] {
  if (!panel.savedLists) {
    panel.savedLists = typeof panel.core.getSavedLists === 'function' ? panel.core.getSavedLists() : [];
  }
  // A link in more than one keeps its first entry, with the shared details added (on a copy) so
  // it still gets its Remove button.
  const byId = new Map<string, SavedListItem>();
  const out: SavedListItem[] = [];
  panel.savedLists.concat(sharedLists(panel), panel.userLists, panel.extraLists).forEach(l => {
    const had = byId.get(l.id);
    if (!had) {
      const copy = Object.assign({}, l);
      byId.set(l.id, copy);
      out.push(copy);
    } else if (l.shared && !had.shared) {
      had.shared = l.shared;
      had.by = l.by;
    }
  });
  return out;
}

// The Lists tab's rows: each list, and the videos of the one that's open under it.
export function listEntries(panel: PanelState): ListEntry[] {
  const out: ListEntry[] = [];
  for (const list of getLists(panel)) {
    out.push({ kind: 'list', list });
    const data = panel.listData.get(list.id);
    if (panel.openListId === list.id && data && data.state === 'ready' && data.items) {
      data.items.forEach((item, index) => out.push({ kind: 'item', list, item, index }));
    }
  }
  return out;
}

// Asks the server for each saved list it hasn't sent yet, for their names and sizes.
export function loadSavedLists(panel: PanelState): void {
  getLists(panel).forEach(list => requestList(panel, list.id, false));
}

// Asks the server what's in a list (it replies with LIST_PREVIEW_RESULT), unless it's already
// being asked for or a recent answer is kept. `force` asks again even then (Retry). A list that
// was shown before keeps its videos on screen while it's loaded again.
export function requestList(panel: PanelState, id: string, force: boolean): void {
  checkListRequests(panel);
  if (panel.listsOut.has(id) || panel.listQueue.includes(id) || (panel.deviceLists && panel.deviceLists.has(id))) return;
  const had = panel.listData.get(id);
  // A list missing some episodes' details (a Tubi series read on this device) is read again.
  if (had && had.state === 'ready' && !had.partial && !force && Date.now() - had.at < LIST_FRESH_MS) return;
  if (!(had && had.state === 'ready')) panel.listData.set(id, { state: 'loading', at: Date.now() });
  // A Tubi series is read from this device first (see loadSeriesHere).
  if (isTubiSeries(id) && window.isBanter && typeof panel.core.tubiResolver === 'function') {
    loadSeriesHere(panel, id);
    return;
  }
  panel.listQueue.push(id);
  pumpLists(panel);
  panel.renderSoon();
}

export function isTubiSeries(link: string | null | undefined): boolean {
  const m = window.MediaSources ? MediaSources.detect(String(link || '')) : null;
  return !!m && m.type === 'tubi' && m.kind === 'series';
}

// A Tubi series' episodes from this device (tubi-native.js), as the server may be in a country
// Tubi doesn't serve; the server's list if this device can't.
export async function loadSeriesHere(panel: PanelState, id: string): Promise<void> {
  const deviceLists = (panel.deviceLists = panel.deviceLists || new Set());
  deviceLists.add(id);
  let list: TubiSeriesResult | null = null;
  try {
    const tubi = panel.core.tubiResolver ? await panel.core.tubiResolver() : null;
    if (tubi) list = await tubi.series(id);
  } catch (e) {
    console.warn('[PlaylistPanel] Tubi series on this device failed:', e);
  }
  deviceLists.delete(id);
  if (panel.destroyed) return;
  if (list && list.items.length) {
    // Episodes for adults (or a whole series) are left out where the world doesn't allow them.
    const items = withoutMature(panel, list.items);
    if (!items.length && list.mature) {
      const why = panel.tr("This series is for adults, and this world doesn't allow them.");
      panel.listData.set(id, { state: 'error', error: why });
      if (panel.openListId === id) panel.setStatus(why, 6000);
      panel.renderSoon();
      return;
    }
    // None left only because their details (and ratings) couldn't be read here: the server tries.
    if (items.length) {
      panel.listData.set(id, {
        state: 'ready',
        at: Date.now(),
        title: list.title || '',
        items,
        skipped: list.items.length - items.length,
        truncated: !!list.truncated,
        device: true,
        partial: !!list.partial
      });
      panel.renderSoon();
      return;
    }
  }
  panel.listQueue.push(id);
  pumpLists(panel);
  panel.renderSoon();
}

// Sends waiting list requests, LIST_PREVIEWS_AT_ONCE at most at a time, while connected.
export function pumpLists(panel: PanelState): void {
  checkListRequests(panel);
  const connected = typeof panel.core.connected === 'function' ? panel.core.connected() : true;
  while (connected && panel.listsOut.size < LIST_PREVIEWS_AT_ONCE && panel.listQueue.length) {
    const id = panel.listQueue.shift()!;
    panel.listsOut.set(id, Date.now());
    send(panel, Commands.LIST_PREVIEW, { id });
  }
  scheduleListExpiry(panel);
}

// While requests are out, checks again when the oldest would time out, so a stalled one shows
// its error and frees its place for the next waiting list without anyone touching the panel.
export function scheduleListExpiry(panel: PanelState): void {
  if (panel.listExpiryTimer) clearTimeout(panel.listExpiryTimer);
  panel.listExpiryTimer = null;
  if (panel.destroyed || !panel.listsOut.size) return;
  const oldest = Math.min(...panel.listsOut.values());
  panel.listExpiryTimer = setTimeout(() => {
    panel.listExpiryTimer = null;
    pumpLists(panel); // expires timed-out requests, sends waiting ones and schedules the next check
    panel.renderSoon();
  }, Math.max(0, oldest + LIST_REPLY_MS - Date.now()) + 50);
}

// Requests whose reply can't come any more: sent on a connection that has since been replaced
// (asked again on the new one), or with no reply for LIST_REPLY_MS.
export function checkListRequests(panel: PanelState): void {
  if (panel.core.ws !== panel.listsSocket) {
    panel.listsSocket = panel.core.ws;
    const lost = [...panel.listsOut.keys()].filter(id => !panel.listQueue.includes(id));
    panel.listsOut.clear();
    panel.listQueue.unshift(...lost);
  }
  const now = Date.now();
  for (const [id, at] of panel.listsOut) {
    if (now - at < LIST_REPLY_MS) continue;
    panel.listsOut.delete(id);
    const d = panel.listData.get(id);
    if (d && d.state === 'loading') panel.listData.set(id, { state: 'error', error: 'No reply from the server. Try again.' });
  }
}

export function onListPreview(panel: PanelState, data: ListPreviewResultPayload | null | undefined): void {
  if (!data || typeof data.id !== 'string') return;
  panel.listsOut.delete(data.id);
  pumpLists(panel);
  if (data.error) {
    panel.listData.set(data.id, { state: 'error', error: String(data.error) });
    if (panel.openListId === data.id) panel.setStatus(String(data.error), 6000);
    return;
  }
  const items = Array.isArray(data.items) ? data.items : [];
  // A pasted link the panel asked about as a list that is one radio station (its stream, or its
  // .m3u): shown as a search result to add, as a station's own link is, not as a list of one.
  const pl = panel.pendingList;
  if (data.station && items.length === 1 && pl && pl.id === data.id && pl.searchId === panel.searchId) showStation(panel, items[0]);
  // partial: some of it is missing (a Tubi series' episodes not read in time), so it's asked for again rather than kept fresh.
  panel.listData.set(data.id, {
    state: 'ready',
    at: Date.now(),
    title: data.title || '',
    items,
    skipped: data.skipped || 0,
    truncated: !!data.truncated,
    partial: !!data.partial,
    station: !!data.station
  });
  // A saved list keeps its real name for next time.
  const mine = data.title ? panel.userLists.find(l => l.id === data.id) : undefined;
  if (mine && data.title && mine.label !== data.title) {
    mine.label = data.title;
    saveUserLists(panel);
  }
}

// Opens a list under its row (closing any other), or closes it.
export function toggleList(panel: PanelState, id: string): void {
  if (panel.openListId === id) {
    panel.openListId = null;
    panel.render();
    return;
  }
  panel.openListId = id;
  const data = panel.listData.get(id);
  // Loads it if it hasn't been, failed, or was loaded a while ago.
  requestList(panel, id, !data || data.state === 'error');
  // The list's own row at the top, its videos under it.
  const entries = listEntries(panel);
  const at = entries.findIndex(e => e.kind === 'list' && e.list.id === id);
  panel.tab = 'lists';
  showFrom(panel, Math.max(0, Math.min(maxStart(entries.length), at)));
}

// Whether a list is still being read on this device (a Tubi series): what it holds isn't known yet.
export function readingHere(panel: PanelState, id: string): boolean {
  return !!(panel.deviceLists && panel.deviceLists.has(id));
}

// Adds a whole list to the end of the playlist (the host, or anyone while unlocked).
export function appendList(panel: PanelState, id: string): void {
  if (!canAdd(panel)) {
    panel.setStatus('The player is locked: only the host can add videos.');
    return;
  }
  if (readingHere(panel, id)) {
    panel.setStatus('Still reading this series. Try again in a moment.', 4000);
    return;
  }
  // A list read on this device (a Tubi series) may be one the server can't read: its videos are
  // added one by one, as they are.
  const data = panel.listData.get(id);
  if (data && data.state === 'ready' && data.device) {
    const inPlaylist = new Set(((panel.core.player && panel.core.player.playlist) || []).map(v => v.link));
    const items = data.items.filter(v => !inPlaylist.has(v.link)).slice(0, 300);
    if (!items.length) {
      panel.setStatus('All of these are already in the playlist.', 4000);
      return;
    }
    // Only what was sent is counted; the list stays here, so + All can be pressed again.
    const sent = items.filter(v => send(panel, Commands.ADD_TO_PLAYLIST, v)).length;
    if (sent < items.length) {
      panel.setStatus('Not connected to the server. Reconnecting...', 4000);
      return;
    }
    panel.setStatus(panel.tr(sent === 1 ? 'Adding {count} video...' : 'Adding {count} videos...', { count: sent }), 6000);
    return;
  }
  send(panel, Commands.FROM_PLAYLIST, { id, append: true, fromPlaylist: true });
  panel.setStatus('Adding the list to the playlist...', 0);
}

// Replaces the playlist with a list (the host only).
export function replaceWithList(panel: PanelState, id: string): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can load a playlist.');
    return;
  }
  const data = panel.listData.get(id);
  if (readingHere(panel, id)) {
    panel.setStatus('Still reading this series. Try again in a moment.', 4000);
    return;
  }
  if (data && data.state === 'ready' && data.device) {
    panel.setStatus('Use + All to add these episodes.');
    return;
  }
  send(panel, Commands.FROM_PLAYLIST, { id, shouldClear: true, fromPlaylist: true });
  panel.setStatus('Loading playlist...', 0);
}

// Opens a pasted list link in the Lists tab, for this visit.
export function browseList(panel: PanelState, id: string): void {
  if (!getLists(panel).some(l => l.id === id)) {
    panel.extraLists.push({
      id,
      label: typeof panel.core.listLabel === 'function' ? panel.core.listLabel(id) : 'Playlist',
      isDefault: false
    });
  }
  panel.view = 'main';
  panel.openListId = null;
  toggleList(panel, id);
}

/** Loads the world's own playlist (the snippet's `playlist`) in place of the room's. */
export function loadDefaultList(panel: PanelState): void {
  const ok = send(panel, Commands.FROM_PLAYLIST, { id: panel.core.params.playlist, shouldClear: true, fromPlaylist: true });
  if (ok) panel.setStatus('Loading playlist...');
  else panel.setStatus('Not connected to the server. Reconnecting...', 4000);
}
