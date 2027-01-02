// What each message from the server or the world does here.

import type { VideoItem } from '../shared';
import { setLyricsOf } from '../lyrics/feed';
import { NOTICE_MS } from './constants';
import { handleSyncTime } from './sync';
import type {
  CaptionTrackData,
  IncomingPlayerMessage,
  ItemAppendedData,
  ItemInsertedData,
  ItemMovedData,
  ItemRemovedData,
  ItemReplacedData,
  NowPlayingData,
  PlayerState,
  PlaylistUpdatedData,
  ScreenNoticeData,
  SyncTimeData,
  TubiStreamResultData
} from './types';
import {
  skipHere,
  playbackUpdate,
  trackChanged,
  readyStart,
  livePosition,
  hostSeek,
  pauseStateChanged
} from './messaging-playback';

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
    case Commands.SKIP_FORWARD:
      skipHere(p, json);
      break;
    case Commands.AUTO_SYNC:
      if (json.data) {
        p.enableAutoSync();
      } else {
        p.disableAutoSync();
      }
      break;
    case Commands.PLAYBACK_UPDATE:
      playbackUpdate(p, json);
      break;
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
    case Commands.TRACK_CHANGED:
      trackChanged(p, json);
      break;
    case Commands.READY_START:
      readyStart(p, json);
      break;
    case Commands.LIVE_POSITION:
      livePosition(p, json);
      break;
    case Commands.HOST_SEEK:
      hostSeek(p, json);
      break;
    case 'pause-state-changed':
      pauseStateChanged(p, json);
      break;
    case Commands.LYRICS_MODE:
      p.core.lyrics = json.data === 'on' || json.data === 'off' ? json.data : 'auto';
      break;
    case Commands.LYRICS_CHANGED:
      if (p.playerData) setLyricsOf(p.playerData.playlist || [], json.data);
      setLyricsOf([p.previewVideo], json.data, true);
      break;
    case Commands.CAPTIONS:
      p.core.captions = json.data !== false;
      p.applyCaptions(true);
      break;
    case Commands.CAPTION_TRACK:
      captionTrack(p, json);
      break;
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

/** The viewer's choice of captions. */
function captionTrack(p: PlayerState, json: IncomingPlayerMessage): void {
  // The caption language this viewer chose in the panel's Subtitles, for that video.
  const d = (json.data || {}) as CaptionTrackData;
  if (typeof d.videoId !== 'string' || typeof d.id !== 'string') return;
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
  if (nowVideo !== d.videoId) return;
  p.captionAnswerDue = true; // the world waits to hear what shows now, even if unchanged
  if (p.core.captions !== false && !p.lyricsUp) p.pickCaptionTrack(0);
}
