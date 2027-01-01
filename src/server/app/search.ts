// The panel's search, on each site.

import {
  searchVideos,
  videoById,
  archive,
  streaming,
  eso,
  beatsaver, peertube, owncast,
  music,
  radio,
  media,
  MediaSources,
  Commands
} from './deps.js';
import type { AppSocket, SearchQueryObject } from './types.js';
import { App } from './app-class.js';

/**
 * Searches YouTube or the Internet Archive, or looks up a pasted media link.
 * Transmits `SEARCH_RESULTS` back to the requesting WebSocket client.
 *
 * The SEARCH message's data is either a plain string (a YouTube search or a link) or
 * `{ term: string, source: 'youtube' | 'archive' | 'tubi' | 'nasa' | 'eso' | 'esodome' | 'shoutcast' | 'radiobrowser' | 'somafm' | 'internetradio' | 'screen' | 'beatsaver' | 'archiveaudio' | 'audius' | 'mixcloud', searchId?: string|number }`;
 * 'screen' takes a screen.sdq.st room code (or its link) and gives that room's screen share.
 * 'archive' searches the Internet Archive's public-domain movies and TV, 'tubi' the titles in Tubi's
 * categories, 'nasa' NASA+ (see server/streaming.js), 'eso' ESO's videos and 'esodome' its fulldome ones (server/eso.js),
 * 'beatsaver' the songs of BeatSaver's maps (server/beatsaver.js), 'archiveaudio' the Internet Archive's sound,
 * 'audius' and 'mixcloud' those sites (server/music.js), 'peertube' PeerTube's many sites (server/peertube.js), 'owncast' the live streams in Owncast's directory (server/owncast.js),
 * and 'shoutcast', 'radiobrowser', 'somafm' and 'internetradio' radio stations in Shoutcast's, Radio Browser's and internet-radio.com's directories and SomaFM's channels (server/radio.js). A pasted link is looked up whichever source
 * is picked. A `searchId` comes back on the SEARCH_RESULTS reply (and on the search's ERROR), so
 * a client can tell which of its searches a reply answers. Every search gets one SEARCH_RESULTS.
 *
 * @param {string|{term: string, source?: string, searchId?: string|number}} data - Search text or link, optionally with a source and ID.
 * @param {Object} ws - Client WebSocket requesting the search.
 * @returns {Promise<void>}
 */
export async function search(app: App, data: unknown, ws: AppSocket): Promise<void> {
  const isObject = Boolean(data && typeof data === 'object');
  const queryObj = isObject ? (data as SearchQueryObject) : null;
  const raw = String((queryObj ? queryObj.term : data) || '').trim();
  let term = raw.slice(0, 500);
  const source = queryObj && typeof queryObj.source === 'string'
    && ['archive', 'tubi', 'nasa', 'eso', 'esodome', 'shoutcast', 'radiobrowser', 'somafm', 'internetradio', 'screen', 'beatsaver', 'archiveaudio', 'audius', 'mixcloud', 'hayasaka', 'monochrome', 'amhook', 'fantastic', 'peertube', 'owncast'].includes(queryObj.source)
    ? queryObj.source : 'youtube';
  // A screen share's room code is its watch link; a pasted link (watch or publish) is used as it is.
  if (source === 'screen' && term && !/^(https?:\/\/|www\.)/i.test(term)) {
    term = `https://screen.sdq.st:8443/?room=${encodeURIComponent(term.slice(0, 100))}`;
  }
  const rawId = queryObj ? queryObj.searchId : undefined;
  const tag = (typeof rawId === 'number' && Number.isFinite(rawId)) || (typeof rawId === 'string' && rawId.length <= 64)
    ? { searchId: rawId } : undefined;
  // Titles for adults (Tubi's R and TV-MA, the Archive's adult films) are left out where the
  // world doesn't allow them (see media.filterMature).
  // `hidden` says how many were left out, for the panel's note under the results.
  const results = (videos: ReadonlyArray<object | null | undefined>): void => {
    const { items, skipped } = media.filterMature(ws, videos as ReadonlyArray<Record<string, unknown> | null | undefined>);
    app.send(ws, Commands.SEARCH_RESULTS, items, Object.assign({}, tag, skipped ? { hidden: skipped } : {}));
  };
  const fail = (message: string): void => {
    results([]);
    app.send(ws, Commands.ERROR, { message }, tag);
  };
  if (!term) {
    results([]);
    return;
  }
  // A link is never cut short: one longer than a search can be isn't looked up.
  if (/^(https?:\/\/|www\.)/i.test(raw) && raw.length > 500) { fail('That link is too long.'); return; }
  // Twitch, Vimeo, Internet Archive and direct video/stream links become results, as a YouTube
  // link does. An Archive link lists each video in its item.
  const detected = media.detect(term);
  if (detected && detected.type !== 'youtube') {
    if (!media.allowedFor(ws, term)) {
      fail(media.UNTRUSTED_MESSAGE);
      return;
    }
    try {
      // One that needs a rating and came without one (an Archive file whose item couldn't be
      // read) counts as for adults here; whether it plays is checked on its own (media.js).
      const found: object[] = (await media.resolveMediaLinks(term)).map(v => (v && typeof v.mature !== 'boolean'
        && MediaSources.needsRating(media.detect(v.link || '')) ? { ...v, mature: true } : v));
      // A link to a title for adults says why it has no results (the reply still counts what was hidden).
      results(found);
      if (found.length && !media.filterMature(ws, found as ReadonlyArray<Record<string, unknown>>).items.length) app.send(ws, Commands.ERROR, { message: media.matureMessage(term) }, tag);
    } catch (error) {
      fail((error as Error).message);
    }
    return;
  }
  // A bare 11-character word is a video ID only for YouTube; another source's search for it searches.
  const videoId = source !== 'youtube' && !/^(https?:\/\/|www\.)/i.test(term) ? false : app.getYoutubeId(term);

  if (videoId) {
    // It's a URL, fetch the single video details. A failure still gets an (empty) results reply.
    try {
      const videoDetails = await videoById(videoId);
      // The client expects an array of videos.
      results(videoDetails ? [videoDetails] : []);
    } catch (error) {
      // The error message from the scraper is user-friendly enough to send to the client.
      console.error(`Error fetching video by URL (${JSON.stringify(term)}):`, (error as Error).message);
      fail((error as Error).message);
    }
    return;
  }
  // Check if it looks like a URL but didn't match getYoutubeId.
  // If it starts with http://, https://, or www., we should return an error
  // or empty results, rather than searching YouTube for the URL string.
  if (/^(https?:\/\/|www\.)/i.test(term)) {
    // A radio station's playlist or stream, found by what the link sends.
    const station = /^https?:\/\//i.test(term) ? await media.sniffRadio(term) : null;
    if (station) {
      if (!media.allowedFor(ws, station.link)) fail(media.UNTRUSTED_MESSAGE);
      else {
        results([station]);
        // An Owncast stream for adults says why it isn't there.
        if (station.mature && !media.allowsMature(ws)) app.send(ws, Commands.ERROR, { message: media.MATURE_MESSAGE }, tag);
      }
      return;
    }
    fail("I can't play that link. Try YouTube, Twitch, Vimeo, Internet Archive, Library of Congress, a radio station (.pls, .m3u, Shoutcast), or a direct video link (.mp4, .m3u8, .mpd, VRCDN .live.ts).");
    return;
  }

  const started = Date.now();
  if (source === 'tubi' || source === 'nasa') {
    const name = source === 'tubi' ? 'Tubi' : 'NASA+';
    try {
      const videos = source === 'tubi' ? await streaming.searchTubi(term) : await streaming.searchNasa(term);
      console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(videos);
    } catch (error) {
      console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, (error as Error).message);
      fail(`${name} search failed. Try again in a moment.`);
    }
    return;
  }
  const radioSearches: Record<string, [string, (q: string) => Promise<object[]>]> = {
    shoutcast: ['Shoutcast', radio.searchShoutcast],
    radiobrowser: ['Radio Browser', radio.searchRadioBrowser],
    somafm: ['SomaFM', radio.searchSomaFM],
    internetradio: ['internet-radio.com', radio.searchInternetRadio]
  };
  if (radioSearches[source]) {
    const [name, searchFn] = radioSearches[source];
    try {
      const stations = await searchFn(term);
      console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${stations.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(stations);
    } catch (error) {
      console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, (error as Error).message);
      fail(`${name} search failed. Try again in a moment.`);
    }
    return;
  }
  if (source === 'archiveaudio' || source === 'audius' || source === 'mixcloud' || source === 'hayasaka' || source === 'monochrome' || source === 'amhook' || source === 'fantastic') {
    const name = { archiveaudio: 'Internet Archive', audius: 'Audius', mixcloud: 'Mixcloud', hayasaka: 'Hayasaka', monochrome: 'Monochrome', amhook: 'am-hook', fantastic: 'Fantastic' }[source];
    try {
      const songs = source === 'archiveaudio' ? await archive.searchAudio(term) : await music.search(source, term);
      console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${songs.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(songs);
    } catch (error) {
      console.error(`Error searching ${name} for ${JSON.stringify(term)}:`, (error as Error).message);
      fail(`${name} search failed. Try again in a moment.`);
    }
    return;
  }
  if (source === 'beatsaver') {
    try {
      const songs = await beatsaver.search(term);
      console.log(`[SEARCH] beatsaver ${JSON.stringify(term)}: ${songs.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(songs);
    } catch (error) {
      console.error(`Error searching BeatSaver for ${JSON.stringify(term)}:`, (error as Error).message);
      fail('BeatSaver search failed. Try again in a moment.');
    }
    return;
  }
  if (source === 'owncast') {
    try {
      const streams = await owncast.search(term);
      console.log(`[SEARCH] owncast ${JSON.stringify(term)}: ${streams.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(streams);
    } catch (error) {
      console.error(`Error searching Owncast for ${JSON.stringify(term)}:`, (error as Error).message);
      fail('Owncast search failed. Try again in a moment.');
    }
    return;
  }
  if (source === 'peertube') {
    try {
      const videos = await peertube.search(term);
      console.log(`[SEARCH] peertube ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(videos);
    } catch (error) {
      console.error(`Error searching PeerTube for ${JSON.stringify(term)}:`, (error as Error).message);
      fail('PeerTube search failed. Try again in a moment.');
    }
    return;
  }
  if (source === 'eso' || source === 'esodome') {
    try {
      const videos = await eso.search(term, source === 'esodome');
      console.log(`[SEARCH] ${source} ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(videos);
    } catch (error) {
      console.error(`Error searching ESO for ${JSON.stringify(term)}:`, (error as Error).message);
      fail('ESO search failed. Try again in a moment.');
    }
    return;
  }
  if (source === 'archive') {
    try {
      const videos = await archive.search(term);
      // JSON-encode the user's text so newlines in it can't start a fake log line.
      console.log(`[SEARCH] archive ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms (socket type: ${ws.type || 'N/A'}).`);
      results(videos);
    } catch (error) {
      console.error(`Error searching the Internet Archive for ${JSON.stringify(term)}:`, (error as Error).message);
      fail("Internet Archive search failed. Try again in a moment.");
    }
    return;
  }

  // It's a search term, perform a regular search
  const { videos, via } = await searchVideos(term);
  // JSON-encode the user's text so newlines in it can't start a fake log line.
  console.log(`[SEARCH] ${JSON.stringify(term)}: ${videos.length} results in ${Date.now() - started}ms via ${via} (socket type: ${ws.type || 'N/A'}).`);
  results(videos);
}
