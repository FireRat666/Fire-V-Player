// Constants for public/yt-resolve.js: InnerTube client, quality ladder, server packing
// limits, cache/timeout budgets, and block-test client list.

import type { YtBlockTestDef, YtClientConfig } from './resolve-types';

// VISIONOS gives plain stream addresses: no signature cipher, no n-parameter puzzle. IOS and
// WEB answered with SABR only (no addresses), and TVHTML5 hit the bot check.
export var CLIENT: YtClientConfig = {
  clientName: 'VISIONOS',
  clientVersion: '1.02',
  deviceMake: 'Apple',
  deviceModel: 'RealityDevice17,1',
  osName: 'visionOS',
  osVersion: '26.5.23O471',
  hl: 'en',
  gl: 'US'
};
export var CLIENT_ID = '101';
export var VISITOR_KEY = 'fvpYtVisitor';
// When the kept visitor id was had (for the log: an old one may be what YouTube distrusts).
export var VISITOR_AT_KEY = 'fvpYtVisitorAt';
export var QUALITIES: number[] = [1080, 720, 480, 360, 240];
// The longest packed parameter the server takes (server/youtube/hls.js), as it goes in an address.
export var MAX_PARAM = 14000;
// And the server's other limits: the unpacked JSON's length, and each stream's fragments.
export var MAX_UNPACKED = 200000;
export var MAX_REFS = 6000;
// And each stream's playlist size, counted as the server's checkTrack does: per fragment, its
// address and LINES_PER_REF more.
export var MAX_PLAYLIST = 16 * 1024 * 1024;
export var LINES_PER_REF = 80;
// A long video's fragments are joined into longer segments until it fits: each n in a row as one
// (a segment may hold several fragments). Longer segments make seeking a little slower.
export var JOINS: number[] = [1, 2, 3, 4, 6, 8];
// Player answers kept for a few minutes, so a lower quality asked for after a stall is quick.
export var PLAYER_CACHE_MS = 5 * 60 * 1000;
export var PLAYER_CACHE_MAX = 10;
// The WEB client version, for YouTube's BotGuard challenge (yt-potoken.js): from the watch page
// when fetchVisitor reads one, kept on this device.
export var WEB_VERSION_KEY = 'fvpYtWebVersion';
export var DEFAULT_WEB_VERSION = '2.20261209.09.00';
// The PO-token try after YouTube's bot check (see potRetry): its time, at most POT_BUDGET_MS, and
// never into the last POT_RESERVE_MS of INDEX_BUDGET_MS, which the stream indexes need; it isn't
// started with under POT_MIN_MS. Once it fails or doesn't help, it's off for the visit.
export var POT_BUDGET_MS = 4000;
export var POT_RESERVE_MS = 5000;
export var POT_MIN_MS = 1500;

// After YouTube's bot check: the same video asked for in three ways, each answer a line in the
// log, to tell what YouTube is refusing. The usual lookup alone, with the others answered: that
// kind of lookup, not the viewer's address. All of them: the address, or this browser. The world
// asks for this on this page and on one with a user agent that fits the lookup (youtube-native.js
// testBlock), so the two sets of lines show whether the user agent matters. Signed out, like the
// lookups. It only logs: nothing here is played.
export var BLOCK_TESTS: YtBlockTestDef[] = [
  { name: 'the usual lookup', id: CLIENT_ID, client: CLIENT },
  { name: "YouTube's embedded player", id: '56', web: 'WEB_EMBEDDED_PLAYER', embed: true },
  { name: "YouTube's website", id: '1', web: 'WEB' }
];
export var BLOCK_TEST_MS = 5000;

// The sound stream and its index: the first of `alts` (see audioChoice) whose index loads.
// A chosen track's tries stop USUAL_RESERVE_MS early, so a stalled one leaves time for the
// usual sound's (alts.usualAt): a whole try (INDEX_MIN_MS) and the moments a timed-out try takes
// to give way to it. With no other sound to fall back on, they get all of it.
export var USUAL_RESERVE_MS = 1500;

// How long one try at a stream's index may take (asking and reading it), so a slow one gives way
// to the next. All of them together keep within INDEX_BUDGET_MS of the lookup's start, as the
// world gives a lookup 15 s (youtube-native.js); a try isn't started with under INDEX_MIN_MS left.
export var INDEX_TIMEOUT_MS = 3000;
export var INDEX_BUDGET_MS = 12000;
export var INDEX_MIN_MS = 1000;
// YouTube often sends a stream's request on to another of its servers (a cache near the viewer).
// As an HTTP redirect to another host, that loses this page's origin on the way, and the answer
// can't be read here ("Failed to fetch": no Access-Control-Allow-Origin). So the index is asked
// for with alr=yes, as YouTube's own player asks for every stream: the server then names the
// next one in its answer's body instead, and that is asked here directly, at most MAX_HOPS times.
// The address kept for the playlist (f.url) stays as it was, without alr: the world's video player
// follows an HTTP redirect itself, with no origin to lose.
export var MAX_HOPS = 3;

// The video's captions, as [startMs, durMs, text] lines: an English track when there is one (one
// made by people before YouTube's automatic one), else the first made by people, else any. None
// is fine: the video plays without. Kept small, as they go over to the world in one message.
export var MAX_CUES = 4000;
export var MAX_CUE_TEXT = 300;
export var MAX_CUE_CHARS = 300000;
export var CAPTIONS_TIMEOUT_MS = 6000;
// How long a lookup whose streams are ready waits for captions still on their way.
export var CAPTIONS_GRACE_MS = 500;

export function errorText(e: unknown): string {
  if (e && (typeof e === 'object' || typeof e === 'function') && 'message' in e) {
    var m = (e as { message?: unknown }).message;
    if (m) return String(m);
  }
  return String(e);
}

export function isAbortError(e: unknown): boolean {
  return !!(
    e &&
    (typeof e === 'object' || typeof e === 'function') &&
    'name' in e &&
    (e as { name?: unknown }).name === 'AbortError'
  );
}
