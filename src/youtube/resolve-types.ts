// Internal types for public/yt-resolve.js: YouTube InnerTube player answers, formats,
// fragment indexes (sidx), captions, runtime state, and page globals.

import type { YouTubeCaptionCue, YouTubeTrackEntry } from '../shared';
import type { YtResolveOutMessage } from './messages';
import type { FvpPoTokensApi, PoTokenMinterClient } from './potoken-types';

export interface YtClientConfig {
  clientName: string;
  clientVersion: string;
  deviceMake?: string;
  deviceModel?: string;
  osName?: string;
  osVersion?: string;
  hl: string;
  gl: string;
  visitorData?: string;
}

export interface YtBlockTestDef {
  name: string;
  id: string;
  client?: YtClientConfig;
  web?: string;
  embed?: boolean;
}

export interface YtTextRun {
  text?: string;
}

export interface YtTextContainer {
  simpleText?: string;
  runs?: YtTextRun[];
}

export interface YtPlayabilityStatus {
  status?: string;
  reason?: string;
  errorScreen?: {
    playerErrorMessageRenderer?: {
      subreason?: YtTextContainer;
    };
  };
}

export interface YtByteRange {
  start: string | number;
  end: string | number;
}

export interface YtAudioTrackInfo {
  id?: string;
  displayName?: string;
  audioIsDefault?: boolean;
}

export interface YtAdaptiveFormat {
  itag?: number | string;
  url?: string;
  signatureCipher?: string;
  cipher?: string;
  mimeType?: string;
  qualityLabel?: string;
  width?: number | string;
  height?: number | string;
  fps?: number | string;
  bitrate?: number | string;
  approxDurationMs?: string | number;
  initRange?: YtByteRange;
  indexRange?: YtByteRange;
  audioTrack?: YtAudioTrackInfo;
  isDrc?: boolean;
}

export interface YtCaptionTrackRaw {
  baseUrl?: string;
  vssId?: string;
  languageCode?: string;
  kind?: string;
  name?: YtTextContainer;
}

export interface YtPlayerResponse {
  playabilityStatus?: YtPlayabilityStatus;
  videoDetails?: {
    title?: string;
    isLive?: boolean;
    isUpcoming?: boolean;
  };
  streamingData?: {
    adaptiveFormats?: YtAdaptiveFormat[];
    formats?: YtAdaptiveFormat[];
    hlsManifestUrl?: string;
  };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: YtCaptionTrackRaw[];
    };
  };
}

export interface YtPlayerRequestOpts {
  pot?: string;
  visitor?: string;
  cookies?: boolean;
  signal?: AbortSignal;
}

export interface YtPlayerBody {
  videoId: string;
  context: {
    client: YtClientConfig;
    thirdParty?: { embedUrl: string };
  };
  contentCheckOk: boolean;
  racyCheckOk: boolean;
  serviceIntegrityDimensions?: { poToken: string };
  playbackContext?: {
    contentPlaybackContext: {
      html5Preference: string;
      signatureTimestamp: number;
    };
  };
}

export type SidxRef = [number, number];

export interface SidxData {
  first: number;
  refs: SidxRef[];
}

export interface ResolvedStreamIndex {
  f: YtAdaptiveFormat;
  sidx: SidxData;
}

export interface PackedTrack {
  u: string;
  init: [number, number];
  idx: [number, number];
  codecs: string;
  bw: number;
  first: number;
  refs: SidxRef[];
  w?: number;
  h?: number;
}

export interface PackedStreamSpec {
  v: PackedTrack;
  a: PackedTrack;
  durMs: number;
}

export interface AudioAltsList extends Array<YtAdaptiveFormat> {
  usualAt: number;
  otherAt: number;
  reserve?: boolean;
}

export interface AudioSelection {
  a: YtAdaptiveFormat | undefined;
  alts: AudioAltsList;
  tracks: YouTubeTrackEntry[];
  id: string;
  idOf: (f: YtAdaptiveFormat | null | undefined) => string;
}

export interface CaptionCacheEntry {
  at: number;
  json: YtPlayerResponse;
  pick: YtCaptionTrackRaw | null;
  p?: Promise<YouTubeCaptionCue[] | null>;
}

export interface PlayerCacheEntry {
  at: number;
  json: YtPlayerResponse;
}

export interface YtResolveState {
  playerCache: Record<string, PlayerCacheEntry>;
  playerEpoch: Record<string, number>;
  captionCache: Record<string, CaptionCacheEntry>;
  visitor: string;
  visitorAt: number;
  selfSrc: string;
  webVersion: string;
  webSts: number;
  potOff: boolean;
  potTokens: Promise<PoTokenMinterClient> | null;
  potWhy: Record<string, string>;
  send: (msg: YtResolveOutMessage) => void;
  log: (msg: string) => void;
  potNote: (id: string, text: string) => void;
}

declare global {
  interface Window {
    __fvpYtResolve?: boolean;
    __fvpYtHello?: () => void;
    FvpPoTokens?: FvpPoTokensApi;
  }
}
