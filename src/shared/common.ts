// Platform-agnostic protocol, media-source, command, and player state types shared between
// frontend bundles (src/) and server modules (src/server/).

export interface PlayerUser {
  id?: string;
  name?: string;
  instance?: string;
}

export interface VideoChannel {
  name?: string;
}

/** A song's lyrics as the host or its singer set them for everyone: which match, and how far they're moved. */
export interface LyricsChoice {
  id?: number;
  offset?: number; // seconds; above 0 the words come later
  auto?: boolean; // the id is only the match that showed in a preview, not one the singer picked
}

/** One of the lyrics that fit a song, to pick from (Commands.LYRICS_LIST). */
export interface LyricsOption {
  id: number;
  track: string;
  artist: string;
  duration: number; // seconds, 0 when it isn't known
  first: string; // the first line
  from: string; // the site it's from
}

export type LyricsMode = 'auto' | 'on' | 'off';

export interface VideoItem {
  lyrics?: LyricsChoice;
  link: string;
  title?: string;
  duration?: number;
  thumbnail?: string;
  votes?: number;
  user?: PlayerUser | null;
  channel?: VideoChannel | null;
  mature?: boolean;
  live?: boolean;
  liveStart?: number;
  start?: number;
}

export interface WaitingVideoItem {
  v?: VideoItem;
  id?: string;
  name?: string;
  p?: number;
  waiting?: true;
}

export interface SingerItem {
  id: string;
  name?: string;
  v?: VideoItem;
  a?: boolean;
}

export interface SharedListRecord {
  id: string;
  link: string;
  title?: string;
  by?: PlayerUser | null;
  /** When it was saved, in ms. */
  at?: number;
}

export interface PlayerStateData {
  host?: PlayerUser | null;
  playlist?: VideoItem[];
  waiting?: WaitingVideoItem[];
  players?: SingerItem[];
  lists?: SharedListRecord[];
  currentTrack?: number;
  currentTime?: number;
  lastStartTime?: number;
  duration?: number;
  paused?: boolean;
  locked?: boolean;
  canTakeOver?: boolean;
  canVote?: boolean;
  autoAdvance?: boolean;
  /** The playing video starts again when it ends, until the host turns it off (playlist mode). */
  repeat?: boolean;
}

export interface LiveRange {
  start: number;
  end: number;
}

export interface OutgoingMessage {
  path: string;
  data?: unknown;
  u?: PlayerUser | null;
  i?: string;
  id?: string;
  km?: boolean;
  cc?: boolean;
  ly?: LyricsMode;
  type?: string;
  switch?: boolean;
  again?: boolean;
  volume?: number;
  untrusted?: boolean;
  mature?: boolean;
  legacy?: string;
  readyDelay?: string;
  resetAfter?: string;
}

export interface ServerMessage {
  path: string;
  data?: unknown;
  searchId?: number;
  hidden?: number;
  volume?: number;
  id?: string;
}

export interface DetectedMedia {
  storefront?: string;
  type: string;
  kind?: 'movie' | 'episode' | 'series';
  id?: string;
  season?: number;
  site?: string;
  drive?: boolean;
  archive?: boolean | string;
  file?: boolean | string;
  loc?: boolean;
  eso?: boolean;
  url?: string;
  channel?: string;
  video?: string;
  clip?: string;
  hash?: string;
  name?: string;
  room?: string;
  origin?: string;
  live?: boolean;
  part?: number;
  bilibili?: string;
  slug?: string;
  stream?: boolean;
  listed?: boolean;
  collection?: string;
  number?: string;
  page?: string;
}

export interface MediaSourcesApi {
  detect(link: string): DetectedMedia | null;
  youtubeId(link: string): string | false;
  parseUrl(link: string): URL | null;
  nameFromLink(link: string): string;
  isTrusted(media: DetectedMedia | null): boolean;
  tubiMature(ratings: unknown): boolean;
  needsRating(media: DetectedMedia | null): boolean;
  matureMessage(media: DetectedMedia | string | null): string;
  UNTRUSTED_MESSAGE: string;
  MATURE_MESSAGE: string;
}

export interface CommandsMap {
  INSTANCE: string;
  SEARCH: string;
  SET_TIME: string;
  SET_TRACK: string;
  LOCK_STATE_CHANGED: string;
  CAN_TAKE_OVER_STATE_CHANGED: string;
  HOST_CHANGED: string;
  VOTING_STATE_CHANGED: string;
  TOGGLE_LOCK: string;
  TOGGLE_CAN_TAKE_OVER: string;
  SET_CONTROL: string;
  ADD_TO_PLAYLIST: string;
  MOVE_PLAYLIST_ITEM: string;
  REMOVE_PLAYLIST_ITEM: string;
  ITEM_REMOVED: string;
  ITEM_APPENDED: string;
  ITEM_INSERTED: string;
  ITEM_MOVED: string;
  TRACK_CHANGED: string;
  TAKE_OVER: string;
  FROM_PLAYLIST: string;
  LIST_PREVIEW: string;
  LIST_PREVIEW_RESULT: string;
  SAVE_LIST: string;
  REMOVE_LIST: string;
  LISTS_UPDATED: string;
  RADIO_CHECK: string;
  RADIO_CHECK_RESULT: string;
  NOW_PLAYING: string;
  CLEAR_PLAYLIST: string;
  SHUFFLE_PLAYLIST: string;
  USER_VIDEO_PLAYER: string;
  ADD_TO_PLAYERS: string;
  REMOVE_FROM_PLAYERS: string;
  SINGER_ADDED: string;
  SINGER_REMOVED: string;
  SET_VOLUME: string;
  MUTE: string;
  CAPTIONS: string;
  CAPTION_TRACKS: string;
  CAPTION_TRACK: string;
  SCREEN_PAGE_READY: string;
  PREVIEW_VIDEO: string;
  TUBI_STREAM: string;
  TUBI_STREAM_RESULT: string;
  AUTO_SYNC: string;
  SKIP_BACK: string;
  SKIP_FORWARD: string;
  MEASURE_LATENCY: string;
  OUT_OF_BOUNDS: string;
  REQUEST_SYNC: string;
  DOES_NOT_EXIST: string;
  PLAYLIST_UPDATED: string;
  PLAYBACK_UPDATE: string;
  SYNC_TIME: string;
  SEARCH_RESULTS: string;
  ERROR: string;
  NEEDS_CLICK: string;
  SCREEN_LOG: string;
  BROWSER_YOUTUBE_STUCK: string;
  SCREEN_NOTICE: string;
  LINK_ME: string;
  PLAYERS: string;
  CLICK_BROWSER: string;
  SET_WS_TYPE: string;
  HEARTBEAT: string;
  RESET_BROWSER: string;
  SET_BROWSER_URL: string;
  TOGGLE_VOTE: string;
  SET_REPEAT: string;
  REPEAT_CHANGED: string;
  DOWN_VOTE: string;
  UP_VOTE: string;
  STOP: string;
  VIDEO_UNAVAILABLE: string;
  SHOW_REPLACE_PROMPT: string;
  REPLACE_VIDEO: string;
  MEDIA_DURATION: string;
  LIVE_POSITION: string;
  TRACK_READY: string;
  READY_START: string;
  ITEM_REPLACED: string;
  ADD_AND_PLAY: string;
  ADD_AND_PLAY_NEXT: string;
  MOVE_SINGER: string;
  SINGER_MOVED: string;
  PLAY_KARAOKE_TRACK: string;
  PASTE_CODE_REQUEST: string;
  PASTE_CODE: string;
  PASTE_RECEIVED: string;
  APPROVE_SINGER: string;
  WAITING_VIDEOS: string;
  APPROVE_VIDEO: string;
  REJECT_VIDEO: string;
  SINGER_LIST_UPDATED: string;
  RESTART_SONG: string;
  TOGGLE_AUTO_ADVANCE: string;
  AUTO_ADVANCE_STATE_CHANGED: string;
  AUTO_SYNC_STATE_CHANGED: string;
  HOST_SKIP_BACK: string;
  HOST_SKIP_FORWARD: string;
  HOST_SEEK: string;
  SET_INSTANCE_MODE: string;
  LOCAL_SKIP_BACK: string;
  LOCAL_SKIP_FORWARD: string;
  SET_ABSOLUTE_VOLUME: string;
  SET_VOLUME_INCREMENT: string;
  TOGGLE_PAUSE: string;
  PAUSE_STATE_CHANGED: string;
  REQUEST_STATE: string;
  SET_BLOCKED: string;
  ADMIN_TAKE_OVER: string;
  SET_LYRICS: string;
  LYRICS_CHANGED: string;
  LYRICS_LIST: string;
  LYRICS_MODE: string;
}

export type PlayerMode = 'playlist' | 'karaoke';
