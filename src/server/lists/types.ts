// Types for the lists.

import { streaming, loc, eso } from './deps.js';

export interface ParsedEntry {
  input: string;
  title?: string;
}
export interface ParsedLinkList {
  title: string;
  entries: ParsedEntry[];
}
export interface DriveFolderFile {
  id: string;
  name: string;
  mimeType: string;
}
export interface ParsedDriveFolder {
  title: string;
  files: DriveFolderFile[];
}
type StreamingSource = NonNullable<ReturnType<typeof streaming.listSource>>;
type LocSource = NonNullable<ReturnType<typeof loc.listSource>>;
type EsoSource = NonNullable<ReturnType<typeof eso.listSource>>;
export type ListSourceResult =
  | StreamingSource
  | LocSource
  | EsoSource
  | { kind: 'file'; url: string; name: string }
  | { kind: 'drivefolder'; id: string; name: string }
  | { kind: 'archive'; id: string; name: string };
export interface FetchPublicOptions {
  signal?: AbortSignal;
  httpsOnly?: boolean;
  headers?: Record<string, string>;
}
export interface PublicResponse extends Response {
  finalUrl?: string;
}
export interface FetchedListText {
  text: string;
  name: string;
  type: string;
}
export interface ListPlaylistItem {
  title: string;
  thumbnail: string;
  duration: number;
  link: string;
  mature?: boolean;
  refused?: boolean;
}
export interface LoadedListResult {
  title: string;
  items: ListPlaylistItem[];
  truncated: boolean;
  dropped?: number;
  partial?: boolean;
  station?: boolean;
}
export interface ResolveState {
  partial?: boolean;
  truncated?: boolean;
}
export interface YouTubeTextLike {
  text?: unknown;
  toString?: () => string;
}
interface YouTubeOverlayLike {
  type?: string;
  badges?: Array<{ text?: string }>;
}
interface YouTubeThumbLike {
  url?: string;
  thumbnails?: Array<{ url?: string }>;
}
export interface YouTubePlaylistEntryRaw {
  id?: string;
  videoId?: string;
  content_id?: string;
  title?: unknown;
  metadata?: { title?: unknown };
  duration?: string | { text?: unknown; seconds?: unknown };
  content_image?: {
    overlays?: YouTubeOverlayLike[];
    image?: Array<{ url?: string }>;
  };
  thumbnails?: Array<{ url?: string }>;
  thumbnail?: YouTubeThumbLike;
}
export interface ArchiveFileRaw {
  name?: unknown;
  original?: unknown;
  title?: unknown;
  length?: unknown;
}
export interface ArchiveMetadataRaw {
  files?: ArchiveFileRaw[];
  metadata?: {
    title?: string | string[];
    collection?: unknown;
    subject?: unknown;
    description?: unknown;
  };
}
