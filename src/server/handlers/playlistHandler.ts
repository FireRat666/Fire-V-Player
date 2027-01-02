/**
 * @fileoverview WebSocket command handlers for Playlist management.
 * Handles adding, moving, removing items, bulk importing from YouTube playlists,
 * queuing tracks immediately, and crowd voting with dynamic reordering.
 * @module server/handlers/playlistHandler
 */

import { addToPlaylist, addAndPlay, addAndPlayNext } from './playlistHandler/add.js';
import { waitingFor, approveVideo, rejectVideo, approveAllVideos } from './playlistHandler/waiting.js';
import { movePlaylistItem, removePlaylistItem, clearPlaylist, shufflePlaylist } from './playlistHandler/order.js';
import { fromPlaylist, previewList } from './playlistHandler/load-list.js';
import { saveList, removeList } from './playlistHandler/saved-lists.js';
import { setVote, updateVotes } from './playlistHandler/votes.js';

export = {
  addToPlaylist,
  approveVideo,
  rejectVideo,
  approveAllVideos,
  waitingFor,
  movePlaylistItem,
  removePlaylistItem,
  fromPlaylist,
  previewList,
  saveList,
  removeList,
  clearPlaylist,
  shufflePlaylist,
  addAndPlay,
  addAndPlayNext,
  setVote,
  updateVotes
};
