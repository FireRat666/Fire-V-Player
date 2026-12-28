// Internal types for public/tubi-resolve.js: Tubi page __data, React Query season
// pagination state, video resources, and tubitv.com page globals.

export interface TubiRatingRaw {
  value?: string;
  code?: string;
}

export interface TubiVideoResourceRaw {
  type?: string;
  codec?: string;
  license_server?: unknown;
  manifest?: {
    url?: string;
  };
}

export interface TubiSeasonEpisodeRaw {
  id?: string | number;
  num?: string | number | null;
  episode_number?: string | number | null;
}

export interface TubiSeasonRaw {
  number?: string | number | null;
  episodes?: TubiSeasonEpisodeRaw[];
}

export interface TubiContentRaw {
  title?: string;
  duration?: number | string;
  thumbnails?: string[];
  landscape_images?: string[];
  posterarts?: string[];
  ratings?: TubiRatingRaw[];
  video_resources?: TubiVideoResourceRaw[];
  needs_login?: boolean;
  series_id?: string | number;
  seasons?: TubiSeasonRaw[];
  episode_number?: string | number | null;
}

export interface TubiPageData {
  video?: {
    byId?: Record<string, TubiContentRaw>;
  };
  fvpSeasons?: TubiSeasonRaw[] | null;
}

export interface TubiReactQueryEntry {
  queryKey?: unknown[];
  state?: {
    data?: {
      seasons?: TubiSeasonRaw[];
    };
  };
}

export interface TubiReactQueryState {
  queries?: TubiReactQueryEntry[];
}

declare global {
  interface Window {
    __fvpTubiResolve?: boolean;
  }
}
