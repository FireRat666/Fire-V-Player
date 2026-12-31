// Panel render loop, progress time updates, thumbnails, and playlist / waiting / singer / search / list row fillers.

import { canSetLyrics, controlLevel, isHost, isInQueue, listItems } from './actions';
import { wantsLyrics } from '../lyrics/feed';
import { setBrowseOffer } from './browse';
import type { PlayerStateData, VideoItem } from './external';
import { showLyricsList } from './lyrics-list';
import { listEntries } from './saved-lists';
import { showSearchSource, showSourceGrid } from './sources';
import type { ListEntry, PanelState, PlaylistTabItem } from './types';
import { renderHeader, renderNowPlaying } from './render-now-playing';
import { renderMore } from './render-more';
import { renderPrompts } from './render-prompts';
import { renderTabs, renderRows, renderEmpty } from './render-list';

export { setTimeText, progressWidth, updateTime, livePercent } from './render-now-playing';
export {
  thumbUrl,
  setThumb,
  reapplyThumbsSoon,
  setButtons,
  fillPlaylistRow,
  fillWaitingRow,
  fillSingerRow,
  fillSearchRow,
  fillListRow,
  fillListItemRow
} from './render-rows';

export function renderSoon(panel: PanelState): void {
  if (panel.renderTimer) return;
  panel.renderTimer = setTimeout(() => {
    panel.renderTimer = null;
    // One failed redraw is logged, and doesn't stop the next.
    try {
      panel.render();
    } catch (e) {
      const err = e instanceof Error && e.stack ? e.stack : e;
      console.warn('[PlaylistPanel] Redraw failed:', err);
    }
  }, 100);
}

export function render(panel: PanelState): void {
  if (!panel.built || !panel.visible) return;
  const player: PlayerStateData = panel.core.player || {};
  const playlist = player.playlist || [];
  const host = isHost(panel);
  // Became (or stopped being) the host while Browse shows an offer: its bar is sent again, with
  // the same token, so Play Now comes or goes there too.
  if (panel.browseOffer && panel.siteBrowser && panel.browseOfferHost !== host) setBrowseOffer(panel, panel.browseOffer);
  const hasPlaylist = playlist.length > 0;

  // Header: the host and who may control the player (the padlock and the chip's colour).
  const level = controlLevel(player);
  renderHeader(panel, player, host, level);

  // Now playing
  const current = typeof player.currentTrack === 'number' ? playlist[player.currentTrack] : undefined;
  renderNowPlaying(panel, player, playlist, current, host, hasPlaylist);

  // Views
  const more = panel.view === 'more';
  const info = panel.view === 'info';
  const picking = panel.view === 'lyrics';
  panel.display(panel.mainView, !more && !info && !picking);
  panel.display(panel.moreView, more);
  panel.display(panel.infoView, info);
  panel.display(panel.lyricsView, picking);
  showLyricsList(panel, current);
  // While one is open, Back goes back, in place of its own round button; the other stays, to go
  // straight there.
  panel.display(panel.backBtn, more || info || picking);
  panel.display(panel.moreBtn, !more);
  panel.display(panel.infoBtn, !info);

  // Replacement suggestion
  const r = panel.pendingReplacement;
  panel.display(panel.noticeRow, !!r);
  if (r) {
    panel.setText(
      panel.noticeLabel,
      panel.tr('Someone can\'t play "{original}". Replace it with "{alternative}"?', {
        original: r.original.title || '',
        alternative: r.alternative.title || ''
      })
    );
  }
  panel.display(panel.replaceConfirmBtn, host);

  // Karaoke preview bar
  if (panel.previewRow) {
    const pv = panel.core.previewVideo;
    panel.display(panel.previewRow, !!pv);
    if (pv) {
      panel.setText(panel.previewLabel, panel.tr('Previewing on your screen: {title}', { title: pv.title || pv.link }), true);
      panel.display(panel.previewSingBtn, !isInQueue(panel));
    }
  }

  // The song's lyrics: how far they're moved, and the singer's bar for it, only when they see them.
  const shift = Number(current && current.lyrics && current.lyrics.offset) || 0;
  const shiftText = panel.tr('Lyrics timing: {seconds}s', { seconds: `${shift > 0 ? '+' : ''}${shift}` });
  panel.setText(panel.lyricsShiftLabel, shiftText, true);
  panel.setText(panel.lyricsBarLabel, `♪ ${shiftText}`, true);
  panel.display(panel.lyricsBar, panel.karaoke && canSetLyrics(panel) && wantsLyrics(current, panel.core.lyrics, true));

  renderMore(panel, player, host, hasPlaylist, level);

  // Tabs
  if (panel.karaoke && panel.tab === 'lists') panel.tab = 'playlist';
  const onSearch = panel.tab === 'search';
  const onLists = panel.tab === 'lists';
  // Search covers the panel: no now playing or transport.
  const searching = onSearch && !more;
  panel.display(panel.nowCard, !searching);
  panel.display(panel.controlsRow, !searching);
  showSearchSource(panel);
  panel.display(panel.searchSpinner, onSearch && !!panel.searchTimer);

  renderPrompts(panel, host, onSearch);

  const list = listItems(panel);
  renderTabs(panel, playlist, list, hasPlaylist, onSearch, onLists);

  const listItemsForTab: Array<ListEntry | VideoItem | PlaylistTabItem> = onLists
    ? listEntries(panel)
    : onSearch
      ? panel.searchResults
      : list;
  renderRows(panel, player, playlist, list, listItemsForTab, host, onSearch, onLists);

  renderEmpty(panel, listItemsForTab, host, onSearch, onLists);
  showSourceGrid(panel, onSearch);
}
