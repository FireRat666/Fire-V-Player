// Internal types for public/tubi-native.js: narrow Core interface, browser component,
// pending requests, cache entries, and FireTubiResolver instance contract.

import type {
  BSBrowserComponent,
  BSBrowserMessageEvent,
  BSGameObject,
  BSVector3,
  SingerLayoutParent,
  TubiResolver,
  TubiSeriesResult,
  TubiStreamResult
} from '../shared';
import type { TubiResultMessage } from './messages';

export interface TubiBrowserComponent extends BSBrowserComponent {
  volume?: number;
}

export interface TubiNativeCore {
  hostUrl: string;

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
  ): TubiBrowserComponent;
}

export type TubiAskRequest =
  | { type: 'search'; term: string }
  | { type: 'stream'; kind: 'movie' | 'episode'; id: string }
  | { type: 'series'; id: string; season?: number };

export type TubiPendingPayload =
  | TubiResultMessage
  | { ok: false; reason: string };

export interface TubiPendingRequest {
  resolve: (msg: TubiPendingPayload) => void;
  timer: ReturnType<typeof setTimeout>;
}

export type TubiCachedAnswer = TubiStreamResult | TubiSeriesResult;

export interface TubiCacheEntry {
  at: number;
  answer: TubiCachedAnswer;
}

export interface TubiSearchItem {
  id: string;
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  description: string;
  source: 'tubi';
  mature: boolean;
}

export interface TubiResolverInternal extends TubiResolver {
  core: TubiNativeCore;
  n: number;
  pending: Map<number, TubiPendingRequest>;
  cache: Map<string, TubiCacheEntry>;
  readyWaiters: Array<(ok: boolean) => void>;
  isReady: boolean;
  failed: string | null;
  failedAt?: number;
  createdAt: number;
  readyTimer: ReturnType<typeof setTimeout>;
  injectTimer?: ReturnType<typeof setTimeout>;
  idleTimer?: ReturnType<typeof setTimeout>;
  resting?: boolean;
  ready: Promise<void>;
  go?: BSGameObject | null;
  component?: TubiBrowserComponent | null;
  destroyed?: boolean;

  scriptUrl(): string;
  create(): Promise<void>;
  giveUp(reason: string): void;
  whenReady(): Promise<boolean>;
  restWhenIdle(): void;
  onMessage(e: BSBrowserMessageEvent): void;
  ask(request: TubiAskRequest, timeoutMs: number): Promise<TubiPendingPayload>;
  cached(key: string, ms: number): TubiCachedAnswer | null;
  search(term: string): Promise<TubiSearchItem[] | null>;
  stream(link: string): Promise<TubiStreamResult>;
  series(link: string): Promise<TubiSeriesResult | null>;
  destroy(): void;
}
