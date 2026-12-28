// Core class facade: initializes typed CoreState and delegates prototype methods to focused modules.

import type {
  BSBrowserMessageEvent,
  BSGameObject,
  BSMaterialComponent,
  BSScene,
  BSUnityTransform,
  BSVector3,
  BSVector4,
  CoreParams,
  HeadPose,
  LiveRange,
  NowPlayingInfo,
  OutgoingMessage,
  PlayerStateData,
  PoseSample,
  SavedListItem,
  ServerMessage,
  SingerItem,
  SingerLayout,
  SingerLayoutParent,
  TubiResolver,
  Vec3Tuple,
  VideoItem,
  YouTubeTracksInfo
} from '../shared';
import * as audioHead from './audio-head';
import * as buttons from './buttons';
import type {
  CoreVolumeShare,
  NativeScreenInstance,
  PlaylistPanelHandle,
  YouTubeResolverInstance
} from './external';
import * as handControls from './hand-controls';
import * as modeAdmin from './mode-admin';
import * as nativeMod from './native';
import * as paramsMod from './params';
import * as screenMod from './screen';
import type {
  BrowserAction,
  BrowserState,
  ButtonRowResult,
  CoreState,
  CurrentScriptLike,
  EmbedCaptionsState,
  EmbedCapsAsked,
  EmbedCapsIntent,
  ExtraButtonRow,
  HandOverResult,
  HandVolumePress,
  IntervalHandle,
  MakeImageOpts,
  MakeObjectOpts,
  ResumePoint,
  ScreenNotice,
  SpaceSurfaceState,
  SpeakerPlace,
  SwapButtonState,
  TimerHandle,
  VolumeStreak,
  YouTubeSoundTrial,
  YouTubeStuckOptions,
  YouTubeTrackChoice
} from './types';
import * as websocket from './websocket';
import * as world from './world';

interface CancelledError extends Error {
  cancelled?: boolean;
}

export class Core implements CoreState {
  urlParams: URLSearchParams;
  isKaraoke: boolean;
  createdElements: Array<HTMLElement | CurrentScriptLike>;
  worldObjects: BSGameObject[];
  hostUrl!: string;
  hostProtocol?: string;
  currentScript?: CurrentScriptLike | null;
  params!: CoreParams;
  imIn?: boolean;
  destroyed?: boolean;
  staleWarned?: string;
  defaultMode?: 'playlist' | 'karaoke';
  modeOverride?: 'playlist' | 'karaoke' | null;
  modeStateRead?: boolean;
  serverVersion?: string;
  allowUntrusted?: boolean;
  allowMature?: boolean;
  roomFromAddress?: boolean;
  instanceRoomJoined?: boolean;
  instanceRoomUnknown?: boolean;
  extraButtonRowNumbers?: number[];
  karaokeSearchOptions?: string[];
  player?: PlayerStateData | null;
  ws?: WebSocket | null;
  roomJoined?: boolean;
  lastHeard?: number;
  heartbeatTimer?: IntervalHandle;
  silenceTimer?: TimerHandle;
  reconnectTimer?: TimerHandle;
  messageListeners?: Array<(msg: ServerMessage) => void>;
  nowPlaying?: NowPlayingInfo | null;
  countdownUntil?: number;
  autoSync?: boolean;
  captions?: boolean;
  blocked?: boolean;
  blockedTimer?: IntervalHandle | null;
  initialUrl?: string;
  screenReady?: boolean;
  browser?: BrowserState | null;
  browserAcks?: Record<string, () => void>;
  spaceSurface?: SpaceSurfaceState | null;
  secondScreens?: Set<BSMaterialComponent>;
  secondScreenCount?: number;
  secondScreenAskLogged?: boolean;
  secondScreenTimer?: IntervalHandle;
  viewerResolution?: number | null;
  lastScreenReload?: number;
  screenNotice?: ScreenNotice;
  nativeScreen?: NativeScreenInstance | null;
  browserFiles?: Map<string, string>;
  lastRoomLink?: string;
  previewVideo?: VideoItem | null;
  previewResume?: ResumePoint | null;
  defaultResume?: ResumePoint | null;
  defaultResumeUrl?: ResumePoint | null;
  youtubeRefusals?: number;
  youtubeHardFailures?: number;
  youtubeQualityCap?: number | null;
  youtubeNativeOff?: boolean;
  youtubeNeedsClick?: boolean;
  nativeRetried?: Set<string>;
  unsentUnavailable?: Set<string>;
  ytResolver?: YouTubeResolverInstance | null;
  ytTrackChoices?: Map<string, YouTubeTrackChoice>;
  ytSoundTrials?: Map<string, YouTubeSoundTrial>;
  ytAudioPlayed?: Map<string, string>;
  ytSoundNoticed?: Map<string, string>;
  ytCapsCarry?: EmbedCapsIntent | null;
  ytTranslated?: Set<string>;
  embedCaptions?: EmbedCaptionsState | null;
  embedCapsIntent?: EmbedCapsIntent | null;
  embedCapsAsked?: EmbedCapsAsked | null;
  tubiScript?: Promise<unknown> | null;
  tubiLookup?: TubiResolver | null;
  tubiRestarts?: number;
  nativeSeekLead?: number;
  buttonsTransform?: SingerLayoutParent;
  playlistContainer?: BSGameObject | null;
  playlistButtonHolder?: BSGameObject | null;
  playlistButtonText?: BSGameObject | null;
  playlistLabelKaraoke?: boolean;
  playlistLabelToken?: object;
  muteButton?: SwapButtonState | null;
  playPauseButton?: SwapButtonState | null;
  extraButtonRows?: ExtraButtonRow[] | null;
  playlistPanel?: PlaylistPanelHandle | null;
  _lastPlaylistToggle?: number;
  singerToken?: object | null;
  singerButtonElements?: BSGameObject[];
  singerPose?: PoseSample | null;
  singerLayout?: SingerLayout | null;
  tempVolume?: number;
  volumeStreak?: VolumeStreak;
  spatialFade?: number;
  spatialSentAt?: number;
  spatialHead?: BSVector3;
  viewerAudio?: '2d' | '3d' | null;
  viewerFade?: 'on' | 'off' | null;
  realAudio?: boolean;
  audioTimer?: IntervalHandle;
  audioTick?: number;
  audioBusyUntil?: number;
  audioApplying?: boolean;
  audioAgain?: boolean;
  audioLooks?: number;
  audioSides?: string[];
  audioSet?: boolean;
  audioTouched?: BSGameObject;
  audioKey?: string;
  audioWarned?: boolean;
  lastHead?: PoseSample;
  onHeadPose?: ((e: never) => void) | null;
  onPoseUpdate?: ((e: never) => void) | null;
  headMarker?: BSGameObject | null;
  headMarkerPose?: PoseSample | null;
  headRejoinTimer?: TimerHandle;
  onHeadUserLeft?: ((e: never) => void) | null;
  onHeadUserJoined?: ((e: never) => void) | null;
  headTransformOf?: BSGameObject;
  headTransform?: BSUnityTransform | null;
  vrCheck?: Promise<boolean>;
  chosenHandPlace?: string;
  currentHandPlace?: string;
  handPlaceVersion?: number;
  handControlsBuilding?: boolean;
  handControlsRebuild?: boolean;
  watchingHandUser?: boolean;
  onHandUserLeft?: ((e: never) => void) | null;
  onHandUserJoined?: ((e: never) => void) | null;
  handRejoinTimer?: TimerHandle;
  handJoinedDuringBuild?: boolean;
  handLeftCount?: number;
  handControls?: BSGameObject | null;
  handToggleButton?: SwapButtonState | null;
  handButtonGroup?: BSGameObject | null;
  handMuteButton?: SwapButtonState | null;
  handVolumeBlocks?: BSGameObject[] | null;
  handVolumePress?: HandVolumePress;
  handPose?: PoseSample | null;
  watchingMode?: boolean;
  onSpaceStateChanged?: ((e: never) => void) | null;
  onSpaceStateError?: ((e: never) => void) | null;
  modeWriteTimer?: TimerHandle | null;
  adminWriteTimer?: TimerHandle | null;
  modeSwitch?: Promise<void>;
  searchOverlay?: HTMLElement | null;
  openSearchButton?: HTMLElement | null;
  searchInputOverlay?: HTMLInputElement | null;
  clearSearchButton?: HTMLElement | null;
  closeSearchButton?: HTMLElement | null;
  submitSearchButton?: HTMLElement | null;

  constructor() {
    this.urlParams = new URLSearchParams(window.location.search);
    this.isKaraoke = false;
    this.createdElements = [];
    // GameObjects made in the world, destroyed again by destroy().
    this.worldObjects = [];
  }

  static volumeShare(): CoreVolumeShare {
    return world.volumeShare();
  }

  getProtocol(): string {
    return world.getProtocol(this);
  }
  getWsProtocol(): string {
    return world.getWsProtocol(this);
  }
  checkBuildMarks(): void {
    return world.checkBuildMarks(this);
  }
  staleFilesText(): string {
    return world.staleFilesText();
  }
  warnStaleFiles(): void {
    return world.warnStaleFiles(this);
  }

  async init(): Promise<void> {
    // For setVolumeScale. Here, not when it's made: core.js loaded twice (an old copy, then a fresh
    // one, see base-player.js) makes two, and only the one used is started.
    Core.volumeShare().cores.add(this);
    this.checkBuildMarks();
    await this.setupToastify();
    // Check the URL for the 'mode' parameter to determine behavior (e.g., skip times).
    this.isKaraoke = this.urlParams.get('mode') === 'karaoke';
    this.imIn = false;
    // The button icons' defaults, each of which a snippet attribute can replace: Material icons on
    // a disc, in the UI Kit's colours (assets/world-icons). The earlier dotted pictures are still
    // there (assets/*.png, such as https://firer.at/files/fvp/VolUp.png) for a snippet that sets them.
    this.setOrDefault('data-playlist-icon-url', this.assetUrl('world-icons/Playlist.png'));
    this.setOrDefault('data-vol-up-icon-url', this.assetUrl('world-icons/VolUp.png'));
    this.setOrDefault('data-vol-down-icon-url', this.assetUrl('world-icons/VolDown.png'));
    this.setOrDefault('data-mute-icon-url', this.assetUrl('world-icons/Mute.png'));
    this.setOrDefault('data-controls-show-icon-url', this.assetUrl('world-icons/ControlsShow.png'));
    this.setOrDefault('data-controls-hide-icon-url', this.assetUrl('world-icons/ControlsHide.png'));
    this.setOrDefault('data-skip-forward-icon-url', this.assetUrl('world-icons/Forward.png'));
    this.setOrDefault('data-skip-backward-icon-url', this.assetUrl('world-icons/Backwards.png'));
    this.setOrDefault('data-reload-icon-url', this.assetUrl('world-icons/Reload.png'));
    this.setOrDefault('data-unmute-icon-url', this.assetUrl('world-icons/Unmute.png'));
    this.setOrDefault('data-play-icon-url', this.assetUrl('world-icons/Play.png'));
    this.setOrDefault('data-pause-icon-url', this.assetUrl('world-icons/Pause.png'));

    if (this.params.announce === 'true') {
      // this.setupSayNamesScript();
    }
    if (window.isBanter) {
      // Populate window.user from the scene's localUser identity.
      // This is the reliable source after unity-loaded, whereas window.user
      // may not be populated yet by the SDK on all platforms (e.g. Quest 3).
      try {
        const banterScene = this.banterScene();
        if (banterScene && banterScene.localUser) {
          window.user = {
            id: banterScene.localUser.uid,
            name: banterScene.localUser.name || 'User'
          };
        }
      } catch (e) {
        console.warn('[Core] Could not get user from the scene:', e);
      }
      // Before anything uses the room: a private (or event) instance has a room of its own.
      await this.joinInstanceRoom();
      // Cleaned up while waiting for the room: the player's start stops too (no websocket after it).
      if (this.destroyed) {
        const e: CancelledError = new Error('The player was removed while it was starting.');
        e.cancelled = true;
        throw e;
      }

      this.setupSpatial();
      this.trackHead();
      this.setupHeadMarker().catch(e => console.warn('[Core] Could not follow the head:', e));
      // By the time this runs, window.user is already set by the entry-point script
      // (playlist.js / karaoke.js) which waited for bs-loaded + unity-loaded before
      // loading anything. No further waiting is needed here.
      if (this.params['hand-controls'] === 'true') {
        this.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
      }
    } else {
      try {
        if (!window.user) {
          if (this.urlParams.has('user')) {
            const userStr = (this.urlParams.get('user') || '').split('-_-');
            window.user = {
              id: userStr[0],
              name: decodeURIComponent(userStr[1])
            };
          } else {
            this.generateGuestUser();
          }
        }
      } catch {
        this.generateGuestUser();
      }
    }
  }

  setupBrowserElement(url: string): Promise<void> {
    return screenMod.setupBrowserElement(this, url);
  }
  inWorld(): boolean {
    return world.inWorld(this);
  }
  vec3(str: unknown, def: Vec3Tuple): Vec3Tuple;
  vec3(str: unknown, def: null): Vec3Tuple | null;
  vec3<T extends Vec3Tuple | null>(str: unknown, def: T): Vec3Tuple | T;
  vec3<T extends Vec3Tuple | null>(str: unknown, def: T): Vec3Tuple | T {
    return world.vec3(str, def);
  }
  toUnityPos(v: Vec3Tuple): BSVector3 {
    return world.toUnityPos(v);
  }
  toUnityEuler(v: Vec3Tuple): BSVector3 {
    return world.toUnityEuler(v);
  }
  toVector3(v: Vec3Tuple): BSVector3 {
    return world.toVector3(v);
  }
  screenTransform(): SingerLayoutParent {
    return world.screenTransform(this);
  }
  modernSdk(): boolean {
    return world.modernSdk();
  }
  bsComponent(name: string, settings: Record<string, unknown>, oldName: string, oldArgs?: unknown[]): unknown {
    return world.bsComponent(this, name, settings, oldName, oldArgs);
  }
  addComponent<T>(go: BSGameObject, component: T): Promise<T> {
    return world.addComponent(go, component);
  }
  makeObject(name: string, opts?: MakeObjectOpts): Promise<BSGameObject> {
    return world.makeObject(this, name, opts);
  }
  forgetObjects(list: Array<BSGameObject | null | undefined>): void {
    return world.forgetObjects(this, list);
  }
  destroyObject(go: BSGameObject | null | undefined): void {
    return world.destroyObject(this, go);
  }
  white(): BSVector4 {
    return world.white();
  }
  makeIconButton(
    name: string,
    parent: BSGameObject,
    position: BSVector3,
    size: number,
    iconUrl: string | undefined,
    callback: () => void,
    rotation?: BSVector3,
    alive?: () => boolean
  ): Promise<BSGameObject> {
    return world.makeIconButton(this, name, parent, position, size, iconUrl, callback, rotation, alive);
  }
  pressLook(go: BSGameObject): void {
    return world.pressLook(this, go);
  }
  accentTint(): BSVector4 {
    return world.accentTint(this);
  }
  makeImage(
    name: string,
    parent: BSGameObject,
    position: BSVector3,
    width: number,
    height: number,
    url: string | undefined,
    opts?: MakeImageOpts
  ): Promise<BSGameObject> {
    return world.makeImage(this, name, parent, position, width, height, url, opts);
  }
  assetUrl(file: string): string {
    return world.assetUrl(file);
  }
  addColliderBox(go: BSGameObject, size: BSVector3, isTrigger: boolean): Promise<unknown> {
    return world.addColliderBox(this, go, size, isTrigger);
  }
  wantsNativeScreen(link: string): boolean {
    return nativeMod.wantsNativeScreen(this, link);
  }
  playFileInBrowser(link: string, why?: string, reason?: string): void {
    return nativeMod.playFileInBrowser(this, link, why, reason);
  }
  wantsNativeYouTube(link: string): boolean {
    return nativeMod.wantsNativeYouTube(this, link);
  }
  youtubeResolver(): YouTubeResolverInstance {
    return nativeMod.youtubeResolver(this);
  }
  tubiResolver(): Promise<TubiResolver | null> {
    return nativeMod.tubiResolver(this);
  }
  answerTubiStream(data: { n?: unknown; link?: unknown } | null | undefined): Promise<void> {
    return nativeMod.answerTubiStream(this, data);
  }
  youtubeMaxHeight(): number {
    return nativeMod.youtubeMaxHeight(this);
  }
  dropYouTubeQuality(height?: number): boolean {
    return nativeMod.dropYouTubeQuality(this, height);
  }
  youtubeNativePlayed(): void {
    return nativeMod.youtubeNativePlayed(this);
  }
  rebuildNativeScreen(audioOnce?: string | null, observed?: boolean): void {
    return nativeMod.rebuildNativeScreen(this, audioOnce, observed);
  }
  needsClickableScreen(link: string): boolean {
    return nativeMod.needsClickableScreen(this, link);
  }
  currentLink(): string {
    return nativeMod.currentLink(this);
  }
  defaultLink(): string {
    return nativeMod.defaultLink(this);
  }
  askDefaultPlaylist(): void {
    return nativeMod.askDefaultPlaylist(this);
  }
  screenLink(): string {
    return nativeMod.screenLink(this);
  }
  startPreview(video: VideoItem | null | undefined): void {
    return nativeMod.startPreview(this, video);
  }
  stopPreview(): void {
    return nativeMod.stopPreview(this);
  }
  browserUrl(): string {
    return screenMod.browserUrl(this);
  }
  updateScreen(json?: ServerMessage): void {
    return nativeMod.updateScreen(this, json);
  }
  carryCaptions(old: NativeScreenInstance): void {
    return nativeMod.carryCaptions(this, old);
  }
  handOver(old: NativeScreenInstance | null | undefined, link: string): HandOverResult {
    return nativeMod.handOver(this, old, link);
  }
  reloadScreen(): void {
    return nativeMod.reloadScreen(this);
  }
  youtubeTrackChoice(id: string): YouTubeTrackChoice {
    return nativeMod.youtubeTrackChoice(this, id);
  }
  youtubeTracks(): YouTubeTracksInfo | null {
    return nativeMod.youtubeTracks(this);
  }
  youtubeCaptionsMissing(): boolean {
    return nativeMod.youtubeCaptionsMissing(this);
  }
  embedCaptionTracks(data: Record<string, unknown> | null | undefined): void {
    return nativeMod.embedCaptionTracks(this, data);
  }
  chooseYouTubeTrack(id: string, kind: 'audio' | 'caps', trackId: string): void {
    return nativeMod.chooseYouTubeTrack(this, id, kind, trackId);
  }
  setYouTubeAudio(trackId: string): void {
    return nativeMod.setYouTubeAudio(this, trackId);
  }
  youtubeSoundTrial(id: string): YouTubeSoundTrial | null {
    return nativeMod.youtubeSoundTrial(this, id);
  }
  youtubeSoundSettled(id: string, ok: boolean, trial: YouTubeSoundTrial | null | undefined): void {
    return nativeMod.youtubeSoundSettled(this, id, ok, trial);
  }
  setYouTubeCaptions(trackId: string, retry?: boolean, carried?: boolean): void {
    return nativeMod.setYouTubeCaptions(this, trackId, retry, carried);
  }
  forgetNativeFailures(): void {
    return nativeMod.forgetNativeFailures(this);
  }
  nativeAnotherGo(link: string): void {
    return nativeMod.nativeAnotherGo(this, link);
  }
  youtubeGetsClickableScreen(): void {
    return nativeMod.youtubeGetsClickableScreen(this);
  }
  browserYouTubeStuck(link: string, opts?: YouTubeStuckOptions): void {
    return nativeMod.browserYouTubeStuck(this, link, opts);
  }
  sendUnavailable(): void {
    return nativeMod.sendUnavailable(this);
  }
  removeBrowser(): void {
    return screenMod.removeBrowser(this);
  }
  createBrowser(url: string, surface?: SpaceSurfaceState | null): void {
    return screenMod.createBrowser(this, url, surface);
  }
  buildBrowser(browser: BrowserState): Promise<void> {
    return screenMod.buildBrowser(this, browser);
  }
  addScreenShape(parent: BSGameObject): Promise<void> {
    return screenMod.addScreenShape(this, parent);
  }
  runBrowserActions(actions: BrowserAction[]): boolean {
    return screenMod.runBrowserActions(this, actions);
  }
  setBrowserUrl(url: string): void {
    return screenMod.setBrowserUrl(this, url);
  }
  sendPreviewToPage(): void {
    return screenMod.sendPreviewToPage(this);
  }
  onBrowserMessage(e: BSBrowserMessageEvent | null | undefined): void {
    return screenMod.onBrowserMessage(this, e);
  }
  clickBrowser(x?: number, y?: number, fx?: number, fy?: number): void {
    return screenMod.clickBrowser(this, x, y, fx, fy);
  }
  spaceScreenSetting(): 'off' | 'auto' {
    return screenMod.spaceScreenSetting(this);
  }
  spacePageIs(w: number, h: number): boolean {
    return screenMod.spacePageIs(w, h);
  }
  requestSpacePageSize(w: number, h: number): boolean {
    return screenMod.requestSpacePageSize(this, w, h);
  }
  setSpacePageSize(w: number, h: number): Promise<boolean> {
    return screenMod.setSpacePageSize(this, w, h);
  }
  claimSpaceSurface(): Promise<SpaceSurfaceState | null> {
    return screenMod.claimSpaceSurface(this);
  }
  releaseSpaceSurface(): void {
    return screenMod.releaseSpaceSurface(this);
  }
  logSpaceScreenCover(iframe: HTMLIFrameElement): void {
    return screenMod.logSpaceScreenCover(iframe);
  }
  playerPageOrigin(): string {
    return screenMod.playerPageOrigin(this);
  }
  spaceScreenUrl(url: string): string {
    return screenMod.spaceScreenUrl(this, url);
  }
  buildSpaceScreen(browser: BrowserState): Promise<void> {
    return screenMod.buildSpaceScreen(this, browser);
  }
  postToSpaceScreen(browser: BrowserState, data: string): void {
    return screenMod.postToSpaceScreen(browser, data);
  }
  onSpaceScreenMessage(e: MessageEvent): void {
    return screenMod.onSpaceScreenMessage(this, e);
  }
  secondScreenTexture(): string | null {
    return screenMod.secondScreenTexture(this);
  }
  browserTextureReady(browser: BrowserState | null | undefined, why: string): void {
    return screenMod.browserTextureReady(this, browser, why);
  }
  repointSecondScreens(browser: BrowserState): void {
    return screenMod.repointSecondScreens(this, browser);
  }
  secondScreenLoadingUrl(): string {
    return screenMod.secondScreenLoadingUrl(this);
  }
  findSecondScreens(): BSMaterialComponent[] {
    return screenMod.findSecondScreens(this);
  }
  askMaterialTextures(scene: BSScene, materials: BSMaterialComponent[]): void {
    return screenMod.askMaterialTextures(this, scene, materials);
  }
  secondScreenSummary(): string {
    return screenMod.secondScreenSummary(this);
  }
  syncSecondScreens(): void {
    return screenMod.syncSecondScreens(this);
  }
  releaseSecondScreens(): void {
    return screenMod.releaseSecondScreens(this);
  }
  clampResolution(value: unknown): number | null {
    return screenMod.clampResolution(value);
  }
  defaultResolution(): number {
    return screenMod.defaultResolution(this);
  }
  isStandaloneDevice(): boolean {
    return screenMod.isStandaloneDevice();
  }
  isStandaloneHeadset(): boolean {
    return screenMod.isStandaloneHeadset();
  }
  viewerMaxResolution(): number {
    return screenMod.viewerMaxResolution(this);
  }
  screenResolutionChoices(): number[] {
    return screenMod.screenResolutionChoices(this);
  }
  screenResolution(): number {
    return screenMod.screenResolution(this);
  }
  screenPageSize(): [number, number] {
    return screenMod.screenPageSize(this);
  }
  browserScale(): BSVector3 {
    return screenMod.browserScale(this);
  }
  loadResolutionPref(): number {
    return screenMod.loadResolutionPref(this);
  }
  setScreenResolution(width: number | null): void {
    return screenMod.setScreenResolution(this, width);
  }
  applyScreenResolution(): void {
    return screenMod.applyScreenResolution(this);
  }
  screenButtonLayout(): Record<string, number> {
    return buttons.screenButtonLayout(this);
  }
  setupBrowserUi(): Promise<void> {
    return buttons.setupBrowserUi(this);
  }
  fillButtonRow(container: BSGameObject, n?: string | number): Promise<ButtonRowResult> {
    return buttons.fillButtonRow(this, container, n);
  }
  hasPlaylistButton(n?: string | number): boolean {
    return buttons.hasPlaylistButton(this, n);
  }
  setupSwapButton(
    parent: BSGameObject,
    name: string,
    position: BSVector3,
    icons: Record<string, string | undefined>,
    callback: () => void,
    size?: number,
    alive?: () => boolean
  ): Promise<SwapButtonState | null> {
    return buttons.setupSwapButton(this, parent, name, position, icons, callback, size, alive);
  }
  showSwapButton(button: SwapButtonState | null | undefined, state: string, shown?: boolean): void {
    return buttons.showSwapButton(this, button, state, shown);
  }
  setActive(go: BSGameObject | null | undefined, on: boolean): void {
    return world.setActive(go, on);
  }
  isHost(): boolean {
    return buttons.isHost(this);
  }
  updateScreenButtons(): void {
    return buttons.updateScreenButtons(this);
  }
  setVolume(isUp: boolean, amount?: number): void {
    return buttons.setVolume(this, isUp, amount);
  }
  heardVolume(): number {
    return buttons.heardVolume(this);
  }
  setVolumeScale(scale: number): void {
    return buttons.setVolumeScale(scale);
  }
  applyVolumeScale(): void {
    return buttons.applyVolumeScale(this);
  }
  sendVolume(type?: string): Promise<void> | undefined {
    return buttons.sendVolume(this, type);
  }
  setAbsoluteVolume(amount: number): void {
    return buttons.setAbsoluteVolume(this, amount);
  }
  setVolumeIncrement(amount: number): void {
    return buttons.setVolumeIncrement(this, amount);
  }
  setupJoinLeaveButton(): Promise<void> {
    return buttons.setupJoinLeaveButton(this);
  }
  watchBoxTrigger(boxTrigger: BSGameObject, triggerEnter: boolean, triggerExit: boolean): void {
    return buttons.watchBoxTrigger(this, boxTrigger, triggerEnter, triggerExit);
  }
  watchSingerButton(button: BSGameObject, token: object): Promise<void> {
    return buttons.watchSingerButton(this, button, token);
  }
  removeJoinLeaveButton(): void {
    return buttons.removeJoinLeaveButton(this);
  }
  notice(text: string, ms?: number): void {
    return world.notice(this, text, ms);
  }
  currentNotice(): string {
    return world.currentNotice(this);
  }
  showToast(text: string, duration?: number): void {
    return world.showToast(this, text, duration);
  }
  setupPlaylistButton(
    playlistContainer: BSGameObject,
    n?: string | number
  ): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
    return buttons.setupPlaylistButton(this, playlistContainer, n);
  }
  makeButtonLabel(name: string, holder: BSGameObject, text: string): Promise<BSGameObject> {
    return buttons.makeButtonLabel(this, name, holder, text);
  }
  setPlaylistLabel(karaoke: boolean): Promise<void> {
    return buttons.setPlaylistLabel(this, karaoke);
  }
  openPlaylist(where?: string): void {
    return buttons.openPlaylist(this, where);
  }
  getPlaylistPageUrl(): string {
    return buttons.getPlaylistPageUrl(this);
  }
  openPlaylistPage(): boolean {
    return buttons.openPlaylistPage(this);
  }
  openPage(url: string): boolean {
    return buttons.openPage(this, url);
  }
  roomForLog<T>(room: T): T {
    return paramsMod.roomForLog(room);
  }
  urlForLog(url: string): string {
    return paramsMod.urlForLog(this, url);
  }
  shouldUsePlaylistPanel(): boolean {
    return buttons.shouldUsePlaylistPanel(this);
  }
  setupPlaylistPanel(): Promise<void> {
    return buttons.setupPlaylistPanel(this);
  }
  getMode(): 'karaoke' | 'playlist' {
    return modeAdmin.getMode(this);
  }
  banterScene(): BSScene | null {
    return modeAdmin.banterScene();
  }
  isSpaceAdmin(): boolean {
    return modeAdmin.isSpaceAdmin(this);
  }
  parseModeValue(value: unknown): 'karaoke' | 'playlist' | null {
    return modeAdmin.parseModeValue(value);
  }
  readModeOverride(): 'karaoke' | 'playlist' | null {
    return modeAdmin.readModeOverride(this);
  }
  loadModeOverride(timeoutMs?: number): Promise<'karaoke' | 'playlist' | null> {
    return modeAdmin.loadModeOverride(this, timeoutMs);
  }
  retryModeOverride(tries?: number, everyMs?: number): Promise<void> {
    return modeAdmin.retryModeOverride(this, tries, everyMs);
  }
  watchModeOverride(): void {
    return modeAdmin.watchModeOverride(this);
  }
  setModeOverride(mode: 'karaoke' | 'playlist' | null): boolean | null {
    return modeAdmin.setModeOverride(this, mode);
  }
  modeWriteRefused(code?: string): void {
    return modeAdmin.modeWriteRefused(this, code);
  }
  adminTakeOver(): boolean | null {
    return modeAdmin.adminTakeOver(this);
  }
  adminStateChanged(c: { isPublic?: boolean; type?: string; newValue?: unknown }): void {
    return modeAdmin.adminStateChanged(this, c);
  }
  protectedValueHas(key: string, text: string): boolean {
    return modeAdmin.protectedValueHas(this, key, text);
  }
  adminWriteRefused(code?: string): void {
    return modeAdmin.adminWriteRefused(this, code);
  }
  nextSinger(): SingerItem | null {
    return buttons.nextSinger(this);
  }
  setBlocked(blocked: boolean): void {
    return modeAdmin.setBlocked(this, blocked);
  }
  setScreenInteraction(enabled: boolean): void {
    return screenMod.setScreenInteraction(this, enabled);
  }
  forceFullVolume(unmute: boolean): void {
    return modeAdmin.forceFullVolume(this, unmute);
  }
  switchMode(mode: string, forEveryone?: boolean): Promise<void> {
    return modeAdmin.switchMode(this, mode, forEveryone);
  }
  _switchMode(mode: string, forEveryone?: boolean): Promise<void> {
    return modeAdmin._switchMode(this, mode, forEveryone);
  }
  addMessageListener(fn: (msg: ServerMessage) => void): void {
    return websocket.addMessageListener(this, fn);
  }
  removeMessageListener(fn: (msg: ServerMessage) => void): void {
    return websocket.removeMessageListener(this, fn);
  }
  setupVolButton(
    isUp: boolean,
    playlistContainer: BSGameObject,
    n?: string | number
  ): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
    return buttons.setupVolButton(this, isUp, playlistContainer, n);
  }
  setupSkipButton(
    isBack: boolean,
    playlistContainer: BSGameObject,
    n?: string | number
  ): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
    return buttons.setupSkipButton(this, isBack, playlistContainer, n);
  }
  volume(isUp: boolean): void {
    return buttons.volume(this, isUp);
  }
  volumeStep(isUp: boolean): number | null {
    return buttons.volumeStep(this, isUp);
  }
  setOwnVolume(value: number): void {
    return buttons.setOwnVolume(this, value);
  }
  mute(): void {
    return buttons.mute(this);
  }
  setupMuteButton(playlistContainer: BSGameObject, n?: string | number): Promise<SwapButtonState | null> {
    return buttons.setupMuteButton(this, playlistContainer, n);
  }
  trackHead(): void {
    return audioHead.trackHead(this);
  }
  setupHeadMarker(): Promise<void> {
    return audioHead.setupHeadMarker(this);
  }
  removeHeadMarker(): void {
    return audioHead.removeHeadMarker(this);
  }
  watchWorldPose(go: BSGameObject, key: 'handPose'): Promise<void> {
    return audioHead.watchWorldPose(this, go, key);
  }
  headPose(): HeadPose | null {
    return audioHead.headPose(this);
  }
  freshHeadPose(): Promise<HeadPose | null> {
    return audioHead.freshHeadPose(this);
  }
  setupSpatial(): void {
    return audioHead.setupSpatial(this);
  }
  updateSpatialVolume(position: BSVector3 | null | undefined, now?: boolean): void {
    return audioHead.updateSpatialVolume(this, position, now);
  }
  audioMode(): '2d' | '3d' {
    return audioHead.audioMode(this);
  }
  audioWorldPosition(): BSVector3 {
    return audioHead.audioWorldPosition(this);
  }
  audioSidePosition(side: string): BSVector3 | null {
    return audioHead.audioSidePosition(this, side);
  }
  hasAudioPosition(): boolean {
    return audioHead.hasAudioPosition(this);
  }
  canSetSpeakers(): boolean {
    return audioHead.canSetSpeakers();
  }
  wantsRealAudio(): boolean {
    return audioHead.wantsRealAudio(this);
  }
  fadeOn(): boolean {
    return audioHead.fadeOn(this);
  }
  fadesVolume(): boolean {
    return audioHead.fadesVolume(this);
  }
  loadAudioPref(): '2d' | '3d' {
    return audioHead.loadAudioPref(this);
  }
  setFade(fade: string): void {
    return audioHead.setFade(this, fade);
  }
  fadeLabel(): string {
    return audioHead.fadeLabel(this);
  }
  audioFadeRange(): [number, number] {
    return audioHead.audioFadeRange(this);
  }
  setAudioMode(mode: string): void {
    return audioHead.setAudioMode(this, mode);
  }
  audioModeLabel(): string {
    return audioHead.audioModeLabel(this);
  }
  audioScreenObject(): BSGameObject | null {
    return audioHead.audioScreenObject(this);
  }
  applyAudio(force?: boolean): Promise<void> {
    return audioHead.applyAudio(this, force);
  }
  setSpeaker(
    source: unknown,
    mode: '2d' | '3d',
    moved: boolean,
    place: SpeakerPlace | undefined
  ): Promise<{ side: string; label: string }> {
    return audioHead.setSpeaker(this, source, mode, moved, place);
  }
  speakerPlaces(go: BSGameObject, count: number): Promise<SpeakerPlace[]> {
    return audioHead.speakerPlaces(go, count);
  }
  speakerTransform(source: unknown): Promise<{ SetPosition(pos: BSVector3): Promise<void> | void } | null> {
    return audioHead.speakerTransform(source);
  }
  isVR(): Promise<boolean> {
    return handControls.isVR(this);
  }
  handPlaceChoice(): string {
    return handControls.handPlaceChoice(this);
  }
  handPlaceFits(place: string, vr: boolean): boolean {
    return handControls.handPlaceFits(place, vr);
  }
  handPlaces(): Promise<string[]> {
    return handControls.handPlaces(this);
  }
  handPlace(): Promise<string> {
    return handControls.handPlace(this);
  }
  nextHandPlace(): Promise<void> {
    return handControls.nextHandPlace(this);
  }
  setHandPlace(place: string): void {
    return handControls.setHandPlace(this, place);
  }
  handPlaceLabel(): string {
    return handControls.handPlaceLabel(this);
  }
  setupHandControls(): Promise<void> {
    return handControls.setupHandControls(this);
  }
  scheduleHandRejoin(): void {
    return handControls.scheduleHandRejoin(this);
  }
  buildHandControls(scene: BSScene): Promise<void> {
    return handControls.buildHandControls(this, scene);
  }
  handFrontPose(): Promise<{ position: BSVector3; rotation: BSVector3 } | null> {
    return handControls.handFrontPose(this);
  }
  handControlsCollapsed(): boolean {
    return handControls.handControlsCollapsed();
  }
  toggleHandControls(): void {
    return handControls.toggleHandControls(this);
  }
  showHandButtons(): void {
    return handControls.showHandButtons(this);
  }
  removeHandControls(): void {
    return handControls.removeHandControls(this);
  }
  handVolumeStep(k: number): void {
    return handControls.handVolumeStep(this, k);
  }
  handVolumeColour(lit: boolean, muted?: boolean): BSVector4 {
    return handControls.handVolumeColour(this, lit, muted);
  }
  updateHandVolume(): void {
    return handControls.updateHandVolume(this);
  }
  makeBlock(
    name: string,
    parent: BSGameObject,
    position: BSVector3,
    width: number,
    height: number,
    colour: BSVector4,
    onClick?: () => void,
    alive?: () => boolean
  ): Promise<BSGameObject> {
    return handControls.makeBlock(this, name, parent, position, width, height, colour, onClick, alive);
  }
  setupButton(
    playlistContainer: BSGameObject,
    name: string,
    xOffset: number,
    iconUrl: string | undefined,
    callback: () => void,
    text?: string
  ): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
    return buttons.setupButton(this, playlistContainer, name, xOffset, iconUrl, callback, text);
  }
  generateGuestUser(): void {
    return world.generateGuestUser(this);
  }
  getUniquId(): string {
    return world.getUniquId();
  }
  parseParams(currentScript: CurrentScriptLike): void {
    return paramsMod.parseParams(this, currentScript);
  }
  setRoom(code: string): void {
    return paramsMod.setRoom(this, code);
  }
  worldRoomQuery(): string {
    return paramsMod.worldRoomQuery(this);
  }
  joinInstanceRoom(): Promise<void> {
    return paramsMod.joinInstanceRoom(this);
  }
  parseSearchOptions(value: unknown): string[] {
    return paramsMod.parseSearchOptions(value);
  }
  positionIsSet(attr: string): boolean {
    return paramsMod.positionIsSet(this, attr);
  }
  setOrDefault(attr: string, defaultValue: string): void {
    return paramsMod.setOrDefault(this, attr, defaultValue);
  }
  setupWebsocket(
    type: string,
    messageCallback?: (data: string) => void,
    connectedCallback?: () => void,
    closeCallback?: () => void
  ): Promise<void> {
    return websocket.setupWebsocket(this, type, messageCallback, connectedCallback, closeCallback);
  }
  connected(): boolean {
    return websocket.connected(this);
  }
  sendMessage(msg: OutgoingMessage): boolean {
    return websocket.sendMessage(this, msg);
  }
  recieveBrowserMessage(msg: ServerMessage): void {
    return screenMod.recieveBrowserMessage(this, msg);
  }
  loadCaptionsPref(): boolean | undefined {
    return nativeMod.loadCaptionsPref(this);
  }
  setCaptions(on: boolean): void {
    return nativeMod.setCaptions(this, on);
  }
  sendBrowserMessage(msg: OutgoingMessage, noAck?: boolean): Promise<void> | undefined {
    return screenMod.sendBrowserMessage(this, msg, noAck);
  }
  makeAndAddElement<K extends keyof HTMLElementTagNameMap>(
    type: K,
    style?: Partial<CSSStyleDeclaration> | null,
    parent?: HTMLElement | null
  ): HTMLElementTagNameMap[K] {
    return world.makeAndAddElement(type, style, parent);
  }
  parseMessage(msg: string): void {
    return websocket.parseMessage(this, msg);
  }
  liveEnd(serverNow: number): number {
    return paramsMod.liveEnd(this, serverNow);
  }
  liveRange(serverNow: number): LiveRange | null {
    return paramsMod.liveRange(this, serverNow);
  }
  liveTimeText(t: number, range: LiveRange, timeCode: (s: number) => string): string {
    return paramsMod.liveTimeText(t, range, timeCode);
  }
  atLivePoint(t: number, range: LiveRange | null): boolean {
    return paramsMod.atLivePoint(t, range);
  }
  notifyListeners(json: ServerMessage): void {
    return websocket.notifyListeners(this, json);
  }
  requestState(): boolean {
    return websocket.requestState(this);
  }
  fixTrackMismatch(
    state: PlayerStateData | null | undefined,
    data: { track?: VideoItem; newTrackIndex?: number } | null | undefined
  ): boolean {
    return websocket.fixTrackMismatch(this, state, data);
  }
  getId(url: string): string | false {
    return paramsMod.getId(url);
  }
  getPlaylistId(urlOrId: string): string | null {
    return paramsMod.getPlaylistId(urlOrId);
  }
  getListLink(input: string): string | null {
    return paramsMod.getListLink(input);
  }
  getSingleLink(input: string): string | null {
    return paramsMod.getSingleLink(input);
  }
  getSavedLists(): SavedListItem[] {
    return paramsMod.getSavedLists(this);
  }
  listLabel(id: string): string {
    return paramsMod.listLabel(this, id);
  }
  setupToastify(): Promise<void> {
    return world.setupToastify(this);
  }
  _loadExternalScript(url: string): Promise<void> {
    return world._loadExternalScript(this, url);
  }
  setupSayNamesScript(callback?: null): Promise<unknown> {
    return world.setupSayNamesScript(this, callback);
  }
  setupCommandsScript(callback?: null): Promise<unknown> {
    return world.setupCommandsScript(this, callback);
  }
  setupScript(callback: null | undefined, name: string, attrs?: Record<string, string | undefined>): Promise<unknown> {
    return world.setupScript(this, callback, name, attrs);
  }
  back(): void {
    return buttons.back(this);
  }
  forward(): void {
    return buttons.forward(this);
  }
  vol(num: number): void {
    return buttons.vol(this, num);
  }

  destroy(): void {
    // To Use : window.cleanupVideoPlayer();
    console.log('Cleaning up Fire-V-Player instance...');
    // Builds still running (buttons, screen, hand controls) stop when they see this.
    this.destroyed = true;
    Core.volumeShare().cores.delete(this);
    clearInterval(this.audioTimer);
    clearTimeout(this.handRejoinTimer);
    clearTimeout(this.headRejoinTimer);
    if (this.blockedTimer) clearInterval(this.blockedTimer);
    clearInterval(this.secondScreenTimer);
    this.blockedTimer = null;
    if (this.adminWriteTimer) clearTimeout(this.adminWriteTimer);
    this.adminWriteTimer = null;
    if (this.modeWriteTimer) clearTimeout(this.modeWriteTimer);
    this.modeWriteTimer = null;
    this.removeJoinLeaveButton();
    this.previewVideo = null;

    if (this.playlistPanel) {
      this.playlistPanel.destroy();
      this.playlistPanel = null;
    }

    clearInterval(this.heartbeatTimer);
    clearTimeout(this.silenceTimer);
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.onclose = null; // prevent reconnection logic
      this.ws.close();
      console.log('WebSocket disconnected.');
    }

    this.createdElements.forEach(element => {
      if (element.parentNode) {
        element.parentNode.removeChild(element as Node);
      }
    });
    this.createdElements = [];
    console.log('Removed created DOM elements.');

    if (this.nativeScreen) {
      this.nativeScreen.destroy();
      this.nativeScreen = null;
    }
    if (this.tubiLookup) {
      this.tubiLookup.destroy();
      this.tubiLookup = null;
    }
    if (this.ytResolver) {
      this.ytResolver.destroy();
      this.ytResolver = null;
    }
    this.screenReady = false;

    // The world's objects: the screen, buttons, hand controls and anything else made here.
    this.removeBrowser();
    this.releaseSecondScreens(); // black, and findable by the next player
    // The space page goes back to how it was (Altspace's space-page screen).
    this.releaseSpaceSurface();
    this.removeHandControls();
    this.worldObjects.slice().forEach(go => this.destroyObject(go));
    this.worldObjects = [];
    const scene = this.banterScene();
    if (scene && typeof scene.Off === 'function') {
      if (this.onPoseUpdate) scene.Off('pose-update', this.onPoseUpdate);
      if (this.onHeadPose) scene.Off('pose-update', this.onHeadPose);
      if (this.onHandUserLeft) scene.Off('user-left', this.onHandUserLeft);
      if (this.onHandUserJoined) scene.Off('user-joined', this.onHandUserJoined);
      if (this.onHeadUserLeft) scene.Off('user-left', this.onHeadUserLeft);
      if (this.onHeadUserJoined) scene.Off('user-joined', this.onHeadUserJoined);
      if (this.onSpaceStateChanged) scene.Off('space-state-changed', this.onSpaceStateChanged);
      if (this.onSpaceStateError) scene.Off('space-state-error', this.onSpaceStateError);
    }
    this.onSpaceStateChanged = this.onSpaceStateError = null;
    this.onPoseUpdate =
      this.onHeadPose =
      this.onHandUserLeft =
      this.onHandUserJoined =
      this.onHeadUserLeft =
      this.onHeadUserJoined =
        null;
    this.watchingHandUser = false;
    console.log("Removed the world's objects.");

    // Remove any global references to this instance
    this.browser = null;
    this.playlistContainer = null;
    this.playlistButtonHolder = null;
    this.playlistButtonText = null;
    this.muteButton = this.playPauseButton = null;
    this.extraButtonRows = null;
    this.ws = null;
    if (window.playlistPlayerInstance) {
      window.playlistPlayerInstance = null;
    }
    if (window.karaokePlayerInstance) {
      window.karaokePlayerInstance = null;
    }
    // Nullify the other global instances to allow for complete garbage collection.
    if (window.playerInstance) {
      window.playerInstance = null;
    }
    if (window.playlistUiInstance) {
      window.playlistUiInstance = null;
    }
    if (window.karaokeUiInstance) {
      window.karaokeUiInstance = null;
    }
    window.videoPlayerCore = null;

    // Remove event listeners from the window, if any were added directly.
    // This is a general cleanup step.
    window.onYouTubeIframeAPIReady = null;
    // You might have other global event listeners. Add them here as needed.

    console.log('Clean up complete.');
  }

  setupSearchOverlay(searchCallback: (query: string) => void, storageKey: string): void {
    return buttons.setupSearchOverlay(this, searchCallback, storageKey);
  }
}
