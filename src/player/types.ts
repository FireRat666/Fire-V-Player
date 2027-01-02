// Internal state interfaces, incoming message payloads, and the PlayerState contract
// coordinating all src/player/ modules.

import type {
  CoreInstance,
  LyricsMode,
  NowPlayingInfo,
  OutgoingMessage,
  PlayerStateData,
  VideoItem
} from '../shared';
import type {
  ActivePlayer,
  BasePlayerInstance,
  TubiDeviceStream,
  YTCaptionTrack,
  YTEvent,
  YTPlayerInstance,
  YTPlayerVars
} from './external';

export type TimerHandle = ReturnType<typeof setTimeout>;
export type IntervalHandle = ReturnType<typeof setInterval>;

export interface SpaceFrame {
  origin: string;
  target: string;
  buffer: string[];
  listener: ((message: string) => void) | null;
}

export interface StallState {
  link?: string;
  lastTime: number | null;
  lastProgress: number;
  stage: number;
  playedLink?: string | null;
  askedClick?: string | null;
}

export interface PausedFrameState {
  link: string;
  start: number | null;
  skip: number;
}

export interface PlayerFailure {
  link: string;
  message: string;
}

export interface LiveReportsState {
  link: string;
  count: number;
}

export interface TubiAskEntry {
  resolve: (result: TubiDeviceStream | null) => void;
  timer: TimerHandle;
}

export interface PlayerCoreParams {
  position?: string;
  rotation?: string;
  scale?: string;
  volume: number;
  mute?: string | boolean;
  start?: string | number;
  youtube?: string;
  instance?: string;
  'legacy-instance'?: string;
  'world-instance'?: string;
  'world-legacy-instance'?: string;
  playlist?: string;
  playlists?: string;
  'spatial-toasts'?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface PlayerCore extends Omit<CoreInstance, 'params'> {
  params: PlayerCoreParams;
  lyrics?: LyricsMode;
  urlParams?: URLSearchParams;
  setupWebsocket(
    type: string,
    messageCallback?: ((data: string) => void) | null,
    connectedCallback?: () => void,
    closeCallback?: () => void
  ): Promise<void>;
  fixTrackMismatch(
    state: PlayerStateData | null | undefined,
    data: { track?: VideoItem; newTrackIndex?: number } | null | undefined
  ): boolean;
}

export interface TrackChangedData {
  playlist?: VideoItem[];
  newTrackIndex: number;
  newLastStartTime: number;
  paused?: boolean;
  newCurrentTime?: number;
  track?: VideoItem;
}

export interface PlaybackUpdateData {
  type?: string;
  video?: PlayerStateData;
}

export interface PlaylistUpdatedData {
  playlist: VideoItem[];
  currentTrack: number;
}

export interface ItemRemovedData {
  index: number;
  newCurrentTrack: number;
}

export interface ItemAppendedData {
  video: VideoItem;
}

export interface ItemInsertedData {
  index: number;
  video: VideoItem;
}

export interface ItemMovedData {
  oldIndex: number;
  newIndex: number;
  newCurrentTrack: number;
}

export interface ItemReplacedData {
  index: number;
  newVideo: VideoItem;
}

export interface ReadyStartData {
  link?: string;
  newLastStartTime: number;
  newCurrentTime: number;
}

export interface LivePositionData {
  link?: string;
  newLastStartTime: number;
  newCurrentTime: number;
  liveStart: number;
}

export interface HostSeekData {
  newLastStartTime: number;
  newCurrentTime: number;
  paused?: boolean;
  skipped?: number | string | null;
  seek?: boolean;
}

export interface PauseStateChangedData {
  paused: boolean;
  currentTime: number;
  lastStartTime: number;
}

export interface SyncTimeData {
  currentTime: number;
  clientTimestamp: number;
}

export interface ScreenNoticeData {
  text?: unknown;
}

export interface TubiStreamResultData {
  n?: number;
  ok?: boolean;
  url?: string;
  mature?: boolean;
}

export interface CaptionTrackData {
  videoId?: unknown;
  id?: unknown;
}

export interface NowPlayingData {
  link?: unknown;
  text?: unknown;
  start?: number;
}

export interface IncomingPlayerMessage {
  path?: string;
  data?: unknown;
  id?: string;
  km?: boolean;
  cc?: boolean;
  ly?: LyricsMode;
  type?: string;
}

export interface PlayerBrowserMessageEvent {
  detail?: {
    message?: string;
  };
}

export interface PlayerState extends BasePlayerInstance {
  core: PlayerCore;
  pendingTrackChange: TrackChangedData | null;
  loadingTimer?: IntervalHandle;
  isResumingFromPassthrough?: boolean;
  resumeSyncPending?: boolean;
  resumeSyncTimer?: TimerHandle;
  startSyncPasses?: number;
  initialSyncComplete?: boolean;
  currentTime?: number;
  syncTimeout?: TimerHandle | null;
  driftHistory?: number[];
  latencyHistory?: number[];
  maxHistoryPoints?: number;
  syncIntervalMs?: number;
  largeDriftReadings?: number;
  autoSync?: boolean;
  browserQueue?: string[];
  statusElement?: HTMLDivElement;
  statusTextElement?: HTMLDivElement;
  driftGraphElement?: HTMLDivElement;
  latencyGraphElement?: HTMLDivElement;
  yt?: YTPlayerInstance;
  pendingYt?: YTPlayerInstance | null;
  ytReady?: boolean;
  player?: ActivePlayer;
  readyToPlay?: boolean;
  isPlayerStarted?: boolean;
  playerData?: PlayerStateData;
  currentVideo?: VideoItem | null;
  previewVideo?: VideoItem | null;
  lastUrl?: string | null;
  stalledRebuild?: string;
  backupRequested?: string;
  unplayableLink?: string;
  failure?: PlayerFailure | null;
  /** The link whose site's player is left to the viewer to click (see MediaSwitch's showPage). */
  shownLink?: string;
  nowPlaying?: NowPlayingInfo | null;
  clockSkew?: number;
  tubiAsks?: Map<number, TubiAskEntry>;
  tubiAskN?: number;
  stall?: StallState;
  liveJumped?: string | null;
  livePending?: string | null;
  liveReportTimer?: TimerHandle;
  liveRetryTimer?: TimerHandle;
  liveReports?: LiveReportsState;
  captionsTimer?: TimerHandle;
  lyricsFeed?: import('../lyrics/feed').LyricsFeed;
  lyricsUp?: boolean;
  lyricsTimer?: IntervalHandle;
  lyricsClock?: { read: number; at: number };
  lyricsEl?: HTMLDivElement;
  captionCheckTimer?: TimerHandle;
  captionsApplied?: string | null;
  chosenCaptions?: Map<string, string>;
  captionsReported?: string;
  captionAnswerDue?: boolean;
  audioApiLogged?: boolean;
  audioApiFailLogged?: boolean;
  holdTimer?: IntervalHandle | null;
  holdUntil?: number;
  holdLoaded?: (() => void) | null;
  countdownEl?: HTMLDivElement | null;
  countdownHideTimer?: TimerHandle;
  loadingEl?: HTMLDivElement | null;
  loadedLink?: string | null;
  loadingFor?: string | null;
  loadingSince?: number;
  pausedFrame?: PausedFrameState | null;
  pausedFrameTimer?: TimerHandle;
  spatialUpdateTimeout?: TimerHandle;

  // Methods on Player.prototype (invoked via instance so tests can replace individual methods)
  init(): Promise<void>;
  setupBrowserMessaging(): void;
  worldLog(text: string, warn?: boolean, notice?: string): void;
  sendBrowserMessage(msg: OutgoingMessage | Record<string, unknown>): void;
  setupVisibilityHandler(): void;
  setupStatusDisplay(): void;
  waitFor(seconds: number): Promise<void>;
  playPlaylist(shouldClear?: boolean): void;
  onYouTubeIframeAPIReady(start?: number | string): void;
  askWorldForTubiStream(link: string): Promise<TubiDeviceStream | null>;
  youTubePlayerVars(start?: number | string): YTPlayerVars;
  youTubeQuality(): string;
  onYouTubeState(event: YTEvent<number>): void;
  onYouTubeError(event: YTEvent<number>): void;
  onYouTubeQuality(event: YTEvent<string>): void;
  startStallWatch(): void;
  checkStall(): void;
  isLiveTrack(video?: VideoItem | null): boolean;
  liveUnsynced(video?: VideoItem | null): boolean;
  startAt(video: VideoItem | null | undefined, t?: number): number | undefined;
  seekLiveEdge(): void;
  reportLivePosition(): void;
  worldTime(): number;
  rebuildYouTube(): void;
  startPlaying(): void;
  playInitialSync(): void;
  durationText(seconds: number, clock?: boolean): string;
  drainBrowserMessages(): void;
  clickMiddle(): void;
  reportMediaDuration(link: string, seconds: number): void;
  startPlayerOrNot(): void;
  seek(time: number): string | undefined;
  applyNowPlaying(np: NowPlayingInfo | null): void;
  parseMessage(msg: string): void;
  updateGraphDisplay(currentDrift: number, currentLatency: number): void;
  applyCaptions(force?: boolean): void;
  discoverCaptionTracks(tries: number): void;
  pickCaptionTrack(tries: number): void;
  writeCaptionTrack(
    p: ActivePlayer,
    videoId: string,
    list: YTCaptionTrack[],
    track: YTCaptionTrack,
    shown?: YTCaptionTrack
  ): void;
  captionTrackId(t: YTCaptionTrack | null | undefined): string;
  reportCaptionTracks(
    videoId: string,
    list: YTCaptionTrack[],
    shown: YTCaptionTrack | null,
    translated: boolean
  ): void;
  logAudioApi(p: ActivePlayer | YTPlayerInstance): void;
  applyTrackChange(data: TrackChangedData): void;
  holdStart(seconds: number): void;
  hasTrackLoaded(video?: VideoItem | null): boolean;
  endHold(): void;
  loadedSome(): boolean;
  showCountdown(number: number | null, singer?: string | null, title?: string): void;
  updateLoading(): void;
  updateLyrics(): void;
  hideCountdown(): void;
  syncAfterLoad(passes?: number): void;
  restartLoading(): void;
  applyPreview(video: VideoItem | null): void;
  playVidya(
    currentTrack: number,
    currentTime?: number,
    force?: boolean,
    volume?: number,
    track?: VideoItem
  ): void;
  scheduleNextSync(): void;
  enableAutoSync(): void;
  disableAutoSync(fromManualSkip?: boolean): void;
  showPausedFrame(video: VideoItem, start?: number): void;
  holdPausedAt(time: number, seek?: boolean): void;
  endPausedFrame(pause: boolean): void;
  setMute(): void;
  setVolume(type?: string): void;
  setupYoutubeScript(start?: number | string): Promise<Event>;
}

export interface PlayerConstructor {
  new (): PlayerState;
  prototype: PlayerState;
}
