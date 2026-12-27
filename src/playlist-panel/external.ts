// Narrow TypeScript interfaces for external globals used by the playlist panel.
// Shared BS SDK, Core, player state, commands and FireLog types live in src/shared/.

import type {
  BSGameObject,
  BSNamespaceBase,
  BSStyleValue,
  BSUIElementBase,
  BSUIKitCountPill,
  BSUIKitDropdown,
  BSUIKitIcon,
  BSUIKitProgressBar,
  BSUIKitScrollView,
  BSUIKitSlider,
  BSUIKitSpinner,
  BSUIKitSurface,
  BSUIKitTabs,
  BSUIKitTextField,
  BSUIKitToggle,
  BSVector2,
  BSVector3,
  BSVector4,
  CommandsMap,
  CoreInstance,
  FireLogApi,
  FireVPlayerBuildInfo,
  MediaSourcesApi,
  PlayerUser,
  VideoItem
} from '../shared';

export * from '../shared';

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
export type SetStyleTarget =
  | PanelElement
  | ProgressBarTarget
  | BSUIKitIcon
  | BSUIKitToggle
  | BSUIKitDropdown
  | BSUIKitSpinner
  | BSUIKitCountPill
  | BSUIKitScrollView
  | BSUIKitSurface
  | BSUIKitTabs
  | BSUIKitTextField;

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

export interface BSNamespace extends BSNamespaceBase {
  UI?: BSUIPanelConstructor;
  BanterUI?: BSUIPanelConstructor;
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
  var FireLog: FireLogApi;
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
