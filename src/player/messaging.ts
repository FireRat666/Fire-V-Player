// Bi-directional messaging between the player page, the embedding Banter/Altspace world,
// and the WebSocket server (including message queueing, deduplication, Tubi stream requests,
// and full command dispatch in parseMessage).

import type { PlayerState } from './types';

export {
  setupBrowserMessaging,
  drainBrowserMessages,
  worldLog,
  sendBrowserMessage,
  askWorldForTubiStream,
  clickMiddle
} from './messaging-world';
export { parseMessage } from './messaging-parse';

/** Requests the current playlist from the server. */
export function playPlaylist(p: PlayerState, shouldClear?: boolean): void {
  // In karaoke an empty room is the normal idle state (nobody singing), so the default
  // playlist isn't loaded: it would start its first song as if someone were singing it.
  if (p.core.isKaraoke) return;
  p.core.sendMessage({
    path: Commands.FROM_PLAYLIST,
    data: { id: p.core.params.playlist, shouldClear, fromPlayer: true }
  });
}

/** Reports media duration discovered dynamically by client media players back to the server. */
export function reportMediaDuration(p: PlayerState, link: string, seconds: number): void {
  if (p.previewVideo) return;
  const video = p.currentVideo;
  if (!video || video.link !== link || video.duration) return;
  p.core.sendMessage({ path: Commands.MEDIA_DURATION, data: { link, duration: seconds } });
}
