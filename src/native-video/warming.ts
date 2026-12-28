// Countdown holds, muted warm-up playback and rewind to WARM_START_S, and post-start movement checks.

import { START_CHECK_MS, START_KICKS, TRACE_MS, WARM_REWIND_MS, WARM_RUN_MS, WARM_START_S } from './constants';
import { isPageVideo, type NativeScreenState } from './types';

/** True while a karaoke song is counting down to its start: the file waits, paused, at 0:00. */
export function holding(s: NativeScreenState): boolean {
  return performance.now() < s.holdUntil;
}

/** The same, for the room's track only: a viewer's own preview of the same file plays through it. */
export function held(s: NativeScreenState): boolean {
  return s.holding() && !s.isPreview();
}

/** Starts a hold from a track change the core has just had, if it's counting down. */
export function holdFromCore(s: NativeScreenState): void {
  if (s.isPreview()) return;
  const left = (Number(s.core.countdownUntil) || 0) - performance.now();
  if (left > 0) s.setHold(left / 1000);
  else s.clearHold();
}

/**
 * Holds the file at its start for `seconds`, then plays it and checks where the world is.
 */
export function setHold(s: NativeScreenState, seconds: number): void {
  if (!s.holding()) s.rewindCancelled = false; // a new countdown: it may go back to its start this time
  s.holdUntil = performance.now() + seconds * 1000;
  clearTimeout(s.countdownTimer);
  const letGo = (): void => {
    const warmed = s.warming;
    s.clearHold(); // its sound comes on now, at the viewer's own level (see clearHold)
    s.lastToggleAt = -Infinity;
    s.applyPaused();
    // Where it is as the sound comes on, to tune WARM_REWIND_MS: Unity's last time, and when
    // it said it (it says it once a second), against when it went back to the start.
    const at = (t: number | undefined): string =>
      t == null ? '?' : `+${((t - s.traceFrom) / 1000).toFixed(2)}s`;
    if (warmed) {
      console.log(
        `[NativeScreen] Countdown over at ${at(performance.now())}: sound on. Went back to the start at ${at(s.rewoundAt)}; Unity last said ${s.vp && s.vp.time} at ${at(s.lastTimeAt)}.`
      );
    }
    s.traceUntil = performance.now() + TRACE_MS;
    s.trace('countdown over');
    console.log(
      `[NativeScreen] Countdown over, playing (Unity says ${s.state && s.state.isPlaying ? 'playing' : 'not playing'}, at ${s.localTime().toFixed(2)}s).`
    );
    s.watchStart(performance.now(), 0);
    // Once it has had a moment to start. Not a forced jump, which would be heard on every
    // screen as the song starts.
    s.countdownTimer = setTimeout(() => s.requestSync(false), 1000);
  };
  s.countdownTimer = setTimeout(() => {
    // Loaded late: it's still going back to its start, so it stays muted until that has landed.
    const wait = s.rewindLeft();
    if (!wait) {
      letGo();
      return;
    }
    console.log(
      `[NativeScreen] Countdown over, but it loaded late: its sound comes on in ${(wait / 1000).toFixed(2)}s, once it's back at its start.`
    );
    s.countdownTimer = setTimeout(letGo, wait);
  }, seconds * 1000);
  if (s.warming) s.scheduleRewind(); // the countdown's end may have moved
  else if (s.prepared && s.localTime() > 0.2) s.seek(0);
  s.lastToggleAt = -Infinity;
  s.warmUp();
  s.applyPaused();
}

// The room's time now, from its state (paused: its currentTime; playing: since its start), or NaN.
export function roomTime(s: NativeScreenState): number {
  const p = s.core.player;
  return p ? (p.paused ? Number(p.currentTime) : Date.now() / 1000 - Number(p.lastStartTime)) : NaN;
}

// After a viewer's own skip (which drops the start check): a sound on trial, or the earlier
// sound's one more go not yet seen playing, is still checked to start, with no nudges to the
// room's time (they'd undo the skip): the recovery alone (see watchStart, its nudges used up).
export function watchRecovery(s: NativeScreenState): void {
  if (!s.prepared || !s.youtubeId || s.wantPaused || s.held()) return;
  if ((s.soundTrial && !s.soundSettled) || (s.audioOnce != null && !s.playedOnce)) {
    s.watchStart(performance.now(), START_KICKS);
  }
}

/**
 * Checks that a video let go after its countdown (or, for YouTube, first loaded to play) really
 * plays: its time moves. If it hasn't after START_CHECK_MS, it goes to where the world is (a
 * seek) and plays, as a viewer's pause and play would, up to START_KICKS times; YouTube still
 * frozen after that goes to the browser.
 */
export function watchStart(s: NativeScreenState, since: number, kicks: number): void {
  clearTimeout(s.startTimer === null ? undefined : s.startTimer);
  // Where it's measured from: where it was let go, or where a jump meanwhile landed (seek
  // starts the wait again from there, with the nudges already used).
  s.startFrom = Number(s.vp && s.vp.time) || 0;
  s.startKicks = kicks;
  s.startTimer = setTimeout(() => {
    s.startTimer = null;
    if (s.destroyed || s.wantPaused || s.held() || s.endedAt != null) return;
    // Unity's own time, which it sends in whole seconds: counting its reports instead took a
    // start that was playing (at 3 s) for a stuck one, and the jump was heard as a stutter.
    // A clock correction can hide progress between these two samples. Count actual
    // playback observed by the poller during this check, never an earlier warm-up.
    const moved =
      (s.lastAdvancedAt != null && s.lastAdvancedAt > since) ||
      (Number(s.vp && s.vp.time) || 0) - (s.startFrom || 0) >= 1;
    console.log(
      `[NativeScreen] ${START_CHECK_MS / 1000}s after starting: time ${moved ? 'moving' : 'not moving'} (Unity: time ${Number(s.vp && s.vp.time).toFixed(2)}, ${s.state && s.state.isPlaying ? 'playing' : 'not playing'}).`
    );
    if (moved) return;
    // The earlier sound's one more go didn't start either: the browser plays it, with no
    // further go and no nudge to the room's time.
    if (s.youtubeId && s.audioOnce != null && !s.soundTrial && !s.playedOnce) {
      console.warn("[NativeScreen] The earlier sound didn't start either, so the browser plays it.");
      s.toBrowser('never started');
      return;
    }
    // A preview or the default video (nothing to sync with): only a sound being tried gets
    // another go; no nudges to the room's time.
    if (s.isPreview()) {
      s.retryEarlierSound();
      return;
    }
    // Still frozen after its nudges: YouTube plays in the browser instead, as each nudge (a
    // jump) has left this viewer's player frozen again. Other files stay, as before.
    if (kicks >= START_KICKS) {
      if (s.youtubeId) {
        // A sound being tried that never started: one more go with the one before (as for one
        // that didn't load), and the browser if that doesn't start either.
        if (s.retryEarlierSound()) return;
        console.warn(
          `[NativeScreen] Still not playing after ${START_KICKS} jumps to where the world is, so the browser plays it.`
        );
        s.toBrowser('never started');
      }
      return;
    }
    console.warn("[NativeScreen] It hasn't started, so it goes to where the world is and plays.");
    s.lastToggleAt = -Infinity;
    s.requestSync(true);
    s.applyPaused();
    s.watchStart(performance.now(), kicks + 1);
  }, START_CHECK_MS);
}

/**
 * A video on the world's own video player (not a page's) that has loaded while a countdown
 * holds it plays muted until the countdown ends, rather than waiting paused at its first frame
 * (see WARM_REWIND_MS). It goes back to its start before the end (scheduleRewind).
 */
export function warmUp(s: NativeScreenState): void {
  if (s.warming || !s.vp || isPageVideo(s.vp) || !s.prepared) return;
  if (!s.held() || s.wantPaused || s.endedAt != null) return;
  const left = s.holdUntil - performance.now();
  s.warming = true;
  s.warmedAt = performance.now();
  s.applyVolume();
  console.log(
    `[NativeScreen] Loaded with ${(left / 1000).toFixed(2)}s of the countdown left: playing it muted until then (Unity's time ${s.vp.time}).`
  );
  s.lastToggleAt = -Infinity;
  s.applyPaused();
  s.scheduleRewind();
}

/** While warming: back to the start WARM_REWIND_MS before the countdown ends (or WARM_RUN_MS after it began playing, if later), still muted. */
export function scheduleRewind(s: NativeScreenState): void {
  // Already back at the start for this countdown: a sync that moves its end by a moment (as
  // each sync's own delay does) doesn't send it back again.
  if (s.rewindCancelled || (s.rewoundFor != null && Math.abs(s.holdUntil - s.rewoundFor) < 500)) return;
  clearTimeout(s.rewindTimer);
  const warmedAt = s.warmedAt === undefined ? NaN : s.warmedAt;
  s.rewindAt = Math.max(performance.now(), s.holdUntil - WARM_REWIND_MS, warmedAt + WARM_RUN_MS);
  s.rewindTimer = setTimeout(() => {
    if (s.destroyed || !s.warming || !s.vp) return;
    s.rewoundAt = performance.now();
    s.rewoundFor = s.holdUntil;
    console.log(
      `[NativeScreen] Back to ${WARM_START_S}s, muted, ${(Math.abs(s.holdUntil - s.rewoundAt) / 1000).toFixed(2)}s ${s.holdUntil >= s.rewoundAt ? 'before the countdown ends' : 'after the countdown ended'} (Unity's time ${s.vp.time}).`
    );
    s.seek(WARM_START_S);
  }, s.rewindAt - performance.now());
}

/**
 * While warming: how much longer the jump back to the start needs before the sound can come on,
 * or 0 when it has had its time (or a skip took its place).
 */
export function rewindLeft(s: NativeScreenState): number {
  if (!s.warming || s.rewindCancelled || s.rewindAt == null) return 0;
  const left = s.rewindAt + WARM_REWIND_MS - performance.now();
  return left > 100 ? left : 0; // timers are a little early or late: that isn't a late load
}

/** Ends a hold, so the next applyPaused may play. */
export function clearHold(s: NativeScreenState): boolean {
  const was = s.holding();
  s.holdUntil = 0;
  clearTimeout(s.countdownTimer);
  // Warming ends with the hold, and its sound comes on.
  clearTimeout(s.rewindTimer);
  s.rewoundFor = null;
  if (s.warming) {
    s.warming = false;
    s.applyVolume();
  }
  if (was) s.lastToggleAt = -Infinity;
  return was;
}
