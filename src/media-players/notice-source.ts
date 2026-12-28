// Fallback display source shown when an untrusted or unrated media link is rejected.

import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { BaseMediaSourceOptions } from './types';

/**
 * Fallback display source shown when an untrusted media link is rejected.
 */
export class NoticeSource extends BaseMediaSource<BaseMediaSourceOptions> {
  el: HTMLDivElement;

  constructor(opts: BaseMediaSourceOptions, text: string) {
    super(opts);
    this.live = true;
    this.ready = true;
    const d = (this.el = document.createElement('div'));
    d.textContent = text;
    Object.assign(d.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      width: '100%',
      height: '100%',
      padding: '0 10%',
      boxSizing: 'border-box',
      color: '#ddd',
      background: '#000',
      font: '4vw sans-serif'
    });
    opts.container.appendChild(d);
  }

  play(): void {}
  pause(): void {}
  seek(): void {}
  time(): number {
    return 0;
  }
  state(): number {
    return MEDIA_STATE.PAUSED;
  }
  setVolume(): void {}
  setMuted(): void {}
  destroy(): void {
    this.el.remove();
  }
}
