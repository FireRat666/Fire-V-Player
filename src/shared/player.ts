// Shared player state, server command/message, resolver, FireLog, and Core interface types.

import type {
  BSBrowserComponent,
  BSGameObject,
  BSQuaternion,
  BSScene,
  BSVector3
} from './bs-sdk';

export interface PlayerUser {
  id?: string;
  name?: string;
  instance?: string;
}

export interface VideoChannel {
  name?: string;
}

export interface VideoItem {
  link: string;
  title?: string;
  duration?: number;
  thumbnail?: string;
  votes?: number;
  user?: PlayerUser | null;
  channel?: VideoChannel | null;
  mature?: boolean;
  live?: boolean;
  liveStart?: number;
  start?: number;
}

export interface WaitingVideoItem {
  v?: VideoItem;
  id?: string;
  name?: string;
  p?: number;
  waiting?: true;
}

export interface SingerItem {
  id: string;
  name?: string;
  v?: VideoItem;
  a?: boolean;
}

export interface SharedListRecord {
  id: string;
  link: string;
  title?: string;
  by?: PlayerUser | null;
}

export interface PlayerStateData {
  host?: PlayerUser | null;
  playlist?: VideoItem[];
  waiting?: WaitingVideoItem[];
  players?: SingerItem[];
  lists?: SharedListRecord[];
  currentTrack?: number;
  currentTime?: number;
  lastStartTime?: number;
  duration?: number;
  paused?: boolean;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  autoAdvance?: boolean;
}

export interface LiveRange {
  start: number;
  end: number;
}

export interface YouTubeTrackEntry {
  id: string;
  name: string;
  original?: boolean;
}

export type YouTubeCaptionCue = [number, number, string];

export interface YouTubeTrackChoice {
  audio?: string;
  caps?: string;
}

export interface YouTubeSoundTrial {
  was: string;
  playing: string;
}

export interface YouTubeCapsCarry {
  id: string;
  trackId: string;
}

export interface YouTubeCaptionsSuccess {
  ok: true;
  cues: YouTubeCaptionCue[];
  caption: string;
}

export interface YouTubeCaptionsFailure {
  ok: false;
  reason: string;
}

export type YouTubeCaptionsResult = YouTubeCaptionsSuccess | YouTubeCaptionsFailure;

export interface YouTubeLookupSuccess {
  ok: true;
  n: number;
  url: string;
  m: string;
  height: number;
  title: string;
  cues: YouTubeCaptionCue[];
  capsLate: boolean;
  audioTracks: YouTubeTrackEntry[];
  audio: string;
  captionTracks: YouTubeTrackEntry[];
  caption: string;
}

export interface YouTubeLookupFailure {
  ok: false;
  reason: string;
  unplayable?: boolean;
  live?: boolean;
  shorts?: boolean;
  botCheck?: boolean;
}

export type YouTubeLookupResult = YouTubeLookupSuccess | YouTubeLookupFailure;

export interface YouTubeSeenResult {
  seen?: boolean;
  mismatch?: boolean;
  client?: number;
  bound?: number;
}

export interface YouTubeResolverApi {
  isReady?: boolean;
  failed?: string | boolean | null;
  resolve(
    id: string,
    maxHeight: number,
    deadline?: number,
    choice?: YouTubeTrackChoice
  ): Promise<YouTubeLookupResult>;
  captions(videoId: string, trackId: string): Promise<YouTubeCaptionsResult>;
  forget?(videoId: string): void;
  seen(m: string | undefined): Promise<YouTubeSeenResult | null>;
  destroy(): void;
}

export interface NativeScreenOptions {
  isDefault?: boolean;
  start?: string | number | null;
  localStart?: number;
  audioOnce?: string;
}

export interface NativeScreenInstance {
  link: string;
  go?: BSGameObject | null;
  vp?: { time?: number } | null;
  destroyed?: boolean;
  isDefault?: boolean;
  defaultStart?: number;
  localStart?: number;
  startPending?: boolean;
  prepared?: boolean;
  previewed?: boolean;
  playedOnce?: boolean;
  autoSync?: boolean;
  localOffset?: number | null;
  offsetSynced?: boolean;
  countdownFor?: number | null;
  wantPaused?: boolean;
  youtubeId?: string | null;
  bilibili?: DetectedMedia | null;
  maxHeight?: number;
  tracks?: YouTubeTracksInfo | null;
  capsReady?: boolean;
  capsPending?: boolean;
  capsPendingTrack?: string | null;
  capsShown?: string | null;
  lookupN?: number | null;
  capsHeldN?: number | null;
  capsHeldCues?: YouTubeCaptionCue[] | null;
  capsReq?: number;
  cues?: YouTubeCaptionCue[];
  audioOnce?: string | null;

  destroy(): void;
  hasPlayed(): boolean;
  isPreview(): boolean;
  localTime(): number;
  localTimeAt(extrapolate?: boolean): number;
  clearHold(): boolean | void;
  seek(seconds: number): void;
  applyPaused(): void;
  resync(forceTrack?: boolean): void;
  handle(msg: OutgoingMessage | Record<string, unknown>): void;
  secondScreenPicture(): string | null;
  textureId(): string | null;
  applyResolution(): void;
}

export interface YouTubeTracksInfo {
  audioTracks: YouTubeTrackEntry[];
  audio: string;
  captionTracks: YouTubeTrackEntry[];
  caption: string | null;
  translated?: boolean;
  embed?: boolean;
}

export interface PoseSample {
  position?: BSVector3;
  rotation?: BSQuaternion;
}

export interface HeadPose extends PoseSample {
  source?: string;
}

export interface SingerLayoutParent {
  position: BSVector3;
  rotation: BSVector3;
  scale: BSVector3;
}

export interface SingerLayout {
  position?: BSVector3;
  rotation: BSVector3;
  world?: boolean;
  parent?: SingerLayoutParent | null;
}

export interface NowPlayingInfo {
  link: string;
  text: string;
  start: number;
}

export interface SavedListItem {
  id: string;
  label: string;
  isDefault?: boolean;
  shared?: string;
  by?: string;
  user?: boolean;
}

export interface TubiStreamResult {
  ok: boolean;
  url?: string;
  reason?: string;
  title?: string;
  duration?: number;
  thumbnail?: string;
  mature?: boolean;
}

export interface TubiSeriesResult {
  title?: string;
  items: VideoItem[];
  mature?: boolean;
  truncated?: boolean;
  partial?: boolean;
}

export interface TubiResolver {
  isReady?: boolean;
  failed?: string | boolean | null;
  failedAt?: number;
  search(query: string): Promise<VideoItem[] | null>;
  stream(link: string): Promise<TubiStreamResult>;
  series(id: string): Promise<TubiSeriesResult | null>;
  destroy(): void;
}

export interface ResolverStatus {
  isReady?: boolean;
  failed?: string | boolean | null;
}

export interface CoreParams {
  position?: string;
  rotation?: string;
  scale?: string;
  volume: number;
  mute?: string;
  instance?: string;
  'legacy-instance'?: string;
  'world-instance'?: string;
  'world-legacy-instance'?: string;
  playlist?: string;
  playlists?: string;
  'playlist-panel-scale'?: string;
  'playlist-panel-position'?: string;
  'playlist-panel-offset'?: string;
  'playlist-panel-rotation'?: string;
  'playlist-panel-front-height'?: string;
  'hand-controls'?: string;
  'screen-debug'?: string;
  'youtube-native'?: string;
  'youtube-po-token'?: string | null;
  [key: string]: string | number | null | undefined;
}

export interface OutgoingMessage {
  path: string;
  data?: unknown;
  u?: PlayerUser | null;
  i?: string;
  id?: string;
  km?: boolean;
  cc?: boolean;
  type?: string;
  switch?: boolean;
  volume?: number;
  untrusted?: boolean;
  mature?: boolean;
  legacy?: string;
  readyDelay?: string;
  resetAfter?: string;
}

export interface ServerMessage {
  path: string;
  data?: unknown;
  searchId?: number;
  hidden?: number;
  volume?: number;
  id?: string;
}

export interface FireLogShareResult {
  ok: boolean;
  url?: string;
  code?: string;
  reason?: string;
}

export interface FireLogApi {
  lines(count?: number): string[];
  listen(fn: (line?: string) => void): () => void;
  share(origin: string, about?: string[]): Promise<FireLogShareResult>;
  started?: number;
}

export interface DetectedMedia {
  type: string;
  kind?: 'movie' | 'episode' | 'series';
  id?: string;
  season?: number;
  site?: string;
  drive?: boolean;
  archive?: boolean | string;
  file?: boolean | string;
  loc?: boolean;
  eso?: boolean;
  url?: string;
  channel?: string;
  video?: string;
  clip?: string;
  hash?: string;
  name?: string;
  room?: string;
  origin?: string;
  live?: boolean;
  part?: number;
  bilibili?: string;
  slug?: string;
  stream?: boolean;
  listed?: boolean;
  collection?: string;
  number?: string;
  page?: string;
}

export interface MediaSourcesApi {
  detect(link: string): DetectedMedia | null;
  youtubeId(link: string): string | false;
  parseUrl(link: string): URL | null;
  nameFromLink(link: string): string;
  isTrusted(media: DetectedMedia | null): boolean;
  tubiMature(ratings: unknown): boolean;
  needsRating(media: DetectedMedia | null): boolean;
  matureMessage(media: DetectedMedia | string | null): string;
  UNTRUSTED_MESSAGE: string;
  MATURE_MESSAGE: string;
}

export interface YTVideoData {
  video_id?: string;
  isLive?: boolean;
  title?: string;
}

export interface YTTranslationLanguage {
  languageCode?: string;
  languageName?: string;
}

export interface YTCaptionTrack {
  languageCode?: string;
  kind?: string;
  vss_id?: string;
  vssId?: string;
  displayName?: string;
  languageName?: string;
  is_translateable?: boolean;
  translationLanguage?: YTTranslationLanguage;
}

export interface YTPlayerInstance {
  loadVideoById(videoId: string | false | null, startSeconds?: number): void;
  cueVideoById(videoId: string | false | null, startSeconds?: number): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo?(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  getVolume(): number;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  getVideoData(): YTVideoData | null | undefined;
  getVideoLoadedFraction?(): number;
  getPlaybackQuality?(): string;
  getIframe?(): HTMLIFrameElement | null;
  getApiInterface?(): string[] | null | undefined;
  loadModule(name: string): void;
  unloadModule(name: string): void;
  setOption(module: string, option: string, value: unknown): void;
  getOption(module: string, option: 'tracklist'): YTCaptionTrack[] | null | undefined;
  getOption(module: string, option: 'track'): YTCaptionTrack | null | undefined;
  getOption(module: string, option: 'translationLanguages'): YTTranslationLanguage[] | null | undefined;
  getOption(module: string, option: string): unknown;
  destroy(): void;
}

export interface TubiDeviceStream {
  url: string;
  mature: boolean;
}

export interface MediaSwitchOptions {
  getId: (link: string) => string | false | null;
  onDuration: (link: string, seconds: number) => void;
  onError: (message: string, notice?: boolean, link?: string) => void;
  allowUntrusted?: () => boolean;
  allowMature?: () => boolean;
  requestClick?: () => void;
  deviceStream?: (link: string) => Promise<TubiDeviceStream | null>;
}

/**
 * Common playback surface shared by YT.Player and MediaSwitch (media-players.js).
 * Methods that exist only on MediaSwitch or only on YT.Player are optional.
 */
export interface ActivePlayer {
  yt?: YTPlayerInstance;
  loadMedia?(link: string, start?: number, item?: VideoItem): void;
  setNowPlaying?(link: string, text: string): void;
  setCaptions?(on: boolean): void;
  isLive?(): boolean;
  isYouTube?(): boolean;
  loadVideoById(videoId: string | false | null, startSeconds?: number): void;
  cueVideoById?(videoId: string | false | null, startSeconds?: number): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  getCurrentTime(): number;
  getDuration?(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  getVolume(): number;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  getVideoData(): YTVideoData | null | undefined;
  getVideoLoadedFraction?(): number;
  getPlaybackQuality?(): string;
  getIframe?(): HTMLIFrameElement | null;
  getApiInterface?(): string[] | null | undefined;
  loadModule(name: string): void;
  unloadModule(name: string): void;
  setOption(module: string, option: string, value: unknown): void;
  getOption(module: string, option: 'tracklist'): YTCaptionTrack[] | null | undefined;
  getOption(module: string, option: 'track'): YTCaptionTrack | null | undefined;
  getOption(module: string, option: 'translationLanguages'): YTTranslationLanguage[] | null | undefined;
  getOption(module: string, option: string): unknown;
  destroy?(): void;
}

export interface MediaSwitchConstructor {
  new (yt: YTPlayerInstance, opts: MediaSwitchOptions): ActivePlayer;
}

export interface CommandsMap {
  INSTANCE: string;
  SEARCH: string;
  SET_TIME: string;
  SET_TRACK: string;
  LOCK_STATE_CHANGED: string;
  CAN_TAKE_OVER_STATE_CHANGED: string;
  HOST_CHANGED: string;
  VOTING_STATE_CHANGED: string;
  TOGGLE_LOCK: string;
  TOGGLE_CAN_TAKE_OVER: string;
  SET_CONTROL: string;
  ADD_TO_PLAYLIST: string;
  MOVE_PLAYLIST_ITEM: string;
  REMOVE_PLAYLIST_ITEM: string;
  ITEM_REMOVED: string;
  ITEM_APPENDED: string;
  ITEM_INSERTED: string;
  ITEM_MOVED: string;
  TRACK_CHANGED: string;
  TAKE_OVER: string;
  FROM_PLAYLIST: string;
  LIST_PREVIEW: string;
  LIST_PREVIEW_RESULT: string;
  SAVE_LIST: string;
  REMOVE_LIST: string;
  LISTS_UPDATED: string;
  RADIO_CHECK: string;
  RADIO_CHECK_RESULT: string;
  NOW_PLAYING: string;
  CLEAR_PLAYLIST: string;
  SHUFFLE_PLAYLIST: string;
  USER_VIDEO_PLAYER: string;
  ADD_TO_PLAYERS: string;
  REMOVE_FROM_PLAYERS: string;
  SINGER_ADDED: string;
  SINGER_REMOVED: string;
  SET_VOLUME: string;
  MUTE: string;
  CAPTIONS: string;
  CAPTION_TRACKS: string;
  CAPTION_TRACK: string;
  SCREEN_PAGE_READY: string;
  PREVIEW_VIDEO: string;
  TUBI_STREAM: string;
  TUBI_STREAM_RESULT: string;
  AUTO_SYNC: string;
  SKIP_BACK: string;
  SKIP_FORWARD: string;
  MEASURE_LATENCY: string;
  OUT_OF_BOUNDS: string;
  REQUEST_SYNC: string;
  DOES_NOT_EXIST: string;
  PLAYLIST_UPDATED: string;
  PLAYBACK_UPDATE: string;
  SYNC_TIME: string;
  SEARCH_RESULTS: string;
  ERROR: string;
  NEEDS_CLICK: string;
  SCREEN_LOG: string;
  BROWSER_YOUTUBE_STUCK: string;
  SCREEN_NOTICE: string;
  LINK_ME: string;
  PLAYERS: string;
  CLICK_BROWSER: string;
  SET_WS_TYPE: string;
  HEARTBEAT: string;
  RESET_BROWSER: string;
  SET_BROWSER_URL: string;
  TOGGLE_VOTE: string;
  DOWN_VOTE: string;
  UP_VOTE: string;
  STOP: string;
  VIDEO_UNAVAILABLE: string;
  SHOW_REPLACE_PROMPT: string;
  REPLACE_VIDEO: string;
  MEDIA_DURATION: string;
  LIVE_POSITION: string;
  TRACK_READY: string;
  READY_START: string;
  ITEM_REPLACED: string;
  ADD_AND_PLAY: string;
  ADD_AND_PLAY_NEXT: string;
  MOVE_SINGER: string;
  SINGER_MOVED: string;
  PLAY_KARAOKE_TRACK: string;
  PASTE_CODE_REQUEST: string;
  PASTE_CODE: string;
  PASTE_RECEIVED: string;
  APPROVE_SINGER: string;
  WAITING_VIDEOS: string;
  APPROVE_VIDEO: string;
  REJECT_VIDEO: string;
  SINGER_LIST_UPDATED: string;
  RESTART_SONG: string;
  TOGGLE_AUTO_ADVANCE: string;
  AUTO_ADVANCE_STATE_CHANGED: string;
  AUTO_SYNC_STATE_CHANGED: string;
  HOST_SKIP_BACK: string;
  HOST_SKIP_FORWARD: string;
  HOST_SEEK: string;
  SET_INSTANCE_MODE: string;
  LOCAL_SKIP_BACK: string;
  LOCAL_SKIP_FORWARD: string;
  SET_ABSOLUTE_VOLUME: string;
  SET_VOLUME_INCREMENT: string;
  TOGGLE_PAUSE: string;
  PAUSE_STATE_CHANGED: string;
  REQUEST_STATE: string;
  SET_BLOCKED: string;
  ADMIN_TAKE_OVER: string;
}

export type PlayerMode = 'playlist' | 'karaoke';

export interface PlayerScriptSource {
  src: string;
  mode?: PlayerMode;
  snippet?: Element;
  getAttribute(name: string): string | null;
  attributes?: ArrayLike<{ name: string; value: string }>;
}

export interface BasePlayerInstance {
  currentScript: PlayerScriptSource | null;
  core: unknown;
  getHostUrl(): string;
  getProtocol(host?: string): 'http' | 'https';
  init(): Promise<void>;
  setupCoreScript(): Promise<boolean>;
  setupConfigScript(): Promise<boolean>;
}

export interface BasePlayerConstructor {
  new (currentScript: PlayerScriptSource | null): BasePlayerInstance;
  prototype: BasePlayerInstance;
}

export interface FireVPlayerBuildInfo {
  build?: string;
  builds?: Record<string, string>;
  staleFiles?: Array<{ name: string; build?: string }>;
  realBuild?: (b: unknown) => boolean;
  addStaleFile?: (name: string, build?: string) => void;
  loadOwnScript?: (
    url: string,
    name: string,
    opts?: { attrs?: Record<string, string | undefined>; check?: boolean; track?: (el: HTMLScriptElement) => void }
  ) => Promise<boolean>;
  waitForBanter?: (label: string) => Promise<void>;
  loadScript?: (src: string) => Promise<boolean>;
  playerStarting?: boolean;
  startPlayer?: (source: PlayerScriptSource, mode?: PlayerMode | string) => Promise<BasePlayerInstance | undefined>;
  startPlaylistPlayer?: (source: PlayerScriptSource) => Promise<BasePlayerInstance | undefined>;
  startKaraokePlayer?: (source: PlayerScriptSource) => Promise<BasePlayerInstance | undefined>;
  openPlaylist?: () => void;
}

export interface FvpI18nInstance {
  lang: string;
  request: number;
  use(code: string): Promise<string | null>;
  cancel(): void;
  tr(text: string, vars?: Record<string, string | number | undefined>): string;
  lookup(text: string): string | null;
}

export interface FvpI18nConstructor {
  new (loadScript: (name: string) => Promise<unknown>): FvpI18nInstance;
  savedLanguage(): string;
}

export interface FireQRApi {
  make(text: string): string[] | null;
}

export interface SiteBrowserOffer {
  text?: string;
  now?: string;
  add?: string;
  extra?: string;
  note?: string;
  what?: string;
  link?: string;
  token?: string;
}

export interface SiteBrowserMessage {
  from?: string;
  type?: string;
  site?: string;
  id?: string | number;
  name?: string;
  genre?: string;
  stream?: string;
  url?: string;
  title?: string;
  what?: string;
  link?: string;
  token?: string;
  text?: string;
}

export interface FireSiteBrowserInstance {
  open(site: string): Promise<void>;
  moveTo(position: BSVector3): Promise<void>;
  offer(offer: SiteBrowserOffer | null): void;
  destroy(): void;
}

export interface FireSiteBrowserConstructor {
  new (
    core: CoreInstance,
    opts: {
      parent: BSGameObject | null | undefined;
      position: BSVector3;
      onMessage: (msg: SiteBrowserMessage) => void;
      getVolume: () => number;
    }
  ): FireSiteBrowserInstance;
  width(): number;
  height(): number;
}

export interface CoreInstance {
  params: CoreParams;
  urlParams?: URLSearchParams;
  isKaraoke?: boolean;
  blocked?: boolean;
  player?: PlayerStateData | null;
  ws?: unknown;
  allowMature?: boolean;
  allowUntrusted?: boolean;
  autoSync?: boolean;
  captions?: boolean;
  defaultMode?: 'playlist' | 'karaoke';
  modeOverride?: 'playlist' | 'karaoke' | null;
  serverVersion?: string;
  hostUrl: string;
  extraButtonRowNumbers?: number[];
  karaokeSearchOptions?: string[];
  nowPlaying?: NowPlayingInfo | null;
  previewVideo?: VideoItem | null;
  nativeScreen?: unknown;
  youtubeNativeOff?: boolean;
  ytResolver?: ResolverStatus | null;
  tubiLookup?: ResolverStatus | null;
  currentScript?: { attributes?: ArrayLike<{ name: string; value: string }> } | null;
  handPose?: PoseSample | null;
  singerPose?: PoseSample | null;
  singerLayout?: SingerLayout | null;
  viewerResolution?: number | null;

  addMessageListener(fn: (msg: ServerMessage) => void): void;
  removeMessageListener?(fn: (msg: ServerMessage) => void): void;
  setupScript(callback: null, name: string, attrs?: Record<string, string>): Promise<unknown>;
  setupWebsocket?(
    type: string,
    messageCallback?: ((data: string) => void) | null,
    connectedCallback?: () => void,
    closeCallback?: () => void
  ): Promise<void>;
  fixTrackMismatch?(
    state: PlayerStateData | null | undefined,
    data: { track?: VideoItem; newTrackIndex?: number } | null | undefined
  ): boolean;
  assetUrl(file: string): string;
  getProtocol(): string;
  sendMessage(msg: OutgoingMessage): boolean;
  sendBrowserMessage(msg: OutgoingMessage, noAck?: boolean): unknown;
  connected(): boolean;
  requestState(): boolean;
  openPage(url: string): boolean;
  playlistUnavailable?(reason?: string): void;
  showToast(text: string, duration?: number): void;
  banterScene(): BSScene | null;
  isVR(): Promise<boolean>;
  headPose(): HeadPose | null;
  freshHeadPose(): Promise<unknown>;
  positionIsSet(attr: string): boolean;
  makeObject(name: string, opts?: Record<string, unknown>): Promise<BSGameObject>;
  destroyObject(go: BSGameObject): void;
  addComponent<T>(go: BSGameObject, component: T): Promise<T>;
  bsComponent(name: string, settings: Record<string, unknown>, oldName: string, oldArgs: unknown[]): BSBrowserComponent;
  back(): void;
  forward(): void;
  reloadScreen(): void;
  volume(isUp: boolean): void;
  setOwnVolume(value: number): void;
  mute(): void;
  heardVolume?(): number;
  updateHandVolume?(): void;
  setCaptions(on: boolean): void;
  setYouTubeAudio(trackId: string): void;
  setYouTubeCaptions(trackId: string | null, retry?: boolean): void;
  youtubeTracks?(): YouTubeTracksInfo | null;
  youtubeCaptionsMissing(): boolean;
  screenLink?(): string;
  screenResolution?(): number;
  defaultResolution(): number;
  screenResolutionChoices(): number[];
  setScreenResolution(width: number | null): void;
  audioMode(): string;
  setAudioMode(mode: string): void;
  fadeOn(): boolean;
  setFade(fade: 'on' | 'off'): void;
  handPlaceLabel(): string;
  nextHandPlace(): Promise<unknown> | void;
  setModeOverride(mode: 'playlist' | 'karaoke' | null): boolean | null;
  adminTakeOver(): boolean | null;
  liveEnd(serverNow: number): number;
  liveRange(serverNow: number): LiveRange | null;
  liveTimeText(t: number, range: LiveRange, timeCode: (s: number) => string): string;
  atLivePoint(t: number, range: LiveRange): boolean;
  getId(url: string): string | false | null;
  getPlaylistId(urlOrId: string): string | null;
  getListLink?(input: string): string | null;
  getSavedLists?(): SavedListItem[];
  listLabel?(id: string): string;
  startPreview?(video: VideoItem): void;
  stopPreview?(): void;
  tubiResolver?(): Promise<TubiResolver | null>;
}
