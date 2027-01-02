// Thin typed FireNativeScreen class delegating every method to focused modules while keeping
// all internal calls dispatched through `this` so tests and core hooks can override individual
// methods or construct partial instances via Object.create(FireNativeScreen.prototype).

import type {
  BSGameObject,
  BSVector3,
  DetectedMedia,
  NativeScreenInstance,
  NativeScreenOptions,
  VideoItem,
  YouTubeCaptionCue,
  YouTubeSoundTrial,
  YouTubeTrackChoice,
  YouTubeTracksInfo
} from '../shared';
import * as captions from './captions';
import { TRACE_MS } from './constants';
import type { NativeScreenCore } from './external';
import * as overlay from './overlay';
import * as picture from './picture';
import * as polling from './polling';
import * as setup from './setup';
import * as stalls from './stalls';
import * as sync from './sync';
import * as tracks from './tracks';
import type {
  CaptionPanel,
  IntervalHandle,
  NativeScreenMessage,
  NativeScreenState,
  OverlayPanel,
  OverlayState,
  PendingSync,
  PlayerStateSnapshot,
  SyncTimePayload,
  TimerHandle,
  VideoPlayerHandle
} from './types';
import * as warming from './warming';

/**
 * Controller class managing the lifecycle of an in-world native video screen.
 */
export class FireNativeScreen implements NativeScreenState, NativeScreenInstance {
  core: NativeScreenCore;
  link: string;
  isDefault: boolean;
  defaultStart: number;
  localStart: number;
  startPending: boolean;
  audioOnce: string | null;
  karaokeUrl?: string;
  youtubeId: string | null;
  bilibili: DetectedMedia | null;
  destroyed: boolean;
  prepared: boolean;
  autoSync: boolean;
  settleLeft: number;
  wantPaused: boolean;
  volume: number;
  muted: boolean;
  baseTime: number;
  baseAt: number;
  lastToggleAt: number;
  pendingSync: PendingSync | null;
  hostSyncPending: boolean;
  holdUntil: number;
  seekLead: number;
  lastJumpAt: number;
  previewed: boolean;
  startedAt: number;
  traceFrom: number;
  traceUntil: number;
  ready: Promise<void>;

  go?: BSGameObject | null;
  pageGo?: BSGameObject | null;
  pageSize?: [number, number];
  vp?: VideoPlayerHandle | null;
  state?: PlayerStateSnapshot | null;
  warned?: boolean;
  wentToBrowser?: boolean;
  soundTrial?: YouTubeSoundTrial | null;
  soundSettled?: boolean;
  maxHeight?: number;
  height?: number;
  m?: string;
  cues?: YouTubeCaptionCue[];
  capsReady?: boolean;
  capsPending?: boolean;
  capsPendingTrack?: string | null;
  capsShown?: string | null;
  lookupN?: number | null;
  capsHeldN?: number | null;
  capsHeldCues?: YouTubeCaptionCue[] | null;
  capsReq?: number;
  tracks?: YouTubeTracksInfo | null;
  madeAt?: number;
  polling?: boolean;
  lastRaw?: number;
  lastTimeAt?: number;
  lastAdvancedAt?: number | null;
  lastMovedAt?: number;
  lastSaid?: string;
  durationTries?: number;
  durationReported?: boolean;
  seenPlaying?: boolean;
  playedOnce?: boolean;
  playedMs?: number;
  smoothMs?: number;
  endedAt?: number | null;
  ipChecks?: number;
  preparedAt?: number;
  stallsDone?: boolean;
  inStall?: boolean;
  stalls?: number[];
  runs?: number;
  lastPlayPauseAt?: number;
  lastWantPaused?: boolean;
  lastSeekAt?: number;
  localOffset?: number | null;
  offsetSynced?: boolean;
  countdownFor?: number | null;
  settling?: boolean;
  resumeSyncPending?: boolean;
  warming?: boolean;
  warmedAt?: number;
  rewindAt?: number;
  rewoundAt?: number;
  rewoundFor?: number | null;
  rewindCancelled?: boolean;
  startFrom?: number;
  startKicks?: number;
  overlay?: OverlayPanel;
  overlayKey?: string;
  overlayBuilding?: boolean;
  overlayDone?: boolean;
  overlayFailed?: boolean;
  secondScreenShown?: string | null;
  captionPanel?: CaptionPanel;
  captionText?: string;
  captionBuilding?: boolean;
  captionsFailed?: boolean;
  lyricsFeed?: import('../lyrics/feed').LyricsFeed;
  lyricsPanel?: import('./types').LyricsPanel;
  lyricsKey?: string;
  lyricsBuilding?: boolean;
  lyricsFailed?: boolean;
  secondWords?: Map<import('../shared').BSMaterialComponent, import('./types').SecondWords>;
  stopSizeCheck?: (() => void) | null;

  setupTimer?: TimerHandle;
  pollTimer?: IntervalHandle;
  syncTimer?: IntervalHandle;
  resumeSyncTimer?: TimerHandle;
  countdownTimer?: TimerHandle;
  settleTimer?: TimerHandle;
  readyTimer?: TimerHandle;
  overlayTimer?: IntervalHandle;
  startTimer?: TimerHandle | null;
  rewindTimer?: TimerHandle;

  constructor(core: NativeScreenCore, link: string, opts?: NativeScreenOptions) {
    this.core = core;
    this.link = link;
    this.isDefault = !!(opts && opts.isDefault);
    this.defaultStart = this.isDefault ? Math.max(0, Number(opts!.start) || 0) : 0;
    // A preview made again (another sound) goes on from where it was, once (see core.rebuildNativeScreen).
    this.localStart = opts && Number(opts.localStart) > 0 ? Number(opts.localStart) : 0;
    // A start to go to once loaded (startPending), apart from where: 0 too (made again at the start,
    // or skipped back to it before loading).
    this.startPending =
      !!opts &&
      (this.isDefault
        ? opts.start != null && Number.isFinite(Number(opts.start))
        : opts.localStart != null && Number.isFinite(Number(opts.localStart)));
    // One more go with the sound before (retryEarlierSound): what this screen's lookups ask for.
    this.audioOnce = opts && typeof opts.audioOnce === 'string' ? opts.audioOnce : null;
    // A YouTube video plays from the HLS playlists this viewer's own lookup gives (see create).
    if (opts?.karaokeUrl) {
      this.karaokeUrl = opts.karaokeUrl;
      this.durationReported = true; // a mirror's duration must never change the room's track
    }
    this.youtubeId = !this.karaokeUrl && typeof MediaSources !== 'undefined' ? MediaSources.youtubeId(link) || null : null;
    // A Bilibili video plays as the screen's own page instead: Bilibili's embed page in a BS
    // Browser, run by a script on it (see PageVideo). So does an Audiomack song.
    const detected = typeof MediaSources !== 'undefined' ? MediaSources.detect(link) : null;
    this.bilibili = detected && (detected.type === 'bilibili' || detected.type === 'audiomack' || detected.type === 'amhook') ? detected : null;
    this.destroyed = false;
    this.prepared = false;
    // The viewer's Auto Sync choice (off unless they turn it on, as on the browser screen). Off,
    // the file still goes to where the world is when it loads, on a host seek, a track change
    // and a resume (see settle), but isn't pulled back into step every few seconds.
    this.autoSync = core.autoSync === true;
    this.settleLeft = 0; // checks still to make that a forced jump landed where the world is
    this.wantPaused = !this.isPreview() && !!(core.player && core.player.paused);
    this.volume = Number.isFinite(Number(core.tempVolume)) ? Number(core.tempVolume) : Number(core.params.volume);
    this.muted = core.params.mute === 'true' || core.params.mute === true;
    this.baseTime = 0; // where the video was at baseAt (performance.now())
    this.baseAt = performance.now();
    this.lastToggleAt = -Infinity;
    this.pendingSync = null;
    this.hostSyncPending = false; // a host seek or track change waiting for its sync (resync)
    this.holdUntil = 0; // held at its start until then (performance.now()): a karaoke countdown
    // How long this app's player takes to play again after a seek (about 2s where it loads the
    // file anew), learnt from jumps that came up short. Jumps aim that far ahead: without it
    // every jump lands that far behind, which is out of step again, so it jumps for ever.
    this.seekLead = Number(core.nativeSeekLead) || 0; // kept on the core, so the next file starts with it
    this.lastJumpAt = -Infinity;
    // Played as a viewer's preview: back on the room's track it's made again (see core.js updateScreen).
    this.previewed = !this.isDefault && this.isPreview();
    this.startedAt = performance.now(); // a YouTube video's deadline counts its lookup too (see create)
    this.traceFrom = performance.now();
    this.traceUntil = this.traceFrom + TRACE_MS;
    this.holdFromCore();
    this.ready = this.create().catch(e => {
      console.error('[NativeScreen] Could not set up the video player.', e);
      // Not twice: the setup's deadline (or the lookup) may have sent it to the browser already.
      if (this.destroyed || this.wentToBrowser) return;
      if (this.retryEarlierSound()) return; // a sound being tried: the one before gets a go first
      this.wentToBrowser = true;
      this.soundFailed();
      // The loading words go, and the browser plays it instead (its own toast says so).
      this.overlayDone = true;
      clearInterval(this.overlayTimer);
      this.showOverlay(false);
      if (typeof this.core.playFileInBrowser === 'function') this.core.playFileInBrowser(this.link, 'setup failed');
      else this.core.showToast("Couldn't start the world's video player.", 6000);
    });
  }

  size(): [number, number] {
    return picture.size(this);
  }
  trace(what: string): void {
    return setup.trace(this, what);
  }
  create(): Promise<void> {
    return setup.create(this);
  }
  trackChoice(): YouTubeTrackChoice {
    return tracks.trackChoice(this);
  }
  lookupChoice(): YouTubeTrackChoice {
    return tracks.lookupChoice(this);
  }
  retryEarlierSound(): boolean {
    return tracks.retryEarlierSound(this);
  }
  soundFailed(): void {
    return tracks.soundFailed(this);
  }
  sdkFailure(): string {
    return stalls.sdkFailure(this);
  }
  playerFailed(reason: string): void {
    return stalls.playerFailed(this, reason);
  }
  toBrowser(why?: string, reason?: string): void {
    return stalls.toBrowser(this, why, reason);
  }
  checkSize(): void {
    return picture.checkSize(this);
  }
  startPolling(): void {
    return polling.startPolling(this);
  }
  createPage(go: BSGameObject): Promise<void> {
    return setup.createPage(this, go);
  }
  pageScale(width: number): BSVector3 {
    return picture.pageScale(width);
  }
  applyResolution(): void {
    return picture.applyResolution(this);
  }
  findHome(): BSGameObject | null {
    return setup.findHome(this);
  }
  readState(): Promise<void> {
    return polling.readState(this);
  }
  movedSinceRead(now: number): boolean {
    return polling.movedSinceRead(this, now);
  }
  poll(): Promise<void> {
    return polling.poll(this);
  }
  watchStalls(now: number): void {
    return stalls.watchStalls(this, now);
  }
  stuckFor(now: number): number {
    return stalls.stuckFor(this, now);
  }
  afterStalls(deadStop: boolean): Promise<void> {
    return stalls.afterStalls(this, deadStop);
  }
  checkAddresses(): Promise<boolean> {
    return stalls.checkAddresses(this);
  }
  logSeen(): Promise<void> {
    return stalls.logSeen(this);
  }
  textureId(): string | null {
    return picture.textureId(this);
  }
  duration(): number {
    return polling.duration(this);
  }
  playing(): boolean {
    return polling.playing(this);
  }
  localTime(): number {
    return polling.localTime(this);
  }
  localTimeAt(isPlaying: boolean): number {
    return polling.localTimeAt(this, isPlaying);
  }
  isPreview(): boolean {
    return polling.isPreview(this);
  }
  reportDuration(): void {
    return polling.reportDuration(this);
  }
  currentTrack(): VideoItem | null | undefined {
    return polling.currentTrack(this);
  }
  reportReadySoon(): void {
    return polling.reportReadySoon(this);
  }
  hasPlayed(): boolean {
    return polling.hasPlayed(this);
  }
  overlayState(): OverlayState | null {
    return overlay.overlayState(this);
  }
  secondScreenPicture(): string | null {
    return picture.secondScreenPicture(this);
  }
  updateSecondScreens(): void {
    return picture.updateSecondScreens(this);
  }
  updateOverlay(): void {
    return overlay.updateOverlay(this);
  }
  buildOverlay(): Promise<OverlayPanel | null> {
    return overlay.buildOverlay(this);
  }
  currentCaption(): string {
    return captions.currentCaption(this);
  }
  updateCaptions(): void {
    return captions.updateCaptions(this);
  }
  buildCaptions(): Promise<CaptionPanel | null> {
    return captions.buildCaptions(this);
  }
  showOverlay(on: boolean): void {
    return overlay.showOverlay(this, on);
  }
  holding(): boolean {
    return warming.holding(this);
  }
  held(): boolean {
    return warming.held(this);
  }
  holdFromCore(): void {
    return warming.holdFromCore(this);
  }
  setHold(seconds: number): void {
    return warming.setHold(this, seconds);
  }
  roomTime(): number {
    return warming.roomTime(this);
  }
  watchRecovery(): void {
    return warming.watchRecovery(this);
  }
  watchStart(since: number, kicks: number): void {
    return warming.watchStart(this, since, kicks);
  }
  warmUp(): void {
    return warming.warmUp(this);
  }
  scheduleRewind(): void {
    return warming.scheduleRewind(this);
  }
  rewindLeft(): number {
    return warming.rewindLeft(this);
  }
  clearHold(): boolean {
    return warming.clearHold(this);
  }
  unityVolume(): number {
    return sync.unityVolume(this);
  }
  applyVolume(): void {
    return sync.applyVolume(this);
  }
  applyPaused(): void {
    return sync.applyPaused(this);
  }
  seek(t: number): void {
    return sync.seek(this, t);
  }
  requestSync(hard: boolean): void {
    return sync.requestSync(this, hard);
  }
  resync(newRun?: boolean): void {
    return sync.resync(this, newRun);
  }
  onSync(data: SyncTimePayload | null | undefined): void {
    return sync.onSync(this, data);
  }
  handle(msg: NativeScreenMessage | null | undefined): void {
    return sync.handle(this, msg);
  }
  destroy(): void {
    return setup.destroy(this);
  }
}
