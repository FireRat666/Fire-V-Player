// Bi-directional messaging between the player page, the embedding Banter/Altspace world,
// and the WebSocket server (including message queueing, deduplication, Tubi stream requests,
// and full command dispatch in parseMessage).

import type { OutgoingMessage, VideoItem } from '../shared';
import { setLyricsOf } from '../lyrics/feed';
import {
  NOTICE_MS,
  SILENCE_VIDEO_URL,
  SkipJumpTimeKaraoke,
  SkipJumpTimePlaylist
} from './constants';
import type { TubiDeviceStream } from './external';
import { handleSyncTime } from './sync';
import type {
  CaptionTrackData,
  HostSeekData,
  IncomingPlayerMessage,
  ItemAppendedData,
  ItemInsertedData,
  ItemMovedData,
  ItemRemovedData,
  ItemReplacedData,
  LivePositionData,
  NowPlayingData,
  PauseStateChangedData,
  PlaybackUpdateData,
  PlayerBrowserMessageEvent,
  PlayerState,
  PlaylistUpdatedData,
  ReadyStartData,
  ScreenNoticeData,
  SpaceFrame,
  SyncTimeData,
  TrackChangedData,
  TubiStreamResultData
} from './types';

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

/** Reports media duration discovered dynamically by client media players back to the server. */
export function reportMediaDuration(p: PlayerState, link: string, seconds: number): void {
  if (p.previewVideo) return;
  const video = p.currentVideo;
  if (!video || video.link !== link || video.duration) return;
  p.core.sendMessage({ path: Commands.MEDIA_DURATION, data: { link, duration: seconds } });
}

/** Parses and dispatches incoming WebSocket and host messages to appropriate handlers. */
export function parseMessage(p: PlayerState, msg: string): void {
  let json: IncomingPlayerMessage;
  try {
    json = JSON.parse(msg) as IncomingPlayerMessage;
  } catch {
    return;
  }
  // Messages from the in-world script carry its current mode, which can change in world.
  if (json && typeof json.km === 'boolean') p.core.isKaraoke = json.km;
  // ...and this viewer's closed captions setting.
  if (json && typeof json.cc === 'boolean' && json.cc !== (p.core.captions !== false)) {
    p.core.captions = json.cc;
    p.applyCaptions(true);
  }
  // ...and whether they see lyrics.
  if (json && json.ly) p.core.lyrics = json.ly;
  switch (json.path) {
    // Words from the world (a video YouTube won't play here, which its player didn't take back).
    case Commands.SCREEN_NOTICE: {
      const d = json.data as ScreenNoticeData | null | undefined;
      if (d && typeof d.text === 'string') p.core.showToast(d.text.slice(0, 300), NOTICE_MS);
      break;
    }
    case Commands.SET_VOLUME: {
      const vol = Number(json.data);
      if (vol >= 0 && vol <= 100) {
        p.core.params.volume = vol;
        p.setVolume(json.type);
        p.setMute();
        p.sendBrowserMessage(json as Record<string, unknown>);
      }
      break;
    }
    case Commands.TUBI_STREAM_RESULT: {
      const d = (json.data || {}) as TubiStreamResultData;
      const wait = d.n !== undefined && p.tubiAsks ? p.tubiAsks.get(d.n) : undefined;
      if (wait) {
        p.tubiAsks!.delete(d.n!);
        clearTimeout(wait.timer);
        wait.resolve(
          d.ok && /^https:\/\//.test(String(d.url || '')) ? { url: d.url!, mature: d.mature !== false } : null
        );
      }
      break;
    }
    case Commands.PREVIEW_VIDEO:
      p.applyPreview((json.data as VideoItem | null) || null);
      break;
    case Commands.SKIP_BACK:
    case Commands.SKIP_FORWARD: {
      // While previewing a song, skip by the 5s playlist step so the viewer can check the lyrics,
      // without turning off AutoSync or pausing for the host.
      if (p.previewVideo) {
        const amount = SkipJumpTimePlaylist;
        const forward = json.path === Commands.SKIP_FORWARD;
        p.player!.seekTo(Math.max(0, p.player!.getCurrentTime() + (forward ? amount : -amount)));
        p.player!.playVideo();
        p.core.showToast(`${forward ? '+' : '-'}${amount}s (preview)`);
        break;
      }
      // A viewer's own skip. While the host has paused it stays paused (playing on would put
      // them ahead of everyone); the host's resume brings everyone to the same point.
      p.disableAutoSync(true);
      // The skip wins over a resume sync still waiting or on its way (see pause-state-changed).
      clearTimeout(p.resumeSyncTimer);
      if (p.resumeSyncPending) {
        p.resumeSyncPending = false;
        p.isResumingFromPassthrough = false;
        p.startSyncPasses = 0;
      }
      const amount = p.core.isKaraoke ? SkipJumpTimeKaraoke : SkipJumpTimePlaylist;
      const forward = json.path === Commands.SKIP_FORWARD;
      const hostPaused = !!(p.playerData && p.playerData.paused);
      const by = forward ? amount : -amount;
      const frame = p.pausedFrame;
      // A live video still loading at its live point: where that is isn't known until its frame
      // is up, so the skip is kept until then (see endPausedFrame).
      if (hostPaused && frame && frame.start === null) frame.skip += by;
      else {
        const to = (frame && frame.start !== null ? frame.start : p.player!.getCurrentTime()) + by;
        if (hostPaused) p.holdPausedAt(to);
        else {
          p.player!.seekTo(to);
          p.player!.playVideo(); // seeking can stop playback
        }
      }
      p.core.showToast(`${forward ? '+' : '-'}${amount}s${hostPaused ? ' (the host has paused it)' : ''}`);
      break;
    }
    case Commands.AUTO_SYNC:
      if (json.data) {
        p.enableAutoSync();
      } else {
        p.disableAutoSync();
      }
      break;
    case Commands.PLAYBACK_UPDATE: {
      const data = json.data as PlaybackUpdateData;
      // If this is the very first message a client gets, it should replace its state.
      // For all subsequent updates, it should merge, because some updates might be
      // partial (e.g., not including the full playlist).
      if (data.type === 'initial-sync') {
        p.playerData = data.video;
      } else {
        // Merge new data into the existing player state.
        // This prevents the playlist from being wiped out on updates that don't include it.
        p.playerData = Object.assign(p.playerData || {}, data.video);
      }
      // A song from another play (one before a reconnect) goes, as in core.js; this play's is sent again.
      if (p.nowPlaying && p.playerData && p.nowPlaying.start !== p.playerData.lastStartTime) p.applyNowPlaying(null);
      // How far this device's clock is from the server's, for working out the live position later.
      if (
        data.video &&
        Number.isFinite(Number(data.video.lastStartTime)) &&
        Number.isFinite(Number(data.video.currentTime)) &&
        !data.video.paused
      ) {
        p.clockSkew = Date.now() / 1000 - (Number(data.video.lastStartTime) + Number(data.video.currentTime));
      }

      // The specific 'set-track' logic is now handled by the TRACK_CHANGED command.
      if (data.type === 'stop' && p.readyToPlay && !p.previewVideo) {
        p.player!.loadVideoById(p.core.getId(SILENCE_VIDEO_URL), 0);
      }
      // The initial sync waits for the player (startPlaying), unless the player was first.
      if (data.type === 'initial-sync' && p.readyToPlay && !p.previewVideo) p.playInitialSync();
      break;
    }
    case Commands.PLAYLIST_UPDATED: {
      const data = json.data as PlaylistUpdatedData;
      // This message is sent when the playlist order changes (e.g., move up/down).
      // We need to update the player's internal copy of the playlist and current track index
      // to stay in sync, even if the video itself doesn't change.
      if (p.playerData) {
        p.playerData.playlist = data.playlist;
        p.playerData.currentTrack = data.currentTrack;
      }
      // A track change not applied yet (the player wasn't ready) takes the new order too, or it
      // would put the old one back. Its track and times stay.
      if (p.pendingTrackChange) {
        p.pendingTrackChange.playlist = data.playlist;
        p.pendingTrackChange.newTrackIndex = data.currentTrack;
      }
      break;
    }
    // --- Add granular playlist management to keep the player's state in sync ---
    case Commands.ITEM_REMOVED: {
      const data = json.data as ItemRemovedData;
      if (p.playerData && p.playerData.playlist) {
        p.playerData.playlist.splice(data.index, 1);
        p.playerData.currentTrack = data.newCurrentTrack;
      }
      break;
    }
    case Commands.ITEM_APPENDED: {
      const data = json.data as ItemAppendedData;
      if (p.playerData && p.playerData.playlist) {
        p.playerData.playlist.push(data.video);
      }
      break;
    }
    case Commands.ITEM_INSERTED: {
      const data = json.data as ItemInsertedData;
      if (p.playerData && p.playerData.playlist) {
        p.playerData.playlist.splice(data.index, 0, data.video);
        // Note: currentTrack is not affected when inserting after the current song.
      }
      break;
    }
    case Commands.ITEM_MOVED: {
      const data = json.data as ItemMovedData;
      if (p.playerData && p.playerData.playlist) {
        const { oldIndex, newIndex, newCurrentTrack } = data;
        const [itemToMove] = p.playerData.playlist.splice(oldIndex, 1);
        p.playerData.playlist.splice(newIndex, 0, itemToMove);
        p.playerData.currentTrack = newCurrentTrack;
      }
      break;
    }
    case Commands.ITEM_REPLACED: {
      const data = json.data as ItemReplacedData;
      if (p.playerData && p.playerData.playlist) {
        const { index, newVideo } = data;
        if (p.playerData.playlist[index]) {
          p.playerData.playlist[index] = newVideo;
        }
      }
      break;
    }
    case Commands.NOW_PLAYING: {
      // The song the room's radio station says it's playing, for its card on the screen. Kept
      // until the player is made, if it isn't yet (see applyNowPlaying).
      const data = json.data as NowPlayingData | null | undefined;
      if (data) {
        p.applyNowPlaying({
          link: String(data.link || ''),
          text: String(data.text || ''),
          start: data.start as number
        });
      }
      break;
    }
    case Commands.TRACK_CHANGED: {
      const data = json.data as TrackChangedData;
      // A song from an earlier play isn't shown again: the server sends the new play's (see the
      // server's tickNowPlaying), which comes after this. One for this same play stays.
      if (p.nowPlaying && !(data && data.newLastStartTime === p.nowPlaying.start)) p.applyNowPlaying(null);
      // This is the new authoritative command for changing tracks.
      // A countdown (a time below zero) says what the server's clock reads now, so one applied
      // later (below, or after a preview) still ends when the server's does.
      if (
        data &&
        Number(data.newCurrentTime) < 0 &&
        data.paused !== true &&
        Number.isFinite(Number(data.newLastStartTime))
      ) {
        p.clockSkew = Date.now() / 1000 - (Number(data.newLastStartTime) + Number(data.newCurrentTime));
      }
      if (p.playerData && p.readyToPlay) {
        // Player is ready, apply immediately.
        p.applyTrackChange(data);
      } else {
        // Player isn't ready. Cache the track change data to be applied when it is.
        p.pendingTrackChange = data;
      }
      break;
    }
    case Commands.READY_START: {
      // Every screen has loaded the new track (see holdStart), so the wait ends at a new time:
      // sooner, or for karaoke a full countdown from now, which can be later.
      const d = json.data as ReadyStartData | null | undefined;
      if (!d || !p.playerData) break;
      const track =
        p.playerData.playlist && p.playerData.currentTrack !== undefined
          ? p.playerData.playlist[p.playerData.currentTrack]
          : undefined;
      if (!track || track.link !== d.link || p.playerData.paused) break;
      p.playerData.lastStartTime = d.newLastStartTime;
      p.playerData.currentTime = d.newCurrentTime;
      // Not applied yet (the player wasn't ready): it starts from these times when it is.
      if (p.pendingTrackChange) {
        p.pendingTrackChange.newLastStartTime = d.newLastStartTime;
        p.pendingTrackChange.newCurrentTime = d.newCurrentTime;
        break;
      }
      if (p.previewVideo) break;
      const left = Math.max(0, -Number(d.newCurrentTime) || 0);
      console.log(`[PLAYER] Every screen has loaded the track; starting in ${left.toFixed(1)}s.`);
      if (p.holdTimer) p.holdUntil = Date.now() + left * 1000;
      else if (left > 0) p.holdStart(left);
      break;
    }
    case Commands.LIVE_POSITION: {
      // The live video's live point is known: the room's time is the stream's own from now on,
      // and this screen is synced to it (it's at the live point already, or goes there).
      if (p.holdTimer) p.endHold(); // not a start to wait for: the live point
      const data = json.data as LivePositionData | null | undefined;
      if (p.playerData && data) {
        // Paused too: the held time is moved into the stream's time (see the server's setLivePosition).
        p.playerData.lastStartTime = data.newLastStartTime;
        p.playerData.currentTime = data.newCurrentTime;
        const allItems: Array<VideoItem | null | undefined> = [...(p.playerData.playlist || []), p.currentVideo];
        allItems.forEach(v => {
          if (v && v.link === data.link) {
            v.live = true;
            v.liveStart = data.liveStart;
          }
        });
        // A track change not applied yet (the player wasn't ready) starts at the live point too,
        // not at the times it came with.
        const pending = p.pendingTrackChange;
        if (pending) {
          const list = pending.playlist || p.playerData.playlist || [];
          const listItem = list[pending.newTrackIndex];
          const link = (pending.track && pending.track.link) || (listItem && listItem.link);
          if (link === data.link) {
            // Its own copies of the track get the live details, as applyTrackChange plays from them.
            [pending.track, listItem].forEach(v => {
              if (v && v.link === data.link) {
                v.live = true;
                v.liveStart = data.liveStart;
              }
            });
            pending.newLastStartTime = data.newLastStartTime;
            pending.newCurrentTime = data.newCurrentTime;
          }
        }
        if (p.currentVideo && p.currentVideo.link === data.link && !p.previewVideo && !p.playerData.paused) {
          p.syncAfterLoad();
        }
      }
      break;
    }
    case Commands.HOST_SEEK: {
      const data = json.data as HostSeekData | null | undefined;
      // A seek during a countdown ends it, or its timer would pause and rewind the seek.
      if (p.holdTimer) {
        clearInterval(p.holdTimer);
        p.holdTimer = null;
        p.hideCountdown();
      }
      if (p.playerData && data) {
        p.playerData.lastStartTime = data.newLastStartTime;
        p.playerData.currentTime = data.newCurrentTime;
        if (typeof data.paused === 'boolean') p.playerData.paused = data.paused;
      }
      if (p.previewVideo) break;
      if (p.player && p.readyToPlay && p.playerData && data) {
        const oldTime = p.player.getCurrentTime();
        const newTime = data.newCurrentTime;
        const diff = newTime - oldTime;

        // A seek while paused stays paused, as the buttons and panel show.
        if (p.playerData.paused) p.holdPausedAt(newTime);
        else {
          p.player.seekTo(newTime);
          p.player.playVideo();
        }

        // How far it really moved, from the server (older servers: from this screen's time).
        const moved = Number.isFinite(Number(data.skipped)) ? Number(data.skipped) : diff;
        const amount = `${moved < 0 ? '-' : '+'}${p.durationText(Math.abs(moved))}`;
        p.core.showToast(
          data.seek ? `Host seek to ${p.durationText(newTime, true)} (${amount})` : `Host skip: ${amount}`
        );
        p.disableAutoSync(true);
      }
      break;
    }
    case 'pause-state-changed': {
      const data = json.data as PauseStateChangedData | null | undefined;
      console.log('[PLAYER] PAUSE_STATE_CHANGED received from world', data);
      if (p.playerData && data) {
        p.playerData.paused = data.paused;
        p.playerData.currentTime = data.currentTime;
        p.playerData.lastStartTime = data.lastStartTime;
      }
      if (p.previewVideo) break;
      if (p.player && p.readyToPlay && data) {
        const { paused, currentTime } = data;
        // Resumed before a paused track's frame was up: it plays from here, with its sound.
        if (!paused) p.endPausedFrame(false);
        if (paused) {
          console.log('[PLAYER] Pausing YouTube');
          p.holdPausedAt(Number(currentTime), false);
          p.core.showToast('Host paused playback.');
          // We no longer call this.disableAutoSync() here to preserve the user's manual toggle state
          // and UI visibility. The SYNC_TIME handler already ignores syncs while paused.
        } else if (Number(currentTime) < 0) {
          // Resumed during a karaoke countdown: wait out what's left of it (holdStart syncs at the end).
          console.log('[PLAYER] Resuming during the countdown,', -currentTime, 's left');
          clearTimeout(p.resumeSyncTimer);
          // Back to the start first: a skip while paused may have moved it, and the hold only
          // rewinds a video that is playing.
          try {
            p.player.seekTo(0);
          } catch (e) {}
          p.holdStart(-Number(currentTime));
          p.core.showToast('Host resumed playback.');
        } else if (p.liveUnsynced(p.currentVideo)) {
          // A live video with no known live point resumes live, not where it was paused.
          console.log('[PLAYER] Resuming a live video at its live point');
          p.seekLiveEdge();
          p.player.playVideo();
          p.core.showToast('Host resumed playback.');
        } else {
          console.log('[PLAYER] Resuming YouTube at', currentTime);
          // Everyone goes to the point the host resumed at (whatever they skipped to while
          // paused), then one sync a moment later corrects for the time the message took.
          p.player.seekTo(currentTime);
          p.player.playVideo();
          p.core.showToast('Host resumed playback.');
          clearTimeout(p.resumeSyncTimer);
          p.resumeSyncTimer = setTimeout(() => {
            if (!p.player || (p.playerData && p.playerData.paused)) return;
            p.resumeSyncPending = true; // a skip before the answer cancels it
            p.isResumingFromPassthrough = true; // a one-time hard seek to the server's time
            p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
          }, 1500);
          // We no longer call this.enableAutoSync() here, which prevents the Auto Sync UI
          // from forcefully appearing on every resume.
        }
      } else {
        console.log('[PLAYER] Player not ready or missing', { player: !!p.player, ready: p.readyToPlay });
      }
      break;
    }
    case Commands.LYRICS_MODE:
      p.core.lyrics = json.data === 'on' || json.data === 'off' ? json.data : 'auto';
      break;
    case Commands.LYRICS_CHANGED:
      if (p.playerData) setLyricsOf(p.playerData.playlist || [], json.data);
      break;
    case Commands.CAPTIONS:
      p.core.captions = json.data !== false;
      p.applyCaptions(true);
      break;
    case Commands.CAPTION_TRACK: {
      // The caption language this viewer chose in the panel's Subtitles, for that video.
      const d = (json.data || {}) as CaptionTrackData;
      if (typeof d.videoId !== 'string' || typeof d.id !== 'string') break;
      // Kept for its own video: one not loaded now waits for it (applyCaptions picks it up as it
      // plays), and doesn't change this one's captions or choice.
      if (!p.chosenCaptions) p.chosenCaptions = new Map();
      p.chosenCaptions.delete(d.videoId);
      p.chosenCaptions.set(d.videoId, d.id);
      while (p.chosenCaptions.size > 20) {
        const oldest = p.chosenCaptions.keys().next().value;
        if (oldest !== undefined) p.chosenCaptions.delete(oldest);
      }
      let nowVideo = '';
      try {
        nowVideo = ((p.player && p.player.getVideoData && p.player.getVideoData()) || {}).video_id || '';
      } catch (e) {}
      if (nowVideo !== d.videoId) break;
      p.captionAnswerDue = true; // the world waits to hear what shows now, even if unchanged
      if (p.core.captions !== false && !p.lyricsUp) p.pickCaptionTrack(0);
      break;
    }
    case Commands.MUTE:
      p.core.params.mute = json.data as string | boolean;
      p.core.showToast(p.core.params.mute === true || p.core.params.mute === 'true' ? 'mute' : 'unmute');
      p.setMute();
      break;
    case Commands.SYNC_TIME:
      handleSyncTime(p, json.data as SyncTimeData);
      break;
  }
}
