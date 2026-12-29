/**
 * @fileoverview Shared logs. A viewer without the developer tools can share the player's log from
 * the panel's Info view (public/core.js FireLog): it's kept here for a week at a short address,
 * /log/CODE, to send to whoever is helping them. Anyone can share one, but reading one needs the
 * admin page's password (server/blacklist.js), as it holds names, ids and full links. In the database when there is one, else in
 * memory (lost when the server restarts).
 *
 *   POST /api/locked-logs  the log as plain text -> { code }. Servers from before reading needed the
 *                      password don't have it, so a page open through a rollback can't share to one.
 *   POST /api/logs     the same, for pages open since before that address
 *   GET  /log/:code    (admin password only) the log, as plain text
 *   GET  /admin/api/logs   (admin only) the logs still kept, newest first, with their header lines
 * @module server/logs
 */

import crypto = require('crypto');
import express = require('express');
const { Op, fn, col } = require('sequelize') as typeof import('sequelize');
import type { Express, NextFunction, Request, RequestHandler, Response, Router } from 'express';

interface SharedLogHeader {
  version: string;
  mode: string;
  space: string;
  viewer: string;
}

interface SharedLogListItem extends SharedLogHeader {
  code: string;
  at: number;
  bytes: number;
}

interface MemoryLogEntry {
  text: string;
  at: number;
}

interface ShareLimitEntry {
  count: number;
  resetAt: number;
}

interface SharedLogRow {
  code: string;
  text: string;
  createdAt: Date | string | number;
}

interface SharedLogListRow {
  code: string;
  createdAt: Date | string | number;
  bytes?: number | string | null;
  head?: string | null;
}

interface SharedLogModelLike {
  findOrCreate(options: { where: { code: string }; defaults: { code: string; text: string } }): Promise<[unknown, boolean]>;
  findByPk(code: string, options?: { raw?: boolean }): Promise<SharedLogRow | null>;
  findAll(options: Record<string, unknown>): Promise<SharedLogListRow[]>;
  destroy(options: Record<string, unknown>): Promise<unknown>;
}

interface SharedLogsAppLike {
  dbConnected?: boolean;
  blacklist: {
    requireAdminLogin(): RequestHandler;
  };
}

interface SharedLogsModelsLike {
  SharedLog?: SharedLogModelLike;
}

interface BodyParserError {
  status?: number;
  type?: string;
  message?: string;
}

/** How long a shared log is kept. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** The biggest log taken (the panel keeps 400 lines of up to 600 characters). */
const MAX_BYTES = 300 * 1024;
/** Letters and digits that can't be mistaken for each other (no 0/O, 1/I/L), as paste codes. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/**
 * One longer than servers from before reading needed the password make (6), so a code made by one,
 * before or after this server ran, is never the code of a log here.
 */
const CODE_LENGTH = 7;
/**
 * Goes before each code in the database. Servers from before reading needed the password look a log
 * up by its bare code (letters and digits only), so one rolled back to can't show these logs.
 */
const LOCKED = '*';
/** Where logs are sent (see the top of this file). */
const SHARE_PATHS = ['/api/locked-logs', '/api/logs'];
/** Logs one address may share per window, and the most kept in memory without a database. */
const MAX_SHARES = 10, SHARE_WINDOW_MS = 60 * 60 * 1000, MAX_IN_MEMORY = 500;
/** How much of each log's start the admin list reads, for its header lines (FireLog.share's about). */
const HEAD_CHARS = 3000;

/** The header lines of a log's start (playlist-panel.js shareLog's about lines). */
function headerOf(start: unknown): SharedLogHeader {
  const out: SharedLogHeader = { version: '', mode: '', space: '', viewer: '' };
  for (const line of String(start || '').split('\n').slice(0, 30)) {
    const m = /^(Version|Mode|Space|Viewer): (.*)$/.exec(line);
    if (m) out[m[1].toLowerCase() as keyof SharedLogHeader] = m[2].slice(0, 300);
  }
  return out;
}

class SharedLogs {
  app: SharedLogsAppLike;
  models: SharedLogsModelsLike;
  memory: Map<string, MemoryLogEntry>;
  shares: Map<string, ShareLimitEntry>;
  sweeper: ReturnType<typeof setInterval>;

  /**
   * @param {Object} app - The server App (for dbConnected).
   * @param {Object} models - Sequelize models (server/models).
   */
  constructor(app: SharedLogsAppLike, models: SharedLogsModelsLike) {
    this.app = app;
    this.models = models;
    this.memory = new Map(); // code -> { text, at }, without a database
    this.shares = new Map(); // ip -> { count, resetAt }
    this.sweeper = setInterval(() => this.sweep().catch(() => {}), 60 * 60 * 1000);
    if (this.sweeper.unref) this.sweeper.unref();
  }

  useDb(): boolean {
    return !!(this.app.dbConnected && this.models && this.models.SharedLog);
  }

  makeCode(): string {
    let code = '';
    for (let k = 0; k < CODE_LENGTH; k++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
    return code;
  }

  /** Whether this address has shared too many logs lately (and counts this one if not). */
  limited(ip: string): boolean {
    const now = Date.now();
    let entry = this.shares.get(ip);
    if (!entry || entry.resetAt <= now) { entry = { count: 0, resetAt: now + SHARE_WINDOW_MS }; this.shares.set(ip, entry); }
    if (entry.count >= MAX_SHARES) return true;
    entry.count++;
    return false;
  }

  async save(text: string): Promise<string> {
    for (let tries = 0; tries < 5; tries++) {
      const code = this.makeCode();
      if (this.useDb()) {
        const key = LOCKED + code;
        const [, created] = await this.models.SharedLog!.findOrCreate({ where: { code: key }, defaults: { code: key, text } });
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

  async load(code: string): Promise<string | null> {
    if (this.useDb()) {
      // The bare code: one shared before LOCKED.
      const row = await this.models.SharedLog!.findByPk(LOCKED + code, { raw: true })
        || await this.models.SharedLog!.findByPk(code, { raw: true });
      return row && Date.now() - new Date(row.createdAt).getTime() < KEEP_MS ? row.text : null;
    }
    const entry = this.memory.get(code);
    return entry && Date.now() - entry.at < KEEP_MS ? entry.text : null;
  }

  /**
   * The logs still kept, newest first: { code, at, bytes, version, mode, space }. Only the start
   * of each is read from the database, for its header lines.
   */
  async list(): Promise<SharedLogListItem[]> {
    const now = Date.now();
    if (this.useDb()) {
      const rows = await this.models.SharedLog!.findAll({
        attributes: ['code', 'createdAt', [fn('octet_length', col('text')), 'bytes'], [fn('substr', col('text'), 1, HEAD_CHARS), 'head']],
        where: { createdAt: { [Op.gte]: new Date(now - KEEP_MS) } },
        order: [['createdAt', 'DESC']],
        raw: true
      });
      return rows.map(r => Object.assign({ code: r.code.replace(LOCKED, ''), at: new Date(r.createdAt).getTime(), bytes: Number(r.bytes) || 0 }, headerOf(r.head)));
    }
    const out: SharedLogListItem[] = [];
    for (const [code, entry] of this.memory) {
      if (now - entry.at >= KEEP_MS) continue;
      out.push(Object.assign({ code, at: entry.at, bytes: Buffer.byteLength(entry.text) }, headerOf(entry.text.slice(0, HEAD_CHARS))));
    }
    return out.sort((a, b) => b.at - a.at);
  }

  /** Adds GET /logs to the admin API's router (server/blacklist.js, which checks the password). */
  setupAdminRoutes(adminRouter: Router): void {
    adminRouter.get('/logs', async (req: Request, res: Response) => {
      try {
        res.json({ logs: await this.list(), keptFor: KEEP_MS, saved: this.useDb() });
      } catch (e) {
        const err = e as { message?: unknown };
        console.error('[LOGS] Could not list the shared logs:', err.message);
        res.status(500).json({ error: "Couldn't list the shared logs." });
      }
    });
  }

  /** Drops logs older than KEEP_MS, and the share counts that have run out. */
  async sweep(): Promise<void> {
    const now = Date.now();
    for (const [ip, entry] of this.shares) if (entry.resetAt <= now) this.shares.delete(ip);
    for (const [code, entry] of this.memory) if (now - entry.at >= KEEP_MS) this.memory.delete(code);
    if (this.useDb()) await this.models.SharedLog!.destroy({ where: { createdAt: { [Op.lt]: new Date(now - KEEP_MS) } } });
  }

  setupRoutes(expressApp: Express): void {
    // From the space page, which is on the world's own site: plain text, so no preflight.
    expressApp.options(SHARE_PATHS, (req: Request, res: Response) => {
      res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' }).sendStatus(204);
    });
    const readText = express.text({ type: () => true, limit: MAX_BYTES });
    // A log too big (or cut off) is refused with a reason the panel can show, which it can only
    // read with the header that lets the space page see the answer.
    const body = (req: Request, res: Response, next: NextFunction): void => {
      readText(req, res, (err: unknown) => {
        if (!err) { next(); return; }
        const bodyErr = err as BodyParserError;
        res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' })
          .status(bodyErr.status || 400).json({ error: bodyErr.type === 'entity.too.large' ? 'The log is too big to share.' : "The log didn't arrive whole." });
      });
    };
    // Every attempt counts, before the log is read, so one too big, cut off or empty does too.
    // req.ip, from the host's proxy (app.js trust proxy), as paste.js's limit: a header the
    // caller sends, such as cf-connecting-ip, could be changed for each share to dodge it.
    const limit = (req: Request, res: Response, next: NextFunction): void => {
      if (!this.limited(String(req.ip || 'unknown'))) { next(); return; }
      res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' })
        .status(429).json({ error: 'Too many logs shared. Wait an hour and try again.' });
    };
    expressApp.post(SHARE_PATHS, limit, body, async (req: Request, res: Response) => {
      res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
      const text = typeof req.body === 'string' ? req.body : '';
      if (!text.trim()) return res.status(400).json({ error: 'The log is empty.' });
      // The limit above is on the bytes that came in: sent in another character set, the text
      // can come out longer as UTF-8.
      if (Buffer.byteLength(text) > MAX_BYTES) return res.status(413).json({ error: 'The log is too big to share.' });
      try {
        const code = await this.save(text);
        console.log(`[LOGS] A log was shared as ${code} (${Buffer.byteLength(text)} bytes).`);
        res.json({ code, keptFor: KEEP_MS });
      } catch (e) {
        const err = e as { message?: unknown };
        console.error('[LOGS] Could not keep a shared log:', err.message);
        res.status(500).json({ error: "The server couldn't keep the log." });
      }
    });
    // Codes are all capitals, so /log/abc123 works too.
    expressApp.get('/log/:code', this.app.blacklist.requireAdminLogin(), async (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      try {
        const text = code ? await this.load(code) : null;
        if (text == null) return res.status(404).type('text/plain').send('No log has that code, or it has been more than a week.');
        res.type('text/plain; charset=utf-8').send(text);
      } catch (e) {
        res.status(500).type('text/plain').send("Couldn't read that log.");
      }
    });
  }
}

export = SharedLogs;
