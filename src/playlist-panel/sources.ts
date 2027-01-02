// The button beside the search box that shows which site is searched, and the grid of sites it opens.

import { SEARCH_SOURCES, SOURCE_COLUMNS, SOURCE_GROUPS, SOURCE_LINES, THUMB_VISIT } from './constants';
import { button, changed, div, label } from './elements';
import type { PanelElement } from './external';
import { searchSources } from './storage';
import type { PanelState, SearchSourceKey } from './types';
import { tip, TIPS } from './tips';

// A site's own icon, in colour (public/assets/source-icons), from the assets host like the other
// pictures. The address changes each visit, as applyIconText's does.
function sourceIcon(panel: PanelState, key: SearchSourceKey): string {
  const file = SEARCH_SOURCES[key].icon || key;
  return `url("${panel.core.assetUrl(`source-icons/${file}.png`)}?fvp=${THUMB_VISIT}")`;
}

// The button: the picked site's icon and name, and an arrow.
export async function buildSourceButton(panel: PanelState, parent: PanelElement): Promise<void> {
  const btn = (panel.sourceBtn = tip(panel, await button(panel, parent, '', () => { toggleSourceGrid(panel).catch(e => console.warn('[PlaylistPanel] Could not make the grid of sites:', e)); }, {
    plain: true,
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    width: '230px',
    height: '48px',
    backgroundColor: 'rgb(50, 50, 56)',
    borderRadius: '24px',
    paddingLeft: '10px',
    paddingRight: '12px',
    paddingTop: '0px',
    paddingBottom: '0px',
    marginLeft: '0px',
    marginRight: '6px'
  }), TIPS.source));
  panel.sourceBtnIcon = await div(panel, btn, { width: '32px', height: '32px', flexShrink: 0, marginRight: '8px' });
  panel.sourceBtnLabel = await label(panel, btn, '', {
    fontSize: '20px',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '0px',
    minWidth: '0px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    textAlign: 'left'
  });
  panel.sourceBtnArrow = panel.ui!.CreateKitIcon(btn);
  panel.sourceBtnArrow.size = 'md';
  panel.sourceBtnArrow.icon = 'chevron-down';
  panel.sourceBtnArrow.SetStyles({ flexShrink: 0 });
}

// Opens the grid in place of the results, or closes it. It's made the first time it's opened.
export async function toggleSourceGrid(panel: PanelState): Promise<void> {
  panel.sourceGridOpen = !panel.sourceGridOpen;
  if (panel.sourceGridOpen && !panel.sourceGridMade) {
    panel.sourceGridMade = true; // now, so a second press meanwhile doesn't make another
    await buildSourceGrid(panel);
    if (panel.destroyed) return;
  }
  panel.render();
}

async function buildSourceGrid(panel: PanelState): Promise<void> {
  const grid = await div(panel, panel.mainView, { display: 'none', flexDirection: 'column', flexShrink: 0, marginTop: '8px' });
  const tiles: Partial<Record<SearchSourceKey, PanelElement>> = {};
  const groups = SOURCE_GROUPS.map(group => ({ group, keys: searchSources(panel).filter(k => SEARCH_SOURCES[k].group === group) })).filter(g => g.keys.length);
  // The panel has room for five lines of full-size tiles, and what's past its end can't be reached.
  const small = groups.reduce((lines, g) => lines + Math.ceil(g.keys.length / SOURCE_COLUMNS), 0) > SOURCE_LINES;
  for (const { group, keys } of groups) {
    await label(panel, grid, group, { fontSize: '18px', fontWeight: 'bold', color: '#80deea', flexShrink: 0, marginTop: '2px', marginBottom: '2px', marginLeft: '8px' });
    await buildSourceTiles(panel, grid, keys, tiles, small);
  }
  panel.sourceTiles = tiles;
  panel.sourceGrid = grid;
}

// One section's tiles, SOURCE_COLUMNS to a line.
async function buildSourceTiles(panel: PanelState, grid: PanelElement, keys: SearchSourceKey[], tiles: Partial<Record<SearchSourceKey, PanelElement>>, small: boolean): Promise<void> {
  const icon = small ? '40px' : '48px';
  for (let at = 0; at < keys.length; at += SOURCE_COLUMNS) {
    const line = await div(panel, grid, { display: 'flex', flexDirection: 'row', flexShrink: 0 });
    for (let k = at; k < at + SOURCE_COLUMNS; k++) {
      const key = keys[k];
      if (!key) {
        // Keeps the last line's tiles as wide as the others'.
        await div(panel, line, { flexGrow: 1, flexShrink: 1, flexBasis: '0px', paddingLeft: '7px', paddingRight: '7px', marginLeft: '4px', marginRight: '4px' });
        continue;
      }
      const tile = tip(panel, await button(panel, line, '', () => pickSource(panel, key), {
        plain: true,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: '0px',
        minWidth: '0px',
        height: small ? '76px' : '92px',
        backgroundColor: 'rgb(50, 50, 56)',
        borderRadius: '16px',
        borderWidth: '3px',
        borderColor: 'rgba(0,0,0,0)',
        paddingLeft: '4px',
        paddingRight: '4px'
      }), TIPS.sourceTile);
      await div(panel, tile, { width: icon, height: icon, flexShrink: 0, backgroundImage: sourceIcon(panel, key) });
      const name = await label(panel, tile, '', { fontSize: '17px', marginTop: small ? '2px' : '4px', whiteSpace: 'nowrap', textAlign: 'center' });
      panel.setText(name, SEARCH_SOURCES[key].label, true); // a site's name, the same in every language
      tiles[key] = tile;
    }
  }
}

// Picks the site Search looks on (and Browse opens), and closes the grid.
export function pickSource(panel: PanelState, key: SearchSourceKey): void {
  panel.searchSource = key;
  panel.sourceGridOpen = false;
  panel.setStatus(panel.tr('Search will look on {source}.', { source: SEARCH_SOURCES[key].label }), 4000);
  panel.render();
}

// The picked site on the button and in the grid.
export function showSearchSource(panel: PanelState): void {
  const key = panel.searchSource;
  panel.setText(panel.sourceBtnLabel, SEARCH_SOURCES[key].label, true);
  if (panel.sourceBtnIcon) {
    const url = sourceIcon(panel, key);
    if (changed(panel, panel.sourceBtnIcon, 'backgroundImage', url)) panel.sourceBtnIcon.SetStyles({ backgroundImage: url });
  }
  const unreliable = panel.tab === 'search' && !panel.sourceGridOpen && !!SEARCH_SOURCES[key].unreliable;
  if (unreliable) {
    const warning = panel.tr("{site} is unreliable and may not be working right now. If a song doesn't play, try another site.", { site: SEARCH_SOURCES[key].label });
    panel.setText(panel.sourceWarning, `⚠ ${warning}`, true);
  }
  panel.display(panel.sourceWarning, unreliable);
  if (!panel.sourceGrid) return;
  if (panel.sourceBtnArrow) {
    const icon = panel.sourceGridOpen ? 'chevron-up' : 'chevron-down';
    if (changed(panel, panel.sourceBtnArrow, 'icon', icon)) panel.sourceBtnArrow.icon = icon;
  }
  const tiles: Partial<Record<SearchSourceKey, PanelElement>> = panel.sourceTiles || {};
  for (const k of Object.keys(tiles) as SearchSourceKey[]) {
    panel.setStyle(tiles[k], 'borderColor', k === key ? '#ab47bc' : 'rgba(0,0,0,0)');
  }
}

// The grid takes the results' place while it's open. (Nothing to do until it's first made.)
export function showSourceGrid(panel: PanelState, onSearch: boolean): void {
  if (!panel.sourceGrid) return;
  const open = onSearch && !!panel.sourceGridOpen;
  panel.display(panel.sourceGrid, open);
  panel.display(panel.scroller as PanelElement | undefined, !open);
  if (open) {
    panel.display(panel.searchToolsRow, false);
    panel.display(panel.hiddenNote, false);
    panel.display(panel.phoneCard, false);
  }
}
