// External global declarations for scripts loaded alongside player.js:
// BasePlayer (base-player.js), YT (YouTube IFrame API), MediaSwitch (media-players.js),
// and the host Banter/Altspace browser messaging bridges on window.

import type { VideoItem } from '../shared';

export interface BasePlayerInstance {
  currentScript: HTMLScriptElement | null;
  core: unknown;
  getHostUrl(): string;
  getProtocol(host?: string): 'http' | 'https';
  init(): Promise<void>;
  setupCoreScript(): Promise<boolean>;
  setupConfigScript(): Promise<boolean>;
}

export interface BasePlayerConstructor {
  new (currentScript: HTMLScriptElement | null): BasePlayerInstance;
  prototype: BasePlayerInstance;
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

export interface YTEvent<T = unknown> {
  target?: YTPlayerInstance;
  data: T;
}

export interface YTPlayerVars {
  playsinline: number;
  autoplay: number;
  disablekb: number;
  controls: number;
  modestbranding: boolean;
  cc_load_policy: number;
  cc_lang_pref: string;
  iv_load_policy: number;
  origin: string;
  start: number;
  vq: string;
}

export interface YTPlayerEvents {
  onStateChange?: (event: YTEvent<number>) => void;
  onError?: (event: YTEvent<number>) => void;
  onPlaybackQualityChange?: (event: YTEvent<string>) => void;
  onApiChange?: (event: YTEvent<unknown>) => void | Promise<void>;
  onReady?: (event: YTEvent<unknown>) => void;
}

export interface YTPlayerOptions {
  height: number;
  width: number;
  videoId?: string | false | null;
  playerVars: YTPlayerVars;
  events: YTPlayerEvents;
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

export interface YTPlayerConstructor {
  new (elementOrId: string | HTMLElement, options: YTPlayerOptions): YTPlayerInstance;
}

export interface YTNamespace {
  Player: YTPlayerConstructor;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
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

export interface BanterAppBridge {
  sendMessage?: (channel: string, data: string) => void;
}

declare global {
  const BasePlayer: BasePlayerConstructor;
  const YT: YTNamespace;
  const MediaSwitch: MediaSwitchConstructor | undefined;

  interface Window {
    MediaSwitch?: MediaSwitchConstructor;
    O?: BanterAppBridge;
    bantermessage?: (msg: string) => void;
    seek?: (time: number) => string | undefined;
  }
}
