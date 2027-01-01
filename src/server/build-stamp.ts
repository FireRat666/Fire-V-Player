/**
 * @fileoverview Puts this build's label into the player's own scripts as they are sent, so each
 * script can say which build it came from. A script carries the mark `__FVP_BUILD__` where its
 * build goes (see the line at the top of core.js). The loaders compare the marks: a script that a
 * browser kept from an older build, and handed out beside newer ones, is loaded again, and if it
 * still doesn't match the viewer is told (see Core.loadOwnScript). Scripts without the mark are
 * left to express.static.
 * @module server/build-stamp
 */

import fs = require('fs');
import path = require('path');
import type { NextFunction, Request, RequestHandler, Response } from 'express';

interface CacheEntry {
  mtimeMs: number;
  size: number;
  body: string | null;
}

/** The mark a script carries where its build goes. */
const BUILD_TOKEN = '__FVP_BUILD__';

/**
 * The label as it is put into a script: only characters that are safe in a quoted JavaScript
 * string and need no care in a page, so a label like "2026-12-20 (675dd93)" goes in as it is.
 * @param {string} version
 * @returns {string}
 */
function buildLabel(version: unknown): string {
  return String(version || '').replace(/[^\w .()-]/g, '');
}

/**
 * A script's text with its marks replaced by the build's label. Without a label (no git, no
 * RENDER_GIT_COMMIT) the marks stay, and the scripts treat that as an unknown build.
 * @param {string} source
 * @param {string} version
 * @returns {string}
 */
function stamp(source: string, version: unknown): string {
  const label = buildLabel(version);
  return label ? source.split(BUILD_TOKEN).join(label) : source;
}

/**
 * How long a browser (and Cloudflare, in front of the server) may keep a script. One asked for by
 * an address with this build in it (?v=) is the same for as long as it's asked for, so it's kept,
 * and a visitor coming back needs nothing from the server for it. Any other address is checked each
 * time, so nobody stays on an old build. Only on a deployed server (Render sets
 * RENDER_GIT_COMMIT): elsewhere files may change without a new build.
 * @param {Object} req
 * @param {string} version - This build's label (server/version.js).
 * @returns {string}
 */
function cacheControl(req: Request, version: unknown): string {
  const label = buildLabel(version);
  const own = !!process.env.RENDER_GIT_COMMIT && label !== '' && !!req && !!req.query && req.query.v === label && req.query.r === undefined;
  return own ? 'public, max-age=2592000, immutable' : 'no-cache';
}

/**
 * Express middleware that sends the public folder's scripts that carry the mark, stamped. Unless the
 * address names this build (see cacheControl), the browser is told to check back each time, and an unchanged
 * script is answered "not changed" by its ETag. Read files are kept by their change time.
 * @param {string} root - The public folder.
 * @param {string} version - This build's label (server/version.js).
 * @returns {function(Object, Object, function): void}
 */
function middleware(root: string, version: unknown): RequestHandler {
  const base = path.resolve(root);
  const cache = new Map<string, CacheEntry>(); // file -> { mtimeMs, size, body } (body null: no mark, static sends it)
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !/\.js$/i.test(req.path)) return next();
    let file: string;
    try {
      file = path.resolve(base, '.' + decodeURIComponent(req.path));
    } catch (e) {
      return next();
    }
    if (!file.startsWith(base + path.sep)) return next();
    try {
      const st = await fs.promises.stat(file);
      if (!st.isFile()) return next();
      let entry = cache.get(file);
      if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
        const text = await fs.promises.readFile(file, 'utf8');
        entry = { mtimeMs: st.mtimeMs, size: st.size, body: text.includes(BUILD_TOKEN) ? stamp(text, version) : null };
        cache.set(file, entry);
      }
      if (entry.body === null) return next();
      res.set('Cache-Control', cacheControl(req, version));
      res.type('application/javascript; charset=utf-8');
      // res.send adds the ETag and answers 304 when the browser's copy is the same.
      res.send(entry.body);
    } catch (e) {
      next();
    }
  };
}

export = { BUILD_TOKEN, buildLabel, stamp, cacheControl, middleware };
