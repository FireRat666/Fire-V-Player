// The viewer's choice of a video's sound, captions and lyrics.

import type { LyricsMode, YouTubeTrackEntry, YouTubeTracksInfo } from '../shared';
import { CAPTIONS_PREF_KEY } from './constants';
import type { CoreState, YouTubeSoundTrial, YouTubeTrackChoice } from './types';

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
