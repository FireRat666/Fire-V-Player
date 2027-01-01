// Constants, theme palettes, accent presets, UI Kit icon mappings and search source metadata.

import type { AccentName, BrowsePlace, BrowseSiteKey, SearchSourceKey, ThemeName } from './types';

// The list scrolls (the kit's scroll view) through this many rows at a time; the page buttons
// move this window through longer lists. Each row is about ten UI elements, and Unity is slow to
// make hundreds of them, so the rows are a fixed pool, built a few at a time after the panel
// opens, and refilled as the window moves.
export const LIST_WINDOW = 20;
/** A screen this wide or wider can slow the space down while the browser plays (109 frames a second instead of 120 on a fast PC), so the panel says so. */
export const RESOLUTION_SLOW = 3840;
// The drag bar under the panel (see buildDragBar), in its UI's pixels, and its grip's colour when
// it isn't being dragged (it's the accent while it is).
export const DRAG_BAR_W = 440;
export const DRAG_BAR_H = 44;
export const DRAG_GRIP_IDLE = '#9a9aa0';
export const DRAG_GRIP_HOVER = '#d8d8de'; // under the pointer
// The invisible screen that follows the mouse during a drag on desktop (see ensureCatchPlane):
// its pixels, its width in metres, and how far in front of the eyes it is. At 0.3 m, 3 m wide
// covers about 160 degrees, so the cursor can't leave it.
export const CATCH_PX = 512;
export const CATCH_W_M = 3;
export const CATCH_DEPTH_M = 0.3;
export const FIRST_ROWS = 8; // rows built with the panel; the rest follow in chunks of ROW_CHUNK
export const ROW_CHUNK = 4;
// Successful searches kept on this device: how many, and for how long.
export const SEARCH_CACHE_SIZE = 10;
export const SEARCH_CACHE_MS = 6 * 60 * 60 * 1000;
// The Speak button (speech to text). Off until Altspace supports it.
export const SPEAK_ENABLED = false;
// The Info view's QR code: pixels per square, and the white border in squares.
export const QR_MODULE_PX = 9;
export const QR_MARGIN = 3;
// Where the Info view sends people who want the player in their own world.
export const SETUP_GUIDE_URL = 'https://firer.at/fvp'; // redirects to firer.at/pages/FireVPlayer/
// The Info view's Donate button opens this page (the in-world donate panel) in a window in front of
// the panel, just for this viewer. It messages back { from: 'donate-panel', action: 'close' | 'open', url }.
export const DONATE_URL = 'https://firer.at/donate/?embed=1';
export const DONATE_PAGE_W = 1200;
export const DONATE_PAGE_H = 760;
// How many of the log's last lines Info shows (see showLog).
export const LOG_SHOWN = 40;
// How far in front of the panel the donate window opens, in metres: close, but clear of its surface.
export const DONATE_FRONT_M = 0.15;
export const DONATE_SAFE_HOSTS = /(^|\.)(ko-fi\.com|paypal\.me|paypal\.com|patreon\.com|buymeacoffee\.com|liberapay\.com|firer\.at)$/i;
// SETUP_GUIDE_URL's QR code (1 = dark), drawn from boxes on the Info view, as a picture there
// didn't reliably show. Made with: qrencode -t ASCII -m 0 -l Q 'https://firer.at/fvp'
export const SETUP_GUIDE_QR: readonly string[] = [
  '1111111011000011001111111',
  '1000001000111111001000001',
  '1011101010110001001011101',
  '1011101011110010001011101',
  '1011101000000101001011101',
  '1000001011001001001000001',
  '1111111010101010101111111',
  '0000000011010001000000000',
  '0101011111110110011101101',
  '0010000010111110111000001',
  '0100001011011110100100011',
  '1000100001000111010010000',
  '1110111110011010111001011',
  '0101000110101000001101101',
  '1000001100001010111110101',
  '0110010111111100111010010',
  '1111011001000011111111100',
  '0000000011100101100011001',
  '1111111010100001101011011',
  '1000001011101101100011110',
  '1011101000101010111111001',
  '1011101010000001100111100',
  '1011101001011110000110101',
  '1000001011100010110001000',
  '1111111001110111111100011'
];
// Sources whose site can be opened in a browser window beside the panel (Browse, site-browser.js):
// all but a screen share, which has no site to look around.
export const BROWSE_SITES: readonly BrowseSiteKey[] = [
  'youtube', 'twitch', 'vimeo', 'tubi', 'archive', 'loc', 'nasa', 'eso', 'esodome', 'bilibili', 'owncast', 'peertube',
  'soundcloud', 'audiomack', 'audius', 'archiveaudio', 'beatsaver', 'mixcloud', 'hayasaka', 'monochrome', 'amhook', 'fantastic',
  'shoutcast', 'radiobrowser', 'somafm', 'internetradio', 'rcast', 'ondacast'
];
// Those searched on their own site, in Browse's window: the server has no search for them (some
// need a key for it).
export const SITE_SEARCHES: readonly BrowseSiteKey[] = ['soundcloud', 'audiomack', 'twitch', 'vimeo', 'loc', 'bilibili', 'rcast', 'ondacast'];

export interface SearchSourceInfo {
  label: string;
  /** Its picture in public/assets/source-icons, when that isn't the source's own key. */
  icon?: string;
  /** Its section in the grid. */
  group: 'Video' | 'Music' | 'Radio';
  /** Often doesn't work: Search says so while it's picked (see showSearchSource). */
  unreliable?: boolean;
}

// What Search can search, in the order its grid shows them: video, music, then radio.
export const SEARCH_SOURCES: Record<SearchSourceKey, SearchSourceInfo> = {
  youtube: { label: 'YouTube', group: 'Video' },
  archive: { label: 'Archive Films', group: 'Video' },
  // Only where titles for adults are allowed, as its videos have no ratings (see searchSources).
  bilibili: { label: 'Bilibili', group: 'Video' },
  eso: { label: 'ESO', group: 'Video' },
  esodome: { label: 'ESO Fulldome', icon: 'eso', group: 'Video' },
  loc: { label: 'Library of Congress', group: 'Video' },
  nasa: { label: 'NASA+', group: 'Video' },
  owncast: { label: 'Owncast', group: 'Video' },
  peertube: { label: 'PeerTube', group: 'Video' },
  // A room on screen.sdq.st, by its code or a link to it. Only with untrusted-links, as screen
  // shares can't play without it (see searchSources).
  screen: { label: 'Screen Share', group: 'Video' },
  tubi: { label: 'Tubi', group: 'Video' },
  twitch: { label: 'Twitch', group: 'Video' },
  vimeo: { label: 'Vimeo', group: 'Video' },
  archiveaudio: { label: 'Archive Music', icon: 'archive', group: 'Music' },
  audiomack: { label: 'Audiomack', group: 'Music' },
  amhook: { label: 'am-hook', group: 'Music' },
  audius: { label: 'Audius', group: 'Music' },
  beatsaver: { label: 'BeatSaver', group: 'Music' },
  fantastic: { label: 'Fantastic', group: 'Music' },
  hayasaka: { label: 'Hayasaka', group: 'Music' },
  mixcloud: { label: 'Mixcloud', group: 'Music' },
  monochrome: { label: 'Monochrome', group: 'Music', unreliable: true },
  soundcloud: { label: 'SoundCloud', group: 'Music' },
  internetradio: { label: 'internet-radio.com', group: 'Radio' },
  ondacast: { label: 'OndaCast', group: 'Radio' },
  radiobrowser: { label: 'Radio Browser', group: 'Radio' },
  rcast: { label: 'Rcast', group: 'Radio' },
  shoutcast: { label: 'Shoutcast', group: 'Radio' },
  somafm: { label: 'SomaFM', group: 'Radio' }
};
/** The grid's sections, in order. In each, the sites are by name, with YouTube (the usual one) first. */
export const SOURCE_GROUPS = ['Video', 'Music', 'Radio'] as const;
// How many sites are side by side in the grid: all of them fit without scrolling.
export const SOURCE_COLUMNS = 6;
// The most lines of full-size tiles the panel has room for. With more, the tiles are smaller.
export const SOURCE_LINES = 5;
// How to share a screen with screen.sdq.st, shown on Search while Screen Share is picked and there
// are no results: the page to open on the PC, and the link a room's name gives.
export const SCREEN_SHARE_PUBLISH = 'https://screen.sdq.st:8443/publish.html?room=YOURNAME&fps=30&width=1920&height=1080';
export const SCREEN_SHARE_WATCH = 'https://screen.sdq.st:8443/?room=YOURNAME';
// The server works on 3 list previews at a time per connection and refuses more, so the rest wait.
/** Where Browse's window can go round the panel, in the order Move Browser takes them. */
export const BROWSE_PLACES: readonly BrowsePlace[] = ['right', 'left', 'front'];
// The hot pink button that points new viewers at the Search tab (see pulseSearchNudge): its fill
// and its glowing edge, in step, deep then bright.
export const SEARCH_NUDGE_PINKS: readonly string[] = ['#ff1493', '#ff4fb0'];
export const SEARCH_NUDGE_GLOWS: readonly string[] = ['#ff80c8', '#ffd6ee'];
// How long Browse waits for the server to say whether a station can play before asking again.
export const RADIO_CHECK_RETRY_MS = 15000;
export const LIST_PREVIEWS_AT_ONCE = 3;
// A list preview older than this is loaded again when it's next shown (the server re-reads lists
// after 5 minutes too), and a request with no reply after LIST_REPLY_MS is given up on.
export const LIST_FRESH_MS = 5 * 60 * 1000;
export const LIST_REPLY_MS = 120000;
// The progress bar's width in pixels is the panel's (W) less PROGRESS_SPARE: its padding and
// borders (42), the now-playing card's padding (28), the time label (190) and the gap before the
// bar (10). A long time (a live stream months in) widens the label and narrows the bar (see
// setTimeText).
export const PROGRESS_SPARE = 270;
export const TIME_WIDTH = 190;
// Added to thumbnail links, new each time the space loads. Unity keeps the pictures it has
// downloaded for as long as the client runs (UIElementBridge's texture cache) and never checks one
// is still there, so after a rejoin a cached link can show nothing and never download again.
export const THUMB_VISIT = Date.now().toString(36);
// Symbols drawn as pictures (public/assets/icons, served from the assets host) when a button's or label's text starts with
// one (see setIconText): pause, cross, crown (the host), menu, fade, hand.
export const ICON_FILES: Record<string, string> = {
  '\u275A\u275A': 'pause',
  '\u2715': 'close',
  '\u265B': 'host',
  '\u2630': 'menu',
  '\u25D4': 'fade',
  '\u261A': 'hand'
};
export const ICON_TINTS: Record<string, string> = { '#80deea': '-80deea', '#ffd54f': '-ffd54f' };
export const ICON_START = /^(\u275A\u275A|[\u2715\u265B\u2630\u25D4\u261A])\s?([\s\S]*)$/;
// What the panel shows for those symbols in the middle of a sentence, where a picture can't go:
// pause bars, cross, crown (the host), menu, fade, pointing hand.
export const PLAIN_SYMBOLS: Record<string, string> = {
  '\u275A': '|',
  '\u2715': '\u00D7',
  '\u265B': '\u25C9',
  '\u2630': '=',
  '\u25D4': '~',
  '\u261A': '\u25C0'
};

// ---- The Altspace UI Kit (SDK 4.0.29 and an app that has it; see docs/components/ui-kit.md in the
// creator SDK). Buttons are the kit's pill and round buttons, and the symbols that start a button's
// text become the kit's icons. An app without the kit shows a notice on the screen instead (see
// Core.shouldUsePlaylistPanel and Core.playlistUnavailable).
//
// The symbol at the start of a button's text, and the icon it becomes: a name from the kit's icon
// set, or 'fvp:name' for one of ours (public/assets/kit-icons, white Material icons like the kit's,
// tinted by the kit). Longest first, so '\u25B6|' isn't read as '\u25B6'.
export const KIT_SYMBOLS: ReadonlyArray<readonly [string, string]> = [
  ['\u275A\u275A \u25B6', 'pause'], ['\u25C0\u25C0 \u25B6\u25B6', 'fvp:fast-forward'],
  ['\u25C0\u25C0', 'fvp:fast-rewind'], ['\u25B6\u25B6', 'fvp:fast-forward'],
  ['|\u25C0', 'fvp:skip-previous'], ['\u25B6|', 'fvp:skip-next'], ['\u275A\u275A', 'pause'],
  ['\u25B2 \u25BC', 'chevron-up'], ['\u2B06 \u2B07', 'chevron-up'],
  ['\u25B6', 'play'], ['\u25A0', 'stop'], ['\u2715', 'close'], ['\u2713', 'check'], ['+', 'add'], ['\u2212', 'remove'],
  ['\u2B06', 'chevron-up'], ['\u2B07', 'chevron-down'], ['\u25B2', 'chevron-up'], ['\u25BC', 'chevron-down'],
  ['\u21BB', 'refresh'], ['\u21C4', 'fvp:swap'], ['\u2605', 'bookmark-add'], ['\u2606', 'bookmark'],
  ['\u266A', 'mic'], ['\u266B', 'volume-up'], ['\u260E', 'smartphone'], ['\u265B', 'crown'],
  ['\u2630', 'menu'], ['\u24D8', 'info'], ['\u21A9', 'arrow-back'], ['\u25C9', 'location'],
  ['\u21E4', 'fvp:first-page'], ['\u21E5', 'fvp:last-page'],
  ['\u2039', 'chevron-left'], ['\u203A', 'chevron-right'], ['\u25A3', 'fullscreen'], ['\u25D4', 'tune'], ['\u261A', 'back-hand']
];
// The colours the panel's code gives buttons, and the kit button look each becomes.
export const KIT_VARIANTS: Record<string, string> = {
  '#2e7d32': 'primary', '#1565c0': 'primary', '#00897b': 'primary',
  '#c62828': 'danger',
  '#6a1b9a': 'outline', '#4a148c': 'outline', '#ad1457': 'outline', '#5d2a2a': 'outline'
};
// Styles a kit button keeps from the ones it is given: where it sits and how big it is. Its colours,
// font, padding and corners are the kit's.
export const KIT_LAYOUT_KEYS: readonly string[] = [
  'display', 'width', 'minWidth', 'maxWidth', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf',
  'marginLeft', 'marginRight', 'marginTop', 'marginBottom', 'position', 'left', 'right', 'top', 'bottom'
];

export type ThemePaletteToken =
  | 'page' | 'line' | 'card' | 'row' | 'rowAlt' | 'rowWaiting' | 'rowMine'
  | 'rowPreview' | 'rowAdded' | 'track' | 'thumb' | 'text' | 'text2' | 'muted' | 'gold';

export type ThemeToken = ThemePaletteToken | 'accent' | 'accentText' | 'rowCurrent';

// The panel's own surfaces and text in each theme, from the kit's tokens (dark is the kit's own).
// A script can't change the kit's tokens, so these are set on the panel's plain elements; kit
// controls keep their own look in both.
export const THEMES: Record<ThemeName, Record<ThemePaletteToken, string>> = {
  dark: {
    page: 'rgba(28, 28, 28, 0.97)', line: 'rgb(60, 60, 66)', card: 'rgb(36, 36, 40)',
    row: 'rgb(50, 50, 50)', rowAlt: 'rgb(44, 44, 50)', rowWaiting: 'rgba(200, 150, 40, 0.22)', rowMine: 'rgba(46, 160, 92, 0.22)',
    rowPreview: 'rgba(66, 120, 200, 0.25)', rowAdded: 'rgba(46, 160, 92, 0.16)', track: 'rgb(70, 70, 78)', thumb: 'rgb(30, 32, 40)',
    text: 'rgb(245, 245, 250)', text2: 'rgb(210, 214, 224)', muted: 'rgb(150, 154, 170)', gold: 'rgb(245, 214, 138)'
  },
  light: {
    page: 'rgba(244, 245, 249, 0.98)', line: 'rgb(208, 211, 220)', card: 'rgb(255, 255, 255)',
    row: 'rgb(232, 235, 241)', rowAlt: 'rgb(224, 228, 236)', rowWaiting: 'rgba(200, 150, 40, 0.28)', rowMine: 'rgba(46, 160, 92, 0.24)',
    rowPreview: 'rgba(66, 120, 200, 0.22)', rowAdded: 'rgba(46, 160, 92, 0.18)', track: 'rgb(200, 204, 214)', thumb: 'rgb(30, 32, 40)',
    text: 'rgb(24, 24, 30)', text2: 'rgb(56, 60, 72)', muted: 'rgb(100, 106, 122)', gold: 'rgb(150, 105, 10)'
  }
};

// The colours the panel's code gives its plain elements, and the theme colour each becomes, by style.
export const THEME_COLOURS: Record<string, Record<string, ThemeToken>> = {
  backgroundColor: {
    'rgba(18, 18, 24, 0.96)': 'page', '#23232d': 'card', '#311b4f': 'card', '#2a2a33': 'row', '#31313c': 'rowAlt', '#37474f': 'row',
    '#37404a': 'rowAlt', '#3949ab': 'rowCurrent', '#283593': 'rowCurrent', '#4a3f1e': 'rowWaiting', '#4e342e': 'rowWaiting',
    '#2e4a3a': 'rowMine', '#1e3a5f': 'rowPreview', '#1a237e': 'rowPreview', '#1b3a2a': 'rowAdded', '#444444': 'track',
    '#000000': 'thumb', '#e53935': 'accent'
  },
  borderColor: { '#555555': 'line', '#ab47bc': 'accent' },
  color: {
    '#ffffff': 'text', '#cccccc': 'text2', '#eeeeee': 'text2', '#e1bee7': 'text2',
    '#bbbbbb': 'muted', '#aaaaaa': 'muted', '#999999': 'muted', '#888888': 'muted',
    '#80deea': 'accentText', '#ffd54f': 'gold', '#ffcc66': 'gold'
  }
};

export interface AccentPreset {
  name: string;
  kit: string;
  colour: string;
  bright: string;
  own?: boolean;
}

// Accent colours. The first four are the kit's own (its accent classes, so its tabs, dropdowns and
// switches follow); the rest are set on the panel's primary buttons, which then lose the kit's
// hover colour, and use the nearest kit class for the rest.
export const ACCENTS: Record<AccentName, AccentPreset> = {
  teal: { name: 'Teal', kit: '', colour: 'rgb(45, 140, 143)', bright: 'rgb(120, 220, 222)' },
  violet: { name: 'Violet', kit: 'alt-theme--violet', colour: 'rgb(139, 92, 246)', bright: 'rgb(196, 181, 253)' },
  amber: { name: 'Amber', kit: 'alt-theme--amber', colour: 'rgb(200, 150, 40)', bright: 'rgb(240, 196, 92)' },
  rose: { name: 'Rose', kit: 'alt-theme--rose', colour: 'rgb(214, 74, 122)', bright: 'rgb(248, 168, 198)' },
  red: { name: 'Red', kit: 'alt-theme--rose', colour: 'rgb(198, 48, 48)', bright: 'rgb(240, 130, 130)', own: true },
  green: { name: 'Green', kit: '', colour: 'rgb(46, 150, 82)', bright: 'rgb(110, 214, 140)', own: true },
  blue: { name: 'Blue', kit: 'alt-theme--violet', colour: 'rgb(40, 110, 214)', bright: 'rgb(130, 180, 250)', own: true }
};

// The kit's button colours, to put back on a primary button when an accent of our own is changed
// for one of the kit's (see kitVariant).
// On the light theme list rows stay dark (as the kit's buttons on them are): these
// are the tinted rows' colours there.
export const LIGHT_ROW_TINTS: Partial<Record<ThemeToken, string>> = {
  rowWaiting: 'rgb(98, 76, 30)',
  rowMine: 'rgb(30, 82, 54)',
  rowPreview: 'rgb(34, 62, 106)',
  rowAdded: 'rgb(30, 72, 50)'
};
export const KIT_BUTTON_COLOURS: Record<string, string> = {
  primary: '',
  secondary: 'rgb(50, 50, 56)',
  danger: 'rgb(190, 64, 64)',
  warning: 'rgb(200, 150, 40)',
  outline: 'rgba(0, 0, 0, 0)',
  ghost: 'rgba(0, 0, 0, 0)'
};
