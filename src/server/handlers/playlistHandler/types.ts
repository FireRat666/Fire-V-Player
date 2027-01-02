// Types for the playlist handler.

import type { PlayerUser, SharedListRecord, VideoItem } from '../../../shared/common.js';

export interface PlaylistSocket {
  i: string;
  u?: PlayerUser | null;
  type?: string;
  allowUntrusted?: boolean;
  allowMature?: boolean;
  addTail?: Promise<unknown>;
  listPreviews?: number;
}
interface PlaylistVote {
  u: PlayerUser;
  isDown: boolean;
  video: VideoItem;
}
interface WaitingEntry {
  video: VideoItem;
  user: PlayerUser;
  timestamp: number;
}
interface PlaylistSinger {
  user: PlayerUser;
  video: VideoItem;
  timestamp: number;
  approved?: boolean;
}
interface RoomSavedList extends SharedListRecord {
  count?: number;
  at?: number;
}
interface SavedPlaylistSnapshot {
  playlist: VideoItem[];
  currentTrack: number;
}
export interface PlaylistPlayerState {
  host?: PlayerUser | null;
  locked?: boolean;
  canVote?: boolean;
  isKaraoke?: boolean;
  paused?: boolean;
  currentTrack: number;
  currentTime: number;
  lastStartTime: number;
  gen?: number;
  canTakeOver?: boolean;
  /** Who was here when the host cleared the playlist: their screens don't load the default one again until they join again. */
  clearedFor?: Set<string> | null;
  playlist: VideoItem[];
  savedPlaylist?: SavedPlaylistSnapshot | null;
  waiting?: WaitingEntry[];
  singers: PlaylistSinger[];
  lists?: RoomSavedList[];
  /** The videos of the playlists saved from this room, by their list's id. */
  listVideos?: Record<string, VideoItem[]>;
  votes: PlaylistVote[];
  sockets: PlaylistSocket[];
}
export interface ResolvedVideoItem {
  link?: string;
  url?: string;
  title?: unknown;
  thumbnail?: string;
  duration?: unknown;
  mature?: boolean;
  live?: boolean;
  refused?: boolean;
}
export interface PlaylistAppLike {
  videoPlayers: Record<string, PlaylistPlayerState | undefined>;
  onlyIfHost(ws: PlaylistSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke?: boolean): Promise<void> | void;
  send(ws: PlaylistSocket, command: string, data?: unknown): void;
  savePlayerState(instanceId: string): Promise<void> | void;
  updateClients(instanceId: string, type?: string, options?: Record<string, unknown>): void;
  holdForReady(player: PlaylistPlayerState, minWait?: number): void;
  resetBrowserIfNeedBe(player: PlaylistPlayerState, index: number): void;
  resetPlaylist(ws: PlaylistSocket): void;
  updateVotes(instanceId: string): void;
  getYoutubeId(url: string): string | false;
  _isDuplicateVideo(player: { playlist: VideoItem[] }, link?: string): boolean;
  _createVideoObject(videoData: VideoItem | ResolvedVideoItem, userObject: PlayerUser | null | undefined, source: string, isYoutubeWebsite?: boolean): VideoItem;
}
export interface MovePlaylistItemData {
  url?: unknown;
  index?: unknown;
  next?: unknown;
}
export interface RemovePlaylistItemData {
  index?: unknown;
  link?: unknown;
}
export interface FromPlaylistData {
  id?: unknown;
  shouldClear?: unknown;
  append?: unknown;
  fromPlayer?: unknown;
}
export interface PreviewListData {
  id?: unknown;
}
export interface SaveListData {
  link?: unknown;
  playlist?: unknown;
}
export interface RemoveListData {
  id?: unknown;
}
export interface KaraokeLateModule {
  isApproved(singer: PlaylistSinger): boolean;
  playKaraokeTrack(app: PlaylistAppLike, ws: PlaylistSocket, data?: unknown): Promise<void>;
}
export interface LoadedPlaylistSource {
  title: string;
  items: ResolvedVideoItem[];
  skipped: number;
  truncated: boolean;
  partial: boolean;
  station: boolean;
}
