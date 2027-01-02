// Thin typed Player class extending BasePlayer (created only after base-player.js loads).
// Every method delegates to a focused module while keeping all internal calls dispatched
// through `this` so tests and runtime hooks can inspect or override individual methods.

import type { NowPlayingInfo, OutgoingMessage, PlayerStateData, VideoItem } from '../shared';
import type { LyricsFeed } from '../lyrics/feed';
import * as captions from './captions';
import { LOADING_TICK_MS, NOTICE_MS, START_SYNC_PASSES, SYNC_INTERVAL_SLOW } from './constants';
import type {
  ActivePlayer,
  TubiDeviceStream,
  YTCaptionTrack,
  YTEvent,
  YTPlayerInstance,
  YTPlayerVars
} from './external';
import * as live from './live';
import * as lyrics from './lyrics';
import * as messaging from './messaging';
import * as overlays from './overlays';
import * as playback from './playback';
import * as stall from './stall';
import * as sync from './sync';
import type {
  IntervalHandle,
  LiveReportsState,
  PausedFrameState,
  PlayerConstructor,
  PlayerCore,
  PlayerFailure,
  PlayerState,
  SpaceFrame,
  StallState,
  TimerHandle,
  TrackChangedData,
  TubiAskEntry
} from './types';
import * as youtube from './youtube';

/**
 * Defines the Player class once `BasePlayer` exists on the global scope (after base-player.js
 * has loaded), closing over the loading script element and optional space-page iframe bridge.
 */
export function definePlayerClass(
  playerScript: HTMLScriptElement | null,
  spaceFrame: SpaceFrame | null
): PlayerConstructor {
  class Player extends BasePlayer implements PlayerState {
    declare core: PlayerCore;
    pendingTrackChange: TrackChangedData | null;
    loadingTimer?: IntervalHandle;
    isResumingFromPassthrough?: boolean;
    resumeSyncPending?: boolean;
    resumeSyncTimer?: TimerHandle;
    startSyncPasses?: number;
    initialSyncComplete?: boolean;
    currentTime?: number;
    syncTimeout?: TimerHandle | null;
    driftHistory?: number[];
    latencyHistory?: number[];
    maxHistoryPoints?: number;
    syncIntervalMs?: number;
    largeDriftReadings?: number;
    autoSync?: boolean;
    browserQueue?: string[];
    statusElement?: HTMLDivElement;
    statusTextElement?: HTMLDivElement;
    driftGraphElement?: HTMLDivElement;
    latencyGraphElement?: HTMLDivElement;
    yt?: YTPlayerInstance;
    pendingYt?: YTPlayerInstance | null;
    ytReady?: boolean;
    player?: ActivePlayer;
    readyToPlay?: boolean;
    isPlayerStarted?: boolean;
    playerData?: PlayerStateData;
    currentVideo?: VideoItem | null;
    previewVideo?: VideoItem | null;
    lastUrl?: string | null;
    unplayableLink?: string;
    failure?: PlayerFailure | null;
    nowPlaying?: NowPlayingInfo | null;
    clockSkew?: number;
    tubiAsks?: Map<number, TubiAskEntry>;
    tubiAskN?: number;
    stall?: StallState;
    liveJumped?: string | null;
    livePending?: string | null;
    liveReportTimer?: TimerHandle;
    liveRetryTimer?: TimerHandle;
    liveReports?: LiveReportsState;
    captionsTimer?: TimerHandle;
    lyricsFeed?: LyricsFeed;
    lyricsUp?: boolean;
    lyricsTimer?: IntervalHandle;
    lyricsClock?: { read: number; at: number };
    lyricsEl?: HTMLDivElement;
    captionCheckTimer?: TimerHandle;
    captionsApplied?: string | null;
    chosenCaptions?: Map<string, string>;
    captionsReported?: string;
    captionAnswerDue?: boolean;
    audioApiLogged?: boolean;
    audioApiFailLogged?: boolean;
    holdTimer?: IntervalHandle | null;
    holdUntil?: number;
    holdLoaded?: (() => void) | null;
    countdownEl?: HTMLDivElement | null;
    countdownHideTimer?: TimerHandle;
    loadingEl?: HTMLDivElement | null;
    loadedLink?: string | null;
    loadingFor?: string | null;
    loadingSince?: number;
    pausedFrame?: PausedFrameState | null;
    pausedFrameTimer?: TimerHandle;
    spatialUpdateTimeout?: TimerHandle;

    constructor() {
      super(playerScript);
      this.pendingTrackChange = null;
      this.init();
    }

    async init(): Promise<void> {
      await super.init(); // Run common setup from BasePlayer

      // Now run the player-specific setup
      // Players for links that aren't on YouTube (Twitch, Vimeo, video files and streams).
      await this.core.setupScript(null, 'media-sources');
      await this.core.setupScript(null, 'media-players');
      await this.setupBrowserMessaging();
      this.setupVisibilityHandler();
      this.setupStatusDisplay();
      this.loadingTimer = setInterval(() => {
        this.updateLoading();
        this.updateLyrics();
      }, LOADING_TICK_MS);
      // Whether this viewer sees lyrics, as the world had it when it made this page.
      const lyricsMode = this.core.urlParams && this.core.urlParams.get('lyrics');
      if (lyricsMode === 'on' || lyricsMode === 'off') this.core.lyrics = lyricsMode;
      this.isResumingFromPassthrough = false;
      this.initialSyncComplete = false;
      this.currentTime = 0;
      this.syncTimeout = null;
      this.driftHistory = [];
      this.latencyHistory = [];
      this.maxHistoryPoints = 100;
      this.syncIntervalMs = SYNC_INTERVAL_SLOW;

      await this.core.setupWebsocket(
        'player',
        data => this.parseMessage(data),
        () => {
          // The 'start' parameter is reliably available here after core.init() has run.
          // We pass it to setupYoutubeScript to ensure it's used when the player is created.
          const start = this.core.params.start || 0;
          this.setupYoutubeScript(start);
          // A notice from the world (why the screen is this page now, see core.js notice).
          // Only until it would have gone (notice-until): this runs again each time it reconnects.
          const notice = this.core.urlParams && this.core.urlParams.get('notice');
          const until = Number(this.core.urlParams && this.core.urlParams.get('notice-until'));
          const left = Number.isFinite(until) && until > 0 ? until - Date.now() : NOTICE_MS;
          if (notice && left > 0) this.core.showToast(notice.slice(0, 300), Math.min(NOTICE_MS, left));
          // The room's old code as well: this page can join before the space page does.
          // Whether the world allows titles for adults (mature-links, from the space page's URL).
          this.core.sendMessage({
            path: 'instance',
            data: this.core.params.instance,
            u: window.user,
            mature: this.core.allowMature === true,
            legacy: this.core.params['legacy-instance'] || undefined
          });
          this.core.sendMessage({ path: 'user-video-player', data: window.user });
        },
        () => {
          this.core.showToast('Reconnecting...');
        }
      );
      this.playPlaylist();
      window.seek = this.seek.bind(this);
    }

    setupBrowserMessaging(): void {
      return messaging.setupBrowserMessaging(this, spaceFrame);
    }
    worldLog(text: string, warn?: boolean, notice?: string): void {
      return messaging.worldLog(this, text, warn, notice);
    }
    sendBrowserMessage(msg: OutgoingMessage | Record<string, unknown>): void {
      return messaging.sendBrowserMessage(spaceFrame, msg);
    }
    setupVisibilityHandler(): void {
      return sync.setupVisibilityHandler(this);
    }
    setupStatusDisplay(): void {
      return overlays.setupStatusDisplay(this);
    }
    waitFor(seconds: number): Promise<void> {
      return playback.waitFor(seconds);
    }
    playPlaylist(shouldClear?: boolean): void {
      return messaging.playPlaylist(this, shouldClear);
    }
    onYouTubeIframeAPIReady(start?: number | string): void {
      return youtube.onYouTubeIframeAPIReady(this, start);
    }
    askWorldForTubiStream(link: string): Promise<TubiDeviceStream | null> {
      return messaging.askWorldForTubiStream(this, spaceFrame, link);
    }
    youTubePlayerVars(start?: number | string): YTPlayerVars {
      return youtube.youTubePlayerVars(this, start);
    }
    youTubeQuality(): string {
      return youtube.youTubeQuality();
    }
    onYouTubeState(event: YTEvent<number>): void {
      return youtube.onYouTubeState(this, event);
    }
    onYouTubeError(event: YTEvent<number>): void {
      return youtube.onYouTubeError(this, spaceFrame, event);
    }
    onYouTubeQuality(event: YTEvent<string>): void {
      return youtube.onYouTubeQuality(this, event);
    }
    startStallWatch(): void {
      return stall.startStallWatch(this);
    }
    checkStall(): void {
      return stall.checkStall(this, spaceFrame);
    }
    isLiveTrack(video?: VideoItem | null): boolean {
      return live.isLiveTrack(this, video);
    }
    liveUnsynced(video?: VideoItem | null): boolean {
      return live.liveUnsynced(this, video);
    }
    startAt(video: VideoItem | null | undefined, t?: number): number | undefined {
      return live.startAt(this, video, t);
    }
    seekLiveEdge(): void {
      return live.seekLiveEdge(this);
    }
    reportLivePosition(): void {
      return live.reportLivePosition(this);
    }
    worldTime(): number {
      return stall.worldTime(this);
    }
    rebuildYouTube(): void {
      return youtube.rebuildYouTube(this);
    }
    startPlaying(): void {
      return playback.startPlaying(this);
    }
    playInitialSync(): void {
      return playback.playInitialSync(this);
    }
    durationText(seconds: number, clock?: boolean): string {
      return sync.durationText(seconds, clock);
    }
    drainBrowserMessages(): void {
      return messaging.drainBrowserMessages(this);
    }
    clickMiddle(): void {
      return messaging.clickMiddle(this);
    }
    reportMediaDuration(link: string, seconds: number): void {
      return messaging.reportMediaDuration(this, link, seconds);
    }
    startPlayerOrNot(): void {
      return playback.startPlayerOrNot(this);
    }
    seek(time: number): string | undefined {
      return playback.seek(this, time);
    }
    applyNowPlaying(np: NowPlayingInfo | null): void {
      return playback.applyNowPlaying(this, np);
    }
    parseMessage(msg: string): void {
      return messaging.parseMessage(this, msg);
    }
    updateGraphDisplay(currentDrift: number, currentLatency: number): void {
      return overlays.updateGraphDisplay(this, currentDrift, currentLatency);
    }
    applyCaptions(force?: boolean): void {
      return captions.applyCaptions(this, force);
    }
    discoverCaptionTracks(tries: number): void {
      return captions.discoverCaptionTracks(this, tries);
    }
    pickCaptionTrack(tries: number): void {
      return captions.pickCaptionTrack(this, tries);
    }
    writeCaptionTrack(
      p: ActivePlayer,
      videoId: string,
      list: YTCaptionTrack[],
      track: YTCaptionTrack,
      shown: YTCaptionTrack = track
    ): void {
      return captions.writeCaptionTrack(this, p, videoId, list, track, shown);
    }
    captionTrackId(t: YTCaptionTrack | null | undefined): string {
      return captions.captionTrackId(t);
    }
    reportCaptionTracks(
      videoId: string,
      list: YTCaptionTrack[],
      shown: YTCaptionTrack | null,
      translated: boolean
    ): void {
      return captions.reportCaptionTracks(this, videoId, list, shown, translated);
    }
    logAudioApi(p: ActivePlayer | YTPlayerInstance): void {
      return captions.logAudioApi(this, p);
    }
    applyTrackChange(data: TrackChangedData): void {
      return playback.applyTrackChange(this, data);
    }
    holdStart(seconds: number): void {
      return playback.holdStart(this, seconds);
    }
    hasTrackLoaded(video?: VideoItem | null): boolean {
      return playback.hasTrackLoaded(this, video);
    }
    endHold(): void {
      return playback.endHold(this);
    }
    loadedSome(): boolean {
      return playback.loadedSome(this);
    }
    showCountdown(number: number | null, singer?: string | null, title?: string): void {
      return overlays.showCountdown(this, number, singer, title);
    }
    updateLoading(): void {
      return overlays.updateLoading(this);
    }
    updateLyrics(): void {
      return lyrics.updateLyrics(this);
    }
    hideCountdown(): void {
      return overlays.hideCountdown(this);
    }
    syncAfterLoad(passes: number = START_SYNC_PASSES): void {
      return sync.syncAfterLoad(this, passes);
    }
    restartLoading(): void {
      return overlays.restartLoading(this);
    }
    applyPreview(video: VideoItem | null): void {
      return playback.applyPreview(this, video);
    }
    playVidya(
      currentTrack: number,
      currentTime?: number,
      force?: boolean,
      volume?: number,
      track?: VideoItem
    ): void {
      return playback.playVidya(this, currentTrack, currentTime, force, volume, track);
    }
    scheduleNextSync(): void {
      return sync.scheduleNextSync(this);
    }
    enableAutoSync(): void {
      return sync.enableAutoSync(this);
    }
    disableAutoSync(fromManualSkip: boolean = false): void {
      return sync.disableAutoSync(this, fromManualSkip);
    }
    showPausedFrame(video: VideoItem, start?: number): void {
      return playback.showPausedFrame(this, video, start);
    }
    holdPausedAt(time: number, seek: boolean = true): void {
      return playback.holdPausedAt(this, time, seek);
    }
    endPausedFrame(pause: boolean): void {
      return playback.endPausedFrame(this, pause);
    }
    setMute(): void {
      return playback.setMute(this);
    }
    setVolume(type?: string): void {
      return playback.setVolume(this, type);
    }
    setupYoutubeScript(start?: number | string): Promise<Event> {
      return youtube.setupYoutubeScript(start);
    }
  }

  return Player;
}
