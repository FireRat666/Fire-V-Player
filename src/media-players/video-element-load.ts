// Loading an address into the video element, as its kind of stream needs.

import { NoReferrerLoader } from './no-referrer-loader';
import { loadMediaScript } from './scripts';
import type { MediaSourceOptions, VideoLoadMedia } from './types';
import type { VideoElementSource } from './video-element-source';

/** Starts loading `url` into the video element, as the media's type needs. */
export function load(source: VideoElementSource, opts: MediaSourceOptions, media: VideoLoadMedia, el: HTMLVideoElement, url: string): void {
  const hls = media.type === 'hls';
  if (media.type === 'mpegts') {
    loadMpegTs(source, opts, media, el, url);
  } else if (media.type === 'dash') {
    loadDash(source, opts, el, url);
  } else if (!hls) {
    el.src = url;
  } else {
    loadHls(source, opts, media, el, url);
  }
}

// A live or recorded MPEG-TS stream, through mpegts.js.
function loadMpegTs(source: VideoElementSource, opts: MediaSourceOptions, media: VideoLoadMedia, el: HTMLVideoElement, url: string): void {
  // Browsers can't play MPEG-TS themselves; mpegts.js feeds it to the video element.
  // A station's card says so too, not "Tuning in...".
  const fail = (message: string) => {
    if (source.radioCard) source.radioCard.show(false, false, true);
    opts.onError(message);
  };
  loadMediaScript('mpegts')
    .then(() => {
      if (source.destroyed) return;
      if (!window.mpegts || !mpegts.isSupported()) {
        fail("This browser can't play this stream.");
        return;
      }
      const m = (source.mpegts = mpegts.createPlayer(
        { type: 'mpegts', isLive: !!media.live, url: media.url || url },
        // Live, it starts on the first data rather than waiting to gather some (the stash), so
        // a VRCDN stream starts in a second or two instead of many.
        media.live
          ? { liveBufferLatencyChasing: true, lazyLoad: false, enableStashBuffer: false }
          : { lazyLoad: true }
      ));
      m.on(mpegts.Events.ERROR, () =>
        fail("Couldn't play this stream. It may be offline, or the site may not allow it here.")
      );
      m.attachMediaElement(el);
      m.load();
    })
    .catch((err: Error) => {
      if (!source.destroyed) fail(err.message);
    });
}

// A DASH stream, through dash.js.
function loadDash(source: VideoElementSource, opts: MediaSourceOptions, el: HTMLVideoElement, url: string): void {
  loadMediaScript('dash')
    .then(() => {
      if (source.destroyed) return;
      if (!window.dashjs || !dashjs.supportsMediaSource()) {
        opts.onError("This browser can't play this stream.");
        return;
      }
      const d = (source.dash = dashjs.MediaPlayer().create());
      // No bigger a picture than the page (the screen's resolution): the rest would be decoded for nothing.
      d.updateSettings({
        debug: { logLevel: dashjs.Debug.LOG_LEVEL_WARNING },
        streaming: { abr: { limitBitrateByPortal: true } }
      });
      d.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
        if (d.isDynamic()) source.live = true;
        source.applyCaptions();
      });
      d.on(dashjs.MediaPlayer.events.TEXT_TRACKS_ADDED, () => source.applyCaptions());
      d.on(dashjs.MediaPlayer.events.ERROR, e => {
        if (source.dashFailed) return; // dash.js reports one failure several times
        const code = e && e.error && e.error.code;
        // Captions that won't parse (TIMED_TEXT_ERROR_ID_PARSE_CODE): the video plays on without them.
        if (code === 33) {
          console.warn('[MediaSwitch] A DASH caption track could not be read.', e.error!.message || '');
          return;
        }
        source.dashFailed = true;
        // A protected (DRM) stream needs a licence this player doesn't have.
        const drm =
          (code !== undefined && code >= 100 && code < 120) ||
          /key|licen[cs]e|protection|drm/i.test(String((e && e.error && e.error.message) || ''));
        opts.onError(
          drm
            ? "This stream is protected (DRM), so it can't play here."
            : "Couldn't play this stream. It may be offline, or the site may not allow it here."
        );
      });
      d.initialize(el, url, true);
    })
    .catch((err: Error) => {
      if (!source.destroyed) opts.onError(err.message);
    });
}

// An HLS stream, through hls.js or the browser's own player.
function loadHls(source: VideoElementSource, opts: MediaSourceOptions, media: VideoLoadMedia, el: HTMLVideoElement, url: string): void {
  // hls.js wherever it runs: some browsers say they "maybe" play HLS themselves and then can't
  // (streams with separate audio, like Tubi's). The browser's own player is the fallback (Safari, iOS).
  loadMediaScript('hls')
    .then(() => {
      if (source.destroyed) return;
      if (!window.Hls || !Hls.isSupported()) {
        el.src = url;
        return;
      }
      // No bigger a picture than the page (the screen's resolution), as for DASH above.
      const config = { liveDurationInfinity: true, capLevelToPlayerSize: true, ignoreDevicePixelRatio: true };
      const h = (source.hls = new Hls(media.noReferrer ? { ...config, loader: NoReferrerLoader } : config));
      h.on(Hls.Events.LEVEL_LOADED, (e, data) => {
        if (data.details && data.details.live) source.live = true;
      });
      h.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => source.applyCaptions());
      h.on(Hls.Events.ERROR, (e, data) => {
        if (data.fatal) {
          opts.onError("Couldn't play this stream. It may be offline, or the site may not allow it here.");
        }
      });
      h.loadSource(url);
      h.attachMedia(el);
    })
    .catch((err: Error) => {
      if (source.destroyed) return;
      if (el.canPlayType('application/vnd.apple.mpegurl')) el.src = url;
      else opts.onError(err.message);
    });
}
