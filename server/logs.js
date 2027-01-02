// Generated from src/server/logs.ts by `npm run build`. Do not edit directly.

const crypto = require("crypto");
const express = require("express");
const { Op, fn, col } = require("sequelize");
const KEEP_MS = 7 * 24 * 60 * 60 * 1e3;
const MAX_BYTES = 300 * 1024;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 7;
const LOCKED = "*";
const SHARE_PATHS = ["/api/locked-logs", "/api/logs"];
const MAX_SHARES = 10, SHARE_WINDOW_MS = 60 * 60 * 1e3, MAX_IN_MEMORY = 500;
const HEAD_CHARS = 3e3;
function headerOf(start) {
  const out = { version: "", mode: "", space: "", viewer: "" };
  for (const line of String(start || "").split("\n").slice(0, 30)) {
    const m = /^(Version|Mode|Space|Viewer): (.*)$/.exec(line);
    if (m) out[m[1].toLowerCase()] = m[2].slice(0, 300);
  }
  return out;
}
class SharedLogs {
  /**
   * @param {Object} app - The server App (for dbConnected).
   * @param {Object} models - Sequelize models (server/models).
   */
  constructor(app, models) {
    this.app = app;
    this.models = models;
    this.memory = /* @__PURE__ */ new Map();
    this.shares = /* @__PURE__ */ new Map();
    this.sweeper = setInterval(() => this.sweep().catch(() => {
    }), 60 * 60 * 1e3);
    if (this.sweeper.unref) this.sweeper.unref();
  }
  useDb() {
    return !!(this.app.dbConnected && this.models && this.models.SharedLog);
  }
  makeCode() {
    let code = "";
    for (let k = 0; k < CODE_LENGTH; k++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
    return code;
  }
  /** Whether this address has shared too many logs lately (and counts this one if not). */
  limited(ip) {
    const now = Date.now();
    let entry = this.shares.get(ip);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + SHARE_WINDOW_MS };
      this.shares.set(ip, entry);
    }
    if (entry.count >= MAX_SHARES) return true;
    entry.count++;
    return false;
  }
  async save(text) {
    for (let tries = 0; tries < 5; tries++) {
      const code = this.makeCode();
      if (this.useDb()) {
        const key = LOCKED + code;
        const [, created] = await this.models.SharedLog.findOrCreate({ where: { code: key }, defaults: { code: key, text } });
        if (created) return code;
      } else if (!this.memory.has(code)) {
        this.memory.set(code, { text, at: Date.now() });
        while (this.memory.size > MAX_IN_MEMORY) {
          const oldest = this.memory.keys().next();
          if (oldest.done) break;
          this.memory.delete(oldest.value);
        }
        return code;
      }
    }
    throw new Error("Couldn't find a free code.");
  }
  async load(code) {
    if (this.useDb()) {
      const row = await this.models.SharedLog.findByPk(LOCKED + code, { raw: true }) || await this.models.SharedLog.findByPk(code, { raw: true });
      return row && Date.now() - new Date(row.createdAt).getTime() < KEEP_MS ? row.text : null;
    }
    const entry = this.memory.get(code);
    return entry && Date.now() - entry.at < KEEP_MS ? entry.text : null;
  }
  /**
   * The logs still kept, newest first: { code, at, bytes, version, mode, space }. Only the start
   * of each is read from the database, for its header lines.
   */
  async list() {
    const now = Date.now();
    if (this.useDb()) {
      const rows = await this.models.SharedLog.findAll({
        attributes: ["code", "createdAt", [fn("octet_length", col("text")), "bytes"], [fn("substr", col("text"), 1, HEAD_CHARS), "head"]],
        where: { createdAt: { [Op.gte]: new Date(now - KEEP_MS) } },
        order: [["createdAt", "DESC"]],
        raw: true
      });
      return rows.map((r) => Object.assign({ code: r.code.replace(LOCKED, ""), at: new Date(r.createdAt).getTime(), bytes: Number(r.bytes) || 0 }, headerOf(r.head)));
    }
    const out = [];
    for (const [code, entry] of this.memory) {
      if (now - entry.at >= KEEP_MS) continue;
      out.push(Object.assign({ code, at: entry.at, bytes: Buffer.byteLength(entry.text) }, headerOf(entry.text.slice(0, HEAD_CHARS))));
    }
    return out.sort((a, b) => b.at - a.at);
  }
  /** Adds GET /logs to the admin API's router (server/blacklist.js, which checks the password). */
  setupAdminRoutes(adminRouter) {
    adminRouter.get("/logs", async (req, res) => {
      try {
        res.json({ logs: await this.list(), keptFor: KEEP_MS, saved: this.useDb() });
      } catch (e) {
        const err = e;
        console.error("[LOGS] Could not list the shared logs:", err.message);
        res.status(500).json({ error: "Couldn't list the shared logs." });
      }
    });
  }
  /** Drops logs older than KEEP_MS, and the share counts that have run out. */
  async sweep() {
    const now = Date.now();
    for (const [ip, entry] of this.shares) if (entry.resetAt <= now) this.shares.delete(ip);
    for (const [code, entry] of this.memory) if (now - entry.at >= KEEP_MS) this.memory.delete(code);
    if (this.useDb()) await this.models.SharedLog.destroy({ where: { createdAt: { [Op.lt]: new Date(now - KEEP_MS) } } });
  }
  setupRoutes(expressApp) {
    expressApp.options(SHARE_PATHS, (req, res) => {
      res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" }).sendStatus(204);
    });
    const readText = express.text({ type: () => true, limit: MAX_BYTES });
    const body = (req, res, next) => {
      readText(req, res, (err) => {
        if (!err) {
          next();
          return;
        }
        const bodyErr = err;
        res.set({ "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }).status(bodyErr.status || 400).json({ error: bodyErr.type === "entity.too.large" ? "The log is too big to share." : "The log didn't arrive whole." });
      });
    };
    const limit = (req, res, next) => {
      if (!this.limited(String(req.ip || "unknown"))) {
        next();
        return;
      }
      res.set({ "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }).status(429).json({ error: "Too many logs shared. Wait an hour and try again." });
    };
    expressApp.post(SHARE_PATHS, limit, body, async (req, res) => {
      res.set({ "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
      const text = typeof req.body === "string" ? req.body : "";
      if (!text.trim()) return res.status(400).json({ error: "The log is empty." });
      if (Buffer.byteLength(text) > MAX_BYTES) return res.status(413).json({ error: "The log is too big to share." });
      try {
        const code = await this.save(text);
        console.log(`[LOGS] A log was shared as ${code} (${Buffer.byteLength(text)} bytes).`);
        res.json({ code, keptFor: KEEP_MS });
      } catch (e) {
        const err = e;
        console.error("[LOGS] Could not keep a shared log:", err.message);
        res.status(500).json({ error: "The server couldn't keep the log." });
      }
    });
    expressApp.get("/log/:code", this.app.blacklist.requireAdminLogin(), async (req, res) => {
      const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
      res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      try {
        const text = code ? await this.load(code) : null;
        if (text == null) return res.status(404).type("text/plain").send("No log has that code, or it has been more than a week.");
        res.type("text/plain; charset=utf-8").send(text);
      } catch (e) {
        res.status(500).type("text/plain").send("Couldn't read that log.");
      }
    });
  }
}
module.exports = SharedLogs;
