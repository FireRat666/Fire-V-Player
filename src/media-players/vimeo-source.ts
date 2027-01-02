// Player adapter for Vimeo videos using the Vimeo Player SDK.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { VimeoPlayerInstance } from './external';
import { loadMediaScript } from './scripts';
import type { MediaSourceOptions } from './types';

/** How long it may not play before the viewer gets to click it: it may be checking they aren't a bot. */
const SHOW_AFTER_MS = 15000;

/**
 * Player adapter for Vimeo videos using the Vimeo SDK.
 */
export class VimeoSource extends BaseMediaSource {
  div: HTMLDivElement;
  t: number;
  tAt: number;
  playing: boolean;
  r: number;
  p?: VimeoPlayerInstance;
  ended?: boolean;
  showTimer?: ReturnType<typeof setTimeout>;
  noRate?: boolean;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts);
    this.div = document.createElement('div');
    Object.assign(this.div.style, { width: '100%', height: '100%' });
    opts.container.appendChild(this.div);
    this.t = opts.start || 0;
    this.tAt = performance.now();
    this.playing = false;
    this.r = 1;
    let failed = false;
    loadMediaScript('vimeo')
      .then(() => {
        if (this.destroyed) return;
        const url = `https://player.vimeo.com/video/${media.id}${media.hash ? '?h=' + encodeURIComponent(media.hash) : ''}`;
        const p = (this.p = new Vimeo.Player(this.div, {
          url,
          autoplay: true,
          controls: false,
          muted: !!opts.muted,
          dnt: true,
          title: false,
          byline: false,
          portrait: false
        }));
        this.showTimer = setTimeout(() => {
          if (!this.wantPaused && !this.playing && !this.ended && !failed && opts.showPage) opts.showPage();
        }, SHOW_AFTER_MS);
        p.on('loaded', () => {
          this.ready = true;
          const iframe = this.div.querySelector('iframe');
          if (iframe) Object.assign(iframe.style, { width: '100%', height: '100%' });
          this.setVolume(opts.volume);
          if (this.t > 0) p.setCurrentTime(this.t).catch(() => {});
          (this.wantPaused ? p.pause() : p.play()).catch(() => {});
          p.getDuration()
            .then(d => this.reportDuration(d))
            .catch(() => {});
          this.applyCaptions();
        });
        p.on('timeupdate', d => {
          this.t = d.seconds;
          this.tAt = performance.now();
        });
        p.on('playing', () => {
          this.playing = true;
          this.tAt = performance.now();
        });
        p.on('pause', () => {
          this.playing = false;
        });
        p.on('ended', () => {
          this.playing = false;
          this.ended = true;
        });
        p.on('error', e => {
          failed = true;
          opts.onError(`Vimeo: ${(e && e.message) || "couldn't play this video."}`);
        });
      })
      .catch((err: Error) => opts.onError(err.message));
  }

  play(): void {
    this.wantPaused = false;
    if (this.ready) this.p!.play().catch(() => {});
  }

  pause(): void {
    this.wantPaused = true;
    if (this.ready) this.p!.pause().catch(() => {});
  }

  seek(t: number): void {
    this.t = Math.max(0, t);
    this.tAt = performance.now();
    this.ended = false;
    if (this.ready) this.p!.setCurrentTime(this.t).catch(() => {});
  }

  time(): number {
    return this.playing ? this.t + ((performance.now() - this.tAt) / 1000) * this.r : this.t;
  }

  state(): number {
    if (!this.ready) return MEDIA_STATE.UNSTARTED;
    if (this.ended) return MEDIA_STATE.ENDED;
    return this.playing ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
  }

  // Only some Vimeo videos allow speed changes; once one refuses, small drifts are left alone.
  setRate(r: number): void {
    if (!this.ready || this.noRate || r === this.r) return;
    this.p!
      .setPlaybackRate(r)
      .then(() => {
        this.r = r;
      })
      .catch(() => {
        this.noRate = true;
      });
  }

  rate(): number {
    return this.r;
  }

  setVolume(v: number | string): void {
    if (this.ready) this.p!.setVolume(Math.max(0, Math.min(1, Number(v) / 100))).catch(() => {});
  }

  setMuted(m: boolean): void {
    if (this.ready) this.p!.setMuted(!!m).catch(() => {});
  }

  setCaptions(on: boolean): void {
    super.setCaptions(on);
    this.applyCaptions();
  }

  /** Vimeo's own captions: an English track when there is one, else the first; or none. */
  applyCaptions(): void {
    if (!this.ready || this.destroyed) return;
    const p = this.p!;
    if (!this.captions) {
      p.disableTextTrack().catch(() => {});
      return;
    }
    p.getTextTracks()
      .then(tracks => {
        if (this.destroyed || !this.captions || !tracks || !tracks.length) return;
        const t = tracks.find(x => /^en/i.test(x.language || '')) || tracks[0];
        return p.enableTextTrack(t.language, t.kind);
      })
      .catch(() => {});
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.showTimer);
    if (this.p) this.p.destroy().catch(() => {});
    this.div.remove();
  }
}
