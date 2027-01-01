// Server WebSocket message handling for the playlist panel.

import { pasteFromPhone, setPreviewLyrics, showPasteCode } from './actions';
import { setBrowseOffer } from './browse';
import { resetScroll } from './build-views';
import type {
  AutoSyncStatePayload,
  ErrorPayloadObject,
  ListPreviewResultPayload,
  LyricsChoice,
  PasteCodePayload,
  PasteReceivedPayload,
  PlaybackUpdatePayload,
  RadioCheckResultPayload,
  ReplacePromptPayload,
  ServerMessage,
  VideoItem
} from './external';
import { onLyricsList } from './lyrics-list';
import { loadSavedLists, onListPreview, pumpLists } from './saved-lists';
import { saveSearch } from './storage';
import type { PanelState } from './types';

export function onMessage(panel: PanelState, json: ServerMessage): void {
  const p = panel.core.player;
  switch (json.path) {
    case Commands.PASTE_CODE:
      showPasteCode(panel, json.data as PasteCodePayload | undefined);
      break;
    case Commands.PASTE_RECEIVED:
      pasteFromPhone(panel, json.data as PasteReceivedPayload | undefined);
      break;
    case Commands.SEARCH_RESULTS: {
      // An earlier search's reply: that search is done, but a newer one replaced it.
      if (json.searchId !== undefined && json.searchId !== panel.searchId) break;
      if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
      panel.searchTimer = null;
      panel.searchResults = Array.isArray(json.data) ? (json.data as VideoItem[]) : [];
      // How many were left out as titles for adults, where the world doesn't allow them.
      panel.searchHidden = Math.max(0, Math.floor(Number(json.hidden) || 0));
      console.log(
        `[PlaylistPanel] Got ${panel.searchResults.length} search results${panel.searchHidden ? ` (${panel.searchHidden} hidden as titles for adults)` : ''}.`
      );
      if (panel.pendingSearchKey && panel.searchResults.length) {
        saveSearch(panel, panel.pendingSearchKey.key, panel.pendingSearchKey.query, panel.searchResults, panel.searchHidden);
      }
      panel.pendingSearchKey = null;
      panel.view = 'main';
      panel.searchPage = 0;
      resetScroll(panel); // new results start at the top
      panel.tab = 'search';
      const n = panel.searchResults.length;
      panel.setStatus(n ? panel.tr(n === 1 ? '{count} result' : '{count} results', { count: n }) : 'No results.');
      panel.renderSoon(); // the search spinner stops
      break;
    }
    case Commands.ERROR: {
      if (json.searchId !== undefined && json.searchId !== panel.searchId) break; // an earlier search's
      const errObj = json.data && typeof json.data === 'object' ? (json.data as ErrorPayloadObject) : null;
      const m =
        errObj && errObj.message
          ? errObj.message
          : typeof json.data === 'string'
            ? json.data
            : "I can't let you do that...";
      // A failed search sends empty results and then an error; stop the "Searching..." counter
      // anyway so it doesn't overwrite the error. Results that still arrive later are shown as usual.
      if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
      panel.searchTimer = null;
      panel.setStatus(m, 5000);
      panel.renderSoon(); // the search spinner stops
      break;
    }
    case Commands.SHOW_REPLACE_PROMPT: {
      const rp = json.data as ReplacePromptPayload | undefined;
      if (rp && rp.original && rp.alternative) {
        panel.pendingReplacement = {
          original: rp.original,
          alternative: JSON.parse(JSON.stringify(rp.alternative)) as VideoItem
        };
      }
      break;
    }
    case Commands.AUTO_SYNC_STATE_CHANGED: {
      const auto = json.data as AutoSyncStatePayload | undefined;
      if (auto && typeof auto.enabled === 'boolean') panel.autoSync = auto.enabled;
      break;
    }
    case Commands.LIST_PREVIEW_RESULT:
      onListPreview(panel, json.data as ListPreviewResultPayload | undefined);
      break;
    case Commands.RADIO_CHECK_RESULT: {
      // Whether the station Browse offers can play here (see onBrowseMessage).
      const o = panel.browseOffer;
      const d = (json.data as RadioCheckResultPayload | undefined) || {};
      if (o && o.kind === 'station' && d.link === o.link) {
        o.check = d.ok ? 'ok' : 'bad';
        o.error = d.ok ? '' : String(d.error || '').slice(0, 200);
        setBrowseOffer(panel, o);
      }
      break;
    }
    case Commands.LYRICS_CHANGED: {
      // The previewed song's (the playing one's are taken by core). How it was last corrected doesn't
      // take the place of what they have set meanwhile, nor does an answer asked for before that.
      const d = json.data as { link?: string; lyrics?: LyricsChoice; preview?: boolean; kept?: boolean; rev?: number } | undefined;
      const pv = panel.core.previewVideo;
      const late = !!d && typeof d.rev === 'number' && d.rev !== (panel.previewLyricsRev || 0);
      if (d && !late && d.preview && d.lyrics && pv && pv.link === d.link && !(d.kept && pv.lyrics)) setPreviewLyrics(panel, d.lyrics);
      break;
    }
    case Commands.LYRICS_LIST:
      onLyricsList(panel, json.data as Parameters<typeof onLyricsList>[1]).catch(e => console.warn('[PlaylistPanel] Could not show the lyrics to pick:', e));
      break;
    case Commands.LISTS_UPDATED:
      loadSavedLists(panel); // names and sizes of any new ones
      break;
    case Commands.PLAYBACK_UPDATE: {
      const pu = json.data as PlaybackUpdatePayload | undefined;
      // Sent on every (re)connection: list requests that were waiting can go now.
      if (pu && pu.type === 'initial-sync') pumpLists(panel);
      if (pu && pu.type === 'initial-sync' && panel.refreshing) {
        panel.refreshing = false;
        panel.setStatus(panel.karaoke ? 'Singer list is up to date.' : 'Playlist is up to date.');
      }
      break;
    }
  }
  // Every new play, even of the same song (see addProgressSeek).
  if (json.path === Commands.TRACK_CHANGED) panel.trackPlays = (panel.trackPlays || 0) + 1;
  // Estimate the client/server clock difference so the progress bar matches the server.
  if (
    p &&
    !p.paused &&
    p.lastStartTime &&
    [Commands.PLAYBACK_UPDATE, Commands.TRACK_CHANGED, Commands.HOST_SEEK, Commands.PAUSE_STATE_CHANGED].includes(json.path)
  ) {
    panel.clockSkew = Date.now() / 1000 - (p.lastStartTime + (p.currentTime || 0));
  }
  panel.renderSoon();
}
