// Closed captions discovery, selection, English translation fallback, reporting to the world,
// and one-time audio API diagnostic logging for YouTube's embedded player.

import type { ActivePlayer, YTCaptionTrack, YTPlayerInstance, YTTranslationLanguage } from './external';
import type { PlayerState } from './types';

/**
 * Toggles or updates closed captions based on user preference and player state.
 */
export function applyCaptions(p: PlayerState, force?: boolean): void {
  const pl = p.player;
  if (!pl || typeof pl.getVideoData !== 'function') return;
  const on = p.core.captions !== false && !p.lyricsUp; // lyrics show in their place
  // Twitch, Vimeo, streams and files have their own captions (where they have any).
  if (typeof pl.setCaptions === 'function') pl.setCaptions(on);
  if (pl.isYouTube && !pl.isYouTube()) return;
  p.logAudioApi(p.yt || pl); // the YouTube player itself: MediaSwitch has no getApiInterface
  const key = `${(pl.getVideoData() || {}).video_id || ''}:${on}`;
  if (!force && p.captionsApplied === key) return;
  p.captionsApplied = key;
  try {
    clearTimeout(p.captionsTimer);
    if (on) {
      pl.loadModule('captions');
      p.pickCaptionTrack(0);
    } else {
      clearTimeout(p.captionCheckTimer); // a choice's check would report it as shown
      pl.setOption('captions', 'track', {});
      pl.unloadModule('captions');
      p.discoverCaptionTracks(0);
    }
  } catch (e) {
    console.warn('[PLAYER] Could not change captions:', e);
  }
}

/**
 * With captions off: the video's caption languages are still reported, for the panel's
 * Subtitles (choosing one turns captions on). The captions module is loaded just to read its
 * track list, with no track shown, and unloaded again.
 */
export function discoverCaptionTracks(p: PlayerState, tries: number): void {
  clearTimeout(p.captionsTimer);
  const pl = p.player;
  if (!pl || p.core.captions !== false) return;
  let list: YTCaptionTrack[] = [];
  let videoId = '';
  let cur: YTCaptionTrack | null | undefined = null;
  try {
    pl.loadModule('captions');
    // Automatic captions aren't in the track list, only the current track: offered too (not as shown).
    try {
      cur = pl.getOption('captions', 'track');
    } catch (e) {}
    pl.setOption('captions', 'track', {});
    list = pl.getOption('captions', 'tracklist') || [];
    videoId = (pl.getVideoData() || {}).video_id || '';
  } catch (e) {}
  if (cur && cur.languageCode && !list.some(t => p.captionTrackId(t) === p.captionTrackId(cur))) {
    const own = Object.assign({}, cur);
    delete own.translationLanguage;
    list = list.concat([own]);
  }
  if (list.length || tries >= 20) {
    try {
      pl.unloadModule('captions');
    } catch (e) {}
    if (list.length) p.reportCaptionTracks(videoId, list, null, false);
    return;
  }
  p.captionsTimer = setTimeout(() => p.discoverCaptionTracks(tries + 1), 500);
}

/**
 * Polls the YouTube captions module for a track and shows English: an English track when
 * there is one, else YouTube's English translation of the video's track. Auto-generated
 * captions aren't in the track list, only the current track, so that one counts too.
 */
export function pickCaptionTrack(p: PlayerState, tries: number): void {
  clearTimeout(p.captionsTimer);
  clearTimeout(p.captionCheckTimer); // an earlier choice's check is superseded
  const pl = p.player;
  if (!pl || p.core.captions === false) return;
  const isEnglish = (t: YTCaptionTrack | YTTranslationLanguage | null | undefined): boolean =>
    /^en/i.test((t && t.languageCode) || '');
  let list: YTCaptionTrack[] = [];
  let current: YTCaptionTrack | null | undefined = null;
  let languages: YTTranslationLanguage[] = [];
  try {
    list = pl.getOption('captions', 'tracklist') || [];
  } catch (e) {}
  try {
    current = pl.getOption('captions', 'track');
  } catch (e) {}
  if (current && !current.languageCode) current = null;
  let videoId = '';
  try {
    videoId = (pl.getVideoData() || {}).video_id || '';
  } catch (e) {}
  // The one this viewer chose for this video in the panel (CAPTION_TRACK), when it has it.
  const want = (p.chosenCaptions && p.chosenCaptions.get(videoId)) || '';
  const chosen = want ? list.concat(current ? [current] : []).find(t => p.captionTrackId(t) === want) : undefined;
  if (chosen) {
    // The track itself, not a translation of it (`chosen` may be the current, translated track).
    const original = Object.assign({}, chosen);
    delete original.translationLanguage;
    // Written even if YouTube says it's the one showing: what it says can be out of date (see writeCaptionTrack).
    p.writeCaptionTrack(pl, videoId, list, original);
    return;
  }
  const base = list.find(isEnglish) || list[0] || current;
  if (base) {
    try {
      languages = pl.getOption('captions', 'translationLanguages') || [];
    } catch (e) {}
    const english = languages.find(isEnglish);
    const translated = !!(!isEnglish(base) && english && base.is_translateable !== false);
    if (translated) p.writeCaptionTrack(pl, videoId, list, Object.assign({}, base, { translationLanguage: english }));
    else if (base !== current) p.writeCaptionTrack(pl, videoId, list, { languageCode: base.languageCode }, base);
    else p.reportCaptionTracks(videoId, list, base, false);
    return;
  }
  if (tries < 20) p.captionsTimer = setTimeout(() => p.pickCaptionTrack(tries + 1), 500);
}

/**
 * Puts a caption track on the player, then reports it as shown once the player has had a moment
 * to take it. YouTube's embedded player goes on answering with the track from before, though
 * it shows the new one, so its answer is used only when the track couldn't be written.
 * For that video only: a later choice or video drops it.
 */
export function writeCaptionTrack(
  p: PlayerState,
  pl: ActivePlayer,
  videoId: string,
  list: YTCaptionTrack[],
  track: YTCaptionTrack,
  shown: YTCaptionTrack = track
): void {
  // An automatic track YouTube shows only as current (not in its list) stays a choice, whatever
  // the write does; what shows is reported apart (none when nothing does).
  let before: YTCaptionTrack | null | undefined = null;
  try {
    before = pl.getOption('captions', 'track');
  } catch (e) {}
  if (before && before.languageCode && !list.some(t => p.captionTrackId(t) === p.captionTrackId(before))) {
    const own = Object.assign({}, before);
    delete own.translationLanguage;
    list = list.concat([own]);
  }
  const reportShown = (written: boolean): void => {
    let now: YTCaptionTrack | null | undefined = null;
    let nowVideo = '';
    try {
      nowVideo = (pl.getVideoData() || {}).video_id || '';
    } catch (e) {}
    if (nowVideo !== videoId) return; // another video since: its own report says what it shows
    if (written) now = shown;
    else {
      try {
        now = pl.getOption('captions', 'track');
      } catch (e) {}
    }
    // None shown (the write failed and nothing is on): reported as none.
    if (now && now.languageCode) p.reportCaptionTracks(videoId, list, now, !!now.translationLanguage);
    else p.reportCaptionTracks(videoId, list, null, false);
  };
  clearTimeout(p.captionCheckTimer);
  try {
    pl.setOption('captions', 'track', track);
  } catch (e) {
    reportShown(false);
    return;
  }
  p.captionCheckTimer = setTimeout(() => {
    if (p.player === pl && p.core.captions !== false) reportShown(true);
  }, 500);
}

/**
 * A caption track's id: YouTube's vss_id (".en", "a.en" for automatic ones), as the world's
 * YouTube lookup (yt-resolve.js) names them too, so a choice holds on either player.
 */
export function captionTrackId(t: YTCaptionTrack | null | undefined): string {
  if (!t || !t.languageCode) return '';
  return String(t.vss_id || t.vssId || `${t.kind === 'asr' ? 'a' : ''}.${t.languageCode}`);
}

/**
 * Tells this viewer's world the video's caption languages and the one shown, for the panel's
 * Subtitles (Commands.CAPTION_TRACKS); once for each change. `translated`: shown in YouTube's
 * English translation, not as the track itself.
 */
export function reportCaptionTracks(
  p: PlayerState,
  videoId: string,
  list: YTCaptionTrack[],
  shown: YTCaptionTrack | null,
  translated: boolean
): void {
  if (!videoId) return;
  const tracks: Array<{ id: string; name: string }> = [];
  list.concat(shown ? [shown] : []).forEach(t => {
    const id = p.captionTrackId(t);
    if (!id || tracks.some(x => x.id === id)) return;
    tracks.push({ id: id.slice(0, 80), name: String(t.displayName || t.languageName || t.languageCode).slice(0, 80) });
  });
  const current = p.captionTrackId(shown);
  const key = JSON.stringify([videoId, tracks, current, !!translated]);
  // The same as last time isn't sent again, unless it answers a choice (CAPTION_TRACK).
  if (key === p.captionsReported && !p.captionAnswerDue) return;
  p.captionAnswerDue = false;
  p.captionsReported = key;
  p.sendBrowserMessage({
    path: Commands.CAPTION_TRACKS,
    data: { videoId, tracks: tracks.slice(0, 60), current, translated: !!translated }
  });
}

/**
 * Logs, once, which audio track calls YouTube's embedded player offers this page: its
 * documented API has none, so the panel's Audio track is only on the world's video player.
 * Logged so a change on YouTube's side shows up in a shared log.
 */
export function logAudioApi(p: PlayerState, yt: ActivePlayer | YTPlayerInstance): void {
  if (p.audioApiLogged || typeof yt.getApiInterface !== 'function') return;
  let fns: string[] = [];
  // Logged once it could be read: a failed read is tried again next time.
  try {
    fns = (yt.getApiInterface() || []).filter(n => /audio/i.test(n));
  } catch (e) {
    if (!p.audioApiFailLogged) {
      p.audioApiFailLogged = true;
      const err = e as { message?: string } | null;
      p.worldLog(`[PLAYER] Couldn't read YouTube's embedded player's calls: ${(err && err.message) || e}.`);
    }
    return;
  }
  p.audioApiLogged = true;
  p.worldLog(
    `[PLAYER] YouTube's embedded player offers ${fns.length ? `these audio calls: ${fns.join(', ')}` : 'no audio track calls'}.`
  );
}
