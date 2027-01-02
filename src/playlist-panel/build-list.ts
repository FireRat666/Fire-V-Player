// The tabs, the page buttons and the rows of the list.

import { changePage, findFor, openSearch, setTab, showCurrent, toggleFind } from './actions';
import { FIRST_ROWS, LIST_WINDOW, ROW_CHUNK, SEARCH_NUDGE_GLOWS, SEARCH_NUDGE_PINKS } from './constants';
import { button, div, label, textField } from './elements';
import type { PanelElement } from './external';
import { kitScrollColumn } from './kit';
import { loadSetting } from './storage';
import { loadDefaultList } from './saved-lists';
import { applyTabsLook } from './theme';
import type { PanelState, RowSlot } from './types';
import type { RowBuilder } from './build-common';
import { tip, TIPS } from './tips';

// Page buttons beside the tabs: first, back, forward, last. They move the window of rows (see
// LIST_WINDOW), and Now goes back to the playing video.
export async function buildPageNav(panel: PanelState, parent: PanelElement): Promise<void> {
  const pageBtn = { marginLeft: '2px', marginRight: '2px', round: true, kitSize: 'md', kitVariant: 'outline' };
  panel.nowBtn = panel.karaoke
    ? null
    : tip(panel, await button(
        panel,
        parent,
        '◉ Now',
        () => showCurrent(panel),
        Object.assign({}, pageBtn, { round: false, kitVariant: 'secondary', kitIconSize: 'md', marginRight: '6px' })
      ), TIPS.now);
  panel.firstPageBtn = tip(panel, await button(panel, parent, '⇤', () => changePage(panel, -Infinity), pageBtn), TIPS.firstPage);
  panel.prevPageBtn = tip(panel, await button(panel, parent, '‹', () => changePage(panel, -1), pageBtn), TIPS.prevPage);
  panel.pageLabel = await label(panel, parent, '1 / 1', { fontSize: '19px', width: '104px', textAlign: 'center', flexShrink: 0 });
  panel.nextPageBtn = tip(panel, await button(panel, parent, '›', () => changePage(panel, 1), pageBtn), TIPS.nextPage);
  panel.lastPageBtn = tip(panel, await button(panel, parent, '⇥', () => changePage(panel, Infinity), pageBtn), TIPS.lastPage);
}

// One list row: the video's picture (16:9), its title with a line under it (who added it, and
// its length at that line's right end), the votes as a count pill and up to five buttons. Our
// own labels rather than the kit's list row, whose title and line under it have no room for the
// length: beside the title it cut the title short. The rows are dark in either theme, as the
// kit's buttons on them are.
export async function makeRow(panel: PanelState, parent: PanelElement): Promise<RowSlot> {
  const w = await div(panel, parent, {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    paddingLeft: '8px',
    paddingRight: '6px',
    paddingTop: '5px',
    paddingBottom: '5px',
    marginBottom: '4px',
    borderRadius: '12px'
  });
  w.fvpKitRow = true;
  w.fvpNoTheme = true;
  const thumb = await div(panel, w, {
    width: '112px',
    height: '63px',
    flexShrink: 0,
    borderRadius: '8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  });
  thumb.SetStyles({ backgroundColor: 'rgb(0, 0, 0)' });
  // A glyph in place of a picture, for a row without one.
  const thumbIcon = panel.ui!.CreateKitIcon(thumb);
  thumbIcon.size = 'lg';
  thumbIcon.tone = 'muted';
  thumbIcon.SetStyles({ display: 'none' });
  const info = await div(panel, w, {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    minWidth: '0px',
    marginLeft: '14px',
    marginRight: '6px',
    overflow: 'hidden'
  });
  const cut = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
  const title = await label(panel, info, '', Object.assign({ fontSize: '20px' }, cut));
  const line = await div(panel, info, { display: 'flex', flexDirection: 'row', alignItems: 'center', marginTop: '3px' });
  const sub = await label(panel, line, '', Object.assign({ fontSize: '17px', color: '#aaaaaa', flexGrow: 1, flexShrink: 1, minWidth: '0px' }, cut));
  const meta = await label(panel, line, '', { fontSize: '19px', color: '#cccccc', flexShrink: 0, marginLeft: '12px', whiteSpace: 'nowrap' });
  // Read-out only: the vote buttons beside it do the voting.
  const votes = panel.ui!.CreateKitCountPill(w);
  votes.icon = 'thumb-up';
  votes.size = 'md';
  votes.interactive = false;
  votes.SetStyles({ flexShrink: 0, marginLeft: '6px', marginRight: '6px', display: 'none' });
  const slot: RowSlot = { row: w, thumb, thumbIcon, title, sub, meta, votes, buttons: [], actions: [], tips: [] };
  // A playlist row has the most: play, play next, up, down and remove.
  for (let b = 0; b < (panel.karaoke ? 4 : 5); b++) {
    const idx = b;
    const btn = tip(panel, await button(
      panel,
      w,
      '',
      () => {
        const fn = slot.actions[idx];
        if (fn) fn();
      },
      { kitSize: 'md', marginLeft: '3px', marginRight: '3px' }
    ), () => slot.tips[idx] || '');
    slot.buttons.push(btn);
  }
  // Hidden until it has something to show, so a row built ahead of time stays out of the way.
  panel.display(w, false);
  return slot;
}

// A row's line under the title, and its length at that line's right end.
export function setRowLines(panel: PanelState, slot: RowSlot, parts: string[], dur?: string): void {
  panel.setText(slot.sub, parts.filter(Boolean).join('  -  '), true);
  panel.setText(slot.meta, dur || '', true);
}

// Builds the rest of the scroll view's rows (up to LIST_WINDOW) a few at a time after the panel
// is ready, so opening it isn't held up and Unity isn't sent hundreds of elements at once.
export async function growRows(panel: PanelState): Promise<void> {
  if (panel.growing || !panel.rows || !panel.listCol) return;
  panel.growing = true;
  try {
    while (!panel.destroyed && panel.rows.length < LIST_WINDOW) {
      await new Promise<void>(resolve => setTimeout(resolve, 60));
      if (panel.destroyed) return;
      for (let k = 0; k < ROW_CHUNK && panel.rows.length < LIST_WINDOW; k++) {
        panel.rows.push(await makeRow(panel, panel.listCol));
      }
      panel.renderSoon();
    }
  } catch (e) {
    if (!panel.destroyed) console.warn(`[PlaylistPanel] Stopped adding list rows at ${panel.rows.length}:`, e);
  } finally {
    panel.growing = false;
  }
}

// Puts the scroll view back at the top after the rows move to another part of the list. The SDK
// has no call to scroll a ScrollView, so the rows are hidden for a moment: with nothing in it,
// UI Toolkit clamps the scroll position to the top.
export function resetScroll(panel: PanelState): void {
  if (!panel.listCol) return;
  panel.display(panel.listCol, false);
  if (panel.scrollTimer) clearTimeout(panel.scrollTimer);
  panel.scrollTimer = setTimeout(() => {
    panel.scrollTimer = null;
    if (!panel.destroyed && panel.listCol) panel.display(panel.listCol, true);
  }, 150);
}

// The tabs, their page buttons, and the pointer at the Search tab.
export async function buildTabs(panel: PanelState, row: RowBuilder): Promise<void> {
  const tabs = await row(panel.mainView!, { marginTop: '6px' });
  // The kit's tabs, as the menu's sub-navigation (underline): the playlist (or singers), saved
  // lists, and search. Their labels, with counts, are set in render. (The kit's pill tabs are
  // for picking one of a few settings, not for pages.)
  panel.kitTabs = panel.ui!.CreateKitTabs(tabs);
  panel.kitTabs.variant = 'underline';
  panel.kitTabs.SetStyles({ flexShrink: 0, marginRight: '8px' });
  panel.kitTabs.OnChange(e => {
    if (!e || panel.core.blocked) return;
    const v = String(e.value);
    if (v === 'search') openSearch(panel);
    else if (v === 'playlist' || v === 'lists') setTab(panel, v);
  });
  applyTabsLook(panel);
  if (!panel.karaoke) {
    // Find in the playlist: its box takes the tabs' place on this same line, so the list keeps its height.
    panel.findBtn = tip(panel, await button(panel, tabs, '@search', () => toggleFind(panel, true), { round: true, kitSize: 'md', kitVariant: 'outline', marginLeft: '2px', display: 'none' }), TIPS.find);
    panel.findRow = await div(panel, tabs, { display: 'none', flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: '0px', marginRight: '8px' });
    panel.findField = await textField(panel, panel.findRow, 'Find in the playlist', v => findFor(panel, v), () => {}, true);
    tip(panel, await button(panel, panel.findRow, '✕', () => toggleFind(panel, false), { round: true, kitSize: 'md', kitVariant: 'outline' }), TIPS.findClose);
  }
  panel.tabsSpacer = await div(panel, tabs, { flexGrow: 1 });
  await buildPageNav(panel, tabs);
  // Some viewers don't see the Search tab among the others until someone points it out. Until
  // Search has been opened once on this device, a hot pink button under the tabs, pulsing,
  // opens it (see render and pulseSearchNudge). It doesn't point at the tab: the tabs' widths
  // change with their counts and language. On a line of its own, so the tabs' row keeps its
  // room for the page buttons.
  panel.searchFound = loadSetting('fvpSearchFound', ['1'] as const, '' as '1' | '') === '1';
  panel.searchNudgeRow = await row(panel.mainView!, { display: 'none', marginTop: '2px' });
  // Its words come at render, translated, for the search tab there is (see render).
  panel.searchNudgeBtn = tip(panel, await button(panel, panel.searchNudgeRow, '', () => openSearch(panel), {
    plain: true,
    backgroundColor: SEARCH_NUDGE_PINKS[0],
    color: '#ffffff',
    fontSize: '22px',
    fontWeight: 'bold',
    borderRadius: '22px',
    borderWidth: '3px',
    borderColor: SEARCH_NUDGE_GLOWS[0],
    marginLeft: '2px'
  }), TIPS.openSearch);
}

// The list's scroll view, its rows, and what it shows when it's empty.
export async function buildList(panel: PanelState): Promise<void> {
  // List rows: a fixed pool in the kit's scroll view (with its thin scrollbar), re-filled as the
  // list or its window changes.
  const made = await kitScrollColumn(panel, panel.mainView!, { marginTop: '6px' });
  const list = (panel.listCol = made.col);
  panel.scroller = made.scroller;
  // Under the search results: how many were left out as titles for adults (see render).
  panel.hiddenNote = await label(panel, panel.mainView, '', {
    display: 'none',
    color: '#aaaaaa',
    fontSize: '18px',
    textAlign: 'center',
    whiteSpace: 'normal',
    flexShrink: 0,
    marginTop: '4px'
  });
  // First, so rows added later go after it (it only shows when there are no rows): the kit's
  // empty state, a quiet glyph and a line or two (its icon is set in render).
  panel.emptyLabel = panel.ui!.CreateKitEmptyState(list);
  panel.emptyLabel.fvpTextProp = 'message';
  panel.emptyLabel.SetStyles({ flexShrink: 0, marginTop: '12px' });
  // Under it while the playlist is empty: the world's default one (the host only).
  if (!panel.karaoke) {
    panel.emptyDefaultBtn = tip(panel, await button(panel, list, '↻ Load Default Playlist', () => loadDefaultList(panel), {
      display: 'none',
      alignSelf: 'center',
      marginTop: '16px',
      backgroundColor: '#2e7d32'
    }), TIPS.loadDefault);
  }
  // Under it while Search has no results.
  panel.madeWithRow = await div(panel, list, {
    display: 'none',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
    marginTop: '28px'
  });
  const madeWith = { color: '#888888', fontSize: '20px' };
  await label(panel, panel.madeWithRow, 'Made with', madeWith);
  await label(panel, panel.madeWithRow, '\u2665', { color: '#e53935', fontSize: '24px', marginLeft: '6px', marginRight: '6px' });
  await label(panel, panel.madeWithRow, 'by FireRat', madeWith);
  panel.rows = [];
  for (let k = 0; k < FIRST_ROWS; k++) panel.rows.push(await makeRow(panel, list));
}
