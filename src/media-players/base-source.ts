// Abstract base class for non-YouTube media source player adapters.

import type { RadioCard } from './radio-card';
import type { BaseMediaSourceOptions, MediaSourceOptions } from './types';

/**
 * Abstract base class for non-YouTube media source player adapters.
 */
export abstract class BaseMediaSource<TOpts extends BaseMediaSourceOptions = MediaSourceOptions> {
  opts: TOpts;
  captions: boolean;
  wantPaused: boolean;
  live: boolean;
  ready: boolean;
  reported?: boolean;
  destroyed?: boolean;
  radioCard?: RadioCard | null;

  constructor(opts: TOpts) {
    this.opts = opts; // { container, link, start, volume, muted, captions, onDuration, onError }
    this.captions = opts.captions !== false;
    this.wantPaused = false;
    this.live = false;
    this.ready = false;
  }

  /** Sets playback rate. */
  setRate(r: number): void {
    void r;
  }

  /** Gets playback rate. */
  rate(): number {
    return 1;
  }

  /** Checks if media is a live stream. */
  isLive(): boolean {
    return this.live;
  }

  /**
   * Shows or hides the video's own captions, where the player has any (English when there is a
   * choice). Players without captions ignore it.
   */
  setCaptions(on: boolean): void {
    this.captions = !!on;
  }

  /**
   * Reports discovered media duration to host/server.
   */
  reportDuration(seconds: number): void {
    if (seconds > 0 && isFinite(seconds) && !this.reported) {
      this.reported = true;
      this.opts.onDuration!(seconds);
    }
  }

  abstract play(): void;
  abstract pause(): void;
  abstract seek(t: number): void;
  abstract time(): number;
  abstract state(): number;
  abstract setVolume(v: number | string): void;
  abstract setMuted(m: boolean): void;
  abstract destroy(): void;
}
