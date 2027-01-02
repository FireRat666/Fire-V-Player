// Messages to and from the world this page is a screen in.

import type { OutgoingMessage } from '../shared';
import { NOTICE_MS } from './constants';
import type { TubiDeviceStream } from './external';
import type { PlayerBrowserMessageEvent, PlayerState, SpaceFrame } from './types';

/**
 * Sets up event listeners for messages dispatched from the host Banter world
 * (`bsmessage` or `bantermessage`), deduplicating recent IDs.
 */
export function setupBrowserMessaging(p: PlayerState, spaceFrame: SpaceFrame | null): void {
  const seen: string[] = [];
  // Messages from the world wait until the YouTube player is ready (its onReady), as most of
  // them act on it, and MediaSwitch passes volume and mute to it whatever is playing;
  // drainBrowserMessages runs them then, in order.
  p.browserQueue = [];
  const onMessage = (e: Event | PlayerBrowserMessageEvent): void => {
    const ev = e as PlayerBrowserMessageEvent | null | undefined;
    const message = ev && ev.detail && ev.detail.message;
    try {
      const parsed = JSON.parse(message as string) as { id?: string } | null;
      const id = parsed && parsed.id;
      if (id) {
        if (seen.includes(id)) return;
        seen.push(id);
        if (seen.length > 50) seen.shift();
      }
    } catch (err) {}
    if (!p.player || !p.ytReady) {
      if (p.browserQueue!.length < 100) p.browserQueue!.push(message as string);
      return;
    }
    p.parseMessage(message as string);
  };
  window.addEventListener('bsmessage', onMessage as EventListener);
  window.addEventListener('bantermessage', onMessage as EventListener);
  if (spaceFrame) {
    spaceFrame.listener = (message: string) => onMessage({ detail: { message } });
    spaceFrame.buffer.splice(0).forEach(spaceFrame.listener);
  }
}

/** Runs the world's messages that came before the player was ready (see setupBrowserMessaging). */
export function drainBrowserMessages(p: PlayerState): void {
  const queued = (p.browserQueue || []).splice(0);
  queued.forEach(message => p.parseMessage(message));
}

/**
 * Logs a line here and in the space page's console (core.js), which is the one a viewer sees.
 */
export function worldLog(p: PlayerState, text: string, warn?: boolean, notice?: string): void {
  if (warn) console.warn(text);
  else console.log(text);
  // One a viewer should see: on this screen, and the world puts it on the panel too.
  if (notice) p.core.showToast(notice, NOTICE_MS);
  p.sendBrowserMessage({
    path: Commands.SCREEN_LOG,
    data: { text, warn: !!warn, notice: notice || undefined }
  });
}

/** Dispatches a message back out to the host Banter world environment. */
export function sendBrowserMessage(
  spaceFrame: SpaceFrame | null,
  msg: OutgoingMessage | Record<string, unknown>
): void {
  if (spaceFrame) {
    window.parent.postMessage(JSON.stringify(msg), spaceFrame.target);
  } else if (window.O && typeof window.O.sendMessage === 'function') {
    window.O.sendMessage('app', JSON.stringify(msg));
  } else if (window.bantermessage) {
    window.bantermessage(JSON.stringify(msg));
  } else {
    console.log('No way to message the world, is this in a world?');
  }
}

/**
 * Asks this viewer's world for a Tubi stream looked up from their own device (tubi-native.js),
 * as the server may be in a country Tubi doesn't serve. Null when there's no world to ask, or
 * it couldn't: the server's lookup is used then.
 */
export function askWorldForTubiStream(
  p: PlayerState,
  spaceFrame: SpaceFrame | null,
  link: string
): Promise<TubiDeviceStream | null> {
  const inWorld =
    !!(window.O && typeof window.O.sendMessage === 'function') || !!window.bantermessage || !!spaceFrame;
  if (!inWorld) return Promise.resolve(null);
  p.tubiAsks = p.tubiAsks || new Map();
  const n = (p.tubiAskN = (p.tubiAskN || 0) + 1);
  return new Promise(resolve => {
    // The first lookup makes the hidden Tubi browser, which takes a few seconds.
    const timer = setTimeout(() => {
      p.tubiAsks!.delete(n);
      resolve(null);
    }, 30000);
    p.tubiAsks!.set(n, { resolve, timer });
    p.sendBrowserMessage({ path: Commands.TUBI_STREAM, data: { n, link } });
  });
}

/**
 * Requests the Banter world to simulate a click in the center of the web screen
 * to unlock autoplay on media types (e.g. Twitch) requiring user interaction.
 */
export function clickMiddle(p: PlayerState): void {
  p.core.sendMessage({
    path: Commands.CLICK_BROWSER,
    data: {
      x: Math.round(window.innerWidth / 2),
      y: Math.round(window.innerHeight / 2),
      fx: 0.5,
      fy: 0.5
    }
  });
}
