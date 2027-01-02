// Generated from src/commands/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['commands'] = '__FVP_BUILD__';

var Commands = (function() {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = function(target, all) {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = function(to, from, except, desc) {
    if (from && typeof from === "object" || typeof from === "function")
      for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
        key = keys[i];
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: function(k) {
            return from[k];
          }.bind(null, key), enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
    return to;
  };
  var __toCommonJS = function(mod) {
    return __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  };

  // src/commands/index.ts
  var index_exports = {};
  __export(index_exports, {
    Commands: function() {
      return Commands;
    }
  });
  var Commands = {
    INSTANCE: "instance",
    SEARCH: "search",
    SET_TIME: "set-time",
    SET_TRACK: "set-track",
    LOCK_STATE_CHANGED: "lock-state-changed",
    CAN_TAKE_OVER_STATE_CHANGED: "can-take-over-state-changed",
    HOST_CHANGED: "host-changed",
    VOTING_STATE_CHANGED: "voting-state-changed",
    TOGGLE_LOCK: "toggle-lock",
    TOGGLE_CAN_TAKE_OVER: "toggle-can-take-over",
    SET_CONTROL: "set-control",
    // UI -> server: { locked, canTakeOver }, the lock and Take Over changed together or not at all
    ADD_TO_PLAYLIST: "add-to-playlist",
    MOVE_PLAYLIST_ITEM: "move-playlist-item",
    REMOVE_PLAYLIST_ITEM: "remove-playlist-item",
    ITEM_REMOVED: "item-removed",
    ITEM_APPENDED: "item-appended",
    ITEM_INSERTED: "item-inserted",
    ITEM_MOVED: "item-moved",
    TRACK_CHANGED: "track-changed",
    TAKE_OVER: "take-over",
    FROM_PLAYLIST: "from-playlist",
    LIST_PREVIEW: "list-preview",
    // a UI -> server: what's in a saved list (YouTube playlist or list of links)
    LIST_PREVIEW_RESULT: "list-preview-result",
    // server -> that UI: { id, title, items, skipped } or { id, error }
    SAVE_LIST: "save-list",
    // a UI -> server: { link } adds a list to the room's shared Lists (host, or anyone while unlocked); { playlist: true } saves the playlist as it is now, for this room only (the host)
    REMOVE_LIST: "remove-list",
    // a UI -> server: { id } removes one of the room's shared Lists (same rule)
    LISTS_UPDATED: "lists-updated",
    // server -> everyone in the room: { lists } after a save or remove
    RADIO_CHECK: "radio-check",
    // a UI -> server: { link } whether a radio station can play here (Browse's offer)
    RADIO_CHECK_RESULT: "radio-check-result",
    // server -> that UI: { link, ok } or { link, ok: false, error }
    NOW_PLAYING: "now-playing",
    // server -> everyone in the room: { link, text, start } (start: the play's lastStartTime), the song a radio station playing there says it's playing ('' when none)
    CLEAR_PLAYLIST: "clear-playlist",
    SHUFFLE_PLAYLIST: "shuffle-playlist",
    // the host's UI -> server: the playing video goes to the top and the rest into a random order after it
    USER_VIDEO_PLAYER: "user-video-player",
    ADD_TO_PLAYERS: "add-to-players",
    REMOVE_FROM_PLAYERS: "remove-from-players",
    SINGER_ADDED: "singer-added",
    SINGER_REMOVED: "singer-removed",
    SET_VOLUME: "set-volume",
    MUTE: "mute",
    CAPTIONS: "captions",
    // in-world script -> its own player page: show or hide closed captions
    CAPTION_TRACKS: "caption-tracks",
    // player page -> its in-world script: { videoId, tracks: [{ id, name }], current, translated }, YouTube's caption languages, for the panel's Subtitles. current: the track shown ('' when none is); translated: shown in YouTube's English translation of current, reported apart from it
    CAPTION_TRACK: "caption-track",
    // in-world script -> its player page: { videoId, id }, the caption track this viewer chose: an id from CAPTION_TRACKS, or '' for English (translated), YouTube's default, which is a choice even though no track has that id (not the same as none shown)
    SCREEN_PAGE_READY: "screen-page-ready",
    // player page -> its in-world script: it takes messages now (one sent while it was loading is lost)
    PREVIEW_VIDEO: "preview-video",
    // in-world script -> its own player page: play a preview video (or null to go back to the room's track)
    TUBI_STREAM: "tubi-stream",
    // player page -> its in-world script: { n, link }, look a Tubi stream up from this device (tubi-native.js)
    TUBI_STREAM_RESULT: "tubi-stream-result",
    // in-world script -> its player page: { n, ok: true, url, mature } or { n, ok: false, reason }
    AUTO_SYNC: "auto-sync",
    SKIP_BACK: "skip-back",
    SKIP_FORWARD: "skip-forward",
    MEASURE_LATENCY: "measure-latency",
    OUT_OF_BOUNDS: "out-of-bounds",
    REQUEST_SYNC: "request-sync",
    DOES_NOT_EXIST: "does-not-exist",
    PLAYLIST_UPDATED: "playlist-updated",
    PLAYBACK_UPDATE: "playback-update",
    SYNC_TIME: "sync-time",
    SEARCH_RESULTS: "search-results",
    ERROR: "error",
    NEEDS_CLICK: "needs-click",
    // player page -> its in-world script: { link }, YouTube may be asking something only a click answers
    SCREEN_LOG: "screen-log",
    // player page -> its in-world script: { text, warn }, a line for the space page's console, where it's seen
    BROWSER_YOUTUBE_STUCK: "browser-youtube-stuck",
    // player page -> its in-world script: { link, embed, unavailable, title }, YouTube refuses it to embedded players
    SCREEN_NOTICE: "screen-notice",
    // in-world script -> its player page: { text }, words for the viewer on the screen
    LINK_ME: "link-me",
    PLAYERS: "players",
    CLICK_BROWSER: "click-browser",
    SET_WS_TYPE: "set-ws-type",
    HEARTBEAT: "heartbeat",
    // a page -> server -> the page: answered at once, so a page can tell its connection still works (core.js setupWebsocket)
    RESET_BROWSER: "reset-browser",
    SET_BROWSER_URL: "set-browser-url",
    TOGGLE_VOTE: "toggle-vote",
    SET_REPEAT: "set-repeat",
    // the host's UI -> server: true or false, whether the playing video starts again when it ends (playlist mode)
    REPEAT_CHANGED: "repeat-changed",
    // server -> everyone in the room: { repeat } after SET_REPEAT, or when a cleared or replaced playlist turns it off
    DOWN_VOTE: "down-vote",
    UP_VOTE: "up-vote",
    STOP: "stop",
    VIDEO_UNAVAILABLE: "video-unavailable",
    SHOW_REPLACE_PROMPT: "show-replace-prompt",
    REPLACE_VIDEO: "replace-video",
    MEDIA_DURATION: "media-duration",
    // a player reports the length of a video that came without one
    // A screen at a live video's live point reports YouTube's position there; the server then
    // tells everyone where the stream's position 0 was (liveStart, see setLivePosition).
    LIVE_POSITION: "live-position",
    // A screen holding a new track at its start has loaded it (see App.holdForReady).
    TRACK_READY: "track-ready",
    // Every screen has loaded the new track, so it starts at newLastStartTime, before the wait ends.
    READY_START: "ready-start",
    ITEM_REPLACED: "item-replaced",
    ADD_AND_PLAY: "add-and-play",
    ADD_AND_PLAY_NEXT: "add-and-play-next",
    MOVE_SINGER: "move-singer",
    SINGER_MOVED: "singer-moved",
    PLAY_KARAOKE_TRACK: "play-karaoke-track",
    PASTE_CODE_REQUEST: "paste-code-request",
    // a UI -> server: give me a code for pasting from my phone (see server/paste.js)
    PASTE_CODE: "paste-code",
    // server -> that UI: { code, expiresIn }
    PASTE_RECEIVED: "paste-received",
    // server -> that UI: { text } sent from the phone, for the search box
    APPROVE_SINGER: "approve-singer",
    // the host's UI -> server: userId of a singer whose song waits for approval
    WAITING_VIDEOS: "waiting-videos",
    // server -> UIs: { waiting } videos added while locked, waiting for the host (playlist mode)
    APPROVE_VIDEO: "approve-video",
    // the host's UI -> server: link of a waiting video, which goes to the end of the playlist
    REJECT_VIDEO: "reject-video",
    // the host's (or the adder's) UI -> server: link of a waiting video to drop
    SINGER_LIST_UPDATED: "singer-list-updated",
    RESTART_SONG: "restart-song",
    TOGGLE_AUTO_ADVANCE: "toggle-auto-advance",
    AUTO_ADVANCE_STATE_CHANGED: "auto-advance-state-changed",
    AUTO_SYNC_STATE_CHANGED: "auto-sync-state-changed",
    HOST_SKIP_BACK: "host-skip-back",
    HOST_SKIP_FORWARD: "host-skip-forward",
    HOST_SEEK: "host-seek",
    SET_INSTANCE_MODE: "set-instance-mode",
    LOCAL_SKIP_BACK: "local-skip-back",
    LOCAL_SKIP_FORWARD: "local-skip-forward",
    SET_ABSOLUTE_VOLUME: "set-absolute-volume",
    SET_VOLUME_INCREMENT: "set-volume-increment",
    TOGGLE_PAUSE: "toggle-pause",
    PAUSE_STATE_CHANGED: "pause-state-changed",
    REQUEST_STATE: "request-state",
    SET_BLOCKED: "set-blocked",
    // server -> a player: its person is (or isn't) on the blacklist
    ADMIN_TAKE_OVER: "admin-take-over",
    // a space admin taking control, even when locked (see Core.adminTakeOver)
    SET_LYRICS: "set-lyrics",
    // the singer's UI (the host's outside karaoke) -> server: { link, shift } moves the playing song's lyrics by that many seconds, { link, next: true } takes the next match, { link, id } takes the match with that number, { link, reset: true } goes back to the first, unmoved, { link, list: true } asks for LYRICS_LIST. With preview: { title, duration, lyrics } it's for a song only the sender is previewing: { next }, { list }, or { kept: true } for how it was last corrected
    LYRICS_CHANGED: "lyrics-changed",
    // server -> everyone in the room: { link, lyrics } the playing song's lyrics after SET_LYRICS (lyrics: { id, offset }); with preview: true, only to who asked, the song they're previewing's (kept: true: how it was last corrected)
    LYRICS_LIST: "lyrics-list",
    // server -> the UI that asked: { link, list: [{ id, track, artist, duration, first, from }], error } the lyrics that fit the playing song, best first
    LYRICS_MODE: "lyrics-mode"
    // in-world script -> its own player page: 'auto', 'on' or 'off', whether this viewer sees lyrics
  };
  return __toCommonJS(index_exports);
})().Commands;
if ((typeof process !== 'undefined') &&
(process.release.name.search(/node|io.js/) !== -1)) {
  module.exports = Commands;
}
