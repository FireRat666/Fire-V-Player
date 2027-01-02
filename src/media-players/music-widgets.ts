// Player adapters for SoundCloud and Mixcloud, in their own embedded players, run by their
// official widget APIs.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { MixcloudWidget, SoundCloudWidget } from './external';
import { loadMediaScript } from './scripts';
import type { MediaSourceOptions } from './types';

/** How long a player that was asked to play gets before it's taken to need a click. */
const CLICK_AFTER_MS = 4000;
/** How often its middle is clicked before it's left to the viewer, whose puzzle those clicks would spoil. */
const CLICKS = 3;
/** How long a site's player gets to load before the viewer may click it: it may be checking they aren't a bot. */
const SHOW_AFTER_MS = 15000;
const LOAD_TIMEOUT_MS = 60000;
const MIXCLOUD_PLAYER = 'https://player-widget.mixcloud.com';

/** What both have in common: a frame, and the time the site's player last said. */
export abstract class WidgetSource extends BaseMediaSource {
  frame: HTMLIFrameElement;
  cover: HTMLDivElement;
  t: number;
  tAt: number;
  playing: boolean;
  ended?: boolean;
  /** Where it was sent before it first played. */
  early?: number;
  played?: boolean;
  volume: number;
  muted: boolean;
  clickTimer?: ReturnType<typeof setInterval>;
  showTimer?: ReturnType<typeof setTimeout>;
  loadTimer?: ReturnType<typeof setTimeout>;

  constructor(opts: MediaSourceOptions, src: string) {
    super(opts);
    this.t = opts.start || 0;
    this.tAt = performance.now();
    this.playing = false;
    this.volume = Number(opts.volume);
    this.muted = !!opts.muted;
    const f = (this.frame = document.createElement('iframe'));
    f.src = src;
    f.allow = 'autoplay; encrypted-media';
    Object.assign(f.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0' });
    opts.container.appendChild(f);
    // Nobody's click pauses or seeks one screen only. A click on it is a gesture that lets it play.
    const cover = (this.cover = document.createElement('div'));
    Object.assign(cover.style, { position: 'absolute', inset: '0' });
    cover.addEventListener('click', () => {
      if (!this.wantPaused) this.start();
    });
    opts.container.appendChild(cover);
  }

  /** The site's player is there: it goes where it should be. */
  protected begin(): void {
    clearTimeout(this.loadTimer);
    clearTimeout(this.showTimer);
    this.ready = true;
    this.setVolume(this.volume);
    if (this.t > 0) {
      this.early = this.t;
      this.goTo(this.t);
    }
    if (!this.wantPaused) this.start();
    let clicks = 0;
    this.clickTimer = setInterval(() => {
      if (this.playing) clicks = 0;
      if (this.wantPaused || this.playing || this.ended) return;
      if (++clicks <= CLICKS) this.opts.requestClick();
      else if (clicks === CLICKS + 1) this.showPage();
    }, CLICK_AFTER_MS);
  }

  /** The site's player didn't start, so the viewer gets to click it, until it plays. */
  protected showPage(): void {
    this.cover.style.display = 'none';
    if (this.opts.showPage) this.opts.showPage();
  }

  protected waitForLoad(site: string): void {
    this.showTimer = setTimeout(() => {
      if (!this.destroyed && !this.ready) this.showPage();
    }, SHOW_AFTER_MS);
    this.loadTimer = setTimeout(() => {
      if (!this.destroyed && !this.ready) this.opts.onError(`${site}'s player didn't load.`);
    }, LOAD_TIMEOUT_MS);
  }

  /** Where the site's player says it is. One that ignored a move made before it played is moved again, once. */
  protected progress(seconds: number): void {
    const want = this.early;
    this.early = undefined;
    if (want !== undefined && Math.abs(seconds - want) > 3) {
      this.goTo(want);
      return;
    }
    this.moved(seconds);
  }

  protected moved(seconds: number): void {
    this.t = seconds;
    this.tAt = performance.now();
  }

  protected setState(playing: boolean, ended = false): void {
    if (this.playing && !playing) this.t = this.time();
    this.playing = playing;
    if (playing) {
      this.played = true;
      this.cover.style.display = '';
    }
    this.ended = ended;
    this.tAt = performance.now();
  }

  protected heard(): number {
    return this.muted ? 0 : Math.max(0, Math.min(100, this.volume || 0));
  }

  protected abstract start(): void;
  protected abstract stop(): void;
  protected abstract goTo(seconds: number): void;
  protected abstract applyVolume(): void;

  play(): void {
    this.wantPaused = false;
    if (this.ready) this.start();
  }

  pause(): void {
    this.wantPaused = true;
    if (this.ready) this.stop();
  }

  seek(t: number): void {
    this.moved(Math.max(0, Number(t) || 0));
    this.ended = false;
    if (this.early !== undefined || !this.played) this.early = this.t;
    if (this.ready) this.goTo(this.t);
  }

  time(): number {
    return this.playing ? this.t + (performance.now() - this.tAt) / 1000 : this.t;
  }

  state(): number {
    if (!this.ready) return MEDIA_STATE.UNSTARTED;
    if (this.ended) return MEDIA_STATE.ENDED;
    return this.playing ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
  }

  setVolume(v: number | string): void {
    this.volume = Number(v);
    if (this.ready) this.applyVolume();
  }

  setMuted(m: boolean): void {
    this.muted = !!m;
    if (this.ready) this.applyVolume();
  }

  destroy(): void {
    this.destroyed = true;
    clearInterval(this.clickTimer);
    clearTimeout(this.loadTimer);
    clearTimeout(this.showTimer);
    this.frame.remove();
    this.cover.remove();
  }
}

/** Whether this browser has a copy protection SoundCloud uses (Widevine, or FairPlay in Safari). */
async function canUnlock(): Promise<boolean> {
  const sound = [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }];
  for (const [system, type] of [['com.widevine.alpha', 'cenc'], ['com.apple.fps', 'sinf']]) {
    try {
      await navigator.requestMediaKeySystemAccess(system, [{ initDataTypes: [type], audioCapabilities: sound }]);
      return true;
    } catch (e) {}
  }
  return false;
}

/**
 * A SoundCloud song. Most of what labels post there plays only 30 seconds to anyone who isn't
 * subscribed, or is copy-protected, which only some browsers can play. What anyone else posts plays.
 */
export class SoundCloudSource extends WidgetSource {
  w?: SoundCloudWidget;
  pollTimer?: ReturnType<typeof setInterval>;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    const link = encodeURIComponent(`https://soundcloud.com/${media.id}`);
    super(opts, `https://w.soundcloud.com/player/?url=${link}&visual=true&auto_play=false&hide_related=true&show_comments=false&show_reposts=false`);
    this.waitForLoad('SoundCloud');
    loadMediaScript('soundcloud')
      .then(() => {
        if (this.destroyed) return;
        const w = (this.w = window.SC!.Widget(this.frame));
        w.bind('ready', () => {
          if (this.destroyed || this.ready) return;
          this.begin();
          this.pollTimer = setInterval(() => this.poll(), 1000);
          w.getDuration(ms => this.reportDuration(ms / 1000));
          w.getCurrentSound(sound => {
            if (this.destroyed || !sound) return;
            if (sound.policy === 'SNIP') opts.onError('SoundCloud only gives a 30 second preview of this song. Try another upload of it.', true);
            else if (sound.policy === 'BLOCK') opts.onError("SoundCloud doesn't allow this song in your country.");
            const kinds = (sound.media && sound.media.transcodings) || [];
            if (sound.policy !== 'BLOCK' && kinds.length && kinds.every(k => /encrypted/.test(String(k.format && k.format.protocol)))) {
              canUnlock().then(can => {
                if (!can && !this.destroyed) opts.onError('SoundCloud copy-protects this song, so it can\'t play here. Try another upload of it, or Audiomack.');
              });
            }
          });
        });
        w.bind('playProgress', e => this.progress(e.currentPosition / 1000));
        w.bind('play', () => this.setState(true));
        w.bind('pause', () => this.setState(false));
        w.bind('finish', () => this.setState(false, true));
        w.bind('error', () => {
          if (!this.destroyed) opts.onError("SoundCloud couldn't play this song. Its owner may not allow it on other sites.");
        });
      })
      .catch((err: Error) => opts.onError(err.message));
  }

  /** Its events don't always come (the first song's, mostly), so it's asked as well. */
  poll(): void {
    this.w!.isPaused(paused => {
      if (this.destroyed || paused !== this.playing) return;
      this.setState(!paused, paused && this.ended);
    });
    this.w!.getPosition(ms => {
      if (!this.destroyed && this.playing) this.progress(ms / 1000);
    });
  }

  protected start(): void {
    this.w!.play();
  }
  protected stop(): void {
    this.w!.pause();
  }
  protected goTo(seconds: number): void {
    this.w!.seekTo(Math.round(seconds * 1000));
  }
  protected applyVolume(): void {
    this.w!.setVolume(this.heard());
  }

  destroy(): void {
    clearInterval(this.pollTimer);
    super.destroy();
  }
}

/** A Mixcloud show. */
export class MixcloudSource extends WidgetSource {
  w?: MixcloudWidget;
  loaded?: boolean;
  askTimer?: ReturnType<typeof setInterval>;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts, `${MIXCLOUD_PLAYER}/widget/iframe/?feed=${encodeURIComponent(`/${media.id}/`)}&hide_tracklist=1`);
    this.waitForLoad('Mixcloud');
    this.frame.addEventListener('load', () => {
      this.loaded = true;
    });
    loadMediaScript('mixcloud')
      .then(() => {
        if (this.destroyed) return;
        const w = (this.w = window.Mixcloud!.PlayerWidget(this.frame));
        // The API asks the frame what it can do once, as it's made, and the frame says nothing until
        // it's asked: asked again until it answers, as it may not have loaded by then.
        this.askTimer = setInterval(() => {
          const frame = this.frame.contentWindow;
          if (this.loaded && frame) frame.postMessage(JSON.stringify({ type: 'getApi' }), MIXCLOUD_PLAYER);
        }, 500);
        return w.ready.then(async () => {
          clearInterval(this.askTimer);
          // An answer to a second asking makes the events anew, so those are waited out.
          await new Promise(done => setTimeout(done, 400));
          if (this.destroyed) return;
          w.events.progress.on(at => {
            if (this.playing) this.progress(at); // it reports 0 as it loads
          });
          w.events.play.on(() => this.setState(true));
          w.events.pause.on(() => this.setState(false));
          w.events.ended.on(() => this.setState(false, true));
          w.events.error.on(() => {
            if (!this.destroyed) opts.onError("Mixcloud couldn't play this show.");
          });
          this.begin();
          w.getDuration().then(d => this.reportDuration(d)).catch(() => {});
        });
      })
      .catch((err: Error) => opts.onError(err.message));
  }

  protected start(): void {
    this.w!.play().catch(() => {});
  }
  protected stop(): void {
    this.w!.pause().catch(() => {});
  }
  // Mixcloud refuses some seeks (going back in a show, without its subscription).
  protected goTo(seconds: number): void {
    this.w!.seek(seconds)
      .then(ok => {
        if (ok === false && this.w) return this.w.getPosition().then(at => this.moved(at));
      })
      .catch(() => {});
  }
  protected applyVolume(): void {
    if (typeof this.w!.setVolume === 'function') this.w!.setVolume(this.heard() / 100);
  }

  destroy(): void {
    clearInterval(this.askTimer);
    super.destroy();
  }
}
