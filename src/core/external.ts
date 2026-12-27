// Core-specific external global declarations for scripts loaded alongside core.js:
// FireNativeScreen (native-video.js), FireYouTubeResolver (youtube-native.js),
// FireTubiResolver (tubi-native.js), FirePlaylistPanel & ACCENTS (playlist-panel.js),
// Toastify (toastify-js), and browser/Banter window extensions.

import type {
  BSGameObject,
  BSNamespaceBase,
  OutgoingMessage,
  TubiResolver,
  YouTubeTracksInfo
} from '../shared';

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
  bilibili?: unknown;
  maxHeight?: number;
  tracks?: YouTubeTracksInfo | null;
  capsReady?: boolean;
  capsPending?: boolean;
  capsPendingTrack?: string | null;
  capsShown?: string | null;
  lookupN?: number | null;
  capsHeldN?: number | null;
  capsHeldCues?: unknown[] | null;
  capsReq?: number;
  cues?: unknown[];
  audioOnce?: string | null;

  destroy(): void;
  hasPlayed(): boolean;
  isPreview(): boolean;
  localTime(): number;
  localTimeAt(extrapolate?: boolean): number;
  clearHold(): void;
  seek(seconds: number): void;
  applyPaused(): void;
  resync(forceTrack?: boolean): void;
  handle(msg: OutgoingMessage | Record<string, unknown>): void;
  secondScreenPicture(): string | null;
  textureId(): string | null;
  applyResolution(): void;
}

export interface NativeScreenConstructor {
  new (core: unknown, link: string, opts?: NativeScreenOptions): NativeScreenInstance;
}

export interface YouTubeCaptionsResult {
  ok: boolean;
  cues: unknown[];
  caption?: string;
}

export interface YouTubeResolverInstance {
  isReady?: boolean;
  failed?: string | boolean | null;
  captions(videoId: string, trackId: string): Promise<YouTubeCaptionsResult>;
  forget?(videoId: string): void;
  destroy(): void;
}

export interface YouTubeResolverConstructor {
  new (core: unknown): YouTubeResolverInstance;
}

export interface TubiResolverConstructor {
  new (core: unknown): TubiResolver;
  possible(): boolean;
}

export interface PlaylistPanelHandle {
  accent?: string;
  visible?: boolean;
  view?: string;
  failed?: boolean;
  build(): Promise<void> | void;
  open(keepView?: boolean): Promise<void> | void;
  close(): Promise<void> | void;
  toggle(where?: string): Promise<void> | void;
  destroy(): void;
  renderSoon(): void;
  setStatus(text: string, ms?: number): void;
}

export interface PlaylistPanelConstructor {
  new (core: unknown): PlaylistPanelHandle;
}

export interface ToastifyOptions {
  text: string;
  duration: number;
  gravity: string;
  position: string;
  offset: { y: string };
  style: Record<string, string | number>;
}

export type ToastifyFn = (opts: ToastifyOptions) => { showToast(): void };

export interface AccentEntry {
  bright: string;
}

export interface VolumeShareCoreRef {
  applyVolumeScale(): void;
}

export interface CoreVolumeShare {
  scale: number;
  used: boolean;
  cores: Set<VolumeShareCoreRef>;
}

export interface NavigatorUserAgentData {
  platform?: string;
}

declare global {
  const FireNativeScreen: NativeScreenConstructor | undefined;
  const FireYouTubeResolver: YouTubeResolverConstructor | undefined;
  const FireTubiResolver: TubiResolverConstructor | undefined;
  const FirePlaylistPanel: PlaylistPanelConstructor | undefined;
  const Toastify: ToastifyFn | undefined;
  const ACCENTS: Record<string, AccentEntry> | undefined;

  interface Navigator {
    userAgentData?: NavigatorUserAgentData;
  }

  interface Window {
    BS?: BSNamespaceBase & {
      UI?: { prototype?: { CreateKitButton?: unknown } };
      BanterUI?: { prototype?: { CreateKitButton?: unknown } };
    };
    banter?: { openPage?: (url: string) => void };
    openPage?: (url: string) => void;
    __vpSurfaceOwner?: string;
    __fvpVolume?: CoreVolumeShare;
    videoPlayerCore?: unknown;
    cleanupVideoPlayer?: () => void;
    playlistPlayerInstance?: unknown;
    karaokePlayerInstance?: unknown;
    playerInstance?: unknown;
    playlistUiInstance?: unknown;
    karaokeUiInstance?: unknown;
    onYouTubeIframeAPIReady?: (() => void) | null;
  }
}
