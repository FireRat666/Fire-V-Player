/**
 * @fileoverview Playlists kept outside YouTube: a text file of links (one per line) at a direct
 * link, on Dropbox, in a Google Doc or on Google Drive, a shared Google Drive folder of videos, or
 * an archive.org item. Also YouTube playlists, so every kind of list loads the same way.
 *
 * A list file can mix every source the player plays (YouTube videos and playlists, Twitch,
 * Vimeo, VDO.Ninja, HLS and MPEG-TS streams, video and audio files, Drive and Dropbox files,
 * archive.org items). Each list resolves to plain playlist items: { title, thumbnail, duration
 * (milliseconds), link }.
 * @module server/lists
 */

import { MAX_ITEMS, ListError, errorMessage } from './lists/common.js';
import {
  parseLinkList,
  youtubePlaylistId,
  listSource,
  isListSource,
  isSingleLink,
  isPlaylistSource
} from './lists/links.js';
import { isPrivateAddress, fetchPublic } from './lists/public-fetch.js';
import { youtubePlaylist } from './lists/youtube.js';
import { parseDriveFolderPage } from './lists/folders.js';
import { loadList, loadAny } from './lists/load.js';

export = {
  parseLinkList,
  parseDriveFolderPage,
  listSource,
  isListSource,
  isPlaylistSource,
  isSingleLink,
  youtubePlaylistId,
  youtubePlaylist,
  loadList,
  loadAny,
  errorMessage,
  isPrivateAddress,
  ListError,
  fetchPublic,
  MAX_ITEMS
};
