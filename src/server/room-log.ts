/**
 * @fileoverview A room id as the server's logs show it: a private instance's key (" private:KEY",
 * see public/core.js joinInstanceRoom) hidden, as it lets anyone into that instance. Only for
 * logs: the full id is what rooms are kept and found by.
 * @module server/room-log
 */

interface LoggableCause {
  code?: unknown;
  message?: unknown;
}

interface LoggableError {
  name?: unknown;
  message?: unknown;
  stack?: unknown;
  parent?: unknown;
  original?: unknown;
}

/**
 * @param {*} id - A room (instance) id.
 * @returns {*} The id with any private key replaced by [redacted]; anything else as it was.
 */
function roomForLog(id: string): string;
function roomForLog<T>(id: T): T;
function roomForLog(id: unknown): unknown {
  return typeof id === 'string' ? id.replace(/ private:\S+/g, ' private:[redacted]') : id;
}

/**
 * An error as the server's logs show it, without what a database error carries besides its message
 * (Sequelize's sql, parameters and the driver's error), which may hold a room's full id: its name,
 * message, the database's code and message, and where it was thrown, with private keys hidden.
 * @param {*} err
 * @returns {string}
 */
function errorForLog(err: unknown): string {
  if (!err || typeof err !== 'object') return String(roomForLog(String(err)));
  const e = err as LoggableError;
  const cause = e.parent || e.original;
  let text = `${e.name || 'Error'}: ${roomForLog(String(e.message || ''))}`;
  if (cause && typeof cause === 'object') {
    const c = cause as LoggableCause;
    const code = c.code ? ` ${c.code}` : '';
    if (c.message && c.message !== e.message) text += ` (database${code}: ${roomForLog(String(c.message))})`;
    else if (code) text += ` (database${code})`;
  }
  const frames = typeof e.stack === 'string' ? e.stack.split('\n').filter(l => /^\s+at /.test(l)) : [];
  return frames.length ? `${text}\n${frames.join('\n')}` : text;
}

export = { roomForLog, errorForLog };
