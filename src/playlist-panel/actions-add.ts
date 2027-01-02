// Adding videos and songs: by link, from Search, previewed, or spoken.

import { SEARCH_NUDGE_GLOWS, SEARCH_NUDGE_PINKS } from './constants';
import type { BSSceneTranscriptionEvent, VideoItem } from './external';
import { askAboutList } from './saved-lists';
import { doSearch, setSearchText } from './search';
import { saveSetting } from './storage';
import type { PanelState } from './types';
import { wantsLyrics } from '../lyrics/feed';
import { addWaits, askPreviewLyrics, isInQueue, canAdd, send } from './actions-common';
import { setTab } from './actions-pages';

// ---- adding, replacing & search navigation

// + Add on a search result or a list's video. While locked, someone else's video waits for the
// host (the server says so).
export function addVideo(panel: PanelState, v: VideoItem): void {
  send(panel, Commands.ADD_TO_PLAYLIST, v);
  panel.setStatus(addWaits(panel) ? `Asking the host to add "${v.title}"...` : `Added "${v.title}"`);
}

// mode: false (one video), 'replace' (load as the playlist), 'append' (add a whole list to the
// end) or 'browse' (open it in the Lists tab).
// Add by link: a video is added, a playlist or list of links asks what to do with it.
export function addLink(panel: PanelState): void {
  const q = (panel.linkQuery || '').trim();
  if (!q) {
    panel.setStatus('Paste a link first.');
    return;
  }
  if (askAboutList(panel, q)) return;
  // YouTube, Twitch, Vimeo or a direct video link: the server checks it can be played.
  if (!panel.core.getId(q) && !/^(https?|rtspt?):\/\//i.test(q)) {
    panel.setStatus('That is not a video link.');
    return;
  }
  send(panel, Commands.ADD_TO_PLAYLIST, q);
  panel.setStatus('Adding video...');
}

// Search covers the whole panel; Back returns to where it was opened from.
export function openSearch(panel: PanelState): void {
  if (panel.tab !== 'search') panel.tabBeforeSearch = panel.tab;
  if (!panel.searchFound) {
    panel.searchFound = true; // found now: the pink button beside the tab goes (see render)
    saveSetting('fvpSearchFound', '1');
  }
  if (!panel.visible) panel.searchWhileClosed = true; // opening the panel shows it (see open)
  panel.view = 'main';
  setTab(panel, 'search');
  if (panel.searchField && typeof panel.searchField.Focus === 'function' && !panel.searchResults.length) {
    try {
      panel.searchField.Focus();
    } catch (e) {}
  }
}

// The Search tab's pink button (see build) pulses between a brighter and a deeper pink, with a
// glowing edge, while it shows.
export function pulseSearchNudge(panel: PanelState, on: boolean): void {
  if (!on) {
    if (panel.nudgeTimer) clearInterval(panel.nudgeTimer);
    panel.nudgeTimer = null;
    return;
  }
  if (panel.nudgeTimer) return;
  let k = 0;
  panel.nudgeTimer = setInterval(() => {
    const btn = panel.searchNudgeBtn;
    if (!btn || !panel.visible || panel.searchFound) {
      pulseSearchNudge(panel, false);
      return;
    }
    k = (k + 1) % SEARCH_NUDGE_PINKS.length;
    panel.setStyle(btn, 'backgroundColor', SEARCH_NUDGE_PINKS[k]);
    panel.setStyle(btn, 'borderColor', SEARCH_NUDGE_GLOWS[k]);
  }, 500);
}
export function closeSearch(panel: PanelState): void {
  if (panel.tab !== 'search') return;
  setTab(panel, panel.tabBeforeSearch && panel.tabBeforeSearch !== 'search' ? panel.tabBeforeSearch : 'playlist');
}

// ---- speech to text

// Speech to text through the SDK: StartTTS starts listening, StopTTS(id) stops, and the client
// answers with a "transcription" event carrying that id and its best guess at the words.
export function toggleSpeech(panel: PanelState): void {
  const scene = panel.core.banterScene();
  if (!scene) return;
  if (!panel.speechListening) {
    panel.speechListening = true;
    panel.setText(panel.speakBtn, 'Stop');
    panel.setStyle(panel.speakBtn, 'backgroundColor', '#c62828');
    panel.setStatus('Listening... press Stop when you have said it.', 0);
    if (scene.StartTTS) {
      Promise.resolve(scene.StartTTS(false)).catch(e => console.warn('[PlaylistPanel] StartTTS failed:', e));
    }
    return;
  }
  panel.speechListening = false;
  panel.setText(panel.speakBtn, 'Speak');
  panel.setStyle(panel.speakBtn, 'backgroundColor', '#ad1457');
  const id = `fvp-${Date.now()}`;
  panel.speechId = id;
  if (!panel.onTranscription) {
    const onTrans = (e: BSSceneTranscriptionEvent): void => {
      const d = (e && e.detail) || {};
      if (!panel.speechId || (d.id && d.id !== panel.speechId)) return; // someone else's request
      panel.speechId = null;
      if (panel.speechTimer) clearTimeout(panel.speechTimer);
      const words = String(d.message || '').trim();
      if (!words) {
        panel.setStatus("Didn't catch that. Try again.");
        return;
      }
      openSearch(panel);
      setSearchText(panel, words);
      doSearch(panel);
    };
    panel.onTranscription = onTrans;
    try {
      if (scene.On) scene.On('transcription', panel.onTranscription);
    } catch (e) {}
  }
  panel.setStatus('Turning your words into text...', 0);
  if (panel.speechTimer) clearTimeout(panel.speechTimer);
  panel.speechTimer = setTimeout(() => {
    if (panel.speechId !== id) return;
    panel.speechId = null;
    panel.setStatus("Speech to text didn't answer.", 8000);
  }, 15000);
  if (scene.StopTTS) {
    Promise.resolve(scene.StopTTS(id)).catch(e => console.warn('[PlaylistPanel] StopTTS failed:', e));
  }
}

// ---- karaoke preview & singing

export function isPreviewing(panel: PanelState, v: VideoItem | null | undefined): boolean {
  return !!(v && panel.core.previewVideo && panel.core.previewVideo.link === v.link);
}
export function previewSong(panel: PanelState, v: VideoItem | null | undefined): void {
  if (!v || !v.link) return;
  if (isPreviewing(panel, v)) {
    stopPreview(panel);
    return;
  }
  if (typeof panel.core.startPreview === 'function') panel.core.startPreview(v);
  panel.previewLyricsRev = (panel.previewLyricsRev || 0) + 1; // answers about an earlier preview are late
  // It starts with its lyrics as they were last corrected, as it would when sung.
  if (!v.lyrics && wantsLyrics(v, panel.core.lyrics, true)) askPreviewLyrics(panel, v, { kept: true });
  panel.setStatus(`Previewing "${v.title || 'song'}" on your screen — only you see and hear this.`);
  panel.render();
}
export function stopPreview(panel: PanelState, silent?: boolean): void {
  if (!panel.core || !panel.core.previewVideo) return;
  if (typeof panel.core.stopPreview === 'function') panel.core.stopPreview();
  if (!silent) panel.setStatus('Stopped preview.');
  panel.renderSoon();
}
export function singIt(panel: PanelState, v: VideoItem): void {
  if (isInQueue(panel)) {
    panel.setStatus('You are already in the singer queue.');
    return;
  }
  // With the lyrics they had in the preview: also when none were picked, as the best match can be
  // another one by the time it's sung.
  // Lyrics put back with Reset stay as the best match, so an earlier correction is forgotten.
  const shown = isPreviewing(panel, v) && panel.lyricsFeed ? panel.lyricsFeed.source : null;
  const song = shown && shown.id && (!v.lyrics || (!v.lyrics.id && v.lyrics.offset))
    ? Object.assign({}, v, { lyrics: Object.assign({ id: shown.id }, v.lyrics, v.lyrics ? {} : { auto: true }) })
    : v;
  stopPreview(panel, true);
  send(panel, Commands.ADD_TO_PLAYERS, song);
  panel.setStatus(canAdd(panel) ? `You're in the queue to sing "${v.title}"` : `"${v.title}" will be added once the host approves it`);
  setTab(panel, 'playlist');
}
