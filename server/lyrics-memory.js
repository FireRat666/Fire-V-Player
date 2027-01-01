// Generated from src/server/lyrics-memory.ts by `npm run build`. Do not edit directly.

const { Op } = require("sequelize");
const KEEP_MS = 30 * 24 * 60 * 60 * 1e3;
const MAX_SHIFT_S = 15;
const SETTLE_MS = 20 * 1e3;
const SETTLE_STEP_MS = 1e3;
const MAX_KEPT = 5e3;
const MAX_KEY = 300;
class LyricsMemory {
  /**
   * @param {Object} app - The server App (for dbConnected and getYoutubeId).
   * @param {Object} models - Sequelize models (server/models).
   */
  constructor(app, models) {
    this.app = app;
    this.models = models;
    this.kept = /* @__PURE__ */ new Map();
    this.settling = /* @__PURE__ */ new Map();
  }
  table() {
    return this.app.dbConnected && this.models && this.models.LyricsFix || null;
  }
  /** A video's name here: the same for each form of a YouTube link. '' for one too long to keep. */
  key(link) {
    const id = this.app.getYoutubeId(link);
    const key = id ? `youtube:${id}` : String(link || "");
    return key.length <= MAX_KEY ? key : "";
  }
  /** Reads the kept ones from the database, as the server starts, and deletes the old ones there. */
  async load() {
    const table = this.table();
    if (!table) return;
    try {
      const since = new Date(Date.now() - KEEP_MS);
      await table.destroy({ where: { updatedAt: { [Op.lt]: since } } });
      const rows = await table.findAll({ order: [["updatedAt", "DESC"]], limit: MAX_KEPT, raw: true });
      for (const r of rows.reverse()) {
        const at = new Date(r.updatedAt).getTime();
        const shift = Number(r.shift) || 0;
        this.kept.set(r.song, { choice: { ...r.matchId ? { id: r.matchId } : {}, ...shift ? { offset: shift } : {} }, at: Number.isFinite(at) ? at : Date.now() });
      }
    } catch (err) {
      console.warn("Couldn't read the kept lyrics corrections:", err.message);
    }
  }
  /** How a video's lyrics were last corrected, or null. */
  get(link) {
    const key = link ? this.key(link) : "";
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
  settle(room, link, choice, still, player) {
    clearTimeout(this.settling.get(room));
    let played = 0;
    const wait = () => {
      const timer = setTimeout(() => {
        this.settling.delete(room);
        if (!still()) return;
        if (!player.paused && player.sockets.length > 0 && Date.now() / 1e3 >= player.lastStartTime) played += SETTLE_STEP_MS;
        if (played >= SETTLE_MS) this.keep(link, choice).catch(() => {
        });
        else wait();
      }, SETTLE_STEP_MS);
      if (timer.unref) timer.unref();
      this.settling.set(room, timer);
    };
    wait();
  }
  /** Keeps a correction. Lyrics set back to how they come are forgotten instead. */
  async keep(link, choice) {
    const key = this.key(link);
    const shift = Number(choice.offset) || 0;
    if (!key || Math.abs(shift) > MAX_SHIFT_S) return;
    const table = this.table();
    this.kept.delete(key);
    try {
      if (!choice.id && !shift) {
        if (table) await table.destroy({ where: { song: key } });
        return;
      }
      this.kept.set(key, { choice: { ...choice.id ? { id: choice.id } : {}, ...shift ? { offset: shift } : {} }, at: Date.now() });
      while (this.kept.size > MAX_KEPT) this.kept.delete(this.kept.keys().next().value);
      if (table) await table.upsert({ song: key, matchId: choice.id || null, shift });
    } catch (err) {
      console.warn("Couldn't save a lyrics correction:", err.message);
    }
  }
}
module.exports = LyricsMemory;
