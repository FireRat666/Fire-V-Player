// Player adapter for live Twitch channels and recorded Twitch VODs, reusing the shared twitchEmbed.

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { MEDIA_STATE } from './constants';
import type { TwitchPlayerInstance, TwitchPlayerOptions } from './external';
import { loadMediaScript } from './scripts';
import {
  logTwitchSeen,
  twitchEmbed,
  twitchHost,
  twitchParents,
  twitchTime,
  twitchVisibility
} from './twitch-helpers';
import type { MediaSourceOptions, TwitchOwner } from './types';

/**
 * Player adapter for live Twitch channels and recorded Twitch VODs.
 *
 * After pause() the embed sits in "Idle", and neither play(), seek() nor setVideo() brings it
 * back; reloading its iframe with autoplay=true does. So whenever playback is asked for, it gets a
 * moment to start, and if it hasn't the iframe is reloaded. A simulated click on the screen is the
 * last resort.
 */
export class TwitchSource extends BaseMediaSource implements TwitchOwner {
  media: DetectedMedia;
  channel: string;
  video: string;
  key: string;
  muted: boolean;
  volume: number | string;
  playing: boolean;
  pendingSeek: number;
  posBase!: number;
  posAt!: number;
  seekOnPlay?: boolean;
  ended?: boolean;
  offline?: boolean;
  kick?: ReturnType<typeof setTimeout> | null;
  step?: number;
  unmuted?: number;
  reloaded?: boolean;
  clicks?: number;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts);
    this.media = media;
    this.live = !!media.channel;
    this.channel = media.channel || '';
    this.video = media.video ? 'v' + String(media.video).replace(/^v/, '') : '';
    this.key = this.live ? 'c:' + this.channel : 'v:' + this.video;
    this.muted = !!opts.muted;
    this.volume = opts.volume;
    this.playing = false;
    this.pendingSeek = this.live ? 0 : Math.max(0, opts.start || 0);
    this.setPos(this.pendingSeek);
    loadMediaScript('twitch')
      .then(() => {
        if (this.destroyed) return;
        if (!window.Twitch || !Twitch.Player) throw new Error('Could not load the Twitch player.');
        this.attach();
      })
      .catch((err: Error) => {
        if (!this.destroyed) opts.onError(err.message);
      });
  }

  /** True while this source is the one using the shared embed. */
  mine(): boolean {
    return !this.destroyed && twitchEmbed.owner === this;
  }

  get p(): TwitchPlayerInstance | null {
    return twitchEmbed.player;
  }

  /** Builds the shared embed, or points it at this source's channel or video. */
  attach(): void {
    const e = twitchEmbed;
    e.owner = this;
    if (!e.div) {
      e.div = document.createElement('div');
      e.div.id = 'twitch-embed';
      // The layer it's on lets clicks through, so the embed takes them back.
      Object.assign(e.div.style, { width: '100%', height: '100%', background: '#000', pointerEvents: 'auto' });
    }
    // Moving an iframe reloads it, so it's only moved if the container has changed.
    const host = twitchHost(this.opts.container);
    if (e.div.parentNode !== host) host.appendChild(e.div);
    e.div.style.display = '';
    if (!e.player) {
      const o: TwitchPlayerOptions = {
        // Muted: Twitch refuses to autoplay with sound until it has seen the embed on screen,
        // which in a world's browser is never in time for the first load. The sound is turned on
        // once it plays (applyAudio).
        width: '100%',
        height: '100%',
        autoplay: true,
        muted: true,
        parent: twitchParents()
      };
      if (this.live) o.channel = this.channel;
      else o.video = this.video;
      if (this.pendingSeek > 0) o.time = twitchTime(this.pendingSeek);
      e.key = e.loaded = this.key;
      e.player = new Twitch.Player!(e.div.id, o);
      this.listen(e.player);
      this.ensurePlaying(6000); // a new embed takes a few seconds to load
      return;
    }
    e.key = this.key;
    // An embed still loading (another source's) is re-pointed in onReady instead.
    if (!e.ready) {
      if (!this.wantPaused) this.ensurePlaying(6000);
      return;
    }
    if (e.loaded !== this.key) this.repoint();
    else if (!this.live) {
      // The same VOD again: start where this play asks (even 0), not where the embed was left.
      this.seekOnPlay = true;
      try {
        e.player.seek(this.pendingSeek);
      } catch (err) {}
    }
    this.ready = true;
    this.applyAudio();
    if (this.wantPaused) {
      try {
        e.player.pause();
      } catch (err) {}
      return;
    }
    try {
      e.player.play();
    } catch (err) {}
    this.ensurePlaying();
  }

  /** Points the embed at this source's channel or video, and notes that it was. */
  repoint(): void {
    const e = twitchEmbed;
    try {
      this.live ? e.player!.setChannel(this.channel) : e.player!.setVideo(this.video);
    } catch (err) {
      console.log('[Twitch] re-point failed', err);
    }
    e.loaded = this.key;
  }

  /** The embed's events, added once for the life of the page and passed to whichever source owns it. */
  listen(p: TwitchPlayerInstance): void {
    const T = Twitch.Player!;
    const owner = (): TwitchOwner | null =>
      twitchEmbed.owner && twitchEmbed.owner.mine() ? twitchEmbed.owner : null;
    p.addEventListener(T.READY, () => {
      twitchEmbed.ready = true;
      const s = owner();
      if (s) s.onReady();
    });
    // isPaused() can say "playing" while Twitch is still waiting for a click, so these events
    // are what count as playing.
    p.addEventListener(T.PLAYING, () => {
      const s = owner();
      if (s) s.onPlaying();
    });
    p.addEventListener(T.PAUSE, () => {
      const s = owner();
      if (s) s.setPlaying(false);
    });
    if (T.ENDED) {
      p.addEventListener(T.ENDED, () => {
        const s = owner();
        if (s) {
          s.setPlaying(false);
          s.ended = true;
        }
      });
    }
    if (T.OFFLINE) {
      p.addEventListener(T.OFFLINE, () => {
        const s = owner();
        // A notice: Twitch's own player says so too, and plays it if the channel comes back (ONLINE).
        if (s && s.live) {
          s.offline = true;
          s.opts.onError(`${s.channel} isn't live on Twitch right now.`, true);
        }
      });
    }
    if (T.ONLINE) {
      p.addEventListener(T.ONLINE, () => {
        const s = owner();
        if (s) s.offline = false;
      });
    }
  }

  onReady(): void {
    // It may have been loading something else when this source took it over.
    if (twitchEmbed.loaded !== this.key) this.repoint();
    this.ready = true;
    this.applyAudio();
    if (this.wantPaused) {
      try {
        this.p!.pause();
      } catch (e) {}
      return;
    }
    try {
      this.p!.play();
    } catch (e) {}
  }

  onPlaying(): void {
    this.setPlaying(true);
    this.applyAudio();
    this.ended = false;
    this.offline = false;
    if (!this.live) {
      try {
        this.reportDuration(this.p!.getDuration());
      } catch (e) {}
      // setVideo() takes only an id, so a start offset is a seek once the video is running.
      if (this.pendingSeek > 0 || this.seekOnPlay) {
        const t = this.pendingSeek;
        this.pendingSeek = 0;
        this.seekOnPlay = false;
        try {
          if (Math.abs(this.p!.getCurrentTime() - t) > 2) this.p!.seek(t);
        } catch (e) {}
        this.setPos(t);
      }
    }
    if (this.wantPaused) {
      try {
        this.p!.pause();
      } catch (e) {}
    }
  }

  // getCurrentTime() reports ~0 for VODs in some embed builds even while playing, so the position
  // is also counted here.
  setPos(t: number): void {
    this.posBase = Math.max(0, t || 0);
    this.posAt = performance.now();
  }

  setPlaying(on: boolean): void {
    if (on === this.playing) return;
    if (!on) this.posBase = this.localTime();
    this.posAt = performance.now();
    this.playing = on;
  }

  localTime(): number {
    return this.posBase + (this.playing ? (performance.now() - this.posAt) / 1000 : 0);
  }

  /** The volume, and sound on or off; it stays off until the stream plays (see attach). */
  applyAudio(): void {
    if (!this.p) return;
    try {
      this.p.setVolume(Math.max(0, Math.min(1, Number(this.volume) / 100)));
      this.p.setMuted(this.muted || !this.playing);
    } catch (e) {}
  }

  /**
   * Reloads the embed's iframe pointed at this source, playing from `startAt`. Unlike a new
   * Twitch.Player it adds no listener, and it's the one thing that wakes an Idle embed.
   */
  reloadIframe(startAt: number): boolean {
    const frame = twitchEmbed.div && twitchEmbed.div.querySelector('iframe');
    if (!frame || !frame.src) return false;
    let url: URL;
    try {
      url = new URL(frame.src);
    } catch (e) {
      return false;
    }
    if (this.live) {
      url.searchParams.set('channel', this.channel);
      url.searchParams.delete('video');
      url.searchParams.delete('time');
    } else {
      url.searchParams.set('video', this.video);
      url.searchParams.delete('channel');
      if (startAt > 0) url.searchParams.set('time', twitchTime(startAt));
      else url.searchParams.delete('time');
      this.pendingSeek = startAt;
    }
    url.searchParams.set('autoplay', 'true');
    url.searchParams.set('muted', 'true'); // the sound comes on once it plays, as in attach()
    url.searchParams.delete('parent');
    twitchParents().forEach(h => url.searchParams.append('parent', h));
    this.setPlaying(false);
    frame.src = url.toString();
    twitchEmbed.loaded = this.key;
    return true;
  }

  /**
   * Makes sure the stream starts, and with sound unless muted is wanted. Each step waits, then
   * checks: play() is given ~1.5s (a newly built embed longer), then the iframe is reloaded; if
   * that didn't work either, the screen is clicked (twice at most).
   */
  ensurePlaying(ms = 1500): void {
    if (this.kick) return; // already watching
    this.step = 0;
    this.check(ms);
  }

  check(ms: number): void {
    this.kick = setTimeout(() => {
      this.kick = null;
      if (!this.mine() || this.wantPaused || !this.p || this.offline || this.ended) return;
      const step = this.step!++;
      if (step > 8) return;
      let paused = true;
      let muted = false;
      try {
        paused = this.p.isPaused();
        muted = this.p.getMuted();
      } catch (e) {}
      if (this.playing && !paused) {
        this.pendingSeek = 0;
        if (this.muted || !muted) return; // playing as it should
        // It started muted (the browser wouldn't allow sound): unmute it, then check that didn't
        // stop it.
        console.log('[Twitch] playing muted, unmuting');
        try {
          this.p.setMuted(false);
        } catch (e) {}
        this.unmuted = (this.unmuted || 0) + 1;
        if (this.unmuted <= 3) this.check(2500);
        return;
      }
      if (!this.reloaded) {
        this.reloaded = true;
        console.log('[Twitch] not playing yet, reloading the embed. ' + twitchVisibility());
        logTwitchSeen();
        // A VOD can take a while to start after a reload (an ad first), so it's given time
        // before the screen is clicked.
        if (this.reloadIframe(this.live ? 0 : this.pendingSeek || this.time())) {
          this.check(10000);
          return;
        }
      }
      if ((this.clicks || 0) < 2) {
        this.clicks = (this.clicks || 0) + 1;
        console.log('[Twitch] still not playing, clicking the screen');
        try {
          this.p.play();
        } catch (e) {}
        this.opts.requestClick();
        this.check(3000);
      }
    }, ms);
  }

  play(): void {
    this.wantPaused = false;
    if (!this.mine() || !this.p) return;
    if (this.playing) return;
    try {
      this.p.play();
    } catch (e) {}
    // A new play after a pause gets its own reload, since the pause left the embed Idle.
    this.reloaded = false;
    this.ensurePlaying();
  }

  pause(): void {
    this.wantPaused = true;
    clearTimeout(this.kick || undefined);
    this.kick = null;
    if (this.mine() && this.p) {
      try {
        this.p.pause();
      } catch (e) {}
    }
  }

  seek(t: number): void {
    if (this.live) return;
    t = Math.max(0, t);
    this.setPos(t);
    // Kept until the video is seen playing, so an iframe reload (or the PLAYING after an Idle
    // embed wakes) goes to the asked-for place rather than where the embed last was.
    this.pendingSeek = t;
    if (!this.ready || !this.mine()) return;
    try {
      this.p!.seek(t);
    } catch (e) {}
    // A seek on an Idle embed does nothing either, so a seek while playing is checked too.
    if (!this.wantPaused) this.ensurePlaying();
  }

  time(): number {
    if (this.pendingSeek > 0 && !this.playing) return this.pendingSeek;
    let real = 0;
    try {
      if (this.ready && this.mine()) real = this.p!.getCurrentTime() || 0;
    } catch (e) {}
    if (real > 1) {
      this.posBase = real;
      this.posAt = performance.now();
      return real;
    }
    return this.localTime();
  }

  state(): number {
    if (!this.ready || !this.mine()) return MEDIA_STATE.UNSTARTED;
    try {
      if (this.ended || (this.p!.getEnded && this.p!.getEnded())) return MEDIA_STATE.ENDED;
      if (this.playing) return MEDIA_STATE.PLAYING;
      // Asked to play but not started yet (or being revived): buffering, so the sync code
      // doesn't keep calling play().
      if (!this.wantPaused && this.kick) return MEDIA_STATE.BUFFERING;
      return this.p!.isPaused() ? MEDIA_STATE.PAUSED : MEDIA_STATE.PLAYING;
    } catch (e) {
      return MEDIA_STATE.UNSTARTED;
    }
  }

  setVolume(v: number | string): void {
    this.volume = v;
    if (this.mine() && this.p) {
      try {
        this.p.setVolume(Math.max(0, Math.min(1, Number(v) / 100)));
      } catch (e) {}
    }
  }

  setMuted(m: boolean): void {
    this.muted = !!m;
    if (this.mine() && this.p) {
      try {
        this.p.setMuted(this.muted || !this.playing);
      } catch (e) {}
    }
  }

  destroy(): void {
    const owned = this.mine();
    this.destroyed = true;
    clearTimeout(this.kick || undefined);
    this.kick = null;
    if (!owned) return;
    // The embed is kept for the next Twitch link (see twitchEmbed); it's only silenced and hidden.
    twitchEmbed.owner = null;
    try {
      this.p!.pause();
    } catch (e) {}
    if (twitchEmbed.div) twitchEmbed.div.style.display = 'none';
  }
}
