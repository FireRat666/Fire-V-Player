// Types for the rooms, their saved state, and viewers' messages.

import { LyricsMemory, Blacklist, SharedLogs } from './deps.js';
import type { WebSocket } from 'ws';
import type { PlayerUser, SharedListRecord, SingerItem, VideoItem, WaitingVideoItem } from '../../shared/common.js';

export interface AppSocket extends WebSocket {
  t?: number;
  isAlive?: boolean;
  u?: PlayerUser | null;
  i: string;
  type?: string;
  allowUntrusted?: boolean;
  allowMature?: boolean;
  is_video_player?: boolean;
  /** Its room is still loading: its other messages wait for this (see parseMessage). */
  joining?: Promise<void> | null;
  user_video?: AppSocket;
  nowPlayingSent?: string;
  pasteCode?: string | null;
  addTail?: Promise<unknown>;
  listPreviews?: number;
  lyricsAsks?: number;
}
export interface RoomVideoItem extends VideoItem {
  is_youtube_website?: boolean;
  userId?: string | null;
}
interface RoomVote {
  u: PlayerUser;
  isDown: boolean;
  video: RoomVideoItem;
}
interface RoomSinger {
  user: PlayerUser;
  video: RoomVideoItem;
  timestamp: number;
  approved?: boolean;
}
interface RoomWaitingEntry {
  video: RoomVideoItem;
  user: PlayerUser;
  timestamp: number;
}
export interface RoomSavedList extends SharedListRecord {
  count?: number;
  at?: number;
}
interface SavedPlaylistSnapshot {
  playlist: RoomVideoItem[];
  currentTrack: number;
}
interface ReadyGate {
  link: string;
  start: number;
  deadline: number;
  since: number;
  waiting: Set<string>;
  lead: number;
  acked?: Map<string, AppSocket>;
}
interface NowPlayingState {
  link: string;
  text: string;
  at: number;
  next: number;
}
export interface LiveCheckState {
  tries: number;
  at: number;
  done: boolean;
  live: boolean;
  result?: Promise<boolean>;
}
export interface RoomPlayerState {
  singers: RoomSinger[];
  playlist: RoomVideoItem[];
  votes: RoomVote[];
  currentTrack: number;
  currentTime: number;
  locked: boolean;
  host: PlayerUser;
  hostConnected: boolean;
  sockets: AppSocket[];
  autoAdvance: boolean;
  isKaraoke: boolean;
  canTakeOver: boolean;
  canVote: boolean;
  currentPlayerUrl: string;
  lastStartTime: number;
  saveStateTimeout: ReturnType<typeof setTimeout> | null;
  lastSyncTime: number;
  paused: boolean;
  lists: RoomSavedList[];
  /** The videos of the playlists saved from this room (see saved-lists.ts), by their list's id. Not sent with the lists. */
  listVideos?: Record<string, VideoItem[]>;
  repeat?: boolean;
  waiting: RoomWaitingEntry[];
  gen?: number;
  /** Who was here when the host cleared the playlist: their screens don't load the default one again until they join again. */
  clearedFor?: Set<string> | null;
  savedPlaylist?: SavedPlaylistSnapshot | null;
  saving?: Promise<boolean>;
  takeoverTimeout?: ReturnType<typeof setTimeout> | null;
  deleteTimeout?: ReturnType<typeof setTimeout> | null;
  emptySince?: number | null;
  resetAfterMs?: number | null;
  readyDelay?: number | null;
  readyGate?: ReadyGate | null;
  liveTrack?: RoomVideoItem | null;
  seekedTrack?: RoomVideoItem | null;
  nowPlaying?: NowPlayingState | null;
  nowPlayingBusy?: boolean;
}
export interface LeanVideoItem {
  title?: string;
  duration?: number;
  link: string;
  userId: string | null;
  live?: true;
  liveStart?: number;
  thumbnail?: string;
  lyrics?: import('../../shared/common').LyricsChoice;
  user?: { id?: string | null; name?: string } | null;
  votes?: number;
}
export interface SavedPlayerData {
  /** Who was here when the playlist was cleared (clearedFor), so a server restart keeps it cleared for them. */
  clearedIds?: string[];
  playlist?: LeanVideoItem[];
  userMap?: Record<string, string | undefined>;
  singers?: RoomSinger[];
  currentTrack?: number;
  lastStartTime?: number;
  currentTime?: number;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  hostId?: string | null;
  host?: PlayerUser;
  autoAdvance?: boolean;
  isKaraoke?: boolean;
  savedPlaylist?: { playlist?: LeanVideoItem[]; currentTrack: number } | null;
  paused?: boolean;
  lists?: RoomSavedList[];
  listVideos?: Record<string, VideoItem[]>;
  repeat?: boolean;
  waiting?: RoomWaitingEntry[];
  lastSeen?: number;
  lastSeenOccupied?: boolean;
  resetAfterMs?: number | null;
}
interface PlayerStateRow {
  playerData: SavedPlayerData;
}
export interface PlayerStateModelLike {
  upsert(values: { instanceId: string; playerData: SavedPlayerData }): Promise<unknown>;
  destroy(options: { where: { updatedAt: Record<symbol, Date> } }): Promise<number>;
  findByPk(id: string): Promise<PlayerStateRow | null>;
}
export interface IncomingWsMessage {
  path: string;
  data?: unknown;
  u?: PlayerUser | null;
  untrusted?: unknown;
  mature?: unknown;
  legacy?: unknown;
  resetAfter?: unknown;
  readyDelay?: unknown;
  skipUpdate?: unknown;
  isYoutubeWebsite?: unknown;
  switch?: unknown;
  again?: unknown;
}
export interface RawVideoDataInput {
  title?: unknown;
  thumbnail?: string;
  thumbnail_url?: string;
  duration?: unknown;
  milis_length?: unknown;
  link?: string;
  url?: string;
  live?: unknown;
}
export interface VideoObjectPayload {
  currentTime: number;
  currentTrack: number;
  lastStartTime: number;
  locked: boolean;
  canTakeOver: boolean;
  canVote: boolean;
  host: PlayerUser;
  duration: number;
  autoAdvance: boolean;
  isKaraoke: boolean;
  paused: boolean;
  repeat: boolean;
  playlist?: RoomVideoItem[];
  lists?: RoomSavedList[];
  waiting?: WaitingVideoItem[];
  players?: SingerItem[];
}
export interface GetVideoObjectOptions {
  includePlaylist?: boolean;
  includeSingers?: boolean;
}
export interface SyncTimeRequestData {
  clientTimestamp?: unknown;
  native?: unknown;
}
export interface SearchQueryObject {
  term?: unknown;
  source?: unknown;
  searchId?: unknown;
}
export interface ReplaceVideoData {
  originalLink?: unknown;
  alternativeVideo?: RawVideoDataInput;
}
export interface MediaDurationData {
  link?: unknown;
  duration?: unknown;
  native?: unknown;
}
export interface LivePositionData {
  link?: unknown;
  position?: unknown;
}
export interface TrackReadyData {
  link?: unknown;
  start?: unknown;
  native?: unknown;
}
export interface VideoUnavailableData {
  link?: unknown;
}
export type BlacklistModelsArg = ConstructorParameters<typeof Blacklist>[1];
export type LyricsMemoryModelsArg = ConstructorParameters<typeof LyricsMemory>[1];
export type SharedLogsModelsArg = ConstructorParameters<typeof SharedLogs>[1];
