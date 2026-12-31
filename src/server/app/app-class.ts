// The App class: the rooms, and one-line methods that hand over to the parts.

import { http, LyricsMemory, models, Blacklist, PasteCodes, SharedLogs } from './deps.js';
import type { Express } from 'express';
import type { WebSocketServer as WsServer } from 'ws';
import type { PlayerUser, VideoItem } from '../../shared/common.js';
import type {
  AppSocket,
  RoomVideoItem,
  LiveCheckState,
  RoomPlayerState,
  IncomingWsMessage,
  RawVideoDataInput,
  VideoObjectPayload,
  GetVideoObjectOptions,
  SyncTimeRequestData,
  BlacklistModelsArg,
  LyricsMemoryModelsArg,
  SharedLogsModelsArg
} from './types.js';
import { READY_DELAY_MAX_S, ROOM_KEEP_MS, RESET_AFTER_MIN_MS } from './settings.js';
import { setupWebserver } from './web.js';
import {
  attachWebsocketListeners,
  handleClose,
  send,
  localSkip,
  userScreens,
  setAutoSync,
  sendBrowserClick,
  getUserVideoPlayer,
  setUserVideoPlayer
} from './connections.js';
import { parseMessage } from './messages.js';
import {
  createVideoPlayer,
  onlyIfHost,
  requestInstanceMode,
  setInstanceMode,
  resetPlaylist,
  resetBrowserIfNeedBe
} from './rooms.js';
import { _performSave, _writeState, savePlayerState, cleanupInactiveInstances } from './saving.js';
import { getVideoObject, sendFullState, updateClients, syncWsTime, broadcastSingerList } from './state.js';
import {
  _createVideoObject,
  _isDuplicateVideo,
  _getPlaylistId,
  getYoutubeId,
  updateVotes,
  setMediaDuration,
  handleVideoUnavailable,
  handleReplaceVideo
} from './videos.js';
import { holdForReady, trackReady, releaseIfReady } from './ready.js';
import { setLivePosition, tickNowPlaying } from './live.js';
import { tickAllInstances } from './ticker.js';
import { setLyrics } from './song-lyrics.js';
import { search } from './search.js';

/**
 * Main application coordinator managing server lifecycle, active room instances,
 * and client WebSocket communication.
 */
export class App {
  videoPlayers: Record<string, RoomPlayerState>;
  /** Rooms being loaded from the database (see createVideoPlayer). */
  roomLoads?: Map<string, Promise<void>>;
  mainLoop: ReturnType<typeof setInterval> | null;
  cleanupLoop: ReturnType<typeof setInterval> | null;
  dbConnected: boolean;
  blacklist: InstanceType<typeof Blacklist>;
  pasteCodes: InstanceType<typeof PasteCodes>;
  sharedLogs: InstanceType<typeof SharedLogs>;
  lyricsMemory: InstanceType<typeof LyricsMemory>;
  app!: Express;
  server!: http.Server;
  wss!: WsServer;
  liveChecks?: WeakMap<RoomVideoItem, LiveCheckState>;

  /**
   * A user for the logs: their name and UID, e.g. "Wyck (22de6bc5...)".
   * @param {{name?: string, id?: string}|null|undefined} u - The user.
   * @returns {string}
   */
  static who(u: PlayerUser | null | undefined): string {
    if (!u) return 'unknown';
    return `${u.name || 'Unknown'} (${u.id || 'no id'})`;
  }

  /**
   * Initializes application state properties.
   */
  constructor() {
    /** @type {Record<string, Object>} Map of instanceId to active room player states. */
    this.videoPlayers = {};
    /** @type {NodeJS.Timeout|null} Playback ticker interval handle. */
    this.mainLoop = null;
    /** @type {NodeJS.Timeout|null} DB maintenance interval handle. */
    this.cleanupLoop = null;
    /** @type {boolean} Flag indicating whether persistent database connection is active. */
    this.dbConnected = false;
    /** People who can't control the player in any world (see server/blacklist.js). */
    this.blacklist = new Blacklist(this, models as BlacklistModelsArg);
    this.pasteCodes = new PasteCodes(this); // paste from your phone (see paste.js)
    this.sharedLogs = new SharedLogs(this, models as SharedLogsModelsArg); // logs viewers share from the panel (see logs.js)
    this.lyricsMemory = new LyricsMemory(this, models as LyricsMemoryModelsArg); // corrected lyrics, for the next time (see lyrics-memory.js)
  }

  /**
   * A snippet's playlist-reset-after, in milliseconds: hours by default, or a number with m, h or
   * d after it ("90m", "12h", "1d"). Null when it's empty, 0 or can't be read: the room is then
   * kept as long as the server keeps any (ROOM_KEEP_DAYS). It can't be more than that, nor less
   * than RESET_AFTER_MIN_MS.
   * @param {*} value
   * @returns {number|null}
   */
  static resetAfterMs(value: unknown): number | null {
    if (value === undefined || value === null) return null;
    const m = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?|\.\d+)\s*(m|min|mins|minutes?|h|hrs?|hours?|d|days?)?$/);
    if (!m) return null;
    const unit = (m[2] || 'h')[0];
    const ms = Number(m[1]) * (unit === 'm' ? 60e3 : unit === 'd' ? 864e5 : 36e5);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return Math.min(ROOM_KEEP_MS, Math.max(RESET_AFTER_MIN_MS, ms));
  }

  /**
   * A snippet's ready-delay: seconds from 0 (no wait) to READY_DELAY_MAX_S, or null when it
   * doesn't say (an older page), so the room keeps what it has.
   * @param {*} value
   * @returns {number|null}
   */
  static readyDelay(value: unknown): number | null {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(READY_DELAY_MAX_S, Math.max(0, n)) : null;
  }

  /** A socket that is, or speaks for, a viewer's screen: their browser page, or their space page (the world's video player). */
  static isScreenSocket(s: Pick<AppSocket, 'type' | 'u'>): boolean {
    return (s.type === 'player' || s.type === 'space') && !!s.u && s.u.id != null && s.u.id !== '';
  }

  /** The viewer a screen socket belongs to (see holdForReady). */
  static viewerKey(s: Pick<AppSocket, 'u'>): string {
    return String(s.u!.id);
  }

  // ---- the web server and its API (see web.ts)
  setupWebserver(): void { setupWebserver(this); }

  // ---- connections (see connections.ts)
  attachWebsocketListeners(): void { attachWebsocketListeners(this); }
  handleClose(ws: AppSocket, code: number, reason: Buffer | string): void { handleClose(this, ws, code, reason); }
  send(socket: { send?: (data: string) => void; u?: PlayerUser | null; i?: string; type?: string }, path: string, data?: unknown, extra?: Record<string, unknown>): void {
    send(this, socket, path, data, extra);
  }
  localSkip(ws: AppSocket, isForward: boolean): void { localSkip(this, ws, isForward); }
  userScreens(ws: AppSocket): AppSocket[] { return userScreens(this, ws); }
  setAutoSync(autoSync: unknown, ws: AppSocket): void { setAutoSync(this, autoSync, ws); }
  sendBrowserClick(click: unknown, video_ws: AppSocket): void { sendBrowserClick(this, click, video_ws); }
  getUserVideoPlayer(new_ws: AppSocket): void { getUserVideoPlayer(this, new_ws); }
  setUserVideoPlayer(data: unknown, user_video: AppSocket): void { setUserVideoPlayer(this, data, user_video); }

  // ---- messages (see messages.ts)
  parseMessage(msg: IncomingWsMessage, ws: AppSocket): Promise<void> { return parseMessage(this, msg, ws); }

  // ---- rooms (see rooms.ts)
  createVideoPlayer(instanceId: string, user: PlayerUser, ws: AppSocket, legacyId?: string | null, resetAfter?: number | null): Promise<void> {
    return createVideoPlayer(this, instanceId, user, ws, legacyId, resetAfter);
  }
  onlyIfHost(ws: AppSocket, callback: () => void | Promise<void>, locked?: boolean, inKaraoke = false): Promise<void> | undefined {
    return onlyIfHost(this, ws, callback, locked, inKaraoke);
  }
  requestInstanceMode(ws: AppSocket, msg: IncomingWsMessage): Promise<void> { return requestInstanceMode(this, ws, msg); }
  setInstanceMode(instanceId: string, karaoke: boolean): Promise<void> { return setInstanceMode(this, instanceId, karaoke); }
  resetPlaylist(ws: AppSocket): void { resetPlaylist(this, ws); }
  resetBrowserIfNeedBe(player: RoomPlayerState, index: number): void { resetBrowserIfNeedBe(this, player, index); }

  // ---- saving rooms (see saving.ts)
  _performSave(instanceId: string): Promise<boolean> { return _performSave(this, instanceId); }
  _writeState(instanceId: string, player: RoomPlayerState): Promise<boolean> { return _writeState(this, instanceId, player); }
  savePlayerState(instanceId: string): Promise<void> { return savePlayerState(this, instanceId); }
  cleanupInactiveInstances(): Promise<void> { return cleanupInactiveInstances(this); }

  // ---- sending a room's state (see state.ts)
  getVideoObject(instanceId: string, options: GetVideoObjectOptions = {}): VideoObjectPayload | undefined {
    return getVideoObject(this, instanceId, options);
  }
  sendFullState(ws: AppSocket): void { sendFullState(this, ws); }
  updateClients(instanceId: string, type?: string, options: GetVideoObjectOptions = {}): void { updateClients(this, instanceId, type, options); }
  syncWsTime(socket: AppSocket, key: string, data: SyncTimeRequestData = {}): void { syncWsTime(this, socket, key, data); }
  broadcastSingerList(instanceId: string): void { broadcastSingerList(this, instanceId); }

  // ---- videos (see videos.ts)
  _createVideoObject(videoData: RawVideoDataInput, userObject: PlayerUser | null | undefined, source: string, isYoutubeWebsite = false): RoomVideoItem {
    return _createVideoObject(this, videoData, userObject, source, isYoutubeWebsite);
  }
  _isDuplicateVideo(player: { playlist: VideoItem[] }, videoLink?: string): boolean { return _isDuplicateVideo(this, player, videoLink); }
  _getPlaylistId(urlOrId: string | null | undefined): string | null { return _getPlaylistId(this, urlOrId); }
  getYoutubeId(url: string): string | false { return getYoutubeId(this, url); }
  updateVotes(instanceId: string): void { updateVotes(this, instanceId); }
  setMediaDuration(ws: AppSocket, data: unknown): Promise<void> { return setMediaDuration(this, ws, data); }
  handleVideoUnavailable(data: unknown, ws: AppSocket): Promise<void> { return handleVideoUnavailable(this, data, ws); }
  handleReplaceVideo(data: unknown, ws: AppSocket): Promise<void> { return handleReplaceVideo(this, data, ws); }

  // ---- starting a track together (see ready.ts)
  holdForReady(player: RoomPlayerState, minWait = 0): void { holdForReady(this, player, minWait); }
  trackReady(ws: AppSocket, data: unknown): void { trackReady(this, ws, data); }
  releaseIfReady(instanceId: string): void { releaseIfReady(this, instanceId); }

  // ---- live videos and radio (see live.ts)
  setLivePosition(ws: AppSocket, data: unknown): Promise<void> { return setLivePosition(this, ws, data); }
  tickNowPlaying(player: RoomPlayerState): void { tickNowPlaying(this, player); }

  // ---- the clock (see ticker.ts)
  tickAllInstances(): Promise<void> { return tickAllInstances(this); }

  // ---- lyrics (see song-lyrics.ts)
  setLyrics(ws: AppSocket, data: unknown): Promise<void> { return setLyrics(this, ws, data); }

  // ---- search (see search.ts)
  search(data: unknown, ws: AppSocket): Promise<void> { return search(this, data, ws); }
}
