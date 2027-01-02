// Radio's own types.

import { httpsLib } from './deps.js';

interface PublicResponse extends Response {
  finalUrl?: string;
}
export interface ListsModuleLike {
  ListError: new (message?: string) => Error;
  listSource(src: string): { kind: string } | null;
  fetchPublic(url: string, opts?: {
    signal?: AbortSignal;
    httpsOnly?: boolean;
    headers?: Record<string, string>;
  }): Promise<PublicResponse>;
}
export interface ParsedPlaylistStream {
  url: string;
  title: string;
}
export interface ParsedPlaylist {
  title: string;
  streams: ParsedPlaylistStream[];
  format: 'pls' | 'xspf' | 'm3u';
}
export interface StationInfo {
  title: string;
  streams: string[];
  named?: boolean;
}
export interface RadioPlaylistItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  refused?: boolean;
}
export interface SoundProbeInfo {
  status?: number;
}
export interface HttpsVersionResult {
  url: string;
  type: string;
  refused?: boolean;
}
export interface RadioStreamResult {
  url: string;
  live: true;
  audio?: true;
  type?: 'mpegts';
}
export interface RadioSearchItem {
  id: string;
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  channel: { name: string; link: string };
  description: string;
  source: 'shoutcast' | 'radiobrowser' | 'somafm' | 'internetradio';
}
export interface ShoutcastRecord {
  ID?: string | number;
  Name?: unknown;
  Genre?: unknown;
  Bitrate?: unknown;
  Listeners?: unknown;
  CurrentTrack?: unknown;
}
export interface RadioBrowserServerRecord {
  name?: unknown;
}
export interface RadioBrowserRecord {
  stationuuid?: string;
  name?: unknown;
  url?: unknown;
  url_resolved?: unknown;
  tags?: unknown;
  countrycode?: unknown;
  bitrate?: unknown;
  favicon?: unknown;
  ssl_error?: unknown;
  clickcount?: unknown;
}
export interface SomaChannelRecord {
  id?: string;
  title?: unknown;
  genre?: unknown;
  description?: unknown;
  dj?: unknown;
  listeners?: unknown;
  largeimage?: unknown;
  image?: unknown;
}
export interface InternetRadioButtonInfo {
  streams: string[];
  title?: string;
  meta?: string;
}
export interface NowPlayingResult {
  text: string;
  endsAt?: number;
}
export interface SpoonPlayersResponse {
  data?: {
    channel?: {
      playingnow?: {
        current?: {
          metadata?: {
            artist?: unknown;
            title?: unknown;
          };
          start_time?: string;
          duration_ms?: number | string;
        };
      };
    };
  };
}
export interface OndaCastResponse {
  data?: {
    name?: unknown;
    stream_url?: unknown;
  };
}
export interface RbRequestOptions extends httpsLib.RequestOptions {
  autoSelectFamily?: boolean;
  autoSelectFamilyAttemptTimeout?: number;
}
