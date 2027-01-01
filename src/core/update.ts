// Updating the player on this page to the server's build, without leaving the space: the new
// build's launcher is loaded first, and only then is this player taken away and started again.

import type { FireVPlayerBuildInfo, PlayerScriptSource } from '../shared';
import { UPDATE_START_MS, UPDATE_TRIES, UPDATE_TRY_EVERY_MS } from './constants';
import type { CoreState } from './types';

/**
 * Scripts the player loads once and then keeps (by name, `typeof X === 'undefined'`), so they'd
 * stay from the old build. The rest are loaded again by every start.
 */
const LOADED_ONCE = ['FirePlaylistPanel', 'FvpI18n', 'FVP_STRINGS', 'FireSiteBrowser', 'FireQR', 'FireTubiResolver'];

/** The build as the scripts carry it (see buildLabel in server/build-stamp.js), or '' when it isn't known. */
function label(FVP: FireVPlayerBuildInfo, build: unknown): string {
  return typeof FVP.realBuild === 'function' && FVP.realBuild(build) ? String(build).replace(/[^\w .()-]/g, '') : '';
}

/** The server's build, when it isn't the one this player is from and the player can be started again here, or ''. */
export function updateAvailable(core: CoreState): string {
  const FVP = window.FireVPlayer || {};
  const own = label(FVP, (FVP.builds || {}).core);
  const server = label(FVP, core.serverVersion);
  if (!own || !server || own === server || core.destroyed || FVP.playerStarting) return '';
  const started = window.playlistPlayerInstance || window.karaokePlayerInstance;
  return started && core.currentScript && core.currentScript.src && typeof FVP.startPlayer === 'function' ? server : '';
}

/**
 * Waits for the new player to start (true), or for UPDATE_START_MS once its core.js is here (false):
 * it then goes on starting by itself (connecting again until it can).
 */
async function started(ready: Promise<void>): Promise<boolean> {
  let done = false;
  ready.then(() => { done = true; }, () => { done = true; });
  for (let waited = 0; ; waited += 250) {
    await new Promise(resolve => setTimeout(resolve, 250));
    if (done || (window.videoPlayerCore && waited >= UPDATE_START_MS)) return done;
  }
}

/**
 * Opens the panel again once the new player has started, however long that takes: a press kept for
 * it (see openPlaylist in src/shared/open-playlist.ts) only lasts 15 seconds. Not if that player
 * has gone by then, or the viewer has opened the panel already (the same press would close it).
 */
async function reopenPanel(FVP: FireVPlayerBuildInfo, ready: Promise<void>): Promise<void> {
  const core = window.videoPlayerCore as unknown as CoreState | null | undefined;
  try {
    await ready;
  } catch (e) {}
  if (!core || core.destroyed || (window.videoPlayerCore as unknown) !== core) return;
  if (core.playlistPanel && core.playlistPanel.visible) return;
  if (FVP.openPlaylist) FVP.openPlaylist();
}

/**
 * Loads the server's build and starts the player again in it, as this viewer had it (volume,
 * mute, captions, lyrics, Auto Sync), with the panel opened again. False when the new build couldn't be
 * loaded: this player then carries on as it was.
 */
export async function updatePlayer(core: CoreState): Promise<boolean> {
  const want = core.updateAvailable();
  if (!want || core.updating) return false;
  core.updating = true;
  const FVP = window.FireVPlayer!;
  const source = core.currentScript as unknown as PlayerScriptSource;
  const origin = new URL(source.src).origin;
  const mode = core.defaultMode;
  const before = { build: FVP.build, mark: FVP.builds!['base-player'], start: FVP.startPlaylistPlayer, startPlayer: FVP.startPlayer };
  // By addresses nothing has kept (see base-player.js). These two only define things, so the
  // player here isn't touched by them.
  let ok = await FVP.loadScript!(`${origin}/base-player.js?r=${Date.now()}`);
  ok = ok && label(FVP, FVP.build) === want;
  if (ok) {
    delete FVP.startPlaylistPlayer; // playlist-player.js does nothing while there is one
    ok = (await FVP.loadScript!(`${origin}/playlist-player.js?r=${Date.now()}`)) && !!FVP.startPlaylistPlayer;
  }
  if (!ok || core.destroyed) {
    FVP.build = before.build;
    FVP.builds!['base-player'] = before.mark;
    FVP.startPlaylistPlayer = before.start;
    FVP.startPlayer = before.startPlayer;
    core.updating = false;
    console.warn(`[Core] Could not load build ${want}, so the player stays on ${before.build}.`);
    return false;
  }
  console.log(`[Core] Updating the player from build ${before.build} to ${want}.`);
  const keep = {
    volume: core.params.volume,
    mute: core.params.mute === 'true',
    captions: core.captions !== false,
    lyrics: core.lyrics,
    autoSync: core.autoSync === true
  };
  core.destroy();
  const globals = window as unknown as Record<string, unknown>;
  LOADED_ONCE.forEach(name => {
    globals[name] = undefined;
  });
  // Nor do their marks stay: a file only loaded when it's needed (Browse's) would count as out of date.
  Object.keys(FVP.builds!).forEach(name => {
    if (name !== 'base-player' && name !== 'playlist-player') delete FVP.builds![name];
  });
  FVP.staleFiles = [];
  let ready: Promise<void> = Promise.resolve();
  let done = true;
  for (let i = 0; i < UPDATE_TRIES; i++) {
    FVP.keep = keep;
    const player = (await FVP.startPlayer!(source, mode)) as { ready?: Promise<void> } | undefined;
    ready = (player && player.ready) || Promise.resolve();
    done = await started(ready);
    if (window.videoPlayerCore) break;
    // core.js didn't load (the connection dropped just now): nothing is running, so start afresh.
    window.playlistPlayerInstance = window.karaokePlayerInstance = null;
    console.warn(`[Core] The updated player did not start (try ${i + 1} of ${UPDATE_TRIES}).`);
    await new Promise(resolve => setTimeout(resolve, UPDATE_TRY_EVERY_MS));
  }
  delete FVP.keep;
  const reopened = reopenPanel(FVP, ready);
  if (done) await reopened;
  return true;
}
