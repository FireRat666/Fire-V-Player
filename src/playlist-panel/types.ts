// Shared internal types and the PanelState interface that coordinates all playlist-panel modules.

import type {
  BSGameObject,
  BSQuaternion,
  BSRigidbody,
  BSStyleValue,
  BSUIKitCountPill,
  BSUIKitDropdown,
  BSUIKitIcon,
  BSUIKitSlider,
  BSUIKitSpinner,
  BSUIKitSurface,
  BSUIKitTabs,
  BSUIKitTextField,
  BSUIKitToggle,
  BSUIPanel,
  BSVector3,
  CoreInstance,
  FireSiteBrowserInstance,
  FvpI18nInstance,
  LyricsOption,
  PanelElement,
  ProgressBarTarget,
  QuatTuple,
  SiteBrowserMessage,
  SavedListItem,
  ServerMessage,
  SetStyleTarget,
  SetTextTarget,
  SingerItem,
  TextPropProxy,
  Vec3Tuple,
  VideoItem,
  WaitingVideoItem
} from './external';

export type TabId = 'playlist' | 'lists' | 'search';
export type ViewId = 'main' | 'more' | 'info' | 'lyrics';
export type ControlLevel = 'host' | 'everyone' | 'takeover';
export type ThemeName = 'dark' | 'light';
export type AccentName = 'teal' | 'violet' | 'amber' | 'rose' | 'red' | 'green' | 'blue';
export type BrowseSiteKey = Exclude<SearchSourceKey, 'screen'>;
export type BrowsePlace = 'right' | 'left' | 'front';
export type SearchSourceKey =
  | 'youtube'
  | 'archive'
  | 'tubi'
  | 'nasa'
  | 'peertube'
  | 'owncast'
  | 'eso'
  | 'esodome'
  | 'shoutcast'
  | 'radiobrowser'
  | 'somafm'
  | 'internetradio'
  | 'beatsaver'
  | 'soundcloud'
  | 'audiomack'
  | 'audius'
  | 'archiveaudio'
  | 'mixcloud'
  | 'hayasaka'
  | 'monochrome'
  | 'amhook'
  | 'fantastic'
  | 'twitch'
  | 'vimeo'
  | 'loc'
  | 'bilibili'
  | 'rcast'
  | 'ondacast'
  | 'screen';

export type PlacementId = 'home' | 'front' | 'singer' | 'moved' | string | null;
export type TimerHandle = ReturnType<typeof setTimeout>;
export type IntervalHandle = ReturnType<typeof setInterval>;

export interface Pose {
  pos: Vec3Tuple;
  q: QuatTuple;
}

export interface WorldPose {
  position: BSVector3;
  rotation: BSQuaternion;
}

export interface HomePlacement {
  rootLocalPos: BSVector3;
  rootLocalRot: BSVector3;
  moverPos: BSVector3;
  moverRot: BSVector3;
}

export interface FixedPlace {
  moverPos: BSVector3;
  moverRot: BSVector3;
}

export interface IconPart {
  el: PanelElement;
  building?: Promise<void> | null;
  img?: PanelElement;
  txt?: PanelElement;
  file?: string | null;
  rest?: string;
}

export interface RowSlot {
  row: PanelElement;
  thumb: PanelElement;
  thumbIcon: BSUIKitIcon;
  title: PanelElement;
  sub: PanelElement;
  meta: PanelElement;
  votes: BSUIKitCountPill;
  buttons: PanelElement[];
  actions: Array<(() => void) | null>;
  /** What each button does, as its tip says it. */
  tips: string[];
  isList?: boolean;
}

export interface RowButtonDef {
  text: string;
  /** What it does (see TIPS). */
  tip: string;
  color?: string;
  fn: () => void;
}

export interface ControlCardEntry {
  card: PanelElement;
  color: string;
}

export interface TriggerState {
  side: 'left' | 'right';
  at: number;
}

export interface DragPlaneState {
  pos: Vec3Tuple;
  q: QuatTuple;
  head: Pose;
}

export interface DragState {
  busy: boolean;
  moved: boolean;
  yaw: number | null;
  at: number;
  grabs: number;
  trigger?: TriggerState;
  pending?: Promise<void>;
  start?: Pose;
  grabOff?: Vec3Tuple;
  mode?: 'hand' | 'head';
  hand?: 'left' | 'right';
  local?: Vec3Tuple;
  dist?: number;
  dir?: Vec3Tuple;
  timer?: IntervalHandle;
  last?: { pos: Vec3Tuple; yaw: number } | null;
  plane?: DragPlaneState | null;
}

export interface SearchCacheEntry {
  query: string;
  at: number;
  shown?: number;
  results: VideoItem[];
  hidden: number;
}

export interface PendingSearchKey {
  key: string;
  query: string;
}

export interface PendingList {
  id: string;
  link: string;
  video: boolean;
  searchId?: number;
}

export interface PendingReplacement {
  original: VideoItem;
  alternative: VideoItem;
}

export interface BrowseOffer {
  link: string;
  title: string;
  /** 'video' is a Tubi title, 'link' anything else that plays, 'album' an Archive item of several songs. */
  kind: 'station' | 'series' | 'video' | 'song' | 'link' | 'album';
  check?: 'checking' | 'ok' | 'bad';
  error?: string;
  token?: string;
}

export interface ListDataLoading {
  state: 'loading';
  at: number;
}

export interface ListDataError {
  state: 'error';
  error: string;
}

export interface ListDataReady {
  state: 'ready';
  at: number;
  title: string;
  items: VideoItem[];
  skipped: number;
  truncated: boolean;
  partial?: boolean;
  station?: boolean;
  device?: boolean;
}

export interface ListDataNone {
  state: 'none';
}

export type ListDataEntry = ListDataLoading | ListDataError | ListDataReady;

export type ListEntry =
  | { kind: 'list'; list: SavedListItem }
  | { kind: 'item'; list: SavedListItem; item: VideoItem; index: number };

export type PlaylistTabItem = VideoItem | WaitingVideoItem | SingerItem;

export type QrBoxes = PanelElement[] & {
  run?: number;
  queue?: Promise<void>;
};

export interface ElementCacheEntry {
  [key: string]: unknown;
}

export interface WatchingMover {
  go: BSGameObject;
  p: Promise<void>;
}

export interface PanelState {
  // Core & configuration
  core: CoreInstance;
  karaoke: boolean;
  W: number;
  H: number;

  // Navigation & paging
  tab: TabId;
  tabBeforeSearch?: TabId;
  view: ViewId;
  page: number;
  searchPage: number;
  listsPage: number;
  /** Find in the playlist: its box is open in place of the tabs, what's typed there, and its own page. */
  findOpen?: boolean;
  findQuery?: string;
  findPage?: number;

  // Saved lists & previews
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

  // Search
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

  // Lifecycle & state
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

  // Theme, language & caches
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

  // Timers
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

  // 3D objects, placement & grab handle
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

  // Dragging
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

  // Browse & donate
  siteBrowser?: FireSiteBrowserInstance | null;
  browseOpening?: object | false;
  browseOffer?: BrowseOffer | null;
  /** What the site says plays on Browse's page, and whether the page is itself a video's, song's or station's. */
  browsePlaying?: SiteBrowserMessage | null;
  /** The link of the offer made by what plays there, and the last page it was on. */
  browsePlayingLink?: string;
  browsePage?: SiteBrowserMessage | null;
  browsePageOffers?: boolean;
  browseOfferHost?: boolean;
  browseActionN?: number;
  donateWindow?: BSGameObject | null;
  donateOpening?: object | false;

  // Speech & phone paste
  speechListening?: boolean;
  speechId?: string | null;
  onTranscription?: ((e: never) => void) | null;
  pasteCode?: string | null;

  // Logs & QR
  stopLogListen?: (() => void) | null;
  sharingLog?: boolean;
  logUrl?: string;
  qrBuilt?: boolean;

  // UI elements
  themeRoot?: PanelElement;
  repeatBtn?: PanelElement;
  savePlaylistBtn?: PanelElement;
  savePlaylistNote?: PanelElement;
  findBtn?: PanelElement;
  findRow?: PanelElement;
  findField?: BSUIKitTextField;
  tabsSpacer?: PanelElement;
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

  // Cross-module hooks (live on FirePlaylistPanel.prototype and may be stubbed in unit tests)
  tr(text: string, vars?: Record<string, string | number | undefined>): string;
  setStatus(text: string, ms?: number): void;
  setText(el: SetTextTarget | null | undefined, text: string | number | null | undefined, literal?: boolean): void;
  setStyle(el: SetStyleTarget | null | undefined, key: string, value: BSStyleValue): void;
  display(el: SetStyleTarget | null | undefined, on: boolean): void;
  render(): void;
  renderSoon(): void;
  onMessage(json: ServerMessage): void;
}
