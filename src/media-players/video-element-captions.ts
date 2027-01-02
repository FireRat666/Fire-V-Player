// Showing or hiding the stream's captions.

import type { VideoElementSource } from './video-element-source';

/**
 * Shows the stream's captions (English when there is a choice) or hides them all, through
 * hls.js or dash.js when they're playing it, and the video element's own text tracks (captions
 * inside the video, as many HLS streams have).
 */
export function applyCaptions(source: VideoElementSource): void {
  if (source.destroyed) return;
  const on = source.captions;
  const english = (list: ReadonlyArray<{ lang?: string; language?: string } | null | undefined>): number =>
    list.findIndex(t => /^en/i.test(String((t && (t.lang || t.language)) || '')));
  try {
    if (source.hls && source.hls.subtitleTracks) {
      const list = source.hls.subtitleTracks;
      source.hls.subtitleDisplay = on;
      if (list.length) source.hls.subtitleTrack = on ? Math.max(0, english(list)) : -1;
    }
    if (source.dash) {
      const list = source.dash.getTracksFor('text') || [];
      source.dash.enableText(on && list.length > 0);
      if (on && list.length) source.dash.setTextTrack(Math.max(0, english(list)));
    }
  } catch (e) {
    console.warn('[Media] Could not change captions:', e);
  }
  // hls.js (when the stream lists subtitles) and dash.js show their pick through the video's
  // tracks themselves; captions inside the video are chosen here, as for a file's own tracks.
  if (source.dash || (source.hls && source.hls.subtitleTracks && source.hls.subtitleTracks.length)) {
    if (!on) {
      Array.from(source.el.textTracks || []).forEach(t => {
        if (t.mode === 'showing') t.mode = 'hidden';
      });
    }
    return;
  }
  const tracks = Array.from(source.el.textTracks || []).filter(
    t => t.kind === 'captions' || t.kind === 'subtitles'
  );
  const pick = on ? tracks[Math.max(0, english(tracks))] || null : null;
  tracks.forEach(t => {
    t.mode = t === pick ? 'showing' : 'disabled';
  });
}
