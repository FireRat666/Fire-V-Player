// Internal types shared across the media-players modules.

import type { TubiDeviceStream } from '../shared';
import type {
  MediasoupConsumer,
  MediasoupRecvTransport,
  SdqSocket,
  TwitchPlayerInstance
} from './external';

export interface BaseMediaSourceOptions {
  container: HTMLElement;
  link?: string;
  captions?: boolean;
  onDuration?: (seconds: number) => void;
  stale?: boolean;
}

export interface MediaSourceOptions extends BaseMediaSourceOptions {
  container: HTMLElement;
  link: string;
  start: number;
  volume: number;
  muted: boolean;
  captions: boolean;
  title: string;
  thumbnail: string;
  onDuration: (seconds: number) => void;
  onError: (message: string, notice?: boolean) => void;
  requestClick: () => void;
  /** The site's player won't start: it's shown, and can be clicked, as it may ask something only the viewer can answer. */
  showPage?: () => void;
  deviceStream?: (link: string) => Promise<TubiDeviceStream | null>;
  allowMature?: () => boolean;
  stale?: boolean;
}

export interface VideoLoadMedia {
  type: string;
  live?: boolean;
  url?: string;
  noReferrer?: boolean;
}

export interface RatingApiResponse {
  mature?: boolean;
  error?: string;
}

export interface StreamApiResponse {
  url?: string;
  error?: string;
  mature?: boolean;
  live?: boolean;
  type?: string;
  audio?: boolean;
  noReferrer?: boolean;
}

export interface TwitchOwner {
  mine(): boolean;
  live: boolean;
  channel: string;
  offline?: boolean;
  ended?: boolean;
  opts: MediaSourceOptions;
  onReady(): void;
  onPlaying(): void;
  setPlaying(on: boolean): void;
}

export interface TwitchEmbedState {
  player: TwitchPlayerInstance | null;
  div: HTMLDivElement | null;
  ready: boolean;
  owner: TwitchOwner | null;
  key: string;
  loaded: string;
}

export interface SdqRunState {
  consumers: Record<string, MediasoupConsumer>;
  busy: Record<string, boolean>;
  closed: Record<string, boolean>;
  socket?: SdqSocket;
  transport?: MediasoupRecvTransport;
  rejoin?: ReturnType<typeof setTimeout>;
  poll?: ReturnType<typeof setInterval>;
}

export interface NowPlayingEntry {
  link: string;
  text: string;
}
