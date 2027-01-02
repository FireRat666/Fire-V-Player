// Finding the address a link plays from, and whether it's for adults.

import { beatSaverSong } from './beatsaver';
import { ensurePlaybackSession, withPlaybackSession } from './monochrome-session';
import { RATING_TIMEOUT_MS } from './constants';
import type { MediaSourceOptions, RatingApiResponse, StreamApiResponse } from './types';
import type { VideoElementSource } from './video-element-source';

/** Asks the server whether this link is for adults (/api/rating), and plays it (`then`) if not. */
export function checkRating(source: VideoElementSource, opts: MediaSourceOptions, then: () => void): void {
  // A check that stalls (asking, or reading the answer) gives up after RATING_TIMEOUT_MS, and the
  // file doesn't play.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RATING_TIMEOUT_MS);
  const unrated = "Couldn't check this video's rating, so it doesn't play here.";
  fetch(`/api/rating?link=${encodeURIComponent(opts.link)}`, { signal: controller.signal })
    .then(res =>
      res
        .json()
        .catch((e: Error) => {
          if (e && e.name === 'AbortError') throw e;
          return {};
        })
        .then((body: RatingApiResponse) => {
          if (!res.ok || typeof body.mature !== 'boolean') throw new Error(body.error || unrated);
          return body.mature;
        })
    )
    .then(mature => {
      if (source.destroyed) return;
      if (mature) source.refuseMature(opts);
      else then();
    })
    .catch((err: Error) => {
      if (!source.destroyed) opts.onError(err && err.name === 'AbortError' ? unrated : err.message);
    })
    .finally(() => clearTimeout(timer));
}

/** This title is for adults, and this viewer's world doesn't allow them: it says so instead. */
export function refuseMature(source: VideoElementSource, opts: MediaSourceOptions): void {
  if (source.notice) return;
  const d = (source.notice = document.createElement('div'));
  d.textContent = MediaSources.MATURE_MESSAGE;
  Object.assign(d.style, {
    position: 'absolute',
    inset: '0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    padding: '0 10%',
    boxSizing: 'border-box',
    color: '#ddd',
    background: '#000',
    font: '4vw sans-serif'
  });
  opts.container.appendChild(d);
  opts.onError(MediaSources.MATURE_MESSAGE);
}

/**
 * Asks the server for a Tubi or NASA+ page's stream, then plays it as an HLS stream, or for a
 * radio station's stream (`audio`), played as a file that never ends.
 */
export function loadStream(source: VideoElementSource, opts: MediaSourceOptions, el: HTMLVideoElement): void {
  // A Tubi stream is looked up from this viewer's own device first (Tubi serves only some
  // countries, and the server may be in another), then by the server.
  const media = MediaSources.detect(opts.link);
  if (media && media.type === 'tubi' && typeof opts.deviceStream === 'function') {
    Promise.resolve(opts.deviceStream(opts.link))
      .catch(() => null)
      .then(found => {
        if (source.destroyed) return;
        if (found && found.url && found.mature && !source.matureAllowed(opts)) source.refuseMature(opts);
        else if (found && found.url) source.load(opts, { type: 'hls' }, el, found.url);
        else source.loadServerStream(opts, el);
      });
    return;
  }
  source.loadServerStream(opts, el);
}

/** Whether this viewer's world allows titles for adults (the snippet's mature-links). */
export function matureAllowed(source: VideoElementSource, opts: MediaSourceOptions): boolean {
  return !!(opts.allowMature && opts.allowMature());
}

/** The server's lookup of a stream (/api/stream). */
export function loadServerStream(source: VideoElementSource, opts: MediaSourceOptions, el: HTMLVideoElement): void {
  const media = MediaSources.detect(opts.link);
  fetch(`/api/stream?link=${encodeURIComponent(opts.link)}`)
    .then(res =>
      res
        .json()
        .catch(() => ({}))
        .then((body: StreamApiResponse) => {
          if (!res.ok || !body.url) throw new Error(body.error || "Couldn't find this video's stream.");
          return body;
        })
    )
    .then(body => {
      if (source.destroyed) return;
      // A Tubi, PeerTube or Owncast title for adults, where this viewer's world doesn't allow them.
      if (media && (media.type === 'tubi' || media.type === 'peertube' || media.type === 'owncast') && body.mature !== false && !source.matureAllowed(opts)) {
        source.refuseMature(opts);
        return;
      }
      if (body.live) source.live = true;
      if (body.type === 'beatsaver') {
        source.loadBeatSaver(opts, el, body.url!);
        return;
      }
      if (body.type === 'monochrome') {
        loadMonochrome(source, opts, el, body.url!);
        return;
      }
      // A radio station's MPEG-TS stream goes through mpegts.js; its other sound plays as a file.
      // So does a PeerTube video that only has an .mp4.
      const type = body.type === 'mpegts' ? 'mpegts' : body.audio || body.type === 'file' ? 'file' : 'hls';
      source.load(opts, { type, live: !!body.live, noReferrer: !!body.noReferrer }, el, body.url!);
    })
    .catch((err: Error) => {
      if (source.destroyed) return;
      // A station whose stream couldn't be found says so on its card, not "Tuning in...".
      if (source.radioCard) source.radioCard.show(false, false, true);
      opts.onError(err.message);
    });
}

/** Plays a Monochrome song: its address needs a playback session (a solved challenge) as ?s=. */
export function loadMonochrome(source: VideoElementSource, opts: MediaSourceOptions, el: HTMLVideoElement, url: string): void {
  ensurePlaybackSession()
    .then(session => {
      if (source.destroyed) return;
      el.src = withPlaybackSession(url, session);
      source.monoState = { url: el.src, base: url, retried: !!(source.monoState && source.monoState.retried) };
    })
    .catch((err: Error) => {
      if (source.destroyed) return;
      console.warn('[MediaSwitch] Monochrome session failed:', err);
      opts.onError("Couldn't get past Monochrome's check, so this song doesn't play. Monochrome is unreliable and may not be working right now: try another site.");
    });
}

/** Fetches a BeatSaver map's .zip and plays the song in it. */
export function loadBeatSaver(source: VideoElementSource, opts: MediaSourceOptions, el: HTMLVideoElement, url: string): void {
  const stop = (source.zipFetch = new AbortController());
  beatSaverSong(url, stop.signal)
    .then(song => {
      if (source.destroyed) return;
      source.songUrl = URL.createObjectURL(song);
      el.src = source.songUrl;
    })
    .catch((err: Error) => {
      if (source.destroyed) return;
      console.warn('[MediaSwitch] BeatSaver song failed:', err);
      opts.onError("Couldn't load this song from BeatSaver.");
    });
}
