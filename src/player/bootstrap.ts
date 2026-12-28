// Script-load bootstrap: captures document.currentScript immediately, starts the space-page
// postMessage listener and buffer immediately, injects base-player.js with a fresh `r=` query,
// and defines Player inside its load listener once BasePlayer exists.

import { definePlayerClass } from './player';
import { initSpaceFrame } from './space-frame';
import type { PlayerConstructor } from './types';

export function bootstrapPlayer(start: (Player: PlayerConstructor) => void): void {
  const playerScript = document.currentScript as HTMLScriptElement | null;
  const spaceFrame = initSpaceFrame();

  const baseScript = document.createElement('script');
  const currentScriptUrl = new URL((playerScript as HTMLScriptElement).src);
  // By an address no browser has kept, so it's this build's: it loads the rest by addresses with
  // this build in them (see FireVPlayer.loadOwnScript there).
  baseScript.setAttribute('src', `${currentScriptUrl.origin}/base-player.js?r=${Date.now()}`);

  baseScript.addEventListener(
    'load',
    () => {
      const Player = definePlayerClass(playerScript, spaceFrame);
      start(Player);
    },
    false
  );

  document.body.appendChild(baseScript);
}
