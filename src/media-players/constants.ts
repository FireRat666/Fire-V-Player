// Constants for media playback states, timeouts, external SDK CDN URLs, and SDQ room matching.

/**
 * Standard playback states matching YouTube iframe API (YT.PlayerState).
 */
export const MEDIA_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3
} as const;

/** Songs whose sound the server looks up, shown with their cover (see VideoElementSource). */
export const SONG_TYPES = ['beatsaver', 'audius', 'hayasaka', 'monochrome'];

/** How long the server gets to say whether an Internet Archive file is for adults (/api/rating). */
export const RATING_TIMEOUT_MS = 15000;

/**
 * External player library script CDNs loaded on-demand.
 */
export const MEDIA_SCRIPTS: Record<string, string> = {
  hls: 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js',
  mpegts: 'https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.js',
  dash: 'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js',
  twitch: 'https://player.twitch.tv/js/embed/v1.js',
  vimeo: 'https://player.vimeo.com/api/player.js',
  soundcloud: 'https://w.soundcloud.com/player/api.js',
  mixcloud: 'https://widget.mixcloud.com/media/js/widgetApi.js'
};

/** What screen.sdq.st says when a room has nobody sharing into it (it has no room until someone does). */
export const ROOM_GONE = /room does not exist/i;

/** How long after a screen share stops the player joins its room again, to hear of the next share. */
export const SDQ_REJOIN_MS = 3000;

/** Said for an Audiomack song on the player page, which can't run Audiomack's player. */
export const AUDIOMACK_MESSAGE = "Audiomack songs only play on the screen in a world, and this one didn't load there. Try another upload of it.";
