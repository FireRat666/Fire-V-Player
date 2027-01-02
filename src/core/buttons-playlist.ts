// Opening the playlist panel, or a page.

import { markPlaylistReady } from '../shared';
import type { CoreState, TimerHandle } from './types';
import { hasUiKit } from './buttons-screen';

/** Logs why the playlist panel cannot open and shows a short notice on the screen. Never throws. */
export function playlistUnavailable(core: CoreState, reason: string = 'failed'): void {
  const what = core.isKaraoke ? 'Singers' : 'playlist';
  let logMsg: string;
  let screenMsg: string;
  switch (reason) {
    case 'no-kit':
      logMsg = `[Core] Cannot open the ${what} panel: this client does not have the UI Kit.`;
      screenMsg = `This client can't open the ${what} panel.`;
      break;
    case 'not-in-world':
      logMsg = `[Core] Cannot open the ${what} panel: not in a world with the BS SDK.`;
      screenMsg = `The ${what} panel only works in a world.`;
      break;
    case 'not-ready':
      logMsg = `[Core] Cannot open the ${what} panel: the panel is still loading.`;
      screenMsg = `The ${what} panel is still loading.`;
      break;
    default:
      logMsg = `[Core] Cannot open the ${what} panel: the panel failed to build.`;
      screenMsg = `Couldn't open the ${what} panel.`;
      break;
  }
  console.warn(logMsg);
  try {
    core.notice(screenMsg);
  } catch (e) {
    console.error('[Core] Could not show playlist notice:', e);
  }
  try {
    if (core.browser && !core.nativeScreen && typeof Commands !== 'undefined' && Commands.SCREEN_NOTICE) {
      Promise.resolve(core.sendBrowserMessage({ path: Commands.SCREEN_NOTICE, data: { text: screenMsg } }, true)).catch(
        () => {}
      );
    }
  } catch (e) {}
}

/** Toggles or opens the in-world playlist panel. Never throws. */
export function openPlaylist(core: CoreState, where?: string): void {
  if (core.blocked) return;
  if (core.destroyed) {
    console.warn('[Core] Cannot open the playlist panel: the player was destroyed.');
    return;
  }
  // Clicks can arrive twice in quick succession (pointer + trigger), so debounce.
  const now = Date.now();
  if (core._lastPlaylistToggle && now - core._lastPlaylistToggle < 600) return;
  core._lastPlaylistToggle = now;

  // In-world UI Toolkit panel (new SDK), when one was set up for this player.
  if (core.playlistPanel) {
    console.log('[Core] Playlist button pressed (toggling the in-world panel).');
    try {
      Promise.resolve(core.playlistPanel.toggle(where)).catch(e => {
        console.error('[Core] Could not open the playlist panel:', e);
        core.playlistUnavailable('failed');
      });
    } catch (e) {
      console.error('[Core] Could not open the playlist panel:', e);
      core.playlistUnavailable('failed');
    }
    return;
  }
  const reason = core.playlistPanelFailed
    ? 'failed'
    : !core.inWorld()
      ? 'not-in-world'
      : !hasUiKit()
        ? 'no-kit'
        : 'not-ready';
  core.playlistUnavailable(reason);
}

// Old Banter exposed a global window.openPage. Some clients have window.banter.openPage or the
// scene's OpenPage() instead.
export function openPage(core: CoreState, url: string): boolean {
  const shown = core.urlForLog(url);
  try {
    if (typeof window.openPage === 'function') {
      console.log('[Core] Opening page with window.openPage:', shown);
      window.openPage(url);
      return true;
    }
    if (window.banter && typeof window.banter.openPage === 'function') {
      console.log('[Core] Opening page with banter.openPage:', shown);
      window.banter.openPage(url);
      return true;
    }
    const scene = core.banterScene();
    if (scene && typeof scene.OpenPage === 'function') {
      console.log("[Core] Opening page with the scene's OpenPage:", shown);
      scene.OpenPage(url);
      return true;
    }
  } catch (e) {
    console.error('[Core] Failed to open page:', e);
    return false;
  }
  console.warn(`[Core] No openPage API available. URL: ${shown}`);
  return false;
}

// The in-world UI Toolkit panel is used whenever the app has the UI system and its UI Kit
// (including worlds whose settings still say playlist-ui="page", since the 2D pages were removed).
export function shouldUsePlaylistPanel(core: CoreState): boolean {
  if (!window.isBanter) return false;
  const hasKit = hasUiKit();
  const mode = String(core.params['playlist-ui'] || 'auto').toLowerCase();
  if (mode === 'page') {
    console.log('[Core] playlist-ui="page" is no longer supported; using the in-world panel instead.');
  }
  console.log(
    `[Core] UI Kit ${hasKit ? 'found' : 'missing'}: ${hasKit ? 'using the in-world panel' : 'the in-world playlist panel is unavailable in this client'}.`
  );
  return hasKit;
}
export async function setupPlaylistPanel(core: CoreState): Promise<void> {
  core.playlistPanelFailed = false;
  try {
    // The panel's translations (i18n.js), then the panel. Without i18n.js it stays in English,
    // and a load that never finishes doesn't hold the panel up for more than 8 seconds.
    if (typeof FvpI18n === 'undefined') {
      let timer: TimerHandle | undefined;
      const waited = await Promise.race([
        core.setupScript(null, 'i18n').then(() => true),
        new Promise<boolean>(resolve => {
          timer = setTimeout(() => resolve(false), 8000);
        })
      ]);
      clearTimeout(timer);
      if (!waited) console.warn('[Core] i18n.js took over 8s to load: the panel stays in English.');
    }
    if (core.destroyed) return; // cleaned up while waiting: make nothing new
    if (typeof FirePlaylistPanel === 'undefined') {
      await core.setupScript(null, 'playlist-panel');
      if (core.destroyed) return;
    }
    if (typeof FirePlaylistPanel === 'undefined') {
      throw new Error('FirePlaylistPanel did not load.');
    }
    console.log('[Core] Creating the in-world playlist panel.');
    core.playlistPanel = new FirePlaylistPanel!(core);
    // Build in the background so the first click is quick. toggle() waits for it if needed.
    core.playlistPanel.build();
    markPlaylistReady(core);
  } catch (e) {
    console.error('[Core] Could not create the in-world playlist panel:', e);
    core.playlistPanel = null;
    core.playlistPanelFailed = true;
    if (!core.destroyed) markPlaylistReady(core);
  }
}
