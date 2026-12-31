// Playback controls, permission levels, tab/page navigation, karaoke preview, speech-to-text, and phone paste.

import { resetScroll } from './build-views';
import { LIST_WINDOW, SEARCH_NUDGE_GLOWS, SEARCH_NUDGE_PINKS } from './constants';
import type {
  BSSceneTranscriptionEvent,
  LiveRange,
  OutgoingMessage,
  PasteCodePayload,
  PasteReceivedPayload,
  PlayerStateData,
  PlayerUser,
  VideoItem
} from './external';
import { drawQr, showLog, showQr } from './logs-qr';
import { parseTime, timeCode } from './math';
import { askAboutList, listEntries, loadSavedLists } from './saved-lists';
import { doSearch, setSearchText } from './search';
import { saveSetting } from './storage';
import { themeColour } from './theme';
import type { ControlLevel, ListEntry, PanelState, PlaylistTabItem, TabId, ViewId } from './types';

export function isHost(panel: PanelState): boolean {
  const p = panel.core.player;
  return !!(p && p.host && window.user && p.host.id === window.user.id);
}

// The list on the first tab: the playlist, then the videos waiting for the host to approve them
// (added while locked; after the playlist, so its indexes stay the same), or in karaoke mode the
// singer queue.
export function listItems(panel: PanelState): PlaylistTabItem[] {
  const p = panel.core.player || {};
  if (panel.karaoke) return p.players || [];
  const waiting = Array.isArray(p.waiting) ? p.waiting.map(w => Object.assign({ waiting: true as const }, w)) : [];
  return ([] as PlaylistTabItem[]).concat(p.playlist || [], waiting);
}

// Whether this user's + Add asks the host instead (playlist mode, locked, not the host).
export function addWaits(panel: PanelState): boolean {
  const p = panel.core.player;
  return !panel.karaoke && !!p && !!p.locked && !isHost(panel);
}

export function isInQueue(panel: PanelState): boolean {
  return !!(
    window.user &&
    listItems(panel).some(s => 'id' in s && s.id === window.user!.id)
  );
}

// The person singing now (karaoke mode).
export function currentSinger(panel: PanelState): PlayerUser | null {
  const p = panel.core.player;
  const track = p && p.playlist && typeof p.currentTrack === 'number' ? p.playlist[p.currentTrack] : undefined;
  return track && track.user ? track.user : null;
}

// Whether this user may change the playing song's lyrics for everyone: in karaoke its singer alone,
// otherwise the host (as the server checks in setLyrics).
export function canSetLyrics(panel: PanelState): boolean {
  const p = panel.core.player;
  const track = p && p.playlist && p.playlist[p.currentTrack || 0];
  if (!track || track.live) return false;
  const singer = panel.karaoke ? currentSinger(panel) : null;
  return singer && singer.id ? !!window.user && singer.id === window.user.id : isHost(panel);
}

/** Moves the playing song's lyrics for everyone, or picks other ones (see Commands.SET_LYRICS). */
export function setLyrics(panel: PanelState, change: { shift?: number; next?: true; id?: number; reset?: true; list?: true }): void {
  const p = panel.core.player;
  const track = p && p.playlist && p.playlist[p.currentTrack || 0];
  if (track && track.link) send(panel, Commands.SET_LYRICS, Object.assign({ link: track.link }, change));
}

// Whether this user may add to the playlist: the host, or anyone while it's unlocked (as the
// server checks in addToPlaylist).
export function canAdd(panel: PanelState): boolean {
  const p = panel.core.player;
  return isHost(panel) || !(p && p.locked);
}

export function send(panel: PanelState, path: string, data?: unknown): boolean {
  const msg: OutgoingMessage = { path };
  if (data !== undefined) msg.data = data;
  return panel.core.sendMessage(msg);
}

// A control for this viewer's player only. The server passes these on to their browser page,
// which isn't there while a file plays on the world's video player, so then they go to it here.
export function sendMine(panel: PanelState, serverPath: string, playerPath: string, data?: unknown): boolean | void {
  if (!panel.core.nativeScreen) return send(panel, serverPath, data);
  const msg: OutgoingMessage = { path: playerPath };
  if (data !== undefined) msg.data = data;
  panel.core.sendBrowserMessage(msg);
}

// Rows in the scroll view at once.
export function pageSize(): number {
  return LIST_WINDOW;
}

// Where the current tab's rows start (an item index), and setting it.
export function tabStart(panel: PanelState): number {
  return panel.tab === 'search' ? panel.searchPage : panel.tab === 'lists' ? panel.listsPage : panel.page;
}

export function setTabStart(panel: PanelState, start: number): void {
  if (panel.tab === 'search') panel.searchPage = start;
  else if (panel.tab === 'lists') panel.listsPage = start;
  else panel.page = start;
}

// What the current tab lists.
export function tabItems(panel: PanelState): Array<VideoItem | ListEntry | PlaylistTabItem> {
  if (panel.tab === 'search') return panel.searchResults;
  if (panel.tab === 'lists') return listEntries(panel);
  return listItems(panel);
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
  if (panel.tab !== 'playlist') {
    panel.tab = 'playlist';
    resetScroll(panel);
  }
  showFrom(panel, currentStart(panel));
}

/**
 * Re-requests full playback state from server and updates UI status message.
 */
export function refresh(panel: PanelState, showStatus: boolean): void {
  if (panel.core.requestState()) {
    panel.refreshing = showStatus;
    if (showStatus) panel.setStatus('Refreshing...', 0);
  } else if (showStatus) {
    panel.setStatus('Not connected to the server. Reconnecting...');
  }
}

export function changeTrack(panel: PanelState, delta: number): void {
  const player = panel.core.player;
  if (!player || !player.playlist || !player.playlist.length) return;
  const len = player.playlist.length;
  const currentTrack = player.currentTrack || 0;
  const index = (currentTrack + delta + len) % len;
  // next: with voting on, the server ends the current song instead (see setVideoTrack), and
  // only if it is still the one named in current (not after a double press or a song's end).
  const playing = player.playlist[currentTrack];
  send(panel, Commands.SET_TRACK, delta > 0 ? { index, next: true, current: playing && playing.link } : index);
}

export function setTab(panel: PanelState, tab: TabId): void {
  if (tab !== panel.tab) resetScroll(panel);
  if (tab !== 'search') panel.sourceGridOpen = false;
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

// ---- control level (who may control the player)

// Who may control the player, from the server's two settings (lock and Take Over): 'host'
// (locked, no Take Over), 'everyone' (unlocked, no Take Over: the host stays the host) or
// 'takeover' (anyone can press Take Over and become the host). Take Over on while locked is
// 'takeover' too, as anyone can still become the host and change everything.
export function controlLevel(player: PlayerStateData | null | undefined): ControlLevel {
  if (!player || player.canTakeOver) return 'takeover';
  return player.locked ? 'host' : 'everyone';
}

// The three choices, closed to open: [level, padlock open, colour, name]. The colours are the
// host chip's (see render): the accent, amber, and red for Take Over, so anyone can see at a
// glance that the player can be taken.
export function controlLevels(panel: PanelState): Array<[ControlLevel, boolean, string, string]> {
  return [
    ['host', false, themeColour(panel, 'accent'), 'Only the host'],
    ['everyone', true, 'rgb(200, 150, 40)', 'Everyone'],
    ['takeover', true, 'rgb(190, 64, 64)', 'Everyone + Take Over']
  ];
}

export function controlText(panel: PanelState, level: ControlLevel): string {
  const k = panel.karaoke;
  if (level === 'host') {
    return (
      (k
        ? 'Only the host starts songs, and new songs wait for the host to approve them.'
        : 'Only the host changes videos, and new ones wait for the host to approve them.') +
      ' Nobody can take over while the host is here.'
    );
  }
  if (level === 'everyone') {
    return (
      (k
        ? 'Anyone can join the queue, and the next singer can start their own song.'
        : 'Anyone can add videos. Only the host can play, skip, move or remove them.') +
      ' Nobody can take over while the host is here.'
    );
  }
  return 'Anyone can press Take Over and become the host, and then change anything.';
}

// The host picks who may control the player (see controlLevel): sets lock and Take Over together,
// so a locked player can't be left open to Take Over by mistake.
export function setControl(panel: PanelState, level: ControlLevel): void {
  const p = panel.core.player;
  if (!p) return;
  if (!isHost(panel)) {
    panel.setStatus(
      p.canTakeOver
        ? 'Only the host can change this. Press Take Over to become the host.'
        : 'Only the host can change this. A space admin can press Admin Take Over to become the host.'
    );
    return;
  }
  const locked = level === 'host';
  const takeOver = level === 'takeover';
  // One message for both, so the server changes them together or (refused) not at all; it
  // answers everyone with what they are now.
  if (!!p.locked !== locked || !!p.canTakeOver !== takeOver) {
    send(panel, Commands.SET_CONTROL, { locked, canTakeOver: takeOver });
  }
  panel.setStatus(controlText(panel, level), 6000);
}

// ---- playback time & seeking

// How long the current track is, or for a live video how far its live point is (see core.liveEnd).
export function trackLength(panel: PanelState): number {
  const p = panel.core.player;
  return panel.core.liveEnd(Date.now() / 1000 - panel.clockSkew) || (p && p.duration) || 0;
}

export function currentPlaybackTime(panel: PanelState): number {
  const p = panel.core.player;
  if (!p) return 0;
  return p.paused ? p.currentTime || 0 : Date.now() / 1000 - panel.clockSkew - (p.lastStartTime || 0);
}

// The current live video's seekable part (see core.liveRange), or null.
export function liveRange(panel: PanelState): LiveRange | null {
  return panel.core.liveRange(Date.now() / 1000 - panel.clockSkew);
}

export function doSeek(panel: PanelState): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can seek.');
    return;
  }
  // A live video: the time is how far back from the live point ("-" or not).
  const range = liveRange(panel);
  const t = parseTime(range ? String(panel.seekQuery || '').trim().replace(/^-/, '') : panel.seekQuery);
  if (t === null) {
    panel.setStatus('Enter a time in seconds (95) or mm:ss (1:35).');
    return;
  }
  if (range) {
    send(panel, Commands.SET_TIME, range.end - t);
    panel.setStatus(t < 15 ? 'Going live' : `Going to ${timeCode(t)} before live`);
    return;
  }
  send(panel, Commands.SET_TIME, t);
  panel.setStatus(`Seeking to ${timeCode(t)}`);
}

// Everyone to the live point: a time past it, which the server brings back to the live point
// as it is when it gets there.
export function goLive(panel: PanelState): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can go to the live point.');
    return;
  }
  if (!liveRange(panel)) return;
  send(panel, Commands.SET_TIME, 1e9);
  panel.setStatus('Going live');
}

export function seekBy(panel: PanelState, delta: number): void {
  if (!isHost(panel)) {
    panel.setStatus('Only the host can seek.');
    return;
  }
  const p = panel.core.player;
  if (!p || !p.playlist || !p.playlist.length) return;
  // A file may have no known length; then only the start limits it.
  const end = trackLength(panel);
  const t = Math.max(0, end > 0 ? Math.min(end, currentPlaybackTime(panel) + delta) : currentPlaybackTime(panel) + delta);
  send(panel, Commands.SET_TIME, t);
}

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

export function confirmReplace(panel: PanelState): void {
  const r = panel.pendingReplacement;
  if (!r) return;
  send(panel, Commands.REPLACE_VIDEO, { originalLink: r.original.link, alternativeVideo: r.alternative });
  dismissReplace(panel);
}

export function dismissReplace(panel: PanelState): void {
  panel.pendingReplacement = null;
  panel.render();
}

// ---- mode switching & admin take over

export function modeName(mode: string | undefined): string {
  return mode === 'karaoke' ? 'Karaoke' : 'Playlist';
}

export function switchMode(panel: PanelState): void {
  const next = panel.karaoke ? 'playlist' : 'karaoke';
  const asked = panel.core.setModeOverride(next);
  if (asked) panel.setStatus(`Switching everyone to ${modeName(next)} mode...`, 0);
  // null: refused with its own reason, already shown (Core.setModeOverride).
  else if (asked === false) panel.setStatus('The mode can only be changed in a Creator SDK world.');
}

export function adminTakeOver(panel: PanelState): void {
  const asked = panel.core.adminTakeOver();
  if (asked) panel.setStatus('Taking control as a space admin...', 0);
  // null: refused with its own reason, already shown (Core.adminTakeOver).
  else if (asked === false) panel.setStatus('Admin Take Over only works in a Creator SDK world.');
}

export function useDefaultMode(panel: PanelState): void {
  const asked = panel.core.setModeOverride(null);
  if (asked) panel.setStatus(`Going back to the snippet's ${modeName(panel.core.defaultMode)} mode...`, 0);
  else if (asked === false) panel.setStatus('The mode can only be changed in a Creator SDK world.');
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

// ---- paste from phone

// Paste from your phone (see server/paste.js): the server gives this panel a code for the phone
// page, and what the phone sends goes into this search box only.
export function askPasteCode(panel: PanelState): void {
  openSearch(panel);
  send(panel, Commands.PASTE_CODE_REQUEST);
  panel.setStatus('Getting a code for your phone...', 0);
}

// Shows the code big in the search view until it runs out, Done is pressed, or a link arrives.
export function showPasteCode(panel: PanelState, data: PasteCodePayload | null | undefined): void {
  const code = data && data.code;
  if (!code) return;
  const ms = data.expiresIn || 600000;
  panel.pasteCode = code;
  panel.setText(panel.phoneUrlLabel, `${panel.core.hostUrl}/paste`);
  showPasteQr(panel, code);
  panel.setText(panel.phoneCodeLabel, `${code.slice(0, 3)} ${code.slice(3)}`); // two halves, easier to read
  panel.setText(panel.phoneExpiryLabel, `Works for ${Math.round(ms / 60000)} minutes, only for you.`);
  panel.setStatus('');
  if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
  panel.pasteCodeTimer = setTimeout(() => hidePasteCode(panel), ms);
  openSearch(panel);
  panel.render();
}

// The QR opens /p/CODE, which fills the code in. All capitals, so the QR can use its
// alphanumeric mode and stay small with big squares (the server's routes don't mind the case).
export async function showPasteQr(panel: PanelState, code: string): Promise<void> {
  if (panel.destroyed) return;
  // The old code's QR is hidden while the new one is drawn, so the two never show mixed.
  panel.display(panel.phoneQrEl, false);
  if (typeof FireQR === 'undefined') await panel.core.setupScript(null, 'qr');
  if (panel.destroyed || panel.pasteCode !== code) return;
  const rows =
    typeof FireQR !== 'undefined'
      ? FireQR.make(`${panel.core.getProtocol()}://${panel.core.hostUrl}/p/${code}`.toUpperCase())
      : null;
  panel.setText(panel.phoneScanLabel, rows ? 'Scan this with your phone, or go to' : 'On your phone, go to');
  if (!rows || !panel.phoneQrEl || !panel.phoneQrBoxes) return;
  await drawQr(panel, panel.phoneQrEl, rows, panel.phoneQrBoxes);
  if (panel.destroyed || panel.pasteCode !== code) return;
  panel.display(panel.phoneQrEl, true);
}

export function hidePasteCode(panel: PanelState): void {
  if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
  panel.pasteCode = null;
  panel.render();
}

export function pasteFromPhone(panel: PanelState, data: PasteReceivedPayload | null | undefined): void {
  const text = String((data && data.text) || '').trim();
  if (!text) return;
  hidePasteCode(panel);
  openSearch(panel);
  setSearchText(panel, text.slice(0, 500));
  doSearch(panel);
  panel.core.showToast('Got the link from your phone');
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
  stopPreview(panel, true);
  send(panel, Commands.ADD_TO_PLAYERS, v);
  panel.setStatus(canAdd(panel) ? `You're in the queue to sing "${v.title}"` : `"${v.title}" will be added once the host approves it`);
  setTab(panel, 'playlist');
}

// The YouTube video on this viewer's screen ('' for none), whose sounds and captions the
// dropdowns offer (see render).
export function ytVideoNow(panel: PanelState): string {
  const link = typeof panel.core.screenLink === 'function' ? panel.core.screenLink() : '';
  return link && window.MediaSources ? MediaSources.youtubeId(link) || '' : '';
}
