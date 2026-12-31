// Types for Tubi and NASA+.

export interface FetchInfo {
  status?: number;
  url?: string;
}
interface TubiManifest {
  url?: string;
}
interface TubiVideoResource {
  type?: string;
  codec?: string;
  license_server?: unknown;
  manifest?: TubiManifest | null;
}
interface TubiSeasonEpisodeRaw {
  id?: string | number;
  num?: string | number | null;
  episode_number?: string | number | null;
}
export interface TubiSeasonRaw {
  number?: string | number | null;
  episodes?: TubiSeasonEpisodeRaw[];
}
export interface TubiContentRecord {
  id?: string | number;
  type?: string;
  title?: string;
  year?: string | number;
  duration?: string | number;
  description?: string;
  thumbnails?: string[];
  landscape_images?: string[];
  posterarts?: string[];
  ratings?: unknown;
  series_id?: string | number;
  episode_number?: string | number | null;
  video_resources?: TubiVideoResource[];
  needs_login?: boolean;
  seasons?: TubiSeasonRaw[];
}
interface TubiContainerInfo {
  title?: string;
}
interface TubiContainerData {
  containerChildrenIdMap?: Record<string, Array<string | number>>;
  containerIdMap?: Record<string, TubiContainerInfo>;
  containerMenuList?: string[];
}
export interface TubiPageData {
  video?: {
    byId?: Record<string, TubiContentRecord>;
  };
  container?: TubiContainerData;
  fvpSeasons?: TubiSeasonRaw[] | null;
  [key: string]: unknown;
}
interface ReactQueryEntry {
  queryKey?: unknown;
  state?: {
    data?: {
      seasons?: TubiSeasonRaw[];
    };
  };
}
export interface ReactQueryState {
  queries?: ReactQueryEntry[];
}
export interface StreamingSearchItem {
  id?: string;
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel?: { name: string; link: string };
  description?: string;
  source?: 'tubi' | 'nasa';
  mature?: boolean;
}
export interface StrippedItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  mature?: boolean;
}
export interface SeriesListResult {
  title: string;
  items: StreamingSearchItem[];
  partial?: boolean;
  shortened?: boolean;
  truncated?: boolean;
  mature?: boolean;
}
export interface CategoryListResult {
  title: string;
  items: StreamingSearchItem[];
  partial?: boolean;
  truncated?: boolean;
}
export interface TubiCategoryEntry {
  slug: string;
  title: string;
}
export interface TubiCatalogEntry {
  item: StreamingSearchItem;
  categories: string[];
}
export interface TubiCatalogCache {
  entries: TubiCatalogEntry[];
  partial: boolean;
}
export interface TubiPictureResult {
  type: string;
  body: Buffer;
}
export interface StreamResult {
  url: string;
  live: boolean;
  mature?: boolean;
  noReferrer?: boolean;
}
interface NasaVideoMeta {
  'video-url'?: unknown;
  'youtube-url'?: unknown;
  runtime?: unknown;
}
export interface NasaVideoRecord {
  id?: string | number;
  link?: unknown;
  title?: { rendered?: unknown };
  meta?: NasaVideoMeta;
  featured_image?: unknown;
  date?: unknown;
}
export interface NasaSeriesTerm {
  id?: string | number;
  name?: unknown;
}
export interface StreamingListSource {
  kind: 'streaming';
  site: 'tubi-category' | 'tubi-series' | 'nasa-series';
  id: string;
  season?: number | string | null;
  name: string;
}
export interface LoadedStreamingList {
  title: string;
  items: StrippedItem[];
  partial: boolean;
  truncated: boolean;
}
