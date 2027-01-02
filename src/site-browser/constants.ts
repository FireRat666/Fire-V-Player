// Constants and supported directory sites for FireSiteBrowser.

import type { SiteDef } from './types';

export const SITES: Record<string, SiteDef> = {
  shoutcast: { url: 'https://directory.shoutcast.com/', name: 'Shoutcast' },
  tubi: { url: 'https://tubitv.com/', name: 'Tubi' },
  internetradio: { url: 'https://www.internet-radio.com/', name: 'internet-radio.com' },
  soundcloud: { url: 'https://soundcloud.com/discover', name: 'SoundCloud', search: 'https://soundcloud.com/search/sounds?q=' },
  audiomack: { url: 'https://audiomack.com/', name: 'Audiomack', search: 'https://audiomack.com/search?q=' },
  youtube: { url: 'https://www.youtube.com/', name: 'YouTube' },
  twitch: { url: 'https://www.twitch.tv/directory/all', name: 'Twitch', search: 'https://www.twitch.tv/search?term=' },
  vimeo: { url: 'https://vimeo.com/watch', name: 'Vimeo', search: 'https://vimeo.com/search?q=' },
  archive: { url: 'https://archive.org/details/movies', name: 'Internet Archive' },
  archiveaudio: { url: 'https://archive.org/details/audio', name: 'Internet Archive' },
  loc: { url: 'https://www.loc.gov/film-and-videos/', name: 'Library of Congress', search: 'https://www.loc.gov/film-and-videos/?q=' },
  nasa: { url: 'https://plus.nasa.gov/', name: 'NASA+' },
  eso: { url: 'https://www.eso.org/public/videos/', name: 'ESO' },
  esodome: { url: 'https://www.eso.org/public/videos/archive/category/fulldome/', name: 'ESO' },
  bilibili: { url: 'https://www.bilibili.com/', name: 'Bilibili', search: 'https://search.bilibili.com/all?keyword=' },
  // Every site's videos are searched here, and open on their own sites.
  peertube: { url: 'https://sepiasearch.org/', name: 'PeerTube', search: 'https://sepiasearch.org/search?search=' },
  // Lists what's live now, each on its own site (see PAGE_SCRIPT for how those are told).
  owncast: { url: 'https://owncast.directory/', name: 'Owncast' },
  audius: { url: 'https://audius.co/trending', name: 'Audius' },
  beatsaver: { url: 'https://beatsaver.com/', name: 'BeatSaver' },
  mixcloud: { url: 'https://www.mixcloud.com/discover/', name: 'Mixcloud' },
  // Hayasaka's songs are JioSaavn's, and only JioSaavn has a page for each.
  hayasaka: { url: 'https://www.jiosaavn.com/', name: 'JioSaavn' },
  monochrome: { url: 'https://monochrome.st/', name: 'Monochrome' },
  amhook: { url: 'https://music.zhaarey.cn/', name: 'am-hook' },
  fantastic: { url: 'https://music.1412520.xyz/', name: 'Fantastic' },
  radiobrowser: { url: 'https://www.radio-browser.info/', name: 'Radio Browser' },
  somafm: { url: 'https://somafm.com/', name: 'SomaFM' },
  rcast: { url: 'https://www.rcast.net/dir', name: 'Rcast', search: 'https://www.rcast.net/dir?q=' },
  ondacast: { url: 'https://ondacast.com/', name: 'OndaCast', search: 'https://ondacast.com/search?q=' }
};

/** The page's size in pixels, and how wide the window is in the world. */
export const PAGE_W = 1280;
export const PAGE_H = 800;
export const WIDTH_M = 1.6;

/** As the screen's browser: a page this many pixels wide is 1 m at scale 1 (see core.js). */
export const PIXELS_PER_M = 1300;
export const INJECT_EVERY_MS = 1000;

/** Once the page has the script, only a tiny check (and the volume) goes, this often. */
export const CHECK_EVERY_MS = 2000;

/** The whole script is sent again every this many checks anyway, in case a page can't say it's gone. */
export const RESEND_EVERY = 5;
