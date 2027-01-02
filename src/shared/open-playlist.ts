// Shared window.FireVPlayer.openPlaylist() command and pending-press coordination.
// Installed by the bootstrap scripts (snippet.js, playlist.js, karaoke.js, playlist-player.js,
// base-player.js) and core.js so it exists as early as possible, survives any load order or
// repeated script load, queues an early press for up to ~15s until the player is ready, never
// throws, returns nothing (JSON-safe, no Promise), and leaves no timers after destroy().

import type { FireVPlayerBuildInfo } from './player';

export const PENDING_OPEN_MS = 15000;
/** The short messages' library, which core.js loads as it starts (setupToastify). */
export const TOASTIFY_URL = 'https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.js';
const STATE_KEY = '__fvpOpenPlaylist';

export interface OpenPlaylistCoreLike {
  destroyed?: boolean;
  blocked?: boolean;
  playlistPanel?: unknown;
  playlistPanelFailed?: boolean;
  openPlaylist?(where?: string): void;
}

interface OpenPlaylistState {
  pendingAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  destroyed: boolean;
  starting: boolean;
  readyCore: OpenPlaylistCoreLike | null;
}

type WindowWithPlayerCore = Window & {
  FireVPlayer?: FireVPlayerBuildInfo;
  videoPlayerCore?: unknown;
};

function safeLog(level: 'log' | 'warn' | 'error', message: string, err?: unknown): void {
  try {
    if (typeof console === 'undefined') return;
    const fn = console[level];
    if (typeof fn !== 'function') return;
    if (err !== undefined) fn.call(console, message, err);
    else fn.call(console, message);
  } catch (_) {}
}

function getFvp(): FireVPlayerBuildInfo | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithPlayerCore;
  return win.FireVPlayer || (win.FireVPlayer = {});
}

function getState(fvp: FireVPlayerBuildInfo): OpenPlaylistState {
  const holder = fvp as Record<string, unknown>;
  const existing = holder[STATE_KEY] as OpenPlaylistState | undefined;
  if (existing && typeof existing === 'object') return existing;
  const state: OpenPlaylistState = {
    pendingAt: 0,
    timer: null,
    destroyed: false,
    starting: false,
    readyCore: null
  };
  try {
    Object.defineProperty(fvp, STATE_KEY, {
      value: state,
      writable: true,
      configurable: true,
      enumerable: false
    });
  } catch (_) {
    holder[STATE_KEY] = state;
  }
  return state;
}

function clearPending(state: OpenPlaylistState): void {
  if (state.timer !== null) {
    try {
      if (typeof clearTimeout === 'function') clearTimeout(state.timer);
    } catch (_) {}
    state.timer = null;
  }
  state.pendingAt = 0;
}

/**
 * Opens or toggles the in-world playlist (or Singers) panel in front of the local player.
 * Safe to call at any time; returns undefined (JSON-safe, never a Promise) and never throws.
 */
function openPlaylistCommand(): void {
  try {
    const fvp = getFvp();
    if (!fvp) return;
    const state = getState(fvp);
    const win = window as WindowWithPlayerCore;
    const rawCore = win.videoPlayerCore;
    const core = rawCore && typeof rawCore === 'object' ? (rawCore as OpenPlaylistCoreLike) : null;

    // A blocked person's press does nothing, silently, as with the other buttons.
    if (core && core.blocked) {
      clearPending(state);
      return;
    }

    // After the player has been destroyed: log why and leave no timers behind.
    if ((core && core.destroyed) || (!core && state.destroyed)) {
      clearPending(state);
      safeLog('warn', '[Core] FireVPlayer.openPlaylist(): cannot open the playlist panel because the player was destroyed.');
      return;
    }

    // Ready: core exists, startup finished (or panel already set up / failed), open in front now.
    const ready = !!(
      core &&
      typeof core.openPlaylist === 'function' &&
      !state.starting &&
      (core.playlistPanel || core.playlistPanelFailed || state.readyCore === core)
    );
    if (ready) {
      clearPending(state);
      core!.openPlaylist!('front');
      return;
    }

    // Before the player is ready: keep only the latest press for up to PENDING_OPEN_MS.
    clearPending(state);
    state.pendingAt = Date.now();
    safeLog('log', '[Core] FireVPlayer.openPlaylist(): player is not ready yet; will open the panel when ready.');
    if (typeof setTimeout === 'function') {
      state.timer = setTimeout(() => {
        state.timer = null;
        if (!state.pendingAt) return;
        state.pendingAt = 0;
        safeLog('warn', '[Core] FireVPlayer.openPlaylist(): player did not become ready in time, dropping the press.');
      }, PENDING_OPEN_MS);
    }
  } catch (e) {
    safeLog('error', '[Core] FireVPlayer.openPlaylist(): could not open the playlist panel:', e);
  }
}

/** Ensures window.FireVPlayer.openPlaylist is installed and shares state across scripts. */
export function installOpenPlaylist(): void {
  const fvp = getFvp();
  if (!fvp) return;
  getState(fvp);
  fvp.openPlaylist = openPlaylistCommand;
}

/** Marks that a player is starting (clears destroyed flag and optionally holds flush until startup finishes). */
export function markPlayerStarting(holdUntilReady: boolean = true): void {
  const fvp = getFvp();
  if (!fvp) return;
  const state = getState(fvp);
  state.destroyed = false;
  state.readyCore = null;
  if (holdUntilReady) state.starting = true;
}

/** Releases the startup hold if startup finishes early or fails without marking ready. */
export function markPlayerStartEnded(): void {
  if (typeof window === 'undefined') return;
  const fvp = (window as WindowWithPlayerCore).FireVPlayer;
  if (!fvp) return;
  getState(fvp).starting = false;
}

/** Marks that a core's panel is temporarily unavailable (e.g. rebuilding during a mode switch). */
export function markPlaylistNotReady(core?: OpenPlaylistCoreLike | null): void {
  if (typeof window === 'undefined') return;
  const fvp = (window as WindowWithPlayerCore).FireVPlayer;
  if (!fvp) return;
  const state = getState(fvp);
  if (!core || state.readyCore === core) state.readyCore = null;
}

/** Marks the player ready to handle openPlaylist() and flushes any recent queued press. */
export function markPlaylistReady(core: OpenPlaylistCoreLike | null | undefined, fromStartup: boolean = false): void {
  const fvp = getFvp();
  if (!fvp) return;
  const state = getState(fvp);
  if (fromStartup) state.starting = false;
  if (!core || core.destroyed) return;
  if (state.starting) return;
  state.destroyed = false;
  state.readyCore = core;
  if (!state.pendingAt) return;
  const age = Date.now() - state.pendingAt;
  clearPending(state);
  if (age > PENDING_OPEN_MS) {
    safeLog('warn', '[Core] FireVPlayer.openPlaylist(): press expired before the player was ready.');
    return;
  }
  if (core.blocked || core.destroyed || typeof core.openPlaylist !== 'function') return;
  try {
    core.openPlaylist('front');
  } catch (e) {
    safeLog('error', '[Core] FireVPlayer.openPlaylist(): could not open the playlist panel:', e);
  }
}

/** Drops any pending early press and its timer (e.g. when the viewer is blocked). */
export function clearPendingOpenPlaylist(): void {
  if (typeof window === 'undefined') return;
  const fvp = (window as WindowWithPlayerCore).FireVPlayer;
  if (!fvp) return;
  clearPending(getState(fvp));
}

/** Clears any pending press timer and marks the player destroyed so later calls leave no timers. */
export function markPlayerDestroyed(): void {
  if (typeof window === 'undefined') return;
  const fvp = (window as WindowWithPlayerCore).FireVPlayer;
  if (!fvp) return;
  const state = getState(fvp);
  clearPending(state);
  state.destroyed = true;
  state.starting = false;
  state.readyCore = null;
}
