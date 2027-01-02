// Player adapter for Bilibili videos played in Bilibili's own embed iframe.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { MediaSourceOptions } from './types';

/**
 * Player adapter for a Bilibili video, in Bilibili's own embed player (player.bilibili.com), in a
 * frame on the player page: when viewed directly in a browser, and in a world when Bilibili's page
 * couldn't be the screen itself (in a world it normally is, run by a script on it: see
 * native-video.js PageVideo). In a
 * frame, the player takes no commands from the page around it, only where to start (t=) and whether to start
 * muted, in its address. So this keeps the video's time itself: pausing takes the embed away and
 * shows the video's picture, and playing, seeking and muting load it again at the time it should
 * be at. Its sound can't be turned down, only muted (volume 0 mutes it). A cover over it keeps a
 * click from pausing the video on one screen only.
 */
export class BilibiliSource extends BaseMediaSource {
  media: DetectedMedia;
  muted: boolean;
  volume: number;
  t: number;
  tAt: number;
  running: boolean;
  box: HTMLDivElement;
  picture?: HTMLImageElement;
  cover: HTMLDivElement;
  frame?: HTMLIFrameElement | null;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts);
    this.media = media;
    this.muted = !!opts.muted;
    this.volume = Number(opts.volume);
    this.t = Math.max(0, Number(opts.start) || 0);
    this.tAt = performance.now();
    this.running = false; // whether the time moves: the embed is there and playing
    const box = (this.box = document.createElement('div'));
    Object.assign(box.style, {
      position: 'relative',
      width: '100%',
      height: '100%',
      background: '#000',
      overflow: 'hidden'
    });
    if (opts.thumbnail) {
      // Bilibili's picture server refuses pictures asked for from other sites' pages.
      const img = (this.picture = document.createElement('img'));
      img.referrerPolicy = 'no-referrer';
      img.src = opts.thumbnail.replace(/@\d+w_\d+h\.jpg$/, '');
      Object.assign(img.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        objectFit: 'contain'
      });
      box.appendChild(img);
    }
    // A phone gets Bilibili's mobile player, which waits for a tap to start (and from the start):
    // that's left to the viewer there, so the cover is left off.
    const ua = navigator.userAgent || '';
    const cover = (this.cover = document.createElement('div'));
    if (!(/AppleWebKit.*Mobile/.test(ua) && !/Domono/.test(ua))) {
      Object.assign(cover.style, { position: 'absolute', inset: '0', zIndex: '2' });
      box.appendChild(cover);
    }
    opts.container.appendChild(box);
    this.ready = true;
    this.load(this.t);
  }

  /** The embed player's address, starting at `at` seconds. */
  embedLink(at: number): string {
    const id = this.media.id!;
    const key = /^av/i.test(id) ? `aid=${id.slice(2)}` : `bvid=${encodeURIComponent(id)}`;
    const muted = this.muted || this.volume <= 0;
    return (
      `https://player.bilibili.com/player.html?${key}&p=${this.media.part || 1}&t=${Math.max(0, at).toFixed(1)}` +
      `&autoplay=1&danmaku=0&high_quality=1&muted=${muted ? 1 : 0}`
    );
  }

  /** (Re)loads the embed, playing from `at`. */
  load(at: number): void {
    this.unload();
    const f = (this.frame = document.createElement('iframe'));
    f.src = this.embedLink(at);
    // No fullscreen: on an in-world screen it leaves the player blank until the space is rejoined.
    f.allow = 'autoplay';
    f.allowFullscreen = false;
    Object.assign(f.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      border: '0',
      zIndex: '1'
    });
    this.box.insertBefore(f, this.cover.parentNode ? this.cover : null);
    this.t = Math.max(0, at);
    this.tAt = performance.now();
    this.running = true;
  }

  unload(): void {
    if (this.frame) {
      this.frame.remove();
      this.frame = null;
    }
  }

  play(): void {
    this.wantPaused = false;
    if (!this.frame) this.load(this.t);
  }

  pause(): void {
    this.wantPaused = true;
    if (!this.frame) return;
    this.t = this.time();
    this.running = false;
    this.unload();
  }

  seek(t: number): void {
    t = Math.max(0, Number(t) || 0);
    // Paused, a seek only moves where it will start, so even a small one (karaoke's 0.25 s nudge) counts.
    if (!this.frame) {
      this.t = t;
      this.tAt = performance.now();
      return;
    }
    // Playing, each seek reloads the embed, so one to about where it is already is left alone.
    if (Math.abs(t - this.time()) < 1.5) return;
    if (this.frame) this.load(t);
    else {
      this.t = t;
      this.tAt = performance.now();
    }
  }

  time(): number {
    return this.running ? this.t + (performance.now() - this.tAt) / 1000 : this.t;
  }

  state(): number {
    return this.frame ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
  }

  setVolume(v: number | string): void {
    const was = this.muted || this.volume <= 0;
    this.volume = Number(v);
    if (this.frame && was !== (this.muted || this.volume <= 0)) this.load(this.time());
  }

  setMuted(m: boolean): void {
    if (!!m === this.muted) return;
    const was = this.muted || this.volume <= 0;
    this.muted = !!m;
    if (this.frame && was !== (this.muted || this.volume <= 0)) this.load(this.time());
  }

  destroy(): void {
    this.destroyed = true;
    this.unload();
    this.box.remove();
  }
}
