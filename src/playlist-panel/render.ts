// Panel render loop, progress time updates, thumbnails, and playlist / waiting / singer / search / list row fillers.

import { controlLevel, followLyrics, isHost, isInQueue, listItems, lyricsSong, shownItems } from './actions';
import { wantsLyrics } from '../lyrics/feed';
import { setBrowseOffer } from './browse';
import type { PlayerStateData, VideoItem } from './external';
import { showLyricsList } from './lyrics-list';
import { listEntries } from './saved-lists';
import { dropGoneReplacement } from './actions-playback';
import { showSearchSource, showSourceGrid } from './sources';
import { renderTip } from './tips';
import type { ListEntry, PanelState, PlaylistTabItem } from './types';
import { renderHeader, renderNowPlaying } from './render-now-playing';
import { renderMore } from './render-more';
import { renderPrompts } from './render-prompts';
import { updateOffered } from './update';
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
  const song = lyricsSong(panel);
  showLyricsList(panel, song);
  // While one is open, Back goes back, in place of its own round button; the other stays, to go
  // straight there.
  panel.display(panel.backBtn, more || info || picking);
  panel.display(panel.moreBtn, !more);
  panel.display(panel.infoBtn, !info);

  // Replacement suggestion
  dropGoneReplacement(panel, playlist);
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

  // The server has a newer build, until the viewer puts it off.
  panel.display(panel.updateRow, updateOffered(panel));

  // Karaoke preview bar
  if (panel.previewRow) {
    const pv = panel.core.previewVideo;
    panel.display(panel.previewRow, !!pv);
    if (pv) {
      panel.setText(panel.previewLabel, panel.tr('Previewing on your screen: {title}', { title: pv.title || pv.link }), true);
      panel.display(panel.previewSingBtn, !isInQueue(panel));
    }
  }

  // The song's lyrics: the site they're from and how far they're moved, and the bar to change them, for
  // the singer or whoever previews a song, only when they see them.
  const seen = !!song && wantsLyrics(song, panel.core.lyrics, !!panel.karaoke);
  const feed = followLyrics(panel, seen ? song : undefined);
  const source = feed && feed.source;
  const shown = song || current;
  const shift = Number(shown && shown.lyrics && shown.lyrics.offset) || 0;
  const timing = panel.tr('Lyrics timing: {seconds}s', { seconds: `${shift > 0 ? '+' : ''}${shift}` });
  const shiftText = source ? `${source.from}  ·  ${timing}` : seen && source === null ? panel.tr('No timed lyrics were found for this song.') : timing;
  panel.setText(panel.lyricsShiftLabel, shiftText, true);
  panel.setText(panel.lyricsBarLabel, `♪ ${shiftText}`, true);
  panel.display(panel.lyricsBar, panel.karaoke && seen);
  panel.display(panel.previewLyricsRow, !!panel.core.previewVideo && seen);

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
      : shownItems(panel);
  renderRows(panel, player, playlist, list, listItemsForTab, host, onSearch, onLists);

  renderEmpty(panel, listItemsForTab, host, onSearch, onLists);
  showSourceGrid(panel, onSearch);
  renderTip(panel);
}
