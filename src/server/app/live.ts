// A live video's position, and the song a radio station is playing.

import { videoById, radio, Commands } from './deps.js';
import type { AppSocket, LiveCheckState, RoomPlayerState, LivePositionData } from './types.js';
import {
  LIVE_CHECK_TRIES,
  NOW_PLAYING_POLL_S,
  NOW_PLAYING_MIN_S,
  NOW_PLAYING_MAX_S,
  LIVE_CHECK_GAP_S
} from './settings.js';
import { App } from './app-class.js';

/**
 * Takes a screen's report of where a live video's live point is: YouTube's position in the
 * stream (seconds), read by a screen that opened it there. The first one sets `liveStart`, the
 * server time the stream's position was 0, so the live point is always now - liveStart; and
 * the room's time becomes that position, so seeks, skips and the progress bar are in the
 * stream's own time, the same on every screen. Later reports are ignored.
 * A track without a length that a screen finds live (a link oEmbed answered for) becomes live.
 *
 * @param {Object} ws - The reporting screen's WebSocket.
 * @param {{link: string, position: number}} data
 * @returns {Promise<void>}
 */
export async function setLivePosition(app: App, ws: AppSocket, data: unknown): Promise<void> {
  const player = app.videoPlayers[ws.i];
  const req = data as LivePositionData | null | undefined;
  const position = req && Number(req.position);
  // A 24/7 stream can be months in: YouTube put one at 86 days. 10 years only keeps out nonsense.
  if (!player || !req || typeof req.link !== 'string' || !(position! > 0 && position! < 10 * 365 * 24 * 3600)) return;
  // It sets the room's time for everyone, so only a screen of someone not blocked reports it
  // (YouTube saying the video is live says nothing about the position). The blacklist drops a
  // blocked person's report already; this is in case it's let through.
  if (ws.type !== 'player' || !ws.u || app.blacklist.has(ws.u.id)) return;
  const track = player.playlist[player.currentTrack];
  if (!track || track.link !== req.link || !app.getYoutubeId(track.link) || track.duration || track.liveStart) return;
  // The position is YouTube's as the report came: the time is taken before YouTube is asked,
  // as is the room's time then, which that position is (to move the room's time into the stream's).
  const now = new Date().getTime() / 1000;
  const roomAt = player.paused ? (player.currentTime || 0) : now - player.lastStartTime;
  // A screen's say-so doesn't make a track live: YouTube is asked. A no (or no answer) is asked
  // again on a later report, LIVE_CHECK_GAP_S apart and LIVE_CHECK_TRIES times in all.
  if (!track.live) {
    // Kept beside the track, not on it, as tracks are sent to the clients.
    if (!app.liveChecks) app.liveChecks = new WeakMap();
    let check = app.liveChecks.get(track);
    if (!check || (check.done && !check.live && check.tries < LIVE_CHECK_TRIES && now - check.at >= LIVE_CHECK_GAP_S)) {
      const c: LiveCheckState = check = { tries: (check ? check.tries : 0) + 1, at: now, done: false, live: false };
      c.result = videoById(app.getYoutubeId(track.link) as string).then(v => Boolean(v && (v as { live?: unknown }).live === true), () => false)
        .then(live => { c.done = true; c.live = !!live; return c.live; });
      app.liveChecks.set(track, c);
    }
    const live = await check.result;
    if (!live) {
      console.log(`[LIVE] ${track.link} was reported live, but YouTube doesn't say it is (check ${check.tries} of ${LIVE_CHECK_TRIES}).`);
      return;
    }
    if (player.playlist[player.currentTrack] !== track || track.liveStart) return; // changed meanwhile
  }
  track.live = true;
  track.liveStart = now - position!;
  player.liveTrack = track; // already at the live point (see tickAllInstances)
  player.readyGate = null; // the room goes to the live point, not to a start everyone waits for
  // The room's time moves into the stream's: by as much as the report's position is from the
  // room's time when the report came. Untouched since, that puts it at the live point plus the
  // time YouTube took to answer. A seek or skip by the host meanwhile, or a pause (which stays
  // paused, so a resume goes on from there and not from near the stream's start), moves with it
  // and isn't undone. Never past the live point.
  const later = new Date().getTime() / 1000;
  const roomNow = player.paused ? (player.currentTime || 0) : later - player.lastStartTime;
  player.currentTime = Math.min(later - track.liveStart, Math.max(0, roomNow + position! - roomAt));
  player.lastStartTime = later - player.currentTime;
  player.sockets.forEach(socket => {
    app.send(socket, Commands.LIVE_POSITION, {
      link: track.link, liveStart: track.liveStart, paused: !!player.paused,
      newLastStartTime: player.lastStartTime, newCurrentTime: player.currentTime
    });
  });
  await app.savePlayerState(ws.i);
}

/**
 * A radio station's song, for the stations that say (see radio.nowPlaying): looked up every
 * NOW_PLAYING_POLL_S (or when the song ends, where the station says) while a room with someone
 * in it plays a station, and sent to everyone in it
 * (each socket once per song, so one that joins gets it on the next tick). Nothing waits for the
 * lookup, and one room's is never running twice.
 * @param {Object} player - Room player instance.
 */
export function tickNowPlaying(app: App, player: RoomPlayerState): void {
  const track = player.playlist.length ? player.playlist[player.currentTrack] : null;
  const link = track && radio.nowPlayingKind(track.link) && !(track.duration! > 0) ? track.link : '';
  if (!link || player.paused || !player.sockets.length) {
    // A song from before isn't sent once the station is no longer what plays.
    if (player.nowPlaying && player.nowPlaying.link !== link) player.nowPlaying = null;
    return;
  }
  const now = Date.now();
  if (!player.nowPlayingBusy && (!player.nowPlaying || player.nowPlaying.link !== link || now >= player.nowPlaying.next)) {
    player.nowPlayingBusy = true;
    radio.nowPlaying(link).catch(() => null).then(found => {
      player.nowPlayingBusy = false;
      const current = player.playlist[player.currentTrack];
      if (!current || current.link !== link) return;
      // A song whose end is known (Spoon Radio's) is looked up again just after it ends, though at
      // least NOW_PLAYING_MIN_S apart (a site that's late with the next one) and at most
      // NOW_PLAYING_MAX_S (a song cut short); any other every NOW_PLAYING_POLL_S.
      const at = Date.now();
      const next = found && found.endsAt! > 0
        ? Math.min(Math.max(found.endsAt! + 2000, at + NOW_PLAYING_MIN_S * 1000), at + NOW_PLAYING_MAX_S * 1000)
        : at + NOW_PLAYING_POLL_S * 1000;
      player.nowPlaying = { link, text: found && found.text || '', at, next };
    });
  }
  const np = player.nowPlaying;
  if (!np || np.link !== link) return;
  // Each play counts apart (a new start, even of the same station, gives a new lastStartTime): a
  // screen clears the song when the track changes, so it's sent again for the new play.
  const key = `${np.link}\n${player.lastStartTime}\n${np.text}`;
  player.sockets.forEach(socket => {
    if (socket.nowPlayingSent === key) return;
    // Nothing to say to a socket that never had a song: a station with none sends nothing.
    if (!np.text && !socket.nowPlayingSent) return;
    socket.nowPlayingSent = key;
    app.send(socket, Commands.NOW_PLAYING, { link: np.link, text: np.text, start: player.lastStartTime });
  });
}
