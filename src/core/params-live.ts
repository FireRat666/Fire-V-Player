// A live video's times.

import type { LiveRange } from '../shared';
import { LIVE_NEAR_S, LIVE_WINDOW_S } from './constants';
import type { CoreState } from './types';

/**
 * Where the current track's live point is, in its own time, when it's a live video whose live
 * point is known: what the progress bar runs to and seeks can reach. 0 otherwise.
 */
export function liveEnd(core: CoreState, serverNow: number): number {
  const p = core.player;
  const v = p && p.playlist && p.currentTrack !== undefined ? p.playlist[p.currentTrack] : undefined;
  return v && v.live && v.liveStart ? Math.max(0, serverNow - v.liveStart) : 0;
}

/**
 * The part of the current live video a seek can reach: from LIVE_WINDOW_S before its live point
 * (or its start) to the live point. Null when it isn't a live video whose live point is known.
 */
export function liveRange(core: CoreState, serverNow: number): LiveRange | null {
  const end = core.liveEnd(serverNow);
  return end > 0 ? { start: Math.max(0, end - LIVE_WINDOW_S), end } : null;
}

/**
 * A live video's time as how far behind its live point it is: "LIVE" at the live point, else
 * "-1:23:45 / LIVE" (in the caller's timeCode). Months into a stream, its own time means nothing.
 */
export function liveTimeText(t: number, range: LiveRange, timeCode: (s: number) => string): string {
  const behind = range.end - t;
  return behind < LIVE_NEAR_S ? 'LIVE' : `-${timeCode(behind)} / LIVE`;
}

/** Whether a live video's time is at its live point (see liveTimeText). */
export function atLivePoint(t: number, range: LiveRange | null): boolean {
  return !!range && range.end - t < LIVE_NEAR_S;
}
