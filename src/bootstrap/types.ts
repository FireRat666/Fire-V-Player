// Shared types for the bootstrap scripts (playlist-player.js, snippet.js, base-player.js,
// playlist.js, karaoke.js).

import type {
  BasePlayerInstance,
  CoreParams,
  OutgoingMessage,
  PlayerMode,
  PlayerScriptSource
} from '../shared';

export type { BasePlayerInstance, PlayerMode, PlayerScriptSource };

export interface AppConfig {
  HOST_URL?: string | string[];
  resolveHostUrl?: (host: string | string[] | undefined) => string;
}

export interface BasePlayerCore {
  hostUrl: string;
  hostProtocol?: 'http' | 'https';
  parseParams(script: PlayerScriptSource | null): void;
  setupCommandsScript(): Promise<unknown>;
  init(): Promise<void>;
}

export interface LaunchedPlayerCore extends BasePlayerCore {
  params: CoreParams;
  tempVolume?: number;
  defaultMode?: PlayerMode;
  modeOverride?: PlayerMode | null;
  isKaraoke?: boolean;
  allowUntrusted?: boolean;
  allowMature?: boolean;
  instanceRoomUnknown?: boolean;
  modeStateRead?: boolean;
  destroyed?: boolean;
  blocked?: boolean;
  openPlaylist?(where?: string): void;

  loadModeOverride(): Promise<PlayerMode | null>;
  setupWebsocket(
    type: string,
    messageCallback?: ((data: string) => void) | null,
    connectedCallback?: () => void
  ): Promise<void>;
  parseMessage(data: string): void;
  sendMessage(msg: OutgoingMessage): boolean;
  getMode(): PlayerMode;
  worldRoomQuery(): string;
  loadCaptionsPref(): boolean | string;
  loadResolutionPref(): void;
  setupScript(callback: null, name: string, attrs?: Record<string, string>): Promise<unknown>;
  inWorld(): boolean;
  setupBrowserElement(url: string): Promise<void>;
  setupJoinLeaveButton(): Promise<void>;
  shouldUsePlaylistPanel(): boolean;
  setupPlaylistPanel(): Promise<void>;
  watchModeOverride(): void;
  readModeOverride(): PlayerMode | null;
  switchMode(mode: PlayerMode): Promise<void>;
  retryModeOverride(): Promise<void>;
}

export interface LaunchedPlayerInstance extends BasePlayerInstance {
  core: LaunchedPlayerCore;
  ready: Promise<void>;
}

declare global {
  interface Window {
    APP_CONFIG?: AppConfig;
  }
}
