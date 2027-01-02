// Screen setup, Bilibili page creation, world video home lookup, startup tracing, and teardown.

import { lyricsUp, updateLyrics } from './lyrics';
import { removeSecondWords, updateSecondWords } from './second-words';
import type { BSGameObject } from '../shared';
import {
  HOME_NAME,
  OVERLAY_TICK_MS,
  PREPARE_TIMEOUT_MS,
  WEBM_PREPARE_TIMEOUT_MS,
  YOUTUBE_PREPARE_TIMEOUT_MS
} from './constants';
import { audiomackEmbed, bilibiliEmbed, PageVideo } from './page-video';
import type { NativeScreenState, TimerHandle } from './types';

/**
 * Logs a step of the track's start, while TRACE_MS lasts (from the player's making, or from a
 * countdown letting it go): seconds since the player was made, then what happened.
 */
export function trace(s: NativeScreenState, what: string): void {
  if (performance.now() > s.traceUntil) return;
  console.log(`[NativeScreen] +${((performance.now() - s.traceFrom) / 1000).toFixed(2)}s ${what}`);
}

/**
 * Instantiates the in-world GameObject, attaches Plane mesh, Material, and BanterVideoPlayer.
 */
export async function create(s: NativeScreenState): Promise<void> {
  const core = s.core;
  if (!core.inWorld()) throw new Error('No BS SDK scene.');
  if (s.bilibili ? !(BS.Browser || BS.BanterBrowser) : !(BS.VideoPlayer || BS.BanterVideoPlayer)) {
    throw new Error('No BS SDK video player or browser.');
  }
  // In the browser screen's place, under the world's video home if it has one (see HOME_NAME).
  // Made first, so its words ("Loading...") show while a YouTube video is looked up.
  // One deadline for all of the setup (a YouTube video's lookup counts too): if the SDK never
  // finishes making the screen, the browser plays it (and anything made after is let go, as
  // this screen is gone by then). Once the player exists, poll's own check takes over.
  const u = typeof MediaSources !== 'undefined' && MediaSources.parseUrl ? MediaSources.parseUrl(String(s.link)) : null;
  // A sound being tried for this video, which this screen's lookup asks for: taken now, so a
  // setup that runs out of time (toBrowser) gives it back too.
  // (Not there beside a core.js kept from an older build: then no sound is tried.)
  if (s.youtubeId && typeof core.youtubeSoundTrial === 'function') s.soundTrial = core.youtubeSoundTrial(s.youtubeId);
  const limit = s.youtubeId
    ? YOUTUBE_PREPARE_TIMEOUT_MS
    : !!u && /\.webm$/i.test(u.pathname)
      ? WEBM_PREPARE_TIMEOUT_MS
      : PREPARE_TIMEOUT_MS;
  s.setupTimer = setTimeout(() => {
    if (s.destroyed || s.vp || s.warned) return;
    s.warned = true;
    console.warn(`[NativeScreen] ${s.link} wasn't set up after ${limit / 1000}s.`);
    if (s.retryEarlierSound()) return; // a sound being tried: the one before gets a go first
    s.toBrowser(s.youtubeId ? 'not loaded in time' : 'setup failed');
  }, Math.max(0, limit - (performance.now() - s.startedAt)));
  s.checkSize();
  const t = core.screenTransform();
  const home = s.findHome();
  // "Music" in its name puts its sound on the app's Music volume slider: keep it there.
  const go = (s.go = await core.makeObject('FireVPlayer_Music_VideoScreen', {
    parent: home || undefined,
    position: t.position,
    rotation: t.rotation,
    scale: t.scale
  }));
  if (s.destroyed || s.warned) {
    core.destroyObject(go);
    if (s.go === go) s.go = null;
    return;
  }
  s.overlayTimer = setInterval(() => {
    s.updateOverlay();
    updateLyrics(s);
    // Twice as often while a song has lyrics, so a line isn't late by most of a 0.25s timing step.
    if (lyricsUp(s)) {
      setTimeout(() => {
        updateLyrics(s);
        updateSecondWords(s);
      }, OVERLAY_TICK_MS / 2);
    }
    s.updateCaptions();
    updateSecondWords(s);
    s.updateSecondScreens();
  }, OVERLAY_TICK_MS);
  s.updateOverlay();
  const toBrowser = (why?: string): void => s.toBrowser(why);
  if (s.bilibili) {
    await s.createPage(go);
    return;
  }
  // YouTube: this viewer's own streams first. Each viewer looks a video up for themselves, as
  // YouTube ties the addresses to whoever asked; the room shares only the link and the time.
  let url = s.karaokeUrl || s.link;
  if (s.youtubeId) {
    s.maxHeight = core.youtubeMaxHeight();
    // One deadline for the lookup and the loading: past it the browser plays it, and a lookup
    // that answers later is ignored.
    let late: TimerHandle | undefined;
    const left = YOUTUBE_PREPARE_TIMEOUT_MS - (performance.now() - s.startedAt);
    const found = await Promise.race([
      core.youtubeResolver().resolve(s.youtubeId, s.maxHeight, s.startedAt + YOUTUBE_PREPARE_TIMEOUT_MS, s.lookupChoice()),
      new Promise<null>(resolve => {
        late = setTimeout(() => resolve(null), Math.max(0, left));
      })
    ]);
    clearTimeout(late);
    if (s.destroyed || s.warned) return; // past the setup's deadline: gone to the browser already
    if (!found) {
      s.warned = true;
      console.warn(`[NativeScreen] ${s.link} wasn't looked up after ${YOUTUBE_PREPARE_TIMEOUT_MS / 1000}s.`);
      toBrowser('not loaded in time');
      return;
    }
    if (!found.ok) {
      // A sound being tried whose lookup failed in passing: one more go with the sound before.
      if (!found.live && !found.shorts && !found.unplayable && s.retryEarlierSound()) return;
      // Live streams, Shorts, and anything else it can't play go to YouTube's own player.
      // One that YouTube didn't answer for in time (or the lookup page didn't start) is a passing
      // failure, which Reload Screen tries again (see core.js reloadScreen).
      toBrowser(found.live ? 'live' : found.shorts ? 'shorts' : found.unplayable ? found.reason : 'not loaded in time');
      return;
    }
    s.height = found.height;
    url = found.url;
    s.m = found.m; // for asking the server what the player came over (see checkAddresses)
    // Its captions, shown over the picture while the viewer has captions on (see updateCaptions).
    s.cues = Array.isArray(found.cues) ? found.cues : [];
    s.capsReady = !found.capsLate; // false: they hadn't come (see core.setYouTubeCaptions)
    // The lookup they came from: captions that come after it (capsLate) are for this screen.
    s.lookupN = found.n;
    // Its sound and caption tracks, for this viewer to choose from in the playlist panel
    // (core.setYouTubeAudio, core.setYouTubeCaptions).
    s.tracks = {
      audioTracks: found.audioTracks || [],
      audio: found.audio || '',
      captionTracks: found.captionTracks || [],
      caption: found.caption || ''
    };
    // The sound this viewer chose is there but wouldn't load: the usual one plays instead
    // (tracks.audio says so). Their choice isn't replaced by it: one being tried goes back to
    // the one before (soundFailed), and one already kept stays, for the next lookup to try.
    // A sound being tried that isn't the one playing (even one the video no longer lists) goes back.
    const askedAudio = s.trackChoice().audio;
    if (askedAudio && askedAudio !== s.tracks.audio) {
      // One being tried: one more go with the sound that played before, unless that's what this has.
      // '' and '-' are the same unnamed stream.
      const same = (x: string | undefined, y: string | undefined): boolean =>
        (x === '-' ? '' : x || '') === (y === '-' ? '' : y || '');
      if (s.soundTrial && !same(s.soundTrial.playing, s.tracks.audio) && s.retryEarlierSound()) return;
      if (s.soundTrial) s.soundFailed();
      else {
        // A kept choice stays, for later lookups to try; the viewer is told once for it (not
        // again each time the screen is made again), even if the video no longer lists it.
        if (!core.ytSoundNoticed) core.ytSoundNoticed = new Map();
        if (core.ytSoundNoticed.get(s.youtubeId) !== askedAudio) {
          core.ytSoundNoticed.set(s.youtubeId, askedAudio);
          while (core.ytSoundNoticed.size > 50) {
            const oldest = core.ytSoundNoticed.keys().next().value;
            if (oldest !== undefined) core.ytSoundNoticed.delete(oldest);
          }
          core.showToast("That sound didn't load");
        }
      }
    }
    // Captions chosen on the screen this one replaced, still on their way then: asked for here.
    // The lookup's own captions being that track: kept as the choice once they're here (or
    // when they come, see youtube-native.js lateCaptions, the carry staying till then).
    // Carried, it leaves CC as the viewer has it.
    const carry = core.ytCapsCarry;
    if (carry && carry.id === s.youtubeId && core.nativeScreen === s) {
      if (!s.tracks.captionTracks.some(tr => tr.id === carry.trackId)) core.ytCapsCarry = null;
      else if (carry.trackId !== s.tracks.caption) core.setYouTubeCaptions(carry.trackId, false, true);
      else if (s.capsReady !== false) {
        core.ytCapsCarry = null;
        core.chooseYouTubeTrack(s.youtubeId, 'caps', carry.trackId);
      }
    }
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  const [w, h] = s.size();
  // The plane's renderer has to exist before the video player, which draws onto its material.
  await core.addComponent(go, core.bsComponent('Plane', { width: w, height: h }, 'BanterPlane', [w, h]));
  await core.addComponent(go, core.bsComponent('Material', { shaderName: 'Unlit/Diffuse' }, 'BanterMaterial', ['Unlit/Diffuse']));
  if (s.destroyed || s.warned) return;
  const settings = {
    url,
    volume: s.unityVolume(),
    loop: false,
    playOnAwake: !s.wantPaused && !s.held(),
    skipOnDrop: true,
    waitForFirstFrame: true
  };
  const vp = await core.addComponent(
    go,
    core.bsComponent('VideoPlayer', settings, 'BanterVideoPlayer', [
      settings.url,
      settings.volume,
      settings.loop,
      settings.playOnAwake,
      settings.skipOnDrop,
      settings.waitForFirstFrame
    ])
  );
  clearTimeout(s.setupTimer);
  if (s.destroyed || s.warned) return;
  s.vp = vp;
  s.applyVolume(); // a volume or mute change while it was being made had no player to go to
  s.madeAt = performance.now();
  s.trace(
    `made the player: playOnAwake ${settings.playOnAwake}, volume ${settings.volume}, held ${s.held()}, wantPaused ${s.wantPaused}`
  );
  // time only reaches the page when watched. The other read-only values (isPrepared,
  // isPlaying, duration) keep their first value unless asked for with GetProperty, which
  // poll() does (see readState).
  const P = BS.PN || BS.PropertyName;
  try {
    if (P) vp.WatchProperties([P.time]);
  } catch (e) {}
  if (!s.youtubeId) s.startedAt = performance.now();
  s.startPolling();
  console.log(`[NativeScreen] Playing ${s.link}${s.youtubeId ? ` (${s.height}p)` : ''} on the world's video player.`);
}

/**
 * A Bilibili video (or an Audiomack song, the same way): Bilibili's embed page in a BS Browser where the browser screen would be, the
 * same size (the player page's browser is gone meanwhile, so it's the only one). A script on the
 * page plays it (see PageVideo), so it syncs, pauses, seeks and takes the volume like a file on
 * the world's video player. Its picture is the browser's texture, for second screens and the
 * Video Walls. A page that doesn't load in time goes to the player page instead (core.js
 * playFileInBrowser), where Bilibili plays in a frame.
 */
export async function createPage(s: NativeScreenState, go: BSGameObject): Promise<void> {
  const core = s.core;
  const [w, h] = core.screenPageSize();
  const holder = (s.pageGo = await core.makeObject('FireVPlayer_ScreenPage', {
    parent: go,
    position: new BS.Vector3(0, 0, 0),
    rotation: new BS.Vector3(0, 0, 0),
    scale: s.pageScale(w),
    layer: LAYER_UI
  }));
  // Retired meanwhile: it went with the screen's object (see destroy).
  if (s.destroyed) {
    core.forgetObjects([holder]);
    return;
  }
  const media = s.bilibili!;
  const url = media.type === 'amhook' ? media.url! :
    media.type === 'audiomack' ? audiomackEmbed(media) : bilibiliEmbed(media);
  const mips = core.params['mip-maps'];
  const component = await core.addComponent(
    holder,
    core.bsComponent(
      'Browser',
      { url, pageWidth: w, pageHeight: h, mipMaps: mips, pixelsPerUnit: SCREEN_PIXELS_PER_M },
      'BanterBrowser',
      [url, mips, SCREEN_PIXELS_PER_M, w, h, null]
    )
  );
  if (s.destroyed) return;
  // As the browser screen's: the same volume everywhere, and core.js applyAudio places it.
  if ('rolloffMode' in component || core.modernSdk()) component.rolloffMode = 0;
  s.pageSize = [w, h];
  clearTimeout(s.setupTimer);
  if (s.destroyed || s.warned) return;
  const pageVp = new PageVideo(holder, component, s.unityVolume(), !s.wantPaused && !s.held(), s.bilibili!.type);
  pageVp.onFresh = () => {
    if (!s.destroyed) s.requestSync(true);
  };
  s.vp = pageVp;
  s.applyResolution(); // the viewer may have changed it while the page was being made
  s.startedAt = performance.now();
  s.startPolling();
  core.applyAudio(true);
  console.log(`[NativeScreen] Playing ${s.link} as the screen's own page (${media.site || (media.type === 'audiomack' ? 'Audiomack' : 'Bilibili')}'s player).`);
}

/**
 * The scene's "Fire-V-Player World Video" object (see HOME_NAME), or null. The page knows every
 * object with a BS component; the home has a BS Object Id for that.
 */
export function findHome(s: NativeScreenState): BSGameObject | null {
  try {
    const scene = s.core.banterScene();
    const home = Object.values((scene && scene.objects) || {}).find(
      go => go && String(go.name || '').trim().toLowerCase() === HOME_NAME
    );
    if (home) console.log("[NativeScreen] Playing under the world's video home, so the world can share the picture.");
    return home || null;
  } catch (e) {
    return null;
  }
}

/** Destroys screen timers, removes Unity GameObject, and frees resources. */
export function destroy(s: NativeScreenState): void {
  s.destroyed = true;
  clearInterval(s.pollTimer);
  clearInterval(s.syncTimer);
  clearTimeout(s.resumeSyncTimer);
  clearTimeout(s.countdownTimer);
  clearTimeout(s.settleTimer);
  clearTimeout(s.readyTimer);
  clearInterval(s.overlayTimer);
  if (s.lyricsFeed) s.lyricsFeed.stop();
  clearTimeout(s.startTimer === null ? undefined : s.startTimer);
  clearTimeout(s.rewindTimer);
  clearTimeout(s.setupTimer);
  if (s.stopSizeCheck) s.stopSizeCheck();
  if (s.vp && 'destroy' in s.vp && typeof s.vp.destroy === 'function') s.vp.destroy();
  // Destroying the object destroys the video player (or a page's browser) with it, and the
  // objects made under it, which come off the world's list too.
  s.core.forgetObjects([s.pageGo, s.overlay && s.overlay.go, s.captionPanel && s.captionPanel.go]);
  if (s.lyricsPanel) s.core.forgetObjects([s.lyricsPanel.go]);
  removeSecondWords(s);
  if (s.go) s.core.destroyObject(s.go);
  s.go = null;
  s.vp = null;
}
