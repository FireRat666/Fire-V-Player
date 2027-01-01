// The tabs, the rows of the open one, and what an empty list says.

import { canAdd, finding, maxStart, pageSize, pulseSearchNudge, setTabStart, tabStart } from './actions';
import { SCREEN_SHARE_PUBLISH, SCREEN_SHARE_WATCH, SEARCH_SOURCES } from './constants';
import { changed } from './elements';
import type { PlayerStateData, SingerItem, VideoItem, WaitingVideoItem } from './external';
import { getLists } from './saved-lists';
import type { ListEntry, PanelState, PlaylistTabItem } from './types';
import {
  fillPlaylistRow,
  fillWaitingRow,
  fillSingerRow,
  fillSearchRow,
  fillListRow,
  fillListItemRow
} from './render-rows';

function isWaitingItem(item: PlaylistTabItem): item is WaitingVideoItem {
  return 'waiting' in item && item.waiting === true;
}

// The tabs with their counts, and what's under them on Search.
export function renderTabs(panel: PanelState, playlist: VideoItem[], list: PlaylistTabItem[], hasPlaylist: boolean, onSearch: boolean, onLists: boolean): void {
  const waitingCount = panel.karaoke ? 0 : list.length - playlist.length;
  const firstCount = `(${panel.karaoke ? list.length : playlist.length}${waitingCount ? `+${waitingCount}` : ''})`;
  {
    // The kit's tabs: key:label;key:label (a label can't hold ; or start a key with :).
    const lists = panel.karaoke ? null : getLists(panel);
    const clean = (t: string): string => String(t).replace(/[;:]/g, ' ');
    // In capitals, as the menu's tabs are.
    const up = (t: string): string => clean(t).toLocaleUpperCase();
    const choices = [`playlist:${up(`${panel.tr(panel.karaoke ? 'Singers' : 'Playlist')} ${firstCount}`)}`];
    if (lists) choices.push(`lists:${up(`${panel.tr('Lists')}${lists.length ? ` (${lists.length})` : ''}`)}`);
    const searchName = up(panel.tr(panel.karaoke ? 'Search Songs' : 'Search'));
    choices.push(`search:${searchName}`);
    // The pointer at the Search tab names it as the tab does, in the viewer's language.
    panel.setText(
      panel.searchNudgeBtn,
      `${panel.tr(panel.karaoke ? 'Press {search} above to find a song' : 'Press {search} above to find a video', { search: searchName })}`,
      true
    );
    const joined = choices.join(';');
    if (panel.kitTabs && panel.kitTabsChoices !== joined) {
      panel.kitTabsChoices = joined;
      panel.kitTabs.choices = joined;
    }
    const v = onSearch ? 'search' : onLists ? 'lists' : 'playlist';
    if (panel.kitTabs && changed(panel, panel.kitTabs, 'value', v)) panel.kitTabs.value = v;
  }
  // Find's box, in place of the tabs.
  const find = finding(panel);
  panel.display(panel.kitTabs, !find);
  panel.display(panel.tabsSpacer, !find);
  panel.display(panel.findRow, find);
  panel.display(panel.findBtn, !find && !onSearch && !onLists && hasPlaylist);
  if (panel.nowBtn) {
    panel.display(panel.nowBtn, !!(!find && !onSearch && hasPlaylist && (panel.tab !== 'playlist' || list.length > pageSize())));
  }
  panel.display(panel.searchRow, onSearch);
  const nudge = !panel.searchFound && !onSearch;
  panel.display(panel.searchNudgeRow, nudge);
  // Pulsing only on the main view (not under More or Info), back when it's shown again.
  pulseSearchNudge(panel, nudge && panel.view === 'main');
  panel.display(panel.phoneCard, onSearch && !!panel.pasteCode);
  panel.display(panel.searchToolsRow, onSearch);
  const recent = panel.recentSearches;
  (panel.recentBtns || []).forEach((btn, k) => {
    panel.display(btn, k < recent.length);
    if (k < recent.length) panel.setText(btn, recent[k], true); // a search as typed, never translated
  });
  panel.display(panel.recentLabel, recent.length > 0);
  panel.display(panel.clearRecentBtn, recent.length > 0);
  panel.display(panel.clearResultsBtn, onSearch && (panel.searchResults.length > 0 || panel.searchHidden > 0 || !!panel.searchTimer));
}

// The open tab's rows, and which of its pages they are.
export function renderRows(panel: PanelState, player: PlayerStateData, playlist: VideoItem[], list: PlaylistTabItem[], listItemsForTab: Array<ListEntry | VideoItem | PlaylistTabItem>, host: boolean, onSearch: boolean, onLists: boolean): void {
  const size = pageSize();
  const pages = Math.max(1, Math.ceil(listItemsForTab.length / size));
  const start = Math.min(tabStart(panel), maxStart(listItemsForTab.length));
  setTabStart(panel, start);
  // The window of rows in the scroll view: "21-40 / 300". Nothing to count (Search before a
  // search) shows nothing, rather than 0 / 0 on its own.
  panel.setText(
    panel.pageLabel,
    listItemsForTab.length ? `${start + 1}-${Math.min(listItemsForTab.length, start + size)} / ${listItemsForTab.length}` : '0 / 0'
  );
  panel.display(panel.pageLabel, listItemsForTab.length > 0);
  // Back and forward only when there's more than fits, first and last from 3 windows.
  panel.display(panel.prevPageBtn, pages > 1);
  panel.display(panel.nextPageBtn, pages > 1);
  panel.display(panel.firstPageBtn, pages > 2);
  panel.display(panel.lastPageBtn, pages > 2);

  // Rows
  const allowAdd = canAdd(panel);
  const inPlaylist = onLists || onSearch ? new Set(playlist.map(v => v.link)) : null;
  panel.waitingLinks = new Set(list.filter(isWaitingItem).map(v => v.v && v.v.link));
  const rows = panel.rows || [];
  const find = finding(panel);
  for (let k = 0; k < rows.length; k++) {
    const slot = rows[k];
    const i = start + k;
    const v = k < size ? listItemsForTab[i] : null;
    panel.display(slot.row, !!v);
    if (!v) continue;
    const isWait = !onLists && !onSearch && isWaitingItem(v as PlaylistTabItem);
    if (slot.votes && (onLists || onSearch || panel.karaoke || isWait)) panel.display(slot.votes, false);
    slot.isList = onLists && (v as ListEntry).kind === 'list';
    if (onLists) {
      const entry = v as ListEntry;
      if (entry.kind === 'list') fillListRow(panel, slot, entry.list, host, allowAdd);
      else fillListItemRow(panel, slot, entry, host, allowAdd, inPlaylist);
    } else if (onSearch) {
      fillSearchRow(panel, slot, v as VideoItem, host, inPlaylist);
    } else if (panel.karaoke) {
      fillSingerRow(panel, slot, v as SingerItem, i, listItemsForTab as SingerItem[], host);
    } else if (isWait) {
      fillWaitingRow(panel, slot, v as WaitingVideoItem, host);
    } else {
      // A found video keeps its own place in the playlist.
      fillPlaylistRow(panel, slot, v as VideoItem, find ? playlist.indexOf(v as VideoItem) : i, player, host);
    }
  }
}

// What an empty list says, and how many results were left out.
export function renderEmpty(panel: PanelState, listItemsForTab: Array<ListEntry | VideoItem | PlaylistTabItem>, host: boolean, onSearch: boolean, onLists: boolean): void {
  let empty = '';
  let literal = false;
  const sharing = !listItemsForTab.length && onSearch && !panel.karaoke && panel.searchSource === 'screen';
  if (sharing) {
    // What a screen share's name is, and how to start one (see SCREEN_SHARE_PUBLISH).
    const name = { name: 'YOURNAME' };
    empty = [
      panel.tr("To share your PC's screen, open this page on the PC, with {name} changed to a name of your own (it can be anything):", name),
      SCREEN_SHARE_PUBLISH,
      panel.tr('Then search here for that name, or paste this link with {name} changed to the same name:', name),
      SCREEN_SHARE_WATCH
    ].join('\n\n');
    literal = true;
  } else if (!listItemsForTab.length) {
    if (onLists) {
      empty =
        'No saved lists. Paste a YouTube playlist or a list of links into Search and choose ★ Save for Everyone or ☆ Save for Me.';
    } else if (onSearch) {
      // The site that's picked: its name is the same in every language.
      empty = panel.karaoke
        ? panel.tr('Search for a song above, or paste a link.')
        : panel.tr('Search {site} above, or paste a YouTube, Twitch, Vimeo or video link.', { site: SEARCH_SOURCES[panel.searchSource].label });
      literal = true;
    } else if (panel.karaoke) {
      empty = host
        ? 'No singers yet. Use Search to pick a song and join the queue.'
        : 'No singers yet. Use Search to pick a song and join the queue. Whoever runs the karaoke should take over the player first: press the host name at the top, then Take Over.';
    } else if (finding(panel) && panel.findQuery) {
      empty = 'Nothing in the playlist has those words.';
    } else {
      empty = 'The playlist is empty. Use Search to add videos.';
    }
  }
  panel.setText(panel.emptyLabel, empty, literal);
  panel.display(panel.emptyLabel, !!empty);
  if (empty && panel.emptyLabel) {
    const icon = onLists ? 'bookmark' : sharing ? 'videocam' : onSearch ? 'search' : panel.karaoke ? 'mic' : finding(panel) ? 'search' : 'videocam';
    if (changed(panel, panel.emptyLabel, 'icon', icon)) panel.emptyLabel.icon = icon;
  }
  const noVideos = !((panel.core.player && panel.core.player.playlist) || []).length;
  panel.display(panel.emptyDefaultBtn, !onSearch && !onLists && !panel.karaoke && host && noVideos && !!panel.core.params.playlist);
  panel.display(panel.madeWithRow, onSearch && !listItemsForTab.length);
  const hidden = onSearch ? panel.searchHidden || 0 : 0;
  if (hidden) {
    panel.setText(
      panel.hiddenNote,
      panel.tr(
        hidden === 1
          ? '{count} result hidden: it is for adults, and this world does not allow those.'
          : '{count} results hidden: they are for adults, and this world does not allow those.',
        { count: hidden }
      )
    );
  }
  panel.display(panel.hiddenNote, hidden > 0);
}
