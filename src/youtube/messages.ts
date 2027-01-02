// Shared message protocol types between public/yt-resolve.js (running in a hidden
// youtube.com browser) and public/youtube-native.js (running in the Banter world).
// Purely type-level: emits nothing in built scripts.

import type { YouTubeCaptionCue, YouTubeTrackEntry } from '../shared';

export interface YtResolveRequestMessage {
  type: 'resolve';
  n: number;
  id: string;
  maxHeight: number;
  fresh: boolean;
  pot: boolean;
  audio: string;
  caps: string;
}

export interface YtCaptionsForMessage {
  type: 'captions-for';
  n: number;
  id: string;
  caps: string;
  pot: boolean;
}

export interface YtTestBlockMessage {
  type: 'test-block';
  id: string;
}

export type YtResolveInMessage =
  | YtResolveRequestMessage
  | YtCaptionsForMessage
  | YtTestBlockMessage;

export interface YtReadyMessage {
  from?: 'yt-resolve';
  type: 'ready';
}

export interface YtLogMessage {
  from?: 'yt-resolve';
  type: 'log';
  text: string;
}

export interface YtBlockTestedMessage {
  from?: 'yt-resolve';
  type: 'block-tested';
}

export interface YtLateCaptionsMessage {
  from?: 'yt-resolve';
  type: 'captions';
  n: number;
  id: string;
  cues: YouTubeCaptionCue[];
}

export interface YtResolveSuccessMessage {
  from?: 'yt-resolve';
  type: 'result';
  n: number;
  ok: true;
  m: string;
  title: string;
  height: number;
  durMs: number;
  cues: YouTubeCaptionCue[];
  capsLate: boolean;
  ipv: number;
  audioTracks: YouTubeTrackEntry[];
  audio: string;
  audioFallback: boolean;
  captionTracks: YouTubeTrackEntry[];
  caption: string;
}

export interface YtCaptionsResultMessage {
  from?: 'yt-resolve';
  type: 'result';
  n: number;
  ok: true;
  cues: YouTubeCaptionCue[];
  caption: string;
}

export interface YtFailureExtra {
  unplayable?: boolean;
  live?: boolean;
  shorts?: boolean;
  botCheck?: boolean;
  pot?: string;
}

export interface YtResolveFailureMessage extends YtFailureExtra {
  from?: 'yt-resolve';
  type: 'result';
  n: number;
  ok: false;
  reason: string;
}

export type YtResultMessage =
  | YtResolveSuccessMessage
  | YtCaptionsResultMessage
  | YtResolveFailureMessage;

export type YtResolveOutMessage =
  | YtReadyMessage
  | YtLogMessage
  | YtBlockTestedMessage
  | YtLateCaptionsMessage
  | YtResultMessage;
