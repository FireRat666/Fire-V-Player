// External global declarations for on-demand media player SDKs (hls.js, mpegts.js,
// dash.js, Twitch Embed, Vimeo Player, socket.io, mediasoup-client) and browser fullscreen
// / IntersectionObserver v2 extensions. Looked up as globals at runtime, never bundled.

export interface HlsLoaderTiming {
  start: number;
  first: number;
  end: number;
}

export interface HlsLoaderPhase {
  start: number;
  end: number;
}

export interface HlsLoaderStats {
  aborted: boolean;
  loaded: number;
  retry: number;
  total: number;
  chunkCount: number;
  bwEstimate: number;
  loading: HlsLoaderTiming;
  parsing: HlsLoaderPhase;
  buffering: HlsLoaderTiming;
}

export interface HlsLoaderContext {
  url: string;
  rangeStart?: number;
  rangeEnd?: number;
  responseType?: string;
}

export interface HlsLoaderConfig {
  timeout?: number;
}

export interface HlsLoaderCallbacks {
  onSuccess(
    response: { url: string; data: string | ArrayBuffer; code: number },
    stats: HlsLoaderStats,
    context: HlsLoaderContext,
    networkDetails: Response | null
  ): void;
  onError(
    error: { code: number; text: string },
    context: HlsLoaderContext,
    networkDetails: Response | null,
    stats: HlsLoaderStats
  ): void;
  onTimeout(
    stats: HlsLoaderStats,
    context: HlsLoaderContext,
    networkDetails: Response | null
  ): void;
}

export interface HlsLoaderConstructor {
  new (): {
    stats: HlsLoaderStats;
    load(context: HlsLoaderContext, config: HlsLoaderConfig | null | undefined, callbacks: HlsLoaderCallbacks): void;
    abort(): void;
    destroy(): void;
  };
}

export interface HlsSubtitleTrack {
  lang?: string;
  language?: string;
}

export interface HlsLevelLoadedData {
  details?: { live?: boolean };
}

export interface HlsErrorData {
  fatal?: boolean;
}

export interface HlsConfig {
  liveDurationInfinity?: boolean;
  capLevelToPlayerSize?: boolean;
  ignoreDevicePixelRatio?: boolean;
  loader?: HlsLoaderConstructor;
}

export interface HlsInstance {
  subtitleTracks?: HlsSubtitleTrack[];
  subtitleDisplay: boolean;
  subtitleTrack: number;
  on(event: string, listener: (event: string, data: HlsLevelLoadedData & HlsErrorData) => void): void;
  loadSource(url: string): void;
  attachMedia(el: HTMLMediaElement): void;
  destroy(): void;
}

export interface HlsConstructor {
  new (config?: HlsConfig): HlsInstance;
  isSupported(): boolean;
  Events: {
    LEVEL_LOADED: string;
    SUBTITLE_TRACKS_UPDATED: string;
    ERROR: string;
  };
}

export interface MpegTsMediaDataSource {
  type: string;
  isLive: boolean;
  url: string;
}

export interface MpegTsConfig {
  liveBufferLatencyChasing?: boolean;
  lazyLoad?: boolean;
  enableStashBuffer?: boolean;
}

export interface MpegTsPlayer {
  on(event: string, listener: (...args: unknown[]) => void): void;
  attachMediaElement(el: HTMLMediaElement): void;
  load(): void;
  destroy(): void;
}

export interface MpegTsGlobal {
  isSupported(): boolean;
  createPlayer(mediaDataSource: MpegTsMediaDataSource, config?: MpegTsConfig): MpegTsPlayer;
  Events: {
    ERROR: string;
  };
}

export interface DashTextTrack {
  lang?: string;
  language?: string;
}

export interface DashErrorEvent {
  error?: {
    code?: number;
    message?: string;
  };
}

export interface DashPlayer {
  updateSettings(settings: { debug: { logLevel: number }; streaming: { abr: { limitBitrateByPortal: boolean } } }): void;
  on(event: string, listener: (e: DashErrorEvent) => void): void;
  isDynamic(): boolean;
  initialize(el: HTMLMediaElement, url: string, autoPlay: boolean): void;
  getTracksFor(type: string): DashTextTrack[] | null | undefined;
  enableText(enable: boolean): void;
  setTextTrack(index: number): void;
  reset(): void;
}

export interface DashJsGlobal {
  supportsMediaSource(): boolean;
  Debug: {
    LOG_LEVEL_WARNING: number;
  };
  MediaPlayer: {
    (): { create(): DashPlayer };
    events: {
      STREAM_INITIALIZED: string;
      TEXT_TRACKS_ADDED: string;
      ERROR: string;
    };
  };
}

export interface TwitchPlayerOptions {
  width: string;
  height: string;
  autoplay: boolean;
  muted: boolean;
  parent: string[];
  channel?: string;
  video?: string;
  time?: string;
}

export interface TwitchPlayerInstance {
  addEventListener(event: string, listener: () => void): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setChannel(channel: string): void;
  setVideo(video: string): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  isPaused(): boolean;
  getMuted(): boolean;
  getDuration(): number;
  getCurrentTime(): number;
  getEnded?(): boolean;
}

export interface TwitchPlayerConstructor {
  new (elementId: string, options: TwitchPlayerOptions): TwitchPlayerInstance;
  READY: string;
  PLAYING: string;
  PAUSE: string;
  ENDED?: string;
  OFFLINE?: string;
  ONLINE?: string;
}

export interface TwitchNamespace {
  Player?: TwitchPlayerConstructor;
}

export interface VimeoPlayerOptions {
  url: string;
  autoplay: boolean;
  controls: boolean;
  muted: boolean;
  dnt: boolean;
  title: boolean;
  byline: boolean;
  portrait: boolean;
}

export interface VimeoTextTrack {
  language?: string;
  kind?: string;
}

export interface VimeoPlayerInstance {
  on(event: 'loaded', listener: () => void): void;
  on(event: 'timeupdate', listener: (data: { seconds: number }) => void): void;
  on(event: 'playing' | 'pause' | 'ended', listener: () => void): void;
  on(event: 'error', listener: (e: { message?: string } | null | undefined) => void): void;
  play(): Promise<void>;
  pause(): Promise<void>;
  setCurrentTime(seconds: number): Promise<number>;
  getDuration(): Promise<number>;
  setPlaybackRate(rate: number): Promise<number>;
  setVolume(volume: number): Promise<number>;
  setMuted(muted: boolean): Promise<boolean>;
  disableTextTrack(): Promise<void>;
  getTextTracks(): Promise<VimeoTextTrack[]>;
  enableTextTrack(language?: string, kind?: string): Promise<VimeoTextTrack>;
  destroy(): Promise<void>;
}

export interface VimeoPlayerConstructor {
  new (element: HTMLElement, options: VimeoPlayerOptions): VimeoPlayerInstance;
}

export interface VimeoNamespace {
  Player: VimeoPlayerConstructor;
}

export interface SdqSocket {
  on(event: 'message', listener: (m: { type?: string } | null | undefined) => void): void;
  on(event: 'newProducer' | 'producerClosed', listener: (m: { kind?: string } | null | undefined) => void): void;
  on(event: 'disconnect', listener: () => void): void;
  on(event: string, listener: (e: unknown) => void): void;
  emit(type: string, data: unknown, callback: (err: unknown, answer: unknown) => void): void;
  close(): void;
}

export type SdqIoFn = (origin: string, opts: { reconnection: boolean }) => SdqSocket;

export interface MediasoupConsumer {
  track?: MediaStreamTrack | null;
  close(): void;
}

export interface MediasoupConsumeParams {
  id: string;
  producerId: string;
  kind: string;
  rtpParameters: unknown;
}

export interface MediasoupRecvTransport {
  on(
    event: 'connect',
    listener: (params: { dtlsParameters: unknown }, done: () => void, fail: (err: unknown) => void) => void
  ): void;
  on(event: 'connectionstatechange', listener: (state: string) => void): void;
  consume(params: MediasoupConsumeParams): Promise<MediasoupConsumer>;
  close(): void;
}

export interface MediasoupDevice {
  rtpCapabilities: unknown;
  load(opts: { routerRtpCapabilities: unknown }): Promise<void>;
  createRecvTransport(params: unknown): MediasoupRecvTransport;
}

export interface MediasoupClientGlobal {
  Device: new () => MediasoupDevice;
}

export interface SoundCloudWidget {
  bind(event: 'ready' | 'play' | 'pause' | 'finish' | 'error', listener: () => void): void;
  bind(event: 'playProgress', listener: (e: { currentPosition: number }) => void): void;
  play(): void;
  pause(): void;
  seekTo(ms: number): void;
  setVolume(volume: number): void;
  getDuration(callback: (ms: number) => void): void;
  getPosition(callback: (ms: number) => void): void;
  isPaused(callback: (paused: boolean) => void): void;
  getCurrentSound(callback: (sound: { policy?: string; media?: { transcodings?: Array<{ format?: { protocol?: string } }> } } | null) => void): void;
}

export interface MixcloudEvent<T extends unknown[] = []> {
  on(listener: (...args: T) => void): void;
}

export interface MixcloudWidget {
  ready: Promise<unknown>;
  events: {
    progress: MixcloudEvent<[position: number, duration: number]>;
    play: MixcloudEvent;
    pause: MixcloudEvent;
    ended: MixcloudEvent;
    error: MixcloudEvent;
  };
  play(): Promise<unknown>;
  pause(): Promise<unknown>;
  seek(seconds: number): Promise<boolean | void>;
  getPosition(): Promise<number>;
  getDuration(): Promise<number>;
  setVolume?(volume: number): unknown;
}

declare global {
  const Hls: HlsConstructor;
  const mpegts: MpegTsGlobal;
  const dashjs: DashJsGlobal;
  const Twitch: TwitchNamespace;
  const Vimeo: VimeoNamespace;

  interface Window {
    Hls?: HlsConstructor;
    mpegts?: MpegTsGlobal;
    dashjs?: DashJsGlobal;
    Twitch?: TwitchNamespace;
    Vimeo?: VimeoNamespace;
    SC?: { Widget(frame: HTMLIFrameElement): SoundCloudWidget };
    Mixcloud?: { PlayerWidget(frame: HTMLIFrameElement): MixcloudWidget };
    io?: SdqIoFn;
    mediasoupClient?: MediasoupClientGlobal;
  }

  interface Document {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  }

  interface IntersectionObserverInit {
    trackVisibility?: boolean;
    delay?: number;
  }

  interface IntersectionObserverEntry {
    readonly isVisible?: boolean;
  }
}
