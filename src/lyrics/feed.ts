// A song's timed lyrics (from LRCLIB, by the server's /api/lyrics), for the screens that show them:
// the browser player page and the world's own video player. When to show them, and which line is
// sung now.

import type { LyricsMode, VideoItem } from '../shared';

export type LyricWord = [start: number, text: string];
export type LyricLine = [start: number, end: number, text: string, words?: LyricWord[]];

/** What the screen says now. */
export interface LyricsNow {
  line: string; // being sung ('' between lines)
  sung: number; // how many of the line's characters have been sung, when its words are timed; else -1
  next: string; // the line after
  credit: string; // before the first line: which song's words these are
}

interface Song {
  id?: number;
  track: string;
  artist: string;
  lines: LyricLine[];
  from?: string;
}

/** Titles that say the video has the words in it already. */
const HAS_WORDS =
  /karaoke|lyric|sing[ -]?along|with words|カラオケ|歌詞|歌词|伴奏|노래방|가사|\bletras?\b|\bparoles\b|\btesto\b|караоке|текст/i;
/** What has no song to look up: calls, screens, pictures, streams, and Mixcloud's hours of DJ sets. */
const NOT_SONGS = ['sdq', 'vdoninja', 'image', 'radio', 'twitch', 'mpegts', 'mixcloud', 'owncast'];
/** Sites of songs, which have no words in a picture. */
const SONG_SITES = ['beatsaver', 'soundcloud', 'audiomack', 'audius', 'hayasaka', 'monochrome', 'amhook'];
const SOUND_FILE = /\.(mp3|m4a|ogg|oga|opus|wav|flac|aac)$/i;
/** How soon before a line it shows as the next one, after a gap. */
const NEXT_EARLY_MS = 6000;
const RETRY_MS = 15000;
const MAX_TRIES = 4;

/**
 * Whether this viewer sees lyrics over a video. By itself ('auto'): in karaoke, unless the video's
 * title says its words are in the picture, and on a song from a music site or BeatSaver, which has no
 * picture, anywhere. A sound file has none either, so its title doesn't matter in karaoke.
 * No mode (a core.js kept from an older build) shows none.
 */
export function wantsLyrics(video: VideoItem | null | undefined, mode: LyricsMode | undefined, karaoke: boolean): boolean {
  if (!video || !video.link || !video.title || video.live || !mode || mode === 'off') return false;
  const media = window.MediaSources ? window.MediaSources.detect(video.link) : null;
  const type = media ? media.type || '' : '';
  if (NOT_SONGS.includes(type)) return false;
  const sound = type === 'file' && SOUND_FILE.test(video.link.split(/[?#]/)[0]);
  return mode === 'on' || SONG_SITES.includes(type) || (karaoke && (sound || !HAS_WORDS.test(video.title)));
}

/** What to show `ms` into a song's lyrics, or null for nothing. */
export function lyricsAt(song: Song, ms: number): LyricsNow | null {
  const lines = song.lines;
  let at = -1;
  while (at + 1 < lines.length && lines[at + 1][0] <= ms) at++;
  const current = at >= 0 && ms < lines[at][1] ? lines[at] : null;
  const after = lines[at + 1];
  const next = after && (current || after[0] - ms <= NEXT_EARLY_MS) ? after[2] : '';
  // Some of LRCLIB's songs have the artist in their name as well.
  const name = song.track.toLowerCase().includes(song.artist.toLowerCase()) ? song.track : `${song.artist} - ${song.track}`;
  const credit = at < 0 ? `♪ ${name} (lyrics from ${song.from || 'LRCLIB'})` : '';
  if (!current && !next && !credit) return null;
  let sung = -1;
  if (current && current[3]) {
    sung = 0;
    for (const w of current[3]) if (w[0] <= ms) sung += w[1].length;
    sung = Math.min(sung, current[2].length);
  }
  return { line: current ? current[2] : '', sung, next, credit };
}

/** Keeps the lyrics of the video a screen plays. */
export class LyricsFeed {
  private key = '';
  private song: Song | null = null;
  private offset = 0;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private looked = false;

  /** `base`: the server's address, as the world's own page is on another site. `onLoad`: called once lyrics come, or none do. */
  constructor(private readonly base: string, private readonly onLoad?: () => void) {}

  /** The video playing now, or null when it shows no lyrics. Looks its lyrics up when it's a new one. */
  follow(video: VideoItem | null): void {
    const chosen = (video && video.lyrics) || {};
    this.offset = Number(chosen.offset) || 0;
    const key = video ? JSON.stringify([video.link, video.title, video.duration || 0, chosen.id || 0]) : '';
    if (key === this.key) return;
    // The same video, with its length known now or another match picked: the words shown stay
    // until the new ones come.
    const same = !!video && !!this.key && JSON.parse(this.key)[0] === video.link;
    this.key = key;
    if (!same) this.song = null;
    this.looked = false;
    this.tries = 0;
    clearTimeout(this.timer);
    if (video) this.load(video, chosen.id);
  }

  private load(video: VideoItem, id: number | undefined): void {
    const key = this.key;
    const query = `title=${encodeURIComponent(video.title || '')}&duration=${Math.round(Number(video.duration) || 0)}`;
    fetch(`${this.base}/api/lyrics?${query}${id ? `&id=${id}` : ''}`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ found?: boolean } & Song>;
      })
      .then(got => {
        if (this.key !== key) return;
        this.song = got && got.found && Array.isArray(got.lines) ? got : null;
        this.looked = true;
        if (this.onLoad) this.onLoad();
        console.log(this.song ? `[Lyrics] "${got.track}" by ${got.artist} from ${got.from || 'LRCLIB'}.` : `[Lyrics] None found for "${video.title}".`);
      })
      .catch((e: Error) => {
        if (this.key !== key) return;
        console.warn("[Lyrics] Couldn't get the lyrics:", e.message);
        if (++this.tries < MAX_TRIES) this.timer = setTimeout(() => this.load(video, id), RETRY_MS);
      });
  }

  /** Whether the video has lyrics here to show. */
  get ready(): boolean {
    return !!this.song;
  }

  /** Whose words they are and the site they're from; null when none were found, undefined until that's known. */
  get source(): { id?: number; track: string; artist: string; from: string } | null | undefined {
    if (!this.looked) return undefined;
    const s = this.song;
    return s && { id: s.id, track: s.track, artist: s.artist, from: s.from || 'LRCLIB' };
  }

  /** What to show at `seconds` into the video. */
  at(seconds: number): LyricsNow | null {
    return this.song && Number.isFinite(seconds) ? lyricsAt(this.song, (seconds - this.offset) * 1000) : null;
  }

  stop(): void {
    this.key = '';
    this.song = null;
    this.looked = false;
    clearTimeout(this.timer);
  }
}

/** Takes LYRICS_CHANGED into a copy of the playlist, or with `preview`, into the song being previewed: each only its own. */
export function setLyricsOf(items: Array<VideoItem | null | undefined>, data: unknown, preview = false): void {
  const d = (data || {}) as { link?: string; lyrics?: VideoItem['lyrics']; preview?: boolean };
  if (!!d.preview !== preview) return;
  items.forEach(v => {
    if (v && d.link && v.link === d.link) v.lyrics = d.lyrics || {};
  });
}
