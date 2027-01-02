// Constants and configuration tables for Fire-V-Player Core.

import type { Vec3Tuple } from '../shared';

// Protected space state key holding a space admin's mode choice (see switchMode).
export const MODE_STATE_KEY = 'fire-v-player-mode';
export const MODE_WRITE_TIMEOUT_MS = 6000;
// Protected space state key a space admin writes to take control of the player (see adminTakeOver).
export const ADMIN_STATE_KEY = 'fire-v-player-admin';
// How long the space page waits for the app to say which instance it is in (core.js joinInstanceRoom).
export const INSTANCE_ROOM_WAIT_MS = 15000;
// How often a page asks the server whether its connection still works, and how long it goes
// without hearing anything before it connects again (see setupWebsocket).
export const HEARTBEAT_EVERY_MS = 20000;
export const HEARTBEAT_DEAD_MS = 50000;
export const HEARTBEAT_REPLY = '{"path":"heartbeat"}';
// While blacklisted, how often the full volume is put back (in case the page reloaded).
export const BLOCKED_VOLUME_MS = 5000;
export const CAPTIONS_PREF_KEY = 'fire-v-player-captions';
// Why a link went to the browser that the world's video player may try again (see nativeAnotherGo):
// it was slow or failed in passing, not a link it can't play.
export const NATIVE_PASSING_FAILURES: readonly string[] = [
  'not loaded in time',
  'setup failed',
  'kept stalling',
  'ip mismatch',
  'cut off',
  'never started',
  'player failed'
];
// Failures of the world's player that a smooth play in between doesn't excuse: they came after it
// had played, or after it had loaded fine, or the SDK's player stopped for good (see playFileInBrowser).
export const NATIVE_HARD_FAILURES: readonly string[] = ['cut off', 'never started', 'player failed'];
// How long a notice shows (see notice).
export const NOTICE_MS = 12000;
// YouTube's "Sign in to confirm you're not a bot", the reason a lookup (youtube-native.js) gives when
// YouTube has flagged this viewer's connection. It's about them, not the video: it plays for others.
export function isYouTubeBotCheck(why: unknown): boolean {
  return /not a bot/i.test(String(why || ''));
}
export const YOUTUBE_BOT_NOTICE = 'YouTube is blocking this video for you because it thinks your connection is a bot.';
// With the notice, within the 300 characters the screen shows (player.js SCREEN_NOTICE). USAGE.md has more.
export const YOUTUBE_BOT_HELP =
  'It still plays for everyone else. Try turning off IPv6, switching to a hotspot or another network, changing your IP or location, or using a VPN (or turning yours off).';
// How long the warning about out-of-date files stays on the panel and the screen (see warnStaleFiles).
export const STALE_NOTICE_MS = 60000;
// A live YouTube video goes back only 12 hours (the server keeps seeks inside it, see hostHandler's
// LIVE_WINDOW_S), and within LIVE_NEAR_S of its live point it counts as at it.
export const LIVE_WINDOW_S = 12 * 3600;
export const LIVE_NEAR_S = 15;
// SDK layers: clicks only reach colliders on UI (5). UserLayer9 (13) is ignored by teleport, the
// grapple and the ground, but players still touch it, which is what a trigger zone needs.
export const LAYER_UI = 5;
export const LAYER_TRIGGER = 13;
// The browser screen. Its page is `resolution` pixels wide and 16:9. The SDK draws pages at 1300
// pixels per metre, so the screen object is scaled to keep it SCREEN_WIDTH_M wide (before the
// snippet's scale) whatever the resolution.
export const SCREEN_PIXELS_PER_M = 1300;
export const SCREEN_WIDTH_M = 1;
export const SCREEN_MIN_RESOLUTION = 640;
export const SCREEN_MAX_RESOLUTION = 3840;
// The choices in the panel's More view, as page widths: up to 2K (1440p) on standalone headsets
// (Quest), whose browsers struggle with more, and 4K (2160p) too on PC and PC VR.
export const SCREEN_RESOLUTIONS: readonly number[] = [1280, 1600, 1920, 2560, 3840];
export const SCREEN_STANDALONE_MAX_RESOLUTION = 2560;
export const RESOLUTION_PREF_KEY = 'fire-v-player-resolution';
// Each viewer's own choice of sound (2d or 3d) over the snippet's `audio`, remembered on their device.
export const AUDIO_PREF_KEY = 'fire-v-player-audio';
export const FADE_PREF_KEY = 'fire-v-player-fade';
// How often the screen's speakers are looked at again (the SDK makes new ones as videos start).
export const AUDIO_CHECK_MS = 1500;
// Where each viewer keeps their hand controls (see HAND_PLACES), remembered on their device.
export const HAND_PLACE_PREF_KEY = 'fire-v-player-hand-place';
// Whether each viewer has folded their hand controls away to just the show/hide button.
export const HAND_COLLAPSED_PREF_KEY = 'fire-v-player-hand-collapsed';
// The quick options under karaoke's search (karaoke-search-options): words to add to the search,
// and "silence", a search for a silent track (see PlaylistPanel.searchOption).
export const DEFAULT_KARAOKE_SEARCH_OPTIONS: readonly string[] = ['karaoke', 'lyrics', 'zoom karaoke', 'edkara', 'silence'];
// How far each press of a volume button moves the volume, pressed again and again quickly the
// same way (see volumeStep): the first press, the second, the third, and every one after that.
export const VOLUME_STEPS_UP: readonly number[] = [1, 3, 5, 10];
export const VOLUME_STEPS_DOWN: readonly number[] = [3, 5, 10];
export const VOLUME_STREAK_MS = 700;
export const VOLUME_SAME_PRESS_MS = 60;
// How many blocks the hand controls' volume bar has (see handVolumeStep).
export const HAND_VOLUME_STEPS = 10;
// Two countdown end times this close apart are the same countdown, worked out again (see updateScreen).
export const COUNTDOWN_SAME_MS = 1500;

export interface HandPlaceConfig {
  label: string;
  attach?: number;
  position?: Vec3Tuple;
  rotation?: Vec3Tuple;
  scale?: number;
  desktop?: boolean;
  vr?: boolean;
}

export type HandPlaceKey = 'left' | 'right' | 'view' | 'big-corner' | 'corner' | 'front' | 'off';

// The places the hand controls can go, in the order the panel's button steps through them.
// attach is the SDK's LegacyAttachmentPosition (HEAD 0, LEFT_HAND 2, RIGHT_HAND 3); position and
// rotation are in that attachment's own Unity axes. On a hand, -X is the back of the left hand
// (+X the right's) and Z runs toward the fingers. "front" isn't attached: it's put in the world
// in front of the player when chosen.
// desktop: false and vr: false leave a place out for viewers who couldn't see it there: a wrist
// on desktop, where the hands can't be turned to look at, and a corner of the window in VR, which
// a headset has no edges for (see handPlaceFits).
export const HAND_PLACES: Record<string, HandPlaceConfig> = {
  left: { label: 'Left Wrist', attach: 2, position: [0, 0.046, 0.07], rotation: [0, 90, 180], scale: 0.1, desktop: false },
  right: { label: 'Right Wrist', attach: 3, position: [0, 0.046, 0.07], rotation: [0, 270, 180], scale: 0.1, desktop: false },
  // The bottom right of what the player sees, for desktop players, whose hands don't turn.
  view: { label: 'In View', attach: 0, position: [0.2, -0.16, 0.5], rotation: [0, 0, 0], scale: 0.1 },
  // The bottom right corner of a desktop window (16:10 or wider): big (the desktop default), or
  // small and out of the way. Both keep the same right and bottom edges.
  'big-corner': { label: 'Big View Corner', attach: 0, position: [0.565, -0.34, 0.5], rotation: [0, 0, 0], scale: 0.12, vr: false },
  corner: { label: 'View Corner', attach: 0, position: [0.6, -0.35, 0.5], rotation: [0, 0, 0], scale: 0.075, vr: false },
  front: { label: 'In Front', scale: 0.15 },
  off: { label: 'Off' }
};

// Altspace (Creator SDK) space-page screen, see claimSpaceSurface. The client keeps this asset
// reference pointed at the space page's own browser texture.
export const SPACE_BROWSER_TEXTURE = 'asset_browser_world';
// The wire command for sizing the space page, for clients without scene.SetWorldBrowserSize.
export const SET_WORLD_BROWSER_SIZE = '!swbs!';
// The size of a page that isn't the screen at the moment (the space page, or a browser kept for
// the next video that needs one): the smallest the client makes one, as every pixel of it costs.
export const RESTING_PAGE_SIZE: readonly [number, number] = [320, 180];
// How long a browser is kept for the next video that needs one.
export const SPARE_BROWSER_MS = 10 * 60 * 1000;
// How long a size request may take to show up as the space page's own window size.
export const SPACE_SIZE_CONFIRM_MS = 5000;
// Set to -1 to mirror the space-page screen, if a client draws the page's texture flipped.
export const SURFACE_FLIP_X = 1;
export const SURFACE_FLIP_Y = 1;
// An object in the world's Unity scene with a BS Material, named "Fire-V-Player..." or with
// "Fire-V-Player" as its Texture (in any case), shows the screen as well. See syncSecondScreens.
export const SECOND_SCREEN_TEXTURE = 'fire-v-player';
// A BS Browser screen's texture is only in Unity's registry once the client's browser view has
// started, which can be seconds after the component exists. A second screen pointed at it before
// then finds nothing and stays white, so they wait for the page to answer (or this long).
export const BROWSER_TEXTURE_WAIT_MS = 8000;
// After that, second screens are pointed at the browser's texture again this long after, in
// case Unity still hadn't registered it (setting the same texture again isn't looked up anew).
export const BROWSER_TEXTURE_REPOINT_MS: readonly number[] = [5000, 15000, 40000];
// The player's pictures (button icons, labels, the loading picture) come from the static host,
// not the player's server, to save its bandwidth. public/assets keeps copies for older links.
export const ASSETS_URL = 'https://firer.at/files/fvp';
// The longest tubi-native.js may take to load (it's small) before Tubi lookups go to the server.
export const TUBI_SCRIPT_MS = 20000;
// A Tubi lookup page that didn't start is made again this long after, at most this many times.
export const TUBI_RESTART_MS = 60000;
export const TUBI_RESTARTS = 2;
// An update (update.ts) whose core.js doesn't load starts again this long after, this many times in all.
export const UPDATE_TRIES = 3;
export const UPDATE_TRY_EVERY_MS = 3000;
// How long an update waits for the new player to finish starting before it opens its panel anyway.
export const UPDATE_START_MS = 30000;
