// Shared TypeScript interfaces for the Altspace/Banter Creator SDK (BS).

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
  /** In the element. */
  clientX?: number;
  clientY?: number;
  /** On the whole panel. */
  screenX?: number;
  screenY?: number;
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
  OnMouseEnter?(handler: (e?: BSUIMouseEvent) => void): void;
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

export interface BSTransform {
  localPosition: BSVector3;
  localEulerAngles: BSVector3;
  localScale?: BSVector3;
  position?: BSVector3;
  rotation?: BSQuaternion;
}

export interface BSRigidbody {
  isKinematic: boolean;
  velocity: BSVector3;
  angularVelocity: BSVector3;
}

export interface BSMaterialComponent {
  texture?: string;
  color?: BSVector4;
  unityId?: string | number;
  gameObject?: BSGameObject;
  __fvpAsked?: boolean;
  __fvpShowing?: string | null;
}

export interface BSBrowserComponent {
  url?: string;
  pageWidth?: number;
  pageHeight?: number;
  rolloffMode?: number;
  minDistance?: number;
  maxDistance?: number;
  unityId?: string | number;
  ToggleInteraction?(on: boolean): void;
  RunActions?(json: string): void;
}

export interface BSAttachedObjectComponent {
  Attach(uid: string): Promise<void>;
}

export interface BSComponentQuery {
  Add(component: unknown, props: unknown[]): void;
}

export interface BSUnityTransform {
  GetName?(): Promise<string> | string;
  GetPosition(): Promise<BSVector3 | null>;
  GetRotation(): Promise<BSQuaternion | null>;
  SetPosition?(pos: BSVector3): Promise<void> | void;
}

export interface BSUnityGameObject {
  GetTransform?(): Promise<BSUnityTransform | null> | BSUnityTransform | null;
  GetComponentAsync?<T>(type: unknown): Promise<T | null>;
}

export interface BSUnityAudioSource {
  handle?: string | number;
  unityId?: string | number;
  SetSpatialBlend(value: number): Promise<void> | void;
  SetRolloffMode(mode: number): Promise<void> | void;
  SetMinDistance(value: number): Promise<void> | void;
  SetMaxDistance(value: number): Promise<void> | void;
  GetName?(): Promise<string> | string;
  GetTransform?(): Promise<BSUnityTransform | null> | BSUnityTransform | null;
  GetGameObject?(): Promise<BSUnityGameObject | null> | BSUnityGameObject | null;
}

export interface BSUnityNamespace {
  Transform?: unknown;
  AudioSource?: unknown;
  AudioRolloffMode?: { Linear?: number };
}

export interface BSBrowserMessageEvent {
  detail?: unknown;
}

export interface BSGameObjectConfig {
  name: string;
  parent?: BSGameObject;
  localPosition?: BSVector3;
  localEulerAngles?: BSVector3;
  localRotation?: BSQuaternion;
  localScale?: BSVector3;
  layer?: number;
}

export interface BSGameObject {
  name?: string;
  destroyed?: boolean;
  fvpMaterial?: BSMaterialComponent;
  fvpPressTimer?: ReturnType<typeof setTimeout>;
  fvpPressGroup?: BSGameObject[];
  fvpLook?: string;
  Async(): Promise<BSGameObject>;
  AddComponent<T>(component: T): Promise<T | undefined>;
  GetComponent?<T>(componentType: number): T | null;
  GetBounds?(): Promise<{ center: BSVector3; size: BSVector3 }>;
  GetComponentAsync?<T>(type: unknown): Promise<T | null>;
  GetComponentsInChildrenAsync?<T>(type: unknown): Promise<T[] | null>;
  SetActive?(active: boolean): Promise<void> | void;
  SetLocalPosition?(pos: BSVector3): Promise<void> | void;
  SetLocalEulerAngles?(euler: BSVector3): Promise<void> | void;
  SetLocalScale?(scale: BSVector3): Promise<void> | void;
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

export interface BSRoomInfo {
  ok?: boolean;
  error?: string;
  message?: string;
  roomKind?: string;
  isPrivateInstance?: boolean;
  isEventInstance?: boolean;
  key?: string;
  eventsV2Id?: string | number;
}

export interface BSSpaceStateChange {
  property?: string;
  isPublic?: boolean;
  type?: string;
  newValue?: unknown;
}

export interface BSSpaceStateErrorDetail {
  key?: string;
  path?: string;
  code?: string;
  message?: string;
}

export interface BSScene {
  unityLoaded?: boolean;
  localUser?: { uid?: string; name?: string; isSpaceAdmin?: boolean };
  objects?: Record<string, BSGameObject>;
  spaceState?: { protected?: Record<string, unknown>; public?: Record<string, unknown> };
  spaceStateJson?: { protected?: Record<string, unknown>; public?: Record<string, unknown> };
  StartTTS?(arg: boolean): Promise<void> | void;
  StopTTS?(id: string): Promise<void> | void;
  LegacyAttachObject?(go: BSGameObject, uid: string, attach: number): Promise<void>;
  OpenPage?(url: string): void;
  SpaceStateGetAll?(): Promise<{ protected?: Record<string, unknown>; public?: Record<string, unknown> } | null>;
  SetProtectedSpaceProps?(props: Record<string, unknown>): void;
  SetWorldBrowserSize?(w: number, h: number): void;
  SetProp?(key: string, value: Record<string, unknown>): void;
  QueryComponents?(query: BSComponentQuery): Promise<unknown> | unknown;
  IsVR?(): Promise<boolean | null>;
  GetRoomInfo?(): Promise<BSRoomInfo | null>;
  On?(event: string, handler: (e: never) => void): (() => void) | void;
  Off?(event: string, handler: (e: never) => void): void;
  addEventListener?(event: string, handler: (e: never) => void): void;
  removeEventListener?(event: string, handler: (e: never) => void): void;
}

export interface BSSceneClass {
  GetInstance(): BSScene | null;
}

export interface BSPropertyNameMap {
  position: unknown;
  rotation: unknown;
  texture?: unknown;
  time?: unknown;
  isPlaying?: unknown;
  isPrepared?: unknown;
  duration?: unknown;
  failure?: unknown;
}

export interface BSNamespaceBase {
  Vector2: new (x: number, y: number) => BSVector2;
  Vector3: new (x: number, y: number, z: number) => BSVector3;
  Vector4: new (x: number, y: number, z: number, w: number) => BSVector4;
  GameObject: new (config: BSGameObjectConfig) => BSGameObject;
  Scene?: BSSceneClass;
  BanterScene?: BSSceneClass;
  Browser?: unknown;
  BanterBrowser?: unknown;
  VideoPlayer?: unknown;
  BanterVideoPlayer?: unknown;
  Plane?: new (opts: { width: number; height: number }) => unknown;
  BanterPlane?: new (...args: unknown[]) => unknown;
  Material?: new (opts: { shaderName: string; texture?: string; color?: BSVector4 }) => BSMaterialComponent;
  BanterMaterial?: new (...args: unknown[]) => BSMaterialComponent;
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
  Sphere?: new (opts: { radius: number; widthSegments?: number; heightSegments?: number }) => unknown;
  Box?: new (opts: { width: number; height: number; depth: number }) => unknown;
  Cylinder?: new (opts: { radiusTop: number; radiusBottom: number; height: number }) => unknown;
  SphereCollider?: new (opts: { isTrigger: boolean; radius: number }) => unknown;
  BoxCollider?: new (opts: { isTrigger: boolean; center?: BSVector3; size: BSVector3 }) => unknown;
  ColliderEvents?: new () => unknown;
  BanterColliderEvents?: new () => unknown;
  AttachedObject?: new (opts: { uid: string; avatarAttachmentPoint: number }) => BSAttachedObjectComponent;
  ComponentQuery?: new () => BSComponentQuery;
  CT?: { Material?: number; BanterPlane?: number };
  PN?: BSPropertyNameMap;
  PropertyName?: BSPropertyNameMap;
  L?: { Grabbable?: number };
  BSGrabType?: { Soft?: number };
  AvatarBoneName?: { HEAD?: number };
  LegacyAttachmentPosition?: { HEAD?: number; LEFT_HAND?: number; RIGHT_HAND?: number };
  HandSide?: { LEFT?: unknown; RIGHT?: unknown };
  ButtonType?: { TRIGGER?: unknown };
  Unity?: BSUnityNamespace;
  [componentName: string]: unknown;
}
