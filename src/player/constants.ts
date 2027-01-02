// Timing, sync, drift, stall recovery, live stream, overlay, and YouTube error constants
// for the browser/iframe video player page (public/player.js).

/** Jump seek time in seconds when skipping in playlist mode */
export const SkipJumpTimePlaylist = 5;
/** Jump seek time in seconds when skipping in karaoke mode */
export const SkipJumpTimeKaraoke = 0.25; // 250ms for karaoke, to allow for more precise timing.

// --- Adaptive Sync Constants ---
/** Fast sync interval in ms used when drift is high or after track changes */
export const SYNC_INTERVAL_FAST = 800; // Sync every 0.8s when drift is high or after a change.
/** The longest the world's track waits for the default video to play. */
export const DEFAULT_VIDEO_WAIT_MS = 8000;
// A track loaded while the host has it paused plays muted until its first frame shows (see
// showPausedFrame), for at most this long; then it's paused where the room is anyway.
export const PAUSED_FRAME_MAX_MS = 20000;
/** Normal sync interval in ms for moderate drift */
export const SYNC_INTERVAL_NORMAL = 2000; // Sync every 2s for moderate drift.
/** Slow sync interval in ms when player is well-synchronized */
export const SYNC_INTERVAL_SLOW = 4000; // Sync every 4s when well-synced.

/** Drift threshold in seconds above which a hard seek is executed */
export const LARGE_DRIFT_THRESHOLD = 0.5; // Above 500ms, do a hard seek. This should be rare.
/** Drift threshold in seconds below which playback is considered in sync */
export const SMALL_DRIFT_THRESHOLD = 0.15; // Below 150ms, we are considered in-sync (network jitter alone reaches tens of ms).
/** Drift in seconds at which a speed correction that has started stops */
export const SETTLED_DRIFT_THRESHOLD = 0.05; // Stops well inside the band, so it doesn't start again straight away.
/** A sync answer that took longer than this (ms) to come back is too unsure to act on */
export const MAX_SYNC_ROUND_TRIP_MS = 400;
/** Readings in a row over LARGE_DRIFT_THRESHOLD before a hard seek */
export const LARGE_DRIFT_READINGS = 2;
/** Drift in seconds a new track is corrected for once it plays (see syncAfterLoad) */
export const START_SYNC_THRESHOLD = 0.3;
/** How many times a new track is checked: a seek loads again, which can leave it behind again */
export const START_SYNC_PASSES = 3;
/** Proportional gain multiplier for subtle playback rate adjustments */
export const PROPORTIONAL_GAIN = 0.15; // How aggressively to correct small drifts.
/** Maximum allowed playback rate deviation (+/- 5%) */
export const MAX_SPEED_ADJUSTMENT = 0.05; // Max speed change is now 5% (0.95x to 1.05x), making it less noticeable.
// --- End of Sync Constants ---

// YouTube can fail partway through a video ("Something went wrong. Refresh or try again later.")
// without telling the page, and the screen stays on the error. A track that should be playing
// but hasn't moved for this long is loaded again where the world is; if it still doesn't move,
// the YouTube player is replaced with a new one, as reloading the page would. One that never
// played here gets the new player at once: loading it again in the same one didn't start it.
// Karaoke's countdown shows numbers for its last this many seconds (the server's karaoke
// countdown). Before that the room is waiting for everyone's screen to load, which says Get ready.
export const COUNTDOWN_NUMBERS_S = 3;
// How often the "Loading..." over the screen is checked, how long a track loads before it shows, and the longest it shows (see updateLoading).
export const LOADING_TICK_MS = 300;
export const LOADING_SHOW_MS = 700;
export const LOADING_MAX_MS = 45000;
export const STALL_CHECK_MS = 2000;
export const STALL_RELOAD_MS = 15000;
// A live point report the server didn't take (it couldn't confirm the video is live) is sent again
// this long after, up to this many times in all (see reportLivePosition). The server waits 20 s between checks.
export const LIVE_REPORT_RETRY_MS = 30000;
// After a retry goes back to the live point, how long YouTube is given to get there before the
// screen reports from it, if its PLAYING hasn't already.
export const LIVE_EDGE_SETTLE_MS = 3000;
export const LIVE_REPORT_TRIES = 3;
export const STALL_REBUILD_MS = 15000;
export const STALL_RETRY_MS = 60000; // after a new player, the wait before trying again from the start
// YouTube errors that mean the video can't play here at all, so waiting or reloading won't help.
export const YT_PERMANENT_ERRORS: readonly number[] = [2, 100, 101, 150, 153];
// What YouTube's error numbers mean. 5 partway through a video that was playing is usually
// YouTube no longer sending it (the page shows "Something went wrong"), not a broken decoder.
export const YT_ERROR_MEANINGS: Record<number, string> = {
  2: 'a bad video id',
  5: "YouTube's HTML5 player couldn't go on with it",
  100: 'removed or private',
  101: "its owner doesn't allow it embedded",
  150: "its owner doesn't allow it embedded",
  153: 'YouTube wants the page it is embedded in'
};

// How long a notice shows (as core.js NOTICE_MS). Kept module-scoped so it never clashes with
// core.js's own global on this page (base-player.js loads core.js).
export const NOTICE_MS = 12000;

export const SILENCE_VIDEO_URL = 'https://www.youtube.com/watch?v=GiwStUzx8fg';
