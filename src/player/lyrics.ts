// Lyrics over the picture on the browser player page (see src/lyrics/feed.ts).

import type { VideoItem } from '../shared';
import { LyricsFeed, wantsLyrics } from '../lyrics/feed';
import type { PlayerState } from './types';

/** How often the line is checked while there are lyrics. */
const LYRICS_TICK_MS = 100;

/** The preview, or the room's current track with its lyrics as they're set now. */
function songNow(p: PlayerState): VideoItem | null {
  if (p.previewVideo) return p.previewVideo;
  const pd = p.playerData;
  const track = pd && Array.isArray(pd.playlist) && pd.currentTrack !== undefined ? pd.playlist[pd.currentTrack] : null;
  return track && p.currentVideo && track.link === p.currentVideo.link ? track : null;
}

/** The player's time, smoothed: YouTube's only moves a few times a second. */
function timeNow(p: PlayerState): number {
  const read = p.player!.getCurrentTime();
  const last = p.lyricsClock;
  const now = Date.now();
  if (!last || last.read !== read) {
    p.lyricsClock = { read, at: now };
    return read;
  }
  const playing = p.player!.getPlayerState() === YT.PlayerState.PLAYING;
  return playing ? read + Math.min(1, (now - last.at) / 1000) : read;
}

/** Shows, changes or takes down the lyrics. */
export function updateLyrics(p: PlayerState): void {
  const song = songNow(p);
  const want = wantsLyrics(song, p.core.lyrics, p.core.isKaraoke === true);
  if (!p.lyricsFeed) {
    if (!want) return;
    p.lyricsFeed = new LyricsFeed('');
  }
  p.lyricsFeed.follow(want ? song : null);
  const up = p.lyricsFeed.ready;
  if (up !== !!p.lyricsUp) {
    p.lyricsUp = up;
    p.applyCaptions(true); // the video's own captions would be under them
    clearInterval(p.lyricsTimer);
    if (up) p.lyricsTimer = setInterval(() => p.updateLyrics(), LYRICS_TICK_MS);
  }
  let now = null;
  // Not over the countdown or "Loading...", nor before the song has started.
  if (up && song && p.player && !p.countdownEl && !p.holdTimer && !p.loadingEl && p.loadedLink === song.link) {
    try {
      now = p.lyricsFeed.at(timeNow(p));
    } catch (e) {}
  }
  if (!now) {
    if (p.lyricsEl) p.lyricsEl.style.display = 'none';
    return;
  }
  const el = p.lyricsEl || (p.lyricsEl = makeLyrics());
  el.style.display = 'flex';
  const [sung, rest, next] = Array.from(el.querySelectorAll('span'));
  const set = (part: HTMLElement, text: string): void => {
    if (part.textContent !== text) part.textContent = text;
  };
  const at = now.sung < 0 ? now.line.length : now.sung;
  set(sung, now.line.slice(0, at));
  set(rest, now.line.slice(at) || (now.line ? '' : now.credit));
  set(next, now.next);
  // Words not timed one by one: the whole line is in the plain colour.
  sung.style.color = now.sung < 0 ? '#ffffff' : '#ffd54f';
  (sung.parentElement as HTMLElement).style.fontSize = now.line ? '6.5vh' : '4vh';
}

function makeLyrics(): HTMLDivElement {
  const el = document.createElement('div');
  el.id = 'fvp-lyrics';
  Object.assign(el.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: '0',
    zIndex: '9000',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '8vh 5vw 6vh',
    background: 'linear-gradient(transparent, rgba(0, 0, 0, 0.75) 35%)',
    color: '#fff',
    fontFamily: "'Roboto', sans-serif",
    textAlign: 'center',
    textShadow: '0 0 1vh #000, 0 0.2vh 0.4vh #000',
    pointerEvents: 'none'
  });
  el.innerHTML =
    '<div style="font-weight: 700; line-height: 1.25; min-height: 1.25em; white-space: pre-wrap"><span></span><span></span></div>' +
    '<div style="font-size: 4.2vh; line-height: 1.3; margin-top: 1vh; min-height: 1.3em; opacity: 0.7"><span></span></div>';
  document.body.appendChild(el);
  return el;
}
