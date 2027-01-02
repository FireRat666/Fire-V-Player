// Internal state interfaces and the NativeScreenState contract coordinating all
// src/native-video/ modules.

import type {
  BSBrowserComponent,
  BSGameObject,
  BSStyleMap,
  BSVector3,
  BSVector4,
  DetectedMedia,
  VideoItem,
  YouTubeCaptionCue,
  YouTubeSoundTrial,
  YouTubeTrackChoice,
  YouTubeTracksInfo
} from '../shared';
import type { NativeScreenCore, UnityVideoPlayer } from './external';

export type TimerHandle = ReturnType<typeof setTimeout>;
export type IntervalHandle = ReturnType<typeof setInterval>;

export type StatePropName = 'isPlaying' | 'isPrepared' | 'duration' | 'failure';

export interface PlayerStateSnapshot {
  isPrepared: boolean;
  isPlaying: boolean;
  duration: number;
  failure?: string;
}

export interface PendingSync {
  hard: boolean | null;
}

export interface OverlayState {
  key: string;
  karaoke: boolean;
  top: string;
  big: string;
  bottom: string;
}

export interface ScreenUIElement {
  SetStyles(styles: BSStyleMap): void;
}

export interface ScreenUILabel extends ScreenUIElement {
  text?: string;
}

export interface ScreenUIPanel {
  SetBackgroundColor?(color: BSVector4): void;
  CreateVisualElement(parent?: ScreenUIElement): ScreenUIElement | Promise<ScreenUIElement>;
  CreateLabel(text: string | undefined, parent?: ScreenUIElement): ScreenUILabel | Promise<ScreenUILabel>;
}

export interface OverlayPanel {
  go: BSGameObject;
  ui: ScreenUIPanel;
  root: ScreenUIElement;
  top: ScreenUILabel;
  big: ScreenUILabel;
  bottom: ScreenUILabel;
  h: number;
  shown?: boolean;
}

export interface CaptionPanel {
  go: BSGameObject;
  ui: ScreenUIPanel;
  root: ScreenUIElement;
  label: ScreenUILabel;
}

export interface LyricsPanel {
  go: BSGameObject;
  ui: ScreenUIPanel;
  root: ScreenUIElement;
  line: ScreenUILabel;
  next: ScreenUILabel;
}

/** The words on one second screen (see second-words.ts): no root until they're ready, or ever on one they don't fit. */
export interface SecondWords extends Partial<Omit<LyricsPanel, 'ui'>> {
  caption?: ScreenUILabel;
  shown: string;
  /** It can't have a panel (not a flat rectangle), and isn't tried again. */
  refused?: boolean;
}

export interface PageVideoWant {
  play: boolean;
  volume: number;
  seek: number;
  seekN: number;
}

export interface PageVideoReported {
  ready: boolean;
  t: number;
  dur: number;
  paused: boolean;
  ended: boolean;
}

export interface PageVideoLike {
  go: BSGameObject;
  component: BSBrowserComponent;
  want: PageVideoWant;
  reported: PageVideoReported;
  t: number;
  seekAt: number;
  scriptIn: boolean;
  clickedAt: number;
  hellos: number;
  timer?: TimerHandle;
  destroyed?: boolean;
  onFresh?: () => void;
  failure?: string | String | null;
  time: number;
  volume: number;
  PlayToggle(): void;
  setPlaying(play: boolean): void;
  wants(): boolean;
  WatchProperties(): void;
  read(name: StatePropName): boolean | number | undefined;
  textureId(): string | null;
  run(scripts: string[]): void;
  setScript(): string;
  push(): void;
  tick(): void;
  onMessage(e: { detail?: unknown } | null | undefined): void;
  destroy(): void;
}

export type VideoPlayerHandle = UnityVideoPlayer | PageVideoLike;

export function isPageVideo(vp: VideoPlayerHandle): vp is PageVideoLike {
  return typeof (vp as PageVideoLike).read === 'function';
}

export function isPagePlayControl(vp: VideoPlayerHandle): vp is PageVideoLike {
  return typeof (vp as PageVideoLike).setPlaying === 'function';
}

export interface SyncTimePayload {
  currentTrack?: number;
  currentTime?: number | string;
  clientTimestamp?: number | string;
}

export interface PauseStatePayload {
  paused?: boolean;
  currentTime?: number | string;
}

export interface NativeScreenMessage {
  path?: string;
  data?: unknown;
}

export interface NativeScreenState {
  core: NativeScreenCore;
  link: string;
  isDefault: boolean;
  defaultStart: number;
  localStart: number;
  startPending: boolean;
  audioOnce: string | null;
  karaokeUrl?: string;
  youtubeId: string | null;
  bilibili: DetectedMedia | null;
  destroyed: boolean;
  prepared: boolean;
  autoSync: boolean;
  settleLeft: number;
  wantPaused: boolean;
  volume: number;
  muted: boolean;
  baseTime: number;
  baseAt: number;
  lastToggleAt: number;
  pendingSync: PendingSync | null;
  hostSyncPending: boolean;
  holdUntil: number;
  seekLead: number;
  lastJumpAt: number;
  previewed: boolean;
  startedAt: number;
  traceFrom: number;
  traceUntil: number;
  ready: Promise<void>;

  // Dynamic lifecycle fields set during setup, polling, sync, warming, stalls, overlays & captions
  go?: BSGameObject | null;
  pageGo?: BSGameObject | null;
  pageSize?: [number, number];
  vp?: VideoPlayerHandle | null;
  state?: PlayerStateSnapshot | null;
  warned?: boolean;
  wentToBrowser?: boolean;
  soundTrial?: YouTubeSoundTrial | null;
  soundSettled?: boolean;
  maxHeight?: number;
  height?: number;
  m?: string;
  cues?: YouTubeCaptionCue[];
  capsReady?: boolean;
  capsPending?: boolean;
  capsPendingTrack?: string | null;
  capsShown?: string | null;
  lookupN?: number | null;
  capsHeldN?: number | null;
  capsHeldCues?: YouTubeCaptionCue[] | null;
  capsReq?: number;
  tracks?: YouTubeTracksInfo | null;
  madeAt?: number;
  polling?: boolean;
  lastRaw?: number;
  lastTimeAt?: number;
  lastAdvancedAt?: number | null;
  lastMovedAt?: number;
  lastSaid?: string;
  durationTries?: number;
  durationReported?: boolean;
  seenPlaying?: boolean;
  playedOnce?: boolean;
  playedMs?: number;
  smoothMs?: number;
  endedAt?: number | null;
  ipChecks?: number;
  preparedAt?: number;
  stallsDone?: boolean;
  inStall?: boolean;
  stalls?: number[];
  runs?: number;
  lastPlayPauseAt?: number;
  lastWantPaused?: boolean;
  lastSeekAt?: number;
  localOffset?: number | null;
  offsetSynced?: boolean;
  countdownFor?: number | null;
  settling?: boolean;
  resumeSyncPending?: boolean;
  warming?: boolean;
  warmedAt?: number;
  rewindAt?: number;
  rewoundAt?: number;
  rewoundFor?: number | null;
  rewindCancelled?: boolean;
  startFrom?: number;
  startKicks?: number;
  overlay?: OverlayPanel;
  overlayKey?: string;
  overlayBuilding?: boolean;
  overlayDone?: boolean;
  overlayFailed?: boolean;
  secondScreenShown?: string | null;
  captionPanel?: CaptionPanel;
  captionText?: string;
  captionBuilding?: boolean;
  captionsFailed?: boolean;
  lyricsFeed?: import('../lyrics/feed').LyricsFeed;
  lyricsPanel?: LyricsPanel;
  lyricsKey?: string;
  lyricsBuilding?: boolean;
  lyricsFailed?: boolean;
  secondWords?: Map<import('../shared').BSMaterialComponent, SecondWords>;
  stopSizeCheck?: (() => void) | null;

  // Timers
  setupTimer?: TimerHandle;
  pollTimer?: IntervalHandle;
  syncTimer?: IntervalHandle;
  resumeSyncTimer?: TimerHandle;
  countdownTimer?: TimerHandle;
  settleTimer?: TimerHandle;
  readyTimer?: TimerHandle;
  overlayTimer?: IntervalHandle;
  startTimer?: TimerHandle | null;
  rewindTimer?: TimerHandle;

  // Prototype methods (called through `this` / `s` so overrides and test stubs work identically)
  size(): [number, number];
  trace(what: string): void;
  create(): Promise<void>;
  trackChoice(): YouTubeTrackChoice;
  lookupChoice(): YouTubeTrackChoice;
  retryEarlierSound(): boolean;
  soundFailed(): void;
  sdkFailure(): string;
  playerFailed(reason: string): void;
  toBrowser(why?: string, reason?: string): void;
  checkSize(): void;
  startPolling(): void;
  createPage(go: BSGameObject): Promise<void>;
  pageScale(width: number): BSVector3;
  applyResolution(): void;
  findHome(): BSGameObject | null;
  readState(): Promise<void>;
  movedSinceRead(now: number): boolean;
  poll(): Promise<void>;
  watchStalls(now: number): void;
  stuckFor(now: number): number;
  afterStalls(deadStop: boolean): Promise<void>;
  checkAddresses(): Promise<boolean>;
  logSeen(): Promise<void>;
  textureId(): string | null;
  duration(): number;
  playing(): boolean;
  localTime(): number;
  localTimeAt(playing: boolean): number;
  isPreview(): boolean;
  reportDuration(): void;
  currentTrack(): VideoItem | null | undefined;
  reportReadySoon(): void;
  hasPlayed(): boolean;
  overlayState(): OverlayState | null;
  secondScreenPicture(): string | null;
  updateSecondScreens(): void;
  updateOverlay(): void;
  buildOverlay(): Promise<OverlayPanel | null>;
  currentCaption(): string;
  updateCaptions(): void;
  buildCaptions(): Promise<CaptionPanel | null>;
  showOverlay(on: boolean): void;
  holding(): boolean;
  held(): boolean;
  holdFromCore(): void;
  setHold(seconds: number): void;
  roomTime(): number;
  watchRecovery(): void;
  watchStart(since: number, kicks: number): void;
  warmUp(): void;
  scheduleRewind(): void;
  rewindLeft(): number;
  clearHold(): boolean;
  unityVolume(): number;
  applyVolume(): void;
  applyPaused(): void;
  seek(t: number): void;
  requestSync(hard: boolean): void;
  resync(newRun?: boolean): void;
  onSync(data: SyncTimePayload | null | undefined): void;
  handle(msg: NativeScreenMessage | null | undefined): void;
  destroy(): void;
}
