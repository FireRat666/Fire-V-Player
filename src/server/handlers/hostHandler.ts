/**
 * @fileoverview WebSocket command handlers for host permissions, playback controls,
 * and instance state management. Handles host takeover, locks, seeking, skipping,
 * track changes, pausing, and voting toggles.
 * @module server/handlers/hostHandler
 */

import {
  toggleLock,
  toggleCanTakeOver,
  setControl,
  takeOver,
  adminTakeOver,
  toggleVote,
  setRepeat
} from './hostHandler/control.js';
import { internalStop, stop, setVideoTrack } from './hostHandler/tracks.js';
import { hostSkip, setVideoTime, togglePause } from './hostHandler/position.js';

export = {
  toggleLock,
  toggleCanTakeOver,
  setControl,
  takeOver,
  adminTakeOver,
  hostSkip,
  stop,
  setVideoTrack,
  setVideoTime,
  toggleVote,
  setRepeat,
  internalStop,
  togglePause
};
