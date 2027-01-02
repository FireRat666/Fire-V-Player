// MediaSwitch: stands in for YT.Player and routes playback commands to YouTube or the active non-YouTube source.

import type {
  ActivePlayer,
  MediaSwitchOptions,
  VideoItem,
  YTCaptionTrack,
  YTPlayerInstance,
  YTTranslationLanguage,
  YTVideoData
} from '../shared';
import type { BaseMediaSource } from './base-source';
import { BilibiliSource } from './bilibili-source';
import { ImageSource } from './image-source';
import { NoticeSource } from './notice-source';
import { SdqSource } from './sdq-source';
import { TwitchClipSource } from './twitch-clip-source';
import { TwitchSource } from './twitch-source';
import type { BaseMediaSourceOptions, MediaSourceOptions, NowPlayingEntry } from './types';
import { VdoNinjaSource } from './vdo-ninja-source';
import { VideoElementSource } from './video-element-source';
import { AUDIOMACK_MESSAGE } from './constants';
import { MixcloudSource, SoundCloudSource } from './music-widgets';
import { StreamableSource } from './streamable-source';
import { VimeoSource } from './vimeo-source';

/**
 * Controller class that transparently switches between YouTube and alternative media player sources.
 * Implements the standard YouTube player interface (`playVideo`, `pauseVideo`, `seekTo`, etc.)
 * so the player controller operates seamlessly with any media provider.
 */
export class MediaSwitch implements ActivePlayer {
  yt: YTPlayerInstance;
  opts: MediaSwitchOptions;
  source: BaseMediaSource<BaseMediaSourceOptions> | null;
  volume: number;
  muted: boolean;
  captions: boolean;
  container: HTMLElement;
  nowPlaying?: NowPlayingEntry;

  constructor(yt: YTPlayerInstance, opts: MediaSwitchOptions) {
    this.yt = yt;
    this.opts = opts;
    this.source = null; // the player for a non-YouTube link, while one is playing
    this.volume = 100;
    this.muted = false;
    this.captions = true;
    let container = document.getElementById('media-other');
    if (!container) {
      container = document.createElement('div');
      container.id = 'media-other';
      Object.assign(container.style, {
        position: 'absolute',
        inset: '0',
        background: '#000',
        display: 'none',
        zIndex: '5'
      });
      // On the stage with the YouTube player (see fit-screen.js), or the page without one.
      (document.getElementById('stage') || document.body).appendChild(container);
    }
    this.container = container;
  }

  /**
   * Loads and initiates playback for a media URL with the appropriate player adapter.
   */
  loadMedia(link: string, start?: number, item?: VideoItem): void {
    const media = window.MediaSources ? MediaSources.detect(link) : null;
    if (!media || media.type === 'youtube') {
      this.loadVideoById(this.opts.getId(link), start);
      return;
    }
    this.stopSource();
    try {
      this.yt.stopVideo!();
    } catch (e) {}
    this.showYouTube(false);
    // Files and streams from any site only play where this viewer's world allows them.
    if (!MediaSources.isTrusted(media) && !(this.opts.allowUntrusted && this.opts.allowUntrusted())) {
      this.source = new NoticeSource({ container: this.container }, MediaSources.UNTRUSTED_MESSAGE);
      this.opts.onError(MediaSources.UNTRUSTED_MESSAGE, false, link);
      return;
    }
    const opts: MediaSourceOptions = {
      container: this.container,
      link,
      start: Number(start) || 0,
      volume: this.volume,
      muted: this.muted,
      captions: this.captions,
      title: String((item && item.title) || ''),
      thumbnail: String((item && item.thumbnail) || ''),
      onDuration: seconds => this.opts.onDuration(link, seconds),
      // Only while it's still the source: one replaced or stopped since says nothing (see stopSource).
      onError: (message, notice) => {
        if (!opts.stale) this.opts.onError(message, notice, link);
      },
      requestClick: () => {
        if (this.opts.requestClick) this.opts.requestClick();
      },
      showPage: () => {
        if (!opts.stale && this.opts.showPage) this.opts.showPage(link);
      },
      deviceStream: this.opts.deviceStream,
      allowMature: this.opts.allowMature
    };
    if (media.type === 'twitch') this.source = new TwitchSource(opts, media);
    else if (media.type === 'twitchclip') this.source = new TwitchClipSource(opts, media);
    else if (media.type === 'vimeo') this.source = new VimeoSource(opts, media);
    else if (media.type === 'vdoninja') this.source = new VdoNinjaSource(opts);
    else if (media.type === 'sdq') this.source = new SdqSource(opts, media);
    else if (media.type === 'soundcloud') this.source = new SoundCloudSource(opts, media);
    else if (media.type === 'mixcloud') this.source = new MixcloudSource(opts, media);
    else if (media.type === 'streamable') this.source = new StreamableSource(opts, media);
    else if (media.type === 'amhook') {
      const message = "am-hook and Fantastic songs require the in-world screen to load the song page.";
      this.source = new NoticeSource({ container: this.container }, message);
      this.opts.onError(message, false, link);
    } else if (media.type === 'audiomack') {
      // Its player takes no commands from a page around it: in a world it's the screen's own page
      // instead (see native-video.js PageVideo).
      this.source = new NoticeSource({ container: this.container }, AUDIOMACK_MESSAGE);
      this.opts.onError(AUDIOMACK_MESSAGE, false, link);
    } else if (media.type === 'image') this.source = new ImageSource(opts);
    else if (media.type === 'bilibili') {
      // Bilibili's videos have no rating, so they only play where the world allows titles for adults.
      if (this.opts.allowMature && this.opts.allowMature()) this.source = new BilibiliSource(opts, media);
      else {
        this.source = new NoticeSource({ container: this.container }, MediaSources.matureMessage(media));
        this.opts.onError(MediaSources.matureMessage(media), false, link);
      }
    } else this.source = new VideoElementSource(opts, media);
    this.showNowPlaying();
  }

  /**
   * The song a radio station says it's playing (the server's NOW_PLAYING), shown on the station's
   * card while that station plays. Kept with its link, as it may come before the card is made.
   */
  setNowPlaying(link: string, text: string): void {
    this.nowPlaying = { link: String(link || ''), text: String(text || '') };
    this.showNowPlaying();
  }

  showNowPlaying(): void {
    const card = this.source && this.source.radioCard;
    if (!card) return;
    const np = this.nowPlaying;
    card.setSong(np && this.source!.opts && np.link === this.source!.opts.link ? np.text : '');
  }

  /** Destroys the active non-YouTube player source instance. */
  stopSource(): void {
    // Its opts are marked stale, so anything it says from now on (a late error) is dropped.
    if (this.source) {
      if (this.source.opts) this.source.opts.stale = true;
      this.source.destroy();
      this.source = null;
    }
  }

  /** Toggles visibility between YouTube iframe and alternative media container. */
  showYouTube(show: boolean): void {
    this.container.style.display = show ? 'none' : 'block';
    const iframe = this.yt.getIframe && this.yt.getIframe();
    if (iframe) iframe.style.visibility = show ? 'visible' : 'hidden';
  }

  /** Checks if the active media stream is live. */
  isLive(): boolean {
    return !!(this.source && this.source.isLive());
  }

  /** Checks if currently playing a YouTube source. */
  isYouTube(): boolean {
    return !this.source;
  }

  // --- The YouTube player's methods that player.js uses ---
  loadVideoById(id: string | false | null, start?: number): void {
    if (this.source) {
      this.stopSource();
      this.showYouTube(true);
    }
    this.yt.loadVideoById(id, start);
  }

  playVideo(): void {
    this.source ? this.source.play() : this.yt.playVideo();
  }

  pauseVideo(): void {
    this.source ? this.source.pause() : this.yt.pauseVideo();
  }

  seekTo(t: number): void {
    this.source ? this.source.seek(t) : this.yt.seekTo(t);
  }

  getCurrentTime(): number {
    return this.source ? this.source.time() : this.yt.getCurrentTime();
  }

  getPlayerState(): number {
    return this.source ? this.source.state() : this.yt.getPlayerState();
  }

  setPlaybackRate(r: number): void {
    this.source ? this.source.setRate(r) : this.yt.setPlaybackRate(r);
  }

  getPlaybackRate(): number {
    return this.source ? this.source.rate() : this.yt.getPlaybackRate();
  }

  getVolume(): number {
    return this.source ? this.volume : this.yt.getVolume();
  }

  setVolume(v: number): void {
    this.volume = Number(v);
    this.yt.setVolume(v);
    if (this.source) this.source.setVolume(v);
  }

  mute(): void {
    this.muted = true;
    this.yt.mute();
    if (this.source) this.source.setMuted(true);
  }

  unMute(): void {
    this.muted = false;
    this.yt.unMute();
    if (this.source) this.source.setMuted(false);
  }

  /** Captions on or off for the other players (YouTube's are set through its captions module). */
  setCaptions(on: boolean): void {
    this.captions = !!on;
    if (this.source) this.source.setCaptions(this.captions);
  }

  // YouTube's captions module, so these do nothing while another source is playing.
  getVideoData(): YTVideoData | null | undefined {
    return this.source ? { video_id: '' } : this.yt.getVideoData();
  }

  loadModule(n: string): void {
    if (!this.source) this.yt.loadModule(n);
  }

  unloadModule(n: string): void {
    if (!this.source) this.yt.unloadModule(n);
  }

  setOption(a: string, b: string, c: unknown): void {
    if (!this.source) this.yt.setOption(a, b, c);
  }

  getOption(a: string, b: 'tracklist'): YTCaptionTrack[] | null | undefined;
  getOption(a: string, b: 'track'): YTCaptionTrack | null | undefined;
  getOption(a: string, b: 'translationLanguages'): YTTranslationLanguage[] | null | undefined;
  getOption(a: string, b: string): unknown;
  getOption(a: string, b: string): unknown {
    return this.source ? undefined : this.yt.getOption(a, b);
  }
}
