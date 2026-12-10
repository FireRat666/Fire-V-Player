/**
 * @fileoverview A room id as the server's logs show it: a private instance's key (" private:KEY",
 * see public/core.js joinInstanceRoom) hidden, as it lets anyone into that instance. Only for
 * logs: the full id is what rooms are kept and found by.
 * @module server/room-log
 */

/**
 * @param {*} id - A room (instance) id.
 * @returns {*} The id with any private key replaced by [redacted]; anything else as it was.
 */
function roomForLog(id) {
  return typeof id === 'string' ? id.replace(/ private:\S+/g, ' private:[redacted]') : id;
}

/**
 * An error as the server's logs show it, without what a database error carries besides its message
 * (Sequelize's sql, parameters and the driver's error), which may hold a room's full id: its name,
 * message, the database's code and message, and where it was thrown, with private keys hidden.
 * @param {*} err
 * @returns {string}
 */
function errorForLog(err) {
  if (!err || typeof err !== 'object') return String(roomForLog(String(err)));
  const cause = err.parent || err.original;
  let text = `${err.name || 'Error'}: ${roomForLog(String(err.message || ''))}`;
  if (cause && typeof cause === 'object') {
    const code = cause.code ? ` ${cause.code}` : '';
    if (cause.message && cause.message !== err.message) text += ` (database${code}: ${roomForLog(String(cause.message))})`;
    else if (code) text += ` (database${code})`;
  }
  const frames = typeof err.stack === 'string' ? err.stack.split('\n').filter(l => /^\s+at /.test(l)) : [];
  return frames.length ? `${text}\n${frames.join('\n')}` : text;
}

module.exports = { roomForLog, errorForLog };
