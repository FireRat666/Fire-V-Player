// Shared message protocol types between public/tubi-resolve.js (running in a hidden
// tubitv.com browser) and public/tubi-native.js (running in the Banter world).
// Purely type-level: emits nothing in built scripts.

export interface TubiSearchRequestMessage {
  type: 'search';
  n: number;
  term: string;
}

export interface TubiStreamRequestMessage {
  type: 'stream';
  n: number;
  kind: 'movie' | 'episode';
  id: string;
}

export interface TubiSeriesRequestMessage {
  type: 'series';
  n: number;
  id: string;
  season?: number;
}

export type TubiResolveInMessage =
  | TubiSearchRequestMessage
  | TubiStreamRequestMessage
  | TubiSeriesRequestMessage;

export interface TubiRawSearchItem {
  kind: 'series' | 'episode' | 'movie';
  id: string;
  title: string;
  year: string;
  duration: number;
  tags: string;
  rating: string;
  thumbnail: string;
}

export interface TubiRawSeriesItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  ratings: string[] | null;
}

export interface TubiReadyMessage {
  from?: 'tubi-resolve';
  type: 'ready';
}

export interface TubiLogMessage {
  from?: 'tubi-resolve';
  type: 'log';
  text: string;
}

export interface TubiSearchResultMessage {
  from?: 'tubi-resolve';
  type?: 'result';
  n?: number;
  ok: true;
  items: TubiRawSearchItem[];
}

export interface TubiStreamResultMessage {
  from?: 'tubi-resolve';
  type: 'result';
  n: number;
  ok: true;
  url: string;
  title: string;
  duration: number;
  thumbnail: string;
  ratings: string[];
  seriesRatings?: string[] | null;
}

export interface TubiSeriesResultMessage {
  from?: 'tubi-resolve';
  type: 'result';
  n: number;
  ok: true;
  title: string;
  items: TubiRawSeriesItem[];
  partial: boolean;
  truncated: boolean;
  ratings: string[];
}

export interface TubiErrorResultMessage {
  from?: 'tubi-resolve';
  type?: 'result';
  n?: number;
  ok: false;
  reason: string;
}

export type TubiResultMessage =
  | TubiSearchResultMessage
  | TubiStreamResultMessage
  | TubiSeriesResultMessage
  | TubiErrorResultMessage;

export type TubiResolveOutMessage =
  | TubiReadyMessage
  | TubiLogMessage
  | TubiResultMessage;
