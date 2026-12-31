// Bilibili embed URL builder and PageVideo adapter exposing a BS Browser's video page
// with the same interface as Unity's BanterVideoPlayer (time, volume, PlayToggle, state reads).

import type { BSBrowserComponent, BSBrowserMessageEvent, BSGameObject, DetectedMedia } from '../shared';
import { AM_HOOK_SCRIPT } from './am-hook';
import { AUDIOMACK_SCRIPT, BILIBILI_SCRIPT } from './constants';
import type { PageVideoLike, PageVideoReported, PageVideoWant, StatePropName, TimerHandle } from './types';

interface BiliPageMessage {
  from?: unknown;
  type?: unknown;
  ready?: unknown;
  dur?: unknown;
  paused?: unknown;
  ended?: unknown;
  seekN?: unknown;
  t?: unknown;
  blocked?: unknown;
}

/** Bilibili's embed page for a detected video, paused at its start (PageVideo starts it). */
export function bilibiliEmbed(media: DetectedMedia): string {
  const id = String(media.id || '');
  const key = /^av/i.test(id) ? `aid=${id.slice(2)}` : `bvid=${encodeURIComponent(id)}`;
  return `https://player.bilibili.com/player.html?${key}&p=${media.part || 1}&autoplay=0&danmaku=0&high_quality=1`;
}

/** Audiomack's embed page for a song. */
export function audiomackEmbed(media: DetectedMedia): string {
  return `https://audiomack.com/embed/${String(media.id || '').replace('/', '/song/')}`;
}

/**
 * A web page's video as the world's video player would be (time, volume, PlayToggle, and the
 * state readState reads), for a video that plays as the screen's own page: a Bilibili video, in
 * Bilibili's embed page in a BS Browser, run by BILIBILI_SCRIPT, or an Audiomack song in
 * Audiomack's, run by AUDIOMACK_SCRIPT. The page is sent what's wanted
 * every couple of seconds as well as on each change, so a reloaded page catches up.
 */
export class PageVideo implements PageVideoLike {
  script: string;
  go: BSGameObject;
  component: BSBrowserComponent;
  want: PageVideoWant;
  reported: PageVideoReported;
  t: number;
  seekAt: number;
  scriptIn: boolean;
  clickedAt: number;
  hellos: number;
  timer?: TimerHandle;
  destroyed?: boolean;
  onFresh?: () => void;

  constructor(go: BSGameObject, component: BSBrowserComponent, volume: number, play: boolean, type = 'bilibili') {
    this.script = type === 'amhook' ? AM_HOOK_SCRIPT : type === 'audiomack' ? AUDIOMACK_SCRIPT : BILIBILI_SCRIPT;
    this.go = go;
    this.component = component;
    this.want = { play: !!play, volume: Number(volume) || 0, seek: 0, seekN: 0 };
    this.reported = { ready: false, t: 0, dur: 0, paused: true, ended: false };
    this.t = 0;
    this.seekAt = -Infinity;
    this.scriptIn = false;
    this.clickedAt = -Infinity;
    this.hellos = 0;
    go.On('browser-message', e => this.onMessage(e));
    this.tick();
  }

  get time(): number {
    return this.t;
  }

  set time(t: number) {
    this.t = Math.max(0, Number(t) || 0);
    this.want.seek = this.t;
    this.want.seekN++;
    this.seekAt = performance.now();
    this.reported.ended = false; // until the page says so again, from where it went
    this.push();
  }

  get volume(): number {
    return this.want.volume;
  }

  set volume(v: number) {
    this.want.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this.push();
  }

  /** Plays if it says it's paused, and pauses if it says it's playing (as the world's player does). */
  PlayToggle(): void {
    this.setPlaying(!this.read('isPlaying'));
  }

  /** Asks the page to play or pause, whatever it last reported (applyPaused uses this). */
  setPlaying(play: boolean): void {
    this.want.play = !!play;
    this.push();
  }

  /** Whether it's been asked to play. */
  wants(): boolean {
    return this.want.play;
  }

  WatchProperties(): void {}

  /** What readState asks for: isPlaying, isPrepared or duration. */
  read(name: StatePropName): boolean | number | undefined {
    const r = this.reported;
    if (name === 'isPlaying') return r.ready && !r.paused && !r.ended;
    if (name === 'isPrepared') return r.ready;
    if (name === 'duration') return r.dur;
    return undefined;
  }

  /** The page's picture as a texture second screens (and so the Video Walls) can show. */
  textureId(): string | null {
    const id = this.component && this.component.unityId;
    return id != null && id !== '' ? `asset_browser_${id}` : null;
  }

  run(scripts: string[]): void {
    if (this.destroyed) return;
    const actions = scripts.map(s => ({ actionType: 'runscript', strParam1: s }));
    try {
      if (this.component.RunActions) this.component.RunActions(JSON.stringify({ actions }));
    } catch (e) {}
  }

  setScript(): string {
    return `window.__fvpBili&&window.__fvpBili.set(${JSON.stringify(this.want)})`;
  }

  push(): void {
    this.run([this.setScript()]);
  }

  /** The whole script until the page says it has it, then what's wanted (and whether it's lost it). */
  tick(): void {
    if (this.destroyed) return;
    const scripts: string[] = [];
    if (!this.scriptIn) scripts.push(this.script);
    scripts.push(
      `window.__fvpBili?window.__fvpBili.set(${JSON.stringify(this.want)}):(window.O&&O.sendMessage&&O.sendMessage('app','{"from":"fvp-bili","type":"gone"}'))`
    );
    this.run(scripts);
    this.timer = setTimeout(() => this.tick(), this.scriptIn ? 2000 : 1000);
  }

  onMessage(e: BSBrowserMessageEvent | null | undefined): void {
    let raw: unknown = e && e.detail;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch (err) {
        return;
      }
    }
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as BiliPageMessage;
    if (msg.from !== 'fvp-bili' || this.destroyed) return;
    if (msg.type === 'hello') {
      this.scriptIn = true;
      this.push();
      // A page loaded again (not the first): it starts over, so the screen goes to where the world is.
      if (this.hellos++ && typeof this.onFresh === 'function') this.onFresh();
      return;
    }
    if (msg.type === 'gone') {
      this.scriptIn = false;
      return;
    }
    if (msg.type !== 'state') return;
    const r = this.reported;
    r.ready = msg.ready === true;
    r.dur = Number(msg.dur) > 0 ? Number(msg.dur) : 0;
    r.paused = msg.paused !== false;
    // An end only counts from after our last seek (seekN says which seek the page had applied).
    r.ended = msg.ended === true && Number(msg.seekN) === this.want.seekN;
    // Its time, except a report from before a seek of ours reached it.
    const t = Number(msg.t);
    if (Number.isFinite(t) && (performance.now() - this.seekAt > 1500 || Math.abs(t - this.want.seek) < 1.5)) {
      this.t = Math.max(0, t);
    }
    // The browser wants a gesture before it plays sound: a click on the page's cover is one (at
    // most every few seconds, while it should be playing and isn't).
    if (msg.blocked && this.want.play && r.paused && performance.now() - this.clickedAt > 4000) {
      this.clickedAt = performance.now();
      console.log(`[NativeScreen] The page couldn't start playing (${msg.blocked}), so it gets a click.`);
      const [w, h] = [Number(this.component.pageWidth) || 1280, Number(this.component.pageHeight) || 720];
      try {
        if (this.component.RunActions) {
          this.component.RunActions(
            JSON.stringify({
              actions: [{ actionType: 'click2d', numParam1: Math.round(w / 2), numParam2: Math.round(h / 2) }]
            })
          );
        }
      } catch (err) {}
    }
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.timer);
  }
}
