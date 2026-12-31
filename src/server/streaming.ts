/**
 * @fileoverview Tubi and NASA+: their videos, lists and streams, with no API key.
 *
 * A Tubi page (a movie, an episode, a series or a category) carries the site's data as
 * `window.__data`, including each video's streams. Tubi's stream links expire after about a week,
 * so the playlist keeps the page's link and the player asks for a stream (/api/stream) when it
 * plays. Only plain HLS streams are used; a title Tubi offers only with copy protection (DRM) or
 * only to signed-in viewers can't play here. Tubi has no search without an account token, so
 * searching Tubi looks through the titles in its categories.
 *
 * NASA+ is a WordPress site, whose public API gives each video's HLS stream, length and picture,
 * searches its videos and lists a series. Its stream links don't change.
 * @module server/streaming
 */

import { parseTubiData, tubiPictureFile } from './streaming/tubi-pages.js';
import { tubiCategories, searchTubi } from './streaming/tubi-lists.js';
import { searchNasa } from './streaming/nasa.js';
import { resolveLink, resolveLinks, isMature, streamFor, listSource, loadList } from './streaming/links.js';

export = {
  resolveLink, resolveLinks, streamFor, listSource, loadList, isMature,
  searchTubi, searchNasa, tubiCategories, parseTubiData, tubiPictureFile
};
