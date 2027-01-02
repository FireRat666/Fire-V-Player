// Types for the host handler.

import type { PlayerUser, VideoItem } from '../../../shared/common.js';

export interface HostSocket {
  i: string;
  u?: PlayerUser | null;
  type?: string;
}
interface HostVote {
  video: VideoItem;
  isDown?: boolean;
  u?: PlayerUser | null;
}
export interface HostPlayerState {
  host?: PlayerUser | null;
  hostConnected?: boolean;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  repeat?: boolean;
  isKaraoke?: boolean;
  paused?: boolean;
  currentTrack: number;
  currentTime: number;
  lastStartTime: number;
  playlist: VideoItem[];
  votes: HostVote[];
  sockets: HostSocket[];
  takeoverTimeout?: ReturnType<typeof setTimeout> | null;
  seekedTrack?: VideoItem | null;
}
export interface HostAppLike {
  videoPlayers: Record<string, HostPlayerState | undefined>;
  blacklist?: { has(id?: string | null): boolean } | null;
  onlyIfHost(ws: HostSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke?: boolean): void;
  send(ws: HostSocket, command: string, data?: unknown): void;
  savePlayerState(instanceId: string): Promise<void> | void;
  updateClients(instanceId: string, type?: string, options?: Record<string, unknown>): void;
  holdForReady(player: HostPlayerState, minWait?: number): void;
  resetBrowserIfNeedBe(player: HostPlayerState, index: number): void;
  updateVotes(instanceId: string): void;
}
export interface KaraokeApprovalModule {
  approveAll(app: HostAppLike, instanceId: string): void;
}
export interface PlaylistApprovalModule {
  approveAllVideos(app: HostAppLike, instanceId: string): void;
}
export interface ControlSettingData {
  locked?: unknown;
  canTakeOver?: unknown;
}
export interface TrackSelectData {
  index?: unknown;
  link?: unknown;
  next?: unknown;
  current?: unknown;
}
