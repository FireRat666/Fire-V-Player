// Panel construction (GameObjects, header, now playing, search, info, settings/More, rows), row growth, progress seeking and teardown.

import {
  addLink,
  adminTakeOver,
  askPasteCode,
  changePage,
  changeTrack,
  confirmReplace,
  controlLevels,
  controlText,
  dismissReplace,
  doSeek,
  goLive,
  hidePasteCode,
  isHost,
  liveRange,
  openSearch,
  refresh,
  seekBy,
  send,
  sendMine,
  setControl,
  setLyrics,
  setTab,
  setView,
  showCurrent,
  singIt,
  stopPreview,
  switchMode,
  toggleSpeech,
  trackLength,
  useDefaultMode,
  ytVideoNow
} from './actions';
import {
  addBrowseOffer,
  closeDonate,
  moveBrowse,
  setBrowseOffer,
  showEpisodes,
  toggleBrowse,
  toggleDonate
} from './browse';
import {
  ACCENTS,
  DRAG_BAR_H,
  FIRST_ROWS,
  LIST_WINDOW,
  PROGRESS_SPARE,
  QR_MARGIN,
  QR_MODULE_PX,
  ROW_CHUNK,
  SEARCH_NUDGE_GLOWS,
  SEARCH_NUDGE_PINKS,
  SETUP_GUIDE_QR,
  SETUP_GUIDE_URL,
  SPEAK_ENABLED,
  TIME_WIDTH
} from './constants';
import { buildDragBar, endPanelDrag } from './drag';
import { button, div, label, link, openLink, scrollColumn, sendToggle, textField } from './elements';
import type { BSStyleMap, BSUIMouseEvent, DropdownChoice, LyricsMode, PanelElement, Vec3Tuple } from './external';
import {
  fillLookChoices,
  kitChip,
  kitDropdown,
  kitHeading,
  kitIcons,
  kitOption,
  kitScrollColumn,
  kitSlider,
  kitSurface,
  kitToggle,
  lockIcon
} from './kit';
import { openLyricsList } from './lyrics-list';
import { setLanguage } from './language';
import { shareLog, showLog, showLogSoon, warnMixedFiles, youtubeTracks } from './logs-qr';
import { poseOf, qEuler, qRotate, timeCode, toUnityEuler, toUnityPos, vec3, withTimeout } from './math';
import { addGrabHandle, close, fixedPlace, showContents } from './placement';
import { livePercent, progressWidth, setTimeText, updateTime } from './render';
import { answerListPrompt } from './saved-lists';
import { clearRecent, clearResults, doSearch, searchOption, setSearchText } from './search';
import { buildSourceButton } from './sources';
import { loadSetting } from './storage';
import { applyTabsLook, setAccent, setTheme } from './theme';
import type { ControlLevel, PanelState, RowSlot } from './types';

type RowBuilder = (parent: PanelElement, styles?: BSStyleMap) => Promise<PanelElement>;

/**
 * Triggers asynchronous construction of the in-world UI Toolkit panel if not already built.
 */
export function build(panel: PanelState): Promise<void> {
  if (!panel.buildPromise) {
    panel.buildPromise = buildInternal(panel).catch(e => {
      if (panel.destroyed) return;
      console.error('[PlaylistPanel] Failed to build the in-world playlist panel:', e);
      panel.failed = true;
    });
  }
  return panel.buildPromise;
}

/**
 * Internal implementation that instantiates GameObjects, mover handles, and UI hierarchies.
 */
export async function buildInternal(panel: PanelState): Promise<void> {
  const p = panel.core.params;
  const screenPos = vec3(p.position, [0, 0, 0]);
  const screenRot = vec3(p.rotation, [0, 0, 0]);
  const screenScale = vec3(p.scale, [1, 1, 1]);
  const panelScale = parseFloat(String(p['playlist-panel-scale'] || '')) || 1;
  // 1.4 m for every 1000 pixels, so a wider panel keeps the same size of text and buttons.
  const panelWidthM = (panel.panelWidthM = 1.4 * (panel.W / 1000) * panelScale);
  // Either a world position (and world rotation, default the screen's), or an offset from the
  // screen. The screen is 1 unit wide at scale 1, so the default offset is just past its right edge.
  const worldPos = vec3(p['playlist-panel-position'], null);
  const offset = worldPos || vec3(p['playlist-panel-offset'], [screenScale[0] * 0.5 + 0.1 + panelWidthM * 0.5, 0, 0.15]);
  const rot = vec3(p['playlist-panel-rotation'], worldPos ? screenRot : [0, -20, 0]);

  console.log('[PlaylistPanel] Building...');
  panel.root = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistRoot',
      localPosition: worldPos ? new BS.Vector3(0, 0, 0) : toUnityPos(screenPos),
      localEulerAngles: worldPos ? new BS.Vector3(0, 0, 0) : toUnityEuler(screenRot)
    }).Async(),
    15000,
    'Creating the panel root object'
  );
  checkAlive(panel);
  panel.rootLocal = poseOf(worldPos ? [0, 0, 0] : toUnityPos(screenPos), worldPos ? [0, 0, 0] : toUnityEuler(screenRot));

  const UIClass = BS.UI || BS.BanterUI;
  // root (the screen, or the world) > mover (the grab handle: a ball just under the
  // panel's bottom edge, which players pick up to carry it) > panel (the UI, above the ball).
  // Closing sends the mover and the panel out of sight; opening puts them back.
  const panelHeightM = (panelWidthM * panel.H) / panel.W;
  // The drag bar's middle, just under the panel's bottom edge, by its own half height at this
  // scale (the bar scales with the panel), and the handle (the ball, 0.045 m) clear under the bar.
  // At the default scale: 0.04 and 0.13 m under the panel's bottom edge.
  const barHalf = ((DRAG_BAR_H / 2) * panelWidthM) / panel.W;
  const barBelow = 0.0092 + barHalf;
  panel.handleDrop = panelHeightM / 2 + Math.max(0.13, barBelow + barHalf + 0.014 + 0.045); // from the panel's middle down to the handle
  panel.barY = panel.handleDrop - panelHeightM / 2 - barBelow;
  // Where it sits by the screen, to go back to after being opened in front of a player.
  const moverRot = toUnityEuler(rot);
  const centre = toUnityPos(offset);
  const down = qRotate(qEuler(moverRot), [0, -panel.handleDrop, 0]);
  panel.home = {
    rootLocalPos: worldPos ? new BS.Vector3(0, 0, 0) : toUnityPos(screenPos),
    rootLocalRot: worldPos ? new BS.Vector3(0, 0, 0) : toUnityEuler(screenRot),
    moverPos: new BS.Vector3(centre.x + down[0], centre.y + down[1], centre.z + down[2]),
    moverRot
  };
  // Places of their own for the other buttons that open the panel: an extra row's Playlist
  // button (playlist-panel-N-position, turned like its row unless set) and karaoke's Singers
  // button (singer-panel-position, turned like the screen unless set). Keyed by what
  // Core.openPlaylist is given.
  panel.places = {};
  // The row's turn exactly as Core.setupBrowserUi works it out: the screen's only for an empty
  // or exactly "0 0 0" setting; any other zero (or unreadable) value is a world zero there too.
  const rowRot = (n: number): Vec3Tuple => {
    const raw = p[`button-${n}-rotation`];
    return vec3(!raw || raw === '0 0 0' ? p.rotation : raw, [0, 0, 0]);
  };
  for (const n of panel.core.extraButtonRowNumbers || []) {
    const placeItem = fixedPlace(panel, `playlist-panel-${n}-position`, `playlist-panel-${n}-rotation`, rowRot(n));
    if (placeItem) panel.places[`row${n}`] = placeItem;
  }
  const singerPlace = fixedPlace(panel, 'singer-panel-position', 'singer-panel-rotation', screenRot);
  if (singerPlace) panel.places.singer = singerPlace;
  panel.moverHidden = true;
  // 'home' (by the screen) | 'front' (in front of the player) | 'singer' (above karaoke's Singers
  // button, or its own place) | 'rowN' (an extra row's own place) | 'moved' (carried)
  panel.placement = 'home';
  panel.shownPos = new BS.Vector3(0, panel.handleDrop, 0);
  panel.hiddenPos = new BS.Vector3(0, -1000, 0);
  panel.mover = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistMover',
      parent: panel.root,
      localPosition: new BS.Vector3(0, -1000, 0), // out of sight until opened (moverHidden)
      localEulerAngles: panel.home.moverRot
    }).Async(),
    15000,
    'Creating the panel mover object'
  );
  checkAlive(panel);
  const s = panelWidthM / (panel.W / 100); // a panel is 100 pixels per metre
  panel.panelObj = await withTimeout(
    new BS.GameObject({
      name: 'FireVPlayer_PlaylistPanel',
      parent: panel.mover,
      localPosition: panel.hiddenPos,
      localScale: new BS.Vector3(s, s, s)
    }).Async(),
    15000,
    'Creating the panel object'
  );
  checkAlive(panel);

  const ui = new UIClass!(new BS.Vector2(panel.W, panel.H), false);
  panel.ui = (await withTimeout(panel.panelObj.AddComponent(ui), 15000, 'Adding the UI panel component')) || ui;
  checkAlive(panel);
  console.log('[PlaylistPanel] UI panel added, creating elements...');
  if (typeof panel.ui.SetBackgroundColor === 'function') {
    panel.ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
  }
  // Core.shouldUsePlaylistPanel only makes the panel in an app with the UI Kit.
  if (typeof panel.ui.CreateKitButton !== 'function') throw new Error('This app has no UI Kit');
  // The language saved on this device. A missing file leaves it in English.
  if (panel.i18n) {
    try {
      console.log(
        `[PlaylistPanel] Device language: ${navigator.language} (${(navigator.languages || []).join(', ')}), saved: ${localStorage.getItem('fvpLanguage') || 'none'}, using ${FvpI18n.savedLanguage()}.`
      );
    } catch (e) {}
    try {
      await withTimeout(panel.i18n.use(FvpI18n.savedLanguage()), 8000, 'Loading the panel language');
    } catch (e) {
      // A reply after this would change the language of a panel half built in English.
      panel.i18n.cancel();
      console.warn('[PlaylistPanel] Staying in English:', e);
    }
  }

  const rootEl = await div(panel, undefined, {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(18, 18, 24, 0.96)',
    borderRadius: '24px',
    borderWidth: '3px',
    borderColor: '#555555',
    paddingLeft: '18px',
    paddingRight: '18px',
    paddingTop: '14px',
    paddingBottom: '14px'
  });
  // The kit's classes, and its accent class, for everything inside (see applyTheme).
  if (rootEl.AddClass) rootEl.AddClass('alt');
  panel.themeRoot = rootEl;
  const kitClass = (ACCENTS[panel.accent] || ACCENTS.teal).kit;
  if (kitClass && rootEl.AddClass) rootEl.AddClass(kitClass);
  const row: RowBuilder = (parent, styles) =>
    div(panel, parent, Object.assign({ display: 'flex', flexDirection: 'row', alignItems: 'center', flexShrink: 0 }, styles || {}));
  const GREY = '#455a64';

  // Header
  const header = await row(rootEl);
  // Just Fire-V-Player on Settings and Info, where the page's name comes after it (see render).
  panel.titleLabel = await label(panel, header, panel.karaoke ? 'Fire-V-Player Karaoke' : 'Fire-V-Player', {
    fontSize: '26px',
    fontWeight: 'bold',
    flexShrink: 0
  });
  // The server's build (see server/version.js), so people can tell an old version from a new one.
  // On Settings and Info it names the page instead, big and in the accent colour, so it's plain
  // which page is up (Info still shows the version).
  // It gives way first (cut short) when a long host name needs the room.
  panel.versionLabel = await label(panel, header, '', {
    fontSize: '18px',
    color: '#888888',
    marginLeft: '12px',
    flexGrow: 1,
    flexShrink: 1,
    minWidth: '0px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  // Who runs the player: a padlock and the host's name, in the look for who may control it (see
  // controlLevel and render). Pressing it opens More, where that's set, and Take Over and Admin
  // Take Over.
  panel.hostChip = await button(panel, header, '', () => setView(panel, panel.view === 'more' ? 'main' : 'more'), {
    backgroundColor: '#2e7d32',
    maxWidth: '340px',
    flexShrink: 1,
    minWidth: '0px',
    kitSize: 'lg'
  });
  // The kit's round buttons: info, settings (More) and close.
  const headIcon = { backgroundColor: GREY, round: true, kitSize: 'lg', marginLeft: '6px' };
  // On Settings and Info: a Back pill in the accent colour, easier to find than a round arrow.
  // It takes the place of the open page's own round button (see render).
  panel.backBtn = await button(panel, header, '↩ Back', () => setView(panel, 'main'), {
    kitSize: 'lg',
    kitVariant: 'primary',
    marginLeft: '6px'
  });
  panel.display(panel.backBtn, false);
  panel.infoBtn = await button(
    panel,
    header,
    'ⓘ',
    () => setView(panel, panel.view === 'info' ? 'main' : 'info'),
    Object.assign({}, headIcon, { kitVariant: 'secondary' })
  );
  panel.moreBtn = await button(
    panel,
    header,
    '@settings',
    () => setView(panel, panel.view === 'more' ? 'main' : 'more'),
    Object.assign({}, headIcon, { backgroundColor: '#2e7d32', kitVariant: 'secondary' })
  );
  await button(panel, header, '✕', () => { close(panel); }, Object.assign({}, headIcon, { marginLeft: '14px', kitVariant: 'ghost' }));

  // Now playing
  const nowCard = (panel.nowCard = await div(panel, rootEl, {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    backgroundColor: '#23232d',
    borderRadius: '14px',
    paddingLeft: '14px',
    paddingRight: '14px',
    paddingTop: '10px',
    paddingBottom: '12px',
    marginTop: '8px'
  }));
  panel.nowTitle = await label(panel, nowCard, 'Connecting...', {
    fontSize: '26px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  // The song a radio station says it's playing, for the stations that say (see the server's tickNowPlaying).
  panel.nowSong = await label(panel, nowCard, '', {
    fontSize: '22px',
    color: '#b3e5fc',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    marginTop: '2px',
    display: 'none'
  });
  const progRow = await div(panel, nowCard, { display: 'flex', flexDirection: 'row', alignItems: 'center', marginTop: '4px' });
  panel.timeLabel = await label(panel, progRow, '', {
    fontSize: '20px',
    color: '#cccccc',
    width: `${TIME_WIDTH}px`,
    flexShrink: 0,
    whiteSpace: 'nowrap'
  });
  // The bar has a fixed width, as a mouse event only says where it is inside the element
  // (the panel is always W pixels wide). The taller clear box around it is easier to hit.
  const progHit = (panel.progHit = await div(panel, progRow, {
    width: `${panel.W - PROGRESS_SPARE}px`,
    height: '36px',
    flexShrink: 0,
    marginLeft: '10px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center'
  }));
  // The kit's progress bar. Its fill is set through setStyle's 'width' (see setStyle).
  const bar = panel.ui.CreateKitProgressBar(progHit);
  bar.size = 'md';
  bar.tone = 'accent';
  bar.SetStyles({ flexShrink: 0 });
  panel.progInner = { fvpProgress: bar };
  addProgressSeek(panel, progHit);

  // Playback + volume controls
  // Symbols instead of words, so they read in any language (the Info view has a legend).
  const controls = (panel.controlsRow = await row(rootEl, { marginTop: '6px' }));
  const sym = { minWidth: '64px', kitSize: 'lg', kitIconSize: 'lg', marginRight: '6px' };
  const symBtn = (text: string, fn: () => void, styles?: BSStyleMap) => button(panel, controls, text, fn, Object.assign({}, sym, styles || {}));
  panel.prevTrackBtn = await symBtn('|◀', () => changeTrack(panel, -1));
  if (panel.karaoke) {
    // The host or the person singing can start the song again or stop it.
    panel.restartBtn = await symBtn('|◀', () => {
      stopPreview(panel, true);
      send(panel, Commands.RESTART_SONG);
    });
  }
  panel.rewBtn = await symBtn('◀◀', () => panel.core.back());
  panel.pauseBtn = await symBtn('❚❚', () => { send(panel, Commands.TOGGLE_PAUSE); });
  panel.ffBtn = await symBtn('▶▶', () => panel.core.forward());
  panel.nextTrackBtn = await symBtn('▶|', () => changeTrack(panel, 1));
  if (panel.karaoke) {
    panel.stopBtn = await symBtn(
      '■',
      () => {
        stopPreview(panel, true);
        send(panel, Commands.STOP);
      },
      { backgroundColor: '#c62828' }
    );
  }
  // Rebuilds only this viewer's screen, for a video that froze or didn't load for them.
  await symBtn('↻', () => panel.core.reloadScreen(), { backgroundColor: '#5d4037' });
  // A live video only: everyone to its live point (see goLive).
  panel.goLiveBtn = await symBtn('Go Live', () => goLive(panel), { backgroundColor: '#c62828', display: 'none' });
  await div(panel, controls, { flexGrow: 1 });
  // This viewer's volume.
  const vol = { backgroundColor: GREY, kitSize: 'lg', kitIconSize: 'lg' };
  await button(panel, controls, '@fvp:volume-down', () => {
    panel.core.volume(false);
    panel.renderSoon();
  }, vol);
  panel.volLabel = await label(panel, controls, '', { fontSize: '24px', width: '56px', textAlign: 'center' });
  // A slider between the buttons, with the volume beside it, in place of the number alone (on a
  // client with the kit's slider).
  panel.volSlider = kitSlider(panel, controls, v => panel.core.setOwnVolume(v));
  if (panel.volSlider) panel.display(panel.volLabel, false);
  await button(panel, controls, '@volume-up', () => {
    panel.core.volume(true);
    panel.renderSoon();
  }, vol);
  panel.muteBtn = await button(panel, controls, '@volume-off', () => {
    panel.core.mute();
    panel.renderSoon();
  }, vol);

  // Replacement suggestion (when a user can't play a video)
  panel.noticeRow = await row(rootEl, {
    marginTop: '6px',
    backgroundColor: '#4e342e',
    borderRadius: '10px',
    paddingLeft: '10px',
    paddingRight: '6px'
  });
  panel.noticeLabel = await label(panel, panel.noticeRow, '', { fontSize: '18px', flexGrow: 1, flexShrink: 1, whiteSpace: 'normal' });
  panel.replaceConfirmBtn = await button(panel, panel.noticeRow, '⇄ Replace', () => confirmReplace(panel), { backgroundColor: '#2e7d32' });
  await button(panel, panel.noticeRow, '✕', () => dismissReplace(panel), { backgroundColor: '#c62828' });

  // Karaoke preview: plays a searched song on this viewer's screen only, so they can check it has
  // lyrics before adding it. Shown across Search and the other tabs while a preview is running.
  if (panel.karaoke) {
    panel.previewRow = await row(rootEl, {
      display: 'none',
      marginTop: '6px',
      backgroundColor: '#1e3a5f',
      borderRadius: '10px',
      paddingLeft: '10px',
      paddingRight: '6px',
      paddingTop: '4px',
      paddingBottom: '4px'
    });
    panel.previewLabel = await label(panel, panel.previewRow, '', {
      fontSize: '18px',
      flexGrow: 1,
      flexShrink: 1,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    });
    await button(panel, panel.previewRow, '◀◀', () => panel.core.back());
    await button(panel, panel.previewRow, '▶▶', () => panel.core.forward());
    panel.previewSingBtn = await button(
      panel,
      panel.previewRow,
      '♪ Sing It',
      () => {
        if (panel.core.previewVideo) singIt(panel, panel.core.previewVideo);
      },
      { backgroundColor: '#2e7d32' }
    );
    await button(panel, panel.previewRow, '■ Stop', () => stopPreview(panel), { backgroundColor: '#c62828' });
  }

  const pickLyrics = (): void => { openLyricsList(panel).catch(e => console.warn('[PlaylistPanel] Could not open the list of lyrics:', e)); };
  // The singer's own bar while they sing a song with lyrics, to put the words in time with it.
  if (panel.karaoke) {
    panel.lyricsBar = await row(rootEl, {
      display: 'none',
      marginTop: '6px',
      backgroundColor: '#1e3a5f',
      borderRadius: '10px',
      paddingLeft: '10px',
      paddingRight: '6px',
      paddingTop: '4px',
      paddingBottom: '4px'
    });
    panel.lyricsBarLabel = await label(panel, panel.lyricsBar, '', { fontSize: '20px', flexGrow: 1, flexShrink: 1 });
    await button(panel, panel.lyricsBar, 'Sooner 0.25s', () => setLyrics(panel, { shift: -0.25 }));
    await button(panel, panel.lyricsBar, 'Later 0.25s', () => setLyrics(panel, { shift: 0.25 }));
    await button(panel, panel.lyricsBar, 'Other lyrics', () => setLyrics(panel, { next: true }), { backgroundColor: '#1565c0' });
    await button(panel, panel.lyricsBar, 'Pick lyrics', pickLyrics, { backgroundColor: '#1565c0' });
  }

  // A pasted playlist: what to do with it.
  panel.listPromptRow = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexShrink: 0,
    marginTop: '6px',
    backgroundColor: '#1a237e',
    borderRadius: '10px',
    paddingLeft: '12px',
    paddingRight: '8px',
    paddingTop: '6px',
    paddingBottom: '6px'
  });
  panel.listPromptLabel = await label(panel, panel.listPromptRow, '', { fontSize: '20px', whiteSpace: 'normal' });
  const promptBtns = await row(panel.listPromptRow, { marginTop: '4px', flexWrap: 'wrap' });
  panel.promptReplaceBtn = await button(panel, promptBtns, '⇄ Replace Playlist', () => answerListPrompt(panel, 'replace'), { backgroundColor: '#2e7d32' });
  panel.promptAppendBtn = await button(panel, promptBtns, '+ Add All to End', () => answerListPrompt(panel, 'append'));
  panel.promptShareBtn = await button(panel, promptBtns, '★ Save for Everyone', () => answerListPrompt(panel, 'share'), { backgroundColor: '#6a1b9a' });
  panel.promptSaveBtn = await button(panel, promptBtns, '☆ Save for Me', () => answerListPrompt(panel, 'save'), { backgroundColor: '#4a148c' });
  panel.promptVideoBtn = await button(panel, promptBtns, '+ Just This Video', () => answerListPrompt(panel, 'video'));
  await button(panel, promptBtns, '✕ Cancel', () => answerListPrompt(panel, null), { backgroundColor: GREY });

  // Browse: what the browser window has open that can be added (see onBrowseMessage).
  panel.browseOfferRow = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    marginTop: '6px',
    backgroundColor: '#004d40',
    borderRadius: '10px',
    paddingLeft: '12px',
    paddingRight: '8px',
    paddingTop: '6px',
    paddingBottom: '6px'
  });
  panel.browseOfferLabel = await label(panel, panel.browseOfferRow, '', {
    fontSize: '20px',
    flexGrow: 1,
    flexShrink: 1,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  panel.browseNowBtn = await button(panel, panel.browseOfferRow, '▶ Now', () => { addBrowseOffer(panel, true); }, { backgroundColor: '#2e7d32' });
  panel.browseAddBtn = await button(panel, panel.browseOfferRow, '+ Add', () => { addBrowseOffer(panel, false); });
  panel.browseEpisodesBtn = await button(
    panel,
    panel.browseOfferRow,
    '▼ Episodes',
    () => {
      if (panel.browseOffer && panel.browseOffer.kind === 'album') addBrowseOffer(panel, false);
      else showEpisodes(panel, panel.browseOffer && panel.browseOffer.link);
    },
    { backgroundColor: '#6a1b9a' }
  );
  await button(panel, panel.browseOfferRow, '✕', () => setBrowseOffer(panel, null), { backgroundColor: GREY });

  // ---- Main view: playlist / search
  panel.mainView = await div(panel, rootEl, { display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, overflow: 'hidden' });

  const tabs = await row(panel.mainView, { marginTop: '6px' });
  // The kit's tabs, as the menu's sub-navigation (underline): the playlist (or singers), saved
  // lists, and search. Their labels, with counts, are set in render. (The kit's pill tabs are
  // for picking one of a few settings, not for pages.)
  panel.kitTabs = panel.ui.CreateKitTabs(tabs);
  panel.kitTabs.variant = 'underline';
  panel.kitTabs.SetStyles({ flexShrink: 0, marginRight: '8px' });
  panel.kitTabs.OnChange(e => {
    if (!e || panel.core.blocked) return;
    const v = String(e.value);
    if (v === 'search') openSearch(panel);
    else if (v === 'playlist' || v === 'lists') setTab(panel, v);
  });
  applyTabsLook(panel);
  await div(panel, tabs, { flexGrow: 1 });
  await buildPageNav(panel, tabs);
  // Some viewers don't see the Search tab among the others until someone points it out. Until
  // Search has been opened once on this device, a hot pink button under the tabs, pulsing,
  // opens it (see render and pulseSearchNudge). It doesn't point at the tab: the tabs' widths
  // change with their counts and language. On a line of its own, so the tabs' row keeps its
  // room for the page buttons.
  panel.searchFound = loadSetting('fvpSearchFound', ['1'] as const, '' as '1' | '') === '1';
  panel.searchNudgeRow = await row(panel.mainView, { display: 'none', marginTop: '2px' });
  // Its words come at render, translated, for the search tab there is (see render).
  panel.searchNudgeBtn = await button(panel, panel.searchNudgeRow, '', () => openSearch(panel), {
    plain: true,
    backgroundColor: SEARCH_NUDGE_PINKS[0],
    color: '#ffffff',
    fontSize: '22px',
    fontWeight: 'bold',
    borderRadius: '22px',
    borderWidth: '3px',
    borderColor: SEARCH_NUDGE_GLOWS[0],
    marginLeft: '2px'
  });

  panel.searchRow = await row(panel.mainView, { marginTop: '4px' });
  const searchHint = panel.karaoke
    ? 'Search for a song to sing, or paste a video link'
    : 'Search YouTube, or paste a YouTube / Twitch / Vimeo / video link';
  panel.searchField = await textField(panel, panel.searchRow, searchHint, v => {
    panel.searchQuery = v;
  }, () => doSearch(panel), true);
  // What to search: a button showing the picked site, which opens the grid of all of them (see
  // searchSources). In karaoke, the ones with songs.
  await buildSourceButton(panel, panel.searchRow);
  // The picked site itself, in a browser window beside the panel (see toggleBrowse).
  panel.browseBtn = await button(panel, panel.searchRow, '@fvp:web Browse', () => { toggleBrowse(panel); }, { backgroundColor: '#00838f' });
  // Turns while a search is waiting for its results (see render).
  panel.searchSpinner = panel.ui.CreateKitSpinner(panel.searchRow);
  panel.searchSpinner.size = 'lg';
  panel.searchSpinner.tone = 'accent';
  panel.searchSpinner.SetStyles({ display: 'none', flexShrink: 0, marginLeft: '4px', marginRight: '10px' });
  panel.searchGoBtn = await button(panel, panel.searchRow, '@search Search', () => doSearch(panel), { backgroundColor: '#1565c0' });
  // While Browse's window is open it takes Search's place: it moves the window round the panel.
  panel.moveBrowseBtn = await button(panel, panel.searchRow, '⇄ Move Browser', () => moveBrowse(panel), { backgroundColor: '#00838f' });
  panel.display(panel.moveBrowseBtn, false);
  // Typing a link on a headset is hard: get a code, and send the link from a phone instead.
  await button(panel, panel.searchRow, '☎ Phone', () => askPasteCode(panel), { backgroundColor: '#6a1b9a' });
  // Speak (speech to text, toggleSpeech) stays hidden until Altspace answers StartTTS/StopTTS:
  // there it never does, which only confuses people. Set SPEAK_ENABLED to bring it back.
  const scene = panel.core.banterScene();
  if (SPEAK_ENABLED && scene && typeof scene.StartTTS === 'function' && typeof scene.StopTTS === 'function') {
    panel.speakBtn = await button(panel, panel.searchRow, 'Speak', () => toggleSpeech(panel), { backgroundColor: '#ad1457' });
  }
  // The last search, when its results were kept on this device.
  if (panel.searchQuery) setSearchText(panel, panel.searchQuery);

  // Paste from your phone: a QR code that opens the page with the code filled in, and the
  // address and code, big, while a code is in use (see showPasteCode).
  panel.phoneCard = await div(panel, panel.mainView, {
    display: 'none',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: '10px',
    backgroundColor: '#311b4f',
    borderRadius: '16px',
    borderWidth: '3px',
    borderColor: '#ab47bc',
    paddingTop: '14px',
    paddingBottom: '14px',
    paddingLeft: '18px',
    paddingRight: '18px'
  });
  panel.phoneQrEl = await div(panel, panel.phoneCard, { flexShrink: 0, backgroundColor: '#ffffff', marginRight: '28px' });
  panel.phoneQrBoxes = [];
  const phoneText = await div(panel, panel.phoneCard, { display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 1 });
  panel.phoneScanLabel = await label(panel, phoneText, 'Scan this with your phone, or go to', { fontSize: '28px', color: '#e1bee7' });
  // Opens the page with the code already in, for someone at a computer rather than a phone.
  panel.phoneUrlLabel = await link(
    panel,
    phoneText,
    '',
    () => (panel.pasteCode ? `${panel.core.getProtocol()}://${panel.core.hostUrl}/p/${panel.pasteCode}` : null),
    { fontSize: '46px', fontWeight: 'bold', color: '#80deea', marginTop: '4px' }
  );
  await label(panel, phoneText, 'and enter this code:', { fontSize: '28px', color: '#e1bee7', marginTop: '8px' });
  // White on black in either theme.
  panel.phoneCodeLabel = await label(panel, phoneText, '', {
    fontSize: '96px',
    fontWeight: 'bold',
    color: 'rgb(255, 255, 255)',
    marginTop: '4px',
    backgroundColor: 'rgb(0, 0, 0)',
    borderRadius: '14px',
    paddingLeft: '28px',
    paddingRight: '28px'
  });
  const phoneFoot = await row(phoneText, { marginTop: '10px' });
  panel.phoneExpiryLabel = await label(panel, phoneFoot, '', { fontSize: '22px', color: '#bbbbbb', marginRight: '16px' });
  await button(panel, phoneFoot, '✓ Done', () => hidePasteCode(panel), { backgroundColor: '#455a64' });

  // Search helpers: karaoke's words to add to the search, then recent searches, as the kit's
  // chips (as its filter rows have). They wrap onto a second line rather than squeeze together.
  panel.searchToolsRow = await row(panel.mainView, { flexWrap: 'wrap', overflow: 'hidden' });
  // The space's owner picks them with karaoke-search-options (see core.js parseParams).
  if (panel.karaoke) {
    const options = Array.isArray(panel.core.karaokeSearchOptions)
      ? panel.core.karaokeSearchOptions
      : ['karaoke', 'lyrics', 'zoom karaoke', 'edkara', 'silence'];
    panel.searchOptionChips = options.map(option => kitChip(panel, panel.searchToolsRow!, option, () => searchOption(panel, option), 'add', 'add'));
  }
  panel.recentLabel = await label(panel, panel.searchToolsRow, 'Recent:', {
    fontSize: '18px',
    color: '#bbbbbb',
    marginLeft: '8px',
    marginRight: '2px',
    flexShrink: 0
  });
  panel.recentBtns = [];
  for (let k = 0; k < 5; k++) {
    const idx = k;
    const chip = kitChip(
      panel,
      panel.searchToolsRow,
      '',
      () => {
        const q = panel.recentSearches[idx];
        if (!q) return;
        setSearchText(panel, q);
        doSearch(panel);
      },
      'filter',
      'schedule'
    );
    chip.SetStyles({ maxWidth: '200px', overflow: 'hidden' });
    panel.recentBtns.push(chip);
  }
  panel.clearRecentBtn = kitChip(panel, panel.searchToolsRow, 'Clear', () => clearRecent(panel), 'danger', 'close');
  // Takes the results away, back to the page as it was before a search (for this viewer only).
  panel.clearResultsBtn = kitChip(panel, panel.searchToolsRow, 'Clear Results', () => clearResults(panel), 'danger', 'close');
  // A little room between the two lines when they wrap.
  for (const chip of [...panel.recentBtns, panel.clearRecentBtn, panel.clearResultsBtn]) {
    chip.SetStyles({ marginTop: '2px', marginBottom: '2px' });
  }

  // List rows: a fixed pool in the kit's scroll view (with its thin scrollbar), re-filled as the
  // list or its window changes.
  const made = await kitScrollColumn(panel, panel.mainView, { marginTop: '6px' });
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
  panel.emptyLabel = panel.ui.CreateKitEmptyState(list);
  panel.emptyLabel.fvpTextProp = 'message';
  panel.emptyLabel.SetStyles({ flexShrink: 0, marginTop: '12px' });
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

  // ---- Lyrics view: the lyrics that fit the playing song, filled when it's first opened (see lyrics-list.ts).
  panel.lyricsView = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    overflow: 'hidden',
    marginTop: '6px'
  });

  // ---- Info view: how to use it, what the symbols mean, who controls the player, and where to
  // get it for a world. It scrolls.
  panel.infoView = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    overflow: 'hidden',
    marginTop: '6px'
  });
  const infoCol = await scrollColumn(panel, panel.infoView);
  const infoBox = async () => kitSurface(panel, infoCol);
  const colText = (parent: PanelElement, text: string, styles?: BSStyleMap) =>
    label(panel, parent, text, Object.assign({ fontSize: '21px', whiteSpace: 'normal', marginTop: '6px' }, styles || {}));
  const heading = (parent: PanelElement, text: string) => kitHeading(panel, parent, text);
  // Tips on the left, each a button and what it's for; the setup guide's QR code on the right.
  panel.infoIntroBox = await infoBox();
  const infoCols = await row(panel.infoIntroBox as PanelElement, { alignItems: 'flex-start' });
  const howCol = await div(panel, infoCols, { display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, marginRight: '24px' });
  await heading(howCol, 'How to use it');
  const hand = 'Your hand controls: move them in More (the gear at the top). The ✕ button folds them away to one button.';
  const tips: Array<[string, string]> = panel.karaoke
    ? [
        ['+ Search Songs', 'Find a song, or paste a video link. + karaoke and + lyrics help find versions with words on screen.'],
        ['▶ Preview', 'Plays the song on the screen just for you, so you can check it has lyrics before adding it.'],
        ['♪ Sing It', 'Puts you in the singer queue with that song. You can be in the queue once.'],
        ['▶ Sing', 'When it is your turn and no song is playing, press it on your name to start.'],
        ['☎ Phone', 'Shows a code. Send a link from your phone into your search, no typing in VR.'],
        ['♛ Host', 'Runs the karaoke. Press the host name at the top to see who can start songs, or to take over.'],
        ['☚ Hand', hand]
      ]
    : [
        // Whole sentences, each its own key, so each is translated as one.
        [
          '+ Search & Add',
          'Search YouTube, or press the button beside the box to pick another site. Or paste a link.'
        ],
        [
          'Browse',
          'Opens the picked site beside the panel. Open a video or a song there, or play a station, and it offers to add it.'
        ],
        ['☎ Phone', 'Shows a code. Send a link from your phone into your search, no typing in VR.'],
        ['☰ Lists', 'Saved playlists for this room. + All puts a whole list on the end.'],
        ['♛ Host', 'Runs the player for everyone. Press the host name at the top to see who else can control it, or to take over.'],
        ['☚ Hand', hand]
      ];
  // Each name has the icon its button shows, as the button shows it. Search and Lists are tabs,
  // which have no icon, so they are just their tab's name.
  const TABS: Record<string, string> = { '+ Search Songs': 'Search Songs', '+ Search & Add': 'Search', '☰ Lists': 'Lists' };
  // The host is the padlock at the top (the crown is Take Over, in More).
  const TIP_ICONS: Record<string, string> = { '♪ Sing It': '@mic', '♛ Host': '@lock', Browse: '@fvp:web' };
  for (const [name, text] of tips) {
    const tip = await row(howCol, { alignItems: 'flex-start', marginTop: '8px' });
    const nameBox = await row(tip, { width: '190px', flexShrink: 0, alignItems: 'center' });
    const tabName = TABS[name];
    if (!tabName) await kitIcons(panel, nameBox, TIP_ICONS[name] || name.split(' ')[0]);
    const word = tabName || name.replace(/^[^\p{L}\p{N}]+\s/u, '');
    await label(panel, nameBox, word, {
      fontSize: '21px',
      fontWeight: 'bold',
      color: '#80deea',
      marginLeft: tabName ? '0px' : '6px',
      flexShrink: 1,
      whiteSpace: 'normal'
    });
    await label(panel, tip, text, { fontSize: '21px', whiteSpace: 'normal', flexGrow: 1, flexShrink: 1 });
  }
  const guideCol = await div(panel, infoCols, { display: 'flex', flexDirection: 'column', alignItems: 'center', width: '320px', flexShrink: 0 });
  await colText(guideCol, 'Want this player in your own world?', { fontSize: '24px', fontWeight: 'bold', textAlign: 'center', marginTop: '0px' });
  // A white square; its dark boxes are added the first time Info opens (see showQr).
  const qrSize = (SETUP_GUIDE_QR.length + 2 * QR_MARGIN) * QR_MODULE_PX;
  panel.qrEl = await div(panel, guideCol, { width: `${qrSize}px`, height: `${qrSize}px`, flexShrink: 0, backgroundColor: '#ffffff', marginTop: '10px' });
  await colText(guideCol, 'Scan with your phone for the setup guide, or go to', {
    fontSize: '19px',
    textAlign: 'center',
    color: '#bbbbbb',
    marginTop: '8px'
  });
  await link(panel, guideCol, SETUP_GUIDE_URL.replace(/^https:\/\//, ''), SETUP_GUIDE_URL, {
    fontSize: '30px',
    fontWeight: 'bold',
    color: '#80deea',
    marginTop: '2px'
  });
  await colText(
    guideCol,
    'Move this panel by clicking the bar under it, then clicking again to put it down, or by grabbing the ball under the bar. Scroll down for more.',
    { fontSize: '19px', color: '#999999', marginTop: '16px', textAlign: 'center' }
  );
  await colText(guideCol, 'Made by FireRat', { fontSize: '19px', color: '#999999', marginTop: '8px', textAlign: 'center' });
  panel.donateBtn = await button(panel, guideCol, '♥ Donate', () => { toggleDonate(panel); }, {
    kitVariant: 'primary',
    backgroundColor: '#ff7a1a',
    marginTop: '8px',
    alignSelf: 'center'
  });
  panel.infoVersionLabel = await colText(guideCol, '', { fontSize: '17px', color: '#888888', marginTop: '4px', textAlign: 'center' });

  // What each symbol means, two to a line.
  const legendBox = (panel.infoLegendBox = await infoBox());
  await heading(legendBox as PanelElement, 'What the buttons mean');
  const legend: Array<[string, string]> = [
    ['|◀', panel.karaoke ? 'Start the song again (host or singer)' : 'Previous video (host)'],
    panel.karaoke ? ['■', 'Stop the song (host or singer)'] : ['▶|', 'Next video (host)'],
    ['❚❚ ▶', 'Pause and play, for everyone (host)'],
    ['◀◀ ▶▶', panel.karaoke ? 'Nudge your screen a little, to match the singer' : 'Skip back or forward, for you (the host: everyone)'],
    ['↻', 'Reload the video, for you only, if it froze'],
    ['Go Live', 'A live video: everyone to where it is live now (host)'],
    panel.karaoke
      ? ['♪', 'Sing: join the queue, or start your song']
      : ['▲ ▼', 'Vote a video up or down, when voting is on. Then the most votes play first, and a video leaves the playlist once it has played.'],
    ['@fvp:volume-down @volume-up', 'Your volume (only what you hear)'],
    ['@volume-off', 'Mute or unmute, for you'],
    ['⬆ ⬇', 'Move up or down the list'],
    ['✕', 'Remove, close, or turn off'],
    ['+', 'Add'],
    ['✓', 'On, or approve'],
    ['@lock', 'The host, who runs the player'],
    ['@settings', 'More: settings and host controls']
  ];
  let legendRow: PanelElement | null = null;
  for (let k = 0; k < legend.length; k++) {
    if (k % 2 === 0) legendRow = await row(legendBox as PanelElement, { marginTop: '6px', alignItems: 'center' });
    const [icon, text] = legend[k];
    const chip = await div(panel, legendRow!, {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      width: '96px',
      height: '44px',
      backgroundColor: 'rgba(0, 0, 0, 0)',
      borderRadius: '22px',
      // Outlined, as the buttons are.
      borderWidth: '2px',
      borderColor: 'rgb(120, 124, 138)'
    });
    chip.fvpNoTheme = true; // on the dark card in either theme
    await kitIcons(panel, chip, icon);
    await label(panel, legendRow!, text, {
      fontSize: '20px',
      whiteSpace: 'normal',
      width: '390px',
      flexShrink: 1,
      marginLeft: '12px',
      marginRight: '12px'
    });
  }

  // Who controls the player: the three choices in ☰ (see controlLevel).
  const controlBox = await infoBox();
  await heading(controlBox as PanelElement, 'Who controls the player');
  await colText(controlBox as PanelElement, 'The host picks one of these in More (the gear at the top). The padlock at the top shows which is on.', {
    color: '#bbbbbb'
  });
  panel.infoLevelChips = {};
  for (const [level, isOpen, color, name] of controlLevels(panel)) {
    const line = await row(controlBox as PanelElement, { marginTop: '8px', alignItems: 'center' });
    const chip = await div(panel, line, {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      width: '300px',
      height: '48px',
      backgroundColor: color,
      borderRadius: '24px',
      paddingLeft: '14px'
    });
    chip.fvpNoTheme = true; // white on its colour in either theme
    panel.infoLevelChips[level] = chip;
    await lockIcon(panel, chip, isOpen);
    await label(panel, chip, name, { fontSize: '21px', marginLeft: '10px' });
    await label(panel, line, controlText(panel, level), {
      fontSize: '20px',
      whiteSpace: 'normal',
      flexGrow: 1,
      flexShrink: 1,
      marginLeft: '12px'
    });
  }
  await colText(
    controlBox as PanelElement,
    'When the host leaves the space, Take Over turns on after 42 seconds, so the player is never stuck. A space admin can become the host at any time: press the host button at the top, then Admin Take Over.',
    { color: '#bbbbbb', fontSize: '19px' }
  );

  // The player's log (core.js FireLog), for viewers without the developer tools: its last lines,
  // and Share Log, which keeps it on the server at a short address to send to whoever helps.
  const logBox = await infoBox();
  await heading(logBox as PanelElement, 'What the player is doing');
  await colText(
    logBox as PanelElement,
    'The last things the player did, newest at the top. If something goes wrong, press Share Log and send the address it shows to whoever is helping you.',
    { color: '#bbbbbb', fontSize: '19px' }
  );
  const logButtons = await row(logBox as PanelElement, { marginTop: '8px', alignItems: 'center' });
  await button(panel, logButtons, '↻ Refresh', () => showLog(panel));
  panel.shareLogBtn = await button(panel, logButtons, 'Share Log', () => { shareLog(panel); }, { kitVariant: 'primary', marginLeft: '8px' });
  panel.logOpenBtn = await button(
    panel,
    logButtons,
    'Open',
    () => {
      if (panel.logUrl) openLink(panel, panel.logUrl);
    },
    { marginLeft: '8px', display: 'none' }
  );
  panel.logLinkLabel = await label(panel, logButtons, '', {
    fontSize: '22px',
    color: '#80deea',
    marginLeft: '12px',
    flexGrow: 1,
    flexShrink: 1,
    whiteSpace: 'normal'
  });
  // In a box of its own that scrolls, so the page ends just under it: scrolling the page can't
  // carry Share Log out of sight above a long log.
  const logScroll = await kitScrollColumn(panel, logBox, { flexGrow: 0, flexBasis: 'auto', height: '300px', marginTop: '10px' });
  panel.logLabel = await colText(logScroll.col, '', { fontSize: '16px', color: '#cccccc', marginTop: '0px' });
  // Not on a panel destroyed while this was being built: destroy has already run, so nothing
  // would stop the listener.
  checkAlive(panel);
  if (typeof FireLog !== 'undefined') panel.stopLogListen = FireLog.listen(() => showLogSoon(panel));

  await buildKitMore(panel, rootEl, row);

  // Footer
  const footer = await row(rootEl, { marginTop: '4px' });
  panel.statusLabel = await label(panel, footer, '', {
    fontSize: '20px',
    color: '#ffcc66',
    flexGrow: 1,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });

  checkAlive(panel);
  try {
    await buildDragBar(panel);
  } catch (e) {
    if (panel.destroyed) throw e;
    console.warn('[PlaylistPanel] Could not make the drag bar:', e);
  }
  checkAlive(panel);
  try {
    await addGrabHandle(panel);
  } catch (e) {
    if (panel.destroyed) throw e;
    console.warn('[PlaylistPanel] Could not make the panel grabbable, so it stays where it opens:', e);
    panel.body = null;
  }
  checkAlive(panel);
  panel.built = true;
  if (!panel.visible) showContents(panel, false); // until it's opened
  panel.render();
  console.log('[PlaylistPanel] Ready.');
  growRows(panel);
  warnMixedFiles(panel);
}

// Page buttons beside the tabs: first, back, forward, last. They move the window of rows (see
// LIST_WINDOW), and Now goes back to the playing video.
export async function buildPageNav(panel: PanelState, parent: PanelElement): Promise<void> {
  const pageBtn = { marginLeft: '2px', marginRight: '2px', round: true, kitSize: 'md', kitVariant: 'outline' };
  panel.nowBtn = panel.karaoke
    ? null
    : await button(
        panel,
        parent,
        '◉ Now',
        () => showCurrent(panel),
        Object.assign({}, pageBtn, { round: false, kitVariant: 'secondary', kitIconSize: 'md', marginRight: '6px' })
      );
  panel.firstPageBtn = await button(panel, parent, '⇤', () => changePage(panel, -Infinity), pageBtn);
  panel.prevPageBtn = await button(panel, parent, '‹', () => changePage(panel, -1), pageBtn);
  panel.pageLabel = await label(panel, parent, '1 / 1', { fontSize: '19px', width: '104px', textAlign: 'center', flexShrink: 0 });
  panel.nextPageBtn = await button(panel, parent, '›', () => changePage(panel, 1), pageBtn);
  panel.lastPageBtn = await button(panel, parent, '⇥', () => changePage(panel, Infinity), pageBtn);
}

// The More view, as the kit's Settings page: cards with a section heading, and option
// rows with a switch or a dropdown, or buttons where there's something to do rather than set.
export async function buildKitMore(panel: PanelState, rootEl: PanelElement, row: RowBuilder): Promise<void> {
  panel.moreView = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    overflow: 'hidden',
    marginTop: '6px'
  });
  const col = await scrollColumn(panel, panel.moreView);
  const buttons = (parent: PanelElement) => row(parent, { flexWrap: 'wrap', marginTop: '6px' });
  const note = (parent: PanelElement, text: string) =>
    label(panel, parent, text, { fontSize: '16px', color: '#999999', marginTop: '6px', whiteSpace: 'normal' });
  const optionRow = (option: PanelElement, styles?: BSStyleMap) =>
    row(option, Object.assign({ justifyContent: 'flex-end', flexGrow: 1 }, styles || {}));

  // Who controls the player: one choice of three (see controlLevel).
  const control = (panel.controlSection = kitSurface(panel, col));
  kitHeading(panel, control, 'Who controls the player');
  const hostLine = await row(control as PanelElement, { marginTop: '2px' });
  panel.controlHostLabel = await label(panel, hostLine, '', { fontSize: '20px', color: '#ffd54f', marginRight: '12px', flexShrink: 1 });
  panel.takeOverBtn = await button(
    panel,
    hostLine,
    '♛ Take Over',
    () => {
      if (panel.core.player && !isHost(panel)) send(panel, Commands.TAKE_OVER);
    },
    { backgroundColor: '#2e7d32' }
  );
  panel.adminTakeOverBtn = await button(panel, hostLine, '♛ Admin Take Over', () => adminTakeOver(panel));
  const choices = await row(control as PanelElement, { marginTop: '8px', alignItems: 'stretch' });
  panel.controlCards = {};
  for (const [level, isOpen, color, name] of controlLevels(panel)) {
    const card = await button(panel, choices, '', () => setControl(panel, level as ControlLevel), {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: '0px',
      minWidth: '0px',
      paddingTop: '10px',
      paddingBottom: '10px',
      paddingLeft: '12px',
      paddingRight: '12px',
      marginLeft: '3px',
      marginRight: '3px',
      borderWidth: '3px',
      borderColor: 'rgba(0,0,0,0)',
      borderRadius: '16px',
      plain: true
    });
    const top = await row(card, { alignSelf: 'stretch' });
    await lockIcon(panel, top, isOpen, 'md');
    // One line: a longer name in another language is cut rather than wrapped.
    await label(panel, top, name, {
      fontSize: '18px',
      fontWeight: 'bold',
      marginLeft: '8px',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      flexShrink: 1,
      minWidth: '0px'
    });
    await label(panel, card, controlText(panel, level), {
      fontSize: '17px',
      whiteSpace: 'normal',
      marginTop: '6px',
      color: '#eeeeee',
      textAlign: 'left'
    });
    panel.controlCards[level] = { card, color };
  }
  panel.controlNote = await note(control as PanelElement, '');

  // Host controls (the host only).
  panel.hostSection = kitSurface(panel, col);
  kitHeading(panel, panel.hostSection, 'Host controls');
  if (panel.karaoke) {
    const o = kitOption(panel, panel.hostSection, 'Auto Advance', 'When a song ends, the next singer starts by themselves.');
    panel.autoAdvanceBtn = kitToggle(panel, o, () => sendToggle(panel, panel.autoAdvanceBtn, Commands.TOGGLE_AUTO_ADVANCE, 'autoAdvance'));
  } else {
    const o = kitOption(
      panel,
      panel.hostSection,
      'Voting',
      'Everyone votes videos up or down, the most votes play first, and a video leaves the playlist once it has played'
    );
    panel.votingBtn = kitToggle(panel, o, () => sendToggle(panel, panel.votingBtn, Commands.TOGGLE_VOTE, 'canVote'));
  }
  // Seek: moves everyone. A live video's time is how far back from the live point (see doSeek).
  panel.seekLabel = kitOption(panel, panel.hostSection, 'Go to (everyone):');
  const seekRow = await optionRow(panel.seekLabel);
  panel.seekField = await textField(panel, seekRow, 'e.g. 95 or 1:35', v => {
    panel.seekQuery = v;
  }, () => doSeek(panel));
  panel.seekField.SetStyles({ flexGrow: 1, flexBasis: '120px', width: '120px' });
  await button(panel, seekRow, '▶ Go', () => doSeek(panel), { backgroundColor: '#1565c0' });
  await button(panel, seekRow, '◀◀ 30s', () => seekBy(panel, -30));
  await button(panel, seekRow, '30s ▶▶', () => seekBy(panel, 30));
  if (!panel.karaoke) {
    const hostRow = await buttons(panel.hostSection as PanelElement);
    panel.clearBtn = await button(panel, hostRow, '✕ Clear Playlist', () => { send(panel, Commands.CLEAR_PLAYLIST); }, { backgroundColor: '#c62828' });
    panel.shuffleBtn = await button(
      panel,
      hostRow,
      '⇄ Shuffle Playlist',
      () => {
        if (!send(panel, Commands.SHUFFLE_PLAYLIST)) panel.setStatus('Not connected to the server. Reconnecting...', 4000);
      },
      { backgroundColor: '#1565c0' }
    );
    panel.loadDefaultBtn = await button(
      panel,
      hostRow,
      '↻ Load Default Playlist',
      () => {
        send(panel, Commands.FROM_PLAYLIST, { id: panel.core.params.playlist, shouldClear: true, fromPlaylist: true });
        panel.setStatus('Loading playlist...');
      },
      { backgroundColor: '#2e7d32' }
    );
  }

  // The playing song's lyrics, for everyone: its singer's in karaoke, otherwise the host's. The
  // singer has the small steps under the playback buttons too (see lyricsBar).
  panel.lyricsSection = kitSurface(panel, col);
  kitHeading(panel, panel.lyricsSection, 'Lyrics (everyone)');
  await note(panel.lyricsSection as PanelElement, "If the words come too early or too late, or they're another song's.");
  panel.lyricsShiftLabel = await label(panel, panel.lyricsSection as PanelElement, '', { fontSize: '20px', marginTop: '6px' });
  const lyricsRow = await buttons(panel.lyricsSection as PanelElement);
  await button(panel, lyricsRow, 'Sooner 2s', () => setLyrics(panel, { shift: -2 }));
  await button(panel, lyricsRow, 'Sooner 0.25s', () => setLyrics(panel, { shift: -0.25 }));
  await button(panel, lyricsRow, 'Later 0.25s', () => setLyrics(panel, { shift: 0.25 }));
  await button(panel, lyricsRow, 'Later 2s', () => setLyrics(panel, { shift: 2 }));
  await button(panel, lyricsRow, 'Other lyrics', () => setLyrics(panel, { next: true }), { backgroundColor: '#1565c0' });
  await button(panel, lyricsRow, 'Pick lyrics', () => { openLyricsList(panel).catch(e => console.warn('[PlaylistPanel] Could not open the list of lyrics:', e)); }, { backgroundColor: '#1565c0' });
  await button(panel, lyricsRow, 'Reset', () => setLyrics(panel, { reset: true }));

  // Just for you
  const mine = kitSurface(panel, col);
  kitHeading(panel, mine, "Just for you (nobody else's player changes)");
  const mineRow = await buttons(mine as PanelElement);
  await button(panel, mineRow, '↻ Reload Video', () => panel.core.reloadScreen());
  await button(panel, mineRow, '◀◀', () => { sendMine(panel, Commands.LOCAL_SKIP_BACK, Commands.SKIP_BACK); });
  await button(panel, mineRow, '▶▶', () => { sendMine(panel, Commands.LOCAL_SKIP_FORWARD, Commands.SKIP_FORWARD); });
  await button(panel, mineRow, '↻ Refresh List', () => refresh(panel, true));
  panel.autoSyncBtn = kitToggle(panel, kitOption(panel, mine, 'Auto Sync', "Keeps your screen at the room's time."), v => {
    panel.autoSync = v;
    panel.core.autoSync = v; // kept for a video file, which plays without the screen page
    sendMine(panel, Commands.AUTO_SYNC, Commands.AUTO_SYNC, v);
    panel.render();
  });
  panel.captionsBtn = kitToggle(panel, kitOption(panel, mine, 'CC', 'Captions on your screen'), v => {
    panel.core.setCaptions(v);
    panel.render();
  });
  panel.lyricsDropdown = kitDropdown(
    panel,
    kitOption(panel, mine, 'Lyrics', "The song's words on your screen, from LRCLIB"),
    [['auto', 'Karaoke only'], ['on', 'On'], ['off', 'Off']],
    k => {
      if (panel.core.setLyrics) panel.core.setLyrics(k as LyricsMode);
      panel.render();
    },
    { width: '300px' }
  );
  // A YouTube video on the world's video player: which of its sounds (a dubbed video has one for
  // each language) and which captions this viewer gets. Shown only when there's a choice.
  panel.ytAudioOption = kitOption(panel, mine, 'Audio track', 'The language you hear this video in');
  // A pick for the video the dropdown was filled for, not one that has come since.
  const sameVideo = (): boolean => panel.ytChoicesFor === ytVideoNow(panel);
  panel.ytAudioDropdown = kitDropdown(
    panel,
    panel.ytAudioOption,
    [],
    k => {
      if (sameVideo()) panel.core.setYouTubeAudio(k);
      panel.render();
    },
    { width: '300px' }
  );
  panel.ytCaptionOption = kitOption(panel, mine, 'Subtitles', 'The language of the captions on your screen');
  panel.ytCaptionDropdown = kitDropdown(
    panel,
    panel.ytCaptionOption,
    [],
    k => {
      if (sameVideo()) {
        if (k === 'retry') {
          const yt = youtubeTracks(panel);
          if (yt) panel.core.setYouTubeCaptions(yt.caption, true);
        } else {
          panel.core.setYouTubeCaptions(k);
        }
      }
      panel.render();
    },
    { width: '300px' }
  );
  const res = kitOption(panel, mine, 'Resolution', "Your screen's sharpness (resolution)");
  panel.resolutionDropdown = kitDropdown(
    panel,
    res,
    [],
    k => {
      panel.core.setScreenResolution(k === 'default' ? null : Number(k));
      panel.render();
    },
    { width: '300px' }
  );
  const sound = kitOption(panel, mine, 'Sound', 'Your sound: all round you (2D) or from the screen (3D)');
  panel.audioDropdown = kitDropdown(
    panel,
    sound,
    [['3d', '3D'], ['2d', '2D']],
    k => {
      panel.core.setAudioMode(k);
      panel.render();
    },
    { width: '300px' }
  );
  panel.fadeToggle = kitToggle(panel, kitOption(panel, mine, 'Fade', 'Your sound gets quieter as you walk away, or not'), v => {
    panel.core.setFade(v ? 'on' : 'off');
    panel.render();
  });
  if (panel.core.params['hand-controls'] === 'true') {
    const handOption = kitOption(panel, mine, 'Hand', 'Your hand controls');
    panel.handBtn = await button(panel, await optionRow(handOption), '☚', () => {
      Promise.resolve(panel.core.nextHandPlace())
        .then(() => panel.render())
        .catch(() => {});
    });
  }

  // Look & language: this viewer's panel only.
  const look = kitSurface(panel, col);
  kitHeading(panel, look, 'Look & language');
  if (panel.i18n) {
    panel.languageDropdown = kitDropdown(
      panel,
      kitOption(panel, look, 'Language'),
      FVP_LANGUAGES.map(([k, name]) => [k, name, true] as DropdownChoice),
      k => { setLanguage(panel, k); },
      { width: '300px' }
    );
  }
  panel.themeDropdown = kitDropdown(panel, kitOption(panel, look, 'Theme'), [], k => setTheme(panel, k), { width: '300px' });
  panel.accentDropdown = kitDropdown(panel, kitOption(panel, look, 'Accent'), [], k => setAccent(panel, k), { width: '300px' });
  fillLookChoices(panel);

  // Add by link (in karaoke mode, pasting a link into Search does this)
  if (!panel.karaoke) {
    const linkCard = kitSurface(panel, col);
    kitHeading(panel, linkCard, 'Add by link');
    const linkRow = await row(linkCard as PanelElement, { marginTop: '4px' });
    panel.linkField = await textField(
      panel,
      linkRow,
      'Video link, YouTube playlist, or list of links (.txt, .m3u, Google Doc, Drive folder)',
      v => {
        panel.linkQuery = v;
      },
      () => addLink(panel)
    );
    await button(panel, linkRow, '+ Add', () => addLink(panel), { backgroundColor: '#2e7d32' });
  }

  // Mode: switches everyone (see Core.switchMode). Shown to everyone; the server refuses anyone
  // who isn't a space admin.
  panel.adminSection = kitSurface(panel, col);
  kitHeading(panel, panel.adminSection, 'Space admins only');
  const adminRow = await row(panel.adminSection as PanelElement, { flexWrap: 'wrap' });
  panel.modeLabel = await label(panel, adminRow, '', { fontSize: '18px', marginRight: '12px' });
  panel.modeSwitchBtn = await button(panel, adminRow, '', () => switchMode(panel));
  panel.modeDefaultBtn = await button(panel, adminRow, 'Use Snippet Default', () => useDefaultMode(panel));
  await note(
    panel.adminSection as PanelElement,
    'These only work for space admins (the world owner and community moderators). The mode switches everyone in the space. Admin Take Over is under Who controls the player, beside the host.'
  );
}

// One list row: the video's picture (16:9), its title with a line under it (who added it, and
// its length at that line's right end), the votes as a count pill and up to four buttons. Our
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
  const slot: RowSlot = { row: w, thumb, thumbIcon, title, sub, meta, votes, buttons: [], actions: [] };
  for (let b = 0; b < 4; b++) {
    const idx = b;
    const btn = await button(
      panel,
      w,
      '',
      () => {
        const fn = slot.actions[idx];
        if (fn) fn();
      },
      { kitSize: 'md', marginLeft: '3px', marginRight: '3px' }
    );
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

// The host can click the progress bar, or press on it and drag, to move everyone to that point.
// While dragging, the bar and time show where it will go; letting go (or leaving the bar) seeks.
export function addProgressSeek(panel: PanelState, el: PanelElement): void {
  if (typeof el.OnMouseDown !== 'function') return; // an SDK without mouse events
  const canSeek = (): boolean => {
    const p = panel.core.player;
    return !panel.core.blocked && isHost(panel) && !!p && !!p.playlist && p.playlist.length > 0 && trackLength(panel) > 0;
  };
  // The song the drag began on: if another starts meanwhile, the drag is dropped, as its time
  // was for the old song. The play count catches the same song starting again (a restart, a
  // one-song playlist looping, the next singer picking the same song).
  const song = (): string | null => {
    const p = panel.core.player;
    const v = p && p.playlist && typeof p.currentTrack === 'number' ? p.playlist[p.currentTrack] : undefined;
    return v ? `${panel.trackPlays || 0}|${p!.currentTrack}|${v.link}` : null;
  };
  const stillOn = (): boolean => canSeek() && song() === panel.dragSong;
  const cancel = (): void => {
    panel.dragSeek = null;
    updateTime(panel);
  };
  // A live video's bar is its last 12 hours (or less), up to the live point (see core.liveRange).
  const at = (e?: BSUIMouseEvent): number => {
    const x = e && Number.isFinite(e.clientX) ? (e.clientX as number) : 0;
    const f = Math.min(1, Math.max(0, x / progressWidth(panel)));
    const range = liveRange(panel);
    if (range) return range.start + f * (range.end - range.start);
    const d = trackLength(panel);
    return Math.min(f * d, Math.max(0, d - 1)); // the very end would end the song
  };
  const show = (t: number): void => {
    const range = liveRange(panel);
    if (range) {
      setTimeText(panel, panel.core.liveTimeText(t, range, s => timeCode(s)));
      panel.setStyle(panel.progInner, 'width', `${livePercent(t, range)}%`);
      return;
    }
    const d = trackLength(panel);
    setTimeText(panel, `${timeCode(t)} / ${timeCode(d)}`);
    panel.setStyle(panel.progInner, 'width', `${Math.round((t / d) * 200) / 2}%`);
  };
  const finish = (): void => {
    if (panel.dragSeek == null) return;
    const t = panel.dragSeek;
    if (!stillOn()) {
      cancel();
      return;
    }
    panel.dragSeek = null;
    const range = liveRange(panel);
    if (range && panel.core.atLivePoint(t, range)) {
      goLive(panel);
      return;
    } // its end: the live point as it is then
    send(panel, Commands.SET_TIME, t);
    panel.setStatus(range ? `Going to ${timeCode(range.end - t)} before live` : `Seeking to ${timeCode(t)}`);
  };
  el.OnMouseDown(e => {
    if (e && e.button) return; // the main button / trigger only
    if (!canSeek()) {
      if (!panel.core.blocked && !isHost(panel)) panel.setStatus('Only the host can seek.');
      return;
    }
    panel.dragSong = song();
    panel.dragSeek = at(e);
    show(panel.dragSeek);
  });
  if (el.OnMouseMove) {
    el.OnMouseMove(e => {
      if (panel.dragSeek == null) return;
      if (!stillOn()) {
        cancel();
        return;
      }
      panel.dragSeek = at(e);
      show(panel.dragSeek);
    });
  }
  if (el.OnMouseUp) {
    el.OnMouseUp(e => {
      if (panel.dragSeek != null && stillOn()) panel.dragSeek = at(e);
      finish();
    });
  }
  if (el.OnMouseLeave) {
    el.OnMouseLeave(() => finish());
  }
}

// Stops a build that is still running when the panel is destroyed.
export function checkAlive(panel: PanelState): void {
  if (panel.destroyed) throw new Error('Panel destroyed during build');
}

// Removes the panel from the world and stops its timers and message listener.
// Safe to call while the panel is still building: the Unity objects are removed once it stops.
export function destroy(panel: PanelState): void {
  if (panel.destroyed) return;
  panel.destroyed = true;
  if (panel.i18n) panel.i18n.cancel(); // a language still loading doesn't change it after this
  panel.built = false;
  panel.visible = false;
  if (panel.core && panel.core.previewVideo && typeof panel.core.stopPreview === 'function') panel.core.stopPreview();
  const timers = [
    panel.tickTimer,
    panel.renderTimer,
    panel.statusTimer,
    panel.searchTimer,
    panel.scrollTimer,
    panel.listExpiryTimer,
    panel.radioCheckTimer,
    panel.nudgeTimer
  ];
  timers.forEach(t => {
    if (t != null) {
      clearTimeout(t);
      clearInterval(t);
    }
  });
  panel.tickTimer =
    panel.renderTimer =
    panel.statusTimer =
    panel.searchTimer =
    panel.scrollTimer =
    panel.listExpiryTimer =
    panel.radioCheckTimer =
    panel.nudgeTimer =
      null;
  (panel.thumbTimers || []).forEach(t => clearTimeout(t));
  panel.thumbTimers = [];
  if (typeof panel.core.removeMessageListener === 'function') panel.core.removeMessageListener(panel.onMessageFn);
  if (panel.speechTimer) clearTimeout(panel.speechTimer);
  if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
  if (panel.siteBrowser) {
    panel.siteBrowser.destroy();
    panel.siteBrowser = null;
  }
  closeDonate(panel);
  if (panel.stopLogListen) {
    panel.stopLogListen();
    panel.stopLogListen = null;
  }
  // The drag's own objects aren't under the root: the screen for desktop and the hand markers.
  endPanelDrag(panel);
  for (const go of [panel.catchPlane, ...(panel.handMarkers || [])]) {
    try {
      if (go && typeof go.Destroy === 'function') go.Destroy();
    } catch (e) {}
  }
  panel.catchPlane = null;
  panel.handMarkers = [];
  panel.handPoses = {};
  panel.handGen = (panel.handGen || 0) + 1;
  if (panel.handRejoinTimer) clearTimeout(panel.handRejoinTimer);
  {
    const scene = panel.core.banterScene && panel.core.banterScene();
    try {
      if (scene && typeof scene.Off === 'function' && panel.onHandUserLeft) {
        scene.Off('user-left', panel.onHandUserLeft);
        if (panel.onHandUserJoined) scene.Off('user-joined', panel.onHandUserJoined);
      }
    } catch (e) {}
    panel.onHandUserLeft = panel.onHandUserJoined = null;
    try {
      if (scene && typeof scene.Off === 'function' && panel.onButtonPressed) {
        scene.Off('button-pressed', panel.onButtonPressed);
        if (panel.onButtonReleased) scene.Off('button-released', panel.onButtonReleased);
      }
    } catch (e) {}
    panel.onButtonPressed = panel.onButtonReleased = null;
  }
  if (panel.logTimer) clearTimeout(panel.logTimer);
  if (panel.onTranscription) {
    const scene = panel.core.banterScene();
    try {
      if (scene && typeof scene.Off === 'function') scene.Off('transcription', panel.onTranscription);
    } catch (e) {}
  }
  const removeObjects = (): void => {
    try {
      if (panel.root && typeof panel.root.Destroy === 'function') panel.root.Destroy();
    } catch (e) {
      console.warn('[PlaylistPanel] Could not remove the panel objects:', e);
    }
    panel.root = panel.mover = panel.panelObj = panel.ui = panel.body = null;
  };
  if (panel.buildPromise) panel.buildPromise.then(removeObjects, removeObjects);
  else removeObjects();
  console.log('[PlaylistPanel] Destroyed.');
}
