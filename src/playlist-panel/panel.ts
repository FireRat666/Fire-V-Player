// FirePlaylistPanel class facade: initializes typed PanelState and delegates prototype methods to focused modules.

import * as actions from './actions';
import * as browse from './browse';
import * as buildViews from './build-views';
import { ACCENTS, THEMES } from './constants';
import type { ThemeToken } from './constants';
import * as drag from './drag';
import * as elements from './elements';
import type {
  BSBrowserMessageEvent,
  BSGameObject,
  BSRigidbody,
  BSStyleMap,
  BSStyleValue,
  BSUIElementBase,
  BSUIKitCountPill,
  BSUIKitDropdown,
  BSUIKitIcon,
  BSUIKitScrollView,
  BSUIKitSlider,
  BSUIKitSpinner,
  BSUIKitSurface,
  BSUIKitTabs,
  BSUIKitTextField,
  BSUIKitToggle,
  BSUIMouseEvent,
  BSUIPanel,
  BSVector3,
  CoreInstance,
  DropdownChoice,
  FireSiteBrowserInstance,
  FvpI18nInstance,
  ListPreviewResultPayload,
  LiveRange,
  LyricsOption,
  PanelElement,
  PasteCodePayload,
  PasteReceivedPayload,
  PlayerStateData,
  PlayerUser,
  PoseSample,
  ProgressBarTarget,
  QuatInput,
  QuatTuple,
  SavedListItem,
  ServerMessage,
  SetStyleTarget,
  SetTextTarget,
  SingerItem,
  SiteBrowserMessage,
  Vec3Input,
  Vec3Tuple,
  VideoItem,
  WaitingVideoItem,
  YouTubeTracksInfo
} from './external';
import * as kit from './kit';
import type { KitButtonStyles } from './kit';
import * as language from './language';
import * as logsQr from './logs-qr';
import * as math from './math';
import * as messages from './messages';
import * as placement from './placement';
import * as rendering from './render';
import * as savedLists from './saved-lists';
import * as search from './search';
import type { SearchRequestData } from './search';
import * as sources from './sources';
import * as storage from './storage';
import * as themeMod from './theme';
import type {
  AccentName,
  BrowseOffer,
  BrowsePlace,
  ControlCardEntry,
  ControlLevel,
  DragState,
  ElementCacheEntry,
  FixedPlace,
  HomePlacement,
  IconPart,
  IntervalHandle,
  ListDataEntry,
  ListEntry,
  PanelState,
  PendingList,
  PendingReplacement,
  PendingSearchKey,
  PlacementId,
  PlaylistTabItem,
  Pose,
  QrBoxes,
  RowButtonDef,
  RowSlot,
  SearchCacheEntry,
  SearchSourceKey,
  TabId,
  ThemeName,
  TimerHandle,
  TriggerState,
  ViewId,
  WatchingMover,
  WorldPose
} from './types';

// In-world playlist panel, built with the SDK's UI system (Unity UI Toolkit underneath).
//
// This panel gives every user playback controls, the playlist and YouTube search inside the
// world. It shares the in-world script's websocket (core.ws); the server already sends that socket
// every playlist update, and replies to searches on the socket that asked.
//
// In karaoke mode (core.isKaraoke) the same panel is the Singers panel: the list is the singer
// queue, search results have "Sing It" to join the queue, and the host controls include Auto
// Advance instead of the playlist ones.
//
// Each user gets their own local panel. It sits beside the screen and is shown/hidden by the
// playlist button. It hides by moving out of view, because deactivating a UI Toolkit document
// can drop the elements created at runtime. The hand's Playlist button puts it in
// front of the player. Players move it by pressing on the bar under it and dragging it with the
// mouse or a controller's pointer (see startPanelDrag), or by grabbing the ball under the bar.
export class FirePlaylistPanel implements PanelState {
  core: CoreInstance;
  karaoke: boolean;
  W: number;
  H: number;
  tab: TabId;
  tabBeforeSearch?: TabId;
  view: ViewId;
  page: number;
  searchPage: number;
  listsPage: number;
  findOpen?: boolean;
  findQuery?: string;
  findPage?: number;
  savedLists: SavedListItem[] | null;
  extraLists: SavedListItem[];
  userListsKey: string;
  legacyListsKey: string | null;
  userLists: SavedListItem[];
  listData: Map<string, ListDataEntry>;
  listQueue: string[];
  listsOut: Map<string, number>;
  listsSocket: unknown;
  openListId: string | null;
  pendingList: PendingList | null;
  deviceLists?: Set<string>;
  listExpiryTimer?: TimerHandle | null;
  searchId: number;
  searchResults: VideoItem[];
  searchHidden: number;
  searchQuery: string;
  searchSource: SearchSourceKey;
  recentKey: string;
  recentSearches: string[];
  searchCacheKey: string;
  pendingSearchKey: PendingSearchKey | null;
  searchTimer: IntervalHandle | null;
  searchFound?: boolean;
  searchWhileClosed?: boolean;
  nudgeTimer?: IntervalHandle | null;
  visible: boolean;
  built: boolean;
  failed: boolean;
  destroyed?: boolean;
  buildPromise?: Promise<void>;
  growing?: boolean;
  refreshing?: boolean;
  clockSkew: number;
  autoSync: boolean;
  seekQuery: string;
  linkQuery: string;
  pendingReplacement: PendingReplacement | null;
  trackPlays?: number;
  dragSeek?: number | null;
  dragSong?: string | null;
  timeWidth?: number;
  waitingLinks?: Set<string | undefined>;
  ytChoicesFor?: string;
  theme: ThemeName;
  accent: AccentName;
  themedEls: Set<PanelElement>;
  textEls: Set<SetTextTarget>;
  kitButtons: Set<PanelElement>;
  kitFields?: BSUIKitTextField[];
  kitTabsChoices?: string | null;
  cache: Map<object, ElementCacheEntry>;
  iconParts: Map<PanelElement, IconPart>;
  i18n: FvpI18nInstance | null;
  onMessageFn: (msg: ServerMessage) => void;
  renderTimer: TimerHandle | null;
  tickTimer: IntervalHandle | null;
  statusTimer: TimerHandle | null;
  scrollTimer?: TimerHandle | null;
  /** The tip beside a button (see tips.ts), and the button it's for while the pointer is on it. */
  tipEl?: PanelElement;
  tipFor?: { el: PanelElement; say: () => string } | null;
  tipTimer?: TimerHandle | null;
  thumbTimers?: TimerHandle[];
  logTimer?: TimerHandle | null;
  radioCheckTimer?: TimerHandle | null;
  speechTimer?: TimerHandle | null;
  pasteCodeTimer?: TimerHandle | null;
  handRejoinTimer?: TimerHandle | null;
  panelWidthM?: number;
  handleDrop?: number;
  barY?: number;
  root?: BSGameObject | null;
  mover?: BSGameObject | null;
  panelObj?: BSGameObject | null;
  barObj?: BSGameObject | null;
  ui?: BSUIPanel | null;
  body?: BSRigidbody | null;
  home?: HomePlacement;
  places?: Record<string, FixedPlace>;
  moverHidden?: boolean;
  placement?: PlacementId;
  shownPos?: BSVector3;
  hiddenPos?: BSVector3;
  frontYaw?: number;
  placing?: number;
  placeGen?: number;
  held?: boolean;
  grabs?: number;
  moverCarried?: boolean;
  moverLocal?: Pose;
  rootLocal?: Pose;
  moverLocalTurn?: number;
  rootLocalTurn?: number;
  moverWorld?: WorldPose;
  watchedMover?: BSGameObject;
  watchingMover?: WatchingMover | null;
  dragGrip?: PanelElement;
  barHover?: boolean;
  vr?: boolean;
  panelDrag?: DragState | null;
  dragEndedAt?: number;
  dragWrites?: Promise<void>;
  catchPlane?: BSGameObject | null;
  catchMaking?: boolean;
  handGen?: number;
  handMarkers?: BSGameObject[];
  handSides?: Map<BSGameObject, 'left' | 'right'>;
  handsWatched?: Set<BSGameObject>;
  dragBar?: PanelElement | null;
  handPoses?: Partial<Record<'left' | 'right', Pose>>;
  onHandUserLeft?: ((e: never) => void) | null;
  onHandUserJoined?: ((e: never) => void) | null;
  onButtonPressed?: ((e: never) => void) | null;
  onButtonReleased?: ((e: never) => void) | null;
  loggedButton?: boolean;
  lastTrigger?: TriggerState;
  siteBrowser?: FireSiteBrowserInstance | null;
  browseOpening?: object | false;
  browseOffer?: BrowseOffer | null;
  browsePlaying?: SiteBrowserMessage | null;
  /** The link of the offer made by what plays there, and the last page it was on. */
  browsePlayingLink?: string;
  browsePage?: SiteBrowserMessage | null;
  browsePageOffers?: boolean;
  browseOfferHost?: boolean;
  browseActionN?: number;
  donateWindow?: BSGameObject | null;
  donateOpening?: object | false;
  speechListening?: boolean;
  speechId?: string | null;
  onTranscription?: ((e: never) => void) | null;
  pasteCode?: string | null;
  stopLogListen?: (() => void) | null;
  sharingLog?: boolean;
  logUrl?: string;
  qrBuilt?: boolean;
  themeRoot?: PanelElement;
  titleLabel?: PanelElement;
  versionLabel?: PanelElement;
  hostChip?: PanelElement;
  backBtn?: PanelElement;
  infoBtn?: PanelElement;
  moreBtn?: PanelElement;
  nowCard?: PanelElement;
  nowTitle?: PanelElement;
  nowSong?: PanelElement;
  timeLabel?: PanelElement;
  progHit?: PanelElement;
  progInner?: ProgressBarTarget;
  controlsRow?: PanelElement;
  prevTrackBtn?: PanelElement;
  restartBtn?: PanelElement;
  rewBtn?: PanelElement;
  pauseBtn?: PanelElement;
  ffBtn?: PanelElement;
  nextTrackBtn?: PanelElement;
  stopBtn?: PanelElement;
  goLiveBtn?: PanelElement;
  volLabel?: PanelElement;
  volSlider?: BSUIKitSlider | null;
  muteBtn?: PanelElement;
  updateRow?: PanelElement;
  updatePutOff?: string;
  /** Counts the changes to the previewed song's lyrics, so an answer from before the last one is told apart. */
  previewLyricsRev?: number;
  noticeRow?: PanelElement;
  noticeLabel?: PanelElement;
  replaceConfirmBtn?: PanelElement;
  previewRow?: PanelElement;
  previewLabel?: PanelElement;
  previewSingBtn?: PanelElement;
  lyricsBar?: PanelElement;
  lyricsBarLabel?: PanelElement;
  previewLyricsRow?: PanelElement;
  lyricsFeed?: import('../lyrics/feed').LyricsFeed;
  lyricsShiftLabel?: PanelElement;
  lyricsView?: PanelElement;
  lyricsListMade?: boolean;
  lyricsListCol?: PanelElement;
  lyricsListNote?: PanelElement;
  lyricsListFor?: string | null;
  lyricsListError?: string;
  lyricsListTimer?: ReturnType<typeof setTimeout>;
  lyricsOptions?: LyricsOption[] | null;
  lyricsRows?: Array<{ row?: PanelElement; name?: PanelElement; about?: PanelElement }>;
  listPromptRow?: PanelElement;
  listPromptLabel?: PanelElement;
  promptReplaceBtn?: PanelElement;
  promptAppendBtn?: PanelElement;
  promptShareBtn?: PanelElement;
  promptSaveBtn?: PanelElement;
  promptVideoBtn?: PanelElement;
  browseOfferRow?: PanelElement;
  browseOfferLabel?: PanelElement;
  browseNowBtn?: PanelElement;
  browseAddBtn?: PanelElement;
  browseEpisodesBtn?: PanelElement;
  mainView?: PanelElement;
  kitTabs?: BSUIKitTabs;
  nowBtn?: PanelElement | null;
  firstPageBtn?: PanelElement;
  prevPageBtn?: PanelElement;
  pageLabel?: PanelElement;
  nextPageBtn?: PanelElement;
  lastPageBtn?: PanelElement;
  searchNudgeRow?: PanelElement;
  searchNudgeBtn?: PanelElement;
  searchRow?: PanelElement;
  searchField?: BSUIKitTextField;
  sourceBtn?: PanelElement;
  sourceBtnIcon?: PanelElement;
  sourceBtnLabel?: PanelElement;
  sourceBtnArrow?: BSUIKitIcon;
  sourceGrid?: PanelElement;
  sourceGridMade?: boolean;
  sourceGridOpen?: boolean;
  sourceTiles?: Partial<Record<SearchSourceKey, PanelElement>>;
  browseBtn?: PanelElement;
  searchSpinner?: BSUIKitSpinner;
  searchGoBtn?: PanelElement;
  moveBrowseBtn?: PanelElement;
  speakBtn?: PanelElement;
  phoneCard?: PanelElement;
  phoneQrEl?: PanelElement;
  phoneQrBoxes?: QrBoxes;
  phoneScanLabel?: PanelElement;
  phoneUrlLabel?: PanelElement;
  phoneCodeLabel?: PanelElement;
  phoneExpiryLabel?: PanelElement;
  searchToolsRow?: PanelElement;
  recentLabel?: PanelElement;
  recentBtns?: PanelElement[];
  clearRecentBtn?: PanelElement;
  clearResultsBtn?: PanelElement;
  listCol?: PanelElement;
  scroller?: object;
  hiddenNote?: PanelElement;
  sourceWarning?: PanelElement;
  emptyLabel?: PanelElement;
  emptyDefaultBtn?: PanelElement;
  madeWithRow?: PanelElement;
  rows?: RowSlot[];
  infoView?: PanelElement;
  infoIntroBox?: BSUIKitSurface;
  qrEl?: PanelElement;
  donateBtn?: PanelElement;
  infoVersionLabel?: PanelElement;
  infoLegendBox?: BSUIKitSurface;
  infoLevelChips?: Partial<Record<ControlLevel, PanelElement>>;
  shareLogBtn?: PanelElement;
  logOpenBtn?: PanelElement;
  logLinkLabel?: PanelElement;
  logLabel?: PanelElement;
  moreView?: PanelElement;
  controlSection?: BSUIKitSurface;
  controlHostLabel?: PanelElement;
  takeOverBtn?: PanelElement;
  adminTakeOverBtn?: PanelElement;
  controlCards?: Partial<Record<ControlLevel, ControlCardEntry>>;
  controlNote?: PanelElement;
  hostSection?: BSUIKitSurface;
  autoAdvanceBtn?: BSUIKitToggle;
  votingBtn?: BSUIKitToggle;
  seekLabel?: PanelElement;
  seekField?: BSUIKitTextField;
  repeatBtn?: PanelElement;
  savePlaylistBtn?: PanelElement;
  savePlaylistNote?: PanelElement;
  findBtn?: PanelElement;
  findRow?: PanelElement;
  findField?: BSUIKitTextField;
  tabsSpacer?: PanelElement;
  clearBtn?: PanelElement;
  shuffleBtn?: PanelElement;
  loadDefaultBtn?: PanelElement;
  autoSyncBtn?: BSUIKitToggle;
  captionsBtn?: BSUIKitToggle;
  lyricsDropdown?: BSUIKitDropdown;
  lyricsSection?: BSUIKitSurface;
  searchOptionChips?: Array<ReturnType<typeof import('./kit').kitChip>>;
  ytAudioOption?: PanelElement;
  ytAudioDropdown?: BSUIKitDropdown;
  ytCaptionOption?: PanelElement;
  ytCaptionDropdown?: BSUIKitDropdown;
  resolutionDropdown?: BSUIKitDropdown;
  resolutionNote?: PanelElement;
  audioDropdown?: BSUIKitDropdown;
  fadeToggle?: BSUIKitToggle;
  handBtn?: PanelElement;
  languageDropdown?: BSUIKitDropdown;
  themeDropdown?: BSUIKitDropdown;
  accentDropdown?: BSUIKitDropdown;
  linkField?: BSUIKitTextField;
  adminSection?: BSUIKitSurface;
  modeLabel?: PanelElement;
  modeSwitchBtn?: PanelElement;
  modeDefaultBtn?: PanelElement;
  statusLabel?: PanelElement;

  constructor(core: CoreInstance) {
    this.core = core;
    this.karaoke = !!core.isKaraoke;
    // The panel's resolution in pixels. It is laid out on fewer pixels than its size in the world
    // would suggest, so everything on it comes out bigger: the kit's controls are sized for a panel
    // seen closer up, and its text sizes are its own (a script can't change them), so this is what
    // makes them easy to read in VR.
    this.W = 1080;
    this.H = 855;
    this.tab = 'playlist'; // 'playlist' (the singer queue in karaoke mode) | 'lists' | 'search'
    // Where each tab's rows start, as an item index (see LIST_WINDOW).
    this.page = 0;
    this.searchPage = 0;
    this.listsPage = 0;
    // Saved lists (the Lists tab): the snippet's playlist and playlists settings, plus links
    // opened from Add by link this visit. listData holds what the server sent for each.
    this.savedLists = null;
    this.extraLists = [];
    this.listData = new Map();
    this.listQueue = []; // list ids waiting to be asked for (see pumpLists)
    this.listsOut = new Map(); // list id -> when it was asked for, still waiting for a reply
    this.listsSocket = null;
    this.searchId = 0; // the latest search's ID: only its reply is shown (see doSearch)
    this.openListId = null;
    this.searchResults = [];
    this.searchHidden = 0; // results left out as titles for adults (see the note under the results)
    this.searchQuery = '';
    this.searchSource = 'youtube'; // a key of SEARCH_SOURCES
    // Recent searches, kept on this device.
    this.recentKey = `recent${this.karaoke ? 'Karaoke' : 'Playlist'}Searches`;
    this.recentSearches = this.loadRecent();
    // Results of recent successful searches, kept on this device so going back to one shows it
    // straight away instead of searching again.
    // (Version 2: kept per mature-links setting. Older results weren't, so they're dropped.)
    try {
      localStorage.removeItem(`fvpSearchCache${this.karaoke ? 'Karaoke' : ''}`);
    } catch (e) {}
    this.searchCacheKey = `fvpSearchCache2${this.karaoke ? 'Karaoke' : ''}`;
    this.pendingSearchKey = null;
    this.restoreLastSearch();
    // Lists this viewer saved from a link, kept on this device for this world.
    // The world's room, not a private instance's (core.js joinInstanceRoom): the same lists in every
    // instance of the world.
    this.userListsKey = `fvpSavedLists:${(core.params && (core.params['world-instance'] || core.params.instance)) || ''}`;
    // Where they were kept before the room took in the space's address (core.js setRoom).
    // In a private instance, the world's old code (core.js joinInstanceRoom), not the room's (none).
    const legacyLists = core.params && (core.params['world-legacy-instance'] || core.params['legacy-instance']);
    this.legacyListsKey = legacyLists ? `fvpSavedLists:${legacyLists}` : null;
    this.userLists = this.loadUserLists();
    // A pasted playlist waiting for its Replace / Add All / Save choice.
    this.pendingList = null;
    this.visible = false;
    this.built = false;
    this.failed = false;
    this.clockSkew = 0;
    this.cache = new Map();
    this.iconParts = new Map(); // elements whose text starts with a picture icon (see setIconText)
    this.renderTimer = null;
    this.tickTimer = null;
    this.statusTimer = null;
    this.view = 'main'; // 'main' | 'more' | 'info' | 'lyrics'
    this.autoSync = core.autoSync === true;
    this.seekQuery = '';
    this.linkQuery = '';
    this.pendingReplacement = null;
    this.searchTimer = null;
    // The theme and accent picked on this device, and the panel's language.
    this.theme = this.loadSetting('fvpPanelTheme', Object.keys(THEMES) as ThemeName[], 'dark');
    this.accent = this.loadSetting('fvpPanelAccent', Object.keys(ACCENTS) as AccentName[], 'teal');
    this.themedEls = new Set(); // elements with a colour that follows the theme (see themed)
    this.textEls = new Set(); // elements with text, put in the new language when it changes
    this.kitButtons = new Set();
    this.i18n = typeof FvpI18n !== 'undefined' ? new FvpI18n(name => core.setupScript(null, name)) : null;
    this.onMessageFn = msg => this.onMessage(msg);
    core.addMessageListener(this.onMessageFn);
  }

  // ---- storage
  loadSetting<T extends string>(key: string, choices: readonly T[], def: T): T { return storage.loadSetting(key, choices, def); }
  saveSetting(key: string, value: string): void { storage.saveSetting(key, value); }
  loadRecent(): string[] { return storage.loadRecent(this); }
  saveRecent(query: string): void { storage.saveRecent(this, query); }
  searchKey(query: string, source?: string): string { return storage.searchKey(this, query, source); }
  matureTag(): 'all' | 'safe' { return storage.matureTag(this); }
  keptResults(hit: SearchCacheEntry): { results: VideoItem[]; hidden: number } { return storage.keptResults(this, hit); }
  readSearchCache(): Record<string, SearchCacheEntry> { return storage.readSearchCache(this); }
  cachedSearch(key: string): SearchCacheEntry | null { return storage.cachedSearch(this, key); }
  saveSearch(key: string, query: string, results: VideoItem[], hidden: number): void { storage.saveSearch(this, key, query, results, hidden); }
  markShown(key: string): void { storage.markShown(this, key); }
  restoreLastSearch(): void { storage.restoreLastSearch(this); }
  loadUserLists(): SavedListItem[] { return storage.loadUserLists(this); }
  saveUserLists(): void { storage.saveUserLists(this); }
  withoutMature<T extends { mature?: boolean } | null | undefined>(items: T[]): T[] { return storage.withoutMature(this, items); }
  searchSources(): SearchSourceKey[] { return storage.searchSources(this); }

  // ---- language
  tr(text: string, vars?: Record<string, string | number | undefined>): string { return language.translate(this, text, vars); }
  trText(text: string): string { return language.trText(this, text); }
  setLanguage(code: string): Promise<void> { return language.setLanguage(this, code); }

  // ---- theme
  themeColour(token: ThemeToken): string { return themeMod.themeColour(this, token); }
  themed(el: PanelElement, key: string, value: BSStyleValue): BSStyleValue { return themeMod.themed(this, el, key, value); }
  applyStyles(el: PanelElement, styles?: BSStyleMap, parent?: PanelElement): void { themeMod.applyStyles(this, el, styles, parent); }
  applyTheme(): void { themeMod.applyTheme(this); }
  applyTabsLook(): void { themeMod.applyTabsLook(this); }
  setTheme(theme: string): void { themeMod.setTheme(this, theme); }
  setAccent(accent: string): void { themeMod.setAccent(this, accent); }

  // ---- UI kit controls
  kitIconUrl(name: string): string { return kit.kitIconUrl(this, name); }
  kitVariant(el: PanelElement, variant: string): void { kit.kitVariant(this, el, variant); }
  kitText(el: PanelElement, text: string | number | null | undefined): void { kit.kitText(this, el, text); }
  kitButton(parent: PanelElement | undefined, text: string, onClick: () => void, styles?: KitButtonStyles, round?: boolean): PanelElement {
    return kit.kitButton(this, parent, text, onClick, styles, round);
  }
  kitStyle(el: PanelElement, key: string, value: BSStyleValue): void { kit.kitStyle(this, el, key, value); }
  kitIcons(parent: PanelElement, text: string): Promise<void> { return kit.kitIcons(this, parent, text); }
  kitScrollColumn(parent: BSUIElementBase, styles?: BSStyleMap): Promise<{ scroller: BSUIKitScrollView; col: PanelElement }> {
    return kit.kitScrollColumn(this, parent, styles);
  }
  kitDropdown(parent: BSUIElementBase, choices: DropdownChoice[], onPick: (key: string) => void, styles?: BSStyleMap): BSUIKitDropdown {
    return kit.kitDropdown(this, parent, choices, onPick, styles);
  }
  setDropdownChoices(dd: BSUIKitDropdown, choices: DropdownChoice[]): void { kit.setDropdownChoices(this, dd, choices); }
  setDropdownValue(dd: BSUIKitDropdown | null | undefined, key: string | null | undefined): void { kit.setDropdownValue(this, dd, key); }
  fillLookChoices(): void { kit.fillLookChoices(this); }
  bindClick(el: BSUIElementBase, onClick: () => void): void { kit.bindClick(this, el, onClick); }
  kitSurface(parent: BSUIElementBase, styles?: BSStyleMap): BSUIKitSurface { return kit.kitSurface(this, parent, styles); }
  kitHeading(parent: BSUIElementBase, text: string, eyebrow?: string): PanelElement { return kit.kitHeading(this, parent, text, eyebrow); }
  kitOption(parent: BSUIElementBase, labelText: string, description?: string): PanelElement { return kit.kitOption(this, parent, labelText, description); }
  kitToggle(parent: BSUIElementBase, onChange: (checked: boolean) => void): BSUIKitToggle { return kit.kitToggle(this, parent, onChange); }
  kitSlider(parent: BSUIElementBase, onChange: (value: number) => void): BSUIKitSlider | null { return kit.kitSlider(this, parent, onChange); }
  kitChip(parent: BSUIElementBase, text: string, onClick: () => void, variant?: string, icon?: string): PanelElement {
    return kit.kitChip(this, parent, text, onClick, variant, icon);
  }
  lockIcon(parent: BSUIElementBase, isOpen: boolean, size?: string): Promise<BSUIKitIcon> { return kit.lockIcon(this, parent, isOpen, size); }
  kitRowLook(el: PanelElement, value: BSStyleValue): void { kit.kitRowLook(this, el, value); }

  // ---- math & formatting
  vec3(str: string | number | null | undefined, def: Vec3Tuple): Vec3Tuple;
  vec3(str: string | number | null | undefined, def: null): Vec3Tuple | null;
  vec3(str: string | number | null | undefined, def: Vec3Tuple | null): Vec3Tuple | null {
    return def === null ? math.vec3(str, null) : math.vec3(str, def);
  }
  toUnityPos(v: Vec3Tuple): BSVector3 { return math.toUnityPos(v); }
  toUnityEuler(v: Vec3Tuple): BSVector3 { return math.toUnityEuler(v); }
  v3(p: Vec3Input): Vec3Tuple { return math.v3(p); }
  q4(q: QuatInput): QuatTuple { return math.q4(q); }
  qInv(q: QuatTuple): QuatTuple { return math.qInv(q); }
  qMul(a: QuatTuple, b: QuatTuple): QuatTuple { return math.qMul(a, b); }
  qEuler(e: Vec3Input): QuatTuple { return math.qEuler(e); }
  qRotate(q: QuatTuple, v: Vec3Tuple): Vec3Tuple { return math.qRotate(q, v); }
  qToEuler(q: QuatTuple): BSVector3 { return math.qToEuler(q); }
  poseOf(pos: Vec3Input, euler: Vec3Input): Pose { return math.poseOf(pos, euler); }
  timeCode(seconds: number | null | undefined): string { return math.timeCode(seconds); }
  parseTime(str: string | number | null | undefined): number | null { return math.parseTime(str); }
  withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> { return math.withTimeout(promise, ms, what); }
  plainSymbols(text: string): string { return math.plainSymbols(text); }
  sourceName(link: string | null | undefined): string { return math.sourceName(link); }

  // ---- elements & factories
  ready<T>(el: T): Promise<T> { return elements.ready(el); }
  _changed(el: object, key: string, value: unknown): boolean { return elements.changed(this, el, key, value); }
  setText(el: SetTextTarget | null | undefined, text: string | number | null | undefined, literal?: boolean): void {
    elements.setText(this, el, text, literal);
  }
  setIconText(el: PanelElement, file: string | null, rest: string): void { elements.setIconText(this, el, file, rest); }
  applyIconText(part: IconPart): void { elements.applyIconText(this, part); }
  display(el: SetStyleTarget | null | undefined, on: boolean): void { elements.display(this, el, on); }
  setStyle(el: SetStyleTarget | null | undefined, key: string, value: BSStyleValue): void { elements.setStyle(this, el, key, value); }
  setStatus(text: string, ms?: number): void { elements.setStatus(this, text, ms); }
  sendToggle(toggle: BSUIKitToggle | undefined, path: string, key: keyof Pick<PlayerStateData, 'autoAdvance' | 'canVote'>): void {
    elements.sendToggle(this, toggle, path, key);
  }
  setOnOff(toggle: BSUIKitToggle | null | undefined, on: boolean): void { elements.setOnOff(this, toggle, on); }
  div(parent: BSUIElementBase | undefined, styles?: BSStyleMap): Promise<PanelElement> { return elements.div(this, parent, styles); }
  label(parent: BSUIElementBase | undefined, text: string, styles?: BSStyleMap): Promise<PanelElement> { return elements.label(this, parent, text, styles); }
  button(parent: BSUIElementBase | undefined, text: string, onClick: () => void, styles?: KitButtonStyles): Promise<PanelElement> {
    return elements.button(this, parent, text, onClick, styles);
  }
  link(
    parent: BSUIElementBase | undefined,
    text: string,
    url: string | (() => string | null | undefined),
    styles?: KitButtonStyles
  ): Promise<PanelElement> {
    return elements.link(this, parent, text, url, styles);
  }
  openLink(url: string | null | undefined): void { elements.openLink(this, url); }
  scrollColumn(parent: BSUIElementBase): Promise<PanelElement> { return elements.scrollColumn(this, parent); }
  textField(
    parent: BSUIElementBase,
    placeholder: string,
    onValue: (v: string) => void,
    onEnter: () => void,
    isSearch?: boolean
  ): Promise<BSUIKitTextField> {
    return elements.textField(this, parent, placeholder, onValue, onEnter, isSearch);
  }

  // ---- build & teardown
  build(): Promise<void> { return buildViews.build(this); }
  _build(): Promise<void> { return buildViews.buildInternal(this); }
  buildPageNav(parent: PanelElement): Promise<void> { return buildViews.buildPageNav(this, parent); }
  buildKitMore(rootEl: PanelElement, row: (parent: PanelElement, styles?: BSStyleMap) => Promise<PanelElement>): Promise<void> {
    return buildViews.buildKitMore(this, rootEl, row);
  }
  makeRow(parent: PanelElement): Promise<RowSlot> { return buildViews.makeRow(this, parent); }
  setRowLines(slot: RowSlot, parts: string[], dur?: string): void { buildViews.setRowLines(this, slot, parts, dur); }
  growRows(): Promise<void> { return buildViews.growRows(this); }
  resetScroll(): void { buildViews.resetScroll(this); }
  addProgressSeek(el: PanelElement): void { buildViews.addProgressSeek(this, el); }
  checkAlive(): void { buildViews.checkAlive(this); }
  destroy(): void { buildViews.destroy(this); }

  // ---- logs, build marks & QR
  youtubeTracks(): YouTubeTracksInfo | null { return logsQr.youtubeTracks(this); }
  mixedFiles(): string[] { return logsQr.mixedFiles(); }
  warnMixedFiles(): void { logsQr.warnMixedFiles(this); }
  showLog(): void { logsQr.showLog(this); }
  showLogSoon(): void { logsQr.showLogSoon(this); }
  logDetails(): string[] { return logsQr.logDetails(this); }
  shareLog(): Promise<void> { return logsQr.shareLog(this); }
  showQr(): Promise<void> { return logsQr.showQr(this); }
  drawQr(el: PanelElement, rows: readonly string[], boxes: QrBoxes): Promise<void> { return logsQr.drawQr(this, el, rows, boxes); }
  drawQrNow(el: PanelElement, rows: readonly string[], boxes: QrBoxes, run: number): Promise<void> {
    return logsQr.drawQrNow(this, el, rows, boxes, run);
  }

  // ---- placement & grab handle
  addGrabHandle(): Promise<void> { return placement.addGrabHandle(this); }
  setKinematic(on: boolean): void { placement.setKinematic(this, on); }
  watchMover(): Promise<void> { return placement.watchMover(this); }
  moverLocalPose(): Pose | null { return placement.moverLocalPose(this); }
  stopDrift(): void { placement.stopDrift(this); }
  toggle(where?: string): Promise<void> { return placement.toggle(this, where); }
  moveTo(pos: BSVector3 | undefined): Promise<void> { return placement.moveTo(this, pos); }
  fixedPlace(posAttr: string, rotAttr: string, defRot: Vec3Tuple): FixedPlace | null { return placement.fixedPlace(this, posAttr, rotAttr, defRot); }
  frontPose(fromHand?: boolean): { yaw: number; source?: string; position: BSVector3 } | null { return placement.frontPose(this, fromHand); }
  lookedAway(): boolean { return placement.lookedAway(this); }
  singerPose(): { yaw: number; position: BSVector3 } | null { return placement.singerPose(this); }
  singerPoseFromLayout(): PoseSample | null { return placement.singerPoseFromLayout(this); }
  place(where: string, fromHand?: boolean, fresh?: boolean): Promise<void> { return placement.place(this, where, fromHand, fresh); }
  placeNow(where: string, fromHand?: boolean, fresh?: boolean): Promise<void> { return placement.placeNow(this, where, fromHand, fresh); }
  setLocal(o: BSGameObject, pos?: BSVector3 | null, euler?: BSVector3 | null, onPos?: () => void): Promise<boolean> {
    return placement.setLocal(this, o, pos, euler, onPos);
  }
  open(keepView?: boolean): Promise<void> { return placement.open(this, keepView); }
  close(): Promise<void> { return placement.close(this); }

  // ---- dragging
  buildDragBar(): Promise<void> { return drag.buildDragBar(this); }
  localUid(): string | null { return drag.localUid(this); }
  setupHandMarkers(): Promise<void> { return drag.setupHandMarkers(this); }
  removeHandMarkers(): void { drag.removeHandMarkers(this); }
  watchButtons(): void { drag.watchButtons(this); }
  pickHand(grab: Vec3Tuple, t?: TriggerState, at?: number): 'left' | 'right' | null { return drag.pickHand(this, grab, t, at); }
  startPanelDrag(e?: BSUIMouseEvent): void { drag.startPanelDrag(this, e); }
  beginPanelDrag(d: DragState, e?: BSUIMouseEvent): Promise<void> { return drag.beginPanelDrag(this, d, e); }
  dragTick(): void { drag.dragTick(this); }
  ensureCatchPlane(): Promise<void> { return drag.ensureCatchPlane(this); }
  showGrip(): void { drag.showGrip(this); }
  endPanelDrag(): void { drag.endPanelDrag(this); }

  // ---- actions
  isHost(): boolean { return actions.isHost(this); }
  listItems(): PlaylistTabItem[] { return actions.listItems(this); }
  addWaits(): boolean { return actions.addWaits(this); }
  isInQueue(): boolean { return actions.isInQueue(this); }
  currentSinger(): PlayerUser | null { return actions.currentSinger(this); }
  canAdd(): boolean { return actions.canAdd(this); }
  send(path: string, data?: unknown): boolean { return actions.send(this, path, data); }
  sendMine(serverPath: string, playerPath: string, data?: unknown): boolean | void { return actions.sendMine(this, serverPath, playerPath, data); }
  pageSize(): number { return actions.pageSize(); }
  tabStart(): number { return actions.tabStart(this); }
  setTabStart(start: number): void { actions.setTabStart(this, start); }
  tabItems(): Array<VideoItem | ListEntry | PlaylistTabItem> { return actions.tabItems(this); }
  maxStart(total: number): number { return actions.maxStart(total); }
  changePage(delta: number): void { actions.changePage(this, delta); }
  showFrom(start: number): void { actions.showFrom(this, start); }
  currentStart(): number { return actions.currentStart(this); }
  showCurrent(): void { actions.showCurrent(this); }
  refresh(showStatus: boolean): void { actions.refresh(this, showStatus); }
  changeTrack(delta: number): void { actions.changeTrack(this, delta); }
  setTab(tab: TabId): void { actions.setTab(this, tab); }
  setView(view: ViewId): void { actions.setView(this, view); }
  controlLevel(player: PlayerStateData | null | undefined): ControlLevel { return actions.controlLevel(player); }
  controlLevels(): Array<[ControlLevel, boolean, string, string]> { return actions.controlLevels(this); }
  controlText(level: ControlLevel): string { return actions.controlText(this, level); }
  setControl(level: ControlLevel): void { actions.setControl(this, level); }
  trackLength(): number { return actions.trackLength(this); }
  currentPlaybackTime(): number { return actions.currentPlaybackTime(this); }
  liveRange(): LiveRange | null { return actions.liveRange(this); }
  doSeek(): void { actions.doSeek(this); }
  goLive(): void { actions.goLive(this); }
  seekBy(delta: number): void { actions.seekBy(this, delta); }
  addVideo(v: VideoItem): void { actions.addVideo(this, v); }
  addLink(): void { actions.addLink(this); }
  openSearch(): void { actions.openSearch(this); }
  pulseSearchNudge(on: boolean): void { actions.pulseSearchNudge(this, on); }
  closeSearch(): void { actions.closeSearch(this); }
  confirmReplace(): void { actions.confirmReplace(this); }
  dismissReplace(): void { actions.dismissReplace(this); }
  modeName(mode: string | undefined): string { return actions.modeName(mode); }
  switchMode(): void { actions.switchMode(this); }
  adminTakeOver(): void { actions.adminTakeOver(this); }
  useDefaultMode(): void { actions.useDefaultMode(this); }
  toggleSpeech(): void { actions.toggleSpeech(this); }
  askPasteCode(): void { actions.askPasteCode(this); }
  showPasteCode(data: PasteCodePayload | null | undefined): void { actions.showPasteCode(this, data); }
  showPasteQr(code: string): Promise<void> { return actions.showPasteQr(this, code); }
  hidePasteCode(): void { actions.hidePasteCode(this); }
  pasteFromPhone(data: PasteReceivedPayload | null | undefined): void { actions.pasteFromPhone(this, data); }
  isPreviewing(v: VideoItem | null | undefined): boolean { return actions.isPreviewing(this, v); }
  previewSong(v: VideoItem | null | undefined): void { actions.previewSong(this, v); }
  stopPreview(silent?: boolean): void { actions.stopPreview(this, silent); }
  singIt(v: VideoItem): void { actions.singIt(this, v); }
  ytVideoNow(): string { return actions.ytVideoNow(this); }

  // ---- browse & donate
  canBrowse(): boolean { return browse.canBrowse(this); }
  toggleBrowse(): Promise<void> { return browse.toggleBrowse(this); }
  browsePlace(): BrowsePlace { return browse.browsePlace(); }
  browsePosition(place: BrowsePlace): BSVector3 { return browse.browsePosition(this, place); }
  moveBrowse(): void { browse.moveBrowse(this); }
  toggleDonate(): Promise<void> { return browse.toggleDonate(this); }
  onDonateMessage(e: BSBrowserMessageEvent): void { browse.onDonateMessage(this, e); }
  closeDonate(): void { browse.closeDonate(this); }
  closeBrowse(): void { browse.closeBrowse(this); }
  onBrowseMessage(msg: SiteBrowserMessage): void { browse.onBrowseMessage(this, msg); }
  askRadioCheck(link: string): void { browse.askRadioCheck(this, link); }
  setBrowseOffer(offer: BrowseOffer | null): void { browse.setBrowseOffer(this, offer); }
  addBrowseOffer(now: boolean): Promise<void> { return browse.addBrowseOffer(this, now); }
  showEpisodes(link: string | null | undefined): void { browse.showEpisodes(this, link); }

  // ---- search
  showSearchSource(): void { sources.showSearchSource(this); }
  toggleSourceGrid(): Promise<void> { return sources.toggleSourceGrid(this); }
  pickSource(key: SearchSourceKey): void { sources.pickSource(this, key); }
  setSearchText(text: string): void { search.setSearchText(this, text); }
  searchOption(option: string): void { search.searchOption(this, option); }
  addSearchWord(word: string): void { search.addSearchWord(this, word); }
  clearResults(): void { search.clearResults(this); }
  clearRecent(): void { search.clearRecent(this); }
  doSearch(): void { search.doSearch(this); }
  searchTubiHere(q: string, data: SearchRequestData): Promise<void> { return search.searchTubiHere(this, q, data); }

  // ---- saved lists
  listIn(text: string | null | undefined): PendingList | null { return savedLists.listIn(this, text); }
  askAboutList(text: string): boolean { return savedLists.askAboutList(this, text); }
  showStation(item: VideoItem): void { savedLists.showStation(this, item); }
  answerListPrompt(choice: 'replace' | 'append' | 'share' | 'save' | 'video' | null): void { savedLists.answerListPrompt(this, choice); }
  sharedLists(): SavedListItem[] { return savedLists.sharedLists(this); }
  shareList(id: string): void { savedLists.shareList(this, id); }
  unshareList(list: SavedListItem): void { savedLists.unshareList(this, list); }
  saveList(id: string): void { savedLists.saveList(this, id); }
  removeList(id: string): void { savedLists.removeList(this, id); }
  removeExtraList(id: string): void { savedLists.removeExtraList(this, id); }
  getLists(): SavedListItem[] { return savedLists.getLists(this); }
  listEntries(): ListEntry[] { return savedLists.listEntries(this); }
  loadSavedLists(): void { savedLists.loadSavedLists(this); }
  requestList(id: string, force: boolean): void { savedLists.requestList(this, id, force); }
  isTubiSeries(link: string | null | undefined): boolean { return savedLists.isTubiSeries(link); }
  loadSeriesHere(id: string): Promise<void> { return savedLists.loadSeriesHere(this, id); }
  pumpLists(): void { savedLists.pumpLists(this); }
  scheduleListExpiry(): void { savedLists.scheduleListExpiry(this); }
  checkListRequests(): void { savedLists.checkListRequests(this); }
  onListPreview(data: ListPreviewResultPayload | null | undefined): void { savedLists.onListPreview(this, data); }
  toggleList(id: string): void { savedLists.toggleList(this, id); }
  readingHere(id: string): boolean { return savedLists.readingHere(this, id); }
  appendList(id: string): void { savedLists.appendList(this, id); }
  replaceWithList(id: string): void { savedLists.replaceWithList(this, id); }
  browseList(id: string): void { savedLists.browseList(this, id); }

  // ---- messages
  onMessage(json: ServerMessage): void { messages.onMessage(this, json); }

  // ---- render
  renderSoon(): void { rendering.renderSoon(this); }
  setTimeText(text: string): void { rendering.setTimeText(this, text); }
  progressWidth(): number { return rendering.progressWidth(this); }
  updateTime(): void { rendering.updateTime(this); }
  livePercent(t: number, range: LiveRange): number { return rendering.livePercent(t, range); }
  render(): void { rendering.render(this); }
  thumbUrl(url: string | null | undefined, link: string | null | undefined): string { return rendering.thumbUrl(this, url, link); }
  setThumb(slot: RowSlot, url: string | null | undefined, link: string | null | undefined): void { rendering.setThumb(this, slot, url, link); }
  reapplyThumbsSoon(): void { rendering.reapplyThumbsSoon(this); }
  setButtons(slot: RowSlot, defs: RowButtonDef[]): void { rendering.setButtons(this, slot, defs); }
  fillPlaylistRow(slot: RowSlot, v: VideoItem, i: number, player: PlayerStateData, host: boolean): void {
    rendering.fillPlaylistRow(this, slot, v, i, player, host);
  }
  fillWaitingRow(slot: RowSlot, w: WaitingVideoItem, host: boolean): void { rendering.fillWaitingRow(this, slot, w, host); }
  fillSingerRow(slot: RowSlot, s: SingerItem, i: number, singers: SingerItem[], host: boolean): void {
    rendering.fillSingerRow(this, slot, s, i, singers, host);
  }
  fillSearchRow(slot: RowSlot, v: VideoItem, host: boolean, inPlaylist: Set<string> | null): void {
    rendering.fillSearchRow(this, slot, v, host, inPlaylist);
  }
  fillListRow(slot: RowSlot, list: SavedListItem, host: boolean, allowAdd: boolean): void {
    rendering.fillListRow(this, slot, list, host, allowAdd);
  }
  fillListItemRow(
    slot: RowSlot,
    entry: Extract<ListEntry, { kind: 'item' }>,
    host: boolean,
    allowAdd: boolean,
    inPlaylist: Set<string> | null
  ): void {
    rendering.fillListItemRow(this, slot, entry, host, allowAdd, inPlaylist);
  }
}
