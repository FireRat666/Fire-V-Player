// Putting up the screen the current track needs, and making it again.

import { clearKaraokeBackup } from './karaoke-backup';
import type { ServerMessage } from '../shared';
import { COUNTDOWN_SAME_MS } from './constants';
import type { NativeScreenInstance, NativeScreenOptions } from './external';
import { restSpacePage } from './screen';
import type { CoreState, HandOverResult } from './types';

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
  if (core.karaokeBackup?.link === link && core.karaokeBackup.url) opts.karaokeUrl = core.karaokeBackup.url;
  core.nativeScreen = new FireNativeScreen!(core, link, opts);
  if (offset != null && !old.isDefault) core.nativeScreen.localOffset = offset;
  core.audioBusyUntil = Date.now() + 20000;
  core.syncSecondScreens();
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
  if (core.karaokeBackup && (core.karaokeBackup.link !== link || !core.isKaraoke || core.previewVideo || isDefault)) {
    clearKaraokeBackup(core);
  }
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
        audioOnce != null ? { audioOnce } : {},
        core.karaokeBackup?.url ? { karaokeUrl: core.karaokeBackup.url } : {}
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
  clearKaraokeBackup(core);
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
