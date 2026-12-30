// WebSocket connection, heartbeat/silence watchdog, reconnection, server message handling,
// message listeners, state refresh, and track mismatch repair.

import type {
  OutgoingMessage,
  PlayerStateData,
  PlayerUser,
  ServerMessage,
  SharedListRecord,
  SingerItem,
  VideoItem,
  WaitingVideoItem
} from '../shared';
import { setLyricsOf } from '../lyrics/feed';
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
        core.setupWebsocket(type, messageCallback, connectedCallback, closeCallback);
      }, 1000);
    };
    ws.onopen = () => {
      console.log('Websocket connected!');
      resolve();
      connectedCallback!();
      core.sendMessage({ path: Commands.SET_WS_TYPE, data: type });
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

export function parseMessage(core: CoreState, msg: string): void {
  let json: ServerMessage;
  try {
    json = JSON.parse(msg) as ServerMessage;
  } catch {
    return;
  }
  const data = json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : null;
  switch (json.path) {
    case Commands.ERROR:
      // Show the server's reason (e.g. a link this world doesn't allow), not just that it refused.
      console.error(
        (data && data.message) || (typeof json.data === 'string' && json.data) || "I can't let you do that..."
      );
      break;
    case Commands.SET_BLOCKED:
      core.setBlocked(!!(data && data.blocked === true));
      break;
    case Commands.RESET_BROWSER:
      if (window.isBanter && core.browser) {
        // console.log("RESET_BROWSER", {"url": this.initialUrl});
        // The mode may have changed in world since the page first loaded.
        core.setBrowserUrl(core.browserUrl());
      }
      break;
    case Commands.ITEM_REMOVED:
      // Apply the removal directly to the in-world player's playlist state.
      if (core.player && core.player.playlist && data) {
        const index = data.index as number;
        const newCurrentTrack = data.newCurrentTrack as number;
        core.player.playlist.splice(index, 1);
        core.player.currentTrack = newCurrentTrack;
        console.log(`In-world player updated: Removed item at index ${index}, new current track ${newCurrentTrack}`);
      }
      break;
    case Commands.ITEM_APPENDED:
      if (core.player && core.player.playlist && data) {
        const video = data.video as VideoItem;
        core.player.playlist.push(video);
        console.log(`In-world player updated: Appended item "${video.title}"`);
      }
      break;
    case Commands.ITEM_INSERTED:
      if (core.player && core.player.playlist && data) {
        const index = data.index as number;
        const video = data.video as VideoItem;
        // Insert the new video at the specified index.
        core.player.playlist.splice(index, 0, video);
        // The currentTrack index is not affected when inserting after the current song.
        console.log(`In-world player updated: Inserted item at index ${index}`);
      }
      break;
    case Commands.ITEM_MOVED:
      if (core.player && core.player.playlist && data) {
        const oldIndex = data.oldIndex as number;
        const newIndex = data.newIndex as number;
        const newCurrentTrack = data.newCurrentTrack as number;
        const [itemToMove] = core.player.playlist.splice(oldIndex, 1);
        core.player.playlist.splice(newIndex, 0, itemToMove);
        core.player.currentTrack = newCurrentTrack;
        console.log(
          `In-world player updated: Moved item from ${oldIndex} to ${newIndex}, new current track ${newCurrentTrack}`
        );
      }
      break;
    case Commands.ITEM_REPLACED:
      if (core.player && core.player.playlist && data) {
        const index = data.index as number;
        const newVideo = data.newVideo as VideoItem;
        if (core.player.playlist[index]) {
          core.player.playlist[index] = newVideo;
          console.log(`In-world player updated: Replaced item at index ${index}`);
        }
      }
      break;

    case Commands.STOP:
    case Commands.PLAYBACK_UPDATE:
      if (data) {
        // Merge new data into the existing player state.
        // This is crucial because the in-world script shares this state object with the UI.
        core.player = Object.assign(core.player || {}, data.video as PlayerStateData);
        // A song from another play (one before a reconnect) goes; this play's is sent again.
        if (core.nowPlaying && core.nowPlaying.start !== core.player.lastStartTime) core.nowPlaying = null;
        // Joining while a karaoke song counts down to its start (a time below zero): when it
        // ends, as a track change sets it, so the world's video player waits too.
        if (data.type === 'initial-sync') {
          core.roomJoined = true;
          if (core.unsentUnavailable && core.unsentUnavailable.size) core.sendUnavailable();
          const video = (data.video || {}) as PlayerStateData;
          const countdown = -Number(video.currentTime);
          core.countdownUntil = countdown > 0 && video.paused !== true ? performance.now() + countdown * 1000 : 0;
        }
        // The server's build (see server/version.js), shown in the panel. Older servers don't send it.
        if (typeof data.version === 'string') {
          const was = core.serverVersion;
          core.serverVersion = data.version;
          // A server updated since this page loaded its files: they still work together, but
          // the log says so, as it explains new things not being there.
          const FVP = window.FireVPlayer || {};
          if (
            was !== core.serverVersion &&
            typeof FVP.realBuild === 'function' &&
            FVP.realBuild(FVP.build) &&
            FVP.build !== core.serverVersion
          ) {
            console.log(
              `[Core] The server runs build ${core.serverVersion}; this page's files are from build ${FVP.build}.`
            );
          }
        }
      }
      break;
    // Playlist mode: videos added while locked, waiting for the host. The host hears of new ones.
    case Commands.WAITING_VIDEOS:
      if (core.player && data && Array.isArray(data.waiting)) {
        const waiting = data.waiting as WaitingVideoItem[];
        const before = new Set((core.player.waiting || []).map(w => w.v && w.v.link));
        const added = waiting.filter(w => w.v && !before.has(w.v.link));
        core.player.waiting = waiting;
        const isHostNow = core.player.host && window.user && core.player.host.id === window.user.id;
        if (isHostNow && added.length) {
          const w = added[added.length - 1];
          core.showToast(
            `${w.name || 'Someone'} wants to add "${(w.v && w.v.title) || 'a video'}". Approve it in the playlist.`
          );
        }
      }
      break;
    case Commands.SINGER_LIST_UPDATED:
      if (core.player && data) {
        core.player.players = data.players as SingerItem[];
        // The server now sends the list pre-sorted. The client should not re-sort it.
      }
      break;
    // Karaoke: keep the singer queue in step, for the Singers panel and the box trigger.
    case Commands.SINGER_ADDED:
      if (core.player && data && data.player) {
        const singer = data.player as SingerItem;
        if (!Array.isArray(core.player.players)) core.player.players = [];
        if (!core.player.players.some(p => p.id === singer.id)) core.player.players.push(singer);
      }
      break;
    case Commands.SINGER_REMOVED:
      if (core.player && Array.isArray(core.player.players) && data) {
        core.player.players = core.player.players.filter(p => p.id !== data.userId);
      }
      break;
    case Commands.SINGER_MOVED:
      if (core.player && Array.isArray(core.player.players) && data) {
        const oldIndex = data.oldIndex as number;
        const newIndex = data.newIndex as number;
        const list = core.player.players;
        if (oldIndex >= 0 && oldIndex < list.length && newIndex >= 0 && newIndex < list.length) {
          const [moved] = list.splice(oldIndex, 1);
          list.splice(newIndex, 0, moved);
        } else {
          core.requestState();
        }
      }
      break;
    case Commands.AUTO_ADVANCE_STATE_CHANGED:
      if (core.player && data) core.player.autoAdvance = data.autoAdvance as boolean;
      break;
    case Commands.SYNC_TIME:
      json.volume = core.tempVolume;
      core.sendBrowserMessage(json);
      break;
    // The viewer's own skips and Auto Sync, sent here while the world's
    // video player has the browser page's place (see the server's userScreens).
    case Commands.SKIP_FORWARD:
    case Commands.SKIP_BACK:
    case Commands.AUTO_SYNC:
      if (core.nativeScreen) core.nativeScreen.handle(json);
      break;
    case Commands.SET_BROWSER_URL:
      if (window.isBanter && core.browser && data) {
        // console.log("SET_BROWSER_URL", {"url": json.data.link});
        core.setBrowserUrl(data.link as string);
      }
      break;
    case Commands.CLICK_BROWSER:
      if (window.isBanter && data) {
        core.clickBrowser(
          data.x as number | undefined,
          data.y as number | undefined,
          data.fx as number | undefined,
          data.fy as number | undefined
        );
      }
      break;
    case Commands.SHOW_REPLACE_PROMPT:
      // This is a notification for the host in the 3D space to check their playlist UI.
      core.showToast('Video unavailable for a user. Check playlist to replace.', 5000);
      break;
    case Commands.SET_ABSOLUTE_VOLUME:
      core.setAbsoluteVolume(json.data as number);
      break;
    case Commands.SET_VOLUME_INCREMENT:
      core.setVolumeIncrement(json.data as number);
      break;
    case 'pause-state-changed':
      console.log('[CORE] PAUSE_STATE_CHANGED received', json.data);
      if (core.player && data) {
        core.player.paused = data.paused as boolean;
        core.player.currentTime = data.currentTime as number;
        core.player.lastStartTime = data.lastStartTime as number;
        console.log('[CORE] Forwarding to browser player');
        core.sendBrowserMessage(json);
      } else {
        console.log('[CORE] Player state missing, cannot handle pause change.');
      }
      break;
    // The song the room's radio station says it's playing, for the panel (kept with its link, so
    // it only shows while that station is the current track).
    case Commands.NOW_PLAYING:
      core.nowPlaying =
        data && typeof data.link === 'string'
          ? { link: data.link, text: String(data.text || '').slice(0, 200), start: data.start as number }
          : null;
      break;
    // The following keep this.player complete so in-world UI (and host checks) stay accurate.
    case Commands.TRACK_CHANGED:
      if (core.player && data) {
        if (data.playlist) core.player.playlist = data.playlist as VideoItem[];
        core.player.currentTrack = data.newTrackIndex as number;
        core.player.lastStartTime = data.newLastStartTime as number;
        core.player.currentTime = (data.newCurrentTime as number) || 0;
        // A new play's song comes from the server on its next tick (as player.js does); one sent
        // for this very play (before this message) stays.
        if (core.nowPlaying && core.nowPlaying.start !== data.newLastStartTime) core.nowPlaying = null;
        // A time below zero is a countdown to the start (karaoke songs). When it ends, on this
        // device's own clock, for the world's video player (see native-video.js).
        const countdown = -Number(data.newCurrentTime);
        core.countdownUntil = countdown > 0 && data.paused !== true ? performance.now() + countdown * 1000 : 0;
        // The server resumes playback when the track changes (skip, set track, auto-advance).
        core.player.paused = typeof data.paused === 'boolean' ? data.paused : false;
        core.fixTrackMismatch(core.player, data as { track?: VideoItem; newTrackIndex?: number });
        const track =
          core.player.playlist && core.player.currentTrack !== undefined
            ? core.player.playlist[core.player.currentTrack]
            : undefined;
        if (track) core.player.duration = Number(track.duration) / 1000;
        // If this viewer's own karaoke turn just started, end any song preview so their song plays.
        if (
          core.isKaraoke &&
          core.previewVideo &&
          track &&
          track.user &&
          window.user &&
          track.user.id === window.user.id
        ) {
          core.stopPreview();
        }
      }
      break;
    case Commands.LISTS_UPDATED:
      if (core.player && data && Array.isArray(data.lists)) core.player.lists = data.lists as SharedListRecord[];
      break;
    case Commands.PLAYLIST_UPDATED:
      if (core.player && data) {
        core.player.playlist = data.playlist as VideoItem[];
        core.player.currentTrack = data.currentTrack as number;
        // A Twitch video, file or stream gets its length once a player has loaded it.
        const current =
          core.player.playlist && core.player.currentTrack !== undefined
            ? core.player.playlist[core.player.currentTrack]
            : undefined;
        if (current) core.player.duration = (current.duration || 0) / 1000;
      }
      break;
    case Commands.LOCK_STATE_CHANGED:
      if (core.player && data) core.player.locked = data.locked as boolean;
      break;
    // This viewer's Auto Sync choice, as their screen page reports it: kept for the world's
    // video player, which takes the page's place while a file plays (see native-video.js).
    case Commands.AUTO_SYNC_STATE_CHANGED:
      if (data && typeof data.enabled === 'boolean') core.autoSync = data.enabled;
      break;
    case Commands.CAN_TAKE_OVER_STATE_CHANGED:
      if (core.player && data) core.player.canTakeOver = data.canTakeOver as boolean;
      break;
    case Commands.HOST_CHANGED:
      if (core.player && data) core.player.host = data.host as PlayerUser | null;
      break;
    case Commands.VOTING_STATE_CHANGED:
      if (core.player && data) core.player.canVote = data.canVote as boolean;
      break;
    case Commands.HOST_SEEK:
      if (core.player && data) {
        core.player.lastStartTime = data.newLastStartTime as number;
        core.player.currentTime = data.newCurrentTime as number;
        if (typeof data.paused === 'boolean') core.player.paused = data.paused;
      }
      break;
    case Commands.LYRICS_CHANGED:
      if (core.player && data) setLyricsOf(core.player.playlist || [], data);
      break;
    case Commands.LIVE_POSITION:
      // A live video's live point is known: the room's time is now the stream's own (see liveEnd).
      if (core.player && data) {
        core.player.lastStartTime = data.newLastStartTime as number;
        core.player.currentTime = data.newCurrentTime as number;
        (core.player.playlist || []).forEach(v => {
          if (v.link === data.link) {
            v.live = true;
            v.liveStart = data.liveStart as number;
          }
        });
      }
      break;
    case Commands.READY_START:
      // Every screen has loaded the new track, so it starts at a new time: sooner than its wait
      // said, or for karaoke, a full countdown from now (see the server's releaseIfReady).
      if (core.player && data) {
        const track =
          core.player.playlist && core.player.currentTrack !== undefined
            ? core.player.playlist[core.player.currentTrack]
            : undefined;
        if (track && track.link === data.link && !core.player.paused) {
          core.player.lastStartTime = data.newLastStartTime as number;
          core.player.currentTime = data.newCurrentTime as number;
          const left = -Number(data.newCurrentTime);
          core.countdownUntil = left > 0 ? performance.now() + left * 1000 : 0;
        }
      }
      break;
  }
  // A file track needs the world's video player in place of the browser, and back again after.
  try {
    core.updateScreen(json);
  } catch (e) {
    console.error('[Core] Could not switch screens:', e);
  }
  try {
    core.updateScreenButtons();
  } catch (e) {
    console.error('[Core] Could not update the screen buttons:', e);
  }
  core.notifyListeners(json);
}

// Asks the server for the whole player state again (it replies as on joining).
// Returns false when not connected, as the socket then reconnects and refreshes by itself.
export function requestState(core: CoreState): boolean {
  if (!core.connected()) return false;
  core.sendMessage({ path: Commands.REQUEST_STATE });
  return true;
}

// For a TRACK_CHANGED message: when the server's track isn't at that index in this copy
// of the playlist, puts it there and asks for the full state, so the copy lines up again.
// Returns true when the copy was out of date.
export function fixTrackMismatch(
  core: CoreState,
  state: PlayerStateData | null | undefined,
  data: { track?: VideoItem; newTrackIndex?: number } | null | undefined
): boolean {
  if (!state || !data || !data.track) return false;
  if (!Array.isArray(state.playlist)) state.playlist = [];
  const idx = data.newTrackIndex as number;
  const copy = state.playlist[idx];
  if (copy && copy.link === data.track.link) return false;
  console.warn(`Playlist copy is out of date at track ${idx}; refreshing from the server.`);
  state.playlist[idx] = data.track;
  core.requestState();
  return true;
}
