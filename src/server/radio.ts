/**
 * @fileoverview Internet radio: Shoutcast's station directory (its search and its stations'
 * tune-in links), Radio Browser's, SomaFM's and internet-radio.com's (its search and its station
 * pages), radio playlist files (.pls, .m3u, .xspf) and the streams they name.
 *
 * A station in the playlist keeps the link it was added by (a Shoutcast tune-in link, or the
 * playlist file's), as a station's stream address can change. The player asks for the stream
 * when it plays (/api/stream, as for Tubi). Most stations stream over plain http, which a player
 * page served over https can't load, so a station plays from its https address when it answers
 * there. One that doesn't can't play, unless the server's host turns on the relay through this
 * server (/api/radio) with RADIO_RELAY=on: it's off unless that is set, as it uses the server's
 * data transfer. Only the server's own settings can turn it on; nothing in a world or panel can.
 * It only passes on audio types, and the MPEG-TS and generic binary types some stations send
 * sound as (which could hold a picture too: what's in them isn't checked).
 *
 * Only addresses on the public internet are read or relayed (see lists.fetchPublic).
 * @module server/radio
 */

import {
  stationLink,
  parsePlaylist,
  looksLikeRadio,
  resolveLink,
  soundStation,
  sniff,
  REFUSED_NOTE
} from './radio/stations.js';
import { streamFor } from './radio/streams.js';
import { relay } from './radio/relay.js';
import { searchShoutcast, searchRadioBrowser, searchSomaFM, searchInternetRadio } from './radio/directories.js';
import { songText, nowPlayingKind, nowPlaying } from './radio/now-playing.js';

export = {
  REFUSED_NOTE, parsePlaylist, looksLikeRadio, resolveLink, sniff, soundStation, streamFor, relay, stationLink, nowPlaying, nowPlayingKind, songText,
  searchShoutcast, searchRadioBrowser, searchSomaFM, searchInternetRadio
};
