// Player adapter for Twitch clips embedded via iframe.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import { twitchHost, twitchParents } from './twitch-helpers';
import type { MediaSourceOptions } from './types';

/**
 * Player adapter for Twitch clips embedded via iframe.
 */
export class TwitchClipSource extends BaseMediaSource {
  clip: string;
  muted: boolean;
  startedAt: number;
  frame?: HTMLIFrameElement;
  toldMute?: boolean;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts);
    this.live = true; // nothing to sync
    this.clip = media.clip!;
    this.muted = !!opts.muted;
    this.startedAt = performance.now();
    this.load();
  }

  load(): void {
    if (this.frame) this.frame.remove();
    const f = (this.frame = document.createElement('iframe'));
    f.src = `https://clips.twitch.tv/embed?clip=${encodeURIComponent(this.clip)}&${twitchParents()
      .map(h => `parent=${encodeURIComponent(h)}`)
      .join('&')}&autoplay=true&muted=${this.muted}`;
    f.allow = 'autoplay; fullscreen';
    Object.assign(f.style, {
      width: '100%',
      height: '100%',
      border: '0',
      display: 'block',
      background: '#000',
      pointerEvents: 'auto'
    });
    twitchHost(this.opts.container).appendChild(f);
    this.ready = true;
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
    return MEDIA_STATE.PLAYING;
  }

  setVolume(): void {}

  setMuted(m: boolean): void {
    if (!!m === this.muted) return;
    this.muted = !!m;
    if (!this.toldMute) {
      this.toldMute = true;
      this.opts.onError("Twitch clips can't be muted or turned down here.", true); // a notice: it plays on
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.frame) this.frame.remove();
  }
}
