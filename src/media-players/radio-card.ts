// On-screen radio station card showing station name, site, animated equalizer bars, and current song.

import type { DetectedMedia } from '../shared';
import type { MediaSourceOptions } from './types';

/**
 * What a radio station shows on the screen while its sound plays: its name, the site it's from,
 * and bars that move while it's playing (still while paused or loading).
 */
export class RadioCard {
  el: HTMLDivElement;
  bars: HTMLDivElement;
  song: HTMLDivElement;
  sub: HTMLDivElement;
  site: string;

  constructor(opts: MediaSourceOptions, media: DetectedMedia, el: HTMLMediaElement) {
    const sites: Record<string, string> = {
      shoutcast: 'Shoutcast',
      radiobrowser: 'Radio Browser',
      somafm: 'SomaFM',
      internetradio: 'internet-radio.com',
      rcast: 'rcast.net',
      rmc: 'Radio Monte Carlo',
      ondacast: 'OndaCast'
    };
    let site = (media.site && sites[media.site]) || '';
    if (!site) {
      try {
        site = new URL(opts.link).hostname.replace(/^www\./, '');
      } catch (e) {}
    }
    // Spoon Radio's channels stream from a host of their own each (spoonradio<name>.ice.infomaniak.ch).
    if (/^spoonradio[a-z]*\.ice\.infomaniak\.ch$/i.test(site)) site = 'Spoon Radio';
    const name =
      String(opts.title || '')
        .replace(/\s*\(radio\)\s*$/i, '')
        .trim() ||
      (window.MediaSources ? MediaSources.nameFromLink(opts.link) : '') ||
      'Radio station';
    if (!document.getElementById('fvp-radio-style')) {
      const style = document.createElement('style');
      style.id = 'fvp-radio-style';
      style.textContent =
        '@keyframes fvpRadioBar{0%,100%{transform:scaleY(0.25)}50%{transform:scaleY(1)}}' +
        '.fvp-radio-bars span{display:inline-block;width:2.2vw;height:9vw;margin:0 0.6vw;border-radius:1vw;background:#4fc3f7;transform-origin:50% 100%;transform:scaleY(0.25)}' +
        '.fvp-radio-bars.on span{animation:fvpRadioBar 1s ease-in-out infinite}';
      document.head.appendChild(style);
    }
    const card = (this.el = document.createElement('div'));
    Object.assign(card.style, {
      position: 'absolute',
      inset: '0',
      zIndex: '1',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      padding: '0 8%',
      boxSizing: 'border-box',
      color: '#fff',
      font: '3vw sans-serif',
      background: 'radial-gradient(circle at 50% 40%, #1a237e 0%, #0d1033 55%, #000 100%)'
    });
    if (/^https:\/\//.test(opts.thumbnail || '')) {
      const img = document.createElement('img');
      img.src = opts.thumbnail;
      img.referrerPolicy = 'no-referrer';
      Object.assign(img.style, {
        maxWidth: '18vw',
        maxHeight: '18vw',
        borderRadius: '2vw',
        marginBottom: '3vw',
        objectFit: 'contain'
      });
      img.onerror = () => img.remove();
      card.appendChild(img);
    }
    const bars = (this.bars = document.createElement('div'));
    bars.className = 'fvp-radio-bars';
    bars.style.marginBottom = '3vw';
    for (let i = 0; i < 5; i++) {
      const b = document.createElement('span');
      b.style.animationDelay = `${(i * 0.17) % 0.8}s`;
      bars.appendChild(b);
    }
    card.appendChild(bars);
    const title = document.createElement('div');
    title.textContent = name;
    Object.assign(title.style, {
      font: 'bold 5.5vw sans-serif',
      lineHeight: '1.15',
      maxHeight: '13vw',
      overflow: 'hidden',
      wordBreak: 'break-word'
    });
    card.appendChild(title);
    // The song the station says it's playing, for the stations that say (see setSong).
    const song = (this.song = document.createElement('div'));
    Object.assign(song.style, {
      marginTop: '2vw',
      font: '3.6vw sans-serif',
      color: '#fff59d',
      lineHeight: '1.2',
      maxHeight: '9vw',
      overflow: 'hidden',
      wordBreak: 'break-word',
      display: 'none'
    });
    card.appendChild(song);
    const sub = (this.sub = document.createElement('div'));
    Object.assign(sub.style, { marginTop: '2vw', color: '#b3e5fc' });
    card.appendChild(sub);
    this.site = site;
    opts.container.appendChild(card);
    // Playing only with sound to come (HAVE_FUTURE_DATA, as VideoElementSource.state() has it), not while it waits for more.
    const update = () => this.show(!el.paused && el.readyState >= 3, el.paused && el.readyState >= 2);
    ['playing', 'pause', 'waiting', 'stalled', 'canplay', 'loadstart', 'emptied'].forEach(n =>
      el.addEventListener(n, update)
    );
    el.addEventListener('error', () => this.show(false, false, true));
    this.show(false, false);
  }

  show(playing: boolean, paused: boolean, failed?: boolean): void {
    this.bars.classList.toggle('on', playing);
    const state = failed
      ? "Couldn't play this station"
      : playing
        ? 'Live radio'
        : paused
          ? 'Paused'
          : 'Tuning in...';
    this.sub.textContent = this.site ? `${state}  ·  ${this.site}` : state;
  }

  /** Shows the song the station says it's playing ('' hides it). */
  setSong(text: string): void {
    text = String(text || '').trim();
    this.song.textContent = text ? `♪ ${text}` : '';
    this.song.style.display = text ? 'block' : 'none';
  }

  destroy(): void {
    this.el.remove();
  }
}
