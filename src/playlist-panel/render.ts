// Panel render loop, progress time updates, thumbnails, and playlist / waiting / singer / search / list row fillers.

import {
  addVideo,
  addWaits,
  canAdd,
  canSetLyrics,
  controlLevel,
  controlLevels,
  currentSinger,
  isHost,
  isInQueue,
  isPreviewing,
  listItems,
  liveRange,
  maxStart,
  modeName,
  pageSize,
  previewSong,
  pulseSearchNudge,
  send,
  setTab,
  setTabStart,
  singIt,
  stopPreview,
  tabStart,
  trackLength,
  ytVideoNow
} from './actions';
import { wantsLyrics } from '../lyrics/feed';
import { canBrowse, setBrowseOffer, showEpisodes } from './browse';
import { setRowLines } from './build-views';
import {
  BROWSE_SITES,
  PROGRESS_SPARE,
  SCREEN_SHARE_PUBLISH,
  SCREEN_SHARE_WATCH,
  THUMB_VISIT,
  TIME_WIDTH
} from './constants';
import { changed, setOnOff } from './elements';
import type {
  DropdownChoice,
  LiveRange,
  PlayerStateData,
  SavedListItem,
  SingerItem,
  VideoItem,
  WaitingVideoItem,
  YouTubeTrackEntry
} from './external';
import { kitVariant, setDropdownChoices, setDropdownValue } from './kit';
import { youtubeTracks } from './logs-qr';
import { showLyricsList } from './lyrics-list';
import { sourceName, timeCode } from './math';
import {
  appendList,
  getLists,
  listEntries,
  readingHere,
  removeExtraList,
  removeList,
  replaceWithList,
  requestList,
  shareList,
  toggleList,
  unshareList
} from './saved-lists';
import { showSearchSource, showSourceGrid } from './sources';
import type { ControlLevel, ListDataNone, ListEntry, PanelState, PlaylistTabItem, RowButtonDef, RowSlot } from './types';

function isWaitingItem(item: PlaylistTabItem): item is WaitingVideoItem {
  return 'waiting' in item && item.waiting === true;
}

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

// ---------------------------------------------------------------- render

// The time beside the progress bar. A long one ("2089:00:17 / 2089:00:17 LIVE") would run under
// the bar, so the label is made wide enough for it and the bar that much narrower. Unity has no
// way to measure text, so it goes by characters: about 11 px each at 20 px.
export function setTimeText(panel: PanelState, text: string): void {
  panel.setText(panel.timeLabel, text);
  const width = Math.min(380, Math.max(TIME_WIDTH, Math.ceil(text.length * 11)));
  if (width === (panel.timeWidth || TIME_WIDTH)) return;
  panel.timeWidth = width;
  panel.setStyle(panel.timeLabel, 'width', `${width}px`);
  if (panel.progHit) panel.setStyle(panel.progHit, 'width', `${progressWidth(panel)}px`);
}

export function progressWidth(panel: PanelState): number {
  return panel.W - PROGRESS_SPARE - ((panel.timeWidth || TIME_WIDTH) - TIME_WIDTH);
}

export function updateTime(panel: PanelState): void {
  if (!panel.built || panel.dragSeek != null) return; // a drag on the bar shows its own time
  const p = panel.core.player;
  if (!p || !p.playlist || !p.playlist.length) {
    panel.display(panel.goLiveBtn, false);
    setTimeText(panel, '');
    panel.setStyle(panel.progInner, 'width', '0%');
    return;
  }
  const duration = trackLength(panel);
  const range = liveRange(panel);
  if (panel.seekLabel) panel.setText(panel.seekLabel, range ? 'Go back from live (everyone):' : 'Go to (everyone):');
  if (!(duration > 0)) {
    // No known length (some files): just how far in it is.
    const t = Math.max(0, p.paused ? p.currentTime || 0 : Date.now() / 1000 - panel.clockSkew - (p.lastStartTime || 0));
    panel.display(panel.goLiveBtn, false);
    setTimeText(panel, `${timeCode(t)} / --:--`);
    panel.setStyle(panel.progInner, 'width', '0%');
    return;
  }
  let t = p.paused ? p.currentTime || 0 : Date.now() / 1000 - panel.clockSkew - (p.lastStartTime || 0);
  t = Math.max(0, Math.min(t, duration));
  // A live video's bar is the part a seek can reach, up to its live point, which moves on with
  // it; the time is how far behind that it is.
  panel.display(panel.goLiveBtn, !!range);
  if (range) {
    const live = panel.core.atLivePoint(t, range);
    panel.setText(panel.goLiveBtn, live ? 'LIVE' : 'Go Live');
    panel.setStyle(panel.goLiveBtn, 'backgroundColor', live ? '#5d2a2a' : '#c62828');
    setTimeText(panel, panel.core.liveTimeText(t, range, s => timeCode(s)));
    panel.setStyle(panel.progInner, 'width', `${livePercent(t, range)}%`);
    return;
  }
  setTimeText(panel, `${timeCode(t)} / ${timeCode(duration)}`);
  const pct = Math.round((t / duration) * 200) / 2; // half-percent steps
  panel.setStyle(panel.progInner, 'width', `${pct}%`);
}

// How far along a live video's bar a time is (see core.liveRange), in half-percent steps.
export function livePercent(t: number, range: LiveRange): number {
  const span = range.end - range.start;
  const f = span > 0 ? (Math.min(range.end, Math.max(range.start, t)) - range.start) / span : 1;
  return Math.round(f * 200) / 2;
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
  const hostName = player.host ? (host ? panel.tr('You') : player.host.name || panel.tr('Someone')) : '';
  // A padlock and the host's name, in the look for who may control the player.
  panel.setText(panel.hostChip, player.host ? `@${level === 'host' ? 'lock' : 'lock-open'} ${hostName}` : `@lock ${panel.tr('Connecting...')}`, true);
  // Red while anyone can take over, so it's plain to see.
  if (panel.hostChip) {
    kitVariant(panel, panel.hostChip, !player.host ? 'secondary' : level === 'host' ? 'primary' : level === 'everyone' ? 'warning' : 'danger');
  }
  if (panel.view === 'lyrics' && !canSetLyrics(panel)) panel.view = 'main'; // the song's over, or not theirs to change now
  const version = panel.core.serverVersion || '';
  const pageName = panel.view === 'more' ? 'Settings' : panel.view === 'info' ? 'How to use it' : panel.view === 'lyrics' ? 'Pick lyrics' : '';
  panel.setText(panel.titleLabel, pageName || !panel.karaoke ? 'Fire-V-Player' : 'Fire-V-Player Karaoke');
  if (pageName) panel.setText(panel.versionLabel, panel.tr(pageName).toLocaleUpperCase(), true);
  else panel.setText(panel.versionLabel, version ? `v${version.split(' ')[0]}` : '');
  panel.setStyle(panel.versionLabel, 'fontSize', pageName ? '28px' : '18px');
  panel.setStyle(panel.versionLabel, 'fontWeight', pageName ? 'bold' : 'normal');
  panel.setStyle(panel.versionLabel, 'color', pageName ? '#80deea' : '#888888');
  panel.setText(panel.infoVersionLabel, version ? panel.tr('Version {version}', { version }) : '');

  // Now playing
  const current = typeof player.currentTrack === 'number' ? playlist[player.currentTrack] : undefined;
  const idle = panel.tr(player.host ? (panel.karaoke ? 'Nobody is singing' : 'Nothing playing') : 'Connecting...');
  let nowText: string = current ? current.title || '' : idle;
  if (current && panel.karaoke) {
    nowText = panel.tr('Now singing: {song}', {
      song: `${current.user && current.user.name ? current.user.name + ' - ' : ''}${current.title}`
    });
  }
  panel.setText(panel.nowTitle, nowText, true);
  const np = panel.core.nowPlaying;
  const song = current && np && np.link === current.link && np.start === player.lastStartTime && !panel.karaoke ? np.text : '';
  panel.display(panel.nowSong, !!song);
  if (song) panel.setText(panel.nowSong, `♪ ${panel.tr('On air: {song}', { song })}`, true);
  updateTime(panel);

  // Controls
  panel.display(panel.prevTrackBtn, !panel.karaoke && host && playlist.length > 1);
  // With voting on, Next ends the current song (see changeTrack), so it works on the last one too.
  panel.display(panel.nextTrackBtn, !panel.karaoke && host && playlist.length > (player.canVote ? 0 : 1));
  if (panel.karaoke) {
    const singer = currentSinger(panel);
    const canControlSong = hasPlaylist && (host || !!(singer && window.user && singer.id === window.user.id));
    panel.display(panel.restartBtn, canControlSong);
    panel.display(panel.stopBtn, canControlSong);
  }
  panel.display(panel.pauseBtn, host && hasPlaylist);
  panel.setText(panel.pauseBtn, player.paused ? '▶' : '❚❚');
  // Both are the main button's look: red reads as stop.
  panel.setStyle(panel.pauseBtn, 'backgroundColor', '#2e7d32');
  panel.display(panel.rewBtn, hasPlaylist);
  panel.display(panel.ffBtn, hasPlaylist);
  const muted = panel.core.params.mute === 'true';
  panel.setText(panel.volLabel, `${panel.core.params.volume}`);
  if (panel.volSlider && changed(panel, panel.volSlider, 'value', panel.core.params.volume)) {
    try {
      panel.volSlider.value = panel.core.params.volume;
    } catch (e) {}
  }
  // The mute button keeps its crossed-out speaker (volume up is the button beside it), red while
  // muted.
  panel.setStyle(panel.muteBtn, 'backgroundColor', muted ? '#c62828' : '#455a64');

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

  // More view: its switches and dropdowns.
  setOnOff(panel, panel.autoSyncBtn, panel.autoSync);
  setOnOff(panel, panel.captionsBtn, panel.core.captions !== false);
  setDropdownValue(panel, panel.lyricsDropdown, panel.core.lyrics || 'auto');
  // The video's own names for its tracks (YouTube's), not translated; a dropdown picks by its
  // text, so a name two tracks share gets the track's id too.
  const named = (list: YouTubeTrackEntry[]): DropdownChoice[] =>
    list.map(t => [t.id, list.filter(x => x.name === t.name).length > 1 ? `${t.name} (${t.id})` : t.name, true]);
  const yt = youtubeTracks(panel);
  panel.ytChoicesFor = ytVideoNow(panel);
  const sounds = (yt && yt.audioTracks) || [];
  const subs = (yt && yt.captionTracks) || [];
  panel.display(panel.ytAudioOption, sounds.length > 1);
  // On YouTube's own player, captions in YouTube's English translation: that (the default) and
  // the track itself are both choices, even when the video has just the one track.
  // On the world's player, captions that didn't come: offered again (just the captions, not a choice).
  const retry = !!(yt && !yt.embed && subs.length >= 1 && yt.caption != null && panel.core.youtubeCaptionsMissing());
  const retryChoice: DropdownChoice[] = retry ? [['retry', 'Try loading the captions again']] : [];
  // With captions off, a video's only track is a choice too (choosing it turns them on); with
  // them on, it's the one shown, so there's nothing to choose.
  const ccOff = panel.core.captions === false;
  // The same when it isn't the one shown (none is), captions on or off.
  const shown = !ccOff && !!yt && yt.caption != null && subs.length === 1 && yt.caption === subs[0].id;
  const subChoices: DropdownChoice[] | null =
    yt && yt.translated && subs.length
      ? ([['', 'English (translated)']] as DropdownChoice[]).concat(named(subs))
      : subs.length > 1 || retry
        ? named(subs).concat(retryChoice)
        : subs.length === 1 && !shown
          ? named(subs)
          : null;
  panel.display(panel.ytCaptionOption, !!subChoices);
  if (sounds.length > 1 && panel.ytAudioDropdown && yt) {
    setDropdownChoices(panel, panel.ytAudioDropdown, named(sounds));
    setDropdownValue(panel, panel.ytAudioDropdown, yt.audio);
  }
  if (subChoices && panel.ytCaptionDropdown && yt) {
    setDropdownChoices(panel, panel.ytCaptionDropdown, subChoices);
    // None shown while captions are off, so choosing the one shown before is a change.
    setDropdownValue(panel, panel.ytCaptionDropdown, ccOff ? null : yt.caption);
  }
  if (panel.handBtn) panel.setText(panel.handBtn, `☚ ${panel.core.handPlaceLabel()}`);
  setOnOff(panel, panel.fadeToggle, panel.core.fadeOn());
  if (panel.audioDropdown) setDropdownValue(panel, panel.audioDropdown, panel.core.audioMode());
  if (panel.resolutionDropdown) {
    const [dw, dh] = [panel.core.defaultResolution(), Math.round((panel.core.defaultResolution() * 9) / 16)];
    const opts: DropdownChoice[] = ([['default', `${panel.tr('Default')} (${dw} × ${dh})`, true]] as DropdownChoice[]).concat(
      panel.core.screenResolutionChoices().map(w => [String(w), `${w} × ${Math.round((w * 9) / 16)}`, true] as DropdownChoice)
    );
    setDropdownChoices(panel, panel.resolutionDropdown, opts);
    // A saved width that is now the world's default is the Default choice (it isn't in the list).
    const w = panel.core.viewerResolution;
    setDropdownValue(panel, panel.resolutionDropdown, w && w !== dw ? String(w) : 'default');
  }

  // Look & language
  if (panel.languageDropdown && panel.i18n) setDropdownValue(panel, panel.languageDropdown, panel.i18n.lang);
  setDropdownValue(panel, panel.themeDropdown, panel.theme);
  setDropdownValue(panel, panel.accentDropdown, panel.accent);

  // Space admins only, but shown to everyone
  {
    const def = panel.core.defaultMode || (panel.karaoke ? 'karaoke' : 'playlist');
    const override = panel.core.modeOverride;
    const from = panel.tr(override ? 'set by a space admin' : 'the snippet default');
    panel.setText(
      panel.modeLabel,
      panel.tr('Mode: {mode} ({from})', { mode: panel.tr(modeName(panel.karaoke ? 'karaoke' : 'playlist')), from })
    );
    panel.setText(panel.modeSwitchBtn, panel.tr('Switch to {mode}', { mode: panel.tr(panel.karaoke ? 'Playlist' : 'Karaoke') }));
    panel.display(panel.modeDefaultBtn, !!override);
    panel.setText(panel.modeDefaultBtn, panel.tr('Use Snippet Default ({mode})', { mode: panel.tr(modeName(def)) }));
  }

  // Who controls the player: the chosen card is in its colour with a white edge, the others grey.
  panel.setText(
    panel.controlHostLabel,
    player.host
      ? `♛ ${host ? panel.tr('You are the host') : panel.tr('Host: {name}', { name: player.host.name || panel.tr('Someone') })}`
      : panel.tr('Connecting...'),
    true
  );
  const takeOverShown = !host && !!player.host && !!player.canTakeOver;
  panel.display(panel.takeOverBtn, takeOverShown);
  // With Take Over on, anyone (an admin too) can use that instead.
  panel.display(panel.adminTakeOverBtn, !host && !takeOverShown);
  // The colours again, as the accent may have changed.
  const levelColours = Object.fromEntries(controlLevels(panel).map(l => [l[0], l[2]])) as Record<ControlLevel, string>;
  for (const [lvl, c] of Object.entries(panel.controlCards || {})) {
    if (!c) continue;
    const key = lvl as ControlLevel;
    const on = key === level;
    panel.setStyle(c.card, 'backgroundColor', on ? levelColours[key] : 'rgb(50, 50, 56)');
    panel.setStyle(c.card, 'borderColor', on ? '#ffffff' : 'rgba(0,0,0,0)');
  }
  for (const [lvl, chip] of Object.entries(panel.infoLevelChips || {})) {
    if (chip) panel.setStyle(chip, 'backgroundColor', levelColours[lvl as ControlLevel]);
  }
  panel.setText(
    panel.controlNote,
    host
      ? 'Press one to change it. It shows on the padlock at the top for everyone.'
      : player.canTakeOver
        ? 'Only the host can change this. Press Take Over to become the host.'
        : 'Only the host can change this. A space admin can press Admin Take Over to become the host.'
  );

  // Host controls
  panel.display(panel.hostSection, host);
  panel.display(panel.lyricsSection, canSetLyrics(panel));
  // Karaoke's words to add are for YouTube: BeatSaver's songs don't have them in their names.
  (panel.searchOptionChips || []).forEach(chip => panel.display(chip, panel.searchSource === 'youtube'));
  if (panel.karaoke) {
    setOnOff(panel, panel.autoAdvanceBtn, !!player.autoAdvance);
  } else {
    setOnOff(panel, panel.votingBtn, !!player.canVote);
    panel.display(panel.clearBtn, host && hasPlaylist);
    panel.display(panel.shuffleBtn, host && hasPlaylist);
    panel.display(panel.loadDefaultBtn, host && !hasPlaylist && !!panel.core.params.playlist);
  }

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

  const list = listItems(panel);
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
  if (panel.nowBtn) {
    panel.display(panel.nowBtn, !!(!onSearch && hasPlaylist && (panel.tab !== 'playlist' || list.length > pageSize())));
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

  const listItemsForTab: Array<ListEntry | VideoItem | PlaylistTabItem> = onLists
    ? listEntries(panel)
    : onSearch
      ? panel.searchResults
      : list;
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
      fillPlaylistRow(panel, slot, v as VideoItem, i, player, host);
    }
  }

  let empty = '';
  let literal = false;
  if (!listItemsForTab.length && onSearch && !panel.karaoke && panel.searchSource === 'screen') {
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
        'No saved lists. Paste a YouTube playlist or a list of links into + Search & Add (or More > + Add by link) and choose ★ Save for Everyone or ☆ Save for Me.';
    } else if (onSearch) {
      empty = panel.karaoke
        ? 'Search for a song above, or paste a link.'
        : 'Search YouTube above, or paste a YouTube, Twitch, Vimeo or video link.';
    } else if (panel.karaoke) {
      empty = host
        ? 'No singers yet. Use Search to pick a song and join the queue.'
        : 'No singers yet. Use Search to pick a song and join the queue. Whoever runs the karaoke should take over the player first: press the host name at the top, then Take Over.';
    } else {
      empty = 'The playlist is empty. Use Search to add videos.';
    }
  }
  panel.setText(panel.emptyLabel, empty, literal);
  panel.display(panel.emptyLabel, !!empty);
  if (empty && panel.emptyLabel) {
    const icon = onLists ? 'bookmark' : literal ? 'videocam' : onSearch ? 'search' : panel.karaoke ? 'mic' : 'videocam';
    if (changed(panel, panel.emptyLabel, 'icon', icon)) panel.emptyLabel.icon = icon;
  }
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
  showSourceGrid(panel, onSearch);
}

// YouTube's search thumbnails (e.g. .../hq720.jpg?sqp=...&rs=...) are often WebP despite the
// .jpg name, and Unity can't decode WebP, so they fail to load. /vi/<id>/mqdefault.jpg is
// always a JPEG (320x180, the same shape as the thumbnail box).
// Tubi's pictures are often WebP too (its picture server sends WebP unless asked for a JPEG,
// and Unity can't ask), so they come through the server, which asks (/api/tubi-picture).
export function thumbUrl(panel: PanelState, url: string | null | undefined, link: string | null | undefined): string {
  const fromThumb = /^https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{11})\//.exec(String(url || ''));
  const id = (fromThumb && fromThumb[1]) || (link && panel.core.getId ? panel.core.getId(link) : null);
  let out = id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : String(url || '');
  if (!id && /^https:\/\/canvas-lb\.tubitv\.com\//.test(out) && panel.core.hostUrl) {
    out = `${panel.core.getProtocol()}://${panel.core.hostUrl}/api/tubi-picture?u=${encodeURIComponent(out)}`;
  }
  if (!/^https?:\/\//.test(out)) return out;
  return `${out}${out.includes('?') ? '&' : '?'}fvp=${THUMB_VISIT}`;
}

export function setThumb(panel: PanelState, slot: RowSlot, url: string | null | undefined, link: string | null | undefined): void {
  const resolved = thumbUrl(panel, url, link);
  if (slot.thumbIcon) {
    // A row with no picture shows a glyph in its place.
    const icon = resolved ? '' : slot.isList ? 'bookmark' : 'videocam';
    if (icon && changed(panel, slot.thumbIcon, 'icon', icon)) slot.thumbIcon.icon = icon;
    panel.display(slot.thumbIcon, !!icon);
  }
  const safe = resolved ? String(resolved).replace(/["\\\n\r]/g, '') : '';
  const value = safe ? `url("${safe}")` : 'none';
  if (!changed(panel, slot.thumb, 'backgroundImage', value)) return;
  // Only ever the picture itself: 'none' and then the picture straight after can leave the row
  // blank.
  slot.thumb.SetStyles({ backgroundImage: value });
  reapplyThumbsSoon(panel); // also for 'none': a picture still loading from before can land later
}

// Unity downloads each picture and shows it when it arrives, even if the row has moved on to
// another page by then (UIElementBridge.SetBackgroundImage), so a late one from a page already
// left can replace the right one. Setting each row's picture again a little later puts the
// right one back (by then it's in Unity's cache, so it shows at once) and retries a failed one,
// a row at a time so they don't all load at once.
export function reapplyThumbsSoon(panel: PanelState): void {
  (panel.thumbTimers || []).forEach(t => clearTimeout(t));
  panel.thumbTimers = [];
  for (const delay of [1500, 5000]) {
    (panel.rows || []).forEach((slot, k) => {
      panel.thumbTimers!.push(
        setTimeout(() => {
          if (panel.destroyed) return;
          const r = panel.cache.get(slot.row);
          if (r && r.display === 'none') return; // a row not in use
          const c = panel.cache.get(slot.thumb);
          const value = c && c.backgroundImage;
          if (typeof value !== 'string' || !value) return;
          try {
            slot.thumb.SetStyles({ backgroundImage: value });
          } catch (e) {}
        }, delay + k * 150)
      );
    });
  }
}

export function setButtons(panel: PanelState, slot: RowSlot, defs: RowButtonDef[]): void {
  for (let b = 0; b < slot.buttons.length; b++) {
    const d = defs[b];
    const btn = slot.buttons[b];
    panel.display(btn, !!d);
    slot.actions[b] = d ? d.fn : null;
    if (d) {
      panel.setText(btn, d.text);
      // A button with no colour of its own is outlined (see kitButton).
      panel.setStyle(btn, 'backgroundColor', d.color || '#455a64');
    }
  }
}

export function fillPlaylistRow(
  panel: PanelState,
  slot: RowSlot,
  v: VideoItem,
  i: number,
  player: PlayerStateData,
  host: boolean
): void {
  const isCurrent = player.currentTrack === i;
  const by = v.user && v.user.name ? v.user.name : panel.tr('Unknown');
  const showVotes = !!player.canVote && !isCurrent;
  // The votes are a count pill.
  panel.display(slot.votes, showVotes);
  const n = String(v.votes || 0);
  if (showVotes && changed(panel, slot.votes, 'count', n)) slot.votes.count = n;
  panel.setStyle(slot.row, 'backgroundColor', isCurrent ? '#3949ab' : i % 2 === 0 ? '#2a2a33' : '#31313c');
  panel.setText(slot.title, `${i + 1}. ${v.title || panel.tr('Untitled')}`, true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(panel, slot, [isCurrent ? panel.tr('Now playing') : '', panel.tr('Added by {name}', { name: by })], dur);
  setThumb(panel, slot, v.thumbnail, v.link);

  const defs: RowButtonDef[] = [];
  if (!isCurrent) {
    if (host) defs.push({ text: '▶', color: '#2e7d32', fn: () => { send(panel, Commands.SET_TRACK, { index: i, link: v.link }); } });
    if (player.canVote) {
      defs.push({ text: '▲', fn: () => { send(panel, Commands.UP_VOTE, v.link); } });
      defs.push({ text: '▼', fn: () => { send(panel, Commands.DOWN_VOTE, v.link); } });
    } else if (host) {
      const len = (player.playlist || []).length;
      if (i > 0) defs.push({ text: '⬆', fn: () => { send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, index: i - 1 }); } });
      if (i < len - 1) defs.push({ text: '⬇', fn: () => { send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, index: i + 1 }); } });
      defs.push({ text: '✕', color: '#c62828', fn: () => { send(panel, Commands.REMOVE_PLAYLIST_ITEM, i); } });
    }
  }
  setButtons(panel, slot, defs.slice(0, 4));
}

// Playlist mode: a video added while the player was locked, waiting after the playlist until the
// host approves (✓, it goes to the end) or rejects it (✕). Whoever added it can take it back.
// `w` is { v: video, id, name, p }.
export function fillWaitingRow(panel: PanelState, slot: RowSlot, w: WaitingVideoItem, host: boolean): void {
  const v: Partial<VideoItem> = w.v || {};
  const me = !!(window.user && w.id === window.user.id);
  panel.setStyle(slot.row, 'backgroundColor', '#4a3f1e');
  panel.setText(slot.title, v.title || panel.tr('Untitled'), true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(
    panel,
    slot,
    [panel.tr('Waiting for the host to approve'), me ? panel.tr('added by you') : panel.tr('added by {name}', { name: w.name || panel.tr('someone') })],
    dur
  );
  setThumb(panel, slot, v.thumbnail, v.link);
  const defs: RowButtonDef[] = [];
  if (host) defs.push({ text: '✓', color: '#2e7d32', fn: () => { send(panel, Commands.APPROVE_VIDEO, v.link); } });
  if (host || me) defs.push({ text: '✕', color: '#c62828', fn: () => { send(panel, Commands.REJECT_VIDEO, v.link); } });
  setButtons(panel, slot, defs);
}

// Karaoke: one singer in the queue. `s` is { id, name, v: video, a: approved }. A song added
// while the player was locked waits (a === false) until the host approves or rejects it.
export function fillSingerRow(
  panel: PanelState,
  slot: RowSlot,
  s: SingerItem,
  i: number,
  singers: SingerItem[],
  host: boolean
): void {
  const me = !!(window.user && s.id === window.user.id);
  const v: Partial<VideoItem> = s.v || {};
  const waiting = s.a === false;
  panel.setStyle(slot.row, 'backgroundColor', waiting ? '#4a3f1e' : me ? '#2e4a3a' : i % 2 === 0 ? '#2a2a33' : '#31313c');
  panel.setText(slot.title, `${i + 1}. ${s.name || panel.tr('Someone')}${me ? ` (${panel.tr('you')})` : ''}`, true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(
    panel,
    slot,
    [`${waiting ? panel.tr('Waiting for the host to approve') + ':  ' : panel.tr('will sing') + ' '}${v.title || panel.tr('a song')}`],
    dur
  );
  setThumb(panel, slot, v.thumbnail, v.link);

  const defs: RowButtonDef[] = [];
  if (waiting) {
    if (host) {
      defs.push({ text: '✓', color: '#2e7d32', fn: () => { send(panel, Commands.APPROVE_SINGER, s.id); } });
      defs.push({ text: '✕', color: '#c62828', fn: () => { send(panel, Commands.REMOVE_FROM_PLAYERS, s.id); } });
    } else if (me) {
      defs.push({ text: '✕ Leave', color: '#c62828', fn: () => { send(panel, Commands.REMOVE_FROM_PLAYERS, s.id); } });
    }
  } else {
    // The host can start any singer. Otherwise, while unlocked, only the next singer can start
    // their own song, and only once nothing is playing, so nobody cuts into someone's song.
    const p = panel.core.player || {};
    const next = singers.find(x => x.a !== false);
    const playing = !!(p.playlist && p.playlist.length);
    if (host || (me && next === s && !p.locked && !playing)) {
      defs.push({
        text: '▶ Sing',
        color: '#2e7d32',
        fn: () => {
          stopPreview(panel, true);
          send(panel, Commands.PLAY_KARAOKE_TRACK, host && next !== s ? { userId: s.id } : null);
        }
      });
    }
    if (host || me) {
      defs.push({ text: me ? '✕ Leave' : '✕', color: '#c62828', fn: () => { send(panel, Commands.REMOVE_FROM_PLAYERS, s.id); } });
    }
  }
  if (host) {
    if (i > 0) defs.push({ text: '⬆', fn: () => { send(panel, Commands.MOVE_SINGER, { userId: s.id, direction: 'up' }); } });
    if (i < singers.length - 1) defs.push({ text: '⬇', fn: () => { send(panel, Commands.MOVE_SINGER, { userId: s.id, direction: 'down' }); } });
  }
  setButtons(panel, slot, defs.slice(0, 4));
}

export function fillSearchRow(
  panel: PanelState,
  slot: RowSlot,
  v: VideoItem,
  host: boolean,
  inPlaylist: Set<string> | null
): void {
  const added = !panel.karaoke && !!inPlaylist && inPlaylist.has(v.link);
  const waits = !panel.karaoke && !added && !!panel.waitingLinks && panel.waitingLinks.has(v.link);
  const previewing = panel.karaoke && isPreviewing(panel, v);
  panel.setStyle(slot.row, 'backgroundColor', previewing ? '#1e3a5f' : added ? '#1b3a2a' : '#2a2a33');
  panel.setText(slot.title, v.title || panel.tr('Untitled'), true);
  const channel = v.channel && v.channel.name ? v.channel.name : '';
  const dur = typeof v.duration === 'number' && v.duration > 0 ? timeCode(v.duration / 1000) : '';
  setRowLines(
    panel,
    slot,
    [panel.tr(previewing ? 'Previewing on your screen' : added ? 'In the playlist' : waits ? 'Waiting for the host' : ''), channel],
    dur
  );
  setThumb(panel, slot, v.thumbnail, v.link);

  if (panel.karaoke) {
    const defs: RowButtonDef[] = [
      {
        text: previewing ? '■ Stop' : '▶ Preview',
        color: previewing ? '#c62828' : '#00838f',
        fn: () => previewSong(panel, v)
      }
    ];
    if (!isInQueue(panel)) defs.push({ text: '♪ Sing It', color: '#2e7d32', fn: () => singIt(panel, v) });
    setButtons(panel, slot, defs);
    return;
  }
  // A Tubi series is a list of episodes: they open in Lists, to pick from.
  const media = window.MediaSources ? MediaSources.detect(v.link) : null;
  if (media && media.type === 'tubi' && media.kind === 'series') {
    setButtons(panel, slot, [{ text: '▼ Episodes', color: '#6a1b9a', fn: () => showEpisodes(panel, v.link) }]);
    return;
  }
  // Adding stays on the results, so several can be added from one search.
  // Play comes first, on the left, as in the playlist.
  const defs: RowButtonDef[] = [];
  if (host) {
    defs.push({
      text: '▶ Now',
      color: '#2e7d32',
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY, v);
        setTab(panel, 'playlist');
      }
    });
  }
  if (!added && !waits && (canAdd(panel) || addWaits(panel))) defs.push({ text: '+ Add', fn: () => addVideo(panel, v) });
  if (host) {
    defs.push({
      text: '▶| Next',
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY_NEXT, v);
        panel.setStatus(`"${v.title}" plays next`);
      }
    });
  }
  setButtons(panel, slot, defs);
}

// Lists tab: a saved list. Open shows its videos under it; Add All puts them all at the end of
// the playlist; Replace (host) makes it the playlist.
export function fillListRow(
  panel: PanelState,
  slot: RowSlot,
  list: SavedListItem,
  host: boolean,
  allowAdd: boolean
): void {
  const data = panel.listData.get(list.id) || ({ state: 'none' } as ListDataNone);
  const isOpen = panel.openListId === list.id;
  panel.setStyle(slot.row, 'backgroundColor', isOpen ? '#283593' : '#37474f');
  const name = (data.state === 'ready' && data.title) || list.label;
  // Each in its own tr(), so scripts/translate-i18n.js finds them.
  const tagWord = list.isDefault ? panel.tr('default') : list.shared ? panel.tr('shared') : list.user ? panel.tr('mine') : '';
  // Open / Close beside it says whether it's open, so the name needs no marker.
  const tag = tagWord ? ` (${tagWord})` : '';
  panel.setText(slot.title, `${name}${tag}`, true);
  let sub: string;
  if (data.state === 'loading') sub = panel.tr('Loading...');
  else if (data.state === 'error') sub = data.error;
  else if (data.state === 'ready') {
    const n = data.items.length;
    sub = `${panel.tr(n === 1 ? '{count} video' : '{count} videos', { count: n })}${data.truncated ? ` (${panel.tr('the first ones')})` : ''}${data.skipped ? `, ${panel.tr('{count} skipped', { count: data.skipped })}` : ''}`;
    // Not all of it came. Read on this device, + All adds the episodes listed here; from the
    // server, + All reads it again, so it may add more (or other) episodes.
    if (data.partial) {
      sub += ` (${data.device ? panel.tr('incomplete: + All adds the ones listed') : panel.tr('incomplete: some episodes may be missing')})`;
    }
  } else {
    sub = panel.tr('Press Open to see what is in it');
  }
  if (list.shared && list.by) sub += `  -  ${panel.tr('saved by {name}', { name: list.by })}`;
  setRowLines(panel, slot, [sub], '');
  const first = data.state === 'ready' && data.items[0];
  setThumb(panel, slot, first ? first.thumbnail : '', first ? first.link : '');

  const isDevice = data.state === 'ready' && !!data.device;
  const defs: RowButtonDef[] = [{ text: isOpen ? '▲ Close' : '▼ Open', color: '#455a64', fn: () => toggleList(panel, list.id) }];
  if (data.state === 'error') defs.push({ text: '↻ Retry', fn: () => requestList(panel, list.id, true) });
  else {
    // While it's being read on this device, + All, Replace and Share wait for it.
    const reading = readingHere(panel, list.id);
    if (allowAdd && !reading) defs.push({ text: '+ All', fn: () => appendList(panel, list.id) });
    // A row has 4 buttons: a viewer's own list uses the last two for Share and Remove.
    // A list read on this device (a Tubi series) is one the server may not be able to load.
    if (host && !list.user && !isDevice && !reading) {
      defs.push({ text: '⇄ Replace', color: '#2e7d32', fn: () => replaceWithList(panel, list.id) });
    }
  }
  // Shared lists can be taken out by whoever may add (the host, or anyone while unlocked); a
  // viewer's own list can be shared, or taken out again.
  if (list.shared) {
    if (allowAdd) defs.push({ text: '✕', color: '#c62828', fn: () => unshareList(panel, list) });
  } else if (list.user) {
    if (allowAdd && data.state !== 'error' && !isDevice && !readingHere(panel, list.id)) {
      defs.push({ text: '★ Share', color: '#6a1b9a', fn: () => shareList(panel, list.id) });
    }
    defs.push({ text: '✕', color: '#c62828', fn: () => removeList(panel, list.id) });
  } else if (panel.extraLists.some(l => l.id === list.id)) {
    // One opened for this visit (a pasted link, a Tubi series from Browse) can be closed too.
    defs.push({ text: '✕', color: '#c62828', fn: () => removeExtraList(panel, list.id) });
  }
  // An incomplete list can be asked for again, beside Open, where the row has room (4 buttons).
  if (data.state === 'ready' && data.partial && defs.length < slot.buttons.length) {
    defs.splice(1, 0, { text: '↻ Retry', fn: () => requestList(panel, list.id, true) });
  }
  setButtons(panel, slot, defs);
}

// Lists tab: one video of the open list.
export function fillListItemRow(
  panel: PanelState,
  slot: RowSlot,
  entry: Extract<ListEntry, { kind: 'item' }>,
  host: boolean,
  allowAdd: boolean,
  inPlaylist: Set<string> | null
): void {
  const v = entry.item;
  const added = !!inPlaylist && inPlaylist.has(v.link);
  const waits = !added && !!panel.waitingLinks && panel.waitingLinks.has(v.link);
  panel.setStyle(slot.row, 'backgroundColor', entry.index % 2 === 0 ? '#2a2a33' : '#31313c');
  panel.setText(slot.title, `    ${entry.index + 1}. ${v.title || panel.tr('Untitled')}`, true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(panel, slot, [panel.tr(added ? 'In the playlist' : waits ? 'Waiting for the host' : ''), panel.tr(sourceName(v.link))], dur);
  setThumb(panel, slot, v.thumbnail, v.link);

  const defs: RowButtonDef[] = [];
  if ((allowAdd || addWaits(panel)) && !added && !waits) defs.push({ text: '+ Add', fn: () => addVideo(panel, v) });
  if (host && added) {
    // Already queued: play it where it is.
    defs.push({
      text: '▶',
      color: '#2e7d32',
      fn: () => {
        const p = panel.core.player;
        const i = p && p.playlist ? p.playlist.findIndex(x => x.link === v.link) : -1;
        if (i >= 0) send(panel, Commands.SET_TRACK, { index: i, link: v.link });
      }
    });
  } else if (host) {
    defs.push({
      text: '▶ Now',
      color: '#2e7d32',
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY, v);
        panel.setStatus(`Playing "${v.title}"`);
      }
    });
    defs.push({
      text: '▶| Next',
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY_NEXT, v);
        panel.setStatus(`"${v.title}" plays next`);
      }
    });
  }
  setButtons(panel, slot, defs);
}
