// Native video player screen handoffs, YouTube native & embed tracks/captions,
// Tubi local resolver, previews, screen switching, reload, and closed captions.

import type { LyricsMode, ServerMessage, TubiResolver, VideoItem, YouTubeTrackEntry, YouTubeTracksInfo } from '../shared';
import {
  CAPTIONS_PREF_KEY,
  COUNTDOWN_SAME_MS,
  NATIVE_HARD_FAILURES,
  NATIVE_PASSING_FAILURES,
  NOTICE_MS,
  TUBI_RESTART_MS,
  TUBI_RESTARTS,
  TUBI_SCRIPT_MS,
  YOUTUBE_BOT_HELP,
  YOUTUBE_BOT_NOTICE,
  isYouTubeBotCheck
} from './constants';
import type { NativeScreenInstance, NativeScreenOptions, YouTubeResolverInstance } from './external';
import { restSpacePage } from './screen';
import type {
  CoreState,
  HandOverResult,
  TimerHandle,
  YouTubeSoundTrial,
  YouTubeStuckOptions,
  YouTubeTrackChoice
} from './types';

// --------------------------------------------------------------- screen (browser or native)
// Video and audio files play on the world's own video player (native-video.js), which plays
// links from hosts that won't let a web page load them. Only one of it and the browser plays
// at a time: the browser is kept small and blank for a while, for the next video that needs it.
export function wantsNativeScreen(core: CoreState, link: string): boolean {
  if (!link || !window.isBanter || typeof FireNativeScreen === 'undefined' || !window.MediaSources) return false;
  if (!core.inWorld()) return false;
  const media = MediaSources.detect(link);
  // A Bilibili video plays as the screen's own page (Bilibili's embed page, run by a script on
  // it: see native-video.js PageVideo), so its volume, pause and seek work. Only where the world
  // allows titles for adults (Bilibili has no ratings); elsewhere the player page says why not.
  // An Audiomack song plays the same way, in Audiomack's embed page.
  if (media && (media.type === 'bilibili' || media.type === 'audiomack')) {
    return (
      (core.allowMature === true || media.type === 'audiomack') &&
      (typeof BS.Browser === 'function' || typeof BS.BanterBrowser === 'function') &&
      !(core.browserFiles && core.browserFiles.has(link))
    );
  }
  if (!(BS.VideoPlayer || BS.BanterVideoPlayer)) return false;
  if (media && media.type === 'youtube') return core.wantsNativeYouTube(link);
  // Files come from anywhere, so only where the world's owner allows them (as in the browser).
  if (!media || media.type !== 'file' || core.allowUntrusted !== true) return false;
  // An Archive file plays in the browser where the world doesn't allow titles for adults, as
  // that's where its rating is checked (see VideoElementSource in media-players.js).
  if (media.archive && core.allowMature !== true) return false;
  // Audio files play in the browser: Unity's player on Quest doesn't play audio without video,
  // and can't play Ogg or Opus anywhere.
  const u = MediaSources.parseUrl ? MediaSources.parseUrl(media.url || link) : null;
  if (u && /\.(ogg|oga|opus|mp3|m4a|aac|wav|flac)$/i.test(u.pathname)) return false;
  // WebM that Unity can't play (it takes VP8 only on PC) plays in the browser: files named as VP9
  // or AV1 (Wikimedia's copies are), and Wikimedia's own WebM, which is almost always VP9.
  if (
    u &&
    /\.webm$/i.test(u.pathname) &&
    (/[._-](vp9|av1)[._-]/i.test(u.pathname) || /(^|\.)wikimedia\.org$/i.test(u.hostname))
  ) {
    return false;
  }
  // A file the world's player couldn't start for this viewer plays in the browser too.
  return !(core.browserFiles && core.browserFiles.has(link));
}

// The world's video player couldn't start this file (native-video.js gives up on it), so it plays
// in the browser for this viewer from now on, as the browser plays more formats (VP9, AV1...).
// A YouTube video it couldn't play goes back to YouTube's own player in the browser the same way.
// `reason`: the SDK's own words for why its player stopped, when it gave any (native-video.js sdkFailure).
export function playFileInBrowser(core: CoreState, link: string, why?: string, reason?: string): void {
  if (!link) return;
  // Why, too: Reload Screen tries the world's player again after a passing failure (see reloadScreen).
  (core.browserFiles = core.browserFiles || new Map()).set(link, why || '');
  const youtube = !!(window.MediaSources && MediaSources.youtubeId(link));
  // The world's player failing YouTube for this viewer twice in a row (refused, cut off, kept
  // stalling, not loading or not setting up; a video that plays smoothly in between starts the count again):
  // the rest of their visit's YouTube videos go straight to the browser, rather than each
  // failing first. Only until the page loads again (rejoining, or another world), or Reload
  // Screen, which give the world's player another go.
  // Cut off, or never started after loading: twice in a visit is enough even with smooth play in
  // between, as a video can play smoothly for its first minute and then be cut off.
  // Until then only the failed video stays in the browser, until the room's next video or Reload
  // Screen (see forgetNativeFailures).
  const failed = why !== undefined && NATIVE_PASSING_FAILURES.includes(why);
  if (youtube && failed) {
    core.youtubeRefusals = (core.youtubeRefusals || 0) + 1;
    if (NATIVE_HARD_FAILURES.includes(why)) core.youtubeHardFailures = (core.youtubeHardFailures || 0) + 1;
    // Lower qualities didn't help (it still went to the browser: stalling, cut off, slow to load
    // or refused at the lower one), so the next video doesn't start at one.
    core.youtubeQualityCap = null;
    if ((core.youtubeRefusals >= 2 || (core.youtubeHardFailures || 0) >= 2) && !core.youtubeNativeOff) {
      core.youtubeNativeOff = true;
      console.log("[Core] The world's video player failed YouTube twice, so YouTube plays in the browser for the rest of the visit.");
    }
  }
  const detected = window.MediaSources ? MediaSources.detect(link) : null;
  const bilibili = !!(detected && detected.type === 'bilibili');
  console.log(
    `[Core] The world's video player couldn't start ${link}${why ? ` (${why}${reason ? `: ${reason}` : ''})` : ''}, so it plays in the browser.`
  );
  if (detected && detected.type === 'audiomack') {
    core.notice("This Audiomack song didn't load. It may not be allowed in your country. Reload Screen tries it again.");
  } else if (bilibili) {
    core.notice(
      "Bilibili's player didn't load as the screen, so it plays inside the player page instead, where its volume can't be turned down."
    );
  } else if (youtube) {
    // Live streams and Shorts always go this way, so they get no notice.
    const off = core.youtubeNativeOff && failed ? ' YouTube plays in the browser for the rest of your visit.' : '';
    if (isYouTubeBotCheck(why)) core.notice(`${YOUTUBE_BOT_NOTICE} It plays in the browser instead.`);
    else if (why === 'ip mismatch') {
      core.notice(
        `YouTube refused the world's video player: your connection mixes IPv4 and IPv6 (often a VPN). It plays in the browser.${off}`
      );
    } else if (why === 'player failed') {
      core.notice(`The world's video player stopped${reason ? ` (${reason})` : ''}, so it plays in the browser.${off}`);
    } else if (why === 'cut off') {
      core.notice(`YouTube stopped sending the video to the world's video player, so it plays in the browser.${off}`);
    } else if (why === 'not loaded in time') {
      core.notice(`The world's video player didn't start this video in time, so it plays in the browser.${off}`);
    } else if (why === 'kept stalling') {
      core.notice(`The video kept stalling on the world's video player, so it plays in the browser.${off}`);
    } else if (why === 'never started') {
      core.notice(`The video didn't start on the world's video player, so it plays in the browser.${off}`);
    } else if (why !== 'live' && why !== 'shorts') {
      core.notice(`This video can't play on the world's video player, so it plays in the browser.${off}`);
    }
  } else {
    core.notice(`The world's video player can't play this file${reason ? ` (${reason})` : ''}, so it plays in the browser instead.`);
  }
  if (core.screenLink() === link) core.updateScreen();
}

// ------------------------------------------------------------- YouTube on the world's player
// YouTube links play on the world's video player too (youtube-native.js), where the client has
// a BS Browser to look them up with. The `youtube-native` setting turns it on or off: on by
// default in snippets, off by default on the old script tag.
export function wantsNativeYouTube(core: CoreState, link: string): boolean {
  if (String(core.params['youtube-native']).toLowerCase() !== 'true') return false;
  if (typeof FireYouTubeResolver === 'undefined' || !MediaSources.youtubeId(link)) return false;
  // A Shorts link is a vertical video, which the world's player won't take: straight to the browser.
  const u = MediaSources.parseUrl ? MediaSources.parseUrl(link) : null;
  if (u && /^\/shorts\//i.test(u.pathname)) return false;
  if (typeof BS.Browser !== 'function' && typeof BS.BanterBrowser !== 'function') return false;
  // The lookup page never started here (see youtube-native.js): YouTube's own player for the visit.
  if (core.ytResolver && core.ytResolver.failed && !core.ytResolver.isReady) return false;
  if (core.youtubeNativeOff) return false; // see playFileInBrowser
  // Once it couldn't play for this viewer, it stays on YouTube's own player for them.
  return !(core.browserFiles && core.browserFiles.has(link));
}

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

// The world's video player made again for the same link (a new quality), where the world is.
// A viewer who skipped away from the room (Auto Sync off) keeps that offset: the new one goes to
// the room's time plus it, not to the room's time.
// The default video and a viewer's preview (neither follows the room) go on from where they are.
// `audioOnce`: the sound the new screen's lookup asks for instead of the viewer's choice (see
// native-video.js retryEarlierSound); it goes with that screen. Left out, one the old screen had
// and hadn't played yet goes on to the new one (see handOver); null drops it (a new choice).
// `observed`: from where it was last seen playing, not a time worked out through a stall since.
export function rebuildNativeScreen(core: CoreState, audioOnce?: string | null, observed?: boolean): void {
  if (!core.nativeScreen || !core.screenReady) return;
  const old = core.nativeScreen;
  const link = old.link;
  const p = core.player;
  let offset: number | null = null;
  // An offset carried to it that it hasn't gone to yet (its first sync with the room, or the
  // viewer's own skip, see native-video.js offsetSynced): it still stands, loaded or not.
  if (!old.isDefault && Number.isFinite(old.localOffset) && (!old.prepared || !old.offsetSynced)) {
    offset = old.localOffset as number;
  } else if (old.autoSync === false && old.prepared && p && (p.paused || Number.isFinite(Number(p.lastStartTime)))) {
    // Paused, the room is at its currentTime; playing, at the time since its start.
    // `observed` (the earlier sound's one more go): where it was last seen, not through a stall.
    offset =
      (observed ? old.localTimeAt(false) : old.localTime()) -
      (p.paused ? Number(p.currentTime) : Date.now() / 1000 - Number(p.lastStartTime));
    if (!Number.isFinite(offset)) offset = null;
  }
  // The default video or a viewer's preview: where it is, as neither has a room time to go to.
  let start = old.defaultStart;
  let localStart: number | null = null;
  if (old.prepared && (old.isDefault || old.isPreview())) {
    const t = Number(observed ? old.localTimeAt(false) : old.localTime());
    if (Number.isFinite(t) && t >= 0) {
      if (old.isDefault) start = t;
      else localStart = t;
    }
  } else if (!old.prepared && !old.isDefault && old.isPreview() && old.startPending) {
    // Made again before it had loaded: the place it was to go on from still stands.
    localStart = old.localStart ?? null;
  }
  // Captions on their way, and the earlier sound's one more go (see handOver).
  const carried = core.handOver(old, link);
  old.destroy();
  // The default video stays the default video (unsynced: see updateScreen).
  const opts: NativeScreenOptions = old.isDefault
    ? { isDefault: true, start }
    : localStart != null
      ? { localStart }
      : {};
  if (audioOnce === undefined) audioOnce = carried.audioOnce;
  if (typeof audioOnce === 'string') opts.audioOnce = audioOnce;
  core.nativeScreen = new FireNativeScreen!(core, link, opts);
  if (offset != null && !old.isDefault) core.nativeScreen.localOffset = offset;
  core.audioBusyUntil = Date.now() + 20000;
  core.syncSecondScreens();
}

// Twitch won't start until someone clicks its player, and the space-page screen can't be clicked
// (it's a picture of a page nobody can reach), so Twitch gets a BS Browser screen, as on clients
// without the space page. YouTube does too for the rest of the visit once it didn't start there
// (see Commands.NEEDS_CLICK): it may be asking to confirm the viewer isn't a bot.
export function needsClickableScreen(core: CoreState, link: string): boolean {
  const media = link && window.MediaSources ? MediaSources.detect(link) : null;
  if (media && media.type === 'youtube' && core.youtubeNeedsClick) return true;
  return !!media && (media.type === 'twitch' || media.type === 'twitchclip');
}

export function currentLink(core: CoreState): string {
  if (core.previewVideo && core.previewVideo.link) return core.previewVideo.link;
  const p = core.player;
  const track =
    p && Array.isArray(p.playlist) && p.playlist.length && p.currentTrack !== undefined
      ? p.playlist[p.currentTrack]
      : null;
  return track && track.link ? track.link : '';
}

// The snippet's default video (`youtube`), as a link, while the room's playlist is empty and no
// preview plays: the browser page plays it then, and so can the world's video player (see
// updateScreen). '' otherwise, and before the room's state has come.
export function defaultLink(core: CoreState): string {
  const p = core.player;
  if (core.previewVideo || !p || !Array.isArray(p.playlist) || p.playlist.length) return '';
  let raw = '';
  let id = '';
  try {
    raw = decodeURIComponent(String(core.params.youtube || '')).trim();
    id = core.getId(raw) || '';
  } catch (e) {
    id = '';
  }
  if (!id) return '';
  // A Shorts link stays one, so it plays in the browser as Shorts do (see wantsNativeYouTube).
  const u = window.MediaSources && MediaSources.parseUrl ? MediaSources.parseUrl(raw) : null;
  return u && /^\/shorts\//i.test(u.pathname)
    ? `https://www.youtube.com/shorts/${id}`
    : `https://www.youtube.com/watch?v=${id}`;
}

// The browser page asks the server to load the snippet's playlist into an empty room as it
// starts (player.js playPlaylist). With the default video on the world's video player there is
// no browser page, so the space page asks instead, under the same rules: the server takes it
// only from the host, into an empty room, and never in karaoke, where an empty room is the
// normal idle state (nobody singing), so it isn't asked then.
export function askDefaultPlaylist(core: CoreState): void {
  if (core.isKaraoke || !core.params.playlist) return;
  core.sendMessage({ path: Commands.FROM_PLAYLIST, data: { id: core.params.playlist, fromPlayer: true } });
}

// What the screen shows: the room's track (or a preview), else the default video.
export function screenLink(core: CoreState): string {
  return core.currentLink() || core.defaultLink();
}

// Plays `video` on this viewer's screen only (karaoke song preview), or goes back to the room's
// track when stopped.
export function startPreview(core: CoreState, video: VideoItem | null | undefined): void {
  if (core.blocked || !video || !video.link) return;
  const hadBrowser = core.browser;
  const sameNative = core.nativeScreen && core.nativeScreen.link === video.link;
  core.previewVideo = video;
  core.previewResume = null; // a new preview starts from its own start, not where an earlier one was
  core.updateScreen();
  if (!core.nativeScreen && core.browser && core.browser === hadBrowser) {
    Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data: video })).catch(() => {});
  } else if (sameNative && core.nativeScreen) {
    core.nativeScreen.previewed = true;
    // Out of the room's countdown: a preview plays at once with its sound, and isn't taken back
    // to the start by the countdown's warming (see native-video.js warmUp).
    core.nativeScreen.clearHold();
    core.nativeScreen.wantPaused = false;
    core.nativeScreen.seek(0);
    core.nativeScreen.applyPaused();
  }
}

export function stopPreview(core: CoreState): void {
  if (!core.previewVideo) return;
  const hadBrowser = core.browser;
  // The world's video player failing a preview in passing (slow to load, say) doesn't keep the
  // song in the browser when it's sung later: it gets the world's player again then.
  const link = core.previewVideo.link;
  if (link && core.browserFiles && NATIVE_PASSING_FAILURES.includes(core.browserFiles.get(link) || '')) {
    core.browserFiles.delete(link);
  }
  core.previewVideo = null;
  core.previewResume = null;
  core.updateScreen();
  if (!core.nativeScreen && core.browser && core.browser === hadBrowser) {
    Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data: null })).catch(() => {});
  } else if (core.nativeScreen) {
    core.nativeScreen.resync();
  }
}

// Puts up whichever screen the current track needs. `json` is the message that changed things.
export function updateScreen(core: CoreState, json?: ServerMessage): void {
  if (!core.screenReady) return;
  // The default video while the playlist is empty: it plays for this viewer alone (see
  // native-video.js isDefault), so it's a different screen from the same video as the room's track.
  const room = core.currentLink();
  const isDefault = !room && !!core.defaultLink();
  const link = room || core.defaultLink();
  const path = json && json.path;
  // The next video tries the world's player first again. Not a preview, nor the same video after one.
  if (!core.previewVideo && link !== core.lastRoomLink) {
    core.lastRoomLink = link;
    core.forgetNativeFailures();
  }
  // Captions carried for another video's screen aren't for this one: dropped, so coming back to
  // that video later doesn't ask for them again.
  if (core.ytCapsCarry && (!window.MediaSources || core.ytCapsCarry.id !== MediaSources.youtubeId(link || ''))) {
    core.ytCapsCarry = null;
  }
  // So are those handed to the browser for another video and not yet shown there.
  if (core.embedCapsIntent && (!window.MediaSources || core.embedCapsIntent.id !== MediaSources.youtubeId(link || ''))) {
    core.embedCapsIntent = null;
  }
  if (core.wantsNativeScreen(link)) {
    const same = core.nativeScreen && core.nativeScreen.link === link && !!core.nativeScreen.isDefault === isDefault;
    // Back on the room's track from a preview of it, or counting down to a start again after it
    // has played: made anew, as Unity's player on Quest plays the sound over a black picture
    // when it's taken back to its start and held there (see native-video.js hasPlayed).
    const countingDown = (Number(core.countdownUntil) || 0) > performance.now();
    // Once per countdown (its end time is its identity): another message during the same one (a
    // seek, or the room's state again after a reconnect) leaves the screen made for it alone,
    // even after that screen has played. The end time is worked out on this device's clock from
    // each message, a little differently each time, so one within COUNTDOWN_SAME_MS is the same
    // countdown: a reconnect just before the end had made the screen all over again.
    const countdown = countingDown ? Number(core.countdownUntil) : null;
    const sameCountdown =
      countdown !== null &&
      Number.isFinite(core.nativeScreen && core.nativeScreen.countdownFor) &&
      Math.abs((core.nativeScreen!.countdownFor as number) - countdown) < COUNTDOWN_SAME_MS;
    const fresh =
      same &&
      !core.previewVideo &&
      (core.nativeScreen!.previewed || (countingDown && !sameCountdown && core.nativeScreen!.hasPlayed()));
    if (same && !fresh) {
      // The same file again (a restart, a one-song playlist), or the host moved it.
      if (path === Commands.TRACK_CHANGED || path === Commands.HOST_SEEK || path === Commands.READY_START) {
        core.nativeScreen!.resync(path === Commands.TRACK_CHANGED);
      }
      return;
    }
    if (fresh) console.log("[Core] The world's video player starts this track again from scratch.");
    core.removeBrowser(true);
    restSpacePage(core);
    // Started again (a fresh countdown), or the same video in another role (the default video
    // queued by the room): what's still on its way goes on to the new screen (see handOver).
    const carried = core.nativeScreen ? core.handOver(core.nativeScreen, link) : {};
    const audioOnce = carried.audioOnce;
    if (core.nativeScreen) core.nativeScreen.destroy();
    // With the link and the message that brought it, as a run of these (the track changing many
    // times in a row) makes and drops the player each time.
    console.log(
      `[Core] This ${isDefault ? 'default video' : 'track'} plays on the world's video player, so it takes the browser's place: ${link}${path ? ` (${path})` : ''}.`
    );
    // The world's player again: captions handed to the browser for this video and not yet shown
    // there are asked for on it (carried, see native-video.js), and kept only once they load.
    const intent = core.embedCapsIntent;
    if (intent && window.MediaSources && intent.id === MediaSources.youtubeId(link)) {
      core.ytCapsCarry = { id: intent.id, trackId: intent.trackId };
    }
    core.embedCapsIntent = null;
    core.nativeScreen = new FireNativeScreen!(
      core,
      link,
      Object.assign(
        isDefault ? { isDefault: true, start: core.params.start } : {},
        audioOnce != null ? { audioOnce } : {}
      )
    );
    if (isDefault) core.askDefaultPlaylist();
    core.nativeScreen.countdownFor = countdown;
    core.audioBusyUntil = Date.now() + 20000; // its speakers appear as it starts (see applyAudio)
    core.syncSecondScreens();
    return;
  }
  if (core.nativeScreen) {
    console.log('[Core] Back to the browser screen.');
    // The default video plays for this viewer alone, so the browser page can't take the room's
    // time: it goes on from where the world's video player stopped (cut off, kept stalling),
    // not from the snippet's start (see browserUrl).
    const old = core.nativeScreen;
    core.defaultResume = null;
    core.previewResume = null;
    // Captions chosen and still on their way, for the same video: carried (handOver), then asked
    // of the browser's player below.
    core.handOver(old, link);
    const preview = !old.isDefault && !isDefault && old.link === link && !!(core.previewVideo && core.previewVideo.link === link);
    if ((old.isDefault && isDefault && old.link === link) || preview) {
      // Not yet playing (made again for another sound, say): where it was to start.
      const unity = Number(old.vp && old.vp.time);
      const t = !old.prepared
        ? preview
          ? old.localStart
          : old.defaultStart
        : Number.isFinite(unity) && unity > 0
          ? unity
          : Number(old.localTimeAt(false));
      if (Number.isFinite(t) && (t as number) >= 0) {
        // A karaoke preview the same way, once: the page's preview starts there (see createBrowser).
        if (preview) core.previewResume = { link, start: Math.floor(t as number) };
        else core.defaultResume = { link, start: Math.floor(t as number) };
        console.log(`[Core] The ${preview ? 'preview' : 'default video'} goes on in the browser from ${Math.floor(t as number)}s.`);
      }
    }
    core.nativeScreen.destroy();
    core.nativeScreen = null;
  }
  // Captions carried for this video (from a native screen just gone, or Reload Screen's): asked
  // of the browser's player, and kept as the choice only once it shows them (see
  // embedCaptionTracks), so the last choice that worked stays till then.
  const capsCarry = core.ytCapsCarry;
  if (capsCarry && window.MediaSources && capsCarry.id === MediaSources.youtubeId(link || '')) {
    core.embedCapsIntent = { id: capsCarry.id, trackId: capsCarry.trackId };
    core.ytCapsCarry = null;
  }
  // The space page when this player has it, unless the track needs clicking.
  // Nor when 2D sound or an audio position is needed: the space page's speakers aren't the world's, so the page can't set them.
  const surface =
    core.spaceSurface && !core.needsClickableScreen(link) && !core.wantsRealAudio() ? core.spaceSurface : null;
  if (core.browser && (core.browser.surface || null) !== surface) {
    console.log(
      surface
        ? '[Core] Back to the space-page screen.'
        : core.wantsRealAudio()
          ? "[Core] 2D sound or an audio position needs a browser's speakers, so the screen is a browser."
          : '[Core] This needs clicking, so the screen is a browser for now.'
    );
    core.removeBrowser(true);
  }
  if (!surface) restSpacePage(core);
  if (!core.browser) core.createBrowser(core.browserUrl(), surface);
}

// Captions chosen on `old` (a native screen being made again) and still on their way: asked for
// again on the next screen once it has its tracks (see native-video.js), as the old screen's
// answer is ignored. One not yet taken by a screen made before is kept for the next.
export function carryCaptions(core: CoreState, old: NativeScreenInstance): void {
  const carried = core.ytCapsCarry && core.ytCapsCarry.id === old.youtubeId ? core.ytCapsCarry : null;
  core.ytCapsCarry =
    old.capsPending && old.capsPendingTrack && old.youtubeId
      ? { id: old.youtubeId, trackId: old.capsPendingTrack }
      : carried;
}

// What a native screen being replaced passes on to the next screen for the same YouTube video
// (made again for a quality or a sound, started again, in another role, reloaded, or the
// browser): captions chosen and still on their way (ytCapsCarry, see carryCaptions), and the
// earlier sound's one more go while it hasn't played ({ audioOnce }). For another video, nothing.
export function handOver(core: CoreState, old: NativeScreenInstance | null | undefined, link: string): HandOverResult {
  const id = old && old.youtubeId;
  if (!id || !window.MediaSources || MediaSources.youtubeId(link || '') !== id) return {};
  core.carryCaptions(old);
  return { audioOnce: !old.playedOnce && typeof old.audioOnce === 'string' ? old.audioOnce : undefined };
}

// Builds this viewer's screen again from scratch, for when the video froze or didn't load for
// them: only their own screen, so nobody else's playback is touched. The new page starts at the
// host's current time, as for someone joining late.
export function reloadScreen(core: CoreState): void {
  if (core.blocked || !core.screenReady) return;
  const now = Date.now();
  if (core.lastScreenReload && now - core.lastScreenReload < 3000) return; // a double click
  core.lastScreenReload = now;
  console.log("[Core] Reloading this viewer's screen.");
  // A link that went to the browser only because it was slow or its setup failed gets the
  // world's player again; one it can't play (a Short, a live stream, a format) stays in the browser.
  const link = core.screenLink();
  core.nativeAnotherGo(link);
  // What's still on its way goes on to the reloaded screen (see handOver).
  const old = core.nativeScreen;
  const carried = old ? core.handOver(old, link) : {};
  if (old) {
    old.destroy();
    core.nativeScreen = null;
  }
  core.removeBrowser();
  core.updateScreen();
  // Before its lookup starts (create waits for its object first).
  const s = core.nativeScreen;
  if (
    typeof carried.audioOnce === 'string' &&
    s &&
    s !== old &&
    old &&
    s.youtubeId === old.youtubeId &&
    s.audioOnce == null
  ) {
    s.audioOnce = carried.audioOnce;
  }
  core.showToast('Reloading the video for you');
}

// A YouTube video's sound and captions on the world's video player, as this viewer chose them in
// the playlist panel (Audio track, Subtitles): for the visit, each video its own. None is the
// video's original sound and the captions the lookup picks (English when there are some).
export function youtubeTrackChoice(core: CoreState, id: string): YouTubeTrackChoice {
  return Object.assign({}, core.ytTrackChoices && core.ytTrackChoices.get(id));
}

// The sound and caption tracks of the YouTube video on this viewer's screen, to choose from:
// { audioTracks, audio, captionTracks, caption } (see native-video.js), or null.
// On YouTube's own player in the screen's browser, its caption languages (Commands.CAPTION_TRACKS)
// with no audio tracks, as its API can't change them; embed: true.
export function youtubeTracks(core: CoreState): YouTubeTracksInfo | null {
  const s = core.nativeScreen;
  if (s) return !s.destroyed && s.youtubeId && s.tracks ? s.tracks : null;
  const e = core.embedCaptions;
  // Only the current page's report: a page made again (Reload Screen) reports afresh.
  if (
    !e ||
    !core.browser ||
    e.browser !== core.browser ||
    !window.MediaSources ||
    e.videoId !== MediaSources.youtubeId(core.screenLink() || '')
  ) {
    return null;
  }
  // translated: the page shows (or has shown) YouTube's English translation of the track; while
  // it shows it, `caption` is '', the default, as the panel offers it beside the track itself.
  return {
    audioTracks: [],
    audio: '',
    captionTracks: e.tracks,
    caption: e.translated ? '' : e.current || null,
    translated: !!e.canTranslate,
    embed: true
  };
}

// The world's player has the video's captions to ask for again: they didn't come, and none are
// on their way (Subtitles then offers to try again, see setYouTubeCaptions).
export function youtubeCaptionsMissing(core: CoreState): boolean {
  const s = core.nativeScreen;
  return !!(s && !s.destroyed && s.tracks && s.capsReady === false && !s.capsPending);
}

// The screen page's caption languages for its YouTube video: kept for the panel, and this
// viewer's earlier choice for that video sent back if the page isn't showing it (a new page).
export function embedCaptionTracks(core: CoreState, data: Record<string, unknown> | null | undefined): void {
  const videoId = String((data && data.videoId) || '');
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return;
  const rawTracks = data && Array.isArray(data.tracks) ? data.tracks : [];
  const tracks: YouTubeTrackEntry[] = rawTracks
    .filter((t): t is { id: string; name?: unknown } => Boolean(t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string' && (t as { id: string }).id))
    .slice(0, 60)
    .map(t => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80) }));
  // canTranslate: the page has shown the translation for this video (at any time in the visit),
  // so it stays a choice after the viewer picks the track itself, or comes back to the video.
  const translated = !!(data && data.translated === true);
  if (!core.ytTranslated) core.ytTranslated = new Set();
  if (translated) {
    core.ytTranslated.delete(videoId);
    core.ytTranslated.add(videoId);
    while (core.ytTranslated.size > 50) {
      const oldest = core.ytTranslated.values().next().value;
      if (oldest !== undefined) core.ytTranslated.delete(oldest);
    }
  }
  // current: what the page says it shows (the panel shows that); this viewer's choice is asked
  // for apart from it.
  core.embedCaptions = {
    videoId,
    tracks,
    current: String((data && data.current) || ''),
    translated,
    canTranslate: core.ytTranslated.has(videoId),
    browser: core.browser ?? null
  };
  // Captions chosen on the world's player and on their way when it went to the browser: asked for
  // here, and kept as the choice once shown; dropped if this page doesn't have them.
  let intent = core.embedCapsIntent || null;
  if (intent && (intent.id !== videoId || !tracks.some(t => t.id === intent!.trackId))) {
    intent = core.embedCapsIntent = null;
  }
  // A choice is a string: '' is YouTube's English translation, chosen; none (undefined) asks nothing.
  const want = intent ? intent.trackId : core.youtubeTrackChoice(videoId).caps;
  const chose = typeof want === 'string';
  // Shown in YouTube's English translation, the track isn't what this viewer chose (the original);
  // the translation chosen shows when the page says it's translated.
  const shows = chose && (want === '' ? translated : want === core.embedCaptions.current && !translated);
  if (intent && shows) {
    core.embedCapsIntent = null;
    core.chooseYouTubeTrack(videoId, 'caps', want);
  }
  const asked = core.embedCapsAsked;
  if (shows || !asked || asked.videoId !== videoId || asked.id !== want) core.embedCapsAsked = null;
  // Asked again at most twice for one choice, so a page that won't take it isn't asked forever.
  // Not while captions are off: choosing captions turns them on, and the page shows the choice then.
  const has = want === '' ? core.embedCaptions.canTranslate : tracks.some(t => t.id === want);
  if (chose && !shows && core.captions !== false && has && !(core.embedCapsAsked && core.embedCapsAsked.n >= 2)) {
    // Counted as asked once sent: one that couldn't be sent isn't an attempt.
    const prev = core.embedCapsAsked;
    const next = (core.embedCapsAsked = { videoId, id: want, n: (prev ? prev.n : 0) + 1 });
    Promise.resolve(core.sendBrowserMessage({ path: Commands.CAPTION_TRACK, data: { videoId, id: want } }, true)).catch(() => {
      if (core.embedCapsAsked === next) core.embedCapsAsked = prev;
    });
  }
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

export function chooseYouTubeTrack(core: CoreState, id: string, kind: 'audio' | 'caps', trackId: string): void {
  // A newer caption choice: one handed to the browser earlier isn't asked for any more.
  if (kind === 'caps' && core.embedCapsIntent && core.embedCapsIntent.id === id) core.embedCapsIntent = null;
  if (!core.ytTrackChoices) core.ytTrackChoices = new Map();
  const c: YouTubeTrackChoice = Object.assign({}, core.ytTrackChoices.get(id), { [kind]: String(trackId || '') });
  core.ytTrackChoices.delete(id);
  core.ytTrackChoices.set(id, c);
  while (core.ytTrackChoices.size > 50) {
    const oldest = core.ytTrackChoices.keys().next().value;
    if (oldest !== undefined) core.ytTrackChoices.delete(oldest);
  }
}

// Another sound for this viewer: their screen is made again with it, at the room's time (as
// Reload Screen does, but without asking YouTube afresh: the lookup page still has the video).
export function setYouTubeAudio(core: CoreState, trackId: string): void {
  if (core.blocked || !core.screenReady) return;
  const tracks = core.youtubeTracks();
  const s = core.nativeScreen;
  if (!tracks || !s || !tracks.audioTracks.some(t => t.id === trackId) || tracks.audio === trackId) return;
  const id = s.youtubeId!;
  // The sound that played, kept until this one plays (youtubeSoundSettled): each video its own,
  // for the screen that looks it up with this one (see native-video.js).
  if (!core.ytSoundTrials) core.ytSoundTrials = new Map();
  const earlier = core.ytSoundTrials.get(id);
  // was: the viewer's kept choice, theirs again if this one fails; playing: the sound that played
  // then, which the world's player's one more go uses (it may not be `was`, if that didn't load).
  // Not the sound this screen's lookup gave if it hasn't played yet: the last one seen playing
  // (native-video.js), else the viewer's kept choice.
  const proven = core.ytAudioPlayed && core.ytAudioPlayed.get(id);
  const was = earlier ? earlier.was : core.youtubeTrackChoice(id).audio || '';
  core.ytSoundTrials.set(id, { was, playing: earlier ? earlier.playing : proven != null ? proven || '' : was });
  while (core.ytSoundTrials.size > 50) {
    const oldest = core.ytSoundTrials.keys().next().value;
    if (oldest !== undefined) core.ytSoundTrials.delete(oldest);
  }
  core.chooseYouTubeTrack(id, 'audio', trackId);
  const t = tracks.audioTracks.find(x => x.id === trackId)!;
  console.log(`[Core] ${id}: this viewer's sound is now "${t.name}", so their screen is made again.`);
  // Made again as for a new quality: a viewer away from the room's time (Auto Sync off) keeps
  // their offset, the rest go to the room's time.
  core.rebuildNativeScreen(null); // not the earlier sound's one more go: this choice
  core.showToast('Changing the sound for you');
}

// The world's player played (ok) or gave up on (to the browser) a YouTube video: a sound this
// viewer just chose for it is kept if it played, else the one that played before is theirs
// again, so Reload Screen tries that and not the sound that stalled.
export function youtubeSoundTrial(core: CoreState, id: string): YouTubeSoundTrial | null {
  return (core.ytSoundTrials && core.ytSoundTrials.get(id)) || null;
}

export function youtubeSoundSettled(
  core: CoreState,
  id: string,
  ok: boolean,
  trial: YouTubeSoundTrial | null | undefined
): void {
  if (!trial || !core.ytSoundTrials || core.ytSoundTrials.get(id) !== trial) return; // not this screen's
  core.ytSoundTrials.delete(id);
  if (ok) return;
  core.chooseYouTubeTrack(id, 'audio', trial.was);
  core.showToast("That sound didn't play here, so yours is back as it was");
}

// Other captions for this viewer: just the captions are asked for, and the video plays on.
// Choosing some turns captions on.
// `retry`: Subtitles' Try loading the captions again, which isn't a choice: the captions come,
// but this viewer's choice (or none) stays as it was.
// `carried`: a choice carried to a screen made again, which leaves CC as the viewer has it.
export function setYouTubeCaptions(core: CoreState, trackId: string, retry?: boolean, carried?: boolean): void {
  if (core.blocked) return;
  // A newer choice: one carried from a screen made again is no longer wanted.
  if (!retry && core.ytCapsCarry) core.ytCapsCarry = null;
  const tracks = core.youtubeTracks();
  // '' on YouTube's own player: back to its default, the English translation.
  const toDefault = trackId === '' && !!(tracks && tracks.embed && tracks.translated);
  if (!tracks || (!toDefault && !tracks.captionTracks.some(t => t.id === trackId))) return;
  if (tracks.embed) {
    // YouTube's own player, in the screen's browser: the page switches its captions.
    const videoId = core.embedCaptions!.videoId;
    core.embedCapsIntent = null; // a newer choice
    core.chooseYouTubeTrack(videoId, 'caps', trackId);
    if (core.captions === false) core.setCaptions(true);
    const prev = core.embedCapsAsked;
    const next = (core.embedCapsAsked = { videoId, id: trackId, n: 1 }); // the page's answer shows what it took
    Promise.resolve(core.sendBrowserMessage({ path: Commands.CAPTION_TRACK, data: { videoId, id: trackId } }, true)).catch(() => {
      if (core.embedCapsAsked === next) core.embedCapsAsked = prev;
    }); // not sent: not an attempt
    console.log(`[Core] ${videoId}: this viewer's captions are now ${trackId} (YouTube's own player).`);
    return;
  }
  const s = core.nativeScreen!;
  const id = s.youtubeId!;
  if (core.captions === false && !carried) core.setCaptions(true);
  // The same track again is nothing to do once its captions have come (or are on their way);
  // if they didn't come, it asks for them again.
  if (tracks.caption === trackId && (s.capsReady !== false || s.capsPending)) {
    // Already here: a choice all the same (over an older one kept), but not a retry. On its way
    // (a retry, say): marked as chosen, so its answer keeps it.
    if (!retry && !s.capsPending) core.chooseYouTubeTrack(id, 'caps', trackId);
    else if (!retry) s.capsPendingTrack = trackId;
    return;
  }
  if (!core.ytResolver) return;
  // Kept as this viewer's choice (which a rebuilt screen asks for) only once these have come.
  // The captions on screen now (not one asked for that hasn't come): restored if these fail.
  if (s.capsShown === undefined) s.capsShown = tracks.caption;
  const before = s.capsShown;
  tracks.caption = trackId; // shown as chosen while they come
  // The first lookup's late captions (capsLate) aren't these: held aside, for if these fail.
  if (s.lookupN != null) {
    s.capsHeldN = s.lookupN;
    s.capsHeldCues = null;
  }
  s.lookupN = null;
  const req = (s.capsReq = (s.capsReq || 0) + 1); // only the latest change is applied
  s.capsPending = true;
  s.capsPendingTrack = retry ? null : trackId; // a choice, carried to a screen made meanwhile
  core.ytResolver.captions(id, trackId).then(r => {
    if (core.nativeScreen !== s || s.destroyed || s.capsReq !== req) return;
    const chosen = s.capsPendingTrack; // set by a choice (here, or of the same track while it came), not a retry
    s.capsPending = false;
    s.capsPendingTrack = null;
    if (!r.ok) {
      tracks.caption = before;
      // Back to the first lookup's captions: any that came meanwhile, and any still to come.
      if (s.capsHeldN != null) {
        s.lookupN = s.capsHeldN;
        if (s.capsHeldCues) {
          s.cues = s.capsHeldCues;
          s.capsReady = true;
          // A carried choice of the track these are: kept now they're shown (as in youtube-native.js lateCaptions).
          const carry = core.ytCapsCarry;
          if (carry && carry.id === id && carry.trackId === before) {
            core.ytCapsCarry = null;
            core.chooseYouTubeTrack(id, 'caps', before);
          }
        }
      }
      s.capsHeldN = s.capsHeldCues = null;
      core.showToast("Those captions didn't load");
      if (core.playlistPanel) core.playlistPanel.renderSoon();
      return;
    }
    s.cues = r.cues;
    s.capsReady = true;
    if (chosen) core.chooseYouTubeTrack(id, 'caps', chosen);
    // A carried choice of this track (a retry brought it, say): kept now, and no longer to ask for.
    const carry = core.ytCapsCarry;
    if (carry && carry.id === id && carry.trackId === trackId) {
      core.ytCapsCarry = null;
      if (!chosen) core.chooseYouTubeTrack(id, 'caps', trackId);
    }
    s.capsHeldN = s.capsHeldCues = null;
    tracks.caption = r.caption || trackId;
    s.capsShown = tracks.caption;
    console.log(`[Core] ${id}: this viewer's captions are now ${trackId} (${r.cues.length} lines).`);
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  });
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

// Closed captions are per viewer: each person's screen is their own browser. Each visit starts
// with the room's choice (the snippet's captions): a viewer's own CC choice lasts for the visit
// only. Older versions remembered it on the device, which then overrode a room that had them
// off, so that is cleared.
export function loadCaptionsPref(core: CoreState): boolean | undefined {
  try {
    localStorage.removeItem(CAPTIONS_PREF_KEY);
  } catch (e) {}
  return core.captions;
}

export function setCaptions(core: CoreState, on: boolean): void {
  if (core.blocked) return;
  core.captions = !!on; // for this visit (see loadCaptionsPref)
  Promise.resolve(core.sendBrowserMessage({ path: Commands.CAPTIONS, data: core.captions })).catch(() => {});
  core.showToast(core.captions ? 'Captions on' : 'Captions off');
}

// Whether this viewer sees lyrics (see src/lyrics/feed.ts), for this visit: by itself in karaoke
// ('auto'), on any song ('on') or never ('off').
export function setLyrics(core: CoreState, mode: LyricsMode): void {
  if (core.blocked) return;
  core.lyrics = mode;
  Promise.resolve(core.sendBrowserMessage({ path: Commands.LYRICS_MODE, data: mode }, true)).catch(() => {});
  core.showToast(mode === 'on' ? 'Lyrics on' : mode === 'off' ? 'Lyrics off' : 'Lyrics in karaoke only');
}
