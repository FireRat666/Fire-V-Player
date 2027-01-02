// Player adapter for direct HTML5 video/audio files, HLS, DASH, MPEG-TS, and internet radio streams.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { makeSongCard } from './beatsaver';
import { MEDIA_STATE, SONG_TYPES } from './constants';
import type { DashPlayer, HlsInstance, MpegTsPlayer } from './external';
import { RadioCard } from './radio-card';
import type { MediaSourceOptions, VideoLoadMedia } from './types';
import {
  checkRating,
  refuseMature,
  loadStream,
  matureAllowed,
  loadServerStream,
  loadBeatSaver,
  loadMonochrome
} from './video-element-stream';
import { clearPlaybackSession } from './monochrome-session';
import { load } from './video-element-load';
import { applyCaptions } from './video-element-captions';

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
  monoState?: { url: string; base: string; retried: boolean };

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
    el.addEventListener('error', () => {
      // A Monochrome song whose session was rejected gets one new session, then plays again.
      const mono = this.monoState;
      if (mono && !mono.retried && el.src === mono.url) {
        mono.retried = true;
        clearPlaybackSession();
        loadMonochrome(this, opts, el, mono.base);
        return;
      }
      opts.onError("Couldn't play this video. The link may be wrong, or the site may not allow it here.");
    });
    // Caption tracks can turn up at any point while a stream loads.
    if (el.textTracks && el.textTracks.addEventListener) {
      el.textTracks.addEventListener('addtrack', () => this.applyCaptions());
    }
    this.pendingSeek = opts.start > 0 ? opts.start : null; // a seek waiting until the file can go there

    // A BeatSaver map marked as for adults is checked first too, as an Internet Archive file is below.
    if (media.type === 'beatsaver' && !this.matureAllowed(opts)) {
      this.checkRating(opts, () => this.loadStream(opts, el));
      return;
    }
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

  setCaptions(on: boolean): void {
    super.setCaptions(on);
    this.applyCaptions();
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

  // ---- finding what to play (see video-element-stream.ts)
  checkRating(opts: MediaSourceOptions, then: () => void): void { checkRating(this, opts, then); }
  refuseMature(opts: MediaSourceOptions): void { refuseMature(this, opts); }
  loadStream(opts: MediaSourceOptions, el: HTMLVideoElement): void { loadStream(this, opts, el); }
  matureAllowed(opts: MediaSourceOptions): boolean { return matureAllowed(this, opts); }
  loadServerStream(opts: MediaSourceOptions, el: HTMLVideoElement): void { loadServerStream(this, opts, el); }
  loadBeatSaver(opts: MediaSourceOptions, el: HTMLVideoElement, url: string): void { loadBeatSaver(this, opts, el, url); }

  // ---- loading it (see video-element-load.ts)
  load(opts: MediaSourceOptions, media: VideoLoadMedia, el: HTMLVideoElement, url: string): void { load(this, opts, media, el, url); }

  // ---- captions (see video-element-captions.ts)
  applyCaptions(): void { applyCaptions(this); }
}
