/**
 * @fileoverview How songs' lyrics were last corrected (see App.setLyrics), so the next time the same
 * video is played, in any room, they start that way. Kept a month, in memory and in the database
 * when there is one.
 *
 * Only a correction that looks meant is kept: one left as it is for a while as the song plays, and
 * not moved so far that it's more likely someone messing about.
 * @module server/lyrics-memory
 */

const { Op } = require('sequelize') as typeof import('sequelize');
import type { LyricsChoice } from '../shared/common.js';

interface LyricsFixRow {
  song: string;
  matchId?: number | null;
  shift?: number | string | null;
  updatedAt?: Date | string | number;
}

interface LyricsFixModelLike {
  upsert(row: { song: string; matchId: number | null; shift: number }): Promise<unknown>;
  findAll(options: Record<string, unknown>): Promise<LyricsFixRow[]>;
  destroy(options: Record<string, unknown>): Promise<unknown>;
}

interface LyricsMemoryAppLike {
  dbConnected?: boolean;
  getYoutubeId(url: string): string | false;
}

/** What of a room says whether its song is playing to anyone. */
interface PlayingRoom {
  paused?: boolean;
  sockets: unknown[];
  lastStartTime: number;
}

/** How long a correction is kept after it was made. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** The furthest a kept correction moves the words: enough for a video's intro. */
const MAX_SHIFT_S = 15;
/** How long the song has to play with a correction left alone before it's kept. */
const SETTLE_MS = 20 * 1000;
/** How often it's looked at while it waits. */
const SETTLE_STEP_MS = 1000;
/** The most kept at once; the oldest go first. */
const MAX_KEPT = 5000;
/** The longest link kept (the database's column). */
const MAX_KEY = 300;

class LyricsMemory {
  app: LyricsMemoryAppLike;
  models: { LyricsFix?: LyricsFixModelLike };
  /** By song, oldest first. */
  kept: Map<string, { choice: LyricsChoice; at: number }>;
  /** Corrections not left alone long enough yet, by room. */
  settling: Map<string, ReturnType<typeof setTimeout>>;

  /**
   * @param {Object} app - The server App (for dbConnected and getYoutubeId).
   * @param {Object} models - Sequelize models (server/models).
   */
  constructor(app: LyricsMemoryAppLike, models: { LyricsFix?: LyricsFixModelLike }) {
    this.app = app;
    this.models = models;
    this.kept = new Map();
    this.settling = new Map();
  }

  private table(): LyricsFixModelLike | null {
    return (this.app.dbConnected && this.models && this.models.LyricsFix) || null;
  }

  /** A video's name here: the same for each form of a YouTube link. '' for one too long to keep. */
  private key(link: string): string {
    const id = this.app.getYoutubeId(link);
    const key = id ? `youtube:${id}` : String(link || '');
    return key.length <= MAX_KEY ? key : '';
  }

  /** Reads the kept ones from the database, as the server starts, and deletes the old ones there. */
  async load(): Promise<void> {
    const table = this.table();
    if (!table) return;
    try {
      const since = new Date(Date.now() - KEEP_MS);
      await table.destroy({ where: { updatedAt: { [Op.lt]: since } } });
      const rows = await table.findAll({ order: [['updatedAt', 'DESC']], limit: MAX_KEPT, raw: true });
      for (const r of rows.reverse()) {
        const at = new Date(r.updatedAt!).getTime();
        const shift = Number(r.shift) || 0;
        this.kept.set(r.song, { choice: { ...(r.matchId ? { id: r.matchId } : {}), ...(shift ? { offset: shift } : {}) }, at: Number.isFinite(at) ? at : Date.now() });
      }
    } catch (err) {
      console.warn("Couldn't read the kept lyrics corrections:", (err as Error).message);
    }
  }

  /** How a video's lyrics were last corrected, or null. */
  get(link: string | null | undefined): LyricsChoice | null {
    const key = link ? this.key(link) : '';
    const hit = key && this.kept.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at < KEEP_MS) return { ...hit.choice };
    this.kept.delete(key);
    return null;
  }

  /**
   * Keeps a room's correction once it has been left alone for a while.
   * @param {string} room - The room, which has one correction waiting at most.
   * @param {string} link - The video.
   * @param {Object} choice - Its lyrics as they were set.
   * @param {function(): boolean} still - Whether the video is still the room's, with them.
   * @param {Object} player - The room's player. Only time the song plays with someone here counts, not
   *   paused or counting down to its start, as nobody has heard whether they fit.
   */
  settle(room: string, link: string, choice: LyricsChoice, still: () => boolean, player: PlayingRoom): void {
    clearTimeout(this.settling.get(room));
    let played = 0;
    const wait = (): void => {
      const timer = setTimeout(() => {
        this.settling.delete(room);
        if (!still()) return;
        if (!player.paused && player.sockets.length > 0 && Date.now() / 1000 >= player.lastStartTime) played += SETTLE_STEP_MS;
        if (played >= SETTLE_MS) this.keep(link, choice).catch(() => {});
        else wait();
      }, SETTLE_STEP_MS);
      if (timer.unref) timer.unref();
      this.settling.set(room, timer);
    };
    wait();
  }

  /** Keeps a correction. Lyrics set back to how they come are forgotten instead. */
  async keep(link: string, choice: LyricsChoice): Promise<void> {
    const key = this.key(link);
    const shift = Number(choice.offset) || 0;
    if (!key || Math.abs(shift) > MAX_SHIFT_S) return; // what was kept before stays
    const table = this.table();
    this.kept.delete(key); // so it's the newest again
    try {
      if (!choice.id && !shift) {
        if (table) await table.destroy({ where: { song: key } });
        return;
      }
      this.kept.set(key, { choice: { ...(choice.id ? { id: choice.id } : {}), ...(shift ? { offset: shift } : {}) }, at: Date.now() });
      while (this.kept.size > MAX_KEPT) this.kept.delete(this.kept.keys().next().value as string);
      if (table) await table.upsert({ song: key, matchId: choice.id || null, shift });
    } catch (err) {
      console.warn("Couldn't save a lyrics correction:", (err as Error).message);
    }
  }
}

export = LyricsMemory;
