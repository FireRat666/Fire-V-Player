// Player adapter for still pictures (.jpg, .png, .gif, etc.) displayed on screen.

import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { MediaSourceOptions } from './types';

/**
 * A picture (a .jpg, .png, .gif...), shown on the screen until the host moves on. It has no
 * length, sound or time, so it shows as a live stream does: nothing to sync, pause or turn down.
 */
export class ImageSource extends BaseMediaSource {
  el: HTMLImageElement;

  constructor(opts: MediaSourceOptions) {
    super(opts);
    this.live = true;
    const img = (this.el = document.createElement('img'));
    // Not saying which page it's shown on: many sites refuse their pictures to other sites' pages.
    img.referrerPolicy = 'no-referrer';
    img.alt = '';
    Object.assign(img.style, {
      width: '100%',
      height: '100%',
      objectFit: 'contain',
      background: '#000',
      display: 'block'
    });
    img.addEventListener('load', () => {
      this.ready = true;
    });
    img.addEventListener('error', () => {
      if (!this.destroyed) {
        opts.onError("Couldn't show this image. The link may be wrong, or the site may not allow it here.");
      }
    });
    img.src = opts.link;
    opts.container.appendChild(img);
  }

  play(): void {}
  pause(): void {}
  seek(): void {}
  time(): number {
    return 0;
  }
  state(): number {
    return this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING;
  }
  setVolume(): void {}
  setMuted(): void {}
  destroy(): void {
    this.destroyed = true;
    this.el.remove();
  }
}
