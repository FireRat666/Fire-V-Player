// The open tab and view, and the page of rows shown.

import { resetScroll } from './build-views';
import { LIST_WINDOW } from './constants';
import type { VideoItem, WaitingVideoItem } from './external';
import { showLog, showQr } from './logs-qr';
import { listEntries, loadSavedLists } from './saved-lists';
import type { ListEntry, PanelState, PlaylistTabItem, TabId, ViewId } from './types';

// The list on the first tab: the playlist, then the videos waiting for the host to approve them
// (added while locked; after the playlist, so its indexes stay the same), or in karaoke mode the
// singer queue.
export function listItems(panel: PanelState): PlaylistTabItem[] {
  const p = panel.core.player || {};
  if (panel.karaoke) return p.players || [];
  const waiting = Array.isArray(p.waiting) ? p.waiting.map(w => Object.assign({ waiting: true as const }, w)) : [];
  return ([] as PlaylistTabItem[]).concat(p.playlist || [], waiting);
}

// Find is open, over the playlist. It's for the playlist only: karaoke's queue is short.
export function finding(panel: PanelState): boolean {
  return !!panel.findOpen && panel.tab === 'playlist' && !panel.karaoke;
}

// Plain text to look in: small letters, without accents.
function plain(text: unknown): string {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// The first tab's rows: all of listItems, or while Find is open the ones with every word typed
// in their title or in the name of whoever added them.
export function shownItems(panel: PanelState): PlaylistTabItem[] {
  const all = listItems(panel);
  const words = finding(panel) ? plain(panel.findQuery).split(/\s+/).filter(Boolean) : [];
  if (!words.length) return all;
  return all.filter(item => {
    const waiting = 'waiting' in item && item.waiting ? item as WaitingVideoItem : null;
    const v = waiting ? waiting.v : item as VideoItem;
    const text = plain(`${(v && v.title) || ''} ${(waiting ? waiting.name : v && v.user && v.user.name) || ''}`);
    return words.every(w => text.includes(w));
  });
}

// Opens or closes Find. Its box takes the tabs' place, and closing it goes back to the rows there were.
export function toggleFind(panel: PanelState, on: boolean): void {
  panel.findOpen = on;
  findFor(panel, '');
  if (panel.findField) {
    try {
      panel.findField.value = '';
      if (on && typeof panel.findField.Focus === 'function') panel.findField.Focus();
    } catch (e) {}
  }
}

export function findFor(panel: PanelState, text: string): void {
  panel.findQuery = text;
  panel.findPage = 0;
  resetScroll(panel);
  panel.render();
}

// Rows in the scroll view at once.
export function pageSize(): number {
  return LIST_WINDOW;
}

// Where the current tab's rows start (an item index), and setting it.
export function tabStart(panel: PanelState): number {
  return panel.tab === 'search' ? panel.searchPage : panel.tab === 'lists' ? panel.listsPage : finding(panel) ? panel.findPage || 0 : panel.page;
}
export function setTabStart(panel: PanelState, start: number): void {
  if (panel.tab === 'search') panel.searchPage = start;
  else if (panel.tab === 'lists') panel.listsPage = start;
  else if (finding(panel)) panel.findPage = start;
  else panel.page = start;
}

// What the current tab lists.
export function tabItems(panel: PanelState): Array<VideoItem | ListEntry | PlaylistTabItem> {
  if (panel.tab === 'search') return panel.searchResults;
  if (panel.tab === 'lists') return listEntries(panel);
  return shownItems(panel);
}

// The furthest a tab's rows can start: the last full window.
export function maxStart(total: number): number {
  return Math.max(0, total - pageSize());
}

// Moves the rows by `delta` windows, or to either end with -Infinity / Infinity.
export function changePage(panel: PanelState, delta: number): void {
  const size = pageSize();
  const from = tabStart(panel);
  showFrom(panel, Math.min(maxStart(tabItems(panel).length), Math.max(0, from + delta * size)));
}

// Shows the current tab's rows from item `start`, at the top of the scroll view.
export function showFrom(panel: PanelState, start: number): void {
  const hasChanged = start !== tabStart(panel);
  setTabStart(panel, start);
  if (hasChanged) resetScroll(panel);
  panel.render();
}

// Where the playing video is: its row near the top (one before it shows above), or its page.
export function currentStart(panel: PanelState): number {
  const player = panel.core.player;
  const current = player && typeof player.currentTrack === 'number' ? player.currentTrack : 0;
  const total = listItems(panel).length;
  return Math.min(maxStart(total), Math.max(0, current - 1));
}

// The Now button: the playlist tab, at the playing video.
export function showCurrent(panel: PanelState): void {
  panel.findOpen = false;
  if (panel.tab !== 'playlist') {
    panel.tab = 'playlist';
    resetScroll(panel);
  }
  showFrom(panel, currentStart(panel));
}
export function setTab(panel: PanelState, tab: TabId): void {
  if (tab !== panel.tab) resetScroll(panel);
  if (tab !== 'search') panel.sourceGridOpen = false;
  if (tab !== 'playlist') panel.findOpen = false;
  panel.tab = tab;
  if (tab === 'lists') loadSavedLists(panel);
  panel.render();
}
export function setView(panel: PanelState, view: ViewId): void {
  panel.view = view;
  panel.render();
  if (view === 'info') {
    showQr(panel);
    showLog(panel);
  }
}
