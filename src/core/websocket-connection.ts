// The connection to the server: opening it, reconnecting, and sending.

import type { OutgoingMessage, ServerMessage } from '../shared';
import { HEARTBEAT_DEAD_MS, HEARTBEAT_EVERY_MS, HEARTBEAT_REPLY } from './constants';
import type { CoreState } from './types';

// Lets other modules (e.g. the in-world playlist panel) observe server messages.
export function addMessageListener(core: CoreState, fn: (msg: ServerMessage) => void): void {
  core.messageListeners = core.messageListeners || [];
  core.messageListeners.push(fn);
}
export function removeMessageListener(core: CoreState, fn: (msg: ServerMessage) => void): void {
  if (core.messageListeners) core.messageListeners = core.messageListeners.filter(f => f !== fn);
}

// Passes a message to the panel and the other listeners, as if it came from the server.
export function notifyListeners(core: CoreState, json: ServerMessage): void {
  if (core.messageListeners) {
    core.messageListeners.forEach(fn => {
      try {
        fn(json);
      } catch (e) {
        console.error('[Core] Message listener error:', e);
      }
    });
  }
}
export function setupWebsocket(
  core: CoreState,
  type: string,
  messageCallback?: (data: string) => void,
  connectedCallback?: () => void,
  closeCallback?: () => void
): Promise<void> {
  return new Promise(resolve => {
    if (core.destroyed) {
      resolve();
      return;
    }
    const ws = (core.ws = new WebSocket(`${core.getWsProtocol()}://${core.hostUrl}/`));
    let reconnecting = false;
    let answered = false; // this connection's server answers heartbeats
    let heard = false; // anything has come on this connection
    const reconnect = (): void => {
      if (reconnecting) return;
      reconnecting = true;
      clearInterval(core.heartbeatTimer);
      clearTimeout(core.silenceTimer);
      core.roomJoined = false; // until the room's initial-sync on the next connection (see sendUnavailable)
      clearTimeout(core.reconnectTimer);
      core.reconnectTimer = setTimeout(() => {
        if (core.destroyed) return;
        if (closeCallback) {
          closeCallback();
        }
        // The first one to connect is what whoever asked for a connection waits for.
        Promise.resolve(core.setupWebsocket(type, messageCallback, connectedCallback, closeCallback)).then(resolve);
      }, 1000);
    };
    ws.onopen = () => {
      console.log('Websocket connected!');
      resolve();
      connectedCallback!();
      // `again`: the same visit, connecting once more (see clearedFor on the server).
      core.sendMessage(core.connectedOnce ? { path: Commands.SET_WS_TYPE, data: type, again: true } : { path: Commands.SET_WS_TYPE, data: type });
      core.connectedOnce = true;
      // A connection can die without closing (the server restarted behind a proxy, a network
      // change): sending still works, but nothing comes back, so the page shows an old room and
      // its controls do nothing. The server answers a heartbeat at once; with nothing heard for
      // HEARTBEAT_DEAD_MS this one is dropped and a new one made. Only once this server has
      // answered one on this connection, so a server without heartbeats doesn't have its pages
      // reconnect forever, or while nothing at all has come (every server answers joining). The
      // first heartbeat goes now, so its answer comes with the room's and a connection that dies
      // straight after is still noticed.
      core.lastHeard = performance.now();
      clearInterval(core.heartbeatTimer);
      core.heartbeatTimer = setInterval(() => {
        if (core.ws !== ws) {
          clearInterval(core.heartbeatTimer);
          return;
        }
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ path: Commands.HEARTBEAT }));
      }, HEARTBEAT_EVERY_MS);
      // Its own timer, due HEARTBEAT_DEAD_MS after the last thing heard (not at the next
      // heartbeat, up to HEARTBEAT_EVERY_MS later): when it comes due with something heard since,
      // it waits again for the rest.
      const checkSilence = (): void => {
        if (core.ws !== ws) return;
        const quiet = performance.now() - (core.lastHeard || 0);
        if (quiet >= HEARTBEAT_DEAD_MS && (answered || !heard)) {
          console.warn(`[Core] Nothing from the server for ${Math.round(quiet / 1000)}s, so connecting again.`);
          ws.onclose = null;
          ws.onmessage = null;
          try {
            ws.close();
          } catch (e) {}
          reconnect();
          return;
        }
        // Not yet due, or an older server (heard, but no heartbeat answer): looked at again later.
        core.silenceTimer = setTimeout(
          checkSilence,
          quiet < HEARTBEAT_DEAD_MS ? Math.max(1000, HEARTBEAT_DEAD_MS - quiet) : HEARTBEAT_DEAD_MS
        );
      };
      clearTimeout(core.silenceTimer);
      core.silenceTimer = setTimeout(checkSilence, HEARTBEAT_DEAD_MS);
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ path: Commands.HEARTBEAT }));
    };
    ws.onmessage = event => {
      core.lastHeard = performance.now();
      heard = true;
      if (typeof event.data === 'string') {
        if (event.data === HEARTBEAT_REPLY) {
          answered = true;
          return;
        }
        messageCallback ? messageCallback(event.data) : core.parseMessage(event.data);
      }
    };
    ws.onclose = () => {
      console.log('Websocket closed...');
      reconnect();
    };
  });
}
export function connected(core: CoreState): boolean {
  return Boolean(core.ws && core.ws.readyState === WebSocket.OPEN);
}
export function sendMessage(core: CoreState, msg: OutgoingMessage): boolean {
  msg.u = window.user;
  if (core.connected()) {
    core.ws!.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

// Asks the server for the whole player state again (it replies as on joining).
// Returns false when not connected, as the socket then reconnects and refreshes by itself.
export function requestState(core: CoreState): boolean {
  if (!core.connected()) return false;
  core.sendMessage({ path: Commands.REQUEST_STATE });
  return true;
}
