// Player adapter for VDO.Ninja streams embedded via iframe.

import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { MediaSourceOptions } from './types';

/**
 * Player adapter for VDO.Ninja streams embedded via iframe.
 */
export class VdoNinjaSource extends BaseMediaSource {
  muted: boolean;
  volume: number | string;
  startedAt: number;
  frame: HTMLIFrameElement;
  kick?: ReturnType<typeof setTimeout>;

  constructor(opts: MediaSourceOptions) {
    super(opts);
    this.live = true;
    this.muted = !!opts.muted;
    this.volume = opts.volume;
    this.startedAt = performance.now();
    const f = (this.frame = document.createElement('iframe'));
    f.src = VdoNinjaSource.embedLink(opts.link);
    // No fullscreen: on an in-world screen it leaves the player blank until the space is rejoined.
    f.allow = 'autoplay';
    f.allowFullscreen = false;
    Object.assign(f.style, { width: '100%', height: '100%', border: '0' });
    f.addEventListener('load', () => {
      this.ready = true;
      this.sendSettings();
      // Browsers may hold its sound back until the page is clicked, so click it once.
      this.kick = setTimeout(() => {
        if (!this.destroyed) opts.requestClick();
      }, 4000);
    });
    opts.container.appendChild(f);
  }

  /**
   * Adds nocontrols and cleanoutput to a VDO.Ninja link, unless it already has them.
   * cleanoutput also turns off VDO.Ninja's right-click menu, which the click that unlocks
   * the sound opened on Quest (it arrives there as a long press).
   */
  static embedLink(link: string): string {
    link = String(link);
    const hash = link.indexOf('#');
    let base = hash < 0 ? link : link.slice(0, hash);
    const tail = hash < 0 ? '' : link.slice(hash);
    const has = (...names: string[]) => names.some(n => new RegExp(`[?&]${n}(=|&|$)`).test(base));
    const add = (name: string) => {
      base += (base.includes('?') ? '&' : '?') + name;
    };
    if (!has('nocontrols')) add('nocontrols');
    if (!has('cleanoutput', 'clean', 'cleanish')) add('cleanoutput');
    return base + tail;
  }

  /**
   * Dispatches a message to the VDO.Ninja iframe window via postMessage.
   */
  post(msg: Record<string, number | boolean>): void {
    try {
      this.frame.contentWindow!.postMessage(msg, '*');
    } catch (e) {}
  }

  sendSettings(): void {
    this.post({ volume: Math.max(0, Math.min(1, Number(this.volume) / 100)) });
    this.post({ mute: this.muted });
  }

  play(): void {
    this.wantPaused = false;
  }

  pause(): void {
    this.wantPaused = true;
  }

  seek(): void {}

  time(): number {
    return (performance.now() - this.startedAt) / 1000;
  }

  state(): number {
    return this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING;
  }

  setVolume(v: number | string): void {
    this.volume = v;
    if (this.ready) this.post({ volume: Math.max(0, Math.min(1, Number(v) / 100)) });
  }

  setMuted(m: boolean): void {
    this.muted = !!m;
    if (this.ready) this.post({ mute: this.muted });
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.kick);
    this.frame.remove();
  }
}
