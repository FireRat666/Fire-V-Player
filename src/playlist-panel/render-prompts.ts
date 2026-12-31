// Browse's offer and a pasted playlist's question.

import { addWaits, canAdd } from './actions';
import { canBrowse } from './browse';
import { BROWSE_SITES } from './constants';
import { readingHere } from './saved-lists';
import type { PanelState } from './types';

// Browse's offer and buttons, and a pasted playlist's question.
export function renderPrompts(panel: PanelState, host: boolean, onSearch: boolean): void {
  // What the browser window has open that can be added, and the Browse button.
  const bo = panel.browseOffer;
  panel.display(panel.browseOfferRow, !!bo);
  if (bo) {
    const bad = bo.check === 'bad';
    panel.setText(
      panel.browseOfferLabel,
      bad
        ? panel.tr('"{title}" can\'t play here.', { title: bo.title })
        : panel.tr(bo.kind === 'series' ? 'In the browser: "{title}" (series)' : 'In the browser: "{title}"', { title: bo.title })
    );
    const ready = !bad && bo.check !== 'checking';
    panel.display(panel.browseNowBtn, ready && bo.kind !== 'series' && bo.kind !== 'album' && host && !panel.karaoke);
    panel.display(panel.browseAddBtn, ready && bo.kind !== 'series' && bo.kind !== 'album' && (!!panel.karaoke || canAdd(panel) || addWaits(panel)));
    panel.setText(panel.browseEpisodesBtn, bo.kind === 'album' ? '♪ Pick Songs' : '▼ Episodes');
    panel.display(panel.browseEpisodesBtn, bo.kind === 'series' || bo.kind === 'album');
  }
  if (panel.browseBtn) {
    // While it's opening too, so the opening can be called off.
    const isOpen = !!panel.siteBrowser || !!panel.browseOpening;
    panel.display(panel.browseBtn, onSearch && canBrowse(panel) && ((BROWSE_SITES as readonly string[]).includes(panel.searchSource) || isOpen));
    panel.setText(panel.browseBtn, isOpen ? '✕ Close Browser' : '@fvp:web Browse');
  }
  if (panel.moveBrowseBtn) {
    panel.display(panel.searchGoBtn, !panel.siteBrowser);
    panel.display(panel.moveBrowseBtn, !!panel.siteBrowser);
  }

  // A pasted playlist's question.
  const pl = panel.pendingList;
  panel.display(panel.listPromptRow, !!pl);
  if (pl) {
    const data = panel.listData.get(pl.id);
    const name =
      (data && data.state === 'ready' && data.title) ||
      (typeof panel.core.listLabel === 'function' ? panel.core.listLabel(pl.id) : 'playlist');
    const size =
      data && data.state === 'ready'
        ? ` (${panel.tr('{count} videos', { count: data.items.length })})`
        : data && data.state === 'loading'
          ? ` (${panel.tr('loading...')})`
          : '';
    const can = host
      ? ''
      : canAdd(panel)
        ? ' Only the host can replace the playlist.'
        : ' The player is locked: you can save it for yourself.';
    const failed = !!data && data.state === 'error';
    panel.setText(
      panel.listPromptLabel,
      failed
        ? panel.tr("That link isn't a playlist or video this player can use: {error}", { error: data.error })
        : panel.tr(
            "That's a playlist: {name}{size}. Replace the playlist, add it all to the end, or save it to Lists (for everyone here, or just for you)?",
            { name, size }
          ) + (can ? ' ' + panel.tr(can.trim()) : '')
    );
    // A list read on this device (a Tubi series) may be one the server can't load (as in Lists).
    // (Still being read on this device counts too: it may turn out to be a device list.)
    const device = !!(data && data.state === 'ready' && data.device) || readingHere(panel, pl.id);
    panel.display(panel.promptReplaceBtn, host && !failed && !device);
    panel.display(panel.promptAppendBtn, canAdd(panel) && !failed && !readingHere(panel, pl.id));
    panel.display(panel.promptShareBtn, canAdd(panel) && !failed && !device);
    panel.display(panel.promptSaveBtn, !failed);
    panel.display(panel.promptVideoBtn, pl.video && (canAdd(panel) || addWaits(panel)));
  }
}
