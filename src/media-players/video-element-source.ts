// Player adapter for direct HTML5 video/audio files, HLS, DASH, MPEG-TS, and internet radio streams.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { beatSaverSong, makeSongCard } from './beatsaver';
import { MEDIA_STATE, RATING_TIMEOUT_MS, SONG_TYPES } from './constants';
import type { DashPlayer, HlsInstance, MpegTsPlayer } from './external';
import { NoReferrerLoader } from './no-referrer-loader';
import { RadioCard } from './radio-card';
import { loadMediaScript } from './scripts';
import type {
  MediaSourceOptions,
  RatingApiResponse,
  StreamApiResponse,
  VideoLoadMedia
} from './types';

/**
 * Player adapter for direct HTML5 video/audio files (.mp4, .webm, etc.), HLS streams (.m3u8),
 * DASH streams (.mpd) and MPEG-TS streams (VRCDN's .live.ts).
 */
export class VideoElementSource extends BaseMediaSource {
  el: HTMLVideoElement;
  pendingSeek: number | null;
  hls?: HlsInstance;
  dash?: DashPlayer;
  dashFailed?: boolean;
  mpegts?: MpegTsPlayer;
  notice?: HTMLDivElement | null;
  autoMuted?: boolean;
  wantMuted?: boolean;
  unmuteOnClick?: () => void;
  songCard?: HTMLElement;
  songUrl?: string;
  zipFetch?: AbortController;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts);
    // A Tubi or NASA+ page: its HLS stream comes from the server first (see loadStream). A radio
    // station's stream comes from there too, but is sound, played as a file.
    const hls = media.type === 'hls' || (!!media.stream && media.type !== 'radio' && !SONG_TYPES.includes(media.type));
    if (media.type === 'radio') this.live = true;
    // A live MPEG-TS stream has no length or position to seek to, as with a live .m3u8.
    if (media.type === 'mpegts' && media.live) this.live = true;
    const el = (this.el = document.createElement('video'));
    el.playsInline = true;
    el.autoplay = true;
    el.crossOrigin = null;
    Object.assign(el.style, { width: '100%', height: '100%', objectFit: 'contain', background: '#000' });
    opts.container.appendChild(el);
    this.setVolume(opts.volume);
    this.setMuted(opts.muted);
    // A station is only sound: the screen shows what's on instead of a black picture. Its own
    // picture, if its stream has one, is never shown (the element is hidden, not just covered).
    if (media.type === 'radio') {
      el.style.visibility = 'hidden';
      this.radioCard = new RadioCard(opts, media, el);
    }

    // A song is only sound too: its cover and name show, under its lyrics.
    if (SONG_TYPES.includes(media.type) || (media.archive && /\.(mp3|m4a|ogg)$/i.test(String(media.file || '')))) {
      el.style.visibility = 'hidden';
      this.songCard = makeSongCard(opts);
    }

    el.addEventListener('loadedmetadata', () => {
      this.ready = true;
      // No length doesn't mean live: a file can just not say how long it is. Only an .m3u8 the
      // browser plays itself (no hls.js stream details to go by) counts as live from that.
      if (el.duration === Infinity && hls && !this.hls) this.live = true;
      this.reportDuration(el.duration);
      this.applyPendingSeek();
      this.wantPaused ? el.pause() : this.tryPlay();
    });
    // A file without a length up front may give one later, and can only seek as far as it has loaded.
    el.addEventListener('durationchange', () => {
      this.reportDuration(el.duration);
      this.applyPendingSeek();
    });
    el.addEventListener('progress', () => this.applyPendingSeek());
    el.addEventListener('error', () =>
      opts.onError("Couldn't play this video. The link may be wrong, or the site may not allow it here.")
    );
    // Caption tracks can turn up at any point while a stream loads.
    if (el.textTracks && el.textTracks.addEventListener) {
      el.textTracks.addEventListener('addtrack', () => this.applyCaptions());
    }
    this.pendingSeek = opts.start > 0 ? opts.start : null; // a seek waiting until the file can go there

    if (media.stream) {
      this.loadStream(opts, el);
      return;
    }
    // An Internet Archive file is checked first where this viewer's world doesn't allow titles
    // for adults (see MediaSources.needsRating): the server looks its item's rating up.
    if (media.type === 'file' && media.archive && !(opts.allowMature && opts.allowMature())) {
      this.checkRating(opts, () => this.load(opts, media, el, opts.link));
      return;
    }
    this.load(opts, media, el, opts.link);
  }

  /** Asks the server whether this link is for adults (/api/rating), and plays it (`then`) if not. */
  checkRating(opts: MediaSourceOptions, then: () => void): void {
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
        if (this.destroyed) return;
        if (mature) this.refuseMature(opts);
        else then();
      })
      .catch((err: Error) => {
        if (!this.destroyed) opts.onError(err && err.name === 'AbortError' ? unrated : err.message);
      })
      .finally(() => clearTimeout(timer));
  }

  /** This title is for adults, and this viewer's world doesn't allow them: it says so instead. */
  refuseMature(opts: MediaSourceOptions): void {
    if (this.notice) return;
    const d = (this.notice = document.createElement('div'));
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
  loadStream(opts: MediaSourceOptions, el: HTMLVideoElement): void {
    // A Tubi stream is looked up from this viewer's own device first (Tubi serves only some
    // countries, and the server may be in another), then by the server.
    const media = MediaSources.detect(opts.link);
    if (media && media.type === 'tubi' && typeof opts.deviceStream === 'function') {
      Promise.resolve(opts.deviceStream(opts.link))
        .catch(() => null)
        .then(found => {
          if (this.destroyed) return;
          if (found && found.url && found.mature && !this.matureAllowed(opts)) this.refuseMature(opts);
          else if (found && found.url) this.load(opts, { type: 'hls' }, el, found.url);
          else this.loadServerStream(opts, el);
        });
      return;
    }
    this.loadServerStream(opts, el);
  }

  /** Whether this viewer's world allows titles for adults (the snippet's mature-links). */
  matureAllowed(opts: MediaSourceOptions): boolean {
    return !!(opts.allowMature && opts.allowMature());
  }

  /** The server's lookup of a stream (/api/stream). */
  loadServerStream(opts: MediaSourceOptions, el: HTMLVideoElement): void {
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
        if (this.destroyed) return;
        // A Tubi title for adults, where this viewer's world doesn't allow them.
        if (media && media.type === 'tubi' && body.mature !== false && !this.matureAllowed(opts)) {
          this.refuseMature(opts);
          return;
        }
        if (body.live) this.live = true;
        if (body.type === 'beatsaver') {
          this.loadBeatSaver(opts, el, body.url!);
          return;
        }
        // A radio station's MPEG-TS stream goes through mpegts.js; its other sound plays as a file.
        const type = body.type === 'mpegts' ? 'mpegts' : body.audio ? 'file' : 'hls';
        this.load(opts, { type, live: !!body.live, noReferrer: !!body.noReferrer }, el, body.url!);
      })
      .catch((err: Error) => {
        if (this.destroyed) return;
        // A station whose stream couldn't be found says so on its card, not "Tuning in...".
        if (this.radioCard) this.radioCard.show(false, false, true);
        opts.onError(err.message);
      });
  }

  /** Fetches a BeatSaver map's .zip and plays the song in it. */
  loadBeatSaver(opts: MediaSourceOptions, el: HTMLVideoElement, url: string): void {
    const stop = (this.zipFetch = new AbortController());
    beatSaverSong(url, stop.signal)
      .then(song => {
        if (this.destroyed) return;
        this.songUrl = URL.createObjectURL(song);
        el.src = this.songUrl;
      })
      .catch((err: Error) => {
        if (this.destroyed) return;
        console.warn('[MediaSwitch] BeatSaver song failed:', err);
        opts.onError("Couldn't load this song from BeatSaver.");
      });
  }

  /** Starts loading `url` into the video element, as the media's type needs. */
  load(opts: MediaSourceOptions, media: VideoLoadMedia, el: HTMLVideoElement, url: string): void {
    const hls = media.type === 'hls';
    if (media.type === 'mpegts') {
      // Browsers can't play MPEG-TS themselves; mpegts.js feeds it to the video element.
      // A station's card says so too, not "Tuning in...".
      const fail = (message: string) => {
        if (this.radioCard) this.radioCard.show(false, false, true);
        opts.onError(message);
      };
      loadMediaScript('mpegts')
        .then(() => {
          if (this.destroyed) return;
          if (!window.mpegts || !mpegts.isSupported()) {
            fail("This browser can't play this stream.");
            return;
          }
          const m = (this.mpegts = mpegts.createPlayer(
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
          if (!this.destroyed) fail(err.message);
        });
    } else if (media.type === 'dash') {
      loadMediaScript('dash')
        .then(() => {
          if (this.destroyed) return;
          if (!window.dashjs || !dashjs.supportsMediaSource()) {
            opts.onError("This browser can't play this stream.");
            return;
          }
          const d = (this.dash = dashjs.MediaPlayer().create());
          // No bigger a picture than the page (the screen's resolution): the rest would be decoded for nothing.
          d.updateSettings({
            debug: { logLevel: dashjs.Debug.LOG_LEVEL_WARNING },
            streaming: { abr: { limitBitrateByPortal: true } }
          });
          d.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
            if (d.isDynamic()) this.live = true;
            this.applyCaptions();
          });
          d.on(dashjs.MediaPlayer.events.TEXT_TRACKS_ADDED, () => this.applyCaptions());
          d.on(dashjs.MediaPlayer.events.ERROR, e => {
            if (this.dashFailed) return; // dash.js reports one failure several times
            const code = e && e.error && e.error.code;
            // Captions that won't parse (TIMED_TEXT_ERROR_ID_PARSE_CODE): the video plays on without them.
            if (code === 33) {
              console.warn('[MediaSwitch] A DASH caption track could not be read.', e.error!.message || '');
              return;
            }
            this.dashFailed = true;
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
          if (!this.destroyed) opts.onError(err.message);
        });
    } else if (!hls) {
      el.src = url;
    } else {
      // hls.js wherever it runs: some browsers say they "maybe" play HLS themselves and then can't
      // (streams with separate audio, like Tubi's). The browser's own player is the fallback (Safari, iOS).
      loadMediaScript('hls')
        .then(() => {
          if (this.destroyed) return;
          if (!window.Hls || !Hls.isSupported()) {
            el.src = url;
            return;
          }
          // No bigger a picture than the page (the screen's resolution), as for DASH above.
          const config = { liveDurationInfinity: true, capLevelToPlayerSize: true, ignoreDevicePixelRatio: true };
          const h = (this.hls = new Hls(media.noReferrer ? { ...config, loader: NoReferrerLoader } : config));
          h.on(Hls.Events.LEVEL_LOADED, (e, data) => {
            if (data.details && data.details.live) this.live = true;
          });
          h.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => this.applyCaptions());
          h.on(Hls.Events.ERROR, (e, data) => {
            if (data.fatal) {
              opts.onError("Couldn't play this stream. It may be offline, or the site may not allow it here.");
            }
          });
          h.loadSource(url);
          h.attachMedia(el);
        })
        .catch((err: Error) => {
          if (this.destroyed) return;
          if (el.canPlayType('application/vnd.apple.mpegurl')) el.src = url;
          else opts.onError(err.message);
        });
    }
  }

  setCaptions(on: boolean): void {
    super.setCaptions(on);
    this.applyCaptions();
  }

  /**
   * Shows the stream's captions (English when there is a choice) or hides them all, through
   * hls.js or dash.js when they're playing it, and the video element's own text tracks (captions
   * inside the video, as many HLS streams have).
   */
  applyCaptions(): void {
    if (this.destroyed) return;
    const on = this.captions;
    const english = (list: ReadonlyArray<{ lang?: string; language?: string } | null | undefined>): number =>
      list.findIndex(t => /^en/i.test(String((t && (t.lang || t.language)) || '')));
    try {
      if (this.hls && this.hls.subtitleTracks) {
        const list = this.hls.subtitleTracks;
        this.hls.subtitleDisplay = on;
        if (list.length) this.hls.subtitleTrack = on ? Math.max(0, english(list)) : -1;
      }
      if (this.dash) {
        const list = this.dash.getTracksFor('text') || [];
        this.dash.enableText(on && list.length > 0);
        if (on && list.length) this.dash.setTextTrack(Math.max(0, english(list)));
      }
    } catch (e) {
      console.warn('[Media] Could not change captions:', e);
    }
    // hls.js (when the stream lists subtitles) and dash.js show their pick through the video's
    // tracks themselves; captions inside the video are chosen here, as for a file's own tracks.
    if (this.dash || (this.hls && this.hls.subtitleTracks && this.hls.subtitleTracks.length)) {
      if (!on) {
        Array.from(this.el.textTracks || []).forEach(t => {
          if (t.mode === 'showing') t.mode = 'hidden';
        });
      }
      return;
    }
    const tracks = Array.from(this.el.textTracks || []).filter(
      t => t.kind === 'captions' || t.kind === 'subtitles'
    );
    const pick = on ? tracks[Math.max(0, english(tracks))] || null : null;
    tracks.forEach(t => {
      t.mode = t === pick ? 'showing' : 'disabled';
    });
  }

  /**
   * Attempts playback, gracefully falling back to muted autoplay if browser autoplay policy blocks sound.
   */
  tryPlay(): void {
    const p = this.el.play();
    // If the browser won't start it with sound, start it muted rather than not at all, and turn
    // the sound on at the first click on the screen (which the browser counts as permission).
    if (p && p.catch) {
      p.catch((err: Error) => {
        if (err && err.name === 'NotAllowedError' && !this.el.muted) {
          this.el.muted = true;
          this.el.play().catch(() => {});
          this.autoMuted = true;
          if (!this.unmuteOnClick) {
            this.unmuteOnClick = () => {
              if (this.autoMuted && !this.destroyed) {
                this.autoMuted = false;
                this.el.muted = !!this.wantMuted;
              }
            };
            document.addEventListener('pointerdown', this.unmuteOnClick, true);
            document.addEventListener('click', this.unmuteOnClick, true);
          }
          this.opts.requestClick();
        }
      });
    }
  }

  play(): void {
    this.wantPaused = false;
    if (this.ready) this.tryPlay();
  }

  pause(): void {
    this.wantPaused = true;
    if (this.ready) this.el.pause();
  }

  seek(t: number): void {
    if (this.live) return;
    this.pendingSeek = Math.max(0, Number(t) || 0);
    if (this.ready) this.applyPendingSeek();
  }

  /** Moves to the waiting seek once the file can go there: within its length, or what has loaded. */
  applyPendingSeek(): void {
    const el = this.el;
    const t = this.pendingSeek;
    if (!this.ready || this.live || t == null) return;
    if (isFinite(el.duration)) {
      el.currentTime = Math.min(t, el.duration); // past the end goes to the end, as a direct seek would
      this.pendingSeek = null;
      return;
    }
    const s = el.seekable;
    if (s && s.length && t <= s.end(s.length - 1)) {
      el.currentTime = t;
      this.pendingSeek = null;
    }
  }

  time(): number {
    return this.ready && this.pendingSeek == null ? this.el.currentTime : this.pendingSeek || 0;
  }

  state(): number {
    const el = this.el;
    if (!this.ready) return MEDIA_STATE.UNSTARTED;
    if (el.ended) return MEDIA_STATE.ENDED;
    if (el.paused) return MEDIA_STATE.PAUSED;
    return el.readyState < 3 ? MEDIA_STATE.BUFFERING : MEDIA_STATE.PLAYING;
  }

  setRate(r: number): void {
    if (!this.live) this.el.playbackRate = r;
  }

  rate(): number {
    return this.el.playbackRate;
  }

  setVolume(v: number | string): void {
    this.el.volume = Math.max(0, Math.min(1, Number(v) / 100));
  }

  setMuted(m: boolean): void {
    this.wantMuted = !!m;
    if (!this.autoMuted) this.el.muted = !!m;
  }

  destroy(): void {
    if (this.radioCard) {
      this.radioCard.destroy();
      this.radioCard = null;
    }
    if (this.notice) {
      this.notice.remove();
      this.notice = null;
    }
    this.destroyed = true;
    if (this.unmuteOnClick) {
      document.removeEventListener('pointerdown', this.unmuteOnClick, true);
      document.removeEventListener('click', this.unmuteOnClick, true);
    }
    if (this.hls) this.hls.destroy();
    if (this.dash) {
      try {
        this.dash.reset();
      } catch (e) {}
    }
    if (this.mpegts) this.mpegts.destroy();
    if (this.zipFetch) this.zipFetch.abort();
    if (this.songCard) this.songCard.remove();
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
    this.el.remove();
    if (this.songUrl) URL.revokeObjectURL(this.songUrl);
  }
}
