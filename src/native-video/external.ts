// External global declarations and narrow interfaces for scripts loaded alongside
// native-video.js: core.js's globals (LAYER_UI, SCREEN_PIXELS_PER_M, SCREEN_WIDTH_M),
// Core, FireYouTubeResolver, and BS Unity VideoPlayer components.

import type {
  BSBrowserComponent,
  BSGameObject,
  BSScene,
  BSVector3,
  OutgoingMessage,
  PlayerStateData,
  SingerLayoutParent,
  VideoItem,
  YouTubeCapsCarry,
  YouTubeCaptionCue,
  YouTubeSoundTrial,
  YouTubeTrackChoice,
  YouTubeTrackEntry
} from '../shared';

export interface UnityVideoPlayer {
  time: number;
  volume: number;
  unityId?: string | number;
  isPlaying?: boolean | string | number;
  isPrepared?: boolean | string | number;
  duration?: number;
  failure?: string | String | null;
  PlayToggle(): void;
  WatchProperties(props: unknown[]): void;
  GetProperty?(prop: unknown): Promise<unknown> | unknown;
}

export interface YouTubeLookupSuccess {
  ok: true;
  n: number;
  url: string;
  m: string;
  height: number;
  title?: string;
  cues?: YouTubeCaptionCue[];
  capsLate?: boolean;
  audioTracks?: YouTubeTrackEntry[];
  audio?: string;
  captionTracks?: YouTubeTrackEntry[];
  caption?: string;
}

export interface YouTubeLookupFailure {
  ok: false;
  reason?: string;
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
  resolve(
    id: string,
    maxHeight: number,
    deadline?: number,
    choice?: YouTubeTrackChoice
  ): Promise<YouTubeLookupResult>;
  seen(m: string | undefined): Promise<YouTubeSeenResult | null>;
}

export interface NativeCoreParams {
  volume?: number | string;
  mute?: string | boolean;
  'native-screen-size'?: string;
  'mip-maps'?: number | boolean | string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface NativeScreenMakeObjectOpts {
  parent?: BSGameObject;
  position?: BSVector3;
  rotation?: BSVector3;
  scale?: BSVector3;
  layer?: number;
}

export interface NativeScreenCore {
  params: NativeCoreParams;
  tempVolume?: number;
  autoSync?: boolean;
  captions?: boolean;
  isKaraoke?: boolean;
  countdownUntil?: number;
  nativeSeekLead?: number;
  player?: PlayerStateData | null;
  previewVideo?: VideoItem | null;
  nativeScreen?: unknown;
  playlistPanel?: { renderSoon(): void } | null;
  ytResolver?: YouTubeResolverApi | null;
  ytSoundNoticed?: Map<string, string>;
  ytAudioPlayed?: Map<string, string>;
  ytCapsCarry?: YouTubeCapsCarry | null;

  inWorld(): boolean;
  modernSdk(): boolean;
  banterScene(): BSScene | null;
  screenTransform(): SingerLayoutParent;
  screenPageSize(): [number, number];
  makeObject(name: string, opts?: NativeScreenMakeObjectOpts): Promise<BSGameObject>;
  destroyObject(go: BSGameObject | null | undefined): void;
  forgetObjects(list: Array<BSGameObject | null | undefined>): void;
  addComponent<T>(go: BSGameObject, component: T): Promise<T>;
  bsComponent(name: 'VideoPlayer', settings: Record<string, unknown>, oldName: string, oldArgs: unknown[]): UnityVideoPlayer;
  bsComponent(name: 'Browser', settings: Record<string, unknown>, oldName: string, oldArgs: unknown[]): BSBrowserComponent;
  bsComponent(name: string, settings: Record<string, unknown>, oldName: string, oldArgs: unknown[]): unknown;
  sendMessage(msg: OutgoingMessage): boolean;
  showToast(text: string, duration?: number): void;
  playFileInBrowser?(link: string, why?: string, reason?: string): void;
  syncSecondScreens(): void;
  applyAudio(force?: boolean): Promise<void> | void;
  youtubeMaxHeight(): number;
  youtubeResolver(): YouTubeResolverApi;
  youtubeSoundTrial?(id: string): YouTubeSoundTrial | null;
  youtubeTrackChoice?(id: string): YouTubeTrackChoice;
  youtubeSoundSettled?(id: string, ok: boolean, trial: YouTubeSoundTrial | null | undefined): void;
  youtubeNativePlayed?(): void;
  dropYouTubeQuality(height?: number): boolean;
  rebuildNativeScreen?(audioOnce?: string | null, observed?: boolean): void;
  setYouTubeCaptions(trackId: string, retry?: boolean, carried?: boolean): void;
  chooseYouTubeTrack(id: string, kind: 'audio' | 'caps', trackId: string): void;
  isStandaloneDevice?(): boolean;
  currentNotice?(): string;
  notifyListeners?(msg: OutgoingMessage): void;
}

declare global {
  // Defined as globals by core.js and looked up at runtime (never bundled into native-video.js).
  const LAYER_UI: number;
  const SCREEN_PIXELS_PER_M: number;
  const SCREEN_WIDTH_M: number;
}
