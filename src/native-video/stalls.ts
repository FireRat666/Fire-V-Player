// SDK player failure handling, browser handoff, YouTube stall detection, quality drop decisions,
// and server-side IPv4/IPv6 mismatch diagnostics.

import {
  LONG_STALL_MS,
  SMOOTH_PLAY_MS,
  STALL_GRACE_MS,
  STALL_MS,
  STALL_WINDOW_MS,
  STALLS
} from './constants';
import type { NativeScreenState } from './types';

/**
 * Why the SDK's player stopped for good, in its own words (a host that answered 403, say), or ''.
 * The SDK sends it to the page as it changes; readState asks too, while it isn't playing. SDKs
 * from before 4.0.45 never say.
 */
export function sdkFailure(s: NativeScreenState): string {
  const said = (s.state && s.state.failure) || (s.vp && s.vp.failure);
  return String(said || '').trim(); // unset, the SDK's is a String object
}

/**
 * The SDK's player has stopped for good: no play or jump starts it again, so the browser takes
 * over at once. The log says why, where it was, and which IP version the lookup and player used.
 */
export function playerFailed(s: NativeScreenState, reason: string): void {
  s.warned = true;
  console.warn(
    `[NativeScreen] The SDK's video player stopped ${s.link}: ${reason} (${s.prepared ? `loaded, at ${s.localTimeAt(false).toFixed(1)}s` : 'before it loaded'}${s.youtubeId ? `, ${s.height}p` : ''}).`
  );
  if (s.youtubeId && s.m) s.logSeen();
  // A sound being tried: one more go with the one before it, as when it doesn't load.
  if (s.retryEarlierSound()) return;
  s.toBrowser('player failed', reason);
}

/** The world's player can't play it (or didn't set up in time): the browser plays it, and these words go. */
export function toBrowser(s: NativeScreenState, why?: string, reason?: string): void {
  // Once per screen: a lookup answering after the setup's deadline doesn't send it (and count it) again.
  if (s.wentToBrowser) return;
  s.wentToBrowser = true;
  s.soundFailed();
  s.overlayDone = true;
  clearInterval(s.overlayTimer);
  s.showOverlay(false);
  if (s.vp && why !== undefined && ['cut off', 'never started', 'kept stalling', 'not loaded in time'].includes(why)) {
    console.log(
      `[NativeScreen] The SDK's video player gave no reason (${s.vp.failure === undefined ? "this SDK can't say" : 'it reports no failure'}).`
    );
  }
  if (s.core.playFileInBrowser) s.core.playFileInBrowser(s.link, why, reason);
}

/**
 * YouTube only: whether the video keeps stalling for this viewer (its time standing still while
 * it should be playing), and if so, a quality down (core.js dropYouTubeQuality). The world's
 * player says nothing of buffering, so the time is all there is to go by.
 */
export function watchStalls(s: NativeScreenState, now: number): void {
  if (s.stallsDone) return;
  if (s.preparedAt == null) s.preparedAt = now;
  if (s.lastMovedAt == null) s.lastMovedAt = now;
  const still = s.stuckFor(now);
  if (still < STALL_MS) {
    s.inStall = false;
    return;
  }
  if (!s.inStall) {
    s.inStall = true;
    s.smoothMs = 0; // a smooth run is one with no stall in it
    s.stalls = (s.stalls || []).filter(t => now - t < STALL_WINDOW_MS);
    s.stalls.push(now);
    console.log(`[NativeScreen] Stalling at ${s.height}p (${s.stalls.length} in the last minute).`);
  }
  // Only the last minute's stalls decide (this one has gone on a while: older ones may have aged out meanwhile).
  s.stalls = (s.stalls || []).filter(t => now - t < STALL_WINDOW_MS);
  // This stall counts even when its own entry has aged out (polls held up for a minute).
  const count = Math.max(s.stalls.length, 1);
  if (count >= STALLS || still >= LONG_STALL_MS) {
    s.stallsDone = true;
    // A dead stop only after it has played a while (SMOOTH_PLAY_MS): a first stall straight
    // after loading may be a slow connection, so it gets a lower quality as before.
    const played = (s.playedMs || 0) >= SMOOTH_PLAY_MS;
    s.afterStalls(count === 1 && still >= LONG_STALL_MS && played);
  }
}

/**
 * How long the video has stood still while it should be playing (ms), or 0 when it isn't
 * meant to be playing now (paused, held, ended, or just after loading, a seek or a play or pause).
 */
export function stuckFor(s: NativeScreenState, now: number): number {
  const d = s.duration();
  const preparedAt = s.preparedAt === undefined ? NaN : s.preparedAt;
  const lastMovedAt = s.lastMovedAt === undefined ? NaN : s.lastMovedAt;
  const calm = now - Math.max(preparedAt, s.lastPlayPauseAt || -Infinity, s.lastSeekAt || -Infinity) > STALL_GRACE_MS;
  const shouldPlay =
    calm && !s.wantPaused && !s.held() && s.endedAt == null && !(d && s.localTimeAt(false) >= d - 2);
  // Since it last moved, or since it was last meant to play again (a pause isn't a stall), or
  // since a seek's grace ended (its loading isn't a stall).
  return shouldPlay
    ? now - Math.max(lastMovedAt, s.lastPlayPauseAt || -Infinity, (s.lastSeekAt || -Infinity) + STALL_GRACE_MS)
    : 0;
}

/**
 * It kept stalling, or stopped dead. YouTube refusing the player (see checkAddresses), or one
 * dead stop after playing smoothly (YouTube cutting it off, which a lower quality doesn't
 * help), go to the browser at the same quality. Otherwise it drops a quality for this viewer,
 * and with none lower left the browser plays it (Reload Screen tries this again).
 */
export async function afterStalls(s: NativeScreenState, deadStop: boolean): Promise<void> {
  const movedAt = s.lastMovedAt;
  const toggledAt = s.lastPlayPauseAt;
  const soughtAt = s.lastSeekAt;
  const timeWas = s.vp && s.vp.time;
  const run = s.runs;
  const mismatch = await s.checkAddresses();
  // A new run meanwhile (see resync) watches its own stalls.
  if (s.destroyed || s.warned || s.runs !== run) return;
  // The check can take seconds: if it has moved at all meanwhile (even if it has stopped
  // again since, which is a new stall), or the viewer paused or sought, nothing changes, and
  // stalls are watched again from here.
  // Unity's time is checked too, as a poll may not have read its move yet.
  const changed =
    s.lastMovedAt !== movedAt ||
    s.lastPlayPauseAt !== toggledAt ||
    s.lastSeekAt !== soughtAt ||
    (s.vp && s.vp.time) !== timeWas;
  if (changed || s.stuckFor(performance.now()) < STALL_MS) {
    console.log(`[NativeScreen] Moving again at ${s.height}p, so it stays as it is.`);
    s.stallsDone = false;
    s.inStall = false; // the stalls in the last minute still count toward STALLS
    return;
  }
  if (mismatch) {
    s.toBrowser('ip mismatch');
    return;
  }
  // A sound being tried that stalls: one more go with the sound before, ahead of a lower quality.
  if (s.retryEarlierSound()) return;
  if (deadStop) {
    console.warn(
      `[NativeScreen] Stopped dead at ${s.height}p after playing smoothly: YouTube likely cut it off, so the browser plays it (no lower quality).`
    );
    s.toBrowser('cut off');
    return;
  }
  if (!s.core.dropYouTubeQuality(s.height)) s.toBrowser('kept stalling');
}

/**
 * Whether YouTube will refuse this viewer's player its addresses: the server saw the player
 * fetch the playlists over IPv4, and YouTube tied them to IPv6 (see server/youtube/hls.js).
 * False when it can't tell.
 */
export async function checkAddresses(s: NativeScreenState): Promise<boolean> {
  if (!s.m || !s.core.ytResolver) return false;
  const r = await s.core.ytResolver.seen(s.m);
  if (r && r.mismatch) {
    console.warn(
      `[NativeScreen] ${s.link}: the world's player fetches over IPv4, but YouTube tied this lookup to IPv6, so YouTube refuses it (403).`
    );
    return true;
  }
  return false;
}

/**
 * For the log, once a YouTube video hasn't loaded, or has failed: whether this lookup's playlists were
 * fetched from this server, and over which IP, so a player that never asked (or couldn't
 * reach the server) is told apart from one YouTube refused the video to. The server keeps
 * this by lookup, which a kept lookup shares with earlier players of the same video in the
 * last few minutes, so a fetch may be theirs rather than this player's.
 */
export async function logSeen(s: NativeScreenState): Promise<void> {
  const r = s.core.ytResolver && s.m ? await s.core.ytResolver.seen(s.m) : null;
  const ip = (n: number | undefined): string => (n === 4 || n === 6 ? `IPv${n}` : 'an unknown IP');
  const what = !r
    ? "the server couldn't be asked whether this lookup's playlists were fetched"
    : // The server notes only playlists it sent: one it refused (a short name it no longer has,
      // after a restart) leaves no note either.
      !r.seen
      ? "the server has no playlist for this lookup on record as sent: the world's player didn't ask, or the server refused it"
      : `this lookup's playlists were fetched over ${ip(r.client)} (by this player, or an earlier one of the same video; the lookup is tied to ${ip(r.bound)})${s.prepared ? '' : ', but the video never loaded from YouTube'}`;
  console.warn(`[NativeScreen] ${s.youtubeId}: ${what}.`);
}
