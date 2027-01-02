// Space-page iframe bridge: starts listening immediately as player.js loads,
// buffering messages from the embedding space page until the player is ready.

import type { SpaceFrame } from './types';

// In Altspace this page can run in an iframe on the space page instead of in a browser of its
// own (core.js, the `space-screen` setting). The space page then says so in the address
// (embed=space, po = its origin), and messages go both ways by postMessage, with that page only.
// Listening starts now, so messages that come before the player is set up aren't lost.
export function initSpaceFrame(): SpaceFrame | null {
  const query = new URLSearchParams(location.search);
  if (query.get('embed') !== 'space' || window.parent === window) return null;
  const origin = query.get('po') || '';
  // Where the browser says which page embeds this one, it has to be the one named.
  const ancestors = location.ancestorOrigins;
  if (!origin || (ancestors && ancestors.length && ancestors[0] !== origin)) {
    console.warn('[Player] Framed by a page other than the one named, so not talking to it.');
    return null;
  }
  const frame: SpaceFrame = {
    origin,
    target: origin === 'null' ? '*' : origin,
    buffer: [],
    listener: null
  };
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent || e.origin !== origin || typeof e.data !== 'string') return;
    if (frame.listener) frame.listener(e.data);
    else if (frame.buffer.length < 100) frame.buffer.push(e.data);
  });
  return frame;
}
