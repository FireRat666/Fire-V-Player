// Which video the screen should show, and whether the world's own video player can play it.

import type { VideoItem } from '../shared';
import { NATIVE_HARD_FAILURES, NATIVE_PASSING_FAILURES, YOUTUBE_BOT_NOTICE, isYouTubeBotCheck } from './constants';
import type { CoreState } from './types';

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
  if (media && (media.type === 'bilibili' || media.type === 'audiomack' || media.type === 'amhook')) {
    return (
      (media.type !== 'bilibili' || core.allowMature === true) &&
      (typeof BS.Browser === 'function' || typeof BS.BanterBrowser === 'function') &&
      !(core.browserFiles && core.browserFiles.has(link))
    );
  }
  if (!(BS.VideoPlayer || BS.BanterVideoPlayer)) return false;
  if (media && media.type === 'youtube') {
    if (core.karaokeBackup?.link === link && core.karaokeBackup.url) return true;
    return core.wantsNativeYouTube(link);
  }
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
  // A bad mirror doesn't count as another YouTube failure or start a mirror loop.
  if (core.karaokeBackup?.link === link && core.karaokeBackup.url) {
    core.karaokeBackup.url = undefined;
    core.notice("The karaoke copy couldn't play. Returning to YouTube on your screen.");
    if (core.screenLink() === link) core.updateScreen();
    return;
  }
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
  if (detected && detected.type === 'amhook') {
    core.notice("The song page couldn't start playback. Try Reload Screen or choose another song.");
  } else if (detected && detected.type === 'audiomack') {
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

// Twitch won't start until someone clicks its player, and the space-page screen can't be clicked
// (it's a picture of a page nobody can reach), so Twitch gets a BS Browser screen, as on clients
// without the space page. YouTube does too for the rest of the visit once it didn't start there
// (see Commands.NEEDS_CLICK): it may be asking to confirm the viewer isn't a bot. So do the sites in
// core.clickSites, for the same reason, and Monochrome, whose check can ask for a box to be ticked (src/media-players/monochrome-session.ts).
export function needsClickableScreen(core: CoreState, link: string): boolean {
  const media = link && window.MediaSources ? MediaSources.detect(link) : null;
  if (media && media.type === 'youtube' && core.youtubeNeedsClick) return true;
  if (media && core.clickSites && core.clickSites[media.type]) return true;
  return !!media && (media.type === 'twitch' || media.type === 'twitchclip' || media.type === 'monochrome');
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
