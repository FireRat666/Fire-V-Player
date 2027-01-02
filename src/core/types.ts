// Internal state interfaces and the CoreState contract coordinating all src/core/ modules.

import type {
  BSBrowserComponent,
  BSBrowserMessageEvent,
  BSGameObject,
  BSMaterialComponent,
  BSQuaternion,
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
  LyricsMode,
  ServerMessage,
  SingerItem,
  SingerLayout,
  SingerLayoutParent,
  TubiResolver,
  Vec3Tuple,
  VideoItem,
  YouTubeCapsCarry,
  YouTubeSoundTrial,
  YouTubeTrackChoice,
  YouTubeTrackEntry,
  YouTubeTracksInfo
} from '../shared';

export type { YouTubeSoundTrial, YouTubeTrackChoice };
import type {
  NativeScreenInstance,
  PlaylistPanelHandle,
  YouTubeResolverInstance
} from './external';

export type TimerHandle = ReturnType<typeof setTimeout>;
export type IntervalHandle = ReturnType<typeof setInterval>;

export interface CurrentScriptLike {
  src?: string;
  snippet?: unknown;
  attributes?: ArrayLike<{ name: string; value: string }>;
  getAttribute(name: string): string | null;
  parentNode?: Node | null;
}

export interface ScreenNotice {
  text: string;
  until: number;
}

export interface ResumePoint {
  link: string;
  start: number;
}

export interface SpaceSurfaceState {
  owner: string;
  sized: boolean;
  size: [number, number] | null;
  named: boolean;
  layer: HTMLDivElement | null;
  onMessage: ((e: MessageEvent) => void) | null;
  original: [number, number];
}

export interface BrowserState {
  url: string;
  go: BSGameObject | null;
  component: BSBrowserComponent | null;
  queue: string[];
  removed: boolean;
  surface: SpaceSurfaceState | null;
  resume?: ResumePoint | null;
  previewResume?: ResumePoint | null;
  ready?: Promise<void>;
  size?: [number, number];
  textureReady?: boolean;
  textureTimer?: TimerHandle;
  repointTimers?: TimerHandle[];
  navigation?: number;
  iframe?: HTMLIFrameElement | null;
  loaded?: boolean;
  origin?: string;
  audioFade?: string;
  link?: { browser: BrowserState | null }; // see keepBrowser
}

export interface SpareBrowser {
  go: BSGameObject;
  component: BSBrowserComponent;
  link: { browser: BrowserState | null };
  timer: TimerHandle;
}

export interface SwapButtonState {
  holder: BSGameObject;
  icons: Record<string, BSGameObject>;
  state: string | null;
  shown: boolean;
}

export interface ButtonRowResult {
  playlistHolder: BSGameObject | null;
  playlistLabel: BSGameObject | null;
  labelKaraoke: boolean;
  muteButton: SwapButtonState | null;
  playPauseButton: SwapButtonState | null;
}

export interface ExtraButtonRow extends ButtonRowResult {
  container: BSGameObject;
}

export interface VolumeStreak {
  up: boolean;
  at: number;
  n: number;
}

export interface HandVolumePress {
  k: number;
  at: number;
}

export interface EmbedCaptionsState {
  videoId: string;
  tracks: YouTubeTrackEntry[];
  current: string;
  translated: boolean;
  canTranslate: boolean;
  browser: BrowserState | null;
}

export type EmbedCapsIntent = YouTubeCapsCarry;

export interface EmbedCapsAsked {
  videoId: string;
  id: string;
  n: number;
}

export interface MakeObjectOpts {
  parent?: BSGameObject | null;
  position?: BSVector3;
  rotation?: BSVector3;
  quaternion?: BSQuaternion;
  scale?: BSVector3;
  layer?: number;
}

export interface MakeImageOpts {
  rotation?: BSVector3;
  layer?: number;
  made?: BSGameObject[];
  alive?: () => boolean;
}

export interface BrowserAction {
  actionType: string;
  strParam1?: string;
  numParam1?: number;
  numParam2?: number;
}

export interface YouTubeStuckOptions {
  embed?: boolean;
  unavailable?: boolean;
  title?: string;
}

export interface SpeakerPlace {
  transform: BSUnityTransform & { SetPosition(pos: BSVector3): Promise<void> | void };
  name: string;
}

export interface HandOverResult {
  audioOnce?: string;
}

export interface CoreState {
  // Basic config & bootstrap
  urlParams: URLSearchParams;
  isKaraoke: boolean;
  createdElements: Array<HTMLElement | CurrentScriptLike>;
  worldObjects: BSGameObject[];
  hostUrl: string;
  hostProtocol?: string;
  currentScript?: CurrentScriptLike | null;
  params: CoreParams;
  imIn?: boolean;
  destroyed?: boolean;
  staleWarned?: string;
  defaultMode?: 'playlist' | 'karaoke';
  modeOverride?: 'playlist' | 'karaoke' | null;
  modeStateRead?: boolean;
  serverVersion?: string;
  updating?: boolean; // the server's newer build is being loaded (see update.ts)
  allowUntrusted?: boolean;
  allowMature?: boolean;
  roomFromAddress?: boolean;
  instanceRoomJoined?: boolean;
  instanceRoomUnknown?: boolean;
  extraButtonRowNumbers?: number[];
  karaokeSearchOptions?: string[];

  // Player state & WebSocket
  player?: PlayerStateData | null;
  ws?: WebSocket | null;
  roomJoined?: boolean;
  connectedOnce?: boolean;
  lastHeard?: number;
  heartbeatTimer?: IntervalHandle;
  silenceTimer?: TimerHandle;
  reconnectTimer?: TimerHandle;
  messageListeners?: Array<(msg: ServerMessage) => void>;
  nowPlaying?: NowPlayingInfo | null;
  countdownUntil?: number;
  autoSync?: boolean;
  captions?: boolean;
  lyrics?: LyricsMode;
  blocked?: boolean;
  blockedTimer?: IntervalHandle | null;

  // Browser / native / space / second screens
  initialUrl?: string;
  screenReady?: boolean;
  browser?: BrowserState | null;
  browserAcks?: Record<string, () => void>;
  spaceSurface?: SpaceSurfaceState | null;
  spareBrowser?: SpareBrowser | null;
  secondScreens?: Set<BSMaterialComponent>;
  secondScreenCount?: number;
  secondScreenAskLogged?: boolean;
  secondScreenTimer?: IntervalHandle;
  viewerResolution?: number | null;
  lastScreenReload?: number;
  screenNotice?: ScreenNotice;

  // Native video / YouTube / Tubi
  nativeScreen?: NativeScreenInstance | null;
  karaokeBackup?: import('./karaoke-backup').KaraokeBackup;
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
  clickSites?: Record<string, boolean>;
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

  // Buttons, panel, karaoke Singers button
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
  playlistPanelFailed?: boolean;
  _lastPlaylistToggle?: number;
  singerToken?: object | null;
  singerButtonElements?: BSGameObject[];
  singerPose?: PoseSample | null;
  singerLayout?: SingerLayout | null;

  // Volume, head & spatial audio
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

  // Hand controls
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
  headWatched?: BSGameObject | null;

  // Mode / admin state listeners & timers
  watchingMode?: boolean;
  onSpaceStateChanged?: ((e: never) => void) | null;
  onSpaceStateError?: ((e: never) => void) | null;
  modeWriteTimer?: TimerHandle | null;
  adminWriteTimer?: TimerHandle | null;
  modeSwitch?: Promise<void>;

  // Cross-module prototype methods (called through `core` so tests can stub/override any method)
  getProtocol(): string;
  getWsProtocol(): string;
  checkBuildMarks(): void;
  staleFilesText(): string;
  warnStaleFiles(): void;
  updateAvailable(): string;
  updatePlayer(): Promise<boolean>;
  init(): Promise<void>;
  setupBrowserElement(url: string): Promise<void>;
  inWorld(): boolean;
  vec3(str: unknown, def: Vec3Tuple): Vec3Tuple;
  vec3(str: unknown, def: null): Vec3Tuple | null;
  vec3<T extends Vec3Tuple | null>(str: unknown, def: T): Vec3Tuple | T;
  toUnityPos(v: Vec3Tuple): BSVector3;
  toUnityEuler(v: Vec3Tuple): BSVector3;
  toVector3(v: Vec3Tuple): BSVector3;
  screenTransform(): SingerLayoutParent;
  modernSdk(): boolean;
  bsComponent(name: string, settings: Record<string, unknown>, oldName: string, oldArgs?: unknown[]): unknown;
  addComponent<T>(go: BSGameObject, component: T): Promise<T>;
  makeObject(name: string, opts?: MakeObjectOpts): Promise<BSGameObject>;
  forgetObjects(list: Array<BSGameObject | null | undefined>): void;
  destroyObject(go: BSGameObject | null | undefined): void;
  white(): BSVector4;
  makeIconButton(
    name: string,
    parent: BSGameObject,
    position: BSVector3,
    size: number,
    iconUrl: string | undefined,
    callback: () => void,
    rotation?: BSVector3,
    alive?: () => boolean
  ): Promise<BSGameObject>;
  pressLook(go: BSGameObject): void;
  accentTint(): BSVector4;
  makeImage(
    name: string,
    parent: BSGameObject,
    position: BSVector3,
    width: number,
    height: number,
    url: string | undefined,
    opts?: MakeImageOpts
  ): Promise<BSGameObject>;
  assetUrl(file: string): string;
  addColliderBox(go: BSGameObject, size: BSVector3, isTrigger: boolean): Promise<unknown>;
  wantsNativeScreen(link: string): boolean;
  playFileInBrowser(link: string, why?: string, reason?: string): void;
  wantsNativeYouTube(link: string): boolean;
  youtubeResolver(): YouTubeResolverInstance;
  tubiResolver(): Promise<TubiResolver | null>;
  answerTubiStream(data: { n?: unknown; link?: unknown } | null | undefined): Promise<void>;
  youtubeMaxHeight(): number;
  dropYouTubeQuality(height?: number): boolean;
  youtubeNativePlayed(): void;
  rebuildNativeScreen(audioOnce?: string | null, observed?: boolean): void;
  needsClickableScreen(link: string): boolean;
  currentLink(): string;
  defaultLink(): string;
  askDefaultPlaylist(): void;
  screenLink(): string;
  startPreview(video: VideoItem | null | undefined): void;
  stopPreview(): void;
  browserUrl(): string;
  updateScreen(json?: ServerMessage): void;
  carryCaptions(old: NativeScreenInstance): void;
  handOver(old: NativeScreenInstance | null | undefined, link: string): HandOverResult;
  reloadScreen(): void;
  youtubeTrackChoice(id: string): YouTubeTrackChoice;
  youtubeTracks(): YouTubeTracksInfo | null;
  youtubeCaptionsMissing(): boolean;
  embedCaptionTracks(data: Record<string, unknown> | null | undefined): void;
  chooseYouTubeTrack(id: string, kind: 'audio' | 'caps', trackId: string): void;
  setYouTubeAudio(trackId: string): void;
  youtubeSoundTrial(id: string): YouTubeSoundTrial | null;
  youtubeSoundSettled(id: string, ok: boolean, trial: YouTubeSoundTrial | null | undefined): void;
  setYouTubeCaptions(trackId: string, retry?: boolean, carried?: boolean): void;
  forgetNativeFailures(): void;
  nativeAnotherGo(link: string): void;
  youtubeGetsClickableScreen(): void;
  browserYouTubeStuck(link: string, opts?: YouTubeStuckOptions): void;
  sendUnavailable(): void;
  removeBrowser(keep?: boolean): void;
  createBrowser(url: string, surface?: SpaceSurfaceState | null): void;
  buildBrowser(browser: BrowserState): Promise<void>;
  addScreenShape(parent: BSGameObject): Promise<void>;
  runBrowserActions(actions: BrowserAction[]): boolean;
  setBrowserUrl(url: string): void;
  sendPreviewToPage(): void;
  onBrowserMessage(e: BSBrowserMessageEvent | null | undefined): void;
  clickBrowser(x?: number, y?: number, fx?: number, fy?: number): void;
  spaceScreenSetting(): 'off' | 'auto';
  spacePageIs(w: number, h: number): boolean;
  requestSpacePageSize(w: number, h: number): boolean;
  setSpacePageSize(w: number, h: number): Promise<boolean>;
  claimSpaceSurface(): Promise<SpaceSurfaceState | null>;
  releaseSpaceSurface(): void;
  logSpaceScreenCover(iframe: HTMLIFrameElement): void;
  playerPageOrigin(): string;
  spaceScreenUrl(url: string): string;
  buildSpaceScreen(browser: BrowserState): Promise<void>;
  postToSpaceScreen(browser: BrowserState, data: string): void;
  onSpaceScreenMessage(e: MessageEvent): void;
  secondScreenTexture(): string | null;
  browserTextureReady(browser: BrowserState | null | undefined, why: string): void;
  repointSecondScreens(browser: BrowserState): void;
  secondScreenLoadingUrl(): string;
  findSecondScreens(): BSMaterialComponent[];
  askMaterialTextures(scene: BSScene, materials: BSMaterialComponent[]): void;
  secondScreenSummary(): string;
  syncSecondScreens(): void;
  releaseSecondScreens(): void;
  clampResolution(value: unknown): number | null;
  defaultResolution(): number;
  isStandaloneDevice(): boolean;
  isStandaloneHeadset(): boolean;
  viewerMaxResolution(): number;
  screenResolutionChoices(): number[];
  screenResolution(): number;
  screenPageSize(): [number, number];
  browserScale(): BSVector3;
  loadResolutionPref(): number;
  setScreenResolution(width: number | null): void;
  applyScreenResolution(): void;
  screenButtonLayout(): Record<string, number>;
  setupBrowserUi(): Promise<void>;
  fillButtonRow(container: BSGameObject, n?: string | number): Promise<ButtonRowResult>;
  hasPlaylistButton(n?: string | number): boolean;
  setupSwapButton(
    parent: BSGameObject,
    name: string,
    position: BSVector3,
    icons: Record<string, string | undefined>,
    callback: () => void,
    size?: number,
    alive?: () => boolean
  ): Promise<SwapButtonState | null>;
  showSwapButton(button: SwapButtonState | null | undefined, state: string, shown?: boolean): void;
  setActive(go: BSGameObject | null | undefined, on: boolean): void;
  isHost(): boolean;
  updateScreenButtons(): void;
  setVolume(isUp: boolean, amount?: number): void;
  heardVolume(): number;
  setVolumeScale(scale: number): void;
  applyVolumeScale(): void;
  sendVolume(type?: string): Promise<void> | undefined;
  setAbsoluteVolume(amount: number): void;
  setVolumeIncrement(amount: number): void;
  setupJoinLeaveButton(): Promise<void>;
  watchBoxTrigger(boxTrigger: BSGameObject, triggerEnter: boolean, triggerExit: boolean): void;
  watchSingerButton(button: BSGameObject, token: object): Promise<void>;
  removeJoinLeaveButton(): void;
  notice(text: string, ms?: number): void;
  currentNotice(): string;
  showToast(text: string, duration?: number): void;
  setupPlaylistButton(playlistContainer: BSGameObject, n?: string | number): Promise<{ holder: BSGameObject; label: BSGameObject | null }>;
  makeButtonLabel(name: string, holder: BSGameObject, text: string): Promise<BSGameObject>;
  setPlaylistLabel(karaoke: boolean): Promise<void>;
  openPlaylist(where?: string): void;
  playlistUnavailable(reason?: string): void;
  openPage(url: string): boolean;
  roomForLog<T>(room: T): T;
  urlForLog(url: string): string;
  shouldUsePlaylistPanel(): boolean;
  setupPlaylistPanel(): Promise<void>;
  getMode(): 'karaoke' | 'playlist';
  banterScene(): BSScene | null;
  isSpaceAdmin(): boolean;
  parseModeValue(value: unknown): 'karaoke' | 'playlist' | null;
  readModeOverride(): 'karaoke' | 'playlist' | null;
  loadModeOverride(timeoutMs?: number): Promise<'karaoke' | 'playlist' | null>;
  retryModeOverride(tries?: number, everyMs?: number): Promise<void>;
  watchModeOverride(): void;
  setModeOverride(mode: 'karaoke' | 'playlist' | null): boolean | null;
  modeWriteRefused(code?: string): void;
  adminTakeOver(): boolean | null;
  adminStateChanged(c: { isPublic?: boolean; type?: string; newValue?: unknown }): void;
  protectedValueHas(key: string, text: string): boolean;
  adminWriteRefused(code?: string): void;
  nextSinger(): SingerItem | null;
  setBlocked(blocked: boolean): void;
  setScreenInteraction(enabled: boolean): void;
  forceFullVolume(unmute: boolean): void;
  switchMode(mode: string, forEveryone?: boolean): Promise<void>;
  _switchMode(mode: string, forEveryone?: boolean): Promise<void>;
  addMessageListener(fn: (msg: ServerMessage) => void): void;
  removeMessageListener(fn: (msg: ServerMessage) => void): void;
  setupVolButton(isUp: boolean, playlistContainer: BSGameObject, n?: string | number): Promise<{ holder: BSGameObject; label: BSGameObject | null }>;
  setupSkipButton(isBack: boolean, playlistContainer: BSGameObject, n?: string | number): Promise<{ holder: BSGameObject; label: BSGameObject | null }>;
  volume(isUp: boolean): void;
  volumeStep(isUp: boolean): number | null;
  setOwnVolume(value: number): void;
  mute(): void;
  setupMuteButton(playlistContainer: BSGameObject, n?: string | number): Promise<SwapButtonState | null>;
  trackHead(): void;
  setupHeadMarker(): Promise<void>;
  removeHeadMarker(): void;
  syncHeadWatch(): void;
  watchWorldPose(go: BSGameObject, key: 'handPose'): Promise<void>;
  headPose(): HeadPose | null;
  freshHeadPose(): Promise<HeadPose | null>;
  setupSpatial(): void;
  updateSpatialVolume(position: BSVector3 | null | undefined, now?: boolean): void;
  audioMode(): '2d' | '3d';
  audioWorldPosition(): BSVector3;
  audioSidePosition(side: string): BSVector3 | null;
  hasAudioPosition(): boolean;
  canSetSpeakers(): boolean;
  wantsRealAudio(): boolean;
  fadeOn(): boolean;
  fadesVolume(): boolean;
  loadAudioPref(): '2d' | '3d';
  setFade(fade: string): void;
  fadeLabel(): string;
  audioFadeRange(): [number, number];
  setAudioMode(mode: string): void;
  audioModeLabel(): string;
  audioScreenObject(): BSGameObject | null;
  applyAudio(force?: boolean): Promise<void>;
  setSpeaker(source: unknown, mode: '2d' | '3d', moved: boolean, place: SpeakerPlace | undefined): Promise<{ side: string; label: string }>;
  speakerPlaces(go: BSGameObject, count: number): Promise<SpeakerPlace[]>;
  speakerTransform(source: unknown): Promise<{ SetPosition(pos: BSVector3): Promise<void> | void } | null>;
  isVR(): Promise<boolean>;
  handPlaceChoice(): string;
  handPlaceFits(place: string, vr: boolean): boolean;
  handPlaces(): Promise<string[]>;
  handPlace(): Promise<string>;
  nextHandPlace(): Promise<void>;
  setHandPlace(place: string): void;
  handPlaceLabel(): string;
  setupHandControls(): Promise<void>;
  scheduleHandRejoin(): void;
  buildHandControls(scene: BSScene): Promise<void>;
  handFrontPose(): Promise<{ position: BSVector3; rotation: BSVector3 } | null>;
  handControlsCollapsed(): boolean;
  toggleHandControls(): void;
  showHandButtons(): void;
  removeHandControls(): void;
  handVolumeStep(k: number): void;
  handVolumeColour(lit: boolean, muted?: boolean): BSVector4;
  updateHandVolume(): void;
  makeBlock(
    name: string,
    parent: BSGameObject,
    position: BSVector3,
    width: number,
    height: number,
    colour: BSVector4,
    onClick?: () => void,
    alive?: () => boolean
  ): Promise<BSGameObject>;
  setupButton(
    playlistContainer: BSGameObject,
    name: string,
    xOffset: number,
    iconUrl: string | undefined,
    callback: () => void,
    text?: string
  ): Promise<{ holder: BSGameObject; label: BSGameObject | null }>;
  generateGuestUser(): void;
  getUniquId(): string;
  parseParams(currentScript: CurrentScriptLike): void;
  setRoom(code: string): void;
  worldRoomQuery(): string;
  joinInstanceRoom(): Promise<void>;
  parseSearchOptions(value: unknown): string[];
  positionIsSet(attr: string): boolean;
  setOrDefault(attr: string, defaultValue: string): void;
  setupWebsocket(
    type: string,
    messageCallback?: (data: string) => void,
    connectedCallback?: () => void,
    closeCallback?: () => void
  ): Promise<void>;
  connected(): boolean;
  sendMessage(msg: OutgoingMessage): boolean;
  recieveBrowserMessage(msg: ServerMessage): void;
  loadCaptionsPref(): boolean | undefined;
  setCaptions(on: boolean): void;
  setLyrics(mode: LyricsMode): void;
  sendBrowserMessage(msg: OutgoingMessage, noAck?: boolean): Promise<void> | undefined;
  parseMessage(msg: string): void;
  liveEnd(serverNow: number): number;
  liveRange(serverNow: number): LiveRange | null;
  liveTimeText(t: number, range: LiveRange, timeCode: (s: number) => string): string;
  atLivePoint(t: number, range: LiveRange | null): boolean;
  notifyListeners(json: ServerMessage): void;
  requestState(): boolean;
  fixTrackMismatch(state: PlayerStateData | null | undefined, data: { track?: VideoItem; newTrackIndex?: number } | null | undefined): boolean;
  getId(url: string): string | false;
  getPlaylistId(urlOrId: string): string | null;
  getListLink(input: string): string | null;
  getSingleLink(input: string): string | null;
  getSavedLists(): SavedListItem[];
  listLabel(id: string): string;
  setupToastify(): Promise<void>;
  _loadExternalScript(url: string): Promise<void>;
  setupSayNamesScript(callback?: null): Promise<unknown>;
  setupCommandsScript(callback?: null): Promise<unknown>;
  setupScript(callback: null | undefined, name: string, attrs?: Record<string, string | undefined>): Promise<unknown>;
  back(): void;
  forward(): void;
  vol(num: number): void;
  destroy(): void;
}
