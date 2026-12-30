// Constants and supported directory sites for FireSiteBrowser.

import type { SiteDef } from './types';

export const SITES: Record<string, SiteDef> = {
  shoutcast: { url: 'https://directory.shoutcast.com/', name: 'Shoutcast' },
  tubi: { url: 'https://tubitv.com/', name: 'Tubi' },
  internetradio: { url: 'https://www.internet-radio.com/', name: 'internet-radio.com' },
  soundcloud: { url: 'https://soundcloud.com/discover', name: 'SoundCloud', search: 'https://soundcloud.com/search/sounds?q=' },
  audiomack: { url: 'https://audiomack.com/', name: 'Audiomack', search: 'https://audiomack.com/search?q=' }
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
