// Player adapter for Streamable clips, in Streamable's own embedded player (its rules ask web pages
// to use that), run by the messages it answers (https://github.com/embedly/player.js).

import type { DetectedMedia } from '../shared';
import { WidgetSource } from './music-widgets';
import type { MediaSourceOptions } from './types';

const SITE = 'https://streamable.com';
const ASK_EVERY_MS = 1000;
/** A paused clip this near its end has ended. */
const END_S = 0.5;

interface StreamableMessage {
  context?: string;
  event?: string;
  value?: unknown;
}

/** A Streamable clip. */
export class StreamableSource extends WidgetSource {
  length: number;
  at?: number;
  askTimer?: ReturnType<typeof setInterval>;
  onMessage: (e: MessageEvent) => void;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts, `${SITE}/e/${media.id}`);
    this.length = 0;
    this.onMessage = e => {
      if (this.destroyed || e.origin !== SITE || e.source !== this.frame.contentWindow) return;
      let msg: StreamableMessage | null = null;
      try {
        msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch (err) {}
      if (msg && msg.context === 'player.js') this.heardBack(msg);
    };
    window.addEventListener('message', this.onMessage);
    this.waitForLoad('Streamable');
  }

  private tell(method: string, value?: unknown): void {
    const frame = this.frame.contentWindow;
    if (frame) frame.postMessage(JSON.stringify({ context: 'player.js', version: '0.0.11', method, value, listener: method }), SITE);
  }

  private heardBack(msg: StreamableMessage): void {
    if (msg.event === 'ready') {
      if (this.ready) return;
      this.tell('addEventListener', 'timeupdate');
      // Its own page plays a clip over and over.
      this.tell('setLoop', false);
      this.begin();
      // It doesn't always say when it pauses or ends, so it's asked.
      this.askTimer = setInterval(() => {
        if (!this.reported) this.tell('getDuration');
        this.tell('getPaused');
      }, ASK_EVERY_MS);
    } else if (msg.event === 'timeupdate') {
      const v = (msg.value || {}) as { seconds?: unknown; duration?: unknown };
      const seconds = Number(v.seconds);
      this.setLength(v.duration);
      if (!isFinite(seconds)) return;
      // Its time moves on only once it really plays: it isn't paused while it still loads.
      if (!this.playing && !this.wantPaused && this.at !== undefined && seconds > this.at && seconds - this.at < 2) this.setState(true);
      this.at = seconds;
      this.progress(seconds);
    } else if (msg.event === 'getDuration') {
      this.setLength(msg.value);
    } else if (msg.event === 'getPaused' && msg.value === true) {
      const ended = this.length > 0 && this.at !== undefined && this.at >= this.length - END_S;
      if (this.playing || ended !== !!this.ended) this.setState(false, ended);
    }
  }

  private setLength(seconds: unknown): void {
    const n = Number(seconds);
    if (!(n > 0) || !isFinite(n)) return;
    this.length = n;
    this.reportDuration(n);
  }

  protected start(): void {
    this.tell('play');
  }
  protected stop(): void {
    this.tell('pause');
  }
  protected goTo(seconds: number): void {
    this.at = undefined;
    this.tell('setCurrentTime', seconds);
  }
  protected applyVolume(): void {
    const v = this.heard();
    this.tell('setVolume', v);
    this.tell(v > 0 ? 'unmute' : 'mute');
  }

  destroy(): void {
    clearInterval(this.askTimer);
    window.removeEventListener('message', this.onMessage);
    super.destroy();
  }
}
