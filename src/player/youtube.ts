// YouTube IFrame API bootstrap, MediaSwitch wrapper setup, YouTube state/error/quality
// handlers, and in-place YouTube player replacement when playback stalls.

import { DEFAULT_VIDEO_WAIT_MS, YT_ERROR_MEANINGS, YT_PERMANENT_ERRORS } from './constants';
import type { YTEvent, YTPlayerInstance, YTPlayerVars } from './external';
import type { PlayerState, SpaceFrame } from './types';

/**
 * Called when the YouTube IFrame API has loaded and is ready.
 * Instantiates the YT.Player and MediaSwitch wrapper.
 */
export function onYouTubeIframeAPIReady(p: PlayerState, start?: number | string): void {
  p.yt = new YT.Player('player', {
    height: window.innerHeight,
    width: window.innerWidth,
    videoId: p.core.getId(decodeURIComponent(String(p.core.params.youtube))),
    playerVars: p.youTubePlayerVars(start),
    events: {
      onStateChange: event => p.onYouTubeState(event),
      onError: event => p.onYouTubeError(event),
      onPlaybackQualityChange: event => p.onYouTubeQuality(event),
      onApiChange: async () => {},
      onReady: () => {
        p.ytReady = true;
        p.setVolume();
        p.setMute();
        p.player!.playVideo(); // Explicitly start playback.
        p.drainBrowserMessages();
        // The world sends a preview now (while the page loads there may be no way to message it yet).
        p.sendBrowserMessage({ path: Commands.SCREEN_PAGE_READY });
        p.startStallWatch();
        // The track waits for the default video to play, but YouTube can block it for some
        // viewers ("Sign in to confirm you're not a bot") without an error, so not for long.
        setTimeout(() => {
          if (p.readyToPlay) return;
          console.log("[PLAYER] The default video never played, so starting the world's track.");
          p.startPlaying();
        }, DEFAULT_VIDEO_WAIT_MS);
        // setTimeout(() => this.startPlayerOrNot(), 500);
      }
    }
  });
  // this.player takes the same calls as the YouTube player, and plays non-YouTube links itself.
  // A radio song that came before it was made is passed on once it is (see applyNowPlaying).
  const SwitchCtor = window.MediaSwitch;
  p.player = SwitchCtor
    ? new SwitchCtor(p.yt, {
        getId: link => p.core.getId(link),
        onDuration: (link, seconds) => p.reportMediaDuration(link, seconds),
        onError: (message, notice, link) => {
          // A notice (a Twitch clip that can't be turned down) plays on: a toast says so.
          // Otherwise this load won't play (copy protection, a title for adults here, a link this
          // world doesn't allow...), and the screen says why in place of "Loading..." until
          // something else is loaded (see updateLoading), so everyone watching can see it.
          // The link that failed, as MediaSwitch says: a refusal comes before playVidya has made
          // it the current video.
          const failed = p.previewVideo || p.currentVideo;
          const failedLink = link || (failed && failed.link);
          if (notice || !failedLink) p.core.showToast(message, 6000);
          else {
            p.failure = { link: failedLink, message: String(message || "This can't play here.") };
            p.updateLoading();
          }
          if (p.previewVideo) {
            p.sendBrowserMessage({ path: Commands.ERROR, data: { message, preview: true } });
          }
        },
        // Untrusted links only play if this viewer's own world allows them.
        allowUntrusted: () => p.core.allowUntrusted === true,
        // Titles for adults (Tubi's R and TV-MA, the Archive's adult films) only play if this
        // viewer's own world allows them.
        allowMature: () => p.core.allowMature === true,
        // Asks this viewer's world to click the middle of their screen, for players (Twitch) that
        // won't start on their own until someone does.
        requestClick: () => p.clickMiddle(),
        // A site's player that won't start may be asking the viewer to confirm they're not a bot:
        // nothing covers it, and the world gives it a screen that can be clicked.
        showPage: link => {
          const now = p.previewVideo || p.currentVideo;
          if (!now || now.link !== link) return;
          p.shownLink = link;
          p.updateLoading();
          p.worldLog(`[PLAYER] ${link} didn't start: asking for a screen that can be clicked.`, true);
          p.sendBrowserMessage({ path: Commands.NEEDS_CLICK, data: { link } });
        },
        // A Tubi stream looked up from this viewer's own device (see askWorldForTubiStream).
        deviceStream: link => p.askWorldForTubiStream(link)
      })
    : p.yt;
  if (p.player.setCaptions) p.player.setCaptions(p.core.captions !== false);
  if (p.nowPlaying) p.applyNowPlaying(p.nowPlaying);
}

/** The YouTube player's settings, for the first player and any that replaces it. */
export function youTubePlayerVars(p: PlayerState, start?: number | string): YTPlayerVars {
  return {
    playsinline: 1,
    autoplay: 1,
    disablekb: 1,
    controls: 0,
    modestbranding: true,
    cc_load_policy: p.core.captions === false ? 0 : 1,
    cc_lang_pref: 'en',
    iv_load_policy: 3,
    origin: window.location.origin,
    start: Number(start) || 0,
    vq: p.youTubeQuality()
  };
}

/**
 * The YouTube quality to ask for: the smallest that fills this page, whose height is the
 * screen's resolution (720 for 1280 x 720, up to 2160). Asking for more than the screen
 * shows only makes the device decode more, which a Quest in a busy world can't keep up with.
 * YouTube still drops lower by itself when the connection can't carry it.
 */
export function youTubeQuality(): string {
  const height = Math.round((window.innerHeight || 720) * (window.devicePixelRatio || 1));
  const levels: Array<[number, string]> = [
    [360, 'medium'],
    [480, 'large'],
    [720, 'hd720'],
    [1080, 'hd1080'],
    [1440, 'hd1440'],
    [2160, 'hd2160']
  ];
  // A little over a level still gets that level (900 high asks for 1080p, 740 for 720p).
  const level = levels.find(([h]) => height <= h * 1.05) || levels[levels.length - 1];
  return level[1];
}

export function onYouTubeState(p: PlayerState, event: YTEvent<number>): void {
  // A new load (the same video too): the last one's caption work stops, and this one does its
  // own once it plays (applyCaptions, made to run again).
  if (event.data === YT.PlayerState.UNSTARTED) {
    clearTimeout(p.captionsTimer);
    clearTimeout(p.captionCheckTimer);
    p.captionsApplied = null;
  }
  if (event.data === YT.PlayerState.PLAYING) {
    p.applyCaptions(); // each new video loads with the player's caption default
    p.startPlaying();
    const video = p.currentVideo;
    if (p.backupRequested) {
      const link = p.backupRequested;
      p.backupRequested = undefined;
      p.sendBrowserMessage({ path: Commands.BROWSER_YOUTUBE_STUCK, data: { link, recovered: true } });
    }
    // A video added without its length (YouTube refused the server's lookup): YouTube's player
    // knows it, and the server takes it from the screen, so the track ends (see setMediaDuration).
    if (video && !video.duration && !p.isLiveTrack(video)) {
      // Only the track's own length: the player may still be on another video (the default one).
      let length = 0;
      try {
        const data = p.yt!.getVideoData();
        if (data && data.video_id === p.core.getId(video.link)) length = p.yt!.getDuration();
      } catch (e) {}
      if (length > 0) p.reportMediaDuration(video.link, length);
    }
    // A live video the server couldn't tell was live was loaded at the room's time, deep in
    // its past: once YouTube says it's live, it goes to the live point, once per load, and
    // reports where that is when it has got there.
    if (video && !video.live && !p.previewVideo && p.liveJumped !== video.link && p.isLiveTrack(video)) {
      p.liveJumped = video.link;
      console.log('[PLAYER] This is a live video; going to its live point.');
      p.seekLiveEdge();
      clearTimeout(p.liveReportTimer);
      p.liveReportTimer = setTimeout(() => p.reportLivePosition(), 3000);
    } else {
      p.reportLivePosition();
    }
    // Held for the room's start (holdStart): it has loaded, so it waits here at 0:00, paused at
    // once rather than at the hold's next check. A live video isn't held (holdStart ends it).
    if (p.holdTimer && p.holdLoaded && !p.isLiveTrack(video) && p.hasTrackLoaded(video)) p.holdLoaded();
    // Loaded while the host has it paused: its frame is up now, so it pauses where the room is.
    if (p.pausedFrame && video && p.pausedFrame.link === video.link && p.hasTrackLoaded(video)) p.endPausedFrame(true);
  }
  // The aggressive `playVideo()` call on non-playing states has been removed.
  // The auto-sync logic is the robust way to handle unexpected pauses or buffering
  // by correcting the resulting time drift.
}

export function onYouTubeError(p: PlayerState, spaceFrame: SpaceFrame | null, event: YTEvent<number>): void {
  if (p.previewVideo) {
    const msg = "Can't play this video here (blocked on embedded players). Try another version.";
    p.core.showToast(msg, 6000);
    p.sendBrowserMessage({ path: Commands.ERROR, data: { message: msg, preview: true } });
    return;
  }
  // Until the world's track starts, an error is the default video's, not the track's.
  if (p.readyToPlay) {
    const currentVideo =
      p.currentVideo ||
      (p.playerData && p.playerData.playlist && p.playerData.currentTrack !== undefined
        ? p.playerData.playlist[p.playerData.currentTrack]
        : undefined);
    const youtube = !p.player!.isYouTube || p.player!.isYouTube();
    // A late error from the previous iframe or track must not replace a healthy song.
    if (p.core.isKaraoke && currentVideo && event.target) {
      if (p.yt && event.target !== p.yt) return;
      try {
        const failedId = event.target.getVideoData()?.video_id;
        if (failedId && failedId !== p.core.getId(currentVideo.link)) return;
      } catch { /* A refused video can have no data. */ }
    }
    // Error 150: The video owner has not made this video available in your country.
    // Error 101 is a variation of this.
    const unavailable = (event.data === 150 || event.data === 101) && youtube && !!currentVideo;
    // A video that can't play here isn't reloaded by the stall watch.
    if (YT_PERMANENT_ERRORS.includes(event.data) && currentVideo) p.unplayableLink = currentVideo.link;
    // Refused only to embedded players: the world's video player, which isn't one, may take it
    // back (core.js browserYouTubeStuck). The world says it's
    // unavailable only if it doesn't; with no world to ask, this page says so.
    const world = !!(spaceFrame || (window.O && typeof window.O.sendMessage === 'function') || window.bantermessage);
    const embed = [101, 150, 153].includes(event.data);
    const karaokeError = p.core.isKaraoke && (event.data === 5 || event.data === 100);
    if ((embed || karaokeError) && currentVideo && youtube && world) {
      if (p.core.isKaraoke) p.backupRequested = currentVideo.link;
      p.sendBrowserMessage({
        path: Commands.BROWSER_YOUTUBE_STUCK,
        data: { link: currentVideo.link, embed, unavailable, title: currentVideo.title }
      });
    } else if (unavailable && currentVideo) {
      p.core.showToast(`Video unavailable in your region: ${currentVideo.title}`);
      p.core.sendMessage({ path: Commands.VIDEO_UNAVAILABLE, data: { link: currentVideo.link } });
    }
  }
  // Where it was, for telling a video that won't play from one YouTube stopped partway.
  let at = '';
  try {
    const pl = p.player!;
    const yt = (pl && pl.yt) || p.yt || pl; // MediaSwitch has neither of the two below
    const t = pl.getCurrentTime();
    const loaded = yt.getVideoLoadedFraction && yt.getVideoLoadedFraction();
    if (Number.isFinite(t)) {
      at = ` at ${t.toFixed(1)}s${Number.isFinite(loaded) ? `, ${Math.round((loaded as number) * 100)}% loaded` : ''}`;
    }
    const q = yt.getPlaybackQuality && yt.getPlaybackQuality();
    if (q) at += `, quality ${q}`;
  } catch (e) {}
  const meaning = YT_ERROR_MEANINGS[event.data] || 'unknown';
  const id = p.currentVideo ? p.core.getId(p.currentVideo.link) : '';
  // 5 partway through: YouTube stopped sending it, which the stall watch then reloads.
  const notice =
    event.data === 5 && p.readyToPlay
      ? 'YouTube stopped sending this video (error 5). It will be loaded again. On a VPN, YouTube often does this.'
      : '';
  p.worldLog(`[PLAYER] YouTube's player gave error ${event.data} (${meaning})${id ? ` for ${id}` : ''}${at}.`, true, notice);
  // The default video failed (YouTube may want this viewer to sign in): go on to the
  // world's track anyway, or the screen would stay on the error.
  p.startPlaying();
}

/**
 * YouTube changed the quality it plays at (it picks it itself). Logged with the time, as a
 * video that goes black partway may be the browser failing on the new quality's stream.
 */
export function onYouTubeQuality(p: PlayerState, event: YTEvent<string>): void {
  let at = '';
  try {
    const t = p.player!.getCurrentTime();
    if (Number.isFinite(t)) at = ` at ${t.toFixed(1)}s`;
  } catch (e) {}
  const id = p.currentVideo ? p.core.getId(p.currentVideo.link) : '';
  console.log(`[PLAYER] YouTube now plays${id ? ` ${id}` : ''} at quality ${event.data}${at}.`);
}

/**
 * Replaces the YouTube player with a new one, as a page reload would. The old one takes
 * every call until the new one is ready, then the new one takes its place and plays the
 * world's track from where the world is.
 */
export function rebuildYouTube(p: PlayerState): void {
  const old = p.yt!;
  const oldFrame = old.getIframe && old.getIframe();
  const parent = (oldFrame && oldFrame.parentNode) || document.getElementById('stage') || document.body;
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: '100%',
    height: '100%',
    border: '0',
    visibility: 'hidden'
  });
  // destroy() puts back the element a player replaced, so each is removed after it.
  const destroy = (player: YTPlayerInstance): void => {
    let frame: HTMLIFrameElement | null = null;
    try {
      frame = player.getIframe ? player.getIframe() : null;
    } catch (e) {}
    const next = frame && frame.nextSibling;
    const parentNode = frame && frame.parentNode;
    try {
      player.destroy();
    } catch (e) {}
    const back = parentNode && (next ? next.previousSibling : parentNode.lastChild);
    if (back && back !== frame && (back as Element).tagName === 'DIV' && !back.childNodes.length) {
      (back as Element).remove();
    }
  };
  parent.insertBefore(el, oldFrame ? oldFrame.nextSibling : parent.firstChild);
  const yt = (p.pendingYt = new YT.Player(el, {
    height: window.innerHeight,
    width: window.innerWidth,
    playerVars: p.youTubePlayerVars(0),
    events: {
      onStateChange: event => {
        if (p.yt === yt) p.onYouTubeState(event);
      },
      onError: event => {
        if (p.yt === yt) p.onYouTubeError(event);
      },
      onPlaybackQualityChange: event => {
        if (p.yt === yt) p.onYouTubeQuality(event);
      },
      onReady: () => {
        if (p.pendingYt !== yt) return;
        p.pendingYt = null;
        destroy(old);
        const frame = yt.getIframe!()!;
        const left = document.getElementById('player'); // anything the old player left behind
        if (left && left !== frame) left.remove();
        frame.id = 'player';
        p.yt = yt;
        if (p.player === old) p.player = yt;
        else p.player!.yt = yt;
        // The new player has none of the old one's captions, even for the same video.
        clearTimeout(p.captionsTimer);
        p.captionsApplied = null;
        yt.setVolume(Number(p.core.params.volume));
        if (p.core.params.mute === 'true' || p.core.params.mute === true || Number(p.core.params.volume) === 0) {
          yt.mute();
        } else {
          yt.unMute();
        }
        // Another site's player may have taken over the screen meanwhile.
        if (p.player!.isYouTube && !p.player!.isYouTube()) return;
        frame.style.visibility = 'visible';
        if (p.previewVideo) {
          yt.loadVideoById(p.core.getId(p.previewVideo.link), 0);
          return;
        }
        const d = p.playerData;
        const video = p.currentVideo;
        if (!video || !d) return;
        if (d.paused) yt.cueVideoById(p.core.getId(video.link), p.startAt(video, Number(d.currentTime) || 0));
        else yt.loadVideoById(p.core.getId(video.link), p.startAt(video, p.worldTime()));
        console.log('[PLAYER] The new YouTube player is ready.');
      }
    }
  }));
  // A new player that never gets ready is dropped, and the old one kept.
  setTimeout(() => {
    if (p.pendingYt !== yt) return;
    p.pendingYt = null;
    console.log('[PLAYER] The new YouTube player never got ready, keeping the old one.');
    destroy(yt);
  }, 20000);
}

/**
 * Loads the YouTube IFrame API script tag dynamically and sets up the global callback.
 */
export function setupYoutubeScript(start?: number | string): Promise<Event> {
  // Redefine the global callback to ensure it passes the correct start time.
  // This is necessary because the YouTube API calls a global function, and we need
  // to bridge it to our instance method with the correct context.
  window.onYouTubeIframeAPIReady = () => {
    const inst = window.playerInstance as PlayerState | null | undefined;
    if (inst) {
      inst.onYouTubeIframeAPIReady(start);
    }
  };

  return new Promise(resolve => {
    const myScript = document.createElement('script');
    myScript.setAttribute('src', 'https://www.youtube.com/iframe_api');
    myScript.addEventListener('load', resolve, false);
    document.body.appendChild(myScript);
  });
}
