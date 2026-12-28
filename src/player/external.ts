// External global declarations for scripts loaded alongside player.js:
// BasePlayer (base-player.js), YT (YouTube IFrame API), MediaSwitch (media-players.js),
// and the host Banter/Altspace browser messaging bridges on window.

import type {
  ActivePlayer,
  MediaSwitchConstructor,
  MediaSwitchOptions,
  TubiDeviceStream,
  VideoItem,
  YTCaptionTrack,
  YTPlayerInstance,
  YTTranslationLanguage,
  YTVideoData
} from '../shared';

export type {
  ActivePlayer,
  MediaSwitchConstructor,
  MediaSwitchOptions,
  TubiDeviceStream,
  YTCaptionTrack,
  YTPlayerInstance,
  YTTranslationLanguage,
  YTVideoData
};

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
