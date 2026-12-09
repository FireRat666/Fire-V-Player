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

module.exports = { roomForLog };
