// Volume, play/pause toggling, seeking, time synchronization, and simulated browser commands.

import {
  ADVANCING_MS,
  MAX_DRIFT_S,
  MAX_SEEK_LEAD_S,
  SKIP_KARAOKE_S,
  SKIP_S,
  SYNC_EVERY_MS,
  TOGGLE_COOLDOWN_MS
} from './constants';
import {
  isPagePlayControl,
  type NativeScreenMessage,
  type NativeScreenState,
  type PauseStatePayload,
  type SyncTimePayload
} from './types';

/** Computes Unity normalized volume (0.0 to 1.0). */
export function unityVolume(s: NativeScreenState): number {
  return s.muted || s.warming ? 0 : Math.max(0, Math.min(1, Number(s.volume) / 100 || 0));
}

/** Applies volume to Unity video player component. */
export function applyVolume(s: NativeScreenState): void {
  if (!s.vp) return;
  const v = s.unityVolume();
  if (s.vp.volume !== v) s.vp.volume = v;
}

/** Toggles play/pause state in Unity until matching desired state. */
export function applyPaused(s: NativeScreenState): void {
  const vp = s.vp;
  // A page's video is told a play or pause even before it has a frame (it holds the wish);
  // the world's own player only once it's prepared.
  const page = !!vp && isPagePlayControl(vp);
  if (!vp || (!page && !s.prepared)) return;
  const now = performance.now();
  if (now - s.lastToggleAt < TOGGLE_COOLDOWN_MS) return;
  // A countdown keeps the room's track paused too, unless it's warming (playing muted).
  const paused = s.wantPaused || (s.held() && !s.warming);
  // A play or pause, for watchStalls' grace: not a retry of the same one, as a stalling
  // video that says it isn't playing is retried every few seconds and would never be calm.
  if (paused !== s.lastWantPaused) {
    s.lastWantPaused = paused;
    s.lastPlayPauseAt = now;
  }
  // A page's video is told what's wanted, not toggled: its last report may be behind what it was
  // last asked (a pause asked while it says it's paused, as it couldn't start, still counts).
  // Unity's time moving on since the last toggle is playing, whatever its isPlaying says: some
  // clients keep saying false while it plays. There a play would pause it, and a pause would
  // never be sent.
  const advancing =
    (s.lastAdvancedAt || -Infinity) > s.lastToggleAt && now - (s.lastAdvancedAt || -Infinity) < ADVANCING_MS;
  if (page ? vp.wants() === !paused : (s.playing() || advancing) === !paused) return;
  // At the end, playing again would start the file over. The server moves on instead.
  const d = s.duration();
  if (!paused && (s.endedAt != null || (d && s.localTime() >= d - 0.5))) return;
  if (page) {
    s.lastToggleAt = now;
    s.seenPlaying = false;
    s.trace(`Asking the page to ${paused ? 'pause' : 'play'}`);
    vp.setPlaying(!paused);
    return;
  }
  s.lastToggleAt = now;
  s.seenPlaying = false; // wait for Unity to say it's playing again
  s.trace(
    `PlayToggle to ${paused ? 'pause' : 'play'} (we had Unity as ${s.state!.isPlaying ? 'playing' : 'not playing'}, time ${vp.time})`
  );
  vp.PlayToggle();
  s.state!.isPlaying = !paused; // what it was toggled to, until the next readState says
}

/**
 * Seeks playback to timestamp in seconds.
 */
export function seek(s: NativeScreenState, t: number): void {
  if (!s.vp) return;
  const d = s.duration();
  t = Math.max(0, d ? Math.min(t, d - 0.25) : t);
  // Seeking back from the end plays again; seeking to or past it stays at the end.
  if (s.endedAt != null) {
    if (t >= s.endedAt) return;
    s.endedAt = null;
    s.seenPlaying = false; // still stopped until it's started again
  }
  s.trace(`seek to ${t.toFixed(2)} (Unity's time ${s.vp.time})`);
  s.vp.time = t;
  // A jump while the start is being checked (a sync's, a host seek): only playing from where it
  // landed counts, and it gets the whole wait to do that in.
  if (s.startTimer) s.watchStart(performance.now(), s.startKicks || 0);
  s.lastSeekAt = performance.now();
  s.lastRaw = s.vp.time; // the setter keeps the new value until Unity sends its own
  s.lastTimeAt = s.lastSeekAt; // played time is measured from the seek, not from before a pause
  s.baseTime = t;
  s.baseAt = performance.now();
}

/**
 * Sends time sync request to the server.
 */
export function requestSync(s: NativeScreenState, hard: boolean): void {
  if (s.destroyed || s.isPreview()) return;
  s.pendingSync = { hard: !!hard || (s.pendingSync && s.pendingSync.hard) };
  // native: the server answers the world's own connection, not only a browser page's.
  s.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now(), native: true } });
}

/** Re-synchronizes after track changes or host seek events. */
export function resync(s: NativeScreenState, newRun?: boolean): void {
  if (s.isPreview()) return;
  // The same file started again (a restart, a one-song playlist): its played time and stalls
  // start again, so a long stall early in the new run gets a lower quality, not a dead stop.
  if (newRun) {
    s.playedMs = 0;
    s.smoothMs = 0;
    s.stalls = [];
    // A decision still waiting on checkAddresses belongs to the run before (see afterStalls).
    s.runs = (s.runs || 0) + 1;
    s.stallsDone = false;
    s.inStall = false;
    // Stall time counts from the restart (with its grace), not from when the last run last moved.
    const now = performance.now();
    if (s.preparedAt != null) s.preparedAt = now;
    if (s.lastMovedAt != null) s.lastMovedAt = now;
  }
  s.localOffset = null; // a track change or host seek moves everyone, the skipper too
  s.autoSync = s.core.autoSync === true;
  if (s.core.player) s.wantPaused = !!s.core.player.paused;
  s.hostSyncPending = true;
  s.holdFromCore();
  s.requestSync(true);
  // The same file started again (a restart, a one-song playlist): the room waits for it again.
  if (s.prepared && s.holding()) s.reportReadySoon();
}

/**
 * Handles incoming `SYNC_TIME` response from server, adjusting drift.
 */
export function onSync(s: NativeScreenState, data: SyncTimePayload | null | undefined): void {
  if (!data || !s.prepared || s.isPreview()) return;
  const p = s.core.player;
  if (p && typeof data.currentTrack === 'number' && data.currentTrack !== p.currentTrack) return; // stale
  let hard: boolean | null = s.pendingSync && s.pendingSync.hard;
  const settling = !hard && !!s.settling; // checking a forced jump: corrects with Auto Sync off too
  s.settling = false;
  s.pendingSync = null;
  s.resumeSyncPending = false;
  s.hostSyncPending = false;
  const latency = Math.max(0, Date.now() - Number(data.clientTimestamp || Date.now())) / 2000;
  let serverTime = Number(data.currentTime) + (s.wantPaused ? 0 : latency);
  if (!Number.isFinite(serverTime)) return;
  // A karaoke song counting down to its start: it waits at 0:00, paused, until then.
  if (serverTime < 0) {
    if (!s.wantPaused) s.setHold(-serverTime);
    return;
  }
  // Held, but the world has started: play, and go to where it is.
  // One that loaded late is past its countdown but still muted, going back to its start: it finishes that.
  const finishing = !s.holding() && s.rewindLeft() > 0;
  if (!finishing && s.clearHold()) {
    hard = true;
    s.applyPaused();
  }
  // Made again for a new quality after the viewer had skipped away from the room: it keeps to
  // where they were, relative to the room (see core.js rebuildNativeScreen), until a track
  // change, host seek or resume moves everyone.
  const d = s.duration();
  // A carried offset: where this viewer is to be, back or ahead, within the video (to just
  // before its end, not given up near it). Without one, near the end the server moves on.
  const offset = typeof s.localOffset === 'number' && Number.isFinite(s.localOffset);
  if (offset) {
    serverTime = Math.max(0, serverTime + (s.localOffset as number));
    if (d) serverTime = Math.min(serverTime, d - 0.5);
  } else if (d && serverTime >= d - 0.5) return;
  // Ended with no known length: the server keeps counting until someone skips, so only a
  // host seek or track change (hard) moves it.
  if (s.endedAt != null && !hard) return;
  const drift = serverTime - s.localTime();
  const jump = hard || ((s.autoSync || settling) && Math.abs(drift) > MAX_DRIFT_S);
  // The offset carried to it (core.js rebuildNativeScreen) is gone to once it's there: by this
  // jump (below), or already within reach of it.
  if (offset && (jump || Math.abs(drift) <= MAX_DRIFT_S)) s.offsetSynced = true;
  if (jump) {
    // Still off just after a jump: that is what the jump itself cost, so the next aims ahead by it.
    const now = performance.now();
    // Not from a forced sync: a host seek or track change moves the world, not the jump's cost.
    if (!hard && !s.wantPaused && now - s.lastJumpAt < SYNC_EVERY_MS * 2.5 && Math.abs(drift) <= MAX_SEEK_LEAD_S) {
      s.seekLead = Math.max(0, Math.min(MAX_SEEK_LEAD_S, s.seekLead + drift));
      s.core.nativeSeekLead = s.seekLead;
    }
    s.lastJumpAt = now;
    const lead = s.wantPaused ? 0 : s.seekLead;
    if (!hard) {
      console.log(
        `[NativeScreen] ${drift > 0 ? 'Behind' : 'Ahead'} by ${Math.abs(drift).toFixed(2)}s, jumping${lead ? ` (${lead.toFixed(2)}s ahead, for the time a jump takes here)` : ''}.`
      );
    }
    if (s.warming) clearTimeout(s.rewindTimer); // where the world is, not back to the start after it
    s.seek(serverTime + lead);
    // A forced jump is checked once it has had time to play again (twice at most), as the
    // jump itself takes time and nothing else corrects it while Auto Sync is off.
    if (hard) s.settleLeft = 2;
    clearTimeout(s.settleTimer);
    if (s.settleLeft > 0 && !s.wantPaused) {
      s.settleLeft--;
      s.settleTimer = setTimeout(() => {
        s.settling = true;
        s.requestSync(false);
      }, SYNC_EVERY_MS);
    }
  }
}

/**
 * Dispatches simulated browser command messages (volume, mute, skips, pause).
 */
export function handle(s: NativeScreenState, msg: NativeScreenMessage | null | undefined): void {
  if (!msg || s.destroyed) return;
  switch (msg.path) {
    case Commands.SET_VOLUME:
      if (Number(msg.data) >= 0 && Number(msg.data) <= 100) {
        s.volume = Number(msg.data);
        s.applyVolume();
      }
      break;
    case Commands.MUTE:
      s.muted = msg.data === true || msg.data === 'true';
      s.applyVolume();
      break;
    case Commands.SKIP_BACK:
    case Commands.SKIP_FORWARD: {
      if (s.isPreview()) {
        const step = msg.path === Commands.SKIP_FORWARD ? SKIP_S : -SKIP_S;
        // Not loaded yet (made again for another sound, say): the place it goes on from moves,
        // the default video's start or the preview's.
        if (!s.prepared) {
          if (s.isDefault) s.defaultStart = Math.max(0, (s.defaultStart || 0) + step);
          else s.localStart = Math.max(0, (s.localStart || 0) + step);
          s.startPending = true; // gone to once loaded, 0 included
          break;
        }
        s.seek(s.localTime() + step);
        s.watchRecovery();
        break;
      }
      // A viewer's own skip: stop pulling them back into step until the next track or host seek.
      clearTimeout(s.settleTimer); // a check still to come would undo the skip
      clearTimeout(s.startTimer === null ? undefined : s.startTimer); // so would the check that it started after its countdown (watchStart)
      s.startTimer = null; // which the skip's own seek would otherwise start again
      // and the answer to a forced sync that check already asked for, unless a host seek or
      // track change is waiting for its sync, which still moves everyone.
      if (!s.hostSyncPending) s.pendingSync = null;
      s.settleLeft = 0;
      s.settling = false; // and so would the answer to a check already asked for
      if (s.autoSync) {
        s.autoSync = false;
        s.core.autoSync = false;
        // So the panel's Auto Sync button shows Off, as the browser page's skip does.
        if (typeof s.core.notifyListeners === 'function') {
          s.core.notifyListeners({ path: Commands.AUTO_SYNC_STATE_CHANGED, data: { enabled: false } });
        }
      }
      // Not loaded yet: the skip is kept as an offset from the room's time (on from one already
      // carried), which its first sync goes to; a host seek or track change waiting wins.
      if (!s.prepared) {
        if (s.hostSyncPending) break;
        const roomNow = s.roomTime();
        if (Number.isFinite(roomNow)) {
          const amt = s.core.isKaraoke ? SKIP_KARAOKE_S : SKIP_S;
          // Within the video, as a skip once it's loaded is: its length from the room's track
          // (in milliseconds) until the screen has its own.
          const track = s.currentTrack();
          const d = s.duration() || (track && track.link === s.link ? Number(track.duration) / 1000 || 0 : 0);
          const curOffset = typeof s.localOffset === 'number' && Number.isFinite(s.localOffset) ? s.localOffset : 0;
          const t = roomNow + curOffset + (msg.path === Commands.SKIP_FORWARD ? amt : -amt);
          const target = Math.max(0, d > 0 ? Math.min(t, d - 0.25) : t);
          s.localOffset = target - roomNow;
          s.offsetSynced = false;
        }
        break;
      }
      // The skip wins over a resume sync still waiting or on its way (see PAUSE_STATE_CHANGED),
      // but not over a host seek or track change: its sync still moves everyone, the skipper too.
      clearTimeout(s.resumeSyncTimer);
      if (s.resumeSyncPending) {
        s.resumeSyncPending = false;
        s.pendingSync = s.hostSyncPending ? { hard: true } : null;
      }
      // A skip during the countdown's warming stands: it isn't taken back to the start before
      // the end (it stays muted until then, as the countdown's warming does).
      if (s.warming) {
        clearTimeout(s.rewindTimer);
        s.rewindCancelled = true;
      }
      const amount = s.core.isKaraoke ? SKIP_KARAOKE_S : SKIP_S;
      const delta = msg.path === Commands.SKIP_FORWARD ? amount : -amount;
      // Made again with an offset it hasn't gone to yet (core.js rebuildNativeScreen): its own
      // clock is still near the start, so the skip goes from the room's time plus that offset,
      // which the skip moves on (and still stands, for a screen made again meanwhile).
      const room = s.roomTime();
      if (typeof s.localOffset === 'number' && Number.isFinite(s.localOffset) && !s.offsetSynced && Number.isFinite(room)) {
        // Within the video, as seek keeps it, so the offset kept is where it really goes.
        const d = s.duration();
        const t = room + s.localOffset + delta;
        const target = Math.max(0, d ? Math.min(t, d - 0.25) : t);
        s.localOffset = target - room;
        s.seek(target);
        s.watchRecovery();
        break;
      }
      s.offsetSynced = true; // where it is now is the viewer's (see core.js rebuildNativeScreen)
      s.seek(s.localTime() + delta);
      s.watchRecovery();
      break;
    }
    case Commands.PAUSE_STATE_CHANGED: {
      if (s.isPreview()) break;
      const data: PauseStatePayload =
        msg.data && typeof msg.data === 'object' ? (msg.data as PauseStatePayload) : {};
      // Time Unity sent since the last poll, while it was meant to play, counts for this pause
      // too: the stamp it's decided on may be a poll behind, and once a skipped pause clears it,
      // nothing stamps it again while paused (see poll), so the video would play on.
      const wasMeantToPlay = !s.wantPaused && !(s.held() && !s.warming);
      s.wantPaused = !!data.paused;
      if (s.wantPaused && wasMeantToPlay && s.movedSinceRead(performance.now())) s.lastAdvancedAt = performance.now();
      s.localOffset = null; // a resume goes to the host's point, the skipper too
      s.clearHold(); // the sync after a resume starts it again if the song is still counting down
      const at = Number(data.currentTime);
      // Resumed during a karaoke countdown: wait out what's left of it at 0:00, as onSync does.
      if (!s.wantPaused && Number.isFinite(at)) {
        if (at < 0) s.setHold(-at);
        else s.seek(at + s.seekLead);
      }
      s.lastToggleAt = -Infinity;
      s.applyPaused();
      // Resumed with a sound still on trial, or the earlier sound's one more go not yet seen
      // playing: checked to start, as at loading (not while paused).
      if (
        !s.wantPaused &&
        s.prepared &&
        s.youtubeId &&
        !s.held() &&
        !s.startTimer &&
        ((s.soundTrial && !s.soundSettled) || (s.audioOnce != null && !s.playedOnce))
      ) {
        s.watchStart(performance.now(), 0);
      }
      // Once its pause has used it (above): time moving before the pause isn't proof it plays
      // after a quick resume (see applyPaused).
      if (s.wantPaused) s.lastAdvancedAt = null;
      // On resume, everyone goes to the host's point (above, whatever they skipped to while
      // paused), then one sync a moment later corrects for the time the message took.
      clearTimeout(s.resumeSyncTimer);
      if (!s.wantPaused) {
        s.resumeSyncTimer = setTimeout(() => {
          if (s.wantPaused) return;
          s.resumeSyncPending = true;
          s.requestSync(true);
        }, 1500);
      }
      break;
    }
    case Commands.SYNC_TIME:
      s.onSync(msg.data as SyncTimePayload | null | undefined);
      break;
    case Commands.AUTO_SYNC:
      // The viewer's own Auto Sync button: on pulls them back into step straight away.
      s.autoSync = msg.data === true || msg.data === 'true';
      s.core.autoSync = s.autoSync;
      if (s.autoSync) {
        s.localOffset = null;
        s.requestSync(false);
      } // back in step with the room
      break;
  }
}
