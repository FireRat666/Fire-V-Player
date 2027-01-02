// FireTubiResolver class for public/tubi-native.js: keeps a hidden tubitv.com browser
// in the world and delegates search, stream, and series lookups through instance methods.

import type {
  BSBrowserMessageEvent,
  BSGameObject,
  TubiSeriesResult,
  TubiStreamResult
} from '../shared';
import * as browserMod from './native-browser';
import { READY_TIMEOUT_MS, SCRIPT_VERSION, nativeErrorText } from './native-constants';
import * as lookupMod from './native-lookup';
import type {
  TubiAskRequest,
  TubiBrowserComponent,
  TubiCacheEntry,
  TubiCachedAnswer,
  TubiNativeCore,
  TubiPendingPayload,
  TubiPendingRequest,
  TubiResolverInternal,
  TubiSearchItem
} from './native-types';

export class FireTubiResolver implements TubiResolverInternal {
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

  constructor(core: TubiNativeCore) {
    this.core = core;
    this.n = 0;
    this.pending = new Map(); // n -> { resolve, timer }
    this.cache = new Map();   // key -> { at, answer }
    this.readyWaiters = [];
    this.isReady = false;
    this.failed = null;
    this.createdAt = performance.now();
    // The page must be ready in time, making its object and browser included (they can stall).
    this.readyTimer = setTimeout(() => this.giveUp("The Tubi lookup page didn't start."), READY_TIMEOUT_MS);
    this.ready = this.create().catch(e => this.giveUp(`Couldn't make the Tubi lookup browser: ${nativeErrorText(e)}`));
  }

  /** Whether this client can make the hidden browser at all. */
  static possible(): boolean {
    return !!window.isBanter && typeof BS !== 'undefined' && (typeof BS.Browser === 'function' || typeof BS.BanterBrowser === 'function');
  }

  scriptUrl(): string {
    return `${this.core.getProtocol()}://${this.core.hostUrl}/tubi-resolve.js?v=${SCRIPT_VERSION}`;
  }

  create(): Promise<void> {
    return browserMod.create(this);
  }

  giveUp(reason: string): void {
    browserMod.giveUp(this, reason);
  }

  whenReady(): Promise<boolean> {
    return browserMod.whenReady(this);
  }

  restWhenIdle(): void {
    browserMod.restWhenIdle(this);
  }

  onMessage(e: BSBrowserMessageEvent): void {
    browserMod.onMessage(this, e);
  }

  ask(request: TubiAskRequest, timeoutMs: number): Promise<TubiPendingPayload> {
    return browserMod.ask(this, request, timeoutMs);
  }

  cached(key: string, ms: number): TubiCachedAnswer | null {
    return lookupMod.cached(this, key, ms);
  }

  search(term: string): Promise<TubiSearchItem[] | null> {
    return lookupMod.search(this, term);
  }

  stream(link: string): Promise<TubiStreamResult> {
    return lookupMod.stream(this, link);
  }

  series(link: string): Promise<TubiSeriesResult | null> {
    return lookupMod.series(this, link);
  }

  destroy(): void {
    browserMod.destroy(this);
  }
}
