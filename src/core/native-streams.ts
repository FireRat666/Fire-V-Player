// YouTube and Tubi on the world's video player: finding their streams, and what to do when they fail.

import { checkKaraokeBackup } from './karaoke-backup';
import type { TubiResolver } from '../shared';
import {
  NATIVE_PASSING_FAILURES,
  NOTICE_MS,
  TUBI_RESTART_MS,
  TUBI_RESTARTS,
  TUBI_SCRIPT_MS,
  YOUTUBE_BOT_HELP,
  YOUTUBE_BOT_NOTICE,
  isYouTubeBotCheck
} from './constants';
import type { YouTubeResolverInstance } from './external';
import type { CoreState, TimerHandle, YouTubeStuckOptions } from './types';

// The hidden browser that looks YouTube videos up, made the first time one is wanted.
export function youtubeResolver(core: CoreState): YouTubeResolverInstance {
  if (!core.ytResolver) core.ytResolver = new FireYouTubeResolver!(core);
  return core.ytResolver;
}

// The hidden browser that looks Tubi up from this viewer's device (tubi-native.js), made the
// first time it's wanted: search, streams and series, with the server as the fallback. Null
// where the client has no BS Browser, or after it couldn't start.
export async function tubiResolver(core: CoreState): Promise<TubiResolver | null> {
  if (core.destroyed || !window.isBanter) return null;
  const getCtor = () => (typeof FireTubiResolver === 'undefined' ? undefined : FireTubiResolver);
  let Ctor = getCtor();
  if (!Ctor) {
    if (!core.tubiScript) {
      // Shared by lookups at the same time; one that ends without the resolver (the script
      // failed) is forgotten, so a later lookup tries again.
      const attempt = (core.tubiScript = Promise.resolve(core.setupScript(null, 'tubi-native')));
      const forget = (): void => {
        if (core.tubiScript === attempt && !getCtor()) core.tubiScript = null;
      };
      attempt.then(forget, forget);
    }
    // A script that neither loads nor fails (a stalled connection) would leave every Tubi lookup
    // waiting for good, and the server never asked: past TUBI_SCRIPT_MS this gives up.
    // The wait that timed out forgets its attempt too (if it's still the current one), so a later
    // lookup loads the script again.
    const current = core.tubiScript;
    let timer: TimerHandle | undefined;
    const late = await Promise.race([
      current.then(
        () => false,
        () => false
      ),
      new Promise<boolean>(resolve => {
        timer = setTimeout(() => resolve(true), TUBI_SCRIPT_MS);
      })
    ]);
    clearTimeout(timer);
    Ctor = getCtor();
    if (late && core.tubiScript === current && !Ctor) core.tubiScript = null;
    if (core.destroyed || !Ctor || !Ctor.possible()) return null;
  }
  if (!Ctor.possible()) return null;
  if (!core.tubiLookup) core.tubiLookup = new Ctor(core);
  if (core.tubiLookup.failed && !core.tubiLookup.isReady) {
    // A page that didn't start is made again, TUBI_RESTART_MS after it failed and at most
    // TUBI_RESTARTS times; until then (and after that) lookups go to the server.
    const old = core.tubiLookup;
    if ((core.tubiRestarts || 0) >= TUBI_RESTARTS || Date.now() - (old.failedAt || 0) < TUBI_RESTART_MS) return null;
    core.tubiRestarts = (core.tubiRestarts || 0) + 1;
    old.destroy();
    core.tubiLookup = new Ctor(core);
  }
  return core.tubiLookup;
}

// The player page asks for a Tubi stream looked up from this device; it falls back to the
// server's /api/stream when this says it couldn't.
export async function answerTubiStream(core: CoreState, data: { n?: unknown; link?: unknown } | null | undefined): Promise<void> {
  const n = data && data.n;
  const link = String((data && data.link) || '').slice(0, 300);
  // The page that asked: a page made since (another track, a rejoin) didn't ask, so isn't told,
  // whether in a new browser or loaded in the same one.
  const asker = core.browser;
  const navigation = asker && asker.navigation;
  let answer: Record<string, unknown> = { ok: false, reason: 'No Tubi lookup on this device.' };
  try {
    const tubi = await core.tubiResolver();
    if (tubi) {
      const found = await tubi.stream(link);
      answer = found.ok ? { ok: true, url: found.url, mature: found.mature !== false } : { ...found };
    }
  } catch (e) {
    const err = e as { message?: string } | null;
    answer = { ok: false, reason: String((err && err.message) || e) };
  }
  if (core.destroyed || !asker || asker !== core.browser || asker.removed || asker.navigation !== navigation) return;
  // The page doesn't answer this one, so nothing waits for an answer.
  Promise.resolve(
    core.sendBrowserMessage({ path: Commands.TUBI_STREAM_RESULT, data: Object.assign({ n }, answer) }, true)
  ).catch(() => {});
}

// The sharpest YouTube quality for this viewer, from the screen's resolution (the snippet's, or
// theirs from the panel): the quality nearest its width, so 1600 and up is 1080p, 1280 is 720p.
// Lower after it kept stalling for them (see dropYouTubeQuality).
export function youtubeMaxHeight(core: CoreState): number {
  const w = core.screenResolution();
  const fromWidth = w >= 1600 ? 1080 : w >= 1100 ? 720 : w >= 740 ? 480 : w >= 520 ? 360 : 240;
  return Math.min(fromWidth, core.youtubeQualityCap || Infinity);
}

// The video kept stalling on the world's player at `height`: this viewer gets the next quality
// down from now on (not below 360p), and the screen starts again at it, where the world is.
// Not after the world's player already failed a video this visit: stepping down didn't help
// then, so this one goes to the browser (see playFileInBrowser) instead of failing at each step.
export function dropYouTubeQuality(core: CoreState, height?: number): boolean {
  if ((core.youtubeRefusals || 0) >= 1) return false;
  const ladder = [1080, 720, 480, 360];
  const next = ladder.find(q => q < (Number(height) || core.youtubeMaxHeight()));
  if (!next) return false;
  core.youtubeQualityCap = next;
  console.log(`[Core] YouTube kept stalling at ${height}p, so it drops to ${next}p for this viewer.`);
  core.notice(`The video kept stalling, so it drops to ${next}p.`);
  core.rebuildNativeScreen(undefined, true); // from where it was last seen playing, not through the stall
  return true;
}

// A YouTube video played smoothly on the world's player: its failures before don't count
// towards turning it off (see playFileInBrowser), except being cut off, never starting or the
// SDK's player stopping for good.
export function youtubeNativePlayed(core: CoreState): void {
  if (core.youtubeRefusals) console.log("[Core] YouTube is playing smoothly on the world's video player again.");
  core.youtubeRefusals = 0;
}

// The room moved on to another video: links the world's player failed only in passing may try it
// again when they next come up, with YouTube asked afresh. Until then they stay in the browser.
export function forgetNativeFailures(core: CoreState): void {
  for (const [link, why] of [...(core.browserFiles || [])]) {
    if (!NATIVE_PASSING_FAILURES.includes(why)) continue;
    core.browserFiles!.delete(link);
    const ytId = window.MediaSources ? MediaSources.youtubeId(link) : null;
    if (ytId && core.ytResolver && typeof core.ytResolver.forget === 'function') core.ytResolver.forget(ytId);
  }
}

// The world's video player gets another go at `link` (Reload Screen, or YouTube refusing it to
// embedded players): a link that went to the browser only because the world's player was slow or
// failed in passing is let back, and YouTube is asked afresh, as a kept lookup's addresses may
// be what stopped it. YouTube on the world's player is on again for the visit (failing once more
// turns it off again). One the world's player can't play (a Short, a live stream,
// a format) stays in the browser.
export function nativeAnotherGo(core: CoreState, link: string): void {
  if (core.browserFiles && NATIVE_PASSING_FAILURES.includes(core.browserFiles.get(link) || '')) {
    core.browserFiles.delete(link);
  }
  if (core.youtubeNativeOff) {
    core.youtubeNativeOff = false;
    core.youtubeRefusals = 1;
    core.youtubeHardFailures = Math.min(core.youtubeHardFailures || 0, 1);
  }
  const ytId = link && window.MediaSources ? MediaSources.youtubeId(link) : null;
  if (ytId && core.ytResolver && typeof core.ytResolver.forget === 'function') core.ytResolver.forget(ytId);
  // A YouTube lookup page that never started gets another go (it's made again when wanted).
  if (core.ytResolver && core.ytResolver.failed && !core.ytResolver.isReady) {
    core.ytResolver.destroy();
    core.ytResolver = null;
  }
}

// YouTube didn't start on the space-page screen, which can't be clicked (Commands.NEEDS_CLICK):
// it gets a screen that can be for the rest of the visit.
export function youtubeGetsClickableScreen(core: CoreState): void {
  core.youtubeNeedsClick = true;
  console.log(
    "[Core] YouTube didn't start on the space-page screen, which can't be clicked, so YouTube gets a screen that can for the rest of the visit."
  );
  core.notice("YouTube didn't start. If it asks you to confirm you're not a bot, you can click the screen now.");
  core.updateScreen();
}

/** The sites whose own player can be left to the viewer (Commands.NEEDS_CLICK), by their link's type. */
export const CLICK_SITES: Record<string, string> = { soundcloud: 'SoundCloud', mixcloud: 'Mixcloud', vimeo: 'Vimeo' };

// One of those sites' players didn't start: on the space-page screen its links get a screen that
// can be clicked for the rest of the visit. Any other screen can be clicked already.
export function siteGetsClickableScreen(core: CoreState, type: string): void {
  core.notice(`${CLICK_SITES[type]} didn't start. If it asks you to confirm you're not a bot, you can click the screen now.`);
  if (!core.browser || !core.browser.surface) return;
  core.clickSites = core.clickSites || {};
  core.clickSites[type] = true;
  console.log(`[Core] ${CLICK_SITES[type]} didn't start on the space-page screen, which can't be clicked, so it gets a screen that can.`);
  core.updateScreen();
}

// The browser page says YouTube refuses `link` to embedded players (`embed`, error 101, 150 or
// 153), which the world's video player isn't: that gets it back, once per link, as the browser
// can't play it at all. A video that only got stuck in the browser stays there until the next
// video or Reload Screen. One that's
// `unavailable` (101 or 150) and that the world's player doesn't take back is reported to the
// room (VIDEO_UNAVAILABLE, which offers the host another version), as the page would without a world.
export function browserYouTubeStuck(
  core: CoreState,
  link: string,
  { embed = false, unavailable = false, title = '' }: YouTubeStuckOptions = {}
): void {
  if (!link || !(window.MediaSources && MediaSources.youtubeId(link))) return;
  const report = (): void => {
    if (!unavailable) return;
    // On the screen too: the screen's page leaves it to this, as the world's player may take it back.
    // The world's player met YouTube's bot check for it: that's the reason to give, not the region.
    const bot = isYouTubeBotCheck(core.browserFiles && core.browserFiles.get(link));
    const text = bot ? `${YOUTUBE_BOT_NOTICE} ${YOUTUBE_BOT_HELP}` : `Video unavailable in your region: ${title || link}`;
    if (bot) core.notice(text, NOTICE_MS * 2);
    else core.showToast(text);
    if (core.browser) {
      Promise.resolve(core.sendBrowserMessage({ path: Commands.SCREEN_NOTICE, data: { text } }, true)).catch(() => {});
    }
    (core.unsentUnavailable = core.unsentUnavailable || new Set()).add(link);
    core.sendUnavailable();
  };
  // The screen moved on before this came: nothing to take back, but it's still unavailable here
  // (the server ignores it if it's left the playlist). One the world's player already plays isn't.
  if (link !== core.screenLink()) return report();
  if (core.nativeScreen) return;
  if (checkKaraokeBackup(core, link, { embed, unavailable, title })) return;
  core.nativeRetried = core.nativeRetried || new Set();
  if (core.nativeRetried.has(link)) return report();
  const why = core.browserFiles && core.browserFiles.get(link);
  // YouTube refusing it to embedded players leaves the world's player as its only way to play,
  // so that gets one more go whatever stopped it there (YouTube's bot check, say), except a
  // live stream or a Short, which it never takes.
  const anotherGo = embed && why !== 'live' && why !== 'shorts';
  if (!anotherGo) return report();
  const before = { off: core.youtubeNativeOff, refusals: core.youtubeRefusals, hard: core.youtubeHardFailures };
  core.nativeAnotherGo(link);
  if (core.browserFiles) core.browserFiles.delete(link);
  // Counted only when the world's player can take it: one that still can't (YouTube on it is off
  // in this snippet, say) doesn't use up the video's one go, and the visit's fallback stays as it was.
  if (!core.wantsNativeScreen(link)) {
    core.youtubeNativeOff = before.off;
    core.youtubeRefusals = before.refusals;
    core.youtubeHardFailures = before.hard;
    if (why !== undefined) (core.browserFiles = core.browserFiles || new Map()).set(link, why);
    return report();
  }
  core.nativeRetried.add(link);
  console.log(
    `[Core] YouTube's own player isn't allowed to play ${link} in the browser, so the world's video player tries it again.`
  );
  core.notice("YouTube doesn't allow this video in the browser, so the world's video player tries it again.");
  core.updateScreen();
}

// Tells the room about videos YouTube won't play here (VIDEO_UNAVAILABLE, the host's offer of
// another version). Only once this connection is in the room (its initial-sync has come): the
// server joins it while loading the room, and drops a report that comes before it's loaded. One
// that can't go now waits for that, after a reconnect too.
export function sendUnavailable(core: CoreState): void {
  if (!core.roomJoined) return;
  for (const link of [...(core.unsentUnavailable || [])]) {
    if (!core.sendMessage({ path: Commands.VIDEO_UNAVAILABLE, data: { link } })) return;
    core.unsentUnavailable!.delete(link);
  }
}
