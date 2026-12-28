// On-demand script loader for third-party media player SDKs, sharing one load map
// across every source for the life of the page.

import { MEDIA_SCRIPTS } from './constants';

export const mediaScriptLoads: Record<string, Promise<Event>> = {};

/**
 * Dynamically loads an external media player JavaScript SDK by name.
 */
export function loadMediaScript(name: string): Promise<Event> {
  if (!mediaScriptLoads[name]) {
    mediaScriptLoads[name] = new Promise<Event>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = MEDIA_SCRIPTS[name] || name; // a name not in the list is the script's own address
      s.onload = resolve;
      s.onerror = () => {
        delete mediaScriptLoads[name];
        reject(new Error(`Could not load the ${name} player.`));
      };
      document.head.appendChild(s);
    });
  }
  return mediaScriptLoads[name];
}
