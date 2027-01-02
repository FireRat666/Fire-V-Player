// Times and limits.

/** Seek skip increment in seconds for standard playlist mode. */
const SkipJumpTimePlaylist = 5;
/** Seek skip increment in seconds for karaoke mode (250ms). */
const SkipJumpTimeKaraoke = 0.25;
/**
 * The longest a new playlist track waits for the room's screens to load it before it starts,
 * unless the snippet's ready-delay says otherwise (see holdForReady).
 */
export const READY_DELAY_DEFAULT_S = 8;
/** The most ready-delay can be. */
export const READY_DELAY_MAX_S = 15;
/**
 * How far ahead a track starts once every screen has loaded it: the message reaches them first,
 * and the world's video player has time to go back to the start it has been playing muted from
 * (about 1.3 s there) before the sound comes on (see native-video.js WARM_REWIND_MS).
 */
export const READY_LEAD_S = 2;
// How many times YouTube is asked whether a reported live video is live, and how far apart.
export const LIVE_CHECK_TRIES = 3;
/** The shortest length a screen may report for a track (see setMediaDuration). */
export const MIN_MEDIA_DURATION_S = 1;
// How often a radio station's song is looked up while a room plays it (see tickNowPlaying).
export const NOW_PLAYING_POLL_S = 15;
export const NOW_PLAYING_MIN_S = 10;
export const NOW_PLAYING_MAX_S = 5 * 60;
export const LIVE_CHECK_GAP_S = 20;
/** How long a room's saved state is kept after its last change (see cleanupInactiveInstances). */
export const ROOM_KEEP_DAYS = 7;
export const ROOM_KEEP_MS = ROOM_KEEP_DAYS * 24 * 60 * 60 * 1000;
/**
 * The shortest playlist-reset-after can be: longer than the 3 minutes an empty room stays loaded
 * (see handleClose), as the reset is made when the room is next loaded.
 */
export const RESET_AFTER_MIN_MS = 6 * 60 * 1000;
