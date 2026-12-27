// Narrow TypeScript interfaces for external globals used by the playlist panel:
// the Altspace/Banter Creator SDK (BS), Core (public/core.js), Commands (public/commands.js),
// FvpI18n (public/i18n.js), MediaSources (public/media-sources.js), FireSiteBrowser
// (public/site-browser.js), FireQR (public/qr.js), FireLog (public/core.js), and server messages.

export interface BSVector2 {
  x: number;
  y: number;
}

export interface BSVector3 {
  x: number;
  y: number;
  z: number;
}

export interface BSVector4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface BSQuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type Vec3Tuple = [number, number, number];
export type QuatTuple = [number, number, number, number];
export type Vec3Input = Vec3Tuple | BSVector3;
export type QuatInput = QuatTuple | BSQuaternion;

export type BSStyleValue = string | number | undefined;
export type BSStyleMap = Record<string, BSStyleValue>;

export interface BSUIChangeEvent {
  value?: string | number | boolean | null;
}

export interface BSUIMouseEvent {
  button?: number;
  clientX?: number;
  clientY?: number;
}

export interface BSUIKeyEvent {
  key?: string;
  keyCode?: number;
}

export interface BSUIWheelEvent {
  deltaY?: number;
}

export interface BSUIElementBase {
  SetStyles(styles: BSStyleMap): void;
  AddClass?(className: string): void;
  RemoveClass?(className: string): void;
  OnClick?(handler: () => void): void;
  OnMouseDown?(handler: (e?: BSUIMouseEvent) => void): void;
  OnMouseMove?(handler: (e?: BSUIMouseEvent) => void): void;
  OnMouseUp?(handler: (e?: BSUIMouseEvent) => void): void;
  OnMouseEnter?(handler: () => void): void;
  OnMouseLeave?(handler: () => void): void;
  OnWheel?(handler: (e?: BSUIWheelEvent) => void): void;
  OnChange?(handler: (e?: BSUIChangeEvent) => void): void;
  OnKeyDown?(handler: (e?: BSUIKeyEvent) => void): void;
  Focus?(): void;
}

export interface BSUIKitIcon extends BSUIElementBase {
  icon: string;
  size: string;
  tone?: string;
  image: string;
}

export interface BSUIKitProgressBar extends BSUIElementBase {
  value: number;
  tone: string;
  size: string;
}

export interface BSUIKitSpinner extends BSUIElementBase {
  size: string;
  tone: string;
}

export interface BSUIKitToggle extends BSUIElementBase {
  checked: boolean;
  fvpToggle?: boolean;
  OnChange(handler: (e?: BSUIChangeEvent) => void): void;
}

export interface BSUIKitSlider extends BSUIElementBase {
  minValue: number;
  maxValue: number;
  step: number;
  showValue: boolean;
  tone: string;
  value: number;
  OnChange(handler: (e?: BSUIChangeEvent) => void): void;
}

export type DropdownChoice = [string, string] | [string, string, boolean];

export interface BSUIKitDropdown extends BSUIElementBase {
  size: string;
  choices: string;
  value: string;
  fvpChoices?: DropdownChoice[];
  fvpShown?: [string, string][];
  OnChange(handler: (e?: BSUIChangeEvent) => void): void;
}

export interface BSUIKitTabs extends BSUIElementBase {
  variant: string;
  choices: string;
  value: string;
  OnChange(handler: (e?: BSUIChangeEvent) => void): void;
}

export interface BSUIKitCountPill extends BSUIElementBase {
  icon: string;
  count: string;
  size: string;
  interactive: boolean;
}

export interface BSUIKitSurface extends BSUIElementBase {
  variant: string;
  padding: string;
  fvpNoTheme?: boolean;
}

export interface BSUIKitScrollView extends BSUIElementBase {}

export interface BSUIKitTextField extends BSUIElementBase {
  size: string;
  placeholder: string;
  value: string;
  _value?: string;
  fvpPlaceholder?: string;
  OnChange(handler: (e?: BSUIChangeEvent) => void): void;
}

export interface PanelElementMetadata {
  fvpRaw?: Record<string, string>;
  fvpNoTheme?: boolean;
  fvpButton?: boolean;
  fvpFontSize?: string;
  fvpColor?: string;
  fvpLiteral?: boolean;
  fvpRawText?: string | null;
  fvpKit?: boolean;
  fvpRound?: boolean;
  fvpOnDark?: boolean;
  fvpVariant?: string;
  fvpOwnBg?: string;
  fvpIconSize?: string | null;
  fvpImg?: BSUIKitIcon;
  fvpImgHad?: boolean;
  fvpKitRow?: boolean;
  fvpTextProp?: 'text' | 'title' | 'label' | 'description' | 'message';
  fvpProxy?: PanelElement;
  fvpDesc?: TextPropProxy;
  fvpProgress?: BSUIKitProgressBar;
}

export interface TextPropProxy {
  fvpTextProp: 'description';
  fvpProxy: PanelElement;
  fvpLiteral?: boolean;
  fvpRawText?: string | null;
}

export interface PanelElement extends BSUIElementBase, PanelElementMetadata {
  text?: string;
  icon?: string;
  iconPosition?: string;
  variant?: string;
  size?: string;
  title?: string;
  eyebrow?: string;
  label?: string;
  description?: string;
  message?: string;
}

export interface ProgressBarTarget {
  fvpProgress: BSUIKitProgressBar;
  fvpKit?: false;
  fvpKitRow?: false;
}

export type SetTextTarget = PanelElement | TextPropProxy;
export type SetStyleTarget = PanelElement | ProgressBarTarget | BSUIKitIcon | BSUIKitToggle | BSUIKitDropdown | BSUIKitSpinner | BSUIKitCountPill | BSUIKitScrollView | BSUIKitSurface | BSUIKitTabs | BSUIKitTextField;

export interface BSUIPanel {
  SetBackgroundColor?(color: BSVector4): void;
  CreateVisualElement(parent?: BSUIElementBase): PanelElement;
  CreateLabel(text: string | undefined, parent?: BSUIElementBase): PanelElement;
  CreateButton(parent?: BSUIElementBase): PanelElement;
  CreateKitButton(parent?: BSUIElementBase): PanelElement;
  CreateKitIconButton(parent?: BSUIElementBase): PanelElement;
  CreateKitIcon(parent?: BSUIElementBase): BSUIKitIcon;
  CreateKitScrollView(parent?: BSUIElementBase): BSUIKitScrollView;
  CreateKitDropdown(parent?: BSUIElementBase): BSUIKitDropdown;
  CreateKitSurface(parent?: BSUIElementBase): BSUIKitSurface;
  CreateKitSectionHeader(parent?: BSUIElementBase): PanelElement;
  CreateKitOptionRow(parent?: BSUIElementBase): PanelElement;
  CreateKitToggle(parent?: BSUIElementBase): BSUIKitToggle;
  CreateKitSlider?(parent?: BSUIElementBase): BSUIKitSlider;
  CreateKitChip(parent?: BSUIElementBase): PanelElement;
  CreateKitProgressBar(parent?: BSUIElementBase): BSUIKitProgressBar;
  CreateKitSpinner(parent?: BSUIElementBase): BSUIKitSpinner;
  CreateKitTabs(parent?: BSUIElementBase): BSUIKitTabs;
  CreateKitSearchBar(parent?: BSUIElementBase): BSUIKitTextField;
  CreateKitTextField(parent?: BSUIElementBase): BSUIKitTextField;
  CreateKitEmptyState(parent?: BSUIElementBase): PanelElement;
  CreateKitCountPill(parent?: BSUIElementBase): BSUIKitCountPill;
}

export interface BSUIPanelConstructor {
  new (resolution: BSVector2, screenSpace?: boolean): BSUIPanel;
  prototype: Partial<BSUIPanel>;
}

export interface BSTransform {
  localPosition: BSVector3;
  localEulerAngles: BSVector3;
  position?: BSVector3;
  rotation?: BSQuaternion;
}

export interface BSRigidbody {
  isKinematic: boolean;
  velocity: BSVector3;
  angularVelocity: BSVector3;
}

export interface BSBrowserComponent {
  url?: string;
  ToggleInteraction?(on: boolean): void;
  RunActions?(json: string): void;
}

export interface BSBrowserMessageEvent {
  detail?: unknown;
}

export interface BSGameObjectConfig {
  name: string;
  parent?: BSGameObject;
  localPosition?: BSVector3;
  localEulerAngles?: BSVector3;
  localScale?: BSVector3;
}

export interface BSGameObject {
  Async(): Promise<BSGameObject>;
  AddComponent<T>(component: T): Promise<T | undefined>;
  SetLocalPosition?(pos: BSVector3): Promise<void>;
  SetLocalEulerAngles?(euler: BSVector3): Promise<void>;
  SetNetworkId?(id: string): Promise<void>;
  SetLayer?(layer: number): Promise<void>;
  WatchTransform?(props: unknown[], cb: (t: { position?: BSVector3; rotation?: BSQuaternion }) => void): Promise<void>;
  ReleaseGrab?(): Promise<boolean>;
  On(event: string, handler: (e: BSBrowserMessageEvent) => void): void;
  Destroy?(): void;
  transform?: BSTransform;
}

export interface BSSceneUserEvent {
  detail?: { isLocal?: boolean };
}

export interface BSSceneButtonEvent {
  detail?: { side?: unknown; button?: unknown };
}

export interface BSSceneTranscriptionEvent {
  detail?: { id?: string; message?: string };
}

export interface BSScene {
  localUser?: { uid?: string };
  StartTTS?(arg: boolean): Promise<void> | void;
  StopTTS?(id: string): Promise<void> | void;
  LegacyAttachObject?(go: BSGameObject, uid: string, attach: number): Promise<void>;
  On?(event: string, handler: (e: never) => void): void;
  Off?(event: string, handler: (e: never) => void): void;
}

export interface BSNamespace {
  Vector2: new (x: number, y: number) => BSVector2;
  Vector3: new (x: number, y: number, z: number) => BSVector3;
  Vector4: new (x: number, y: number, z: number, w: number) => BSVector4;
  GameObject: new (config: BSGameObjectConfig) => BSGameObject;
  UI?: BSUIPanelConstructor;
  BanterUI?: BSUIPanelConstructor;
  Browser?: unknown;
  BanterBrowser?: unknown;
  Rigidbody?: new (opts: {
    mass: number;
    drag: number;
    angularDrag: number;
    useGravity: boolean;
    isKinematic: boolean;
    freezeRotationX: boolean;
    freezeRotationZ: boolean;
  }) => BSRigidbody;
  Grababble?: new (opts: { grabType: number; grabRadius: number }) => unknown;
  GrabHandle?: new (opts: { grabType: number; grabRadius: number }) => unknown;
  Sphere?: new (opts: { radius: number; widthSegments: number; heightSegments: number }) => unknown;
  Box?: new (opts: { width: number; height: number; depth: number }) => unknown;
  Material?: new (opts: { shaderName: string; color: BSVector4 }) => unknown;
  SphereCollider?: new (opts: { isTrigger: boolean; radius: number }) => unknown;
  BoxCollider?: new (opts: { isTrigger: boolean; size: BSVector3 }) => unknown;
  PN?: { position: unknown; rotation: unknown };
  PropertyName?: { position: unknown; rotation: unknown };
  L?: { Grabbable?: number };
  BSGrabType?: { Soft?: number };
  LegacyAttachmentPosition?: { LEFT_HAND?: number; RIGHT_HAND?: number };
  HandSide?: { LEFT?: unknown; RIGHT?: unknown };
  ButtonType?: { TRIGGER?: unknown };
}

// ---- Core & player state types (checked against public/core.js & server/handlers/*.js)

export interface PlayerUser {
  id?: string;
  name?: string;
}

export interface VideoChannel {
  name?: string;
}

export interface VideoItem {
  link: string;
  title?: string;
  duration?: number;
  thumbnail?: string;
  votes?: number;
  user?: PlayerUser | null;
  channel?: VideoChannel | null;
  mature?: boolean;
}

export interface WaitingVideoItem {
  v?: VideoItem;
  id?: string;
  name?: string;
  p?: number;
  waiting?: true;
}

export interface SingerItem {
  id: string;
  name?: string;
  v?: VideoItem;
  a?: boolean;
}

export interface SharedListRecord {
  id: string;
  link: string;
  title?: string;
  by?: PlayerUser | null;
}

export interface PlayerStateData {
  host?: PlayerUser | null;
  playlist?: VideoItem[];
  waiting?: WaitingVideoItem[];
  players?: SingerItem[];
  lists?: SharedListRecord[];
  currentTrack?: number;
  currentTime?: number;
  lastStartTime?: number;
  duration?: number;
  paused?: boolean;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  autoAdvance?: boolean;
}

export interface LiveRange {
  start: number;
  end: number;
}

export interface YouTubeTrackEntry {
  id: string;
  name: string;
}

export interface YouTubeTracksInfo {
  audioTracks: YouTubeTrackEntry[];
  audio: string;
  captionTracks: YouTubeTrackEntry[];
  caption: string | null;
  translated?: boolean;
  embed?: boolean;
}

export interface PoseSample {
  position?: BSVector3;
  rotation?: BSQuaternion;
}

export interface HeadPose extends PoseSample {
  source?: string;
}

export interface SingerLayoutParent {
  position: BSVector3;
  rotation: BSVector3;
  scale: BSVector3;
}

export interface SingerLayout {
  position?: BSVector3;
  rotation: BSVector3;
  world?: boolean;
  parent?: SingerLayoutParent;
}

export interface NowPlayingInfo {
  link: string;
  text: string;
  start: number;
}

export interface SavedListItem {
  id: string;
  label: string;
  isDefault?: boolean;
  shared?: string;
  by?: string;
  user?: boolean;
}

export interface TubiStreamResult {
  ok: boolean;
  title?: string;
  duration?: number;
  thumbnail?: string;
  mature?: boolean;
}

export interface TubiSeriesResult {
  title?: string;
  items: VideoItem[];
  mature?: boolean;
  truncated?: boolean;
  partial?: boolean;
}

export interface TubiResolver {
  search(query: string): Promise<VideoItem[] | null>;
  stream(link: string): Promise<TubiStreamResult | null>;
  series(id: string): Promise<TubiSeriesResult | null>;
}

export interface ResolverStatus {
  isReady?: boolean;
  failed?: string | null;
}

export interface CoreParams {
  position?: string;
  rotation?: string;
  scale?: string;
  volume: number;
  mute?: string;
  instance?: string;
  'legacy-instance'?: string;
  'world-instance'?: string;
  'world-legacy-instance'?: string;
  playlist?: string;
  'playlist-panel-scale'?: string;
  'playlist-panel-position'?: string;
  'playlist-panel-offset'?: string;
  'playlist-panel-rotation'?: string;
  'playlist-panel-front-height'?: string;
  'hand-controls'?: string;
  'screen-debug'?: string;
  'youtube-native'?: string;
  'youtube-po-token'?: string | null;
  [key: string]: string | number | null | undefined;
}

export interface OutgoingMessage {
  path: string;
  data?: unknown;
}

export interface ServerMessage {
  path: string;
  data?: unknown;
  searchId?: number;
  hidden?: number;
}

export interface CoreInstance {
  params: CoreParams;
  isKaraoke?: boolean;
  blocked?: boolean;
  player?: PlayerStateData | null;
  ws?: unknown;
  allowMature?: boolean;
  allowUntrusted?: boolean;
  autoSync?: boolean;
  captions?: boolean;
  defaultMode?: 'playlist' | 'karaoke';
  modeOverride?: 'playlist' | 'karaoke' | null;
  serverVersion?: string;
  hostUrl: string;
  extraButtonRowNumbers?: number[];
  karaokeSearchOptions?: string[];
  nowPlaying?: NowPlayingInfo | null;
  previewVideo?: VideoItem | null;
  nativeScreen?: unknown;
  youtubeNativeOff?: boolean;
  ytResolver?: ResolverStatus | null;
  tubiLookup?: ResolverStatus | null;
  currentScript?: { attributes?: ArrayLike<{ name: string; value: string }> } | null;
  handPose?: PoseSample | null;
  singerPose?: PoseSample | null;
  singerLayout?: SingerLayout | null;
  viewerResolution?: number | null;

  addMessageListener(fn: (msg: ServerMessage) => void): void;
  removeMessageListener?(fn: (msg: ServerMessage) => void): void;
  setupScript(callback: null, name: string, attrs?: Record<string, string>): Promise<unknown>;
  assetUrl(file: string): string;
  getProtocol(): string;
  sendMessage(msg: OutgoingMessage): boolean;
  sendBrowserMessage(msg: OutgoingMessage, noAck?: boolean): unknown;
  connected(): boolean;
  requestState(): boolean;
  openPage(url: string): boolean;
  openPlaylistPage(): void;
  showToast(text: string, duration?: number): void;
  banterScene(): BSScene | null;
  isVR(): Promise<boolean>;
  headPose(): HeadPose | null;
  freshHeadPose(): Promise<unknown>;
  positionIsSet(attr: string): boolean;
  makeObject(name: string, opts?: Record<string, unknown>): Promise<BSGameObject>;
  destroyObject(go: BSGameObject): void;
  addComponent<T>(go: BSGameObject, component: T): Promise<T>;
  bsComponent(name: string, settings: Record<string, unknown>, oldName: string, oldArgs: unknown[]): BSBrowserComponent;
  back(): void;
  forward(): void;
  reloadScreen(): void;
  volume(isUp: boolean): void;
  setOwnVolume(value: number): void;
  mute(): void;
  heardVolume?(): number;
  updateHandVolume?(): void;
  setCaptions(on: boolean): void;
  setYouTubeAudio(trackId: string): void;
  setYouTubeCaptions(trackId: string | null, retry?: boolean): void;
  youtubeTracks?(): YouTubeTracksInfo | null;
  youtubeCaptionsMissing(): boolean;
  screenLink?(): string;
  screenResolution?(): number;
  defaultResolution(): number;
  screenResolutionChoices(): number[];
  setScreenResolution(width: number | null): void;
  audioMode(): string;
  setAudioMode(mode: string): void;
  fadeOn(): boolean;
  setFade(fade: 'on' | 'off'): void;
  handPlaceLabel(): string;
  nextHandPlace(): Promise<unknown> | void;
  setModeOverride(mode: 'playlist' | 'karaoke' | null): boolean | null;
  adminTakeOver(): boolean | null;
  liveEnd(serverNow: number): number;
  liveRange(serverNow: number): LiveRange | null;
  liveTimeText(t: number, range: LiveRange, timeCode: (s: number) => string): string;
  atLivePoint(t: number, range: LiveRange): boolean;
  getId(url: string): string | false | null;
  getPlaylistId(urlOrId: string): string | null;
  getListLink?(input: string): string | null;
  getSavedLists?(): SavedListItem[];
  listLabel?(id: string): string;
  startPreview?(video: VideoItem): void;
  stopPreview?(): void;
  tubiResolver?(): Promise<TubiResolver | null>;
}

// ---- External script APIs

export interface FvpI18nInstance {
  lang: string;
  request: number;
  use(code: string): Promise<string | null>;
  cancel(): void;
  tr(text: string, vars?: Record<string, string | number | undefined>): string;
  lookup(text: string): string | null;
}

export interface FvpI18nConstructor {
  new (loadScript: (name: string) => Promise<unknown>): FvpI18nInstance;
  savedLanguage(): string;
}

export interface FireLogShareResult {
  ok: boolean;
  url?: string;
  code?: string;
  reason?: string;
}

export interface FireLogApi {
  lines(count?: number): string[];
  listen(fn: () => void): () => void;
  share(origin: string, about: string[]): Promise<FireLogShareResult>;
}

export interface FireQRApi {
  make(text: string): string[] | null;
}

export interface SiteBrowserOffer {
  text: string;
  now: string;
  add: string;
  extra: string;
  note: string;
  what: string;
  link: string;
  token: string;
}

export interface SiteBrowserMessage {
  type?: string;
  site?: string;
  id?: string | number;
  name?: string;
  stream?: string;
  url?: string;
  title?: string;
  link?: string;
  token?: string;
}

export interface FireSiteBrowserInstance {
  open(site: string): Promise<void>;
  moveTo(position: BSVector3): Promise<void>;
  offer(offer: SiteBrowserOffer | null): void;
  destroy(): void;
}

export interface FireSiteBrowserConstructor {
  new (
    core: CoreInstance,
    opts: {
      parent: BSGameObject | null | undefined;
      position: BSVector3;
      onMessage: (msg: SiteBrowserMessage) => void;
      getVolume: () => number;
    }
  ): FireSiteBrowserInstance;
  width(): number;
  height(): number;
}

export interface DetectedMedia {
  type: string;
  kind?: 'movie' | 'episode' | 'series';
  id?: string;
  season?: number;
  site?: string;
  drive?: boolean;
  bilibili?: string;
}

export interface MediaSourcesApi {
  detect(link: string): DetectedMedia | null;
  youtubeId(link: string): string | false;
}

export interface CommandsMap {
  SET_CONTROL: string;
  RESTART_SONG: string;
  TOGGLE_PAUSE: string;
  STOP: string;
  TAKE_OVER: string;
  TOGGLE_AUTO_ADVANCE: string;
  TOGGLE_VOTE: string;
  CLEAR_PLAYLIST: string;
  SHUFFLE_PLAYLIST: string;
  FROM_PLAYLIST: string;
  LOCAL_SKIP_BACK: string;
  LOCAL_SKIP_FORWARD: string;
  SKIP_BACK: string;
  SKIP_FORWARD: string;
  AUTO_SYNC: string;
  SET_TRACK: string;
  SET_TIME: string;
  ADD_TO_PLAYLIST: string;
  SAVE_LIST: string;
  REMOVE_LIST: string;
  RADIO_CHECK: string;
  ADD_AND_PLAY: string;
  ADD_AND_PLAY_NEXT: string;
  REPLACE_VIDEO: string;
  SEARCH: string;
  SEARCH_RESULTS: string;
  PASTE_CODE_REQUEST: string;
  PASTE_CODE: string;
  PASTE_RECEIVED: string;
  ADD_TO_PLAYERS: string;
  LIST_PREVIEW: string;
  LIST_PREVIEW_RESULT: string;
  ERROR: string;
  SHOW_REPLACE_PROMPT: string;
  AUTO_SYNC_STATE_CHANGED: string;
  RADIO_CHECK_RESULT: string;
  LISTS_UPDATED: string;
  PLAYBACK_UPDATE: string;
  TRACK_CHANGED: string;
  HOST_SEEK: string;
  PAUSE_STATE_CHANGED: string;
  UP_VOTE: string;
  DOWN_VOTE: string;
  MOVE_PLAYLIST_ITEM: string;
  REMOVE_PLAYLIST_ITEM: string;
  APPROVE_VIDEO: string;
  REJECT_VIDEO: string;
  APPROVE_SINGER: string;
  REMOVE_FROM_PLAYERS: string;
  PLAY_KARAOKE_TRACK: string;
  MOVE_SINGER: string;
}

export interface FireVPlayerBuildInfo {
  build?: string;
  builds?: Record<string, string>;
  staleFiles?: Array<{ name: string; build?: string }>;
}

// Server message payload shapes

export interface PasteCodePayload {
  code?: string;
  expiresIn?: number;
}

export interface PasteReceivedPayload {
  text?: string;
}

export interface ReplacePromptPayload {
  original?: VideoItem;
  alternative?: VideoItem;
}

export interface AutoSyncStatePayload {
  enabled?: boolean;
}

export interface ListPreviewResultPayload {
  id?: string;
  title?: string;
  items?: VideoItem[];
  skipped?: number;
  truncated?: boolean;
  partial?: boolean;
  station?: boolean;
  error?: string;
}

export interface RadioCheckResultPayload {
  link?: string;
  ok?: boolean;
  error?: string;
}

export interface PlaybackUpdatePayload {
  type?: string;
}

export interface ErrorPayloadObject {
  message?: string;
}

declare global {
  const BS: BSNamespace;
  const Commands: CommandsMap;
  const FvpI18n: FvpI18nConstructor;
  const FVP_LANGUAGES: Array<[string, string]>;
  const FireLog: FireLogApi;
  const FireQR: FireQRApi;
  const FireSiteBrowser: FireSiteBrowserConstructor;
  const MediaSources: MediaSourcesApi;

  interface Window {
    isBanter?: boolean;
    user?: PlayerUser | null;
    FireVPlayer?: FireVPlayerBuildInfo;
    MediaSources?: MediaSourcesApi;
    FirePlaylistPanel?: unknown;
  }
}
