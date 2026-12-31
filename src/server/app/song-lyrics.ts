// The singer's or host's changes to a song's lyrics.

import { lyrics, Commands } from './deps.js';
import type { LyricsOption } from '../../shared/common.js';
import type { AppSocket } from './types.js';
import { App } from './app-class.js';

/**
 * Moves the playing song's lyrics, or takes other ones when they're another song's, for
 * everyone in the room (see Commands.SET_LYRICS). In karaoke only the singer can, as they hear
 * how the words fit and a change by anyone else would throw them off; otherwise the host can.
 * The result is kept for the next time the video is played (see lyrics-memory.js).
 *
 * @param {Object} ws - The client asking.
 * @param {Object} data - { link } and one of { shift }, { next }, { id }, { reset } or { list }.
 * @returns {Promise<void>}
 */
export async function setLyrics(app: App, ws: AppSocket, data: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  const ask = (data || {}) as { link?: unknown; shift?: unknown; next?: unknown; id?: unknown; reset?: unknown; list?: unknown };
  const current = () => player && player.playlist[player.currentTrack];
  const track = current();
  if (!player || !track || !ws.u || !ws.u.id || track.link !== ask.link) return;
  const singer = () => (player.isKaraoke && track.user && track.user.id) || null;
  const allowed = (): boolean => (singer() || player.host.id) === ws.u!.id;
  if (!allowed()) {
    app.send(ws, Commands.ERROR, { message: singer() ? 'Only the singer can change the lyrics.' : 'Only the host can change the lyrics.' });
    return;
  }
  const now = track.lyrics || {};
  const shift = Number(ask.shift);
  if (ask.reset === true) track.lyrics = {};
  else if (ask.list === true) {
    let list: LyricsOption[] = [];
    let error = '';
    try {
      list = (await lyrics.options(track.title || '', track.duration || 0)).map(m => ({
        id: m.id, track: m.track.slice(0, 120), artist: m.artist.slice(0, 120), duration: Math.round(m.duration), first: m.lines[0][2].slice(0, 120), from: m.from
      }));
    } catch (e) {
      error = (e as Error).message;
    }
    app.send(ws, Commands.LYRICS_LIST, { link: track.link, list, ...(error ? { error } : {}) });
    return;
  } else if (ask.next === true || ask.id !== undefined) {
    try {
      const list = await lyrics.options(track.title || '', track.duration || 0);
      // Another song, or another host or mode, since it was asked.
      if (current() !== track || !allowed()) return;
      const picked = list.find(m => m.id === ask.id);
      if (ask.next !== true && !picked) {
        app.send(ws, Commands.ERROR, { message: "Those lyrics aren't there any more. Pick others." });
        return;
      }
      if (!picked && list.length < 2) {
        app.send(ws, Commands.ERROR, { message: list.length ? 'There are no other lyrics for this song.' : 'No timed lyrics were found for this song.' });
        return;
      }
      const at = Math.max(0, list.findIndex(m => m.id === now.id));
      track.lyrics = { id: (picked || list[(at + 1) % list.length]).id };
    } catch (error) {
      app.send(ws, Commands.ERROR, { message: (error as Error).message });
      return;
    }
  } else if (Number.isFinite(shift) && Math.abs(shift) <= 60) {
    const offset = Math.round(((track.lyrics && track.lyrics.offset || 0) + shift) * 100) / 100;
    track.lyrics = { ...track.lyrics, offset: Math.max(-120, Math.min(120, offset)) };
  } else return;
  player.sockets.forEach(socket => app.send(socket, Commands.LYRICS_CHANGED, { link: track.link, lyrics: track.lyrics }));
  const set = track.lyrics;
  app.lyricsMemory.settle(ws.i, track.link, set, () => app.videoPlayers[ws.i] === player && current() === track && track.lyrics === set);
  await app.savePlayerState(ws.i);
}
