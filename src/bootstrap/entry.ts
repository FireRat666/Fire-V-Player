// Shared script-tag entry helper for public/playlist.js and public/karaoke.js.

import { installOpenPlaylist } from '../shared';

export type EntryLauncherMethod = 'startPlaylistPlayer' | 'startKaraokePlayer';

export function launchEntry(method: EntryLauncherMethod): void {
  installOpenPlaylist();
  // Capture the current script element immediately, before any async work.
  const playerScript = document.currentScript as HTMLScriptElement;
  const currentScriptUrl = new URL(playerScript.src);

  const start = (): void => {
    window.FireVPlayer![method]!(playerScript);
  };

  if (window.FireVPlayer && window.FireVPlayer[method]) {
    start();
    return;
  }
  const s = document.createElement('script');
  // By an address no browser has kept, so a copy kept from an older build can't start the player
  // (it loads the rest by this build's addresses: see base-player.js).
  s.setAttribute('src', `${currentScriptUrl.origin}/playlist-player.js?r=${Date.now()}`);
  s.addEventListener('load', start, false);
  s.addEventListener('error', () => console.error('Vidya: failed to load playlist-player.js'), false);
  document.body.appendChild(s);
}
