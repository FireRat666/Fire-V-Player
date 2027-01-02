// Internal types for public/youtube-native.js: narrow Core interface, browser holders,
// pending requests, cache entries, and FireYouTubeResolver instance contract.

import type {
  BSBrowserComponent,
  BSBrowserMessageEvent,
  BSGameObject,
  BSVector3,
  NativeScreenInstance,
  SingerLayoutParent,
  YouTubeCapsCarry,
  YouTubeCaptionCue,
  YouTubeCaptionsResult,
  YouTubeLookupFailure,
  YouTubeLookupResult,
  YouTubeLookupSuccess,
  YouTubeSeenResult,
  YouTubeTrackChoice,
  YouTubeTrackEntry
} from '../shared';
import type {
  YtLateCaptionsMessage,
  YtResolveOutMessage,
  YtResultMessage
} from './messages';

export interface YouTubeBrowserComponent extends BSBrowserComponent {
  volume?: number;
}

export interface YouTubeNativeCoreParams {
  'youtube-po-token'?: string | null;
  'youtube-block-test'?: string | null;
  [key: string]: string | number | boolean | null | undefined;
}

export interface YouTubeNativeCore {
  params: YouTubeNativeCoreParams;
  hostUrl: string;
  nativeScreen?: NativeScreenInstance | null;
  ytCapsCarry?: YouTubeCapsCarry | null;
  playlistPanel?: { renderSoon(): void } | null;

  getProtocol(): string;
  screenTransform(): SingerLayoutParent;
  makeObject(name: string, opts?: { position?: BSVector3; scale?: BSVector3 }): Promise<BSGameObject>;
  destroyObject(go: BSGameObject): void;
  addComponent<T>(go: BSGameObject, component: T): Promise<T>;
  bsComponent(
    name: 'Browser',
    settings: Record<string, unknown>,
    oldName: string,
    oldArgs: unknown[]
  ): YouTubeBrowserComponent;
  chooseYouTubeTrack(id: string, kind: 'audio' | 'caps', trackId: string): void;
}

export interface YouTubeBrowserHolder {
  go?: BSGameObject | null;
  component?: YouTubeBrowserComponent | null;
  over?: boolean;
}

export interface SecondBrowserHolder extends YouTubeBrowserHolder {
  go: BSGameObject | null;
  component: YouTubeBrowserComponent | null;
  ready: boolean;
  over: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

export type PendingResultPayload =
  | YtResultMessage
  | { ok: false; reason: string; unplayable?: boolean; live?: boolean; shorts?: boolean; botCheck?: boolean; pot?: string };

export interface PendingRequest {
  resolve: (msg: PendingResultPayload) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface CachedLookup {
  at: number;
  answer: YouTubeLookupSuccess;
}

export interface YouTubeResolverInternal extends YouTubeBrowserHolder {
  core: YouTubeNativeCore;
  n: number;
  pending: Map<number, PendingRequest>;
  cache: Map<string, CachedLookup>;
  freshIds: Set<string>;
  generations: Map<string, number>;
  awaitingName: Map<number, YouTubeCaptionCue[] | null>;
  readyWaiters: Array<(ok: boolean) => void>;
  isReady: boolean;
  failed: string | null;
  createdAt: number;
  readyTimer: ReturnType<typeof setTimeout>;
  injectTimer?: ReturnType<typeof setTimeout>;
  idleTimer?: ReturnType<typeof setTimeout>;
  resting?: boolean;
  wakes?: number;
  reopened?: boolean;
  potFailed?: boolean;
  ready: Promise<void>;
  destroyed?: boolean;
  blockTested?: boolean;
  endBlockTest?: () => void;
  second?: SecondBrowserHolder;

  scriptUrl(): string;
  create(): Promise<void>;
  makeBrowser(
    holder: YouTubeBrowserHolder,
    name: string,
    settings: Record<string, unknown>,
    onMessage: (e: BSBrowserMessageEvent) => void
  ): Promise<void>;
  loader(): string;
  inject(): void;
  handshake(): void;
  giveUp(reason: string): void;
  whenReady(): Promise<boolean>;
  restWhenIdle(): void;
  testBlock(id: string): Promise<void>;
  removeSecond(second: SecondBrowserHolder): void;
  pageMessage(e: BSBrowserMessageEvent): YtResolveOutMessage | null;
  onMessage(e: BSBrowserMessageEvent): void;
  resolve(id: string, maxHeight: number, deadline?: number, choice?: YouTubeTrackChoice): Promise<YouTubeLookupResult>;
  allowsPoToken(): boolean;
  generation(id: string): number;
  ask(
    id: string,
    maxHeight: number,
    key: string,
    retried: boolean,
    deadline: number | undefined,
    audio: string,
    caps: string
  ): Promise<YouTubeLookupResult>;
  lateCaptions(msg: YtLateCaptionsMessage): void;
  cleanTracks(list: unknown): YouTubeTrackEntry[];
  captions(id: string, caps: string): Promise<YouTubeCaptionsResult>;
  cleanCues(list: unknown): YouTubeCaptionCue[];
  forget(id: string): void;
  seen(m: string | undefined): Promise<YouTubeSeenResult | null>;
  playlistBase(): string;
  shortName(m: string, deadline?: number): Promise<string | null>;
  noTimeToShorten(): YouTubeLookupFailure;
  remember(key: string, answer: YouTubeLookupSuccess): void;
  destroy(): void;
}
