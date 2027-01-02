// FireYouTubeResolver class for public/youtube-native.js: keeps a hidden youtube.com
// browser in the world and delegates lookups, captions, caching, and diagnostics through
// instance methods so tests and callers can inspect or replace any member.

import type {
  BSBrowserMessageEvent,
  BSGameObject,
  YouTubeCaptionCue,
  YouTubeCaptionsResult,
  YouTubeLookupFailure,
  YouTubeLookupResult,
  YouTubeLookupSuccess,
  YouTubeResolverApi,
  YouTubeSeenResult,
  YouTubeTrackChoice,
  YouTubeTrackEntry
} from '../shared';
import type { YtLateCaptionsMessage, YtResolveOutMessage } from './messages';
import * as browserMod from './native-browser';
import { READY_TIMEOUT_MS, SCRIPT_VERSION, nativeErrorText } from './native-constants';
import * as lookupMod from './native-lookup';
import type {
  CachedLookup,
  PendingRequest,
  SecondBrowserHolder,
  YouTubeBrowserComponent,
  YouTubeBrowserHolder,
  YouTubeNativeCore,
  YouTubeResolverInternal
} from './native-types';

export class FireYouTubeResolver implements YouTubeResolverApi, YouTubeResolverInternal {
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
  ready: Promise<void>;
  injectTimer?: ReturnType<typeof setTimeout>;
  idleTimer?: ReturnType<typeof setTimeout>;
  resting?: boolean;
  wakes?: number;
  reopened?: boolean;
  potFailed?: boolean;
  go?: BSGameObject | null;
  component?: YouTubeBrowserComponent | null;
  destroyed?: boolean;
  blockTested?: boolean;
  endBlockTest?: () => void;
  second?: SecondBrowserHolder;

  constructor(core: YouTubeNativeCore) {
    this.core = core;
    this.n = 0;
    this.pending = new Map(); // n -> { resolve, timer }
    this.cache = new Map();   // `${id}@${maxHeight}` -> { at, answer }
    this.freshIds = new Set(); // videos whose next lookup asks YouTube again (see forget)
    this.generations = new Map(); // id -> how many times it's been forgotten (see forget)
    this.awaitingName = new Map(); // n -> captions that came while its short name was asked for (see ask)
    this.readyWaiters = [];
    this.isReady = false;
    this.failed = null;       // why the hidden page never became ready, once it hasn't
    this.createdAt = performance.now();
    // The page must be ready in time, making its object and browser included (they can stall).
    this.readyTimer = setTimeout(() => this.giveUp("The YouTube lookup page didn't start."), READY_TIMEOUT_MS);
    this.ready = this.create().catch(e => this.giveUp(`Couldn't make the YouTube lookup browser: ${nativeErrorText(e)}`));
  }

  /** The resolver's script on this player's server. */
  scriptUrl(): string {
    return `${this.core.getProtocol()}://${this.core.hostUrl}/yt-resolve.js?v=${SCRIPT_VERSION}`;
  }

  async create(): Promise<void> {
    await this.makeBrowser(this, 'FireVPlayer_YouTubeLookup', {}, e => this.onMessage(e));
    if (this.component) this.inject();
  }

  makeBrowser(
    holder: YouTubeBrowserHolder,
    name: string,
    settings: Record<string, unknown>,
    onMessage: (e: BSBrowserMessageEvent) => void
  ): Promise<void> {
    return browserMod.makeBrowser(this, holder, name, settings, onMessage);
  }

  loader(): string {
    return browserMod.loader(this);
  }

  inject(): void {
    browserMod.inject(this);
  }

  handshake(): void {
    browserMod.handshake(this);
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

  testBlock(id: string): Promise<void> {
    return browserMod.testBlock(this, id);
  }

  removeSecond(second: SecondBrowserHolder): void {
    browserMod.removeSecond(this, second);
  }

  pageMessage(e: BSBrowserMessageEvent): YtResolveOutMessage | null {
    return browserMod.pageMessage(e);
  }

  onMessage(e: BSBrowserMessageEvent): void {
    browserMod.onMessage(this, e);
  }

  resolve(
    id: string,
    maxHeight: number,
    deadline?: number,
    choice?: YouTubeTrackChoice
  ): Promise<YouTubeLookupResult> {
    return lookupMod.resolve(this, id, maxHeight, deadline, choice);
  }

  /**
   * Whether the lookup page may try a PO token from YouTube's own BotGuard after YouTube's bot
   * check (yt-resolve.js potRetry): the `youtube-po-token` setting, on unless it's "false".
   */
  allowsPoToken(): boolean {
    if (this.potFailed && this.reopened) return false; // it didn't help earlier this visit
    return String(this.core.params['youtube-po-token']).toLowerCase() !== 'false';
  }

  /** How many times a video has been forgotten: a lookup from before the last forget is stale. */
  generation(id: string): number {
    return this.generations.get(id) || 0;
  }

  ask(
    id: string,
    maxHeight: number,
    key: string,
    retried: boolean,
    deadline: number | undefined,
    audio: string,
    caps: string
  ): Promise<YouTubeLookupResult> {
    return lookupMod.ask(this, id, maxHeight, key, retried, deadline, audio, caps);
  }

  lateCaptions(msg: YtLateCaptionsMessage): void {
    lookupMod.lateCaptions(this, msg);
  }

  cleanTracks(list: unknown): YouTubeTrackEntry[] {
    return lookupMod.cleanTracks(list);
  }

  captions(id: string, caps: string): Promise<YouTubeCaptionsResult> {
    return lookupMod.captions(this, id, caps);
  }

  cleanCues(list: unknown): YouTubeCaptionCue[] {
    return lookupMod.cleanCues(list);
  }

  forget(id: string): void {
    lookupMod.forget(this, id);
  }

  seen(m: string | undefined): Promise<YouTubeSeenResult | null> {
    return lookupMod.seen(this, m);
  }

  /** The master playlist's address on this player's server, without its query. */
  playlistBase(): string {
    return `${this.core.getProtocol()}://${this.core.hostUrl}/yt-hls/master.m3u8`;
  }

  shortName(m: string, deadline?: number): Promise<string | null> {
    return lookupMod.shortName(this, m, deadline);
  }

  /**
   * No short name for an address too long for the world's player (see MAX_PLAYER_URL) and no time
   * left to ask: a passing failure, so the screen's browser plays it (native-video.js).
   */
  noTimeToShorten(): YouTubeLookupFailure {
    return { ok: false, reason: "No time left to shorten the playlist's address." };
  }

  remember(key: string, answer: YouTubeLookupSuccess): void {
    lookupMod.remember(this, key, answer);
  }

  destroy(): void {
    lookupMod.destroy(this);
  }
}
