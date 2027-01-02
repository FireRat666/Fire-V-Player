// Generated from src/playlist-panel/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['playlist-panel'] = '__FVP_BUILD__';

var __fvpPlaylistPanel = (() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/playlist-panel/index.ts
  var index_exports = {};
  __export(index_exports, {
    ACCENTS: () => ACCENTS,
    FirePlaylistPanel: () => FirePlaylistPanel
  });

  // src/playlist-panel/constants.ts
  var LIST_WINDOW = 20;
  var RESOLUTION_SLOW = 3840;
  var DRAG_BAR_W = 440;
  var DRAG_BAR_H = 44;
  var DRAG_GRIP_IDLE = "#9a9aa0";
  var DRAG_GRIP_HOVER = "#d8d8de";
  var CATCH_PX = 512;
  var CATCH_W_M = 3;
  var CATCH_DEPTH_M = 0.3;
  var FIRST_ROWS = 8;
  var ROW_CHUNK = 4;
  var SEARCH_CACHE_SIZE = 10;
  var SEARCH_CACHE_MS = 6 * 60 * 60 * 1e3;
  var SPEAK_ENABLED = false;
  var QR_MODULE_PX = 9;
  var QR_MARGIN = 3;
  var SETUP_GUIDE_URL = "https://firer.at/fvp";
  var DONATE_URL = "https://firer.at/donate/?embed=1";
  var DONATE_PAGE_W = 1200;
  var DONATE_PAGE_H = 760;
  var LOG_SHOWN = 40;
  var DONATE_FRONT_M = 0.15;
  var DONATE_SAFE_HOSTS = /(^|\.)(ko-fi\.com|paypal\.me|paypal\.com|patreon\.com|buymeacoffee\.com|liberapay\.com|firer\.at)$/i;
  var SETUP_GUIDE_QR = [
    "1111111011000011001111111",
    "1000001000111111001000001",
    "1011101010110001001011101",
    "1011101011110010001011101",
    "1011101000000101001011101",
    "1000001011001001001000001",
    "1111111010101010101111111",
    "0000000011010001000000000",
    "0101011111110110011101101",
    "0010000010111110111000001",
    "0100001011011110100100011",
    "1000100001000111010010000",
    "1110111110011010111001011",
    "0101000110101000001101101",
    "1000001100001010111110101",
    "0110010111111100111010010",
    "1111011001000011111111100",
    "0000000011100101100011001",
    "1111111010100001101011011",
    "1000001011101101100011110",
    "1011101000101010111111001",
    "1011101010000001100111100",
    "1011101001011110000110101",
    "1000001011100010110001000",
    "1111111001110111111100011"
  ];
  var BROWSE_SITES = [
    "youtube",
    "twitch",
    "vimeo",
    "tubi",
    "archive",
    "loc",
    "nasa",
    "eso",
    "esodome",
    "bilibili",
    "owncast",
    "peertube",
    "soundcloud",
    "audiomack",
    "audius",
    "archiveaudio",
    "beatsaver",
    "mixcloud",
    "hayasaka",
    "monochrome",
    "amhook",
    "fantastic",
    "shoutcast",
    "radiobrowser",
    "somafm",
    "internetradio",
    "rcast",
    "ondacast"
  ];
  var SITE_SEARCHES = ["soundcloud", "audiomack", "twitch", "vimeo", "loc", "bilibili", "rcast", "ondacast"];
  var SEARCH_SOURCES = {
    youtube: { label: "YouTube", group: "Video" },
    archive: { label: "Archive Films", group: "Video" },
    // Only where titles for adults are allowed, as its videos have no ratings (see searchSources).
    bilibili: { label: "Bilibili", group: "Video" },
    eso: { label: "ESO", group: "Video" },
    esodome: { label: "ESO Fulldome", icon: "eso", group: "Video" },
    loc: { label: "Library of Congress", group: "Video" },
    nasa: { label: "NASA+", group: "Video" },
    owncast: { label: "Owncast", group: "Video" },
    peertube: { label: "PeerTube", group: "Video" },
    // A room on screen.sdq.st, by its code or a link to it. Only with untrusted-links, as screen
    // shares can't play without it (see searchSources).
    screen: { label: "Screen Share", group: "Video" },
    tubi: { label: "Tubi", group: "Video" },
    twitch: { label: "Twitch", group: "Video" },
    vimeo: { label: "Vimeo", group: "Video" },
    archiveaudio: { label: "Archive Music", icon: "archive", group: "Music" },
    audiomack: { label: "Audiomack", group: "Music" },
    amhook: { label: "am-hook", group: "Music" },
    audius: { label: "Audius", group: "Music" },
    beatsaver: { label: "BeatSaver", group: "Music" },
    fantastic: { label: "Fantastic", group: "Music" },
    hayasaka: { label: "Hayasaka", group: "Music" },
    mixcloud: { label: "Mixcloud", group: "Music" },
    monochrome: { label: "Monochrome", group: "Music", unreliable: true },
    soundcloud: { label: "SoundCloud", group: "Music" },
    internetradio: { label: "internet-radio.com", group: "Radio" },
    ondacast: { label: "OndaCast", group: "Radio" },
    radiobrowser: { label: "Radio Browser", group: "Radio" },
    rcast: { label: "Rcast", group: "Radio" },
    shoutcast: { label: "Shoutcast", group: "Radio" },
    somafm: { label: "SomaFM", group: "Radio" }
  };
  var SOURCE_GROUPS = ["Video", "Music", "Radio"];
  var SOURCE_COLUMNS = 6;
  var SOURCE_LINES = 5;
  var SCREEN_SHARE_PUBLISH = "https://screen.sdq.st:8443/publish.html?room=YOURNAME&fps=30&width=1920&height=1080";
  var SCREEN_SHARE_WATCH = "https://screen.sdq.st:8443/?room=YOURNAME";
  var BROWSE_PLACES = ["right", "left", "front"];
  var SEARCH_NUDGE_PINKS = ["#ff1493", "#ff4fb0"];
  var SEARCH_NUDGE_GLOWS = ["#ff80c8", "#ffd6ee"];
  var RADIO_CHECK_RETRY_MS = 15e3;
  var LIST_PREVIEWS_AT_ONCE = 3;
  var LIST_FRESH_MS = 5 * 60 * 1e3;
  var LIST_REPLY_MS = 12e4;
  var PROGRESS_SPARE = 270;
  var TIME_WIDTH = 190;
  var THUMB_VISIT = Date.now().toString(36);
  var ICON_FILES = {
    "❚❚": "pause",
    "✕": "close",
    "♛": "host",
    "☰": "menu",
    "◔": "fade",
    "☚": "hand"
  };
  var ICON_TINTS = { "#80deea": "-80deea", "#ffd54f": "-ffd54f" };
  var ICON_START = /^(\u275A\u275A|[\u2715\u265B\u2630\u25D4\u261A])\s?([\s\S]*)$/;
  var PLAIN_SYMBOLS = {
    "❚": "|",
    "✕": "×",
    "♛": "◉",
    "☰": "=",
    "◔": "~",
    "☚": "◀"
  };
  var KIT_SYMBOLS = [
    ["❚❚ ▶", "pause"],
    ["◀◀ ▶▶", "fvp:fast-forward"],
    ["◀◀", "fvp:fast-rewind"],
    ["▶▶", "fvp:fast-forward"],
    ["|◀", "fvp:skip-previous"],
    ["▶|", "fvp:skip-next"],
    ["❚❚", "pause"],
    ["▲ ▼", "chevron-up"],
    ["⬆ ⬇", "chevron-up"],
    ["▶", "play"],
    ["■", "stop"],
    ["✕", "close"],
    ["✓", "check"],
    ["+", "add"],
    ["−", "remove"],
    ["⬆", "chevron-up"],
    ["⬇", "chevron-down"],
    ["▲", "chevron-up"],
    ["▼", "chevron-down"],
    ["↻", "refresh"],
    ["⇄", "fvp:swap"],
    ["★", "bookmark-add"],
    ["☆", "bookmark"],
    ["♪", "mic"],
    ["♫", "volume-up"],
    ["☎", "smartphone"],
    ["♛", "crown"],
    ["☰", "menu"],
    ["ⓘ", "info"],
    ["↩", "arrow-back"],
    ["◉", "location"],
    ["⇤", "fvp:first-page"],
    ["⇥", "fvp:last-page"],
    ["‹", "chevron-left"],
    ["›", "chevron-right"],
    ["▣", "fullscreen"],
    ["◔", "tune"],
    ["☚", "back-hand"]
  ];
  var KIT_VARIANTS = {
    "#2e7d32": "primary",
    "#1565c0": "primary",
    "#00897b": "primary",
    "#c62828": "danger",
    "#6a1b9a": "outline",
    "#4a148c": "outline",
    "#ad1457": "outline",
    "#5d2a2a": "outline"
  };
  var KIT_LAYOUT_KEYS = [
    "display",
    "width",
    "minWidth",
    "maxWidth",
    "flexGrow",
    "flexShrink",
    "flexBasis",
    "alignSelf",
    "marginLeft",
    "marginRight",
    "marginTop",
    "marginBottom",
    "position",
    "left",
    "right",
    "top",
    "bottom"
  ];
  var THEMES = {
    dark: {
      page: "rgba(28, 28, 28, 0.97)",
      line: "rgb(60, 60, 66)",
      card: "rgb(36, 36, 40)",
      row: "rgb(50, 50, 50)",
      rowAlt: "rgb(44, 44, 50)",
      rowWaiting: "rgba(200, 150, 40, 0.22)",
      rowMine: "rgba(46, 160, 92, 0.22)",
      rowPreview: "rgba(66, 120, 200, 0.25)",
      rowAdded: "rgba(46, 160, 92, 0.16)",
      track: "rgb(70, 70, 78)",
      thumb: "rgb(30, 32, 40)",
      text: "rgb(245, 245, 250)",
      text2: "rgb(210, 214, 224)",
      muted: "rgb(150, 154, 170)",
      gold: "rgb(245, 214, 138)"
    },
    light: {
      page: "rgba(244, 245, 249, 0.98)",
      line: "rgb(208, 211, 220)",
      card: "rgb(255, 255, 255)",
      row: "rgb(232, 235, 241)",
      rowAlt: "rgb(224, 228, 236)",
      rowWaiting: "rgba(200, 150, 40, 0.28)",
      rowMine: "rgba(46, 160, 92, 0.24)",
      rowPreview: "rgba(66, 120, 200, 0.22)",
      rowAdded: "rgba(46, 160, 92, 0.18)",
      track: "rgb(200, 204, 214)",
      thumb: "rgb(30, 32, 40)",
      text: "rgb(24, 24, 30)",
      text2: "rgb(56, 60, 72)",
      muted: "rgb(100, 106, 122)",
      gold: "rgb(150, 105, 10)"
    }
  };
  var THEME_COLOURS = {
    backgroundColor: {
      "rgba(18, 18, 24, 0.96)": "page",
      "#23232d": "card",
      "#311b4f": "card",
      "#2a2a33": "row",
      "#31313c": "rowAlt",
      "#37474f": "row",
      "#37404a": "rowAlt",
      "#3949ab": "rowCurrent",
      "#283593": "rowCurrent",
      "#4a3f1e": "rowWaiting",
      "#4e342e": "rowWaiting",
      "#2e4a3a": "rowMine",
      "#1e3a5f": "rowPreview",
      "#1a237e": "rowPreview",
      "#1b3a2a": "rowAdded",
      "#444444": "track",
      "#000000": "thumb",
      "#e53935": "accent"
    },
    borderColor: { "#555555": "line", "#ab47bc": "accent" },
    color: {
      "#ffffff": "text",
      "#cccccc": "text2",
      "#eeeeee": "text2",
      "#e1bee7": "text2",
      "#bbbbbb": "muted",
      "#aaaaaa": "muted",
      "#999999": "muted",
      "#888888": "muted",
      "#80deea": "accentText",
      "#ffd54f": "gold",
      "#ffcc66": "gold"
    }
  };
  var ACCENTS = {
    teal: { name: "Teal", kit: "", colour: "rgb(45, 140, 143)", bright: "rgb(120, 220, 222)" },
    violet: { name: "Violet", kit: "alt-theme--violet", colour: "rgb(139, 92, 246)", bright: "rgb(196, 181, 253)" },
    amber: { name: "Amber", kit: "alt-theme--amber", colour: "rgb(200, 150, 40)", bright: "rgb(240, 196, 92)" },
    rose: { name: "Rose", kit: "alt-theme--rose", colour: "rgb(214, 74, 122)", bright: "rgb(248, 168, 198)" },
    red: { name: "Red", kit: "alt-theme--rose", colour: "rgb(198, 48, 48)", bright: "rgb(240, 130, 130)", own: true },
    green: { name: "Green", kit: "", colour: "rgb(46, 150, 82)", bright: "rgb(110, 214, 140)", own: true },
    blue: { name: "Blue", kit: "alt-theme--violet", colour: "rgb(40, 110, 214)", bright: "rgb(130, 180, 250)", own: true }
  };
  var LIGHT_ROW_TINTS = {
    rowWaiting: "rgb(98, 76, 30)",
    rowMine: "rgb(30, 82, 54)",
    rowPreview: "rgb(34, 62, 106)",
    rowAdded: "rgb(30, 72, 50)"
  };
  var KIT_BUTTON_COLOURS = {
    primary: "",
    secondary: "rgb(50, 50, 56)",
    danger: "rgb(190, 64, 64)",
    warning: "rgb(200, 150, 40)",
    outline: "rgba(0, 0, 0, 0)",
    ghost: "rgba(0, 0, 0, 0)"
  };

  // src/lyrics/feed.ts
  var HAS_WORDS = /karaoke|lyric|sing[ -]?along|with words|カラオケ|歌詞|歌词|伴奏|노래방|가사|\bletras?\b|\bparoles\b|\btesto\b|караоке|текст/i;
  var NOT_SONGS = ["sdq", "vdoninja", "image", "radio", "twitch", "mpegts", "mixcloud", "owncast"];
  var SONG_SITES = ["beatsaver", "soundcloud", "audiomack", "audius", "hayasaka", "monochrome", "amhook"];
  var SOUND_FILE = /\.(mp3|m4a|ogg|oga|opus|wav|flac|aac)$/i;
  var NEXT_EARLY_MS = 6e3;
  var RETRY_MS = 15e3;
  var MAX_TRIES = 4;
  function wantsLyrics(video, mode, karaoke) {
    if (!video || !video.link || !video.title || video.live || !mode || mode === "off") return false;
    const media = window.MediaSources ? window.MediaSources.detect(video.link) : null;
    const type = media ? media.type || "" : "";
    if (NOT_SONGS.includes(type)) return false;
    const sound = type === "file" && SOUND_FILE.test(video.link.split(/[?#]/)[0]);
    return mode === "on" || SONG_SITES.includes(type) || karaoke && (sound || !HAS_WORDS.test(video.title));
  }
  function lyricsAt(song, ms) {
    const lines = song.lines;
    let at = -1;
    while (at + 1 < lines.length && lines[at + 1][0] <= ms) at++;
    const current = at >= 0 && ms < lines[at][1] ? lines[at] : null;
    const after = lines[at + 1];
    const next = after && (current || after[0] - ms <= NEXT_EARLY_MS) ? after[2] : "";
    const name = song.track.toLowerCase().includes(song.artist.toLowerCase()) ? song.track : `${song.artist} - ${song.track}`;
    const credit = at < 0 ? `♪ ${name} (lyrics from ${song.from || "LRCLIB"})` : "";
    if (!current && !next && !credit) return null;
    let sung = -1;
    if (current && current[3]) {
      sung = 0;
      for (const w of current[3]) if (w[0] <= ms) sung += w[1].length;
      sung = Math.min(sung, current[2].length);
    }
    return { line: current ? current[2] : "", sung, next, credit };
  }
  var LyricsFeed = class {
    /** `base`: the server's address, as the world's own page is on another site. `onLoad`: called once lyrics come, or none do. */
    constructor(base, onLoad) {
      this.base = base;
      this.onLoad = onLoad;
      this.key = "";
      this.song = null;
      this.offset = 0;
      this.tries = 0;
      this.looked = false;
    }
    /** The video playing now, or null when it shows no lyrics. Looks its lyrics up when it's a new one. */
    follow(video) {
      const chosen = video && video.lyrics || {};
      this.offset = Number(chosen.offset) || 0;
      const key = video ? JSON.stringify([video.link, video.title, video.duration || 0, chosen.id || 0]) : "";
      if (key === this.key) return;
      const same = !!video && !!this.key && JSON.parse(this.key)[0] === video.link;
      this.key = key;
      if (!same) this.song = null;
      this.looked = false;
      this.tries = 0;
      clearTimeout(this.timer);
      if (video) this.load(video, chosen.id);
    }
    load(video, id) {
      const key = this.key;
      const query = `title=${encodeURIComponent(video.title || "")}&duration=${Math.round(Number(video.duration) || 0)}`;
      fetch(`${this.base}/api/lyrics?${query}${id ? `&id=${id}` : ""}`).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      }).then((got) => {
        if (this.key !== key) return;
        this.song = got && got.found && Array.isArray(got.lines) ? got : null;
        this.looked = true;
        if (this.onLoad) this.onLoad();
        console.log(this.song ? `[Lyrics] "${got.track}" by ${got.artist} from ${got.from || "LRCLIB"}.` : `[Lyrics] None found for "${video.title}".`);
      }).catch((e) => {
        if (this.key !== key) return;
        console.warn("[Lyrics] Couldn't get the lyrics:", e.message);
        if (++this.tries < MAX_TRIES) this.timer = setTimeout(() => this.load(video, id), RETRY_MS);
      });
    }
    /** Whether the video has lyrics here to show. */
    get ready() {
      return !!this.song;
    }
    /** Whose words they are and the site they're from; null when none were found, undefined until that's known. */
    get source() {
      if (!this.looked) return void 0;
      const s = this.song;
      return s && { id: s.id, track: s.track, artist: s.artist, from: s.from || "LRCLIB" };
    }
    /** What to show at `seconds` into the video. */
    at(seconds) {
      return this.song && Number.isFinite(seconds) ? lyricsAt(this.song, (seconds - this.offset) * 1e3) : null;
    }
    stop() {
      this.key = "";
      this.song = null;
      this.looked = false;
      clearTimeout(this.timer);
    }
  };

  // src/playlist-panel/math.ts
  function vec3(str, def) {
    const p = String(str || "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
    return p.length >= 3 && !p.slice(0, 3).some(isNaN) ? p.slice(0, 3) : def;
  }
  function toUnityPos([x, y, z]) {
    return new BS.Vector3(x, y, -z);
  }
  function toUnityEuler([x, y, z]) {
    return new BS.Vector3(-x, -y, z);
  }
  function v3(p) {
    return Array.isArray(p) ? p.slice() : [p.x, p.y, p.z];
  }
  function q4(q) {
    return Array.isArray(q) ? q.slice() : [q.x, q.y, q.z, q.w];
  }
  function qInv(q) {
    return [-q[0], -q[1], -q[2], q[3]];
  }
  function qMul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }
  function qEuler(e) {
    const D = Math.PI / 360;
    const ax = (i, deg) => {
      const q = [0, 0, 0, Math.cos(deg * D)];
      q[i] = Math.sin(deg * D);
      return q;
    };
    const v = Array.isArray(e) ? e : [e.x, e.y, e.z];
    return qMul(qMul(ax(1, v[1]), ax(0, v[0])), ax(2, v[2]));
  }
  function qRotate(q, v) {
    const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
    return [p[0], p[1], p[2]];
  }
  function qToEuler(q) {
    const [x, y, z, w] = q;
    const R = 180 / Math.PI;
    const sx = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
    if (Math.abs(sx) > 1 - 1e-9) return new BS.Vector3(Math.sign(sx) * 90, 2 * Math.atan2(y, w) * R, 0);
    return new BS.Vector3(
      Math.asin(sx) * R,
      Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)) * R,
      Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)) * R
    );
  }
  function poseOf(pos, euler) {
    const toVec = (p) => Array.isArray(p) ? p.slice() : [p.x, p.y, p.z];
    return { pos: toVec(pos), q: qEuler(euler) };
  }
  function timeCode(seconds) {
    const secs = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(secs / 3600);
    const m = Math.floor(secs % 3600 / 60);
    const s = secs % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }
  function parseTime(str) {
    const t = String(str || "").trim();
    if (!t) return null;
    if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
    if (!/^\d+(:\d{1,2}){1,2}$/.test(t)) return null;
    return t.split(":").map(Number).reduce((acc, n) => acc * 60 + n, 0);
  }
  function withTimeout(promise, ms, what) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1e3}s`)), ms);
      })
    ]).finally(() => clearTimeout(timer));
  }
  function plainSymbols(text) {
    return text.replace(/[\u275A\u2715\u265B\u2630\u25D4\u261A]/g, (ch) => PLAIN_SYMBOLS[ch]);
  }
  function sourceName(link2) {
    const m = window.MediaSources ? MediaSources.detect(link2 || "") : null;
    if (!m) return "";
    if (m.drive) return "Google Drive";
    if (/dropbox/i.test(String(link2))) return "Dropbox";
    if (/archive\.org/i.test(String(link2))) return "archive.org";
    if (m.bilibili) return "Bilibili";
    const names = {
      youtube: "YouTube",
      twitch: "Twitch",
      twitchclip: "Twitch clip",
      vimeo: "Vimeo",
      vdoninja: "VDO.Ninja",
      sdq: "Screen share",
      hls: "Stream",
      mpegts: "Stream",
      file: "File",
      radio: "Radio",
      tubi: "Tubi",
      bilibili: "Bilibili",
      peertube: "PeerTube",
      owncast: "Owncast",
      streamable: "Streamable",
      beatsaver: "BeatSaver",
      soundcloud: "SoundCloud",
      audiomack: "Audiomack",
      mixcloud: "Mixcloud",
      audius: "Audius",
      hayasaka: "Hayasaka",
      monochrome: "Monochrome",
      amhook: "am-hook",
      fantastic: "Fantastic",
      image: "Image"
    };
    return names[m.type] || "";
  }

  // src/playlist-panel/storage.ts
  function loadSetting(key, choices, def) {
    try {
      const v = localStorage.getItem(key);
      return v !== null && choices.includes(v) ? v : def;
    } catch (e) {
      return def;
    }
  }
  function saveSetting(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
    }
  }
  function withoutMature(panel, items) {
    return panel.core.allowMature === true ? items : items.filter((item) => !(item && item.mature === true));
  }
  function searchSources(panel) {
    if (panel.karaoke) return ["youtube", "archiveaudio", "audiomack", "audius", "beatsaver", "hayasaka", "monochrome", "soundcloud"];
    return Object.keys(SEARCH_SOURCES).filter((k) => (k !== "screen" || panel.core.allowUntrusted === true) && (k !== "bilibili" || panel.core.allowMature === true));
  }
  function loadRecent(panel) {
    try {
      const list = JSON.parse(localStorage.getItem(panel.recentKey) || "[]");
      return Array.isArray(list) ? list.filter((q) => typeof q === "string" && !!q.trim()).slice(0, 5) : [];
    } catch (e) {
      return [];
    }
  }
  function saveRecent(panel, query) {
    panel.recentSearches = [query, ...panel.recentSearches.filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, 5);
    try {
      localStorage.setItem(panel.recentKey, JSON.stringify(panel.recentSearches));
    } catch (e) {
    }
  }
  function searchKey(panel, query, source) {
    return `${source || "youtube"}:${matureTag(panel)}:${String(query || "").trim().toLowerCase()}`;
  }
  function matureTag(panel) {
    return panel.core.allowMature === true ? "all" : "safe";
  }
  function keptResults(panel, hit) {
    const results = withoutMature(panel, hit.results);
    return { results, hidden: (Number(hit.hidden) || 0) + hit.results.length - results.length };
  }
  function readSearchCache(panel) {
    try {
      const all = JSON.parse(localStorage.getItem(panel.searchCacheKey) || "{}");
      return all && typeof all === "object" && !Array.isArray(all) ? all : {};
    } catch (e) {
      return {};
    }
  }
  function cachedSearch(panel, key) {
    const hit = readSearchCache(panel)[key];
    if (!hit || !Array.isArray(hit.results) || !hit.results.length) return null;
    if (Date.now() - (hit.at || 0) > SEARCH_CACHE_MS) return null;
    return hit;
  }
  function saveSearch(panel, key, query, results, hidden) {
    const all = readSearchCache(panel);
    all[key] = { query, at: Date.now(), results, hidden: Number(hidden) || 0 };
    const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    keys.slice(SEARCH_CACHE_SIZE).forEach((k) => delete all[k]);
    try {
      localStorage.setItem(panel.searchCacheKey, JSON.stringify(all));
    } catch (e) {
      try {
        localStorage.setItem(panel.searchCacheKey, JSON.stringify({ [key]: all[key] }));
      } catch (e2) {
      }
    }
  }
  function markShown(panel, key) {
    const all = readSearchCache(panel);
    if (!all[key]) return;
    all[key].shown = Date.now();
    try {
      localStorage.setItem(panel.searchCacheKey, JSON.stringify(all));
    } catch (e) {
    }
  }
  function restoreLastSearch(panel) {
    const all = readSearchCache(panel);
    const tag = matureTag(panel);
    const last = (k) => Math.max(all[k].at || 0, all[k].shown || 0);
    const newest = Object.keys(all).filter((k) => k.split(":")[1] === tag).sort((a, b) => last(b) - last(a))[0];
    const hit = newest ? cachedSearch(panel, newest) : null;
    if (!hit) return;
    let cleared = 0;
    try {
      cleared = Number(localStorage.getItem(`${panel.searchCacheKey}:cleared`)) || 0;
    } catch (e) {
    }
    if (last(newest) <= cleared) return;
    const kept = keptResults(panel, hit);
    panel.searchResults = kept.results;
    panel.searchHidden = kept.hidden;
    panel.searchQuery = hit.query || "";
    const source = newest.split(":")[0];
    if (SEARCH_SOURCES[source] && searchSources(panel).includes(source)) panel.searchSource = source;
  }
  function loadUserLists(panel) {
    try {
      let saved = localStorage.getItem(panel.userListsKey);
      if (saved == null && panel.legacyListsKey) saved = localStorage.getItem(panel.legacyListsKey);
      const list = JSON.parse(saved || "[]");
      return Array.isArray(list) ? list.filter((l) => !!l && typeof l === "object" && typeof l.id === "string").map((l) => ({ id: l.id, label: String(l.label || "Playlist"), user: true })) : [];
    } catch (e) {
      return [];
    }
  }
  function saveUserLists(panel) {
    try {
      localStorage.setItem(panel.userListsKey, JSON.stringify(panel.userLists.map((l) => ({ id: l.id, label: l.label }))));
    } catch (e) {
    }
  }

  // src/playlist-panel/saved-lists.ts
  function listIn(panel, text) {
    const q = String(text || "").trim();
    if (!q || panel.karaoke) return null;
    const id = panel.core.getPlaylistId(q) || (typeof panel.core.getListLink === "function" ? panel.core.getListLink(q) : null);
    if (!id) return null;
    return { id, link: q, video: !!panel.core.getId(q) };
  }
  function askAboutList(panel, text) {
    const found = listIn(panel, text);
    if (!found) return false;
    const known = panel.listData.get(found.id);
    if (known && known.state === "ready" && known.station && known.items.length === 1 && Date.now() - known.at < LIST_FRESH_MS) {
      showStation(panel, known.items[0]);
      return true;
    }
    found.searchId = panel.searchId;
    panel.pendingList = found;
    requestList(panel, found.id, false);
    panel.view = "main";
    panel.render();
    return true;
  }
  function showStation(panel, item) {
    panel.pendingList = null;
    panel.pendingSearchKey = null;
    panel.onMessage({ path: Commands.SEARCH_RESULTS, data: [item], searchId: ++panel.searchId });
  }
  function answerListPrompt(panel, choice) {
    const found = panel.pendingList;
    panel.pendingList = null;
    if (!found || !choice) {
      panel.render();
      return;
    }
    if (choice === "replace") {
      replaceWithList(panel, found.id);
      closeSearch(panel);
    } else if (choice === "append") {
      appendList(panel, found.id);
      closeSearch(panel);
    } else if (choice === "share") {
      shareList(panel, found.id);
    } else if (choice === "save") {
      saveList(panel, found.id);
    } else if (choice === "video") {
      if (!canAdd(panel) && !addWaits(panel)) panel.setStatus("The player is locked: only the host can add videos.");
      else {
        send(panel, Commands.ADD_TO_PLAYLIST, found.link);
        panel.setStatus(addWaits(panel) ? "Asking the host..." : "Adding video...");
      }
    }
    panel.render();
  }
  function sharedLists(panel) {
    const p = panel.core.player;
    const raw = p && Array.isArray(p.lists) ? p.lists : [];
    return raw.filter((l) => l && typeof l.link === "string" && typeof l.id === "string").map((l) => {
      const room = /^room-list:/.test(l.link);
      return __spreadValues({
        id: l.link,
        label: room ? roomListName(panel, l.at) : String(l.title || "Playlist"),
        shared: l.id,
        by: l.by && l.by.name ? String(l.by.name) : ""
      }, room ? { room } : {});
    });
  }
  function roomListName(panel, at) {
    let when = "";
    try {
      when = new Date(Number(at)).toLocaleString(panel.i18n && panel.i18n.lang || void 0, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (e) {
    }
    return panel.tr("Saved playlist, {time}", { time: when });
  }
  function saveRoomPlaylist(panel) {
    if (send(panel, Commands.SAVE_LIST, { playlist: true })) panel.setStatus("Saving the playlist...", 0);
    else panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
  }
  function shareList(panel, id) {
    if (!canAdd(panel)) {
      panel.setStatus("The player is locked: only the host can save lists for everyone. Use Save for Me.");
      return;
    }
    send(panel, Commands.SAVE_LIST, { link: id });
    panel.setStatus("Saving the list for everyone...", 0);
    panel.view = "main";
    panel.tab = "lists";
  }
  function unshareList(panel, list) {
    if (!canAdd(panel)) {
      panel.setStatus("The player is locked: only the host can remove shared lists.");
      return;
    }
    send(panel, Commands.REMOVE_LIST, { id: list.shared });
    if (panel.openListId === list.id) panel.openListId = null;
    panel.setStatus("Removed from the shared Lists.");
  }
  function saveList(panel, id) {
    const snippetLists = panel.savedLists || [];
    if (!panel.userLists.some((l) => l.id === id) && !snippetLists.some((l) => l.id === id)) {
      const data = panel.listData.get(id);
      const labelText = data && data.state === "ready" && data.title || (typeof panel.core.listLabel === "function" ? panel.core.listLabel(id) : "Playlist");
      panel.userLists.push({ id, label: labelText, user: true });
      saveUserLists(panel);
    }
    panel.extraLists = panel.extraLists.filter((l) => l.id !== id);
    panel.setStatus("Saved to your own Lists, on this device.");
    panel.view = "main";
    panel.openListId = null;
    toggleList(panel, id);
  }
  function removeList(panel, id) {
    panel.userLists = panel.userLists.filter((l) => l.id !== id);
    saveUserLists(panel);
    if (panel.openListId === id) panel.openListId = null;
    panel.setStatus("Removed from your own Lists.");
    panel.render();
  }
  function removeExtraList(panel, id) {
    panel.extraLists = panel.extraLists.filter((l) => l.id !== id);
    if (panel.openListId === id) panel.openListId = null;
    panel.render();
  }
  function getLists(panel) {
    if (!panel.savedLists) {
      panel.savedLists = typeof panel.core.getSavedLists === "function" ? panel.core.getSavedLists() : [];
    }
    const byId = /* @__PURE__ */ new Map();
    const out = [];
    panel.savedLists.concat(sharedLists(panel), panel.userLists, panel.extraLists).forEach((l) => {
      const had = byId.get(l.id);
      if (!had) {
        const copy = Object.assign({}, l);
        byId.set(l.id, copy);
        out.push(copy);
      } else if (l.shared && !had.shared) {
        had.shared = l.shared;
        had.by = l.by;
      }
    });
    return out;
  }
  function listEntries(panel) {
    const out = [];
    for (const list of getLists(panel)) {
      out.push({ kind: "list", list });
      const data = panel.listData.get(list.id);
      if (panel.openListId === list.id && data && data.state === "ready" && data.items) {
        data.items.forEach((item, index) => out.push({ kind: "item", list, item, index }));
      }
    }
    return out;
  }
  function loadSavedLists(panel) {
    getLists(panel).forEach((list) => requestList(panel, list.id, false));
  }
  function requestList(panel, id, force) {
    checkListRequests(panel);
    if (panel.listsOut.has(id) || panel.listQueue.includes(id) || panel.deviceLists && panel.deviceLists.has(id)) return;
    const had = panel.listData.get(id);
    if (had && had.state === "ready" && !had.partial && !force && Date.now() - had.at < LIST_FRESH_MS) return;
    if (!(had && had.state === "ready")) panel.listData.set(id, { state: "loading", at: Date.now() });
    if (isTubiSeries(id) && window.isBanter && typeof panel.core.tubiResolver === "function") {
      loadSeriesHere(panel, id);
      return;
    }
    panel.listQueue.push(id);
    pumpLists(panel);
    panel.renderSoon();
  }
  function isTubiSeries(link2) {
    const m = window.MediaSources ? MediaSources.detect(String(link2 || "")) : null;
    return !!m && m.type === "tubi" && m.kind === "series";
  }
  async function loadSeriesHere(panel, id) {
    const deviceLists = panel.deviceLists = panel.deviceLists || /* @__PURE__ */ new Set();
    deviceLists.add(id);
    let list = null;
    try {
      const tubi = panel.core.tubiResolver ? await panel.core.tubiResolver() : null;
      if (tubi) list = await tubi.series(id);
    } catch (e) {
      console.warn("[PlaylistPanel] Tubi series on this device failed:", e);
    }
    deviceLists.delete(id);
    if (panel.destroyed) return;
    if (list && list.items.length) {
      const items = withoutMature(panel, list.items);
      if (!items.length && list.mature) {
        const why = panel.tr("This series is for adults, and this world doesn't allow them.");
        panel.listData.set(id, { state: "error", error: why });
        if (panel.openListId === id) panel.setStatus(why, 6e3);
        panel.renderSoon();
        return;
      }
      if (items.length) {
        panel.listData.set(id, {
          state: "ready",
          at: Date.now(),
          title: list.title || "",
          items,
          skipped: list.items.length - items.length,
          truncated: !!list.truncated,
          device: true,
          partial: !!list.partial
        });
        panel.renderSoon();
        return;
      }
    }
    panel.listQueue.push(id);
    pumpLists(panel);
    panel.renderSoon();
  }
  function pumpLists(panel) {
    checkListRequests(panel);
    const connected = typeof panel.core.connected === "function" ? panel.core.connected() : true;
    while (connected && panel.listsOut.size < LIST_PREVIEWS_AT_ONCE && panel.listQueue.length) {
      const id = panel.listQueue.shift();
      panel.listsOut.set(id, Date.now());
      send(panel, Commands.LIST_PREVIEW, { id });
    }
    scheduleListExpiry(panel);
  }
  function scheduleListExpiry(panel) {
    if (panel.listExpiryTimer) clearTimeout(panel.listExpiryTimer);
    panel.listExpiryTimer = null;
    if (panel.destroyed || !panel.listsOut.size) return;
    const oldest = Math.min(...panel.listsOut.values());
    panel.listExpiryTimer = setTimeout(() => {
      panel.listExpiryTimer = null;
      pumpLists(panel);
      panel.renderSoon();
    }, Math.max(0, oldest + LIST_REPLY_MS - Date.now()) + 50);
  }
  function checkListRequests(panel) {
    if (panel.core.ws !== panel.listsSocket) {
      panel.listsSocket = panel.core.ws;
      const lost = [...panel.listsOut.keys()].filter((id) => !panel.listQueue.includes(id));
      panel.listsOut.clear();
      panel.listQueue.unshift(...lost);
    }
    const now = Date.now();
    for (const [id, at] of panel.listsOut) {
      if (now - at < LIST_REPLY_MS) continue;
      panel.listsOut.delete(id);
      const d = panel.listData.get(id);
      if (d && d.state === "loading") panel.listData.set(id, { state: "error", error: "No reply from the server. Try again." });
    }
  }
  function onListPreview(panel, data) {
    if (!data || typeof data.id !== "string") return;
    panel.listsOut.delete(data.id);
    pumpLists(panel);
    if (data.error) {
      panel.listData.set(data.id, { state: "error", error: String(data.error) });
      if (panel.openListId === data.id) panel.setStatus(String(data.error), 6e3);
      return;
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const pl = panel.pendingList;
    if (data.station && items.length === 1 && pl && pl.id === data.id && pl.searchId === panel.searchId) showStation(panel, items[0]);
    panel.listData.set(data.id, {
      state: "ready",
      at: Date.now(),
      title: data.title || "",
      items,
      skipped: data.skipped || 0,
      truncated: !!data.truncated,
      partial: !!data.partial,
      station: !!data.station
    });
    const mine = data.title ? panel.userLists.find((l) => l.id === data.id) : void 0;
    if (mine && data.title && mine.label !== data.title) {
      mine.label = data.title;
      saveUserLists(panel);
    }
  }
  function toggleList(panel, id) {
    if (panel.openListId === id) {
      panel.openListId = null;
      panel.render();
      return;
    }
    panel.openListId = id;
    const data = panel.listData.get(id);
    requestList(panel, id, !data || data.state === "error");
    const entries = listEntries(panel);
    const at = entries.findIndex((e) => e.kind === "list" && e.list.id === id);
    panel.tab = "lists";
    showFrom(panel, Math.max(0, Math.min(maxStart(entries.length), at)));
  }
  function readingHere(panel, id) {
    return !!(panel.deviceLists && panel.deviceLists.has(id));
  }
  function appendList(panel, id) {
    if (!canAdd(panel)) {
      panel.setStatus("The player is locked: only the host can add videos.");
      return;
    }
    if (readingHere(panel, id)) {
      panel.setStatus("Still reading this series. Try again in a moment.", 4e3);
      return;
    }
    const data = panel.listData.get(id);
    if (data && data.state === "ready" && data.device) {
      const inPlaylist = new Set((panel.core.player && panel.core.player.playlist || []).map((v) => v.link));
      const items = data.items.filter((v) => !inPlaylist.has(v.link)).slice(0, 300);
      if (!items.length) {
        panel.setStatus("All of these are already in the playlist.", 4e3);
        return;
      }
      const sent = items.filter((v) => send(panel, Commands.ADD_TO_PLAYLIST, v)).length;
      if (sent < items.length) {
        panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
        return;
      }
      panel.setStatus(panel.tr(sent === 1 ? "Adding {count} video..." : "Adding {count} videos...", { count: sent }), 6e3);
      return;
    }
    send(panel, Commands.FROM_PLAYLIST, { id, append: true, fromPlaylist: true });
    panel.setStatus("Adding the list to the playlist...", 0);
  }
  function replaceWithList(panel, id) {
    if (!isHost(panel)) {
      panel.setStatus("Only the host can load a playlist.");
      return;
    }
    const data = panel.listData.get(id);
    if (readingHere(panel, id)) {
      panel.setStatus("Still reading this series. Try again in a moment.", 4e3);
      return;
    }
    if (data && data.state === "ready" && data.device) {
      panel.setStatus("Use + All to add these episodes.");
      return;
    }
    send(panel, Commands.FROM_PLAYLIST, { id, shouldClear: true, fromPlaylist: true });
    panel.setStatus("Loading playlist...", 0);
  }
  function browseList(panel, id) {
    if (!getLists(panel).some((l) => l.id === id)) {
      panel.extraLists.push({
        id,
        label: typeof panel.core.listLabel === "function" ? panel.core.listLabel(id) : "Playlist",
        isDefault: false
      });
    }
    panel.view = "main";
    panel.openListId = null;
    toggleList(panel, id);
  }
  function loadDefaultList(panel) {
    const ok = send(panel, Commands.FROM_PLAYLIST, { id: panel.core.params.playlist, shouldClear: true, fromPlaylist: true });
    if (ok) panel.setStatus("Loading playlist...");
    else panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
  }

  // src/playlist-panel/search.ts
  function setSearchText(panel, text) {
    panel.searchQuery = text;
    if (panel.searchField) {
      try {
        panel.searchField.value = text;
      } catch (e) {
      }
    }
  }
  function searchOption(panel, option) {
    if (String(option).trim().toLowerCase() === "silence") {
      setSearchText(panel, "silence");
      doSearch(panel);
      return;
    }
    addSearchWord(panel, option);
  }
  var KARAOKE_CHANNELS = ["zoom karaoke", "edkara"];
  function addSearchWord(panel, word) {
    let q = (panel.searchQuery || "").trim();
    const escaped = String(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|\\s)${escaped}(\\s|$)`, "i").test(q)) return;
    if (KARAOKE_CHANNELS.includes(String(word).toLowerCase())) {
      for (const other of KARAOKE_CHANNELS) q = q.replace(new RegExp(`(^|\\s)${other}(?=\\s|$)`, "gi"), "").trim();
    }
    setSearchText(panel, q ? `${q} ${word}` : word);
    if (panel.searchField && typeof panel.searchField.Focus === "function") {
      try {
        panel.searchField.Focus();
      } catch (e) {
      }
    }
  }
  function clearResults(panel) {
    if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
    panel.searchTimer = null;
    panel.searchId++;
    panel.pendingSearchKey = null;
    panel.searchResults = [];
    panel.searchHidden = 0;
    panel.searchPage = 0;
    try {
      localStorage.setItem(`${panel.searchCacheKey}:cleared`, String(Date.now()));
    } catch (e) {
    }
    resetScroll(panel);
    panel.setStatus("");
    panel.render();
  }
  function clearRecent(panel) {
    panel.recentSearches = [];
    try {
      localStorage.removeItem(panel.recentKey);
    } catch (e) {
    }
    try {
      localStorage.removeItem(panel.searchCacheKey);
    } catch (e) {
    }
    panel.render();
  }
  function doSearch(panel, songs = false) {
    const q = (panel.searchQuery || "").trim();
    if (q.length < 2) {
      panel.setStatus("Type at least two characters to search.");
      return;
    }
    if (songs) panel.pendingList = null;
    else if (askAboutList(panel, q)) return;
    saveRecent(panel, q);
    panel.tab = "search";
    panel.sourceGridOpen = false;
    const bareId = !/[\/.]/.test(q);
    const isLink = /^(https?|rtspt?):\/\//i.test(q) || !!panel.core.getId(q) && (!bareId || panel.searchSource === "youtube") || panel.searchSource === "screen";
    if (!isLink && SITE_SEARCHES.includes(panel.searchSource)) {
      if (canBrowse(panel)) openBrowse(panel, panel.searchSource, q);
      else {
        panel.setStatus(
          panel.tr("Search {site} on its own site, then paste the song's link here.", { site: SEARCH_SOURCES[panel.searchSource].label }),
          8e3
        );
        panel.render();
      }
      return;
    }
    const key = searchKey(panel, q, panel.searchSource);
    const hit = !isLink ? cachedSearch(panel, key) : null;
    const kept = hit ? keptResults(panel, hit) : null;
    if (kept) {
      if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
      panel.searchTimer = null;
      panel.searchId++;
      panel.pendingSearchKey = null;
      panel.searchResults = kept.results;
      panel.searchHidden = Number(kept.hidden) || 0;
      panel.searchPage = 0;
      markShown(panel, key);
      resetScroll(panel);
      const n = kept.results.length;
      panel.setStatus(
        panel.tr(n === 1 ? "{count} result (from your recent searches)" : "{count} results (from your recent searches)", { count: n })
      );
      panel.render();
      return;
    }
    const searchId = ++panel.searchId;
    panel.pendingSearchKey = isLink ? null : { key, query: q };
    const data = { term: q, searchId };
    if (panel.searchSource !== "youtube") data.source = panel.searchSource;
    if (panel.searchSource === "tubi" && !isLink && window.isBanter && typeof panel.core.tubiResolver === "function") {
      searchTubiHere(panel, q, data);
    } else if (!askServer(panel, data)) {
      return;
    }
    console.log(`[PlaylistPanel] Searching for "${q}"...`);
    panel.setStatus("Searching...", 0);
    if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
    const started = Date.now();
    panel.searchTimer = setInterval(() => {
      const secs = Math.round((Date.now() - started) / 1e3);
      if (secs >= 120) {
        if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
        panel.searchTimer = null;
        console.warn("[PlaylistPanel] No search results from the server after 120s.");
        panel.setStatus("No reply from the server for that search. Try again.");
        panel.renderSoon();
      } else {
        panel.setStatus(`${panel.tr("Searching...")} ${secs}s`, 0);
      }
    }, 1e3);
    panel.tab = "search";
    panel.render();
  }
  async function searchTubiHere(panel, q, data) {
    let results = null;
    try {
      const tubi = panel.core.tubiResolver ? await panel.core.tubiResolver() : null;
      if (tubi) results = await tubi.search(q);
    } catch (e) {
      console.warn("[PlaylistPanel] Tubi search on this device failed:", e);
    }
    if (panel.destroyed || data.searchId !== panel.searchId) return;
    if (results && results.length) {
      const allowed = withoutMature(panel, results);
      panel.onMessage({ path: Commands.SEARCH_RESULTS, data: allowed, searchId: data.searchId, hidden: results.length - allowed.length });
      return;
    }
    console.log("[PlaylistPanel] No Tubi results from this device, so the server searches.");
    askServer(panel, data);
  }
  function askServer(panel, data) {
    if (send(panel, Commands.SEARCH, data) !== false) return true;
    if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
    panel.searchTimer = null;
    panel.pendingSearchKey = null;
    panel.render();
    return false;
  }

  // src/playlist-panel/browse-offer.ts
  function onBrowseMessage(panel, msg) {
    if (msg.type === "add" || msg.type === "now" || msg.type === "extra") {
      const o = panel.browseOffer;
      if (!o || msg.link !== o.link || msg.token !== o.token) {
        if (o) panel.setStatus("That offer changed. Press it again.");
        return;
      }
      if (msg.type === "extra" && o.kind !== "album") showEpisodes(panel, o.link);
      else addBrowseOffer(panel, msg.type === "now");
      return;
    }
    if (msg.type === "station" && msg.site === "internetradio") {
      const name = String(msg.name || "").trim().slice(0, 120) || panel.tr("Radio station");
      const id = String(msg.id || "");
      const stream = String(msg.stream || "").replace(/#.*$/, "");
      const link2 = /^[a-z0-9][a-z0-9._-]{0,79}$/.test(id) ? `https://www.internet-radio.com/station/${id}/` : /^https?:\/\/\S+$/i.test(stream) ? `${stream}#internet-radio` : "";
      if (!link2) return;
      setBrowseOffer(panel, { link: link2, title: name, kind: "station", check: "checking" });
      askRadioCheck(panel, link2);
      return;
    }
    if (msg.type === "station" && /^\d{1,12}$/.test(String(msg.id || ""))) {
      const name = String(msg.name || "").trim().slice(0, 120) || panel.tr("Radio station");
      const link2 = `https://directory.shoutcast.com/sbin/tunein-station.m3u?id=${msg.id}`;
      setBrowseOffer(panel, { link: link2, title: name, kind: "station", check: "checking" });
      askRadioCheck(panel, link2);
      return;
    }
    if (msg.type === "playing") {
      const before = panel.browsePlaying;
      panel.browsePlaying = Array.isArray(msg.links) && msg.links.length ? msg : null;
      if (!offerPlaying(panel) && !(before && before.pressed)) dropStopped(panel);
      return;
    }
    if (msg.type !== "page") return;
    panel.browsePage = msg;
    panel.browsePageOffers = offerPage(panel, msg);
    if (panel.browsePageOffers || offerPlaying(panel)) return;
    if (panel.browseOffer && panel.browseOffer.kind !== "station") setBrowseOffer(panel, null);
  }
  function offerPlaying(panel) {
    const playing = panel.browsePlaying;
    const offered = !!playing && playing.links.slice(0, 40).some((l) => !!l && !(l.weak && panel.browsePageOffers) && offerPage(panel, { type: "page", url: l.url, title: l.title }));
    if (offered) panel.browsePlayingLink = panel.browseOffer ? panel.browseOffer.link : "";
    return offered;
  }
  function dropStopped(panel) {
    const o = panel.browseOffer;
    const link2 = panel.browsePlayingLink;
    panel.browsePlayingLink = "";
    if (!o || !link2 || o.link !== link2) return;
    if (!(panel.browsePageOffers && panel.browsePage && offerPage(panel, panel.browsePage))) setBrowseOffer(panel, null);
  }
  function offerPage(panel, msg) {
    const media = window.MediaSources ? MediaSources.detect(String(msg.url || "")) : null;
    if (media && media.type === "radio" && media.site === "internetradio") {
      const link2 = `https://www.internet-radio.com/station/${media.id}/`;
      if (panel.browseOffer && panel.browseOffer.link === link2) return true;
      const name = String(msg.title || "").replace(/\s+-\s+Internet Radio\s*$/i, "").trim().slice(0, 120) || panel.tr("Radio station");
      setBrowseOffer(panel, { link: link2, title: name, kind: "station", check: "checking" });
      askRadioCheck(panel, link2);
      return true;
    }
    if (media && (media.type === "soundcloud" || media.type === "audiomack")) {
      const link2 = media.type === "soundcloud" ? `https://soundcloud.com/${media.id}` : `https://audiomack.com/${String(media.id).replace("/", "/song/")}`;
      if (panel.browseOffer && panel.browseOffer.link === link2) return true;
      const title2 = String(msg.title || "").replace(/^Stream\s+/i, "").replace(/\s*\|\s*(Listen online|Audiomack|SoundCloud).*$/i, "").replace(/:\s*Listen on Audiomack.*$/i, "").trim().slice(0, 120) || panel.tr("Song");
      setBrowseOffer(panel, { link: link2, title: title2, kind: "song" });
      return true;
    }
    const found = media ? pageOffer(panel, media, msg) : null;
    if (found) {
      const old = panel.browseOffer;
      if (old && old.link === found.link) {
        if (old.title !== found.title) setBrowseOffer(panel, Object.assign({}, old, { title: found.title }));
        return true;
      }
      setBrowseOffer(panel, found);
      if (found.kind === "station") askRadioCheck(panel, found.link);
      return true;
    }
    if (!media || media.type !== "tubi") return false;
    const title = String(msg.title || "").replace(/^Watch\s+/i, "").replace(/\s*\|\s*Tubi.*$/i, "").replace(/\s+[-–]\s+Stream(ing)? Free.*$/i, "").replace(/\s+Streaming Online$/i, "").replace(/\s*\(\d{4}\)\s*$/, "").trim().slice(0, 120) || panel.tr(media.kind === "series" ? "Tubi series" : "Tubi video");
    const path = media.kind === "series" ? "series" : media.kind === "episode" ? "tv-shows" : "movies";
    const season = media.kind === "series" && Number.isInteger(media.season) ? media.season : null;
    setBrowseOffer(panel, {
      link: `https://tubitv.com/${path}/${media.id}${season != null ? `/season-${season}` : ""}`,
      title: season != null && !/season\s*\d/i.test(title) ? `${title}, ${panel.tr("Season {n}", { n: season })}` : title,
      kind: media.kind === "series" ? "series" : "video"
    });
    return true;
  }
  var PAGE_TYPES = ["twitch", "twitchclip", "vimeo", "loc", "nasa", "eso", "bilibili", "beatsaver", "audius", "mixcloud", "hayasaka", "monochrome", "peertube", "owncast", "streamable"];
  var SONG_TYPES = ["beatsaver", "audius", "mixcloud", "hayasaka", "monochrome"];
  var TITLE_EXTRAS = [
    /^\(\d+\)\s+/,
    // YouTube's count of notifications
    /^SomaFM( Player)?\s*[:|-]\s*/i,
    /\s+-\s+Song Download.*$/i,
    // JioSaavn
    /\s+:\s+Free Download.*$/i,
    // the Internet Archive
    /_(哔哩哔哩.*|Bilibili)$/i,
    /\s+on Vimeo$/i,
    /\s*[-–|•·@]\s*(YouTube|Twitch|Vimeo|Library of Congress|NASA\+?|ESO|ESA\/Hubble|BeatSaver(\.com)?|Audius|Mixcloud|JioSaavn|radio-browser\.info|SomaFM|Rcast(\.net)?|OndaCast)\s*$/i
  ];
  var ONLY_A_SITE = /^(YouTube|Twitch|Vimeo|NASA\+?|ESO|BeatSaver(\.com)?|Audius\b.*|Mixcloud|JioSaavn|radio-browser\.info|SomaFM|Rcast(\.net)?|OndaCast|Internet Archive.*|Just a moment\.*)$/i;
  function pageTitle(panel, title, fallback) {
    let t = String(title || "").trim();
    for (const extra of TITLE_EXTRAS) t = t.replace(extra, "").trim();
    return ONLY_A_SITE.test(t) ? panel.tr(fallback) : t.slice(0, 120) || panel.tr(fallback);
  }
  function pageOffer(panel, media, msg) {
    const u = MediaSources.parseUrl(String(msg.url || ""));
    if (!u) return null;
    const page = u.origin + u.pathname;
    if (media.type === "youtube") {
      const id = MediaSources.youtubeId(u.href);
      if (!id) return null;
      const link2 = `https://www.youtube.com/${/^\/shorts\//.test(u.pathname) ? "shorts/" : "watch?v="}${id}`;
      return { link: link2, title: pageTitle(panel, msg.title, "Video"), kind: "link" };
    }
    if (media.type === "radio" && media.site) {
      return { link: page, title: pageTitle(panel, msg.title, "Radio station"), kind: "station", check: "checking" };
    }
    if (media.type === "archive" && media.id && u.hostname.replace(/^www\./, "") === "archive.org") {
      const title = pageTitle(panel, msg.title, "Video");
      if (media.file) {
        const path = String(media.file).split("/").map(encodeURIComponent).join("/");
        return { link: `https://archive.org/download/${media.id}/${path}`, title, kind: "link" };
      }
      const link2 = `https://archive.org/details/${media.id}`;
      if (msg.media === "audio" || msg.media === "etree") return { link: link2, title, kind: "album" };
      return !msg.media || msg.media === "movies" ? { link: link2, title, kind: "link" } : null;
    }
    if (!PAGE_TYPES.includes(media.type)) return null;
    if (media.type === "bilibili" && panel.core.allowMature !== true) return null;
    const song = SONG_TYPES.includes(media.type);
    if (media.type === "vimeo" && media.hash && !u.pathname.split("/").includes(media.hash)) {
      return { link: `https://vimeo.com/${media.id}/${media.hash}`, title: pageTitle(panel, msg.title, "Video"), kind: "link" };
    }
    if (media.type === "peertube") {
      return { link: page, title: pageTitle(panel, String(msg.title || "").replace(/\s+-\s+(?:(?!\s-\s).)+$/, ""), "Video"), kind: "link" };
    }
    if (media.type === "owncast") {
      return { link: `${page}#owncast`, title: pageTitle(panel, msg.title, "Live stream"), kind: "link" };
    }
    if (media.type === "bilibili") {
      const part = Number(media.part) > 1 ? `?p=${media.part}` : "";
      return { link: `https://www.bilibili.com/video/${media.id}/${part}`, title: pageTitle(panel, msg.title, "Video"), kind: "link" };
    }
    return { link: page, title: pageTitle(panel, msg.title, song ? "Song" : "Video"), kind: song ? "song" : "link" };
  }
  function askRadioCheck(panel, link2) {
    if (panel.radioCheckTimer) clearTimeout(panel.radioCheckTimer);
    send(panel, Commands.RADIO_CHECK, { link: link2 });
    panel.radioCheckTimer = setTimeout(() => {
      const o = panel.browseOffer;
      if (panel.destroyed || !o || o.link !== link2 || o.check !== "checking") return;
      askRadioCheck(panel, link2);
    }, RADIO_CHECK_RETRY_MS);
  }
  function setBrowseOffer(panel, offer) {
    if (offer && !offer.token) offer.token = Math.random().toString(36).slice(2, 12);
    panel.browseOffer = offer;
    panel.browseOfferHost = isHost(panel);
    if (panel.siteBrowser) {
      const bad = !!offer && offer.check === "bad";
      const ready2 = !!offer && !bad && offer.check !== "checking";
      const many = !!offer && (offer.kind === "series" || offer.kind === "album");
      let question = panel.karaoke ? 'Sing "{title}"?' : 'Add "{title}" to the playlist?';
      if (offer && offer.kind === "series") question = 'Add episodes of "{title}" to the playlist?';
      if (offer && offer.kind === "album") question = 'Pick songs from "{title}"?';
      const note = !offer || offer.kind !== "station" ? "" : bad ? offer.error || panel.tr("That station can't play here.") : offer.check === "ok" ? panel.tr("The website can't play this station itself, but the Fire Player can: add it with the bar above.") : panel.tr("The website can't play this station itself. Checking whether the Fire Player can...");
      panel.siteBrowser.offer(
        offer ? {
          text: bad ? panel.tr(`"{title}" can't play here.`, { title: offer.title }) : panel.tr(question, { title: offer.title }),
          now: ready2 && !many && isHost(panel) && !panel.karaoke ? panel.tr("Play Now") : "",
          add: !ready2 || many ? "" : panel.tr(panel.karaoke ? "Pick This Song" : "Add to Playlist"),
          extra: offer.kind === "series" ? panel.tr("Pick Episodes") : many ? panel.tr("Pick Songs") : "",
          note,
          what: offer.kind,
          link: offer.link,
          token: offer.token || ""
        } : null
      );
    }
    panel.renderSoon();
  }
  async function addBrowseOffer(panel, now) {
    const o = panel.browseOffer;
    if (!o) return;
    if (o.kind === "series") {
      showEpisodes(panel, o.link);
      return;
    }
    if (panel.karaoke || o.kind === "album") {
      closeBrowse(panel);
      setSearchText(panel, o.link);
      doSearch(panel, o.kind === "album");
      return;
    }
    if (o.check === "bad") {
      panel.setStatus(o.error || "That station can't play here.");
      return;
    }
    if (o.check === "checking") {
      panel.setStatus("The website can't play this station itself. Checking whether the Fire Player can...");
      return;
    }
    if (now && !isHost(panel)) {
      panel.setStatus("Only the host can play something now.");
      return;
    }
    if (!now && !canAdd(panel) && !addWaits(panel)) {
      panel.setStatus("The player is locked: only the host can add videos.");
      return;
    }
    if (!panel.core.connected()) {
      panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
      return;
    }
    let what = o.link;
    const browser = panel.siteBrowser;
    const n = panel.browseActionN = (panel.browseActionN || 0) + 1;
    const ours = () => n === panel.browseActionN && !!browser && panel.siteBrowser === browser && (!panel.browseOffer || panel.browseOffer === o);
    if (o.kind === "video" && window.isBanter && typeof panel.core.tubiResolver === "function") {
      setBrowseOffer(panel, null);
      panel.setStatus(panel.tr('Looking up "{title}"...', { title: o.title }), 0);
      try {
        const tubi = await panel.core.tubiResolver();
        const found = tubi ? await tubi.stream(o.link) : null;
        if (found && found.ok) {
          what = { title: found.title || o.title, link: o.link, duration: found.duration, thumbnail: found.thumbnail, mature: found.mature };
        }
      } catch (e) {
      }
      if (panel.destroyed) return;
      if (n !== panel.browseActionN) return;
    }
    if (!send(panel, now ? Commands.ADD_AND_PLAY : Commands.ADD_TO_PLAYLIST, what)) {
      if (!panel.browseOffer && ours()) setBrowseOffer(panel, o);
      panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
      return;
    }
    if (ours()) closeBrowse(panel);
    if (now) panel.setStatus(panel.tr('Playing "{title}"', { title: o.title }));
    else {
      panel.setStatus(
        addWaits(panel) ? panel.tr('Asking the host to add "{title}"...', { title: o.title }) : panel.tr('Adding "{title}"...', { title: o.title })
      );
    }
  }
  function showEpisodes(panel, link2) {
    if (!link2) return;
    if (panel.browseOffer && panel.browseOffer.link === link2) closeBrowse(panel);
    browseList(panel, link2);
    panel.setStatus("The episodes are in Lists: add the ones you want, or + All.", 6e3);
  }

  // src/playlist-panel/browse-window.ts
  var BROWSE_OPENED = {
    tubi: "Tubi is open beside the panel. Open a movie or a series there to add it.",
    internetradio: "internet-radio.com is open beside the panel. Press Play on a station there, or open a station's page, to add it.",
    shoutcast: "Shoutcast is open beside the panel. Press Play on a station there to add it.",
    soundcloud: "SoundCloud is open beside the panel. Press a song's name there to open it, then pick it. Most official uploads there are cut short or copy-protected, so pick another.",
    audiomack: "Audiomack is open beside the panel. Press a song's name there to open it, then pick it."
  };
  function openedText(panel, site) {
    return BROWSE_OPENED[site] || panel.tr("{site} is open beside the panel. Open something there to add it.", { site: SITE_NAMES[site] || SEARCH_SOURCES[site].label });
  }
  var SITE_NAMES = { hayasaka: "JioSaavn", monochrome: "Monochrome", amhook: "am-hook", fantastic: "Fantastic" };
  function canBrowse(panel) {
    return typeof BS !== "undefined" && (typeof BS.Browser === "function" || typeof BS.BanterBrowser === "function");
  }
  async function toggleBrowse(panel) {
    if (panel.siteBrowser || panel.browseOpening) {
      closeBrowse(panel);
      return;
    }
    const site = panel.searchSource;
    if (!BROWSE_SITES.includes(site)) {
      panel.setStatus("That one has no site to browse. Pick another.");
      return;
    }
    await openBrowse(panel, site);
  }
  async function openBrowse(panel, site, query) {
    if (!canBrowse(panel)) {
      panel.setStatus("This app can't open a browser window here.");
      return;
    }
    panel.sourceGridOpen = false;
    if (panel.siteBrowser) {
      setBrowseOffer(panel, null);
      panel.siteBrowser.open(site, query).catch(() => {
      });
      panel.setStatus(openedText(panel, site), 8e3);
      return;
    }
    if (typeof FireSiteBrowser === "undefined") {
      panel.setStatus("Opening the browser...", 0);
      const token = panel.browseOpening = {};
      panel.render();
      try {
        await withTimeout(panel.core.setupScript(null, "site-browser"), 2e4, "Loading the browser");
      } catch (e) {
        const msg = e instanceof Error ? e.message : e;
        console.warn("[PlaylistPanel]", msg);
      }
      if (panel.browseOpening !== token) return;
      panel.browseOpening = false;
      if (panel.destroyed) return;
      panel.render();
      if (typeof FireSiteBrowser === "undefined") {
        panel.setStatus("Couldn't open the browser.");
        return;
      }
    }
    const browser = panel.siteBrowser = new FireSiteBrowser(panel.core, {
      parent: panel.mover,
      position: browsePosition(panel, browsePlace()),
      onMessage: (msg) => onBrowseMessage(panel, msg),
      // The site's own sound plays at the volume this viewer hears the Fire Player at.
      getVolume: () => typeof panel.core.heardVolume === "function" ? panel.core.heardVolume() : 100
    });
    try {
      await browser.open(site, query);
    } catch (e) {
      const ours = panel.siteBrowser === browser;
      if (ours) panel.siteBrowser = null;
      try {
        browser.destroy();
      } catch (err) {
      }
      if (!ours) return;
      panel.setStatus("Couldn't open the browser.");
      panel.render();
      return;
    }
    if (panel.siteBrowser !== browser || panel.destroyed) return;
    panel.setStatus(openedText(panel, site), 8e3);
    panel.render();
  }
  function browsePlace() {
    return loadSetting("fvpBrowsePlace", BROWSE_PLACES, "right");
  }
  function browsePosition(panel, place2) {
    const beside = (panel.panelWidthM || 0) / 2 + 0.06 + FireSiteBrowser.width() / 2;
    const drop = panel.handleDrop || 0;
    if (place2 === "left") return new BS.Vector3(-beside, drop, 0);
    if (place2 === "front") return new BS.Vector3(0, drop - FireSiteBrowser.height() / 2 - 0.1, -0.45);
    return new BS.Vector3(beside, drop, 0);
  }
  function moveBrowse(panel) {
    const browser = panel.siteBrowser;
    if (!browser) return;
    const place2 = BROWSE_PLACES[(BROWSE_PLACES.indexOf(browsePlace()) + 1) % BROWSE_PLACES.length];
    saveSetting("fvpBrowsePlace", place2);
    browser.moveTo(browsePosition(panel, place2));
    const messages = {
      right: "The browser is on the right of the panel.",
      left: "The browser is on the left of the panel.",
      front: "The browser is in front of the panel."
    };
    panel.setStatus(messages[place2], 4e3);
  }
  function closeBrowse(panel) {
    panel.browseOpening = false;
    const browser = panel.siteBrowser;
    panel.siteBrowser = null;
    panel.browseOffer = null;
    panel.browsePlaying = null;
    panel.browsePlayingLink = "";
    panel.browsePage = null;
    panel.browsePageOffers = false;
    if (browser) {
      try {
        browser.destroy();
      } catch (e) {
        console.warn("[PlaylistPanel] Could not close the browser window:", e);
      }
      console.log("[PlaylistPanel] Closed the browser window.");
    }
    panel.renderSoon();
  }

  // src/playlist-panel/language.ts
  function translate(panel, text, vars) {
    if (panel.i18n) return panel.i18n.tr(text, vars);
    return vars ? String(text).replace(/\{(\w+)\}/g, (m, k) => vars[k] != null ? String(vars[k]) : m) : text;
  }
  function trText(panel, text) {
    if (!panel.i18n || panel.i18n.lang === "en" || !text) return text;
    const whole = panel.i18n.lookup(text);
    if (whole) return whole;
    const m = /^([^\p{L}\p{N}]+?\s)([\s\S]+)$/u.exec(text);
    const rest = m && panel.i18n.lookup(m[2]);
    if (rest) return m[1] + rest;
    const parts = text.split(new RegExp("(?<=[.!?])\\s+"));
    const done = [];
    for (let i = 0; parts.length > 1 && i < parts.length; ) {
      let j = parts.length;
      while (j > i && !panel.i18n.lookup(parts.slice(i, j).join(" "))) j--;
      if (j === i) return text;
      const hit = panel.i18n.lookup(parts.slice(i, j).join(" "));
      if (hit) done.push(hit);
      i = j;
    }
    return done.length ? done.join(" ") : text;
  }
  async function setLanguage(panel, code) {
    if (!panel.i18n) return;
    let applied;
    const request = panel.i18n.request + 1;
    try {
      applied = await withTimeout(panel.i18n.use(code), 8e3, "Loading the panel language");
    } catch (e) {
      if (panel.i18n.request !== request) return;
      panel.i18n.cancel();
      console.warn(`[PlaylistPanel] Could not load the language ${code}:`, e);
      if (panel.languageDropdown) {
        const c = panel.cache.get(panel.languageDropdown);
        if (c) delete c.value;
        setDropdownValue(panel, panel.languageDropdown, panel.i18n.lang);
      }
      return;
    }
    if (!applied) return;
    for (const el of panel.textEls) {
      if (el.fvpRawText != null) {
        const raw = el.fvpRawText;
        el.fvpRawText = null;
        panel.setText(el, raw, el.fvpLiteral);
      }
    }
    if (panel.kitTabs) panel.kitTabsChoices = null;
    for (const f of panel.kitFields || []) {
      try {
        f.placeholder = panel.tr(f.fvpPlaceholder || "");
      } catch (e) {
      }
    }
    fillLookChoices(panel);
    panel.render();
  }

  // src/playlist-panel/theme.ts
  function themeColour(panel, token) {
    const a = ACCENTS[panel.accent] || ACCENTS.teal;
    if (token === "accent") return a.colour;
    if (token === "accentText") return panel.theme === "light" ? a.colour : a.bright;
    if (token === "rowCurrent") return a.colour.replace(/^rgb\((.*)\)$/, "rgba($1, 0.38)");
    return (THEMES[panel.theme] || THEMES.dark)[token];
  }
  function themed(panel, el, key, value) {
    const map = THEME_COLOURS[key];
    if (!map || typeof value !== "string") return value;
    if (!el.fvpRaw) el.fvpRaw = {};
    el.fvpRaw[key] = value;
    panel.themedEls.add(el);
    const token = map[value.toLowerCase()];
    if (el.fvpNoTheme) {
      return token === "accentText" ? (ACCENTS[panel.accent] || ACCENTS.teal).bright : token === "accent" ? themeColour(panel, "accent") : value;
    }
    return token ? themeColour(panel, token) : value;
  }
  function applyStyles(panel, el, styles, parent) {
    if (parent && (parent.fvpButton || parent.fvpNoTheme)) el.fvpNoTheme = true;
    const out = {};
    for (const [k, v] of Object.entries(styles || {})) out[k] = themed(panel, el, k, v);
    el.SetStyles(out);
  }
  function applyTheme(panel) {
    for (const el of panel.themedEls) {
      for (const [k, v] of Object.entries(el.fvpRaw || {})) panel.setStyle(el, k, v);
    }
    for (const el of panel.kitButtons) kitVariant(panel, el, el.fvpVariant || "outline");
    applyTabsLook(panel);
    if (panel.themeRoot) {
      for (const a of Object.values(ACCENTS)) {
        if (a.kit && panel.themeRoot.RemoveClass) panel.themeRoot.RemoveClass(a.kit);
      }
      const kitClass = (ACCENTS[panel.accent] || ACCENTS.teal).kit;
      if (kitClass && panel.themeRoot.AddClass) panel.themeRoot.AddClass(kitClass);
    }
    panel.render();
  }
  function applyTabsLook(panel) {
    if (!panel.kitTabs) return;
    const light = panel.theme === "light";
    panel.kitTabs.SetStyles({
      backgroundColor: light ? "rgb(42, 42, 48)" : "rgba(0, 0, 0, 0)",
      borderRadius: light ? "12px" : "0px",
      paddingLeft: light ? "6px" : "0px",
      paddingRight: light ? "6px" : "0px"
    });
  }
  function setTheme(panel, theme) {
    if (!(theme in THEMES) || theme === panel.theme) return;
    panel.theme = theme;
    saveSetting("fvpPanelTheme", theme);
    applyTheme(panel);
  }
  function setAccent(panel, accent) {
    if (!(accent in ACCENTS) || accent === panel.accent) return;
    panel.accent = accent;
    saveSetting("fvpPanelAccent", accent);
    applyTheme(panel);
    if (typeof panel.core.updateHandVolume === "function") panel.core.updateHandVolume();
  }

  // src/playlist-panel/tips.ts
  var TIP_WAIT_MS = 400;
  var TIP_WIDTH = 420;
  var EDGE = 3;
  var ROOM_ABOVE = 110;
  var BELOW = 62;
  var TIPS = {
    // The header
    host: "See who controls the player, or take over",
    back: "Back to the main page",
    info: "How to use the player",
    more: "Settings and host controls",
    close: "Close this panel",
    // What plays now
    previous: "Previous video, for everyone",
    next: "Next video, for everyone",
    restart: "Start the song again, for everyone",
    stop: "Stop the song, for everyone",
    play: "Play, for everyone",
    pause: "Pause, for everyone",
    backAll: "Skip back, for everyone",
    forwardAll: "Skip forward, for everyone",
    backMe: "Skip back, on your screen only",
    forwardMe: "Skip forward, on your screen only",
    reload: "Reload the video, for you only, if it froze",
    repeat: "Repeat this video until you turn it off",
    repeatOff: "Turn repeat off",
    goLive: "Take everyone to the live point",
    volumeDown: "Turn your volume down",
    volumeUp: "Turn your volume up",
    mute: "Mute, for you only",
    unmute: "Unmute, for you only",
    // The bars that show when needed
    replace: "Play the other video instead, for everyone",
    replaceNo: "Keep the video as it is",
    updateNow: "Load the new version now",
    updateLater: "Not now. You get the new version the next time you join.",
    sing: "Join the singer queue with this song",
    previewStop: "Stop the preview",
    sooner: "Show the words sooner",
    later: "Show the words later",
    otherLyrics: "Try other lyrics found for this song",
    pickLyrics: "See all the lyrics found, and pick one",
    resetLyrics: "Undo your changes to the lyrics",
    useLyrics: "Use these lyrics",
    listReplace: "Play this list instead of the playlist, for everyone",
    listAppend: "Add all of it to the end of the playlist",
    listShare: "Save it in Lists, for everyone in this room",
    listSave: "Save it in Lists, just for you",
    listVideo: "Add only the video from the link",
    listCancel: "Do nothing with this playlist",
    episodes: "See its episodes, to pick from",
    songs: "See its songs, to pick from",
    hide: "Hide this",
    // Search
    source: "Pick which site to search",
    sourceTile: "Pick this site",
    browse: "Open the picked site beside the panel",
    browseClose: "Close the browser window",
    browseMove: "Move the browser window around the panel",
    search: "Search the picked site",
    phone: "Send a link from your phone, without typing here",
    phoneDone: "Hide the code",
    phoneLink: "Open this page in your browser",
    speak: "Say what to search for",
    word: "Add this to your search",
    again: "Search for this",
    clearRecent: "Forget your recent searches",
    clearResults: "Clear the search results",
    openSearch: "Open Search",
    // The list
    now: "Go to the playing video in the list",
    firstPage: "First page",
    prevPage: "Previous page",
    nextPage: "Next page",
    lastPage: "Last page",
    find: "Find a video in the playlist",
    findClose: "Close Find and show the whole playlist",
    loadDefault: "Load this world's default playlist",
    rowPlay: "Play this now, for everyone",
    rowNext: "Play this next",
    rowAdd: "Add to the end of the playlist",
    rowAsk: "Ask the host to add this",
    voteUp: "Vote this up",
    voteDown: "Vote this down",
    up: "Move up the list",
    down: "Move down the list",
    remove: "Remove from the playlist",
    approve: "Approve this",
    reject: "Turn this down",
    takeBack: "Take back your video",
    startSong: "Start this song",
    leave: "Leave the singer queue",
    removeSinger: "Remove from the singer queue",
    preview: "Play it on your screen only, to check it first",
    listOpen: "See what is in this list",
    listClose: "Hide what is in this list",
    listRetry: "Try loading this list again",
    listRemoveAll: "Remove this list, for everyone",
    listRemove: "Remove this list from your Lists",
    // Info
    guide: "Open the setup guide in your browser",
    donate: "Support the person who makes this player",
    logRefresh: "Show the newest lines",
    logShare: "Get an address for this log, to send to whoever is helping you",
    logOpen: "Open the shared log in your browser",
    // Settings
    takeOver: "Become the host, who runs the player",
    adminTakeOver: "Become the host, for space admins",
    control: "Choose who controls the player",
    seek: "Take everyone to this time",
    seekBack: "Take everyone back 30 seconds",
    seekForward: "Take everyone forward 30 seconds",
    clear: "Remove every video from the playlist",
    shuffle: "Mix up the order of the playlist",
    savePlaylist: "Keep a copy in Lists for a while, for this room",
    refreshList: "Get the playlist from the server again",
    hand: "Move your hand controls, or turn them off",
    addLink: "Add this link to the playlist",
    modeSwitch: "Switch everyone to the other mode",
    modeDefault: "Go back to the mode this world starts in"
  };
  function tip(panel, el, text) {
    if (typeof el.OnMouseEnter !== "function" || typeof el.OnMouseLeave !== "function") return el;
    const say = typeof text === "function" ? text : () => text;
    el.OnMouseEnter((e) => {
      hideTip(panel);
      if (!e || !Number.isFinite(e.screenX) || !Number.isFinite(e.screenY)) return;
      panel.tipFor = { el, say };
      panel.tipTimer = setTimeout(() => {
        panel.tipTimer = null;
        showTip(panel, e).catch((err) => console.warn("[PlaylistPanel] Could not show a tip:", err));
      }, TIP_WAIT_MS);
    });
    el.OnMouseLeave(() => {
      if (panel.tipFor && panel.tipFor.el === el) hideTip(panel);
    });
    return el;
  }
  function tipText(panel) {
    if (!panel.tipFor) return "";
    const c = panel.cache.get(panel.tipFor.el);
    return c && c.display === "none" ? "" : panel.tipFor.say();
  }
  async function showTip(panel, e) {
    const text = tipText(panel);
    if (!text || panel.destroyed || !panel.visible || !panel.themeRoot) return;
    if (!panel.tipEl) {
      panel.tipEl = await label(panel, panel.themeRoot, "", {
        display: "none",
        position: "absolute",
        maxWidth: `${TIP_WIDTH}px`,
        fontSize: "20px",
        whiteSpace: "normal",
        color: "rgb(245, 245, 250)",
        backgroundColor: "rgb(16, 17, 22)",
        borderWidth: "2px",
        borderColor: "rgb(120, 124, 138)",
        borderRadius: "10px",
        paddingLeft: "12px",
        paddingRight: "12px",
        paddingTop: "6px",
        paddingBottom: "6px"
      });
    }
    if (!panel.tipFor) return;
    panel.setText(panel.tipEl, text);
    const x = e.screenX || 0;
    const top = (e.screenY || 0) - (e.clientY || 0);
    const right = x > panel.W / 2;
    const under = top < ROOM_ABOVE;
    panel.tipEl.SetStyles({
      left: right ? "auto" : `${Math.round(Math.max(6, x - (e.clientX || 0) - EDGE))}px`,
      right: right ? `${Math.round(Math.max(6, panel.W - EDGE - x - 30))}px` : "auto",
      top: under ? `${Math.round(top + BELOW - EDGE)}px` : "auto",
      bottom: under ? "auto" : `${Math.round(panel.H - EDGE - top + 6)}px`
    });
    panel.display(panel.tipEl, true);
  }
  function hideTip(panel) {
    if (panel.tipTimer) clearTimeout(panel.tipTimer);
    panel.tipTimer = null;
    panel.tipFor = null;
    if (panel.tipEl) panel.display(panel.tipEl, false);
  }
  function renderTip(panel) {
    if (!panel.tipFor || panel.tipTimer || !panel.tipEl) return;
    const text = tipText(panel);
    if (text) panel.setText(panel.tipEl, text);
    else hideTip(panel);
  }

  // src/playlist-panel/kit.ts
  function kitIconUrl(panel, name) {
    return `${panel.core.assetUrl(`kit-icons/${name}.png`)}?fvp=${THUMB_VISIT}`;
  }
  function kitVariant(panel, el, variant) {
    el.fvpVariant = variant;
    if (panel.theme === "light" && !el.fvpOnDark && (variant === "ghost" || variant === "outline")) variant = "secondary";
    if (changed(panel, el, "variant", variant)) el.variant = variant;
    const a = ACCENTS[panel.accent] || ACCENTS.teal;
    let bg = null;
    if (variant === "primary" && a.own) bg = a.colour;
    else if (el.fvpOwnBg) bg = variant === "primary" ? a.colour : KIT_BUTTON_COLOURS[variant] || KIT_BUTTON_COLOURS.secondary;
    if (bg && bg !== el.fvpOwnBg) {
      el.fvpOwnBg = bg;
      el.SetStyles({ backgroundColor: bg });
    }
  }
  function kitText(panel, el, rawText) {
    const text = rawText == null ? "" : String(rawText);
    el.fvpRawText = text;
    panel.textEls.add(el);
    let icon = "";
    let rest = text;
    let trailing = false;
    const named = /^@([a-z:-]+)(?:\s([\s\S]*))?$/.exec(text);
    if (named) {
      icon = named[1];
      rest = named[2] || "";
    } else {
      for (const [sym, name] of KIT_SYMBOLS) {
        if (text.startsWith(sym) && (text.length === sym.length || text[sym.length] === " ")) {
          icon = name;
          rest = text.slice(sym.length).trim();
          break;
        }
        if (text.length > sym.length + 1 && text.endsWith(` ${sym}`)) {
          icon = name;
          rest = text.slice(0, -sym.length).trim();
          trailing = true;
          break;
        }
      }
    }
    if (!el.fvpLiteral) rest = trText(panel, rest);
    if (!el.fvpRound && changed(panel, el, "text", rest)) el.text = rest;
    const own = icon.startsWith("fvp:");
    const mine = own || !!(icon && el.fvpIconSize);
    const kitIcon = mine ? "" : icon;
    if (changed(panel, el, "icon", kitIcon)) el.icon = kitIcon;
    if (!el.fvpRound && kitIcon && changed(panel, el, "iconPosition", trailing ? "trailing" : "leading")) {
      el.iconPosition = trailing ? "trailing" : "leading";
    }
    if (mine && !el.fvpImg && panel.ui) {
      el.fvpImg = panel.ui.CreateKitIcon(el);
      el.fvpImg.size = el.fvpIconSize || "md";
      el.fvpImg.SetStyles({ flexShrink: 0 });
    }
    if (el.fvpImg) {
      const url = own ? kitIconUrl(panel, icon.slice(4)) : "";
      if (changed(panel, el.fvpImg, "image", url) && (url || el.fvpImgHad)) {
        el.fvpImg.image = url;
        el.fvpImgHad = !!url;
      }
      const glyph = mine && !own ? icon : "";
      if (changed(panel, el.fvpImg, "icon", glyph)) el.fvpImg.icon = glyph;
      panel.display(el.fvpImg, mine);
      const before = !!(mine && rest && !trailing);
      const dir = before ? "row-reverse" : "row";
      if (!el.fvpRound && changed(panel, el, "flexDirection", dir)) el.SetStyles({ flexDirection: dir });
      panel.setStyle(el.fvpImg, "marginLeft", mine && rest && trailing ? "6px" : "0px");
      panel.setStyle(el.fvpImg, "marginRight", before ? "6px" : "0px");
    }
  }
  function kitButton(panel, parent, text, onClick, styles, round) {
    const s = styles || {};
    const ui = panel.ui;
    const el = round ? ui.CreateKitIconButton(parent) : ui.CreateKitButton(parent);
    el.fvpKit = true;
    el.fvpRound = !!round;
    el.fvpOnDark = !!(parent && (parent.fvpNoTheme || parent.fvpKitRow));
    el.size = s.kitSize || "lg";
    el.fvpIconSize = s.kitIconSize || null;
    const layout = { flexShrink: 0, marginLeft: "4px", marginRight: "4px", marginTop: "3px", marginBottom: "3px" };
    for (const k of KIT_LAYOUT_KEYS) {
      if (k in s) {
        const val = s[k];
        if (typeof val !== "boolean") layout[k] = val;
      }
    }
    el.SetStyles(layout);
    panel.kitButtons.add(el);
    kitVariant(panel, el, s.kitVariant || KIT_VARIANTS[String(s.backgroundColor || "").toLowerCase()] || "outline");
    kitText(panel, el, text);
    bindClick(panel, el, onClick);
    return el;
  }
  function kitStyle(panel, el, key, value) {
    if (key === "backgroundColor") {
      kitVariant(panel, el, KIT_VARIANTS[String(value).toLowerCase()] || "outline");
      return;
    }
    if (!KIT_LAYOUT_KEYS.includes(key)) return;
    if (changed(panel, el, key, value)) el.SetStyles({ [key]: value });
  }
  async function kitIcons(panel, parent, text) {
    const ui = panel.ui;
    for (const part of String(text).split(" ")) {
      let name = part.startsWith("@") ? part.slice(1) : null;
      if (!name) {
        const hit = KIT_SYMBOLS.find(([sym]) => sym === part);
        name = hit ? hit[1] : null;
      }
      if (!name) {
        await label(panel, parent, part, { fontSize: "22px", marginLeft: "3px", marginRight: "3px" });
        continue;
      }
      const ic = ui.CreateKitIcon(parent);
      ic.size = "md";
      if (name.startsWith("fvp:")) ic.image = kitIconUrl(panel, name.slice(4));
      else ic.icon = name;
      ic.SetStyles({ marginLeft: "3px", marginRight: "3px", flexShrink: 0 });
    }
  }
  async function kitScrollColumn(panel, parent, styles) {
    const scroller = panel.ui.CreateKitScrollView(parent);
    scroller.SetStyles(Object.assign({ flexGrow: 1, flexShrink: 1, flexBasis: "0px", minHeight: "0px" }, styles || {}));
    const col = await div(panel, scroller, { display: "flex", flexDirection: "column", flexShrink: 0, paddingRight: "8px" });
    return { scroller, col };
  }
  function kitDropdown(panel, parent, choices, onPick, styles) {
    const dd = panel.ui.CreateKitDropdown(parent);
    dd.size = "lg";
    dd.SetStyles(Object.assign({ flexShrink: 0 }, styles || {}));
    dd.fvpChoices = choices;
    setDropdownChoices(panel, dd, choices);
    dd.OnChange((e) => {
      if (!e || e.value == null || panel.core.blocked) return;
      const pick = (dd.fvpShown || []).find((c) => c[1] === String(e.value));
      if (pick) onPick(pick[0]);
    });
    return dd;
  }
  function setDropdownChoices(panel, dd, choices) {
    dd.fvpChoices = choices;
    const seen = /* @__PURE__ */ new Set();
    dd.fvpShown = choices.map(([key, text, keep]) => {
      const t = keep ? text : panel.tr(text);
      let labelText = t;
      let i = 2;
      if (seen.has(labelText)) labelText = `${t} (${key || i++})`;
      while (seen.has(labelText)) labelText = `${t} (${i++})`;
      seen.add(labelText);
      return [key, labelText];
    });
    const list = dd.fvpShown.map((c) => c[1].replace(/;/g, "\\;")).join(";");
    if (changed(panel, dd, "choices", list)) dd.choices = list;
  }
  function setDropdownValue(panel, dd, key) {
    if (!dd) return;
    const c = (dd.fvpShown || []).find((x) => x[0] === key);
    const v = c ? c[1] : "";
    if (changed(panel, dd, "value", v)) dd.value = v;
  }
  function fillLookChoices(panel) {
    if (panel.themeDropdown) setDropdownChoices(panel, panel.themeDropdown, [["dark", "Dark"], ["light", "Light"]]);
    if (panel.accentDropdown) {
      setDropdownChoices(panel, panel.accentDropdown, Object.entries(ACCENTS).map(([k, a]) => [k, a.name]));
    }
  }
  function bindClick(panel, el, onClick) {
    let last = 0;
    if (el.OnClick) {
      el.OnClick(() => {
        const now = Date.now();
        if (now - last < 350) return;
        last = now;
        hideTip(panel);
        if (panel.core.blocked) return;
        try {
          onClick();
        } catch (e) {
          console.error("[PlaylistPanel] click handler failed:", e);
        }
      });
    }
  }
  function kitSurface(panel, parent, styles) {
    const box = panel.ui.CreateKitSurface(parent);
    box.variant = "card";
    box.padding = "s4";
    box.fvpNoTheme = true;
    box.SetStyles(Object.assign({ flexShrink: 0, marginBottom: "10px" }, styles || {}));
    return box;
  }
  function kitHeading(panel, parent, text, eyebrow) {
    const h = panel.ui.CreateKitSectionHeader(parent);
    h.fvpTextProp = "title";
    h.SetStyles({ flexShrink: 0, marginBottom: "4px" });
    if (eyebrow) h.eyebrow = panel.tr(eyebrow).toLocaleUpperCase();
    panel.setText(h, text);
    return h;
  }
  function kitOption(panel, parent, labelText, description) {
    const r = panel.ui.CreateKitOptionRow(parent);
    r.fvpTextProp = "label";
    r.fvpNoTheme = true;
    r.SetStyles({ flexShrink: 0 });
    panel.setText(r, labelText);
    if (description) {
      const d = { fvpTextProp: "description", fvpProxy: r };
      r.fvpDesc = d;
      panel.setText(d, description);
    }
    return r;
  }
  function kitToggle(panel, parent, onChange) {
    const t = panel.ui.CreateKitToggle(parent);
    t.fvpToggle = true;
    t.OnChange((e) => {
      if (!e || e.value == null || panel.core.blocked) return;
      const v = e.value === true || String(e.value).toLowerCase() === "true";
      const c = panel.cache.get(t);
      if (c) c.checked = v;
      onChange(v);
    });
    return t;
  }
  function kitSlider(panel, parent, onChange) {
    if (!panel.ui || typeof panel.ui.CreateKitSlider !== "function") return null;
    let slider;
    try {
      slider = panel.ui.CreateKitSlider(parent);
      slider.minValue = 0;
      slider.maxValue = 100;
      slider.step = 1;
      slider.showValue = true;
      slider.tone = "accent";
      slider.value = panel.core.params.volume;
      slider.SetStyles({ width: "190px", flexShrink: 0, marginLeft: "6px", marginRight: "6px" });
    } catch (e) {
      console.warn("[Panel] Could not make the volume slider:", e);
      return null;
    }
    panel.cache.set(slider, { value: panel.core.params.volume });
    slider.OnChange((e) => {
      if (!e || e.value == null || panel.core.blocked) return;
      const v = Math.round(Number(e.value));
      if (!Number.isFinite(v)) return;
      changed(panel, slider, "value", v);
      onChange(v);
    });
    return slider;
  }
  function kitChip(panel, parent, text, onClick, variant, icon) {
    const chip = panel.ui.CreateKitChip(parent);
    chip.variant = variant || "filter";
    if (icon) chip.icon = icon;
    chip.fvpTextProp = "text";
    chip.SetStyles({ flexShrink: 0, marginRight: "6px" });
    panel.setText(chip, text);
    bindClick(panel, chip, onClick);
    return chip;
  }
  async function lockIcon(panel, parent, open2, size) {
    const ic = panel.ui.CreateKitIcon(parent);
    ic.size = size || "md";
    ic.icon = open2 ? "lock-open" : "lock";
    ic.SetStyles({ flexShrink: 0 });
    return ic;
  }
  function kitRowLook(panel, el, value) {
    el.fvpRaw = el.fvpRaw || {};
    el.fvpRaw.backgroundColor = String(value);
    panel.themedEls.add(el);
    const token = THEME_COLOURS.backgroundColor[String(value).toLowerCase()] || "row";
    const light = panel.theme === "light";
    let bg;
    if (token === "rowCurrent") bg = light ? themeColour(panel, "accent") : themeColour(panel, "rowCurrent");
    else if (token === "row" || token === "rowAlt") bg = light ? "rgb(50, 50, 56)" : "rgba(0, 0, 0, 0)";
    else bg = light ? LIGHT_ROW_TINTS[token] || "rgb(50, 50, 56)" : themeColour(panel, token);
    if (changed(panel, el, "backgroundColor", bg)) el.SetStyles({ backgroundColor: bg });
  }

  // src/playlist-panel/elements.ts
  async function ready(el) {
    return el;
  }
  function changed(panel, el, key, value) {
    let c = panel.cache.get(el);
    if (!c) {
      c = {};
      panel.cache.set(el, c);
    }
    if (c[key] === value) return false;
    c[key] = value;
    return true;
  }
  function isProgressBarTarget(el) {
    return "fvpProgress" in el && !!el.fvpProgress;
  }
  function setText(panel, el, rawText, literal) {
    if (!el) return;
    el.fvpLiteral = !!literal;
    if ("fvpKit" in el && el.fvpKit) {
      kitText(panel, el, rawText);
      return;
    }
    if (el.fvpTextProp) {
      const text2 = rawText == null ? "" : String(rawText);
      el.fvpRawText = text2;
      panel.textEls.add(el);
      const t = el.fvpLiteral ? text2 : trText(panel, text2);
      const target = el.fvpProxy || el;
      if (changed(panel, target, el.fvpTextProp, t)) target[el.fvpTextProp] = t;
      return;
    }
    const panelEl = el;
    let text = rawText == null ? "" : String(rawText);
    panelEl.fvpRawText = text;
    panel.textEls.add(panelEl);
    if (!panelEl.fvpLiteral) text = trText(panel, text);
    const m = ICON_START.exec(text);
    if (m || panel.iconParts.has(panelEl)) {
      setIconText(panel, panelEl, m ? ICON_FILES[m[1]] : null, m ? m[2] : text);
      return;
    }
    text = plainSymbols(text);
    if (changed(panel, panelEl, "text", text)) panelEl.text = text;
  }
  function setIconText(panel, el, file, rest) {
    let part = panel.iconParts.get(el);
    if (!part) {
      part = { el };
      panel.iconParts.set(el, part);
      if (changed(panel, el, "text", "")) el.text = "";
      el.SetStyles(Object.assign({ display: "flex", flexDirection: "row", alignItems: "center" }, el.fvpButton ? { justifyContent: "center" } : {}));
      const size = `${Math.round((parseFloat(el.fvpFontSize || "") || 20) * 1.3)}px`;
      const activePart = part;
      part.building = (async () => {
        activePart.img = await div(panel, el, { width: size, height: size, flexShrink: 0 });
        activePart.txt = await label(panel, el, "", {
          fontSize: el.fvpFontSize || "20px",
          color: el.fvpColor || "#ffffff",
          whiteSpace: "nowrap",
          flexShrink: 1,
          overflow: "hidden",
          textOverflow: "ellipsis"
        });
        panel.textEls.delete(activePart.txt);
        activePart.building = null;
        applyIconText(panel, activePart);
      })().catch((e) => console.warn("[PlaylistPanel] Could not make an icon:", e));
    }
    part.file = file;
    part.rest = plainSymbols(rest || "");
    if (!part.building) applyIconText(panel, part);
  }
  function applyIconText(panel, part) {
    if (!part.img || !part.txt) return;
    const tint = ICON_TINTS[String(part.el.fvpColor || "").toLowerCase()] || "";
    const url = part.file ? `url("${panel.core.assetUrl(`icons/${part.file}${tint}.png`)}?fvp=${THUMB_VISIT}")` : "none";
    if (changed(panel, part.img, "backgroundImage", url)) part.img.SetStyles({ backgroundImage: url });
    panel.display(part.img, !!part.file);
    panel.display(part.txt, !!part.rest);
    panel.setStyle(part.txt, "marginLeft", part.file && part.rest ? "8px" : "0px");
    if (changed(panel, part.txt, "text", part.rest)) part.txt.text = part.rest || "";
  }
  function display(panel, el, on) {
    if (!el || isProgressBarTarget(el)) return;
    const v = on ? "flex" : "none";
    if (changed(panel, el, "display", v)) el.SetStyles({ display: v });
  }
  function setStyle(panel, el, key, value) {
    if (!el) return;
    if (isProgressBarTarget(el)) {
      if (key !== "width") return;
      const v = Math.max(0, Math.min(1, (parseFloat(String(value)) || 0) / 100));
      if (changed(panel, el, "value", v)) el.fvpProgress.value = v;
      return;
    }
    const panelEl = el;
    if (panelEl.fvpKit) {
      kitStyle(panel, panelEl, key, value);
      return;
    }
    if (panelEl.fvpKitRow && key === "backgroundColor") {
      kitRowLook(panel, panelEl, value);
      return;
    }
    const resolved = themed(panel, panelEl, key, value);
    if (changed(panel, panelEl, key, resolved)) panelEl.SetStyles({ [key]: resolved });
  }
  function setStatus(panel, text, ms = 4e3) {
    if (!panel.statusLabel) return;
    panel.setText(panel.statusLabel, text);
    if (panel.statusTimer !== null) clearTimeout(panel.statusTimer);
    if (ms) panel.statusTimer = setTimeout(() => panel.setText(panel.statusLabel, ""), ms);
  }
  function sendToggle(panel, toggle2, path, key) {
    if (panel.core.sendMessage({ path })) return;
    setOnOff(panel, toggle2, !!(panel.core.player && panel.core.player[key]));
    panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
  }
  function setOnOff(panel, toggle2, on) {
    if (toggle2 && changed(panel, toggle2, "checked", !!on)) toggle2.checked = !!on;
  }
  async function div(panel, parent, styles) {
    const el = await ready(panel.ui.CreateVisualElement(parent));
    applyStyles(panel, el, Object.assign({ backgroundColor: "rgba(0,0,0,0)" }, styles || {}), parent);
    return el;
  }
  async function label(panel, parent, text, styles) {
    const el = await ready(panel.ui.CreateLabel(void 0, parent));
    applyStyles(panel, el, Object.assign({ color: "#ffffff", fontSize: "20px", backgroundColor: "rgba(0,0,0,0)" }, styles || {}), parent);
    el.fvpFontSize = String(styles && styles.fontSize || "20px");
    el.fvpColor = String(styles && styles.color || "#ffffff");
    panel.setText(el, text);
    return el;
  }
  async function button(panel, parent, text, onClick, styles) {
    if (!(styles && styles.plain)) {
      return kitButton(panel, parent, text, onClick, styles, styles && styles.round);
    }
    const plainStyles = {};
    for (const [k, v] of Object.entries(styles)) {
      if (k !== "plain" && k !== "round" && k !== "kitSize" && k !== "kitIconSize" && k !== "kitVariant" && typeof v !== "boolean") {
        plainStyles[k] = v;
      }
    }
    const el = await ready(panel.ui.CreateButton(parent));
    el.SetStyles(
      Object.assign(
        {
          backgroundColor: "#00838f",
          color: "#ffffff",
          fontSize: "20px",
          flexShrink: 0,
          paddingLeft: "16px",
          paddingRight: "16px",
          paddingTop: "8px",
          paddingBottom: "8px",
          marginLeft: "4px",
          marginRight: "4px",
          marginTop: "4px",
          marginBottom: "4px",
          borderRadius: "10px",
          borderWidth: "0px",
          backgroundImage: "none"
        },
        plainStyles
      )
    );
    el.fvpButton = true;
    el.fvpFontSize = String(plainStyles.fontSize || "20px");
    el.fvpColor = String(plainStyles.color || "#ffffff");
    panel.setText(el, text);
    bindClick(panel, el, onClick);
    return el;
  }
  async function link(panel, parent, text, url, styles) {
    const el = await button(
      panel,
      parent,
      text,
      () => openLink(panel, typeof url === "function" ? url() : url),
      Object.assign(
        {
          backgroundColor: "rgba(0,0,0,0)",
          paddingLeft: "6px",
          paddingRight: "6px",
          paddingTop: "2px",
          paddingBottom: "2px",
          marginLeft: "0px",
          marginRight: "0px",
          marginTop: "0px",
          marginBottom: "0px",
          plain: true
        },
        styles || {}
      )
    );
    if (styles && typeof styles.color === "string") panel.setStyle(el, "color", styles.color);
    return el;
  }
  function openLink(panel, url) {
    if (!url) return;
    if (!panel.core.openPage(url)) {
      panel.core.showToast(`Couldn't open it here. Go to ${url.replace(/^https?:\/\//, "")} in your browser.`, 6e3);
    }
  }
  async function scrollColumn(panel, parent) {
    return (await kitScrollColumn(panel, parent)).col;
  }
  async function textField(panel, parent, placeholder, onValue, onEnter, search) {
    const field = search ? panel.ui.CreateKitSearchBar(parent) : panel.ui.CreateKitTextField(parent);
    field.size = "md";
    field.placeholder = panel.tr(placeholder);
    field.fvpPlaceholder = placeholder;
    field.SetStyles({ flexGrow: 1, flexShrink: 1, flexBasis: "0px", minWidth: "0px", marginRight: "6px" });
    field.OnChange((e) => {
      if (!e || e.value == null) return;
      const v = String(e.value);
      if (search && v === "search:submit") {
        onEnter();
        return;
      }
      if (search && v === "search:clear") {
        try {
          if ("_value" in field) field._value = "";
        } catch (_) {
        }
        onValue("");
        return;
      }
      try {
        if ("_value" in field) field._value = v;
      } catch (_) {
      }
      onValue(v);
    });
    if (typeof field.OnKeyDown === "function") {
      field.OnKeyDown((e) => {
        if (e && (e.key === "Enter" || e.key === "\n" || e.key === "\r" || e.keyCode === 13)) onEnter();
      });
    }
    panel.kitFields = panel.kitFields || [];
    panel.kitFields.push(field);
    return field;
  }

  // src/playlist-panel/browse-donate.ts
  async function toggleDonate(panel) {
    if (panel.donateWindow || panel.donateOpening) {
      closeDonate(panel);
      return;
    }
    if (typeof BS === "undefined" || typeof BS.Browser !== "function" && typeof BS.BanterBrowser !== "function") {
      openLink(panel, DONATE_URL.replace("?embed=1", ""));
      return;
    }
    const token = panel.donateOpening = {};
    const core = panel.core;
    let go = null;
    try {
      const k = 1.6 * 1300 / DONATE_PAGE_W;
      go = await core.makeObject("FireVPlayer_DonateWindow", {
        parent: panel.mover,
        position: new BS.Vector3(0, panel.handleDrop || 0, -DONATE_FRONT_M),
        rotation: new BS.Vector3(0, 0, 0),
        scale: new BS.Vector3(k, k, 1),
        layer: 5
      });
      if (panel.donateOpening !== token || panel.destroyed) {
        core.destroyObject(go);
        return;
      }
      go.On("browser-message", (e) => onDonateMessage(panel, e));
      const component = await core.addComponent(
        go,
        core.bsComponent(
          "Browser",
          { url: DONATE_URL, pageWidth: DONATE_PAGE_W, pageHeight: DONATE_PAGE_H, pixelsPerUnit: 1300 },
          "BanterBrowser",
          [DONATE_URL, false, 1300, DONATE_PAGE_W, DONATE_PAGE_H, null]
        )
      );
      if (panel.donateOpening !== token || panel.destroyed) {
        core.destroyObject(go);
        return;
      }
      try {
        if (typeof component.ToggleInteraction === "function") component.ToggleInteraction(true);
      } catch (e) {
      }
      panel.donateWindow = go;
      panel.donateOpening = false;
      panel.setText(panel.donateBtn, "✕ Close Donate");
    } catch (e) {
      console.warn("[PlaylistPanel] Could not open the donate window:", e);
      if (go && go !== panel.donateWindow) {
        try {
          core.destroyObject(go);
        } catch (err) {
        }
      }
      if (panel.donateOpening !== token || panel.destroyed) return;
      panel.donateOpening = false;
      openLink(panel, DONATE_URL.replace("?embed=1", ""));
    }
  }
  function onDonateMessage(panel, e) {
    let msg = null;
    try {
      msg = JSON.parse(String(e.detail));
    } catch (err) {
      return;
    }
    if (!msg || msg.from !== "donate-panel") return;
    if (msg.action === "close") closeDonate(panel);
    else if (msg.action === "open") {
      try {
        const url = new URL(String(msg.url));
        if (url.protocol === "https:" && DONATE_SAFE_HOSTS.test(url.hostname)) openLink(panel, url.href);
      } catch (err) {
      }
    }
  }
  function closeDonate(panel) {
    panel.donateOpening = false;
    const go = panel.donateWindow;
    panel.donateWindow = null;
    if (go) {
      try {
        panel.core.destroyObject(go);
      } catch (e) {
      }
    }
    if (panel.donateBtn) panel.setText(panel.donateBtn, "♥ Donate");
  }

  // src/playlist-panel/placement-handle.ts
  async function addGrabHandle(panel) {
    if (!BS.Rigidbody || !(BS.Grababble || BS.GrabHandle) || !BS.BoxCollider) {
      console.log("[PlaylistPanel] This client has no Rigidbody / Grababble, so the panel is not grabbable.");
      return;
    }
    const T = 15e3;
    const handle = panel.mover;
    const radius = 0.045;
    if (BS.Sphere) {
      await withTimeout(handle.AddComponent(new BS.Sphere({ radius, widthSegments: 24, heightSegments: 16 })), T, "Adding the handle shape");
    } else if (BS.Box) {
      await withTimeout(handle.AddComponent(new BS.Box({ width: radius * 2, height: radius * 2, depth: radius * 2 })), T, "Adding the handle shape");
    }
    if (BS.Material) {
      await withTimeout(
        handle.AddComponent(new BS.Material({ shaderName: "Unlit/Diffuse", color: new BS.Vector4(0.85, 0.87, 0.9, 1) })),
        T,
        "Adding the handle material"
      );
    }
    if (BS.SphereCollider) {
      await withTimeout(handle.AddComponent(new BS.SphereCollider({ isTrigger: false, radius: radius + 0.015 })), T, "Adding the handle collider");
    } else {
      await withTimeout(
        handle.AddComponent(
          new BS.BoxCollider({
            isTrigger: false,
            size: new BS.Vector3((radius + 0.015) * 2, (radius + 0.015) * 2, (radius + 0.015) * 2)
          })
        ),
        T,
        "Adding the handle collider"
      );
    }
    checkAlive(panel);
    panel.body = await withTimeout(
      handle.AddComponent(
        new BS.Rigidbody({
          mass: 1,
          drag: 2,
          angularDrag: 10,
          useGravity: false,
          isKinematic: true,
          freezeRotationX: true,
          freezeRotationZ: true
        })
      ),
      T,
      "Adding the handle Rigidbody"
    ) || null;
    checkAlive(panel);
    const scene = panel.core.banterScene && panel.core.banterScene();
    const uid = scene && scene.localUser && scene.localUser.uid || window.user && window.user.id || Math.random().toString(36).slice(2);
    if (typeof handle.SetNetworkId === "function") {
      try {
        await withTimeout(handle.SetNetworkId(`FireVPlayer_PlaylistHandle_${uid}`), T, "Naming the handle");
      } catch (e) {
      }
    }
    const soft = BS.BSGrabType && BS.BSGrabType.Soft !== void 0 ? BS.BSGrabType.Soft : 3;
    if (BS.Grababble) {
      await withTimeout(handle.AddComponent(new BS.Grababble({ grabType: soft, grabRadius: 0.01 })), T, "Making the handle grabbable");
    } else if (BS.GrabHandle) {
      if (typeof handle.SetLayer === "function") {
        await withTimeout(handle.SetLayer(BS.L && BS.L.Grabbable || 20), T, "Moving the handle to the Grabbable layer");
      }
      await withTimeout(handle.AddComponent(new BS.GrabHandle({ grabType: soft, grabRadius: 0.01 })), T, "Adding the grab handle");
    }
    checkAlive(panel);
    await withTimeout(watchMover(panel), T, "Watching the handle").catch(
      (e) => console.warn("[PlaylistPanel] Could not watch the handle, so a drag after carrying it may start from where it was:", e)
    );
    handle.On("grab", () => {
      panel.held = true;
      panel.grabs = (panel.grabs || 0) + 1;
      panel.placement = "moved";
      panel.moverCarried = true;
      endPanelDrag(panel);
      setKinematic(panel, false);
    });
    handle.On("drop", () => {
      panel.held = false;
      stopDrift(panel);
      setKinematic(panel, true);
    });
    console.log("[PlaylistPanel] The ball under the panel can be grabbed to carry it.");
  }
  function setKinematic(panel, on) {
    const b = panel.body;
    if (!b) return;
    try {
      b.isKinematic = on;
    } catch (e) {
    }
  }
  function watchMover(panel) {
    const go = panel.mover;
    const PN = BS.PN || BS.PropertyName;
    if (!go || typeof go.WatchTransform !== "function" || !PN || panel.watchedMover === go) return Promise.resolve();
    if (panel.watchingMover && panel.watchingMover.go === go) return panel.watchingMover.p;
    const watch = go.WatchTransform.bind(go);
    const p = Promise.resolve().then(
      () => watch([PN.position, PN.rotation], (t) => {
        if (panel.mover === go && t && t.position && t.rotation) {
          panel.moverWorld = { position: t.position, rotation: t.rotation };
        }
      })
    ).then(
      () => {
        panel.watchedMover = go;
      },
      (e) => {
        console.warn("[PlaylistPanel] Could not watch the handle, so a drag after carrying it may start from where it was:", e);
      }
    ).then(() => {
      if (panel.watchingMover && panel.watchingMover.p === p) panel.watchingMover = null;
    });
    panel.watchingMover = { go, p };
    return p;
  }
  function moverLocalPose(panel) {
    const m = panel.moverLocal;
    const w = panel.moverWorld;
    const r = panel.rootLocal;
    if (panel.moverCarried && w && r) {
      const inv = [-r.q[0], -r.q[1], -r.q[2], r.q[3]];
      const pos = qRotate(inv, [w.position.x - r.pos[0], w.position.y - r.pos[1], w.position.z - r.pos[2]]);
      const q = qMul(inv, [w.rotation.x, w.rotation.y, w.rotation.z, w.rotation.w]);
      return { pos, q };
    }
    return m ? { pos: m.pos.slice(), q: m.q.slice() } : null;
  }
  function stopDrift(panel) {
    const b = panel.body;
    if (!b) return;
    try {
      b.velocity = new BS.Vector3(0, 0, 0);
      b.angularVelocity = new BS.Vector3(0, 0, 0);
    } catch (e) {
    }
  }

  // src/playlist-panel/placement-spots.ts
  function fixedPlace(panel, posAttr, rotAttr, defRot) {
    const p = panel.core.params;
    const pos = vec3(p[posAttr], null);
    if (!pos || pos.every((x) => x === 0) && !panel.core.positionIsSet(posAttr)) return null;
    const r = vec3(p[rotAttr], null);
    const moverRot = toUnityEuler(r && r.some((x) => x !== 0) ? r : defRot);
    const centre = toUnityPos(pos);
    const down = qRotate(qEuler(moverRot), [0, -(panel.handleDrop || 0), 0]);
    return { moverPos: new BS.Vector3(centre.x + down[0], centre.y + down[1], centre.z + down[2]), moverRot };
  }
  function frontPose(panel, fromHand) {
    const head = panel.core.headPose();
    if (!head || !head.position) return null;
    const p = head.position;
    let yaw = null;
    const hand = panel.core.handPose;
    if (fromHand && head.source !== "marker" && hand && hand.position) {
      const dx = hand.position.x - p.x;
      const dz = hand.position.z - p.z;
      if (Math.hypot(dx, dz) > 0.05) yaw = Math.atan2(dx, dz);
    }
    const q = head.rotation;
    if (yaw === null && q) {
      const fx = 2 * (q.x * q.z + q.w * q.y);
      const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      if (Math.abs(fx) + Math.abs(fz) > 1e-6) yaw = Math.atan2(fx, fz);
    }
    if (yaw === null) return null;
    const d = 0.9;
    const frontHeight = parseFloat(String(panel.core.params["playlist-panel-front-height"] || ""));
    const lift = head.source === "pose-update" ? Number.isFinite(frontHeight) ? frontHeight : 1.4 : -0.1;
    return {
      yaw: yaw * 180 / Math.PI,
      source: head.source,
      position: new BS.Vector3(p.x + Math.sin(yaw) * d, p.y + lift, p.z + Math.cos(yaw) * d)
    };
  }
  function lookedAway(panel) {
    const now = frontPose(panel, true);
    if (!now || panel.frontYaw === void 0) return false;
    const diff = Math.abs(((now.yaw - panel.frontYaw) % 360 + 540) % 360 - 180);
    return diff > 45;
  }
  function singerPose(panel) {
    const s = panel.core.singerPose || singerPoseFromLayout(panel);
    if (!s || !s.position) return null;
    const q = s.rotation;
    let yaw = 0;
    if (q) {
      const fx = 2 * (q.x * q.z + q.w * q.y);
      const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      if (Math.abs(fx) + Math.abs(fz) > 1e-6) yaw = Math.atan2(fx, fz) * 180 / Math.PI;
      const head = panel.core.headPose();
      if (head && head.position && (head.position.x - s.position.x) * fx + (head.position.z - s.position.z) * fz > 0) yaw += 180;
    }
    return { yaw, position: new BS.Vector3(s.position.x, s.position.y, s.position.z) };
  }
  function singerPoseFromLayout(panel) {
    const l = panel.core.singerLayout;
    if (!l || !l.position) return null;
    const v = (o) => [o.x, o.y, o.z];
    let pos = v(l.position);
    let q = qEuler(l.rotation);
    if (!l.world && l.parent) {
      const P = l.parent;
      const sc = v(P.scale);
      const pq = qEuler(P.rotation);
      const r = qRotate(pq, [pos[0] * sc[0], pos[1] * sc[1], pos[2] * sc[2]]);
      pos = [P.position.x + r[0], P.position.y + r[1], P.position.z + r[2]];
      q = qMul(pq, q);
    }
    return { position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: q[0], y: q[1], z: q[2], w: q[3] } };
  }

  // src/playlist-panel/placement-move.ts
  async function moveTo(panel, pos) {
    const o = panel.panelObj;
    if (!o || !pos) return;
    await setLocal(panel, o, pos, null);
  }
  async function place(panel, where, fromHand, fresh) {
    panel.placing = (panel.placing || 0) + 1;
    try {
      await placeNow(panel, where, fromHand, fresh);
    } finally {
      panel.placing--;
    }
  }
  async function placeNow(panel, where, fromHand, fresh) {
    const root = panel.root;
    const mover = panel.mover;
    if (!root || !mover) return;
    const grabs = panel.grabs || 0;
    const gen = panel.placeGen = (panel.placeGen || 0) + 1;
    const grabbed = () => !!panel.destroyed || (panel.grabs || 0) !== grabs || panel.placeGen !== gen;
    endPanelDrag(panel);
    if (panel.dragWrites) await panel.dragWrites.catch(() => {
    });
    if (grabbed()) return;
    const fixed = panel.places && panel.places[where];
    if (fixed) {
      if (grabbed() || !await setLocal(panel, root, new BS.Vector3(0, 0, 0), new BS.Vector3(0, 0, 0))) return;
      if (grabbed() || !await setLocal(panel, mover, fixed.moverPos, fixed.moverRot)) return;
    } else if (where === "front") {
      if (!fresh) await panel.core.freshHeadPose();
      if (grabbed()) return;
      const pose = frontPose(panel, fromHand);
      if (!pose) return;
      panel.frontYaw = pose.yaw;
      const f = (n) => Number(n).toFixed(2);
      const head = panel.core.headPose();
      const hp = head.position;
      console.log(
        `[PlaylistPanel] In front: head (${head.source}) ${f(hp.x)} ${f(hp.y)} ${f(hp.z)}, facing ${Math.round(pose.yaw)} degrees${fromHand && head.source !== "marker" ? " (toward the hand)" : ""}.`
      );
      if (panel.core.params["screen-debug"] === "true") {
        panel.setStatus(`Head (${head.source}) ${f(hp.x)} ${f(hp.y)} ${f(hp.z)}, facing ${Math.round(pose.yaw)}°`, 15e3);
      }
      if (grabbed() || !await setLocal(panel, root, pose.position, new BS.Vector3(0, pose.yaw, 0))) return;
      if (grabbed() || !await setLocal(panel, mover, new BS.Vector3(0, -(panel.handleDrop || 0), 0), new BS.Vector3(0, 0, 0))) return;
    } else if (where === "singer") {
      const pose = singerPose(panel);
      if (!pose) return;
      if (grabbed() || !await setLocal(panel, root, pose.position, new BS.Vector3(0, pose.yaw, 0))) return;
      if (grabbed() || !await setLocal(panel, mover, new BS.Vector3(0, 0.3, 0), new BS.Vector3(0, 0, 0))) return;
    } else {
      const h = panel.home;
      if (grabbed() || !await setLocal(panel, root, h.rootLocalPos, h.rootLocalRot)) return;
      if (grabbed() || !await setLocal(panel, mover, h.moverPos, h.moverRot)) return;
    }
    if (grabbed()) return;
    stopDrift(panel);
    panel.moverHidden = false;
    panel.placement = where;
    await moveTo(panel, panel.visible ? panel.shownPos : panel.hiddenPos);
  }
  async function setLocal(panel, o, pos, euler, onPos) {
    let key = null;
    let before;
    let carried = false;
    let kept = null;
    let was = null;
    let grabs = 0;
    let turn = 0;
    let turnKey = null;
    if (o && (o === panel.mover || o === panel.root)) {
      key = o === panel.mover ? "moverLocal" : "rootLocal";
      turnKey = key + "Turn";
      before = panel[key];
      carried = !!panel.moverCarried;
      grabs = panel.grabs || 0;
      was = key === "moverLocal" && panel.moverCarried && moverLocalPose(panel) || panel[key] || poseOf([0, 0, 0], [0, 0, 0]);
      kept = panel[key] = { pos: pos ? [pos.x, pos.y, pos.z] : was.pos, q: euler ? qEuler(euler) : was.q };
      if (o === panel.mover && pos) panel.moverCarried = false;
      if (euler) turn = panel[turnKey] = (panel[turnKey] || 0) + 1;
    }
    const unturn = () => {
      if (key && kept && was) {
        const current = panel[key];
        if (current && current.q === kept.q) current.q = was.q;
        kept.q = was.q;
      }
    };
    let step = "pos";
    try {
      if (pos) {
        if (typeof o.SetLocalPosition === "function") await o.SetLocalPosition(pos);
        else if (o.transform) o.transform.localPosition = pos;
        if (onPos) onPos();
      }
      step = "euler";
      if (euler && key && turnKey && ((panel.grabs || 0) !== grabs || panel[turnKey] !== turn)) {
        unturn();
        return false;
      }
      if (euler) {
        if (typeof o.SetLocalEulerAngles === "function") await o.SetLocalEulerAngles(euler);
        else if (o.transform) o.transform.localEulerAngles = euler;
      }
      return true;
    } catch (e) {
      if (key && kept && was && panel[key] === kept) {
        if (step === "pos" && pos) {
          panel[key] = before;
          if (key === "moverLocal" && (panel.grabs || 0) === grabs) panel.moverCarried = carried;
        } else if (euler) {
          panel[key] = { pos: kept.pos, q: was.q };
        } else {
          panel[key] = before;
        }
      } else if (key && kept && was) {
        if (step === "pos" && pos) kept.pos = was.pos;
        if (euler) unturn();
      }
      try {
        if (e && typeof e === "object") e.fvpStep = step;
      } catch (x) {
      }
      throw e;
    }
  }
  function followPlayer(panel) {
    watchHands(panel);
    if (typeof panel.core.syncHeadWatch === "function") panel.core.syncHeadWatch();
  }

  // src/playlist-panel/update.ts
  function updateOffered(panel) {
    const build2 = panel.core.updateAvailable ? panel.core.updateAvailable() : "";
    return !!build2 && build2 !== panel.updatePutOff;
  }
  function updateLater(panel) {
    panel.updatePutOff = panel.core.updateAvailable();
    panel.setStatus("You get the new version the next time you join.", 4e3);
    panel.render();
  }
  async function updateNow(panel) {
    panel.setStatus("Updating the player...", 3e4);
    const ok = await panel.core.updatePlayer();
    if (!ok && !panel.destroyed) panel.setStatus("Couldn't load the new version. Try again in a minute.", 6e3);
  }

  // src/playlist-panel/logs-qr.ts
  function youtubeTracks(panel) {
    return typeof panel.core.youtubeTracks === "function" ? panel.core.youtubeTracks() : null;
  }
  function mixedFiles() {
    const f = window.FireVPlayer || {};
    const builds = f.builds || {};
    const real = (b) => typeof b === "string" && b !== "" && b.indexOf("__FVP") === -1;
    const mine = builds["playlist-panel"];
    const want = real(f.build) ? f.build : real(mine) ? mine : "";
    if (!want) return [];
    const names = new Set((f.staleFiles || []).map((x) => x.name));
    Object.keys(builds).forEach((n) => {
      if (real(builds[n]) && builds[n] !== want) names.add(n);
    });
    if (builds.core !== want) names.add("core");
    if (mine !== want) names.add("playlist-panel");
    return [...names];
  }
  function warnMixedFiles(panel) {
    const names = mixedFiles();
    if (!names.length || updateOffered(panel)) return;
    const text = `Parts of the player on this device are out of date (${names.map((n) => `${n}.js`).join(", ")}), so some things may not work. Rejoining, or restarting the app, should fix it.`;
    console.error(`[PlaylistPanel] ${text}`);
    panel.setStatus(text, 0);
  }
  function showLog(panel) {
    if (panel.logTimer) clearTimeout(panel.logTimer);
    panel.logTimer = null;
    if (!panel.logLabel || panel.view !== "info" || typeof FireLog === "undefined") return;
    const lines = FireLog.lines(LOG_SHOWN).slice().reverse();
    panel.setText(panel.logLabel, lines.length ? lines.join("\n") : panel.tr("Nothing yet."), true);
  }
  function showLogSoon(panel) {
    if (panel.logTimer || !panel.logLabel || panel.view !== "info" || !panel.visible) return;
    panel.logTimer = setTimeout(() => showLog(panel), 1e3);
  }
  function logDetails(panel) {
    const core = panel.core || {};
    let p = {};
    try {
      p = core.player || {};
    } catch (e) {
    }
    const who = (u) => u ? `${u.name || "?"} (id ${u.id || "?"})` : "?";
    const out = [];
    const add = (f) => {
      try {
        const line = f();
        if (line) out.push(line);
      } catch (e) {
      }
    };
    const me = window.user;
    const host = !!(p.host && me && p.host.id === me.id);
    add(() => `Viewer: ${who(me)}${host ? ", the host" : ""}`);
    add(() => p.host && !host ? `Host: ${who(p.host)}` : "");
    add(() => {
      const d = /* @__PURE__ */ new Date();
      const off = -d.getTimezoneOffset();
      const zone = `UTC${off < 0 ? "-" : "+"}${String(Math.floor(Math.abs(off) / 60)).padStart(2, "0")}:${String(Math.abs(off) % 60).padStart(2, "0")}`;
      let name = "";
      try {
        name = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      } catch (e) {
      }
      return `Shared: ${d.toISOString()} (the log's times are ${zone}${name ? `, ${name}` : ""})`;
    });
    add(() => `Language: ${navigator.language || "?"}`);
    add(() => {
      const params = core.params;
      return `Room: ${params.instance || "?"}${params["legacy-instance"] ? ` (legacy ${params["legacy-instance"]})` : ""}${p.locked ? ", locked" : ""}`;
    });
    add(() => {
      const list = p.playlist || [];
      const track = typeof p.currentTrack === "number" ? list[p.currentTrack] : void 0;
      if (!track) return `Playing: nothing (${list.length} in the playlist)`;
      return `Playing: ${typeof p.currentTrack === "number" ? p.currentTrack + 1 : "?"} of ${list.length}, ${track.link || "?"}${track.title ? ` "${track.title}"` : ""}, ${p.paused ? "paused" : "playing"} at ${timeCode(currentPlaybackTime(panel))}${track.user ? `, added by ${who(track.user)}` : ""}`;
    });
    add(() => `Screen: ${core.nativeScreen ? "the world's video player" : "the browser"}${core.youtubeNativeOff ? "; YouTube on the world's player is off for this visit" : ""}`);
    add(() => {
      const params = core.params;
      const r = core.ytResolver;
      const state = !r ? "not made yet" : r.isReady ? "ready" : r.failed ? `failed (${r.failed})` : "starting";
      return `YouTube lookup page: ${state}; youtube-native ${params["youtube-native"] || "?"}, youtube-po-token ${params["youtube-po-token"] == null ? "unset (on)" : params["youtube-po-token"]}`;
    });
    add(() => {
      const r = core.tubiLookup;
      return r ? `Tubi lookup page: ${r.isReady ? "ready" : r.failed ? `failed (${r.failed})` : "starting"}` : "";
    });
    add(() => {
      const el = core.currentScript;
      if (!el || !el.attributes) return "";
      const set = Array.from(el.attributes).filter((a) => a.name !== "src" && !/token|secret|password|key$/i.test(a.name)).map((a) => `${a.name}="${String(a.value).slice(0, 120)}"`);
      return set.length ? `Settings: ${set.join(" ")}` : "";
    });
    return out;
  }
  async function shareLog(panel) {
    if (panel.sharingLog || typeof FireLog === "undefined") return;
    panel.sharingLog = true;
    panel.logUrl = "";
    panel.display(panel.logOpenBtn, false);
    panel.setText(panel.logLinkLabel, panel.tr("Sharing..."));
    const core = panel.core;
    let vr = "?";
    try {
      vr = typeof core.isVR === "function" ? await core.isVR() ? "yes" : "no" : "?";
    } catch (e) {
    }
    const about = [
      "Fire-V-Player log",
      `Version: ${core.serverVersion || "?"}`,
      // Files from another build (see mixedFiles), with the build each says it's from.
      ...mixedFiles().map(
        (n) => `Out-of-date file: ${n}.js (${((window.FireVPlayer || {}).builds || {})[n] || "from before files said their build"}; this page is ${(window.FireVPlayer || {}).build || "?"})`
      ),
      `Mode: ${core.isKaraoke ? "karaoke" : "playlist"}, in VR: ${vr}, screen ${typeof core.screenResolution === "function" ? core.screenResolution() : "?"} wide`,
      `Space: ${String(location.origin || "")}`,
      `Browser: ${navigator.userAgent}`,
      ...(() => {
        try {
          return logDetails(panel);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return [`(The details couldn't be read: ${msg})`];
        }
      })()
    ];
    try {
      const r = await FireLog.share(`${core.getProtocol()}://${core.hostUrl}`, about);
      if (panel.destroyed) return;
      if (r.ok && r.url) {
        panel.logUrl = r.url;
        panel.setText(panel.logLinkLabel, r.url.replace(/^https?:\/\//, ""), true);
        panel.display(panel.logOpenBtn, true);
        console.log(`[PlaylistPanel] The log was shared as ${r.code}.`);
      } else {
        panel.setText(panel.logLinkLabel, panel.tr("Couldn't share the log: {reason}", { reason: r.reason }));
      }
    } finally {
      panel.sharingLog = false;
    }
  }
  async function showQr(panel) {
    if (!panel.qrEl || panel.qrBuilt) return;
    panel.qrBuilt = true;
    await drawQr(panel, panel.qrEl, SETUP_GUIDE_QR, []);
  }
  function drawQr(panel, el, rows, boxes) {
    const run = boxes.run = (boxes.run || 0) + 1;
    const draw = () => drawQrNow(panel, el, rows, boxes, run);
    boxes.queue = (boxes.queue || Promise.resolve()).then(draw, draw);
    return boxes.queue;
  }
  async function drawQrNow(panel, el, rows, boxes, run) {
    if (panel.destroyed || boxes.run !== run) return;
    const px = QR_MODULE_PX;
    const edge = QR_MARGIN * px;
    const side = `${(rows.length + 2 * QR_MARGIN) * px}px`;
    el.SetStyles({ width: side, height: side });
    let used = 0;
    for (let y = 0; y < rows.length; y++) {
      const line = rows[y];
      for (let x = 0; x < line.length; x++) {
        if (line[x] !== "1") continue;
        let end = x;
        while (end + 1 < line.length && line[end + 1] === "1") end++;
        if (panel.destroyed) return;
        const styles = {
          display: "flex",
          position: "absolute",
          left: `${edge + x * px}px`,
          top: `${edge + y * px}px`,
          width: `${(end - x + 1) * px}px`,
          height: `${px}px`,
          backgroundColor: "#000000"
        };
        if (used < boxes.length) boxes[used].SetStyles(styles);
        else boxes.push(await div(panel, el, styles));
        used++;
        if (boxes.run !== run) return;
        x = end;
      }
    }
    for (let k = used; k < boxes.length; k++) boxes[k].SetStyles({ display: "none" });
  }

  // src/playlist-panel/lyrics-list.ts
  var LIST_WAIT_MS = 3e4;
  async function openLyricsList(panel) {
    if (!lyricsSong(panel)) return;
    setView(panel, "lyrics");
    if (!panel.lyricsListMade) {
      panel.lyricsListMade = true;
      const col = await scrollColumn(panel, panel.lyricsView);
      panel.lyricsListNote = await label(panel, col, "", { fontSize: "20px", whiteSpace: "normal", marginBottom: "8px" });
      panel.lyricsListCol = col;
      if (panel.destroyed) return;
    }
    panel.lyricsListFor = null;
    panel.render();
  }
  function ask(panel, link2) {
    panel.lyricsListFor = link2;
    panel.lyricsOptions = null;
    panel.lyricsListError = "";
    setLyrics(panel, { list: true });
    clearTimeout(panel.lyricsListTimer);
    panel.lyricsListTimer = setTimeout(() => {
      if (panel.lyricsOptions || panel.lyricsListFor !== link2) return;
      panel.lyricsOptions = [];
      panel.lyricsListError = "Couldn't get the lyrics. Go back and try again.";
      panel.renderSoon();
    }, LIST_WAIT_MS);
  }
  async function onLyricsList(panel, data) {
    if (!data || !data.link || data.link !== panel.lyricsListFor || !panel.lyricsListCol) return;
    clearTimeout(panel.lyricsListTimer);
    const list = Array.isArray(data.list) ? data.list : [];
    const rows = panel.lyricsRows = panel.lyricsRows || [];
    while (rows.length < list.length) {
      const n = rows.length;
      const slot = {};
      rows.push(slot);
      slot.row = tip(panel, await button(panel, panel.lyricsListCol, "", () => {
        const pick = (panel.lyricsOptions || [])[n];
        if (pick) setLyrics(panel, { id: pick.id });
      }, {
        plain: true,
        display: "none",
        flexDirection: "column",
        alignItems: "stretch",
        flexShrink: 0,
        marginBottom: "6px",
        marginLeft: "0px",
        marginRight: "0px",
        paddingLeft: "14px",
        paddingRight: "14px",
        paddingTop: "8px",
        paddingBottom: "8px",
        backgroundColor: "rgb(50, 50, 56)",
        borderRadius: "14px",
        borderWidth: "3px",
        borderColor: "rgba(0,0,0,0)"
      }), TIPS.useLyrics);
      const line = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "left" };
      slot.name = await label(panel, slot.row, "", __spreadProps(__spreadValues({}, line), { fontSize: "21px" }));
      slot.about = await label(panel, slot.row, "", __spreadProps(__spreadValues({}, line), { fontSize: "17px", color: "#b0b4c0", marginTop: "2px" }));
      if (panel.destroyed) return;
    }
    if (data.link !== panel.lyricsListFor) return;
    panel.lyricsOptions = list;
    panel.lyricsListError = data.error || "";
    panel.renderSoon();
  }
  function showLyricsList(panel, current) {
    if (panel.view !== "lyrics" || !panel.lyricsListCol || !current) return;
    if (panel.lyricsListFor !== current.link) ask(panel, current.link);
    const list = panel.lyricsOptions;
    panel.setText(
      panel.lyricsListNote,
      !list ? "Looking for lyrics..." : !list.length ? panel.lyricsListError || "No timed lyrics were found for this song." : current.duration ? panel.tr("Pick the lyrics everyone sees. This video is {length} long.", { length: timeCode(current.duration / 1e3) }) : "Pick the lyrics everyone sees."
    );
    const picked = current.lyrics && current.lyrics.id;
    const shown = list && (list.some((o) => o.id === picked) || !list.length ? picked : list[0].id);
    (panel.lyricsRows || []).forEach((slot, n) => {
      const o = list && list[n];
      panel.display(slot.row, !!o);
      if (!o) return;
      panel.setText(slot.name, o.artist ? `${o.artist} - ${o.track}` : o.track, true);
      panel.setText(slot.about, [o.duration ? timeCode(o.duration) : "", o.from, `"${o.first}"`].filter(Boolean).join("  ·  "), true);
      panel.setStyle(slot.row, "borderColor", o.id === shown ? "#ab47bc" : "rgba(0,0,0,0)");
    });
  }

  // src/playlist-panel/actions-playback.ts
  function changeTrack(panel, delta) {
    const player = panel.core.player;
    if (!player || !player.playlist || !player.playlist.length) return;
    const len = player.playlist.length;
    const currentTrack = player.currentTrack || 0;
    const index = (currentTrack + delta + len) % len;
    const playing = player.playlist[currentTrack];
    send(panel, Commands.SET_TRACK, delta > 0 ? { index, next: true, current: playing && playing.link } : index);
  }
  function toggleRepeat(panel) {
    const on = !(panel.core.player && panel.core.player.repeat);
    if (send(panel, Commands.SET_REPEAT, on)) {
      panel.setStatus(on ? "The playing video repeats until you press this again." : "Repeat is off. The next video plays after this one.");
    } else panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
  }
  function trackLength(panel) {
    const p = panel.core.player;
    return panel.core.liveEnd(Date.now() / 1e3 - panel.clockSkew) || p && p.duration || 0;
  }
  function currentPlaybackTime(panel) {
    const p = panel.core.player;
    if (!p) return 0;
    return p.paused ? p.currentTime || 0 : Date.now() / 1e3 - panel.clockSkew - (p.lastStartTime || 0);
  }
  function liveRange(panel) {
    return panel.core.liveRange(Date.now() / 1e3 - panel.clockSkew);
  }
  function doSeek(panel) {
    if (!isHost(panel)) {
      panel.setStatus("Only the host can seek.");
      return;
    }
    const range = liveRange(panel);
    const t = parseTime(range ? String(panel.seekQuery || "").trim().replace(/^-/, "") : panel.seekQuery);
    if (t === null) {
      panel.setStatus("Enter a time in seconds (95) or mm:ss (1:35).");
      return;
    }
    if (range) {
      send(panel, Commands.SET_TIME, range.end - t);
      panel.setStatus(t < 15 ? "Going live" : `Going to ${timeCode(t)} before live`);
      return;
    }
    send(panel, Commands.SET_TIME, t);
    panel.setStatus(`Seeking to ${timeCode(t)}`);
  }
  function goLive(panel) {
    if (!isHost(panel)) {
      panel.setStatus("Only the host can go to the live point.");
      return;
    }
    if (!liveRange(panel)) return;
    send(panel, Commands.SET_TIME, 1e9);
    panel.setStatus("Going live");
  }
  function seekBy(panel, delta) {
    if (!isHost(panel)) {
      panel.setStatus("Only the host can seek.");
      return;
    }
    const p = panel.core.player;
    if (!p || !p.playlist || !p.playlist.length) return;
    const end = trackLength(panel);
    const t = Math.max(0, end > 0 ? Math.min(end, currentPlaybackTime(panel) + delta) : currentPlaybackTime(panel) + delta);
    send(panel, Commands.SET_TIME, t);
  }
  function dropGoneReplacement(panel, playlist) {
    const r = panel.pendingReplacement;
    if (r && !playlist.some((v) => v.link === r.original.link)) panel.pendingReplacement = null;
  }
  function confirmReplace(panel) {
    const r = panel.pendingReplacement;
    if (!r) return;
    send(panel, Commands.REPLACE_VIDEO, { originalLink: r.original.link, alternativeVideo: r.alternative });
    dismissReplace(panel);
  }
  function dismissReplace(panel) {
    panel.pendingReplacement = null;
    panel.render();
  }
  function ytVideoNow(panel) {
    const link2 = typeof panel.core.screenLink === "function" ? panel.core.screenLink() : "";
    return link2 && window.MediaSources ? MediaSources.youtubeId(link2) || "" : "";
  }

  // src/playlist-panel/sources.ts
  function sourceIcon(panel, key) {
    const file = SEARCH_SOURCES[key].icon || key;
    return `url("${panel.core.assetUrl(`source-icons/${file}.png`)}?fvp=${THUMB_VISIT}")`;
  }
  async function buildSourceButton(panel, parent) {
    const btn = panel.sourceBtn = tip(panel, await button(panel, parent, "", () => {
      toggleSourceGrid(panel).catch((e) => console.warn("[PlaylistPanel] Could not make the grid of sites:", e));
    }, {
      plain: true,
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      width: "230px",
      height: "48px",
      backgroundColor: "rgb(50, 50, 56)",
      borderRadius: "24px",
      paddingLeft: "10px",
      paddingRight: "12px",
      paddingTop: "0px",
      paddingBottom: "0px",
      marginLeft: "0px",
      marginRight: "6px"
    }), TIPS.source);
    panel.sourceBtnIcon = await div(panel, btn, { width: "32px", height: "32px", flexShrink: 0, marginRight: "8px" });
    panel.sourceBtnLabel = await label(panel, btn, "", {
      fontSize: "20px",
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: "0px",
      minWidth: "0px",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
      textAlign: "left"
    });
    panel.sourceBtnArrow = panel.ui.CreateKitIcon(btn);
    panel.sourceBtnArrow.size = "md";
    panel.sourceBtnArrow.icon = "chevron-down";
    panel.sourceBtnArrow.SetStyles({ flexShrink: 0 });
  }
  async function toggleSourceGrid(panel) {
    panel.sourceGridOpen = !panel.sourceGridOpen;
    if (panel.sourceGridOpen && !panel.sourceGridMade) {
      panel.sourceGridMade = true;
      await buildSourceGrid(panel);
      if (panel.destroyed) return;
    }
    panel.render();
  }
  async function buildSourceGrid(panel) {
    const grid = await div(panel, panel.mainView, { display: "none", flexDirection: "column", flexShrink: 0, marginTop: "8px" });
    const tiles = {};
    const groups = SOURCE_GROUPS.map((group) => ({ group, keys: searchSources(panel).filter((k) => SEARCH_SOURCES[k].group === group) })).filter((g) => g.keys.length);
    const small = groups.reduce((lines, g) => lines + Math.ceil(g.keys.length / SOURCE_COLUMNS), 0) > SOURCE_LINES;
    for (const { group, keys } of groups) {
      await label(panel, grid, group, { fontSize: "18px", fontWeight: "bold", color: "#80deea", flexShrink: 0, marginTop: "2px", marginBottom: "2px", marginLeft: "8px" });
      await buildSourceTiles(panel, grid, keys, tiles, small);
    }
    panel.sourceTiles = tiles;
    panel.sourceGrid = grid;
  }
  async function buildSourceTiles(panel, grid, keys, tiles, small) {
    const icon = small ? "40px" : "48px";
    for (let at = 0; at < keys.length; at += SOURCE_COLUMNS) {
      const line = await div(panel, grid, { display: "flex", flexDirection: "row", flexShrink: 0 });
      for (let k = at; k < at + SOURCE_COLUMNS; k++) {
        const key = keys[k];
        if (!key) {
          await div(panel, line, { flexGrow: 1, flexShrink: 1, flexBasis: "0px", paddingLeft: "7px", paddingRight: "7px", marginLeft: "4px", marginRight: "4px" });
          continue;
        }
        const tile = tip(panel, await button(panel, line, "", () => pickSource(panel, key), {
          plain: true,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: "0px",
          minWidth: "0px",
          height: small ? "76px" : "92px",
          backgroundColor: "rgb(50, 50, 56)",
          borderRadius: "16px",
          borderWidth: "3px",
          borderColor: "rgba(0,0,0,0)",
          paddingLeft: "4px",
          paddingRight: "4px"
        }), TIPS.sourceTile);
        await div(panel, tile, { width: icon, height: icon, flexShrink: 0, backgroundImage: sourceIcon(panel, key) });
        const name = await label(panel, tile, "", { fontSize: "17px", marginTop: small ? "2px" : "4px", whiteSpace: "nowrap", textAlign: "center" });
        panel.setText(name, SEARCH_SOURCES[key].label, true);
        tiles[key] = tile;
      }
    }
  }
  function pickSource(panel, key) {
    panel.searchSource = key;
    panel.sourceGridOpen = false;
    panel.setStatus(panel.tr("Search will look on {source}.", { source: SEARCH_SOURCES[key].label }), 4e3);
    panel.render();
  }
  function showSearchSource(panel) {
    const key = panel.searchSource;
    panel.setText(panel.sourceBtnLabel, SEARCH_SOURCES[key].label, true);
    if (panel.sourceBtnIcon) {
      const url = sourceIcon(panel, key);
      if (changed(panel, panel.sourceBtnIcon, "backgroundImage", url)) panel.sourceBtnIcon.SetStyles({ backgroundImage: url });
    }
    const unreliable = panel.tab === "search" && !panel.sourceGridOpen && !!SEARCH_SOURCES[key].unreliable;
    if (unreliable) {
      const warning = panel.tr("{site} is unreliable and may not be working right now. If a song doesn't play, try another site.", { site: SEARCH_SOURCES[key].label });
      panel.setText(panel.sourceWarning, `⚠ ${warning}`, true);
    }
    panel.display(panel.sourceWarning, unreliable);
    if (!panel.sourceGrid) return;
    if (panel.sourceBtnArrow) {
      const icon = panel.sourceGridOpen ? "chevron-up" : "chevron-down";
      if (changed(panel, panel.sourceBtnArrow, "icon", icon)) panel.sourceBtnArrow.icon = icon;
    }
    const tiles = panel.sourceTiles || {};
    for (const k of Object.keys(tiles)) {
      panel.setStyle(tiles[k], "borderColor", k === key ? "#ab47bc" : "rgba(0,0,0,0)");
    }
  }
  function showSourceGrid(panel, onSearch) {
    if (!panel.sourceGrid) return;
    const open2 = onSearch && !!panel.sourceGridOpen;
    panel.display(panel.sourceGrid, open2);
    panel.display(panel.scroller, !open2);
    if (open2) {
      panel.display(panel.searchToolsRow, false);
      panel.display(panel.hiddenNote, false);
      panel.display(panel.phoneCard, false);
    }
  }

  // src/playlist-panel/render-now-playing.ts
  function setTimeText(panel, text) {
    panel.setText(panel.timeLabel, text);
    const width = Math.min(380, Math.max(TIME_WIDTH, Math.ceil(text.length * 11)));
    if (width === (panel.timeWidth || TIME_WIDTH)) return;
    panel.timeWidth = width;
    panel.setStyle(panel.timeLabel, "width", `${width}px`);
    if (panel.progHit) panel.setStyle(panel.progHit, "width", `${progressWidth(panel)}px`);
  }
  function progressWidth(panel) {
    return panel.W - PROGRESS_SPARE - ((panel.timeWidth || TIME_WIDTH) - TIME_WIDTH);
  }
  function updateTime(panel) {
    if (!panel.built || panel.dragSeek != null) return;
    const p = panel.core.player;
    if (!p || !p.playlist || !p.playlist.length) {
      panel.display(panel.goLiveBtn, false);
      setTimeText(panel, "");
      panel.setStyle(panel.progInner, "width", "0%");
      return;
    }
    const duration = trackLength(panel);
    const range = liveRange(panel);
    if (panel.seekLabel) panel.setText(panel.seekLabel, range ? "Go back from live (everyone):" : "Go to (everyone):");
    if (!(duration > 0)) {
      const t2 = Math.max(0, p.paused ? p.currentTime || 0 : Date.now() / 1e3 - panel.clockSkew - (p.lastStartTime || 0));
      panel.display(panel.goLiveBtn, false);
      setTimeText(panel, `${timeCode(t2)} / --:--`);
      panel.setStyle(panel.progInner, "width", "0%");
      return;
    }
    let t = p.paused ? p.currentTime || 0 : Date.now() / 1e3 - panel.clockSkew - (p.lastStartTime || 0);
    t = Math.max(0, Math.min(t, duration));
    panel.display(panel.goLiveBtn, !!range);
    if (range) {
      const live = panel.core.atLivePoint(t, range);
      panel.setText(panel.goLiveBtn, live ? "LIVE" : "Go Live");
      panel.setStyle(panel.goLiveBtn, "backgroundColor", live ? "#5d2a2a" : "#c62828");
      setTimeText(panel, panel.core.liveTimeText(t, range, (s) => timeCode(s)));
      panel.setStyle(panel.progInner, "width", `${livePercent(t, range)}%`);
      return;
    }
    setTimeText(panel, `${timeCode(t)} / ${timeCode(duration)}`);
    const pct = Math.round(t / duration * 200) / 2;
    panel.setStyle(panel.progInner, "width", `${pct}%`);
  }
  function livePercent(t, range) {
    const span = range.end - range.start;
    const f = span > 0 ? (Math.min(range.end, Math.max(range.start, t)) - range.start) / span : 1;
    return Math.round(f * 200) / 2;
  }
  function renderHeader(panel, player, host, level) {
    const hostName = player.host ? host ? panel.tr("You") : player.host.name || panel.tr("Someone") : "";
    panel.setText(panel.hostChip, player.host ? `@${level === "host" ? "lock" : "lock-open"} ${hostName}` : `@lock ${panel.tr("Connecting...")}`, true);
    if (panel.hostChip) {
      kitVariant(panel, panel.hostChip, !player.host ? "secondary" : level === "host" ? "primary" : level === "everyone" ? "warning" : "danger");
    }
    if (panel.view === "lyrics" && !lyricsSong(panel)) panel.view = "main";
    const version = panel.core.serverVersion || "";
    const pageName = panel.view === "more" ? "Settings" : panel.view === "info" ? "How to use it" : panel.view === "lyrics" ? "Pick lyrics" : "";
    panel.setText(panel.titleLabel, pageName || !panel.karaoke ? "Fire-V-Player" : "Fire-V-Player Karaoke");
    if (pageName) panel.setText(panel.versionLabel, panel.tr(pageName).toLocaleUpperCase(), true);
    else panel.setText(panel.versionLabel, version ? `v${version.split(" ")[0]}` : "");
    panel.setStyle(panel.versionLabel, "fontSize", pageName ? "28px" : "18px");
    panel.setStyle(panel.versionLabel, "fontWeight", pageName ? "bold" : "normal");
    panel.setStyle(panel.versionLabel, "color", pageName ? "#80deea" : "#888888");
    panel.setText(panel.infoVersionLabel, version ? panel.tr("Version {version}", { version }) : "");
  }
  function renderNowPlaying(panel, player, playlist, current, host, hasPlaylist) {
    const idle = panel.tr(player.host ? panel.karaoke ? "Nobody is singing" : "Nothing playing" : "Connecting...");
    let nowText = current ? current.title || "" : idle;
    if (current && panel.karaoke) {
      nowText = panel.tr("Now singing: {song}", {
        song: `${current.user && current.user.name ? current.user.name + " - " : ""}${current.title}`
      });
    }
    panel.setText(panel.nowTitle, nowText, true);
    const np = panel.core.nowPlaying;
    const song = current && np && np.link === current.link && np.start === player.lastStartTime && !panel.karaoke ? np.text : "";
    panel.display(panel.nowSong, !!song);
    if (song) panel.setText(panel.nowSong, `♪ ${panel.tr("On air: {song}", { song })}`, true);
    updateTime(panel);
    panel.display(panel.prevTrackBtn, !panel.karaoke && host && playlist.length > 1);
    panel.display(panel.nextTrackBtn, !panel.karaoke && host && playlist.length > (player.canVote ? 0 : 1));
    if (panel.karaoke) {
      const singer = currentSinger(panel);
      const canControlSong = hasPlaylist && (host || !!(singer && window.user && singer.id === window.user.id));
      panel.display(panel.restartBtn, canControlSong);
      panel.display(panel.stopBtn, canControlSong);
    }
    panel.display(panel.pauseBtn, host && hasPlaylist);
    panel.setText(panel.pauseBtn, player.paused ? "▶" : "❚❚");
    panel.setStyle(panel.pauseBtn, "backgroundColor", "#2e7d32");
    panel.display(panel.repeatBtn, host && hasPlaylist && (!!player.repeat || !(current && current.live)));
    panel.setStyle(panel.repeatBtn, "backgroundColor", player.repeat ? "#2e7d32" : "#455a64");
    panel.display(panel.rewBtn, hasPlaylist);
    panel.display(panel.ffBtn, hasPlaylist);
    const muted = panel.core.params.mute === "true";
    panel.setText(panel.volLabel, `${panel.core.params.volume}`);
    if (panel.volSlider && changed(panel, panel.volSlider, "value", panel.core.params.volume)) {
      try {
        panel.volSlider.value = panel.core.params.volume;
      } catch (e) {
      }
    }
    panel.setStyle(panel.muteBtn, "backgroundColor", muted ? "#c62828" : "#455a64");
  }

  // src/playlist-panel/render-more.ts
  function renderMore(panel, player, host, hasPlaylist, level) {
    setOnOff(panel, panel.autoSyncBtn, panel.autoSync);
    setOnOff(panel, panel.captionsBtn, panel.core.captions !== false);
    setDropdownValue(panel, panel.lyricsDropdown, panel.core.lyrics || "auto");
    const named = (list) => list.map((t) => [t.id, list.filter((x) => x.name === t.name).length > 1 ? `${t.name} (${t.id})` : t.name, true]);
    const yt = youtubeTracks(panel);
    panel.ytChoicesFor = ytVideoNow(panel);
    const sounds = yt && yt.audioTracks || [];
    const subs = yt && yt.captionTracks || [];
    panel.display(panel.ytAudioOption, sounds.length > 1);
    const retry = !!(yt && !yt.embed && subs.length >= 1 && yt.caption != null && panel.core.youtubeCaptionsMissing());
    const retryChoice = retry ? [["retry", "Try loading the captions again"]] : [];
    const ccOff = panel.core.captions === false;
    const shown = !ccOff && !!yt && yt.caption != null && subs.length === 1 && yt.caption === subs[0].id;
    const subChoices = yt && yt.translated && subs.length ? [["", "English (translated)"]].concat(named(subs)) : subs.length > 1 || retry ? named(subs).concat(retryChoice) : subs.length === 1 && !shown ? named(subs) : null;
    panel.display(panel.ytCaptionOption, !!subChoices);
    if (sounds.length > 1 && panel.ytAudioDropdown && yt) {
      setDropdownChoices(panel, panel.ytAudioDropdown, named(sounds));
      setDropdownValue(panel, panel.ytAudioDropdown, yt.audio);
    }
    if (subChoices && panel.ytCaptionDropdown && yt) {
      setDropdownChoices(panel, panel.ytCaptionDropdown, subChoices);
      setDropdownValue(panel, panel.ytCaptionDropdown, ccOff ? null : yt.caption);
    }
    if (panel.handBtn) panel.setText(panel.handBtn, `☚ ${panel.core.handPlaceLabel()}`);
    setOnOff(panel, panel.fadeToggle, panel.core.fadeOn());
    if (panel.audioDropdown) setDropdownValue(panel, panel.audioDropdown, panel.core.audioMode());
    if (panel.resolutionDropdown) {
      const [dw, dh] = [panel.core.defaultResolution(), Math.round(panel.core.defaultResolution() * 9 / 16)];
      const widths = panel.core.screenResolutionChoices();
      panel.display(panel.resolutionNote, Math.max(dw, ...widths) >= RESOLUTION_SLOW);
      const opts = [["default", `${panel.tr("Default")} (${dw} × ${dh})`, true]].concat(
        widths.map((w2) => [String(w2), `${w2} × ${Math.round(w2 * 9 / 16)}`, true])
      );
      setDropdownChoices(panel, panel.resolutionDropdown, opts);
      const w = panel.core.viewerResolution;
      setDropdownValue(panel, panel.resolutionDropdown, w && w !== dw ? String(w) : "default");
    }
    if (panel.languageDropdown && panel.i18n) setDropdownValue(panel, panel.languageDropdown, panel.i18n.lang);
    setDropdownValue(panel, panel.themeDropdown, panel.theme);
    setDropdownValue(panel, panel.accentDropdown, panel.accent);
    {
      const def = panel.core.defaultMode || (panel.karaoke ? "karaoke" : "playlist");
      const override = panel.core.modeOverride;
      const from = panel.tr(override ? "set by a space admin" : "the snippet default");
      panel.setText(
        panel.modeLabel,
        panel.tr("Mode: {mode} ({from})", { mode: panel.tr(modeName(panel.karaoke ? "karaoke" : "playlist")), from })
      );
      panel.setText(panel.modeSwitchBtn, panel.tr("Switch to {mode}", { mode: panel.tr(panel.karaoke ? "Playlist" : "Karaoke") }));
      panel.display(panel.modeDefaultBtn, !!override);
      panel.setText(panel.modeDefaultBtn, panel.tr("Use Snippet Default ({mode})", { mode: panel.tr(modeName(def)) }));
    }
    panel.setText(
      panel.controlHostLabel,
      player.host ? `♛ ${host ? panel.tr("You are the host") : panel.tr("Host: {name}", { name: player.host.name || panel.tr("Someone") })}` : panel.tr("Connecting..."),
      true
    );
    const takeOverShown = !host && !!player.host && !!player.canTakeOver;
    panel.display(panel.takeOverBtn, takeOverShown);
    panel.display(panel.adminTakeOverBtn, !host && !takeOverShown);
    const levelColours = Object.fromEntries(controlLevels(panel).map((l) => [l[0], l[2]]));
    for (const [lvl, c] of Object.entries(panel.controlCards || {})) {
      if (!c) continue;
      const key = lvl;
      const on = key === level;
      panel.setStyle(c.card, "backgroundColor", on ? levelColours[key] : "rgb(50, 50, 56)");
      panel.setStyle(c.card, "borderColor", on ? "#ffffff" : "rgba(0,0,0,0)");
    }
    for (const [lvl, chip] of Object.entries(panel.infoLevelChips || {})) {
      if (chip) panel.setStyle(chip, "backgroundColor", levelColours[lvl]);
    }
    panel.setText(
      panel.controlNote,
      host ? "Press one to change it. It shows on the padlock at the top for everyone." : player.canTakeOver ? "Only the host can change this. Press Take Over to become the host." : "Only the host can change this. A space admin can press Admin Take Over to become the host."
    );
    panel.display(panel.hostSection, host);
    panel.display(panel.lyricsSection, !!lyricsSong(panel));
    (panel.searchOptionChips || []).forEach((chip) => panel.display(chip, panel.searchSource === "youtube"));
    if (panel.karaoke) {
      setOnOff(panel, panel.autoAdvanceBtn, !!player.autoAdvance);
    } else {
      setOnOff(panel, panel.votingBtn, !!player.canVote);
      panel.display(panel.clearBtn, host && hasPlaylist);
      panel.display(panel.shuffleBtn, host && hasPlaylist);
      panel.display(panel.savePlaylistBtn, host && hasPlaylist);
      panel.display(panel.savePlaylistNote, host && hasPlaylist);
      panel.display(panel.loadDefaultBtn, host && !hasPlaylist && !!panel.core.params.playlist);
    }
  }

  // src/playlist-panel/render-prompts.ts
  function renderPrompts(panel, host, onSearch) {
    const bo = panel.browseOffer;
    panel.display(panel.browseOfferRow, !!bo);
    if (bo) {
      const bad = bo.check === "bad";
      panel.setText(
        panel.browseOfferLabel,
        bad ? panel.tr(`"{title}" can't play here.`, { title: bo.title }) : panel.tr(bo.kind === "series" ? 'In the browser: "{title}" (series)' : 'In the browser: "{title}"', { title: bo.title })
      );
      const ready2 = !bad && bo.check !== "checking";
      panel.display(panel.browseNowBtn, ready2 && bo.kind !== "series" && bo.kind !== "album" && host && !panel.karaoke);
      panel.display(panel.browseAddBtn, ready2 && bo.kind !== "series" && bo.kind !== "album" && (!!panel.karaoke || canAdd(panel) || addWaits(panel)));
      panel.setText(panel.browseEpisodesBtn, bo.kind === "album" ? "♪ Pick Songs" : "▼ Episodes");
      panel.display(panel.browseEpisodesBtn, bo.kind === "series" || bo.kind === "album");
    }
    if (panel.browseBtn) {
      const isOpen = !!panel.siteBrowser || !!panel.browseOpening;
      panel.display(panel.browseBtn, onSearch && canBrowse(panel) && (BROWSE_SITES.includes(panel.searchSource) || isOpen));
      panel.setText(panel.browseBtn, isOpen ? "✕ Close Browser" : "@fvp:web Browse");
    }
    if (panel.moveBrowseBtn) {
      panel.display(panel.searchGoBtn, !panel.siteBrowser);
      panel.display(panel.moveBrowseBtn, !!panel.siteBrowser);
    }
    const pl = panel.pendingList;
    panel.display(panel.listPromptRow, !!pl);
    if (pl) {
      const data = panel.listData.get(pl.id);
      const name = data && data.state === "ready" && data.title || (typeof panel.core.listLabel === "function" ? panel.core.listLabel(pl.id) : "playlist");
      const size = data && data.state === "ready" ? ` (${panel.tr("{count} videos", { count: data.items.length })})` : data && data.state === "loading" ? ` (${panel.tr("loading...")})` : "";
      const can = host ? "" : canAdd(panel) ? " Only the host can replace the playlist." : " The player is locked: you can save it for yourself.";
      const failed = !!data && data.state === "error";
      panel.setText(
        panel.listPromptLabel,
        failed ? panel.tr("That link isn't a playlist or video this player can use: {error}", { error: data.error }) : panel.tr(
          "That's a playlist: {name}{size}. Replace the playlist, add it all to the end, or save it to Lists (for everyone here, or just for you)?",
          { name, size }
        ) + (can ? " " + panel.tr(can.trim()) : "")
      );
      const device = !!(data && data.state === "ready" && data.device) || readingHere(panel, pl.id);
      panel.display(panel.promptReplaceBtn, host && !failed && !device);
      panel.display(panel.promptAppendBtn, canAdd(panel) && !failed && !readingHere(panel, pl.id));
      panel.display(panel.promptShareBtn, canAdd(panel) && !failed && !device);
      panel.display(panel.promptSaveBtn, !failed);
      panel.display(panel.promptVideoBtn, pl.video && (canAdd(panel) || addWaits(panel)));
    }
  }

  // src/playlist-panel/render-rows.ts
  function thumbUrl(panel, url, link2) {
    const fromThumb = /^https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{11})\//.exec(String(url || ""));
    const id = fromThumb && fromThumb[1] || (link2 && panel.core.getId ? panel.core.getId(link2) : null);
    let out = id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : String(url || "");
    if (!id && /^https:\/\/canvas-lb\.tubitv\.com\//.test(out) && panel.core.hostUrl) {
      out = `${panel.core.getProtocol()}://${panel.core.hostUrl}/api/tubi-picture?u=${encodeURIComponent(out)}`;
    }
    if (!/^https?:\/\//.test(out)) return out;
    return `${out}${out.includes("?") ? "&" : "?"}fvp=${THUMB_VISIT}`;
  }
  function setThumb(panel, slot, url, link2) {
    const resolved = thumbUrl(panel, url, link2);
    if (slot.thumbIcon) {
      const icon = resolved ? "" : slot.isList ? "bookmark" : "videocam";
      if (icon && changed(panel, slot.thumbIcon, "icon", icon)) slot.thumbIcon.icon = icon;
      panel.display(slot.thumbIcon, !!icon);
    }
    const safe = resolved ? String(resolved).replace(/["\\\n\r]/g, "") : "";
    const value = safe ? `url("${safe}")` : "none";
    if (!changed(panel, slot.thumb, "backgroundImage", value)) return;
    slot.thumb.SetStyles({ backgroundImage: value });
    reapplyThumbsSoon(panel);
  }
  function reapplyThumbsSoon(panel) {
    (panel.thumbTimers || []).forEach((t) => clearTimeout(t));
    panel.thumbTimers = [];
    for (const delay of [1500, 5e3]) {
      (panel.rows || []).forEach((slot, k) => {
        panel.thumbTimers.push(
          setTimeout(() => {
            if (panel.destroyed) return;
            const r = panel.cache.get(slot.row);
            if (r && r.display === "none") return;
            const c = panel.cache.get(slot.thumb);
            const value = c && c.backgroundImage;
            if (typeof value !== "string" || !value) return;
            try {
              slot.thumb.SetStyles({ backgroundImage: value });
            } catch (e) {
            }
          }, delay + k * 150)
        );
      });
    }
  }
  function setButtons(panel, slot, defs) {
    for (let b = 0; b < slot.buttons.length; b++) {
      const d = defs[b];
      const btn = slot.buttons[b];
      panel.display(btn, !!d);
      slot.actions[b] = d ? d.fn : null;
      slot.tips[b] = d ? d.tip : "";
      if (d) {
        panel.setText(btn, d.text);
        panel.setStyle(btn, "backgroundColor", d.color || "#455a64");
      }
    }
  }
  function fillPlaylistRow(panel, slot, v, i, player, host) {
    const isCurrent = player.currentTrack === i;
    const by = v.user && v.user.name ? v.user.name : panel.tr("Unknown");
    const showVotes = !!player.canVote && !isCurrent;
    panel.display(slot.votes, showVotes);
    const n = String(v.votes || 0);
    if (showVotes && changed(panel, slot.votes, "count", n)) slot.votes.count = n;
    panel.setStyle(slot.row, "backgroundColor", isCurrent ? "#3949ab" : i % 2 === 0 ? "#2a2a33" : "#31313c");
    panel.setText(slot.title, `${i + 1}. ${v.title || panel.tr("Untitled")}`, true);
    const dur = v.duration ? timeCode(v.duration / 1e3) : "";
    setRowLines(panel, slot, [isCurrent ? panel.tr(player.repeat ? "Now playing, on repeat" : "Now playing") : "", panel.tr("Added by {name}", { name: by })], dur);
    setThumb(panel, slot, v.thumbnail, v.link);
    const defs = [];
    if (!isCurrent) {
      if (host) defs.push({ text: "▶", tip: TIPS.rowPlay, color: "#2e7d32", fn: () => {
        send(panel, Commands.SET_TRACK, { index: i, link: v.link });
      } });
      if (player.canVote) {
        defs.push({ text: "▲", tip: TIPS.voteUp, fn: () => {
          send(panel, Commands.UP_VOTE, v.link);
        } });
        defs.push({ text: "▼", tip: TIPS.voteDown, fn: () => {
          send(panel, Commands.DOWN_VOTE, v.link);
        } });
      } else if (host) {
        const len = (player.playlist || []).length;
        const now = typeof player.currentTrack === "number" ? player.currentTrack : 0;
        if (i !== (now + 1) % len) {
          defs.push({
            text: "▶|",
            tip: TIPS.rowNext,
            fn: () => {
              if (send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, next: true })) panel.setStatus(`"${v.title}" plays next`);
            }
          });
        }
        if (i > 0) defs.push({ text: "⬆", tip: TIPS.up, fn: () => {
          send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, index: i - 1 });
        } });
        if (i < len - 1) defs.push({ text: "⬇", tip: TIPS.down, fn: () => {
          send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, index: i + 1 });
        } });
      }
      if (host) defs.push({ text: "✕", tip: TIPS.remove, color: "#c62828", fn: () => {
        send(panel, Commands.REMOVE_PLAYLIST_ITEM, { index: i, link: v.link });
      } });
    }
    setButtons(panel, slot, defs);
  }
  function fillWaitingRow(panel, slot, w, host) {
    const v = w.v || {};
    const me = !!(window.user && w.id === window.user.id);
    panel.setStyle(slot.row, "backgroundColor", "#4a3f1e");
    panel.setText(slot.title, v.title || panel.tr("Untitled"), true);
    const dur = v.duration ? timeCode(v.duration / 1e3) : "";
    setRowLines(
      panel,
      slot,
      [panel.tr("Waiting for the host to approve"), me ? panel.tr("added by you") : panel.tr("added by {name}", { name: w.name || panel.tr("someone") })],
      dur
    );
    setThumb(panel, slot, v.thumbnail, v.link);
    const defs = [];
    if (host) defs.push({ text: "✓", tip: TIPS.approve, color: "#2e7d32", fn: () => {
      send(panel, Commands.APPROVE_VIDEO, v.link);
    } });
    if (host || me) defs.push({ text: "✕", tip: host ? TIPS.reject : TIPS.takeBack, color: "#c62828", fn: () => {
      send(panel, Commands.REJECT_VIDEO, v.link);
    } });
    setButtons(panel, slot, defs);
  }
  function fillSingerRow(panel, slot, s, i, singers, host) {
    const me = !!(window.user && s.id === window.user.id);
    const v = s.v || {};
    const waiting = s.a === false;
    panel.setStyle(slot.row, "backgroundColor", waiting ? "#4a3f1e" : me ? "#2e4a3a" : i % 2 === 0 ? "#2a2a33" : "#31313c");
    panel.setText(slot.title, `${i + 1}. ${s.name || panel.tr("Someone")}${me ? ` (${panel.tr("you")})` : ""}`, true);
    const dur = v.duration ? timeCode(v.duration / 1e3) : "";
    setRowLines(
      panel,
      slot,
      [`${waiting ? panel.tr("Waiting for the host to approve") + ":  " : panel.tr("will sing") + " "}${v.title || panel.tr("a song")}`],
      dur
    );
    setThumb(panel, slot, v.thumbnail, v.link);
    const defs = [];
    if (waiting) {
      if (host) {
        defs.push({ text: "✓", tip: TIPS.approve, color: "#2e7d32", fn: () => {
          send(panel, Commands.APPROVE_SINGER, s.id);
        } });
        defs.push({ text: "✕", tip: TIPS.reject, color: "#c62828", fn: () => {
          send(panel, Commands.REMOVE_FROM_PLAYERS, s.id);
        } });
      } else if (me) {
        defs.push({ text: "✕ Leave", tip: TIPS.leave, color: "#c62828", fn: () => {
          send(panel, Commands.REMOVE_FROM_PLAYERS, s.id);
        } });
      }
    } else {
      const p = panel.core.player || {};
      const next = singers.find((x) => x.a !== false);
      const playing = !!(p.playlist && p.playlist.length);
      if (host || me && next === s && !p.locked && !playing) {
        defs.push({
          text: "▶ Sing",
          tip: TIPS.startSong,
          color: "#2e7d32",
          fn: () => {
            stopPreview(panel, true);
            send(panel, Commands.PLAY_KARAOKE_TRACK, host && next !== s ? { userId: s.id } : null);
          }
        });
      }
      if (host || me) {
        defs.push({ text: me ? "✕ Leave" : "✕", tip: me ? TIPS.leave : TIPS.removeSinger, color: "#c62828", fn: () => {
          send(panel, Commands.REMOVE_FROM_PLAYERS, s.id);
        } });
      }
    }
    if (host) {
      if (i > 0) defs.push({ text: "⬆", tip: TIPS.up, fn: () => {
        send(panel, Commands.MOVE_SINGER, { userId: s.id, direction: "up" });
      } });
      if (i < singers.length - 1) defs.push({ text: "⬇", tip: TIPS.down, fn: () => {
        send(panel, Commands.MOVE_SINGER, { userId: s.id, direction: "down" });
      } });
    }
    setButtons(panel, slot, defs.slice(0, 4));
  }
  function fillSearchRow(panel, slot, v, host, inPlaylist) {
    const added = !panel.karaoke && !!inPlaylist && inPlaylist.has(v.link);
    const waits = !panel.karaoke && !added && !!panel.waitingLinks && panel.waitingLinks.has(v.link);
    const previewing = panel.karaoke && isPreviewing(panel, v);
    panel.setStyle(slot.row, "backgroundColor", previewing ? "#1e3a5f" : added ? "#1b3a2a" : "#2a2a33");
    panel.setText(slot.title, v.title || panel.tr("Untitled"), true);
    const channel = v.channel && v.channel.name ? v.channel.name : "";
    const dur = typeof v.duration === "number" && v.duration > 0 ? timeCode(v.duration / 1e3) : "";
    setRowLines(
      panel,
      slot,
      [panel.tr(previewing ? "Previewing on your screen" : added ? "In the playlist" : waits ? "Waiting for the host" : ""), channel],
      dur
    );
    setThumb(panel, slot, v.thumbnail, v.link);
    if (panel.karaoke) {
      const defs2 = [
        {
          text: previewing ? "■ Stop" : "▶ Preview",
          tip: previewing ? TIPS.previewStop : TIPS.preview,
          color: previewing ? "#c62828" : "#00838f",
          fn: () => previewSong(panel, v)
        }
      ];
      if (!isInQueue(panel)) defs2.push({ text: "♪ Sing It", tip: TIPS.sing, color: "#2e7d32", fn: () => singIt(panel, v) });
      setButtons(panel, slot, defs2);
      return;
    }
    const media = window.MediaSources ? MediaSources.detect(v.link) : null;
    if (media && media.type === "tubi" && media.kind === "series") {
      setButtons(panel, slot, [{ text: "▼ Episodes", tip: TIPS.episodes, color: "#6a1b9a", fn: () => showEpisodes(panel, v.link) }]);
      return;
    }
    const defs = [];
    if (host) {
      defs.push({
        text: "▶ Now",
        tip: TIPS.rowPlay,
        color: "#2e7d32",
        fn: () => {
          send(panel, Commands.ADD_AND_PLAY, v);
          setTab(panel, "playlist");
        }
      });
    }
    if (!added && !waits && (canAdd(panel) || addWaits(panel))) defs.push({ text: "+ Add", tip: addWaits(panel) ? TIPS.rowAsk : TIPS.rowAdd, fn: () => addVideo(panel, v) });
    if (host) {
      defs.push({
        text: "▶| Next",
        tip: TIPS.rowNext,
        fn: () => {
          send(panel, Commands.ADD_AND_PLAY_NEXT, v);
          panel.setStatus(`"${v.title}" plays next`);
        }
      });
    }
    setButtons(panel, slot, defs);
  }
  function fillListRow(panel, slot, list, host, allowAdd) {
    const data = panel.listData.get(list.id) || { state: "none" };
    const isOpen = panel.openListId === list.id;
    panel.setStyle(slot.row, "backgroundColor", isOpen ? "#283593" : "#37474f");
    const name = !list.room && data.state === "ready" && data.title || list.label;
    const tagWord = list.isDefault ? panel.tr("default") : list.room ? panel.tr("temporary") : list.shared ? panel.tr("shared") : list.user ? panel.tr("mine") : "";
    const tag = tagWord ? ` (${tagWord})` : "";
    panel.setText(slot.title, `${name}${tag}`, true);
    let sub;
    if (data.state === "loading") sub = panel.tr("Loading...");
    else if (data.state === "error") sub = data.error;
    else if (data.state === "ready") {
      const n = data.items.length;
      sub = `${panel.tr(n === 1 ? "{count} video" : "{count} videos", { count: n })}${data.truncated ? ` (${panel.tr("the first ones")})` : ""}${data.skipped ? `, ${panel.tr("{count} skipped", { count: data.skipped })}` : ""}`;
      if (data.partial) {
        sub += ` (${data.device ? panel.tr("incomplete: + All adds the ones listed") : panel.tr("incomplete: some episodes may be missing")})`;
      }
    } else {
      sub = panel.tr("Press Open to see what is in it");
    }
    if (list.room) sub += `  -  ${panel.tr("any host can remove it")}`;
    if (list.shared && list.by) sub += `  -  ${panel.tr("saved by {name}", { name: list.by })}`;
    setRowLines(panel, slot, [sub], "");
    const first = data.state === "ready" && data.items[0];
    setThumb(panel, slot, first ? first.thumbnail : "", first ? first.link : "");
    const isDevice = data.state === "ready" && !!data.device;
    const defs = [{ text: isOpen ? "▲ Close" : "▼ Open", tip: isOpen ? TIPS.listClose : TIPS.listOpen, color: "#455a64", fn: () => toggleList(panel, list.id) }];
    if (data.state === "error") defs.push({ text: "↻ Retry", tip: TIPS.listRetry, fn: () => requestList(panel, list.id, true) });
    else {
      const reading = readingHere(panel, list.id);
      if (allowAdd && !reading) defs.push({ text: "+ All", tip: TIPS.listAppend, fn: () => appendList(panel, list.id) });
      if (host && !list.user && !isDevice && !reading) {
        defs.push({ text: "⇄ Replace", tip: TIPS.listReplace, color: "#2e7d32", fn: () => replaceWithList(panel, list.id) });
      }
    }
    if (list.shared) {
      if (list.room ? host : allowAdd) defs.push({ text: "✕", tip: TIPS.listRemoveAll, color: "#c62828", fn: () => unshareList(panel, list) });
    } else if (list.user) {
      if (allowAdd && data.state !== "error" && !isDevice && !readingHere(panel, list.id)) {
        defs.push({ text: "★ Share", tip: TIPS.listShare, color: "#6a1b9a", fn: () => shareList(panel, list.id) });
      }
      defs.push({ text: "✕", tip: TIPS.listRemove, color: "#c62828", fn: () => removeList(panel, list.id) });
    } else if (panel.extraLists.some((l) => l.id === list.id)) {
      defs.push({ text: "✕", tip: TIPS.listRemove, color: "#c62828", fn: () => removeExtraList(panel, list.id) });
    }
    if (data.state === "ready" && data.partial && defs.length < slot.buttons.length) {
      defs.splice(1, 0, { text: "↻ Retry", tip: TIPS.listRetry, fn: () => requestList(panel, list.id, true) });
    }
    setButtons(panel, slot, defs);
  }
  function fillListItemRow(panel, slot, entry, host, allowAdd, inPlaylist) {
    const v = entry.item;
    const added = !!inPlaylist && inPlaylist.has(v.link);
    const waits = !added && !!panel.waitingLinks && panel.waitingLinks.has(v.link);
    panel.setStyle(slot.row, "backgroundColor", entry.index % 2 === 0 ? "#2a2a33" : "#31313c");
    panel.setText(slot.title, `    ${entry.index + 1}. ${v.title || panel.tr("Untitled")}`, true);
    const dur = v.duration ? timeCode(v.duration / 1e3) : "";
    setRowLines(panel, slot, [panel.tr(added ? "In the playlist" : waits ? "Waiting for the host" : ""), panel.tr(sourceName(v.link))], dur);
    setThumb(panel, slot, v.thumbnail, v.link);
    const defs = [];
    if ((allowAdd || addWaits(panel)) && !added && !waits) defs.push({ text: "+ Add", tip: addWaits(panel) ? TIPS.rowAsk : TIPS.rowAdd, fn: () => addVideo(panel, v) });
    if (host && added) {
      defs.push({
        text: "▶",
        tip: TIPS.rowPlay,
        color: "#2e7d32",
        fn: () => {
          const p = panel.core.player;
          const i = p && p.playlist ? p.playlist.findIndex((x) => x.link === v.link) : -1;
          if (i >= 0) send(panel, Commands.SET_TRACK, { index: i, link: v.link });
        }
      });
    } else if (host) {
      defs.push({
        text: "▶ Now",
        tip: TIPS.rowPlay,
        color: "#2e7d32",
        fn: () => {
          send(panel, Commands.ADD_AND_PLAY, v);
          panel.setStatus(`Playing "${v.title}"`);
        }
      });
      defs.push({
        text: "▶| Next",
        tip: TIPS.rowNext,
        fn: () => {
          send(panel, Commands.ADD_AND_PLAY_NEXT, v);
          panel.setStatus(`"${v.title}" plays next`);
        }
      });
    }
    setButtons(panel, slot, defs);
  }

  // src/playlist-panel/render-list.ts
  function isWaitingItem(item) {
    return "waiting" in item && item.waiting === true;
  }
  function renderTabs(panel, playlist, list, hasPlaylist, onSearch, onLists) {
    const waitingCount = panel.karaoke ? 0 : list.length - playlist.length;
    const firstCount = `(${panel.karaoke ? list.length : playlist.length}${waitingCount ? `+${waitingCount}` : ""})`;
    {
      const lists = panel.karaoke ? null : getLists(panel);
      const clean = (t) => String(t).replace(/[;:]/g, " ");
      const up = (t) => clean(t).toLocaleUpperCase();
      const choices = [`playlist:${up(`${panel.tr(panel.karaoke ? "Singers" : "Playlist")} ${firstCount}`)}`];
      if (lists) choices.push(`lists:${up(`${panel.tr("Lists")}${lists.length ? ` (${lists.length})` : ""}`)}`);
      const searchName = up(panel.tr(panel.karaoke ? "Search Songs" : "Search"));
      choices.push(`search:${searchName}`);
      panel.setText(
        panel.searchNudgeBtn,
        `${panel.tr(panel.karaoke ? "Press {search} above to find a song" : "Press {search} above to find a video", { search: searchName })}`,
        true
      );
      const joined = choices.join(";");
      if (panel.kitTabs && panel.kitTabsChoices !== joined) {
        panel.kitTabsChoices = joined;
        panel.kitTabs.choices = joined;
      }
      const v = onSearch ? "search" : onLists ? "lists" : "playlist";
      if (panel.kitTabs && changed(panel, panel.kitTabs, "value", v)) panel.kitTabs.value = v;
    }
    const find = finding(panel);
    panel.display(panel.kitTabs, !find);
    panel.display(panel.tabsSpacer, !find);
    panel.display(panel.findRow, find);
    panel.display(panel.findBtn, !find && !onSearch && !onLists && hasPlaylist);
    if (panel.nowBtn) {
      panel.display(panel.nowBtn, !!(!find && !onSearch && hasPlaylist && (panel.tab !== "playlist" || list.length > pageSize())));
    }
    panel.display(panel.searchRow, onSearch);
    const nudge = !panel.searchFound && !onSearch;
    panel.display(panel.searchNudgeRow, nudge);
    pulseSearchNudge(panel, nudge && panel.view === "main");
    panel.display(panel.phoneCard, onSearch && !!panel.pasteCode);
    panel.display(panel.searchToolsRow, onSearch);
    const recent = panel.recentSearches;
    (panel.recentBtns || []).forEach((btn, k) => {
      panel.display(btn, k < recent.length);
      if (k < recent.length) panel.setText(btn, recent[k], true);
    });
    panel.display(panel.recentLabel, recent.length > 0);
    panel.display(panel.clearRecentBtn, recent.length > 0);
    panel.display(panel.clearResultsBtn, onSearch && (panel.searchResults.length > 0 || panel.searchHidden > 0 || !!panel.searchTimer));
  }
  function renderRows(panel, player, playlist, list, listItemsForTab, host, onSearch, onLists) {
    const size = pageSize();
    const pages = Math.max(1, Math.ceil(listItemsForTab.length / size));
    const start = Math.min(tabStart(panel), maxStart(listItemsForTab.length));
    setTabStart(panel, start);
    panel.setText(
      panel.pageLabel,
      listItemsForTab.length ? `${start + 1}-${Math.min(listItemsForTab.length, start + size)} / ${listItemsForTab.length}` : "0 / 0"
    );
    panel.display(panel.pageLabel, listItemsForTab.length > 0);
    panel.display(panel.prevPageBtn, pages > 1);
    panel.display(panel.nextPageBtn, pages > 1);
    panel.display(panel.firstPageBtn, pages > 2);
    panel.display(panel.lastPageBtn, pages > 2);
    const allowAdd = canAdd(panel);
    const inPlaylist = onLists || onSearch ? new Set(playlist.map((v) => v.link)) : null;
    panel.waitingLinks = new Set(list.filter(isWaitingItem).map((v) => v.v && v.v.link));
    const rows = panel.rows || [];
    const find = finding(panel);
    for (let k = 0; k < rows.length; k++) {
      const slot = rows[k];
      const i = start + k;
      const v = k < size ? listItemsForTab[i] : null;
      panel.display(slot.row, !!v);
      if (!v) continue;
      const isWait = !onLists && !onSearch && isWaitingItem(v);
      if (slot.votes && (onLists || onSearch || panel.karaoke || isWait)) panel.display(slot.votes, false);
      slot.isList = onLists && v.kind === "list";
      if (onLists) {
        const entry = v;
        if (entry.kind === "list") fillListRow(panel, slot, entry.list, host, allowAdd);
        else fillListItemRow(panel, slot, entry, host, allowAdd, inPlaylist);
      } else if (onSearch) {
        fillSearchRow(panel, slot, v, host, inPlaylist);
      } else if (panel.karaoke) {
        fillSingerRow(panel, slot, v, i, listItemsForTab, host);
      } else if (isWait) {
        fillWaitingRow(panel, slot, v, host);
      } else {
        fillPlaylistRow(panel, slot, v, find ? playlist.indexOf(v) : i, player, host);
      }
    }
  }
  function renderEmpty(panel, listItemsForTab, host, onSearch, onLists) {
    let empty = "";
    let literal = false;
    const sharing = !listItemsForTab.length && onSearch && !panel.karaoke && panel.searchSource === "screen";
    if (sharing) {
      const name = { name: "YOURNAME" };
      empty = [
        panel.tr("To share your PC's screen, open this page on the PC, with {name} changed to a name of your own (it can be anything):", name),
        SCREEN_SHARE_PUBLISH,
        panel.tr("Then search here for that name, or paste this link with {name} changed to the same name:", name),
        SCREEN_SHARE_WATCH
      ].join("\n\n");
      literal = true;
    } else if (!listItemsForTab.length) {
      if (onLists) {
        empty = "No saved lists. Paste a YouTube playlist or a list of links into Search and choose ★ Save for Everyone or ☆ Save for Me.";
      } else if (onSearch) {
        empty = panel.karaoke ? panel.tr("Search for a song above, or paste a link.") : panel.tr("Search {site} above, or paste a YouTube, Twitch, Vimeo or video link.", { site: SEARCH_SOURCES[panel.searchSource].label });
        literal = true;
      } else if (panel.karaoke) {
        empty = host ? "No singers yet. Use Search to pick a song and join the queue." : "No singers yet. Use Search to pick a song and join the queue. Whoever runs the karaoke should take over the player first: press the host name at the top, then Take Over.";
      } else if (finding(panel) && panel.findQuery) {
        empty = "Nothing in the playlist has those words.";
      } else {
        empty = "The playlist is empty. Use Search to add videos.";
      }
    }
    panel.setText(panel.emptyLabel, empty, literal);
    panel.display(panel.emptyLabel, !!empty);
    if (empty && panel.emptyLabel) {
      const icon = onLists ? "bookmark" : sharing ? "videocam" : onSearch ? "search" : panel.karaoke ? "mic" : finding(panel) ? "search" : "videocam";
      if (changed(panel, panel.emptyLabel, "icon", icon)) panel.emptyLabel.icon = icon;
    }
    const noVideos = !(panel.core.player && panel.core.player.playlist || []).length;
    panel.display(panel.emptyDefaultBtn, !onSearch && !onLists && !panel.karaoke && host && noVideos && !!panel.core.params.playlist);
    panel.display(panel.madeWithRow, onSearch && !listItemsForTab.length);
    const hidden = onSearch ? panel.searchHidden || 0 : 0;
    if (hidden) {
      panel.setText(
        panel.hiddenNote,
        panel.tr(
          hidden === 1 ? "{count} result hidden: it is for adults, and this world does not allow those." : "{count} results hidden: they are for adults, and this world does not allow those.",
          { count: hidden }
        )
      );
    }
    panel.display(panel.hiddenNote, hidden > 0);
  }

  // src/playlist-panel/render.ts
  function renderSoon(panel) {
    if (panel.renderTimer) return;
    panel.renderTimer = setTimeout(() => {
      panel.renderTimer = null;
      try {
        panel.render();
      } catch (e) {
        const err = e instanceof Error && e.stack ? e.stack : e;
        console.warn("[PlaylistPanel] Redraw failed:", err);
      }
    }, 100);
  }
  function render(panel) {
    if (!panel.built || !panel.visible) return;
    const player = panel.core.player || {};
    const playlist = player.playlist || [];
    const host = isHost(panel);
    if (panel.browseOffer && panel.siteBrowser && panel.browseOfferHost !== host) setBrowseOffer(panel, panel.browseOffer);
    const hasPlaylist = playlist.length > 0;
    const level = controlLevel(player);
    renderHeader(panel, player, host, level);
    const current = typeof player.currentTrack === "number" ? playlist[player.currentTrack] : void 0;
    renderNowPlaying(panel, player, playlist, current, host, hasPlaylist);
    const more = panel.view === "more";
    const info = panel.view === "info";
    const picking = panel.view === "lyrics";
    panel.display(panel.mainView, !more && !info && !picking);
    panel.display(panel.moreView, more);
    panel.display(panel.infoView, info);
    panel.display(panel.lyricsView, picking);
    const song = lyricsSong(panel);
    showLyricsList(panel, song);
    panel.display(panel.backBtn, more || info || picking);
    panel.display(panel.moreBtn, !more);
    panel.display(panel.infoBtn, !info);
    dropGoneReplacement(panel, playlist);
    const r = panel.pendingReplacement;
    panel.display(panel.noticeRow, !!r);
    if (r) {
      panel.setText(
        panel.noticeLabel,
        panel.tr(`Someone can't play "{original}". Replace it with "{alternative}"?`, {
          original: r.original.title || "",
          alternative: r.alternative.title || ""
        })
      );
    }
    panel.display(panel.replaceConfirmBtn, host);
    panel.display(panel.updateRow, updateOffered(panel));
    if (panel.previewRow) {
      const pv = panel.core.previewVideo;
      panel.display(panel.previewRow, !!pv);
      if (pv) {
        panel.setText(panel.previewLabel, panel.tr("Previewing on your screen: {title}", { title: pv.title || pv.link }), true);
        panel.display(panel.previewSingBtn, !isInQueue(panel));
      }
    }
    const seen = !!song && wantsLyrics(song, panel.core.lyrics, !!panel.karaoke);
    const feed = followLyrics(panel, seen ? song : void 0);
    const source = feed && feed.source;
    const shown = song || current;
    const shift = Number(shown && shown.lyrics && shown.lyrics.offset) || 0;
    const timing = panel.tr("Lyrics timing: {seconds}s", { seconds: `${shift > 0 ? "+" : ""}${shift}` });
    const shiftText = source ? `${source.from}  ·  ${timing}` : seen && source === null ? panel.tr("No timed lyrics were found for this song.") : timing;
    panel.setText(panel.lyricsShiftLabel, shiftText, true);
    panel.setText(panel.lyricsBarLabel, `♪ ${shiftText}`, true);
    panel.display(panel.lyricsBar, panel.karaoke && seen);
    panel.display(panel.previewLyricsRow, !!panel.core.previewVideo && seen);
    renderMore(panel, player, host, hasPlaylist, level);
    if (panel.karaoke && panel.tab === "lists") panel.tab = "playlist";
    const onSearch = panel.tab === "search";
    const onLists = panel.tab === "lists";
    const searching = onSearch && !more;
    panel.display(panel.nowCard, !searching);
    panel.display(panel.controlsRow, !searching);
    showSearchSource(panel);
    panel.display(panel.searchSpinner, onSearch && !!panel.searchTimer);
    renderPrompts(panel, host, onSearch);
    const list = listItems(panel);
    renderTabs(panel, playlist, list, hasPlaylist, onSearch, onLists);
    const listItemsForTab = onLists ? listEntries(panel) : onSearch ? panel.searchResults : shownItems(panel);
    renderRows(panel, player, playlist, list, listItemsForTab, host, onSearch, onLists);
    renderEmpty(panel, listItemsForTab, host, onSearch, onLists);
    showSourceGrid(panel, onSearch);
    renderTip(panel);
  }

  // src/playlist-panel/placement-open.ts
  async function toggle(panel, where) {
    if (!panel.built && !panel.failed) console.log("[PlaylistPanel] Still building, will open when ready.");
    await build(panel);
    if (panel.destroyed) return;
    if (panel.failed) {
      if (typeof panel.core.playlistUnavailable === "function") {
        panel.core.playlistUnavailable("failed");
      } else {
        console.warn("[PlaylistPanel] Cannot open the playlist panel: the panel failed to build.");
      }
      return;
    }
    let fresh = false;
    if (where === "front" && !(panel.places && panel.places[where])) {
      await panel.core.freshHeadPose();
      if (panel.destroyed) return;
      fresh = true;
    } else if (where === "singer") {
      await panel.core.freshHeadPose();
      if (panel.destroyed) return;
    }
    let want = "home";
    if (where && panel.places && panel.places[where]) want = where;
    else if (where === "front" && frontPose(panel, true)) want = "front";
    else if (where === "singer" && singerPose(panel)) want = "singer";
    if (panel.dragWrites) await Promise.resolve(panel.dragWrites).catch(() => {
    });
    if (panel.destroyed) return;
    if (panel.visible && panel.placement === want && want !== "front") return close(panel);
    if (panel.visible && want === "front" && panel.placement === "front" && !lookedAway(panel)) return close(panel);
    await place(panel, want, true, fresh);
    if (!panel.visible) await open(panel);
  }
  async function open(panel, keepView) {
    if (panel.destroyed) return;
    panel.visible = true;
    showContents(panel, true);
    followPlayer(panel);
    refresh(panel, false);
    if (!keepView) {
      panel.view = "main";
      if (panel.tab !== "playlist" && !panel.searchWhileClosed) {
        panel.tab = "playlist";
        resetScroll(panel);
      }
    }
    panel.searchWhileClosed = false;
    const player = panel.core.player;
    if (panel.tab === "playlist" && !panel.karaoke && player && typeof player.currentTrack === "number") {
      panel.page = currentStart(panel);
      resetScroll(panel);
    }
    panel.render();
    if (panel.view === "info") showLog(panel);
    if (panel.moverHidden && panel.places && panel.placement && panel.places[panel.placement]) await place(panel, panel.placement, false);
    if (panel.moverHidden && panel.placement === "front") await place(panel, "front", false);
    if (panel.moverHidden && panel.placement === "singer") await place(panel, "singer", false);
    if (panel.moverHidden) await place(panel, "home", false);
    await moveTo(panel, panel.shownPos);
    if (panel.tickTimer !== null) clearInterval(panel.tickTimer);
    panel.tickTimer = setInterval(() => updateTime(panel), 1e3);
  }
  async function close(panel) {
    stopPreview(panel, true);
    if (panel.siteBrowser || panel.browseOpening) closeBrowse(panel);
    if (panel.donateWindow || panel.donateOpening) closeDonate(panel);
    endPanelDrag(panel);
    if (panel.held && panel.mover && typeof panel.mover.ReleaseGrab === "function") {
      try {
        await panel.mover.ReleaseGrab();
      } catch (e) {
      }
    }
    panel.held = false;
    setKinematic(panel, true);
    panel.visible = false;
    hideTip(panel);
    followPlayer(panel);
    if (panel.tickTimer !== null) clearInterval(panel.tickTimer);
    panel.tickTimer = null;
    await moveTo(panel, panel.hiddenPos);
    if (panel.dragWrites) await panel.dragWrites.catch(() => {
    });
    if (panel.mover) {
      await setLocal(panel, panel.mover, new BS.Vector3(0, -1e3, 0), null);
      panel.moverHidden = true;
      stopDrift(panel);
    }
    if (!panel.visible) showContents(panel, false);
  }
  function showContents(panel, on) {
    try {
      panel.display(panel.themeRoot, on);
      panel.display(panel.dragBar, on);
    } catch (e) {
      console.warn(`[PlaylistPanel] Could not ${on ? "show" : "hide"} the panel's contents:`, e);
    }
  }

  // src/playlist-panel/drag-move.ts
  function startPanelDrag(panel, e) {
    if (panel.core.blocked || !panel.visible || panel.held || panel.placing || !panel.mover || panel.moverHidden || !panel.root) return;
    const d = { busy: true, moved: false, yaw: null, at: Date.now(), grabs: panel.grabs || 0, trigger: panel.lastTrigger };
    panel.panelDrag = d;
    showGrip(panel);
    d.pending = panel.dragWrites = Promise.resolve(panel.dragWrites).then(() => beginPanelDrag(panel, d, e)).catch(() => {
    }).then(() => {
      d.busy = false;
    });
  }
  async function beginPanelDrag(panel, d, e) {
    if (panel.panelDrag !== d) return;
    const local = moverLocalPose(panel);
    const r = panel.rootLocal;
    if (!local || !r || !panel.mover || !panel.root) {
      endPanelDrag(panel);
      return;
    }
    const rotLocal = qRotate(r.q, local.pos);
    const moverPos = [rotLocal[0] + r.pos[0], rotLocal[1] + r.pos[1], rotLocal[2] + r.pos[2]];
    const moverQ = qMul(r.q, local.q);
    d.start = { pos: moverPos.slice(), q: moverQ.slice() };
    const metresPerPx = (panel.panelWidthM || 0) / panel.W;
    const x = e && Number(e.clientX);
    const bx = Number.isFinite(x) ? Math.max(0, Math.min(DRAG_BAR_W, x)) : DRAG_BAR_W / 2;
    const grabOff = [Math.max(-0.5, Math.min(0.5, (bx - DRAG_BAR_W / 2) * metresPerPx)), panel.barY || 0, 0];
    const rotGrab = qRotate(moverQ, grabOff);
    const grab = [rotGrab[0] + moverPos[0], rotGrab[1] + moverPos[1], rotGrab[2] + moverPos[2]];
    d.grabOff = grabOff;
    const hand = panel.vr ? pickHand(panel, grab, d.trigger, d.at) : null;
    if (hand && panel.handPoses && panel.handPoses[hand]) {
      const h = panel.handPoses[hand];
      d.mode = "hand";
      d.hand = hand;
      d.local = qRotate(qInv(h.q), [grab[0] - h.pos[0], grab[1] - h.pos[1], grab[2] - h.pos[2]]);
    } else {
      const head = panel.core.headPose();
      if (!head || !head.position || !head.rotation) {
        endPanelDrag(panel);
        return;
      }
      const hp = v3(head.position);
      const hq = q4(head.rotation);
      const v = [grab[0] - hp[0], grab[1] - hp[1], grab[2] - hp[2]];
      d.mode = "head";
      const len = Math.hypot(v[0], v[1], v[2]);
      d.dist = len > 1e-6 ? len : 0.3;
      d.dir = len > 1e-6 ? qRotate(qInv(hq), [v[0] / len, v[1] / len, v[2] / len]) : [0, 0, 1];
      ensureCatchPlane(panel).catch((err) => console.warn("[PlaylistPanel] Could not make the drag screen:", err));
    }
    console.log(`[PlaylistPanel] Dragging by the bar, following the ${d.mode === "hand" ? `${hand} hand` : "head and cursor"}.`);
    const rootWas = { pos: r.pos.slice(), q: r.q.slice() };
    const moverWas = { pos: local.pos.slice(), q: local.q.slice() };
    const euler = (q) => qToEuler(q);
    const vec = (p) => new BS.Vector3(p[0], p[1], p[2]);
    const [root, mover] = await Promise.allSettled([
      setLocal(panel, panel.root, new BS.Vector3(0, 0, 0), new BS.Vector3(0, 0, 0)),
      setLocal(panel, panel.mover, vec(moverPos), euler(moverQ))
    ]);
    if (root.status === "fulfilled" && mover.status === "fulfilled") {
      if (panel.panelDrag === d) d.timer = setInterval(() => dragTick(panel), 33);
      return;
    }
    if (panel.held || (panel.grabs || 0) !== d.grabs) return;
    console.warn("[PlaylistPanel] Could not start the drag, so the panel stays where it was.");
    if (panel.panelDrag === d) endPanelDrag(panel);
    const ok = (rs) => rs.every((x2) => x2.status === "fulfilled" && x2.value !== false);
    const owned = () => !panel.held && (panel.grabs || 0) === d.grabs;
    const pos = await Promise.allSettled([
      setLocal(panel, panel.root, vec(rootWas.pos), null),
      setLocal(panel, panel.mover, vec(moverWas.pos), null)
    ]);
    if (!owned()) return;
    const rot = await Promise.allSettled([
      setLocal(panel, panel.root, null, euler(rootWas.q)),
      setLocal(panel, panel.mover, null, euler(moverWas.q))
    ]);
    if ((!ok(pos) || !ok(rot)) && owned()) panel.placement = null;
  }
  function dragTick(panel) {
    const d = panel.panelDrag;
    if (!d || d.busy || panel.destroyed || !d.grabOff) return;
    const head = panel.core.headPose();
    const hp = head && head.position ? v3(head.position) : null;
    let target;
    let plane = null;
    if (d.mode === "hand") {
      const h = panel.handPoses && d.hand ? panel.handPoses[d.hand] : void 0;
      if (!h || !d.local) return;
      const rh = qRotate(h.q, d.local);
      target = [rh[0] + h.pos[0], rh[1] + h.pos[1], rh[2] + h.pos[2]];
    } else {
      if (!hp || !head || !head.rotation || !d.dir || d.dist == null) return;
      const hq = q4(head.rotation);
      const rd = qRotate(hq, d.dir);
      target = [hp[0] + rd[0] * d.dist, hp[1] + rd[1] * d.dist, hp[2] + rd[2] * d.dist];
      if (panel.catchPlane) {
        const rp = qRotate(hq, [0, 0, CATCH_DEPTH_M]);
        plane = { pos: [rp[0] + hp[0], rp[1] + hp[1], rp[2] + hp[2]], q: hq, head: { pos: hp, q: hq } };
      }
    }
    if (hp) {
      const dx = target[0] - hp[0];
      const dz = target[2] - hp[2];
      if (Math.hypot(dx, dz) > 0.05) d.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
    }
    if (d.yaw == null) d.yaw = 0;
    const yaw = d.yaw;
    const q = qEuler([0, yaw, 0]);
    const rg = qRotate(q, d.grabOff);
    const pos = [target[0] - rg[0], target[1] - rg[1], target[2] - rg[2]];
    const last = d.last;
    const still = !!last && Math.hypot(pos[0] - last.pos[0], pos[1] - last.pos[1], pos[2] - last.pos[2]) < 2e-3 && Math.abs(yaw - last.yaw) < 0.5;
    if (still && !plane) return;
    d.busy = true;
    const writes = [];
    if (!still && panel.mover) {
      d.moved = true;
      const at = { pos, yaw };
      const base = last ? { pos: last.pos, q: qEuler([0, last.yaw, 0]) } : d.start;
      const posChanged = !base || Math.hypot(pos[0] - base.pos[0], pos[1] - base.pos[1], pos[2] - base.pos[2]) >= 2e-3;
      const dot = base ? Math.min(1, Math.abs(q[0] * base.q[0] + q[1] * base.q[1] + q[2] * base.q[2] + q[3] * base.q[3])) : 0;
      const rotChanged = !base || 2 * Math.acos(dot) * 180 / Math.PI >= 0.5;
      const mark = (hasChanged) => {
        if (hasChanged && (panel.grabs || 0) === d.grabs) panel.placement = "moved";
      };
      writes.push(
        setLocal(panel, panel.mover, new BS.Vector3(pos[0], pos[1], pos[2]), new BS.Vector3(0, yaw, 0), () => mark(posChanged)).then(
          () => {
            d.last = at;
            mark(posChanged || rotChanged);
          },
          (err) => {
            d.last = null;
            if (err && typeof err === "object" && err.fvpStep === "euler") mark(posChanged);
            throw err;
          }
        )
      );
    }
    if (plane && panel.catchPlane) {
      const targetPlane = plane;
      writes.push(
        setLocal(
          panel,
          panel.catchPlane,
          new BS.Vector3(targetPlane.pos[0], targetPlane.pos[1], targetPlane.pos[2]),
          qToEuler(targetPlane.q)
        ).then(
          () => {
            d.plane = targetPlane;
          },
          (err) => {
            d.plane = null;
            throw err;
          }
        )
      );
    }
    d.pending = panel.dragWrites = Promise.allSettled(writes).then(() => {
      d.busy = false;
    });
  }
  async function ensureCatchPlane(panel) {
    if (panel.catchPlane || panel.catchMaking) return;
    const UIClass = BS.UI || BS.BanterUI;
    if (!UIClass) return;
    panel.catchMaking = true;
    let go = null;
    try {
      const k = CATCH_W_M / (CATCH_PX / 100);
      go = await new BS.GameObject({
        name: "FireVPlayer_PlaylistDragScreen",
        localPosition: new BS.Vector3(0, -1e3, 0),
        localScale: new BS.Vector3(k, k, k)
      }).Async();
      if (panel.destroyed) {
        try {
          if (go.Destroy) go.Destroy();
        } catch (e) {
        }
        return;
      }
      panel.catchPlane = go;
      const ui = new UIClass(new BS.Vector2(CATCH_PX, CATCH_PX), false);
      const catchUi = await go.AddComponent(ui) || ui;
      if (panel.destroyed) {
        try {
          if (go.Destroy) go.Destroy();
        } catch (e) {
        }
        return;
      }
      if (typeof catchUi.SetBackgroundColor === "function") catchUi.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
      const el = await catchUi.CreateVisualElement();
      el.SetStyles({ width: "100%", height: "100%", backgroundColor: "rgba(0, 0, 0, 0.01)" });
      const m = CATCH_W_M / CATCH_PX;
      if (el.OnMouseMove) {
        el.OnMouseMove((e) => {
          const d = panel.panelDrag;
          const pl = d && d.plane;
          if (!d || d.mode !== "head" || !pl) return;
          const x = e && Number(e.clientX);
          const y = e && Number(e.clientY);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          const rw = qRotate(pl.q, [(x - CATCH_PX / 2) * m, -(y - CATCH_PX / 2) * m, 0]);
          const w = [rw[0] + pl.pos[0], rw[1] + pl.pos[1], rw[2] + pl.pos[2]];
          const v = [w[0] - pl.head.pos[0], w[1] - pl.head.pos[1], w[2] - pl.head.pos[2]];
          const len = Math.hypot(v[0], v[1], v[2]);
          if (len < 1e-6) return;
          d.dir = qRotate(qInv(pl.head.q), [v[0] / len, v[1] / len, v[2] / len]);
        });
      }
      if (el.OnMouseDown) {
        el.OnMouseDown((e) => {
          if (e && e.button) return;
          const d = panel.panelDrag;
          if (d && d.mode === "head" && Date.now() - d.at > 300) endPanelDrag(panel);
        });
      }
      if (typeof el.OnWheel === "function") {
        el.OnWheel((e) => {
          const d = panel.panelDrag;
          const dy = e && Number(e.deltaY);
          if (!d || d.mode !== "head" || !Number.isFinite(dy) || !dy || d.dist == null) return;
          d.dist = Math.max(0.4, Math.min(15, d.dist * Math.pow(1.1, -Math.sign(dy))));
        });
      }
    } catch (err) {
      if (go) {
        try {
          if (go.Destroy) go.Destroy();
        } catch (e) {
        }
      }
      if (panel.catchPlane === go) panel.catchPlane = null;
      throw err;
    } finally {
      panel.catchMaking = false;
    }
  }
  function endPanelDrag(panel) {
    const d = panel.panelDrag;
    if (!d) return;
    panel.panelDrag = null;
    panel.dragEndedAt = Date.now();
    if (d.timer) clearInterval(d.timer);
    showGrip(panel);
    Promise.resolve(panel.dragWrites).then(() => {
      const next = panel.panelDrag;
      if (panel.destroyed || !panel.catchPlane || next && next.mode === "head") return;
      const plane = panel.catchPlane;
      return setLocal(panel, plane, new BS.Vector3(0, -1e3, 0), null).catch((err) => {
        const now = panel.panelDrag;
        if (panel.catchPlane !== plane || now && now.mode === "head") return;
        console.warn("[PlaylistPanel] Could not hide the drag screen, so it is made again next time:", err);
        panel.catchPlane = null;
        try {
          if (plane.Destroy) plane.Destroy();
        } catch (e) {
        }
      });
    }).catch(() => {
    });
    if (d.moved && d.last) {
      const f = (n) => n.toFixed(2);
      console.log(
        `[PlaylistPanel] Dragged to ${f(d.last.pos[0])} ${f(d.last.pos[1])} ${f(d.last.pos[2])}, facing ${Math.round(d.last.yaw)} degrees.`
      );
    }
  }

  // src/playlist-panel/drag-hands.ts
  function localUid(panel) {
    const scene = panel.core.banterScene && panel.core.banterScene();
    return scene && scene.localUser && scene.localUser.uid || window.user && window.user.id || null;
  }
  async function setupHandMarkers(panel) {
    const scene = panel.core.banterScene && panel.core.banterScene();
    const uid = localUid(panel);
    const PN = BS.PN || BS.PropertyName;
    if (!scene || !uid || typeof scene.LegacyAttachObject !== "function" || !PN) return;
    if (!panel.onHandUserLeft && typeof scene.On === "function") {
      const onLeft = (e) => {
        if (e && e.detail && e.detail.isLocal) removeHandMarkers(panel);
      };
      const onJoined = (e) => {
        if (!(e && e.detail && e.detail.isLocal) || panel.destroyed) return;
        if (panel.handRejoinTimer) clearTimeout(panel.handRejoinTimer);
        panel.handRejoinTimer = setTimeout(
          () => setupHandMarkers(panel).catch((err) => console.warn("[PlaylistPanel] Could not follow the hands:", err)),
          5e3
        );
      };
      panel.onHandUserLeft = onLeft;
      panel.onHandUserJoined = onJoined;
      scene.On("user-left", panel.onHandUserLeft);
      scene.On("user-joined", panel.onHandUserJoined);
    }
    removeHandMarkers(panel);
    const gen = panel.handGen;
    const LAP = BS.LegacyAttachmentPosition || {};
    await new Promise((resolve) => setTimeout(resolve, 1e3));
    const sides = [
      ["left", LAP.LEFT_HAND !== void 0 ? LAP.LEFT_HAND : 2],
      ["right", LAP.RIGHT_HAND !== void 0 ? LAP.RIGHT_HAND : 3]
    ];
    for (const [side, attach] of sides) {
      if (panel.destroyed || panel.handGen !== gen) return;
      let go = null;
      try {
        go = await new BS.GameObject({ name: `FireVPlayer_PlaylistHand_${side}` }).Async();
        if (panel.destroyed || panel.handGen !== gen) {
          try {
            if (go.Destroy) go.Destroy();
          } catch (e) {
          }
          return;
        }
        panel.handMarkers.push(go);
        await scene.LegacyAttachObject(go, uid, attach);
        if (panel.destroyed || panel.handGen !== gen) return;
        (panel.handSides || (panel.handSides = /* @__PURE__ */ new Map())).set(go, side);
        watchHands(panel);
      } catch (e) {
        console.warn(`[PlaylistPanel] Could not follow the ${side} hand:`, e);
        if (go) {
          panel.handMarkers = (panel.handMarkers || []).filter((m) => m !== go);
          try {
            if (typeof go.Destroy === "function") go.Destroy();
          } catch (x) {
          }
        }
      }
    }
    console.log("[PlaylistPanel] Following the hands, for dragging the panel.");
  }
  function watchHands(panel) {
    const PN = BS.PN || BS.PropertyName;
    const on = !!panel.visible && !panel.destroyed;
    const watched = panel.handsWatched || (panel.handsWatched = /* @__PURE__ */ new Set());
    if (!on) panel.handPoses = {};
    for (const go of panel.handMarkers || []) {
      const side = panel.handSides && panel.handSides.get(go);
      if (!side || !PN || typeof go.WatchTransform !== "function" || watched.has(go) === on) continue;
      if (on) watched.add(go);
      else watched.delete(go);
      const gen = panel.handGen;
      const watch = go.WatchTransform.bind(go);
      Promise.resolve().then(
        () => watch(on ? [PN.position, PN.rotation] : [], (t) => {
          if (panel.handGen === gen && watched.has(go) && t && t.position && t.rotation) {
            panel.handPoses[side] = { pos: v3(t.position), q: q4(t.rotation) };
          }
        })
      ).catch((e) => {
        if (!on) return;
        watched.delete(go);
        console.warn(`[PlaylistPanel] Could not follow the ${side} hand:`, e);
      });
    }
  }
  function removeHandMarkers(panel) {
    panel.handGen = (panel.handGen || 0) + 1;
    if (panel.panelDrag && panel.panelDrag.mode === "hand") endPanelDrag(panel);
    for (const go of panel.handMarkers || []) {
      try {
        if (go && typeof go.Destroy === "function") go.Destroy();
      } catch (e) {
      }
    }
    panel.handMarkers = [];
    panel.handPoses = {};
    panel.handSides = /* @__PURE__ */ new Map();
    panel.handsWatched = /* @__PURE__ */ new Set();
  }
  function watchButtons(panel) {
    const scene = panel.core.banterScene && panel.core.banterScene();
    if (!scene || panel.onButtonPressed) return;
    const sideOf = (d) => {
      const HS = BS.HandSide;
      if (HS && d.side === HS.LEFT) return "left";
      if (HS && d.side === HS.RIGHT) return "right";
      if (d.side === "left" || d.side === "right") return d.side;
      return null;
    };
    const isTrigger = (d) => !!(BS.ButtonType && BS.ButtonType.TRIGGER !== void 0 && d.button === BS.ButtonType.TRIGGER);
    const onPressed = (e) => {
      const d = e && e.detail;
      if (!d) return;
      if (!panel.loggedButton) {
        panel.loggedButton = true;
        console.log("[PlaylistPanel] First controller button event:", JSON.stringify(d));
      }
      const side = sideOf(d);
      if (!side || !isTrigger(d)) return;
      panel.lastTrigger = { side, at: Date.now() };
      const drag = panel.panelDrag;
      if (drag && drag.mode === "hand" && drag.hand === side && Date.now() - drag.at > 400) endPanelDrag(panel);
    };
    panel.onButtonPressed = onPressed;
    panel.onButtonReleased = () => {
    };
    try {
      if (scene.On) {
        scene.On("button-pressed", panel.onButtonPressed);
        scene.On("button-released", panel.onButtonReleased);
      }
    } catch (e) {
    }
  }
  function pickHand(panel, grab, t = panel.lastTrigger, at = Date.now()) {
    const poses = panel.handPoses || {};
    if (t && at - t.at < 800 && (t.side === "left" || t.side === "right")) return poses[t.side] ? t.side : null;
    let best = null;
    let bestDot = -2;
    const sides = ["left", "right"];
    for (const side of sides) {
      const h = poses[side];
      if (!h) continue;
      const f = qRotate(h.q, [0, 0, 1]);
      const v = [grab[0] - h.pos[0], grab[1] - h.pos[1], grab[2] - h.pos[2]];
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      const dot = (f[0] * v[0] + f[1] * v[1] + f[2] * v[2]) / len;
      if (dot > bestDot) {
        bestDot = dot;
        best = side;
      }
    }
    return best;
  }

  // src/playlist-panel/drag-bar.ts
  async function buildDragBar(panel) {
    const UIClass = BS.UI || BS.BanterUI;
    if (!UIClass || !panel.mover) return;
    const s = (panel.panelWidthM || 0) / (panel.W / 100);
    panel.barObj = await withTimeout(
      new BS.GameObject({
        name: "FireVPlayer_PlaylistDragBar",
        parent: panel.mover,
        localPosition: new BS.Vector3(0, panel.barY || 0, 0),
        localScale: new BS.Vector3(s, s, s)
      }).Async(),
      15e3,
      "Creating the drag bar object"
    );
    checkAlive(panel);
    const ui = new UIClass(new BS.Vector2(DRAG_BAR_W, DRAG_BAR_H), false);
    const barUi = await withTimeout(panel.barObj.AddComponent(ui), 15e3, "Adding the drag bar UI") || ui;
    checkAlive(panel);
    if (typeof barUi.SetBackgroundColor === "function") barUi.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    const bar = panel.dragBar = await barUi.CreateVisualElement();
    bar.SetStyles({
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      width: "100%",
      height: "100%",
      backgroundColor: "rgba(0, 0, 0, 0)"
    });
    panel.dragGrip = await barUi.CreateVisualElement(bar);
    panel.dragGrip.SetStyles({ width: "340px", height: "18px", borderRadius: "9px", backgroundColor: DRAG_GRIP_IDLE });
    if (typeof bar.OnMouseDown !== "function") return;
    bar.OnMouseDown((e) => {
      if (e && e.button) return;
      if (Date.now() - (panel.dragEndedAt || 0) < 400) return;
      if (panel.panelDrag) {
        endPanelDrag(panel);
        return;
      }
      startPanelDrag(panel, e);
    });
    if (typeof bar.OnMouseEnter === "function" && typeof bar.OnMouseLeave === "function") {
      bar.OnMouseEnter(() => {
        panel.barHover = true;
        showGrip(panel);
      });
      bar.OnMouseLeave(() => {
        panel.barHover = false;
        showGrip(panel);
      });
    }
    watchButtons(panel);
    panel.core.isVR().then((vr) => {
      panel.vr = vr;
      if (panel.destroyed) return;
      if (vr) return setupHandMarkers(panel);
      return ensureCatchPlane(panel);
    }).catch((e) => console.warn("[PlaylistPanel] Could not follow the hands, so a drag in VR follows the head:", e));
    watchMover(panel);
    console.log("[PlaylistPanel] The bar under the panel drags it.");
  }
  function showGrip(panel) {
    const c = panel.panelDrag ? themeColour(panel, "accent") : panel.barHover ? DRAG_GRIP_HOVER : DRAG_GRIP_IDLE;
    try {
      if (panel.dragGrip) panel.dragGrip.SetStyles({ backgroundColor: c });
    } catch (e) {
    }
  }

  // src/playlist-panel/build-common.ts
  var GREY = "#455a64";
  function checkAlive(panel) {
    if (panel.destroyed) throw new Error("Panel destroyed during build");
  }

  // src/playlist-panel/build-objects.ts
  async function buildObjects(panel) {
    const p = panel.core.params;
    const screenPos = vec3(p.position, [0, 0, 0]);
    const screenRot = vec3(p.rotation, [0, 0, 0]);
    const screenScale = vec3(p.scale, [1, 1, 1]);
    const panelScale = parseFloat(String(p["playlist-panel-scale"] || "")) || 1;
    const panelWidthM = panel.panelWidthM = 1.4 * (panel.W / 1e3) * panelScale;
    const worldPos = vec3(p["playlist-panel-position"], null);
    const offset = worldPos || vec3(p["playlist-panel-offset"], [screenScale[0] * 0.5 + 0.1 + panelWidthM * 0.5, 0, 0.15]);
    const rot = vec3(p["playlist-panel-rotation"], worldPos ? screenRot : [0, -20, 0]);
    console.log("[PlaylistPanel] Building...");
    panel.root = await withTimeout(
      new BS.GameObject({
        name: "FireVPlayer_PlaylistRoot",
        localPosition: worldPos ? new BS.Vector3(0, 0, 0) : toUnityPos(screenPos),
        localEulerAngles: worldPos ? new BS.Vector3(0, 0, 0) : toUnityEuler(screenRot)
      }).Async(),
      15e3,
      "Creating the panel root object"
    );
    checkAlive(panel);
    panel.rootLocal = poseOf(worldPos ? [0, 0, 0] : toUnityPos(screenPos), worldPos ? [0, 0, 0] : toUnityEuler(screenRot));
    const UIClass = BS.UI || BS.BanterUI;
    const panelHeightM = panelWidthM * panel.H / panel.W;
    const barHalf = DRAG_BAR_H / 2 * panelWidthM / panel.W;
    const barBelow = 92e-4 + barHalf;
    panel.handleDrop = panelHeightM / 2 + Math.max(0.13, barBelow + barHalf + 0.014 + 0.045);
    panel.barY = panel.handleDrop - panelHeightM / 2 - barBelow;
    const moverRot = toUnityEuler(rot);
    const centre = toUnityPos(offset);
    const down = qRotate(qEuler(moverRot), [0, -panel.handleDrop, 0]);
    panel.home = {
      rootLocalPos: worldPos ? new BS.Vector3(0, 0, 0) : toUnityPos(screenPos),
      rootLocalRot: worldPos ? new BS.Vector3(0, 0, 0) : toUnityEuler(screenRot),
      moverPos: new BS.Vector3(centre.x + down[0], centre.y + down[1], centre.z + down[2]),
      moverRot
    };
    panel.places = {};
    const rowRot = (n) => {
      const raw = p[`button-${n}-rotation`];
      return vec3(!raw || raw === "0 0 0" ? p.rotation : raw, [0, 0, 0]);
    };
    for (const n of panel.core.extraButtonRowNumbers || []) {
      const placeItem = fixedPlace(panel, `playlist-panel-${n}-position`, `playlist-panel-${n}-rotation`, rowRot(n));
      if (placeItem) panel.places[`row${n}`] = placeItem;
    }
    const singerPlace = fixedPlace(panel, "singer-panel-position", "singer-panel-rotation", screenRot);
    if (singerPlace) panel.places.singer = singerPlace;
    panel.moverHidden = true;
    panel.placement = "home";
    panel.shownPos = new BS.Vector3(0, panel.handleDrop, 0);
    panel.hiddenPos = new BS.Vector3(0, -1e3, 0);
    panel.mover = await withTimeout(
      new BS.GameObject({
        name: "FireVPlayer_PlaylistMover",
        parent: panel.root,
        localPosition: new BS.Vector3(0, -1e3, 0),
        // out of sight until opened (moverHidden)
        localEulerAngles: panel.home.moverRot
      }).Async(),
      15e3,
      "Creating the panel mover object"
    );
    checkAlive(panel);
    const s = panelWidthM / (panel.W / 100);
    panel.panelObj = await withTimeout(
      new BS.GameObject({
        name: "FireVPlayer_PlaylistPanel",
        parent: panel.mover,
        localPosition: panel.hiddenPos,
        localScale: new BS.Vector3(s, s, s)
      }).Async(),
      15e3,
      "Creating the panel object"
    );
    checkAlive(panel);
    const ui = new UIClass(new BS.Vector2(panel.W, panel.H), false);
    panel.ui = await withTimeout(panel.panelObj.AddComponent(ui), 15e3, "Adding the UI panel component") || ui;
    checkAlive(panel);
    console.log("[PlaylistPanel] UI panel added, creating elements...");
    if (typeof panel.ui.SetBackgroundColor === "function") {
      panel.ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    }
    if (typeof panel.ui.CreateKitButton !== "function") throw new Error("This app has no UI Kit");
    if (panel.i18n) {
      try {
        console.log(
          `[PlaylistPanel] Device language: ${navigator.language} (${(navigator.languages || []).join(", ")}), saved: ${localStorage.getItem("fvpLanguage") || "none"}, using ${FvpI18n.savedLanguage()}.`
        );
      } catch (e) {
      }
      try {
        await withTimeout(panel.i18n.use(FvpI18n.savedLanguage()), 8e3, "Loading the panel language");
      } catch (e) {
        panel.i18n.cancel();
        console.warn("[PlaylistPanel] Staying in English:", e);
      }
    }
  }

  // src/playlist-panel/build-header.ts
  async function buildHeader(panel, rootEl, row) {
    const header = await row(rootEl);
    panel.titleLabel = await label(panel, header, panel.karaoke ? "Fire-V-Player Karaoke" : "Fire-V-Player", {
      fontSize: "26px",
      fontWeight: "bold",
      flexShrink: 0
    });
    panel.versionLabel = await label(panel, header, "", {
      fontSize: "18px",
      color: "#888888",
      marginLeft: "12px",
      flexGrow: 1,
      flexShrink: 1,
      minWidth: "0px",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    panel.hostChip = tip(panel, await button(panel, header, "", () => setView(panel, panel.view === "more" ? "main" : "more"), {
      backgroundColor: "#2e7d32",
      maxWidth: "340px",
      flexShrink: 1,
      minWidth: "0px",
      kitSize: "lg"
    }), TIPS.host);
    const headIcon = { backgroundColor: GREY, round: true, kitSize: "lg", marginLeft: "6px" };
    panel.backBtn = tip(panel, await button(panel, header, "↩ Back", () => setView(panel, "main"), {
      kitSize: "lg",
      kitVariant: "primary",
      marginLeft: "6px"
    }), TIPS.back);
    panel.display(panel.backBtn, false);
    panel.infoBtn = tip(panel, await button(
      panel,
      header,
      "ⓘ",
      () => setView(panel, panel.view === "info" ? "main" : "info"),
      Object.assign({}, headIcon, { kitVariant: "secondary" })
    ), TIPS.info);
    panel.moreBtn = tip(panel, await button(
      panel,
      header,
      "@settings",
      () => setView(panel, panel.view === "more" ? "main" : "more"),
      Object.assign({}, headIcon, { backgroundColor: "#2e7d32", kitVariant: "secondary" })
    ), TIPS.more);
    tip(panel, await button(panel, header, "✕", () => {
      close(panel);
    }, Object.assign({}, headIcon, { marginLeft: "14px", kitVariant: "ghost" })), TIPS.close);
  }

  // src/playlist-panel/build-now-playing.ts
  function addProgressSeek(panel, el) {
    if (typeof el.OnMouseDown !== "function") return;
    const canSeek = () => {
      const p = panel.core.player;
      return !panel.core.blocked && isHost(panel) && !!p && !!p.playlist && p.playlist.length > 0 && trackLength(panel) > 0;
    };
    const song = () => {
      const p = panel.core.player;
      const v = p && p.playlist && typeof p.currentTrack === "number" ? p.playlist[p.currentTrack] : void 0;
      return v ? `${panel.trackPlays || 0}|${p.currentTrack}|${v.link}` : null;
    };
    const stillOn = () => canSeek() && song() === panel.dragSong;
    const cancel = () => {
      panel.dragSeek = null;
      updateTime(panel);
    };
    const at = (e) => {
      const x = e && Number.isFinite(e.clientX) ? e.clientX : 0;
      const f = Math.min(1, Math.max(0, x / progressWidth(panel)));
      const range = liveRange(panel);
      if (range) return range.start + f * (range.end - range.start);
      const d = trackLength(panel);
      return Math.min(f * d, Math.max(0, d - 1));
    };
    const show = (t) => {
      const range = liveRange(panel);
      if (range) {
        setTimeText(panel, panel.core.liveTimeText(t, range, (s) => timeCode(s)));
        panel.setStyle(panel.progInner, "width", `${livePercent(t, range)}%`);
        return;
      }
      const d = trackLength(panel);
      setTimeText(panel, `${timeCode(t)} / ${timeCode(d)}`);
      panel.setStyle(panel.progInner, "width", `${Math.round(t / d * 200) / 2}%`);
    };
    const finish = () => {
      if (panel.dragSeek == null) return;
      const t = panel.dragSeek;
      if (!stillOn()) {
        cancel();
        return;
      }
      panel.dragSeek = null;
      const range = liveRange(panel);
      if (range && panel.core.atLivePoint(t, range)) {
        goLive(panel);
        return;
      }
      send(panel, Commands.SET_TIME, t);
      panel.setStatus(range ? `Going to ${timeCode(range.end - t)} before live` : `Seeking to ${timeCode(t)}`);
    };
    el.OnMouseDown((e) => {
      if (e && e.button) return;
      if (!canSeek()) {
        if (!panel.core.blocked && !isHost(panel)) panel.setStatus("Only the host can seek.");
        return;
      }
      panel.dragSong = song();
      panel.dragSeek = at(e);
      show(panel.dragSeek);
    });
    if (el.OnMouseMove) {
      el.OnMouseMove((e) => {
        if (panel.dragSeek == null) return;
        if (!stillOn()) {
          cancel();
          return;
        }
        panel.dragSeek = at(e);
        show(panel.dragSeek);
      });
    }
    if (el.OnMouseUp) {
      el.OnMouseUp((e) => {
        if (panel.dragSeek != null && stillOn()) panel.dragSeek = at(e);
        finish();
      });
    }
    if (el.OnMouseLeave) {
      el.OnMouseLeave(() => finish());
    }
  }
  async function buildNowPlaying(panel, rootEl, row) {
    const nowCard = panel.nowCard = await div(panel, rootEl, {
      display: "flex",
      flexDirection: "column",
      flexShrink: 0,
      backgroundColor: "#23232d",
      borderRadius: "14px",
      paddingLeft: "14px",
      paddingRight: "14px",
      paddingTop: "10px",
      paddingBottom: "12px",
      marginTop: "8px"
    });
    panel.nowTitle = await label(panel, nowCard, "Connecting...", {
      fontSize: "26px",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    panel.nowSong = await label(panel, nowCard, "", {
      fontSize: "22px",
      color: "#b3e5fc",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
      marginTop: "2px",
      display: "none"
    });
    const progRow = await div(panel, nowCard, { display: "flex", flexDirection: "row", alignItems: "center", marginTop: "4px" });
    panel.timeLabel = await label(panel, progRow, "", {
      fontSize: "20px",
      color: "#cccccc",
      width: `${TIME_WIDTH}px`,
      flexShrink: 0,
      whiteSpace: "nowrap"
    });
    const progHit = panel.progHit = await div(panel, progRow, {
      width: `${panel.W - PROGRESS_SPARE}px`,
      height: "36px",
      flexShrink: 0,
      marginLeft: "10px",
      display: "flex",
      flexDirection: "column",
      justifyContent: "center"
    });
    const bar = panel.ui.CreateKitProgressBar(progHit);
    bar.size = "md";
    bar.tone = "accent";
    bar.SetStyles({ flexShrink: 0 });
    panel.progInner = { fvpProgress: bar };
    addProgressSeek(panel, progHit);
    const controls = panel.controlsRow = await row(rootEl, { marginTop: "6px" });
    const sym = { minWidth: "64px", kitSize: "lg", kitIconSize: "lg", marginRight: "6px" };
    const symBtn = (text, fn, styles) => button(panel, controls, text, fn, Object.assign({}, sym, styles || {}));
    panel.prevTrackBtn = tip(panel, await symBtn("|◀", () => changeTrack(panel, -1)), TIPS.previous);
    if (panel.karaoke) {
      panel.restartBtn = tip(panel, await symBtn("|◀", () => {
        stopPreview(panel, true);
        send(panel, Commands.RESTART_SONG);
      }), TIPS.restart);
    }
    panel.rewBtn = tip(panel, await symBtn("◀◀", () => panel.core.back()), () => isHost(panel) && !panel.karaoke ? TIPS.backAll : TIPS.backMe);
    panel.pauseBtn = tip(panel, await symBtn("❚❚", () => {
      send(panel, Commands.TOGGLE_PAUSE);
    }), () => panel.core.player && panel.core.player.paused ? TIPS.play : TIPS.pause);
    panel.ffBtn = tip(panel, await symBtn("▶▶", () => panel.core.forward()), () => isHost(panel) && !panel.karaoke ? TIPS.forwardAll : TIPS.forwardMe);
    panel.nextTrackBtn = tip(panel, await symBtn("▶|", () => changeTrack(panel, 1)), TIPS.next);
    if (panel.karaoke) {
      panel.stopBtn = tip(panel, await symBtn(
        "■",
        () => {
          stopPreview(panel, true);
          send(panel, Commands.STOP);
        },
        { backgroundColor: "#c62828" }
      ), TIPS.stop);
    }
    tip(panel, await symBtn("↻", () => panel.core.reloadScreen(), { backgroundColor: "#5d4037" }), TIPS.reload);
    if (!panel.karaoke) {
      panel.repeatBtn = tip(panel, await symBtn("@fvp:repeat-one", () => toggleRepeat(panel), { display: "none" }), () => panel.core.player && panel.core.player.repeat ? TIPS.repeatOff : TIPS.repeat);
    }
    panel.goLiveBtn = tip(panel, await symBtn("Go Live", () => goLive(panel), { backgroundColor: "#c62828", display: "none" }), TIPS.goLive);
    await div(panel, controls, { flexGrow: 1 });
    const vol = { backgroundColor: GREY, kitSize: "lg", kitIconSize: "lg" };
    tip(panel, await button(panel, controls, "@fvp:volume-down", () => {
      panel.core.volume(false);
      panel.renderSoon();
    }, vol), TIPS.volumeDown);
    panel.volLabel = await label(panel, controls, "", { fontSize: "24px", width: "56px", textAlign: "center" });
    panel.volSlider = kitSlider(panel, controls, (v) => panel.core.setOwnVolume(v));
    if (panel.volSlider) panel.display(panel.volLabel, false);
    tip(panel, await button(panel, controls, "@volume-up", () => {
      panel.core.volume(true);
      panel.renderSoon();
    }, vol), TIPS.volumeUp);
    panel.muteBtn = tip(panel, await button(panel, controls, "@volume-off", () => {
      panel.core.mute();
      panel.renderSoon();
    }, vol), () => panel.core.params.mute === "true" ? TIPS.unmute : TIPS.mute);
  }

  // src/playlist-panel/build-prompts.ts
  async function buildPrompts(panel, rootEl, row) {
    panel.noticeRow = await row(rootEl, {
      marginTop: "6px",
      backgroundColor: "#4e342e",
      borderRadius: "10px",
      paddingLeft: "10px",
      paddingRight: "6px"
    });
    panel.noticeLabel = await label(panel, panel.noticeRow, "", { fontSize: "18px", flexGrow: 1, flexShrink: 1, whiteSpace: "normal" });
    panel.replaceConfirmBtn = tip(panel, await button(panel, panel.noticeRow, "⇄ Replace", () => confirmReplace(panel), { backgroundColor: "#2e7d32" }), TIPS.replace);
    tip(panel, await button(panel, panel.noticeRow, "✕", () => dismissReplace(panel), { backgroundColor: "#c62828" }), TIPS.replaceNo);
    panel.updateRow = await row(rootEl, {
      display: "none",
      marginTop: "6px",
      backgroundColor: "#1e3a5f",
      borderRadius: "10px",
      paddingLeft: "10px",
      paddingRight: "6px"
    });
    await label(panel, panel.updateRow, "The player has been updated. Update yours now? You stay in the space, and the video restarts on your screen only.", {
      fontSize: "18px",
      flexGrow: 1,
      flexShrink: 1,
      whiteSpace: "normal"
    });
    tip(panel, await button(panel, panel.updateRow, "Update Now", () => {
      updateNow(panel);
    }, { backgroundColor: "#2e7d32" }), TIPS.updateNow);
    tip(panel, await button(panel, panel.updateRow, "✕", () => updateLater(panel), { backgroundColor: "#c62828" }), TIPS.updateLater);
    if (panel.karaoke) {
      panel.previewRow = await row(rootEl, {
        display: "none",
        marginTop: "6px",
        backgroundColor: "#1e3a5f",
        borderRadius: "10px",
        paddingLeft: "10px",
        paddingRight: "6px",
        paddingTop: "4px",
        paddingBottom: "4px"
      });
      panel.previewLabel = await label(panel, panel.previewRow, "", {
        fontSize: "18px",
        flexGrow: 1,
        flexShrink: 1,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis"
      });
      tip(panel, await button(panel, panel.previewRow, "◀◀", () => panel.core.back()), TIPS.backMe);
      tip(panel, await button(panel, panel.previewRow, "▶▶", () => panel.core.forward()), TIPS.forwardMe);
      panel.previewSingBtn = tip(panel, await button(
        panel,
        panel.previewRow,
        "♪ Sing It",
        () => {
          if (panel.core.previewVideo) singIt(panel, panel.core.previewVideo);
        },
        { backgroundColor: "#2e7d32" }
      ), TIPS.sing);
      tip(panel, await button(panel, panel.previewRow, "■ Stop", () => stopPreview(panel), { backgroundColor: "#c62828" }), TIPS.previewStop);
    }
    const pickLyrics = () => {
      openLyricsList(panel).catch((e) => console.warn("[PlaylistPanel] Could not open the list of lyrics:", e));
    };
    if (panel.karaoke) {
      panel.lyricsBar = await row(rootEl, {
        display: "none",
        marginTop: "6px",
        backgroundColor: "#1e3a5f",
        borderRadius: "10px",
        paddingLeft: "10px",
        paddingRight: "6px",
        paddingTop: "4px",
        paddingBottom: "4px"
      });
      panel.lyricsBarLabel = await label(panel, panel.lyricsBar, "", { fontSize: "20px", flexGrow: 1, flexShrink: 1 });
      tip(panel, await button(panel, panel.lyricsBar, "Sooner 0.25s", () => setLyrics(panel, { shift: -0.25 })), TIPS.sooner);
      tip(panel, await button(panel, panel.lyricsBar, "Later 0.25s", () => setLyrics(panel, { shift: 0.25 })), TIPS.later);
      tip(panel, await button(panel, panel.lyricsBar, "Other lyrics", () => setLyrics(panel, { next: true }), { backgroundColor: "#1565c0" }), TIPS.otherLyrics);
      tip(panel, await button(panel, panel.lyricsBar, "Pick lyrics", pickLyrics, { backgroundColor: "#1565c0" }), TIPS.pickLyrics);
      panel.previewLyricsRow = await row(rootEl, {
        display: "none",
        marginTop: "2px",
        backgroundColor: "#1e3a5f",
        borderRadius: "10px",
        paddingLeft: "10px",
        paddingRight: "6px",
        paddingTop: "4px",
        paddingBottom: "4px"
      });
      await label(panel, panel.previewLyricsRow, "Everyone sees them like this when you sing it.", { fontSize: "18px", flexGrow: 1, flexShrink: 1, whiteSpace: "normal" });
      tip(panel, await button(panel, panel.previewLyricsRow, "Sooner 2s", () => setLyrics(panel, { shift: -2 })), TIPS.sooner);
      tip(panel, await button(panel, panel.previewLyricsRow, "Later 2s", () => setLyrics(panel, { shift: 2 })), TIPS.later);
      tip(panel, await button(panel, panel.previewLyricsRow, "Reset", () => setLyrics(panel, { reset: true })), TIPS.resetLyrics);
    }
    panel.listPromptRow = await div(panel, rootEl, {
      display: "none",
      flexDirection: "column",
      flexShrink: 0,
      marginTop: "6px",
      backgroundColor: "#1a237e",
      borderRadius: "10px",
      paddingLeft: "12px",
      paddingRight: "8px",
      paddingTop: "6px",
      paddingBottom: "6px"
    });
    panel.listPromptLabel = await label(panel, panel.listPromptRow, "", { fontSize: "20px", whiteSpace: "normal" });
    const promptBtns = await row(panel.listPromptRow, { marginTop: "4px", flexWrap: "wrap" });
    panel.promptReplaceBtn = tip(panel, await button(panel, promptBtns, "⇄ Replace Playlist", () => answerListPrompt(panel, "replace"), { backgroundColor: "#2e7d32" }), TIPS.listReplace);
    panel.promptAppendBtn = tip(panel, await button(panel, promptBtns, "+ Add All to End", () => answerListPrompt(panel, "append")), TIPS.listAppend);
    panel.promptShareBtn = tip(panel, await button(panel, promptBtns, "★ Save for Everyone", () => answerListPrompt(panel, "share"), { backgroundColor: "#6a1b9a" }), TIPS.listShare);
    panel.promptSaveBtn = tip(panel, await button(panel, promptBtns, "☆ Save for Me", () => answerListPrompt(panel, "save"), { backgroundColor: "#4a148c" }), TIPS.listSave);
    panel.promptVideoBtn = tip(panel, await button(panel, promptBtns, "+ Just This Video", () => answerListPrompt(panel, "video")), TIPS.listVideo);
    tip(panel, await button(panel, promptBtns, "✕ Cancel", () => answerListPrompt(panel, null), { backgroundColor: GREY }), TIPS.listCancel);
    panel.browseOfferRow = await div(panel, rootEl, {
      display: "none",
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      marginTop: "6px",
      backgroundColor: "#004d40",
      borderRadius: "10px",
      paddingLeft: "12px",
      paddingRight: "8px",
      paddingTop: "6px",
      paddingBottom: "6px"
    });
    panel.browseOfferLabel = await label(panel, panel.browseOfferRow, "", {
      fontSize: "20px",
      flexGrow: 1,
      flexShrink: 1,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    panel.browseNowBtn = tip(panel, await button(panel, panel.browseOfferRow, "▶ Now", () => {
      addBrowseOffer(panel, true);
    }, { backgroundColor: "#2e7d32" }), TIPS.rowPlay);
    panel.browseAddBtn = tip(panel, await button(panel, panel.browseOfferRow, "+ Add", () => {
      addBrowseOffer(panel, false);
    }), () => panel.karaoke ? TIPS.sing : addWaits(panel) ? TIPS.rowAsk : TIPS.rowAdd);
    panel.browseEpisodesBtn = tip(panel, await button(
      panel,
      panel.browseOfferRow,
      "▼ Episodes",
      () => {
        if (panel.browseOffer && panel.browseOffer.kind === "album") addBrowseOffer(panel, false);
        else showEpisodes(panel, panel.browseOffer && panel.browseOffer.link);
      },
      { backgroundColor: "#6a1b9a" }
    ), () => panel.browseOffer && panel.browseOffer.kind === "album" ? TIPS.songs : TIPS.episodes);
    tip(panel, await button(panel, panel.browseOfferRow, "✕", () => setBrowseOffer(panel, null), { backgroundColor: GREY }), TIPS.hide);
  }

  // src/playlist-panel/build-search.ts
  async function buildSearch(panel, row) {
    panel.searchRow = await row(panel.mainView, { marginTop: "4px" });
    const searchHint = panel.karaoke ? "Search for a song to sing, or paste a video link" : "Search YouTube, or paste a YouTube / Twitch / Vimeo / video link";
    panel.searchField = await textField(panel, panel.searchRow, searchHint, (v) => {
      panel.searchQuery = v;
    }, () => doSearch(panel), true);
    await buildSourceButton(panel, panel.searchRow);
    panel.browseBtn = tip(panel, await button(panel, panel.searchRow, "@fvp:web Browse", () => {
      toggleBrowse(panel);
    }, { backgroundColor: "#00838f" }), () => panel.siteBrowser || panel.browseOpening ? TIPS.browseClose : TIPS.browse);
    panel.searchSpinner = panel.ui.CreateKitSpinner(panel.searchRow);
    panel.searchSpinner.size = "lg";
    panel.searchSpinner.tone = "accent";
    panel.searchSpinner.SetStyles({ display: "none", flexShrink: 0, marginLeft: "4px", marginRight: "10px" });
    panel.searchGoBtn = tip(panel, await button(panel, panel.searchRow, "@search Search", () => doSearch(panel), { backgroundColor: "#1565c0" }), TIPS.search);
    panel.moveBrowseBtn = tip(panel, await button(panel, panel.searchRow, "⇄ Move Browser", () => moveBrowse(panel), { backgroundColor: "#00838f" }), TIPS.browseMove);
    panel.display(panel.moveBrowseBtn, false);
    tip(panel, await button(panel, panel.searchRow, "☎ Phone", () => askPasteCode(panel), { backgroundColor: "#6a1b9a" }), TIPS.phone);
    const scene = panel.core.banterScene();
    if (SPEAK_ENABLED && scene && typeof scene.StartTTS === "function" && typeof scene.StopTTS === "function") {
      panel.speakBtn = tip(panel, await button(panel, panel.searchRow, "Speak", () => toggleSpeech(panel), { backgroundColor: "#ad1457" }), TIPS.speak);
    }
    if (panel.searchQuery) setSearchText(panel, panel.searchQuery);
  }
  async function buildPhoneCard(panel, row) {
    panel.phoneCard = await div(panel, panel.mainView, {
      display: "none",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      marginTop: "10px",
      backgroundColor: "#311b4f",
      borderRadius: "16px",
      borderWidth: "3px",
      borderColor: "#ab47bc",
      paddingTop: "14px",
      paddingBottom: "14px",
      paddingLeft: "18px",
      paddingRight: "18px"
    });
    panel.phoneQrEl = await div(panel, panel.phoneCard, { flexShrink: 0, backgroundColor: "#ffffff", marginRight: "28px" });
    panel.phoneQrBoxes = [];
    const phoneText = await div(panel, panel.phoneCard, { display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 1 });
    panel.phoneScanLabel = await label(panel, phoneText, "Scan this with your phone, or go to", { fontSize: "28px", color: "#e1bee7" });
    panel.phoneUrlLabel = tip(panel, await link(
      panel,
      phoneText,
      "",
      () => panel.pasteCode ? `${panel.core.getProtocol()}://${panel.core.hostUrl}/p/${panel.pasteCode}` : null,
      { fontSize: "46px", fontWeight: "bold", color: "#80deea", marginTop: "4px" }
    ), TIPS.phoneLink);
    await label(panel, phoneText, "and enter this code:", { fontSize: "28px", color: "#e1bee7", marginTop: "8px" });
    panel.phoneCodeLabel = await label(panel, phoneText, "", {
      fontSize: "96px",
      fontWeight: "bold",
      color: "rgb(255, 255, 255)",
      marginTop: "4px",
      backgroundColor: "rgb(0, 0, 0)",
      borderRadius: "14px",
      paddingLeft: "28px",
      paddingRight: "28px"
    });
    const phoneFoot = await row(phoneText, { marginTop: "10px" });
    panel.phoneExpiryLabel = await label(panel, phoneFoot, "", { fontSize: "22px", color: "#bbbbbb", marginRight: "16px" });
    tip(panel, await button(panel, phoneFoot, "✓ Done", () => hidePasteCode(panel), { backgroundColor: "#455a64" }), TIPS.phoneDone);
  }
  async function buildSearchTools(panel, row) {
    panel.searchToolsRow = await row(panel.mainView, { flexWrap: "wrap", overflow: "hidden" });
    if (panel.karaoke) {
      const options = Array.isArray(panel.core.karaokeSearchOptions) ? panel.core.karaokeSearchOptions : ["karaoke", "lyrics", "zoom karaoke", "edkara", "silence"];
      panel.searchOptionChips = options.map((option) => tip(panel, kitChip(panel, panel.searchToolsRow, option, () => searchOption(panel, option), "add", "add"), String(option).trim().toLowerCase() === "silence" ? TIPS.again : TIPS.word));
    }
    panel.recentLabel = await label(panel, panel.searchToolsRow, "Recent:", {
      fontSize: "18px",
      color: "#bbbbbb",
      marginLeft: "8px",
      marginRight: "2px",
      flexShrink: 0
    });
    panel.recentBtns = [];
    for (let k = 0; k < 5; k++) {
      const idx = k;
      const chip = tip(panel, kitChip(
        panel,
        panel.searchToolsRow,
        "",
        () => {
          const q = panel.recentSearches[idx];
          if (!q) return;
          setSearchText(panel, q);
          doSearch(panel);
        },
        "filter",
        "schedule"
      ), TIPS.again);
      chip.SetStyles({ maxWidth: "200px", overflow: "hidden" });
      panel.recentBtns.push(chip);
    }
    panel.clearRecentBtn = tip(panel, kitChip(panel, panel.searchToolsRow, "Clear", () => clearRecent(panel), "danger", "close"), TIPS.clearRecent);
    panel.clearResultsBtn = tip(panel, kitChip(panel, panel.searchToolsRow, "Clear Results", () => clearResults(panel), "danger", "close"), TIPS.clearResults);
    panel.sourceWarning = await label(panel, panel.mainView, "", {
      display: "none",
      color: "#ffd54f",
      fontSize: "18px",
      textAlign: "center",
      whiteSpace: "normal",
      flexShrink: 0,
      marginTop: "4px"
    });
    for (const chip of [...panel.recentBtns, panel.clearRecentBtn, panel.clearResultsBtn]) {
      chip.SetStyles({ marginTop: "2px", marginBottom: "2px" });
    }
  }

  // src/playlist-panel/build-list.ts
  async function buildPageNav(panel, parent) {
    const pageBtn = { marginLeft: "2px", marginRight: "2px", round: true, kitSize: "md", kitVariant: "outline" };
    panel.nowBtn = panel.karaoke ? null : tip(panel, await button(
      panel,
      parent,
      "◉ Now",
      () => showCurrent(panel),
      Object.assign({}, pageBtn, { round: false, kitVariant: "secondary", kitIconSize: "md", marginRight: "6px" })
    ), TIPS.now);
    panel.firstPageBtn = tip(panel, await button(panel, parent, "⇤", () => changePage(panel, -Infinity), pageBtn), TIPS.firstPage);
    panel.prevPageBtn = tip(panel, await button(panel, parent, "‹", () => changePage(panel, -1), pageBtn), TIPS.prevPage);
    panel.pageLabel = await label(panel, parent, "1 / 1", { fontSize: "19px", width: "104px", textAlign: "center", flexShrink: 0 });
    panel.nextPageBtn = tip(panel, await button(panel, parent, "›", () => changePage(panel, 1), pageBtn), TIPS.nextPage);
    panel.lastPageBtn = tip(panel, await button(panel, parent, "⇥", () => changePage(panel, Infinity), pageBtn), TIPS.lastPage);
  }
  async function makeRow(panel, parent) {
    const w = await div(panel, parent, {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      paddingLeft: "8px",
      paddingRight: "6px",
      paddingTop: "5px",
      paddingBottom: "5px",
      marginBottom: "4px",
      borderRadius: "12px"
    });
    w.fvpKitRow = true;
    w.fvpNoTheme = true;
    const thumb = await div(panel, w, {
      width: "112px",
      height: "63px",
      flexShrink: 0,
      borderRadius: "8px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center"
    });
    thumb.SetStyles({ backgroundColor: "rgb(0, 0, 0)" });
    const thumbIcon = panel.ui.CreateKitIcon(thumb);
    thumbIcon.size = "lg";
    thumbIcon.tone = "muted";
    thumbIcon.SetStyles({ display: "none" });
    const info = await div(panel, w, {
      display: "flex",
      flexDirection: "column",
      flexGrow: 1,
      flexShrink: 1,
      minWidth: "0px",
      marginLeft: "14px",
      marginRight: "6px",
      overflow: "hidden"
    });
    const cut = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
    const title = await label(panel, info, "", Object.assign({ fontSize: "20px" }, cut));
    const line = await div(panel, info, { display: "flex", flexDirection: "row", alignItems: "center", marginTop: "3px" });
    const sub = await label(panel, line, "", Object.assign({ fontSize: "17px", color: "#aaaaaa", flexGrow: 1, flexShrink: 1, minWidth: "0px" }, cut));
    const meta = await label(panel, line, "", { fontSize: "19px", color: "#cccccc", flexShrink: 0, marginLeft: "12px", whiteSpace: "nowrap" });
    const votes = panel.ui.CreateKitCountPill(w);
    votes.icon = "thumb-up";
    votes.size = "md";
    votes.interactive = false;
    votes.SetStyles({ flexShrink: 0, marginLeft: "6px", marginRight: "6px", display: "none" });
    const slot = { row: w, thumb, thumbIcon, title, sub, meta, votes, buttons: [], actions: [], tips: [] };
    for (let b = 0; b < (panel.karaoke ? 4 : 5); b++) {
      const idx = b;
      const btn = tip(panel, await button(
        panel,
        w,
        "",
        () => {
          const fn = slot.actions[idx];
          if (fn) fn();
        },
        { kitSize: "md", marginLeft: "3px", marginRight: "3px" }
      ), () => slot.tips[idx] || "");
      slot.buttons.push(btn);
    }
    panel.display(w, false);
    return slot;
  }
  function setRowLines(panel, slot, parts, dur) {
    panel.setText(slot.sub, parts.filter(Boolean).join("  -  "), true);
    panel.setText(slot.meta, dur || "", true);
  }
  async function growRows(panel) {
    if (panel.growing || !panel.rows || !panel.listCol) return;
    panel.growing = true;
    try {
      while (!panel.destroyed && panel.rows.length < LIST_WINDOW) {
        await new Promise((resolve) => setTimeout(resolve, 60));
        if (panel.destroyed) return;
        for (let k = 0; k < ROW_CHUNK && panel.rows.length < LIST_WINDOW; k++) {
          panel.rows.push(await makeRow(panel, panel.listCol));
        }
        panel.renderSoon();
      }
    } catch (e) {
      if (!panel.destroyed) console.warn(`[PlaylistPanel] Stopped adding list rows at ${panel.rows.length}:`, e);
    } finally {
      panel.growing = false;
    }
  }
  function resetScroll(panel) {
    if (!panel.listCol) return;
    panel.display(panel.listCol, false);
    if (panel.scrollTimer) clearTimeout(panel.scrollTimer);
    panel.scrollTimer = setTimeout(() => {
      panel.scrollTimer = null;
      if (!panel.destroyed && panel.listCol) panel.display(panel.listCol, true);
    }, 150);
  }
  async function buildTabs(panel, row) {
    const tabs = await row(panel.mainView, { marginTop: "6px" });
    panel.kitTabs = panel.ui.CreateKitTabs(tabs);
    panel.kitTabs.variant = "underline";
    panel.kitTabs.SetStyles({ flexShrink: 0, marginRight: "8px" });
    panel.kitTabs.OnChange((e) => {
      if (!e || panel.core.blocked) return;
      const v = String(e.value);
      if (v === "search") openSearch(panel);
      else if (v === "playlist" || v === "lists") setTab(panel, v);
    });
    applyTabsLook(panel);
    if (!panel.karaoke) {
      panel.findBtn = tip(panel, await button(panel, tabs, "@search", () => toggleFind(panel, true), { round: true, kitSize: "md", kitVariant: "outline", marginLeft: "2px", display: "none" }), TIPS.find);
      panel.findRow = await div(panel, tabs, { display: "none", flexDirection: "row", alignItems: "center", flexGrow: 1, flexShrink: 1, flexBasis: "0px", minWidth: "0px", marginRight: "8px" });
      panel.findField = await textField(panel, panel.findRow, "Find in the playlist", (v) => findFor(panel, v), () => {
      }, true);
      tip(panel, await button(panel, panel.findRow, "✕", () => toggleFind(panel, false), { round: true, kitSize: "md", kitVariant: "outline" }), TIPS.findClose);
    }
    panel.tabsSpacer = await div(panel, tabs, { flexGrow: 1 });
    await buildPageNav(panel, tabs);
    panel.searchFound = loadSetting("fvpSearchFound", ["1"], "") === "1";
    panel.searchNudgeRow = await row(panel.mainView, { display: "none", marginTop: "2px" });
    panel.searchNudgeBtn = tip(panel, await button(panel, panel.searchNudgeRow, "", () => openSearch(panel), {
      plain: true,
      backgroundColor: SEARCH_NUDGE_PINKS[0],
      color: "#ffffff",
      fontSize: "22px",
      fontWeight: "bold",
      borderRadius: "22px",
      borderWidth: "3px",
      borderColor: SEARCH_NUDGE_GLOWS[0],
      marginLeft: "2px"
    }), TIPS.openSearch);
  }
  async function buildList(panel) {
    const made = await kitScrollColumn(panel, panel.mainView, { marginTop: "6px" });
    const list = panel.listCol = made.col;
    panel.scroller = made.scroller;
    panel.hiddenNote = await label(panel, panel.mainView, "", {
      display: "none",
      color: "#aaaaaa",
      fontSize: "18px",
      textAlign: "center",
      whiteSpace: "normal",
      flexShrink: 0,
      marginTop: "4px"
    });
    panel.emptyLabel = panel.ui.CreateKitEmptyState(list);
    panel.emptyLabel.fvpTextProp = "message";
    panel.emptyLabel.SetStyles({ flexShrink: 0, marginTop: "12px" });
    if (!panel.karaoke) {
      panel.emptyDefaultBtn = tip(panel, await button(panel, list, "↻ Load Default Playlist", () => loadDefaultList(panel), {
        display: "none",
        alignSelf: "center",
        marginTop: "16px",
        backgroundColor: "#2e7d32"
      }), TIPS.loadDefault);
    }
    panel.madeWithRow = await div(panel, list, {
      display: "none",
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      flexShrink: 0,
      marginTop: "28px"
    });
    const madeWith = { color: "#888888", fontSize: "20px" };
    await label(panel, panel.madeWithRow, "Made with", madeWith);
    await label(panel, panel.madeWithRow, "♥", { color: "#e53935", fontSize: "24px", marginLeft: "6px", marginRight: "6px" });
    await label(panel, panel.madeWithRow, "by FireRat", madeWith);
    panel.rows = [];
    for (let k = 0; k < FIRST_ROWS; k++) panel.rows.push(await makeRow(panel, list));
  }

  // src/playlist-panel/build-info.ts
  async function buildInfo(panel, rootEl, row) {
    panel.infoView = await div(panel, rootEl, {
      display: "none",
      flexDirection: "column",
      flexGrow: 1,
      flexShrink: 1,
      overflow: "hidden",
      marginTop: "6px"
    });
    const infoCol = await scrollColumn(panel, panel.infoView);
    const infoBox = async () => kitSurface(panel, infoCol);
    const colText = (parent, text, styles) => label(panel, parent, text, Object.assign({ fontSize: "21px", whiteSpace: "normal", marginTop: "6px" }, styles || {}));
    const heading = (parent, text) => kitHeading(panel, parent, text);
    panel.infoIntroBox = await infoBox();
    const infoCols = await row(panel.infoIntroBox, { alignItems: "flex-start" });
    const howCol = await div(panel, infoCols, { display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, marginRight: "24px" });
    await heading(howCol, "How to use it");
    const hand = "Your hand controls: move them in Settings (the gear at the top). The ✕ button folds them away to one button.";
    const tips = panel.karaoke ? [
      ["+ Search Songs", "Find a song, or paste a video link. + karaoke and + lyrics help find versions with words on screen."],
      ["▶ Preview", "Plays the song on the screen just for you, so you can check it has lyrics before adding it."],
      ["♪ Sing It", "Puts you in the singer queue with that song. You can be in the queue once."],
      ["▶ Sing", "When it is your turn and no song is playing, press it on your name to start."],
      ["☎ Phone", "Shows a code. Send a link from your phone into your search, no typing in VR."],
      ["♛ Host", "Runs the karaoke. Press the host name at the top to see who can start songs, or to take over."],
      ["☚ Hand", hand]
    ] : [
      // Whole sentences, each its own key, so each is translated as one.
      [
        "+ Search & Add",
        "Search YouTube, or press the button beside the box to pick another site. Or paste a link."
      ],
      [
        "Browse",
        "Opens the picked site beside the panel. Open a video or a song there, or play a station, and it offers to add it."
      ],
      ["☎ Phone", "Shows a code. Send a link from your phone into your search, no typing in VR."],
      ["☰ Lists", "Saved playlists for this room. + All puts a whole list on the end."],
      ["♛ Host", "Runs the player for everyone. Press the host name at the top to see who else can control it, or to take over."],
      ["☚ Hand", hand]
    ];
    const TABS = { "+ Search Songs": "Search Songs", "+ Search & Add": "Search", "☰ Lists": "Lists" };
    const TIP_ICONS = { "♪ Sing It": "@mic", "♛ Host": "@lock", Browse: "@fvp:web" };
    for (const [name, text] of tips) {
      const tip2 = await row(howCol, { alignItems: "flex-start", marginTop: "8px" });
      const nameBox = await row(tip2, { width: "190px", flexShrink: 0, alignItems: "center" });
      const tabName = TABS[name];
      if (!tabName) await kitIcons(panel, nameBox, TIP_ICONS[name] || name.split(" ")[0]);
      const word = tabName || name.replace(/^[^\p{L}\p{N}]+\s/u, "");
      await label(panel, nameBox, word, {
        fontSize: "21px",
        fontWeight: "bold",
        color: "#80deea",
        marginLeft: tabName ? "0px" : "6px",
        flexShrink: 1,
        whiteSpace: "normal"
      });
      await label(panel, tip2, text, { fontSize: "21px", whiteSpace: "normal", flexGrow: 1, flexShrink: 1 });
    }
    const guideCol = await div(panel, infoCols, { display: "flex", flexDirection: "column", alignItems: "center", width: "320px", flexShrink: 0 });
    await colText(guideCol, "Want this player in your own world?", { fontSize: "24px", fontWeight: "bold", textAlign: "center", marginTop: "0px" });
    const qrSize = (SETUP_GUIDE_QR.length + 2 * QR_MARGIN) * QR_MODULE_PX;
    panel.qrEl = await div(panel, guideCol, { width: `${qrSize}px`, height: `${qrSize}px`, flexShrink: 0, backgroundColor: "#ffffff", marginTop: "10px" });
    await colText(guideCol, "Scan with your phone for the setup guide, or go to", {
      fontSize: "19px",
      textAlign: "center",
      color: "#bbbbbb",
      marginTop: "8px"
    });
    tip(panel, await link(panel, guideCol, SETUP_GUIDE_URL.replace(/^https:\/\//, ""), SETUP_GUIDE_URL, {
      fontSize: "30px",
      fontWeight: "bold",
      color: "#80deea",
      marginTop: "2px"
    }), TIPS.guide);
    await colText(
      guideCol,
      "Move this panel by clicking the bar under it, then clicking again to put it down, or by grabbing the ball under the bar. Scroll down for more.",
      { fontSize: "19px", color: "#999999", marginTop: "16px", textAlign: "center" }
    );
    await colText(guideCol, "Made by FireRat", { fontSize: "19px", color: "#999999", marginTop: "8px", textAlign: "center" });
    panel.donateBtn = tip(panel, await button(panel, guideCol, "♥ Donate", () => {
      toggleDonate(panel);
    }, {
      kitVariant: "primary",
      backgroundColor: "#ff7a1a",
      marginTop: "8px",
      alignSelf: "center"
    }), TIPS.donate);
    panel.infoVersionLabel = await colText(guideCol, "", { fontSize: "17px", color: "#888888", marginTop: "4px", textAlign: "center" });
    const legendBox = panel.infoLegendBox = await infoBox();
    await heading(legendBox, "What the buttons mean");
    const legend = [
      ["|◀", panel.karaoke ? "Start the song again (host or singer)" : "Previous video (host)"],
      panel.karaoke ? ["■", "Stop the song (host or singer)"] : ["▶|", "Next video (host)"],
      ["❚❚ ▶", "Pause and play, for everyone (host)"],
      ["◀◀ ▶▶", panel.karaoke ? "Nudge your screen a little, to match the singer" : "Skip back or forward, for you (the host: everyone)"],
      ["↻", "Reload the video, for you only, if it froze"],
      ...panel.karaoke ? [] : [
        ["@fvp:repeat-one", "Repeat the playing video until you turn it off (host)"],
        ["@search", "Find a video in the playlist"],
        ["▶|", "On a video in the list: play it next (host)"]
      ],
      ["Go Live", "A live video: everyone to where it is live now (host)"],
      panel.karaoke ? ["♪", "Sing: join the queue, or start your song"] : ["▲ ▼", "Vote a video up or down, when voting is on. Then the most votes play first, and a video leaves the playlist once it has played."],
      ["@fvp:volume-down @volume-up", "Your volume (only what you hear)"],
      ["@volume-off", "Mute or unmute, for you"],
      ["⬆ ⬇", "Move up or down the list"],
      ["✕", "Remove, close, or turn off"],
      ["+", "Add"],
      ["✓", "On, or approve"],
      ["@lock", "The host, who runs the player"],
      ["@settings", "More: settings and host controls"]
    ];
    let legendRow = null;
    for (let k = 0; k < legend.length; k++) {
      if (k % 2 === 0) legendRow = await row(legendBox, { marginTop: "6px", alignItems: "center" });
      const [icon, text] = legend[k];
      const chip = await div(panel, legendRow, {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: "96px",
        height: "44px",
        backgroundColor: "rgba(0, 0, 0, 0)",
        borderRadius: "22px",
        // Outlined, as the buttons are.
        borderWidth: "2px",
        borderColor: "rgb(120, 124, 138)"
      });
      chip.fvpNoTheme = true;
      await kitIcons(panel, chip, icon);
      await label(panel, legendRow, text, {
        fontSize: "20px",
        whiteSpace: "normal",
        width: "390px",
        flexShrink: 1,
        marginLeft: "12px",
        marginRight: "12px"
      });
    }
    const controlBox = await infoBox();
    await heading(controlBox, "Who controls the player");
    await colText(controlBox, "The host picks one of these in Settings (the gear at the top). The padlock at the top shows which is on.", {
      color: "#bbbbbb"
    });
    panel.infoLevelChips = {};
    for (const [level, isOpen, color, name] of controlLevels(panel)) {
      const line = await row(controlBox, { marginTop: "8px", alignItems: "center" });
      const chip = await div(panel, line, {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        flexShrink: 0,
        width: "300px",
        height: "48px",
        backgroundColor: color,
        borderRadius: "24px",
        paddingLeft: "14px"
      });
      chip.fvpNoTheme = true;
      panel.infoLevelChips[level] = chip;
      await lockIcon(panel, chip, isOpen);
      await label(panel, chip, name, { fontSize: "21px", marginLeft: "10px" });
      await label(panel, line, controlText(panel, level), {
        fontSize: "20px",
        whiteSpace: "normal",
        flexGrow: 1,
        flexShrink: 1,
        marginLeft: "12px"
      });
    }
    await colText(
      controlBox,
      "When the host leaves the space, Take Over turns on after 42 seconds, so the player is never stuck. A space admin can become the host at any time: press the host button at the top, then Admin Take Over.",
      { color: "#bbbbbb", fontSize: "19px" }
    );
    const logBox = await infoBox();
    await heading(logBox, "What the player is doing");
    await colText(
      logBox,
      "The last things the player did, newest at the top. If something goes wrong, press Share Log and send the address it shows to whoever is helping you.",
      { color: "#bbbbbb", fontSize: "19px" }
    );
    const logButtons = await row(logBox, { marginTop: "8px", alignItems: "center" });
    tip(panel, await button(panel, logButtons, "↻ Refresh", () => showLog(panel)), TIPS.logRefresh);
    panel.shareLogBtn = tip(panel, await button(panel, logButtons, "Share Log", () => {
      shareLog(panel);
    }, { kitVariant: "primary", marginLeft: "8px" }), TIPS.logShare);
    panel.logOpenBtn = tip(panel, await button(
      panel,
      logButtons,
      "Open",
      () => {
        if (panel.logUrl) openLink(panel, panel.logUrl);
      },
      { marginLeft: "8px", display: "none" }
    ), TIPS.logOpen);
    panel.logLinkLabel = await label(panel, logButtons, "", {
      fontSize: "22px",
      color: "#80deea",
      marginLeft: "12px",
      flexGrow: 1,
      flexShrink: 1,
      whiteSpace: "normal"
    });
    const logScroll = await kitScrollColumn(panel, logBox, { flexGrow: 0, flexBasis: "auto", height: "300px", marginTop: "10px" });
    panel.logLabel = await colText(logScroll.col, "", { fontSize: "16px", color: "#cccccc", marginTop: "0px" });
    checkAlive(panel);
    if (typeof FireLog !== "undefined") panel.stopLogListen = FireLog.listen(() => showLogSoon(panel));
  }

  // src/playlist-panel/build-settings.ts
  async function buildKitMore(panel, rootEl, row) {
    panel.moreView = await div(panel, rootEl, {
      display: "none",
      flexDirection: "column",
      flexGrow: 1,
      flexShrink: 1,
      overflow: "hidden",
      marginTop: "6px"
    });
    const col = await scrollColumn(panel, panel.moreView);
    const buttons = (parent) => row(parent, { flexWrap: "wrap", marginTop: "6px" });
    const note = (parent, text) => label(panel, parent, text, { fontSize: "16px", color: "#999999", marginTop: "6px", whiteSpace: "normal" });
    const optionRow = (option, styles) => row(option, Object.assign({ justifyContent: "flex-end", flexGrow: 1 }, styles || {}));
    const control = panel.controlSection = kitSurface(panel, col);
    kitHeading(panel, control, "Who controls the player");
    const hostLine = await row(control, { marginTop: "2px" });
    panel.controlHostLabel = await label(panel, hostLine, "", { fontSize: "20px", color: "#ffd54f", marginRight: "12px", flexShrink: 1 });
    panel.takeOverBtn = tip(panel, await button(
      panel,
      hostLine,
      "♛ Take Over",
      () => {
        if (panel.core.player && !isHost(panel)) send(panel, Commands.TAKE_OVER);
      },
      { backgroundColor: "#2e7d32" }
    ), TIPS.takeOver);
    panel.adminTakeOverBtn = tip(panel, await button(panel, hostLine, "♛ Admin Take Over", () => adminTakeOver(panel)), TIPS.adminTakeOver);
    const choices = await row(control, { marginTop: "8px", alignItems: "stretch" });
    panel.controlCards = {};
    for (const [level, isOpen, color, name] of controlLevels(panel)) {
      const card = tip(panel, await button(panel, choices, "", () => setControl(panel, level), {
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "flex-start",
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: "0px",
        minWidth: "0px",
        paddingTop: "10px",
        paddingBottom: "10px",
        paddingLeft: "12px",
        paddingRight: "12px",
        marginLeft: "3px",
        marginRight: "3px",
        borderWidth: "3px",
        borderColor: "rgba(0,0,0,0)",
        borderRadius: "16px",
        plain: true
      }), TIPS.control);
      const top = await row(card, { alignSelf: "stretch" });
      await lockIcon(panel, top, isOpen, "md");
      await label(panel, top, name, {
        fontSize: "18px",
        fontWeight: "bold",
        marginLeft: "8px",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        flexShrink: 1,
        minWidth: "0px"
      });
      await label(panel, card, controlText(panel, level), {
        fontSize: "17px",
        whiteSpace: "normal",
        marginTop: "6px",
        color: "#eeeeee",
        textAlign: "left"
      });
      panel.controlCards[level] = { card, color };
    }
    panel.controlNote = await note(control, "");
    panel.hostSection = kitSurface(panel, col);
    kitHeading(panel, panel.hostSection, "Host controls");
    if (panel.karaoke) {
      const o = kitOption(panel, panel.hostSection, "Auto Advance", "When a song ends, the next singer starts by themselves.");
      panel.autoAdvanceBtn = kitToggle(panel, o, () => sendToggle(panel, panel.autoAdvanceBtn, Commands.TOGGLE_AUTO_ADVANCE, "autoAdvance"));
    } else {
      const o = kitOption(
        panel,
        panel.hostSection,
        "Voting",
        "Everyone votes videos up or down, the most votes play first, and a video leaves the playlist once it has played"
      );
      panel.votingBtn = kitToggle(panel, o, () => sendToggle(panel, panel.votingBtn, Commands.TOGGLE_VOTE, "canVote"));
    }
    panel.seekLabel = kitOption(panel, panel.hostSection, "Go to (everyone):");
    const seekRow = await optionRow(panel.seekLabel);
    panel.seekField = await textField(panel, seekRow, "e.g. 95 or 1:35", (v) => {
      panel.seekQuery = v;
    }, () => doSeek(panel));
    panel.seekField.SetStyles({ flexGrow: 1, flexBasis: "120px", width: "120px" });
    tip(panel, await button(panel, seekRow, "▶ Go", () => doSeek(panel), { backgroundColor: "#1565c0" }), TIPS.seek);
    tip(panel, await button(panel, seekRow, "◀◀ 30s", () => seekBy(panel, -30)), TIPS.seekBack);
    tip(panel, await button(panel, seekRow, "30s ▶▶", () => seekBy(panel, 30)), TIPS.seekForward);
    if (!panel.karaoke) {
      const hostRow = await buttons(panel.hostSection);
      panel.clearBtn = tip(panel, await button(panel, hostRow, "✕ Clear Playlist", () => {
        send(panel, Commands.CLEAR_PLAYLIST);
      }, { backgroundColor: "#c62828" }), TIPS.clear);
      panel.shuffleBtn = tip(panel, await button(
        panel,
        hostRow,
        "⇄ Shuffle Playlist",
        () => {
          if (!send(panel, Commands.SHUFFLE_PLAYLIST)) panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
        },
        { backgroundColor: "#1565c0" }
      ), TIPS.shuffle);
      panel.loadDefaultBtn = tip(panel, await button(
        panel,
        hostRow,
        "↻ Load Default Playlist",
        () => loadDefaultList(panel),
        { backgroundColor: "#2e7d32" }
      ), TIPS.loadDefault);
      panel.savePlaylistBtn = tip(panel, await button(panel, hostRow, "★ Save Playlist for Now", () => saveRoomPlaylist(panel)), TIPS.savePlaylist);
      panel.savePlaylistNote = await note(panel.hostSection, "Saving puts a copy in Lists, for this room only. It's temporary: any host can remove it, and it goes when nobody has used this room for a week.");
    }
    panel.lyricsSection = kitSurface(panel, col);
    kitHeading(panel, panel.lyricsSection, "Lyrics (everyone)");
    await note(panel.lyricsSection, "If the words come too early or too late, or they're another song's.");
    panel.lyricsShiftLabel = await label(panel, panel.lyricsSection, "", { fontSize: "20px", marginTop: "6px" });
    const lyricsRow = await buttons(panel.lyricsSection);
    tip(panel, await button(panel, lyricsRow, "Sooner 2s", () => setLyrics(panel, { shift: -2 })), TIPS.sooner);
    tip(panel, await button(panel, lyricsRow, "Sooner 0.25s", () => setLyrics(panel, { shift: -0.25 })), TIPS.sooner);
    tip(panel, await button(panel, lyricsRow, "Later 0.25s", () => setLyrics(panel, { shift: 0.25 })), TIPS.later);
    tip(panel, await button(panel, lyricsRow, "Later 2s", () => setLyrics(panel, { shift: 2 })), TIPS.later);
    tip(panel, await button(panel, lyricsRow, "Other lyrics", () => setLyrics(panel, { next: true }), { backgroundColor: "#1565c0" }), TIPS.otherLyrics);
    tip(panel, await button(panel, lyricsRow, "Pick lyrics", () => {
      openLyricsList(panel).catch((e) => console.warn("[PlaylistPanel] Could not open the list of lyrics:", e));
    }, { backgroundColor: "#1565c0" }), TIPS.pickLyrics);
    tip(panel, await button(panel, lyricsRow, "Reset", () => setLyrics(panel, { reset: true })), TIPS.resetLyrics);
    const mine = kitSurface(panel, col);
    kitHeading(panel, mine, "Just for you (nobody else's player changes)");
    const mineRow = await buttons(mine);
    tip(panel, await button(panel, mineRow, "↻ Reload Video", () => panel.core.reloadScreen()), TIPS.reload);
    tip(panel, await button(panel, mineRow, "◀◀", () => {
      sendMine(panel, Commands.LOCAL_SKIP_BACK, Commands.SKIP_BACK);
    }), TIPS.backMe);
    tip(panel, await button(panel, mineRow, "▶▶", () => {
      sendMine(panel, Commands.LOCAL_SKIP_FORWARD, Commands.SKIP_FORWARD);
    }), TIPS.forwardMe);
    tip(panel, await button(panel, mineRow, "↻ Refresh List", () => refresh(panel, true)), TIPS.refreshList);
    panel.autoSyncBtn = kitToggle(panel, kitOption(panel, mine, "Auto Sync", "Keeps your screen at the room's time."), (v) => {
      panel.autoSync = v;
      panel.core.autoSync = v;
      sendMine(panel, Commands.AUTO_SYNC, Commands.AUTO_SYNC, v);
      panel.render();
    });
    panel.captionsBtn = kitToggle(panel, kitOption(panel, mine, "CC", "Captions on your screen"), (v) => {
      panel.core.setCaptions(v);
      panel.render();
    });
    panel.lyricsDropdown = kitDropdown(
      panel,
      kitOption(panel, mine, "Lyrics", "The song's words on your screen, from LRCLIB / lrcmux"),
      [["auto", "Karaoke only"], ["on", "On"], ["off", "Off"]],
      (k) => {
        if (panel.core.setLyrics) panel.core.setLyrics(k);
        panel.render();
      },
      { width: "300px" }
    );
    panel.ytAudioOption = kitOption(panel, mine, "Audio track", "The language you hear this video in");
    const sameVideo = () => panel.ytChoicesFor === ytVideoNow(panel);
    panel.ytAudioDropdown = kitDropdown(
      panel,
      panel.ytAudioOption,
      [],
      (k) => {
        if (sameVideo()) panel.core.setYouTubeAudio(k);
        panel.render();
      },
      { width: "300px" }
    );
    panel.ytCaptionOption = kitOption(panel, mine, "Subtitles", "The language of the captions on your screen");
    panel.ytCaptionDropdown = kitDropdown(
      panel,
      panel.ytCaptionOption,
      [],
      (k) => {
        if (sameVideo()) {
          if (k === "retry") {
            const yt = youtubeTracks(panel);
            if (yt) panel.core.setYouTubeCaptions(yt.caption, true);
          } else {
            panel.core.setYouTubeCaptions(k);
          }
        }
        panel.render();
      },
      { width: "300px" }
    );
    const res = kitOption(panel, mine, "Resolution", "Your screen's sharpness (resolution)");
    panel.resolutionDropdown = kitDropdown(
      panel,
      res,
      [],
      (k) => {
        panel.core.setScreenResolution(k === "default" ? null : Number(k));
        panel.render();
      },
      { width: "300px" }
    );
    panel.resolutionNote = await label(
      panel,
      mine,
      "3840 × 2160 (4K) can make the space run slower for you, mostly with videos that aren't from YouTube.",
      { fontSize: "16px", color: "#ffd54f", marginTop: "2px", marginBottom: "6px", whiteSpace: "normal", flexShrink: 0, display: "none" }
    );
    const sound = kitOption(panel, mine, "Sound", "Your sound: all round you (2D) or from the screen (3D)");
    panel.audioDropdown = kitDropdown(
      panel,
      sound,
      [["3d", "3D"], ["2d", "2D"]],
      (k) => {
        panel.core.setAudioMode(k);
        panel.render();
      },
      { width: "300px" }
    );
    panel.fadeToggle = kitToggle(panel, kitOption(panel, mine, "Fade", "Your sound gets quieter as you walk away, or not"), (v) => {
      panel.core.setFade(v ? "on" : "off");
      panel.render();
    });
    if (panel.core.params["hand-controls"] === "true") {
      const handOption = kitOption(panel, mine, "Hand", "Your hand controls");
      panel.handBtn = tip(panel, await button(panel, await optionRow(handOption), "☚", () => {
        Promise.resolve(panel.core.nextHandPlace()).then(() => panel.render()).catch(() => {
        });
      }), TIPS.hand);
    }
    const look = kitSurface(panel, col);
    kitHeading(panel, look, "Look & language");
    if (panel.i18n) {
      panel.languageDropdown = kitDropdown(
        panel,
        kitOption(panel, look, "Language"),
        FVP_LANGUAGES.map(([k, name]) => [k, name, true]),
        (k) => {
          setLanguage(panel, k);
        },
        { width: "300px" }
      );
    }
    panel.themeDropdown = kitDropdown(panel, kitOption(panel, look, "Theme"), [], (k) => setTheme(panel, k), { width: "300px" });
    panel.accentDropdown = kitDropdown(panel, kitOption(panel, look, "Accent"), [], (k) => setAccent(panel, k), { width: "300px" });
    fillLookChoices(panel);
    if (!panel.karaoke) {
      const linkCard = kitSurface(panel, col);
      kitHeading(panel, linkCard, "Add by link");
      const linkRow = await row(linkCard, { marginTop: "4px" });
      panel.linkField = await textField(
        panel,
        linkRow,
        "Video link, YouTube playlist, or list of links (.txt, .m3u, Google Doc, Drive folder)",
        (v) => {
          panel.linkQuery = v;
        },
        () => addLink(panel)
      );
      tip(panel, await button(panel, linkRow, "+ Add", () => addLink(panel), { backgroundColor: "#2e7d32" }), TIPS.addLink);
    }
    panel.adminSection = kitSurface(panel, col);
    kitHeading(panel, panel.adminSection, "Space admins only");
    const adminRow = await row(panel.adminSection, { flexWrap: "wrap" });
    panel.modeLabel = await label(panel, adminRow, "", { fontSize: "18px", marginRight: "12px" });
    panel.modeSwitchBtn = tip(panel, await button(panel, adminRow, "", () => switchMode(panel)), TIPS.modeSwitch);
    panel.modeDefaultBtn = tip(panel, await button(panel, adminRow, "Use Snippet Default", () => useDefaultMode(panel)), TIPS.modeDefault);
    await note(
      panel.adminSection,
      "These only work for space admins (the world owner and community moderators). The mode switches everyone in the space. Admin Take Over is under Who controls the player, beside the host."
    );
  }

  // src/playlist-panel/build-views.ts
  function build(panel) {
    if (!panel.buildPromise) {
      panel.buildPromise = buildInternal(panel).catch((e) => {
        if (panel.destroyed) return;
        console.error("[PlaylistPanel] Failed to build the in-world playlist panel:", e);
        panel.failed = true;
      });
    }
    return panel.buildPromise;
  }
  async function buildInternal(panel) {
    await buildObjects(panel);
    const rootEl = await div(panel, void 0, {
      display: "flex",
      flexDirection: "column",
      width: "100%",
      height: "100%",
      backgroundColor: "rgba(18, 18, 24, 0.96)",
      borderRadius: "24px",
      borderWidth: "3px",
      borderColor: "#555555",
      paddingLeft: "18px",
      paddingRight: "18px",
      paddingTop: "14px",
      paddingBottom: "14px"
    });
    if (rootEl.AddClass) rootEl.AddClass("alt");
    panel.themeRoot = rootEl;
    const kitClass = (ACCENTS[panel.accent] || ACCENTS.teal).kit;
    if (kitClass && rootEl.AddClass) rootEl.AddClass(kitClass);
    const row = (parent, styles) => div(panel, parent, Object.assign({ display: "flex", flexDirection: "row", alignItems: "center", flexShrink: 0 }, styles || {}));
    await buildHeader(panel, rootEl, row);
    await buildNowPlaying(panel, rootEl, row);
    await buildPrompts(panel, rootEl, row);
    panel.mainView = await div(panel, rootEl, { display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, overflow: "hidden" });
    await buildTabs(panel, row);
    await buildSearch(panel, row);
    await buildPhoneCard(panel, row);
    await buildSearchTools(panel, row);
    await buildList(panel);
    panel.lyricsView = await div(panel, rootEl, {
      display: "none",
      flexDirection: "column",
      flexGrow: 1,
      flexShrink: 1,
      overflow: "hidden",
      marginTop: "6px"
    });
    await buildInfo(panel, rootEl, row);
    await buildKitMore(panel, rootEl, row);
    const footer = await row(rootEl, { marginTop: "4px" });
    panel.statusLabel = await label(panel, footer, "", {
      fontSize: "20px",
      color: "#ffcc66",
      flexGrow: 1,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    checkAlive(panel);
    try {
      await buildDragBar(panel);
    } catch (e) {
      if (panel.destroyed) throw e;
      console.warn("[PlaylistPanel] Could not make the drag bar:", e);
    }
    checkAlive(panel);
    try {
      await addGrabHandle(panel);
    } catch (e) {
      if (panel.destroyed) throw e;
      console.warn("[PlaylistPanel] Could not make the panel grabbable, so it stays where it opens:", e);
      panel.body = null;
    }
    checkAlive(panel);
    panel.built = true;
    if (!panel.visible) showContents(panel, false);
    panel.render();
    console.log("[PlaylistPanel] Ready.");
    growRows(panel);
    warnMixedFiles(panel);
  }
  function destroy(panel) {
    if (panel.destroyed) return;
    panel.destroyed = true;
    if (panel.i18n) panel.i18n.cancel();
    panel.built = false;
    panel.visible = false;
    if (panel.core && panel.core.previewVideo && typeof panel.core.stopPreview === "function") panel.core.stopPreview();
    if (panel.lyricsFeed) panel.lyricsFeed.stop();
    const timers = [
      panel.tickTimer,
      panel.renderTimer,
      panel.statusTimer,
      panel.searchTimer,
      panel.scrollTimer,
      panel.listExpiryTimer,
      panel.radioCheckTimer,
      panel.nudgeTimer
    ];
    hideTip(panel);
    timers.forEach((t) => {
      if (t != null) {
        clearTimeout(t);
        clearInterval(t);
      }
    });
    panel.tickTimer = panel.renderTimer = panel.statusTimer = panel.searchTimer = panel.scrollTimer = panel.listExpiryTimer = panel.radioCheckTimer = panel.nudgeTimer = null;
    (panel.thumbTimers || []).forEach((t) => clearTimeout(t));
    panel.thumbTimers = [];
    if (typeof panel.core.removeMessageListener === "function") panel.core.removeMessageListener(panel.onMessageFn);
    if (panel.speechTimer) clearTimeout(panel.speechTimer);
    if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
    if (panel.siteBrowser) {
      panel.siteBrowser.destroy();
      panel.siteBrowser = null;
    }
    closeDonate(panel);
    if (panel.stopLogListen) {
      panel.stopLogListen();
      panel.stopLogListen = null;
    }
    endPanelDrag(panel);
    for (const go of [panel.catchPlane, ...panel.handMarkers || []]) {
      try {
        if (go && typeof go.Destroy === "function") go.Destroy();
      } catch (e) {
      }
    }
    panel.catchPlane = null;
    panel.handMarkers = [];
    panel.handPoses = {};
    panel.handGen = (panel.handGen || 0) + 1;
    if (panel.handRejoinTimer) clearTimeout(panel.handRejoinTimer);
    {
      const scene = panel.core.banterScene && panel.core.banterScene();
      try {
        if (scene && typeof scene.Off === "function" && panel.onHandUserLeft) {
          scene.Off("user-left", panel.onHandUserLeft);
          if (panel.onHandUserJoined) scene.Off("user-joined", panel.onHandUserJoined);
        }
      } catch (e) {
      }
      panel.onHandUserLeft = panel.onHandUserJoined = null;
      try {
        if (scene && typeof scene.Off === "function" && panel.onButtonPressed) {
          scene.Off("button-pressed", panel.onButtonPressed);
          if (panel.onButtonReleased) scene.Off("button-released", panel.onButtonReleased);
        }
      } catch (e) {
      }
      panel.onButtonPressed = panel.onButtonReleased = null;
    }
    if (panel.logTimer) clearTimeout(panel.logTimer);
    if (panel.onTranscription) {
      const scene = panel.core.banterScene();
      try {
        if (scene && typeof scene.Off === "function") scene.Off("transcription", panel.onTranscription);
      } catch (e) {
      }
    }
    const removeObjects = () => {
      try {
        if (panel.root && typeof panel.root.Destroy === "function") panel.root.Destroy();
      } catch (e) {
        console.warn("[PlaylistPanel] Could not remove the panel objects:", e);
      }
      panel.root = panel.mover = panel.panelObj = panel.ui = panel.body = null;
    };
    if (panel.buildPromise) panel.buildPromise.then(removeObjects, removeObjects);
    else removeObjects();
    console.log("[PlaylistPanel] Destroyed.");
  }

  // src/playlist-panel/actions-pages.ts
  function listItems(panel) {
    const p = panel.core.player || {};
    if (panel.karaoke) return p.players || [];
    const waiting = Array.isArray(p.waiting) ? p.waiting.map((w) => Object.assign({ waiting: true }, w)) : [];
    return [].concat(p.playlist || [], waiting);
  }
  function finding(panel) {
    return !!panel.findOpen && panel.tab === "playlist" && !panel.karaoke;
  }
  function plain(text) {
    return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }
  function shownItems(panel) {
    const all = listItems(panel);
    const words = finding(panel) ? plain(panel.findQuery).split(/\s+/).filter(Boolean) : [];
    if (!words.length) return all;
    return all.filter((item) => {
      const waiting = "waiting" in item && item.waiting ? item : null;
      const v = waiting ? waiting.v : item;
      const text = plain(`${v && v.title || ""} ${(waiting ? waiting.name : v && v.user && v.user.name) || ""}`);
      return words.every((w) => text.includes(w));
    });
  }
  function toggleFind(panel, on) {
    panel.findOpen = on;
    findFor(panel, "");
    if (panel.findField) {
      try {
        panel.findField.value = "";
        if (on && typeof panel.findField.Focus === "function") panel.findField.Focus();
      } catch (e) {
      }
    }
  }
  function findFor(panel, text) {
    panel.findQuery = text;
    panel.findPage = 0;
    resetScroll(panel);
    panel.render();
  }
  function pageSize() {
    return LIST_WINDOW;
  }
  function tabStart(panel) {
    return panel.tab === "search" ? panel.searchPage : panel.tab === "lists" ? panel.listsPage : finding(panel) ? panel.findPage || 0 : panel.page;
  }
  function setTabStart(panel, start) {
    if (panel.tab === "search") panel.searchPage = start;
    else if (panel.tab === "lists") panel.listsPage = start;
    else if (finding(panel)) panel.findPage = start;
    else panel.page = start;
  }
  function tabItems(panel) {
    if (panel.tab === "search") return panel.searchResults;
    if (panel.tab === "lists") return listEntries(panel);
    return shownItems(panel);
  }
  function maxStart(total) {
    return Math.max(0, total - pageSize());
  }
  function changePage(panel, delta) {
    const size = pageSize();
    const from = tabStart(panel);
    showFrom(panel, Math.min(maxStart(tabItems(panel).length), Math.max(0, from + delta * size)));
  }
  function showFrom(panel, start) {
    const hasChanged = start !== tabStart(panel);
    setTabStart(panel, start);
    if (hasChanged) resetScroll(panel);
    panel.render();
  }
  function currentStart(panel) {
    const player = panel.core.player;
    const current = player && typeof player.currentTrack === "number" ? player.currentTrack : 0;
    const total = listItems(panel).length;
    return Math.min(maxStart(total), Math.max(0, current - 1));
  }
  function showCurrent(panel) {
    panel.findOpen = false;
    if (panel.tab !== "playlist") {
      panel.tab = "playlist";
      resetScroll(panel);
    }
    showFrom(panel, currentStart(panel));
  }
  function setTab(panel, tab) {
    if (tab !== panel.tab) resetScroll(panel);
    if (tab !== "search") panel.sourceGridOpen = false;
    if (tab !== "playlist") panel.findOpen = false;
    panel.tab = tab;
    if (tab === "lists") loadSavedLists(panel);
    panel.render();
  }
  function setView(panel, view) {
    panel.view = view;
    panel.render();
    if (view === "info") {
      showQr(panel);
      showLog(panel);
    }
  }

  // src/playlist-panel/actions-common.ts
  function isHost(panel) {
    const p = panel.core.player;
    return !!(p && p.host && window.user && p.host.id === window.user.id);
  }
  function addWaits(panel) {
    const p = panel.core.player;
    return !panel.karaoke && !!p && !!p.locked && !isHost(panel);
  }
  function isInQueue(panel) {
    return !!(window.user && listItems(panel).some((s) => "id" in s && s.id === window.user.id));
  }
  function currentSinger(panel) {
    const p = panel.core.player;
    const track = p && p.playlist && typeof p.currentTrack === "number" ? p.playlist[p.currentTrack] : void 0;
    return track && track.user ? track.user : null;
  }
  function canSetLyrics(panel) {
    const p = panel.core.player;
    const track = p && p.playlist && p.playlist[p.currentTrack || 0];
    if (!track || track.live) return false;
    const singer = panel.karaoke ? currentSinger(panel) : null;
    return singer && singer.id ? !!window.user && singer.id === window.user.id : isHost(panel);
  }
  function lyricsSong(panel) {
    const pv = panel.core.previewVideo;
    if (pv) return wantsLyrics(pv, panel.core.lyrics, true) ? pv : void 0;
    const p = panel.core.player;
    return canSetLyrics(panel) ? p.playlist[p.currentTrack || 0] : void 0;
  }
  function followLyrics(panel, song) {
    if (!panel.lyricsFeed) {
      if (!song) return null;
      panel.lyricsFeed = new LyricsFeed(`${panel.core.getProtocol()}://${panel.core.hostUrl}`, () => panel.renderSoon());
    }
    panel.lyricsFeed.follow(song || null);
    return panel.lyricsFeed;
  }
  function setPreviewLyrics(panel, lyrics) {
    const pv = panel.core.previewVideo;
    if (!pv) return;
    panel.previewLyricsRev = (panel.previewLyricsRev || 0) + 1;
    pv.lyrics = lyrics;
    if (!panel.core.nativeScreen) {
      Promise.resolve(panel.core.sendBrowserMessage({ path: Commands.LYRICS_CHANGED, data: { link: pv.link, lyrics, preview: true } })).catch(() => {
      });
    }
    panel.renderSoon();
  }
  function askPreviewLyrics(panel, pv, ask2) {
    const lyrics = Object.assign({}, pv.lyrics);
    const shown = panel.lyricsFeed && panel.lyricsFeed.source;
    if (!lyrics.id && shown && shown.id) lyrics.id = shown.id;
    send(panel, Commands.SET_LYRICS, Object.assign({ link: pv.link, preview: { title: pv.title, duration: pv.duration, lyrics, rev: panel.previewLyricsRev || 0 } }, ask2));
  }
  function setLyrics(panel, change) {
    const pv = panel.core.previewVideo;
    if (pv) {
      if (change.next) askPreviewLyrics(panel, pv, { next: true });
      else if (change.list) askPreviewLyrics(panel, pv, { list: true });
      else if (change.reset) setPreviewLyrics(panel, {});
      else if (change.id !== void 0) setPreviewLyrics(panel, { id: change.id });
      else if (change.shift) {
        const offset = Math.round(((Number(pv.lyrics && pv.lyrics.offset) || 0) + change.shift) * 100) / 100;
        setPreviewLyrics(panel, Object.assign({}, pv.lyrics, { offset: Math.max(-120, Math.min(120, offset)) }));
      }
      return;
    }
    const p = panel.core.player;
    const track = p && p.playlist && p.playlist[p.currentTrack || 0];
    if (track && track.link) send(panel, Commands.SET_LYRICS, Object.assign({ link: track.link }, change));
  }
  function canAdd(panel) {
    const p = panel.core.player;
    return isHost(panel) || !(p && p.locked);
  }
  function send(panel, path, data) {
    const msg = { path };
    if (data !== void 0) msg.data = data;
    const sent = panel.core.sendMessage(msg);
    if (sent === false) {
      Promise.resolve().then(() => {
        if (!panel.destroyed) panel.setStatus("Not connected to the server. Reconnecting...", 4e3);
      });
    }
    return sent;
  }
  function sendMine(panel, serverPath, playerPath, data) {
    if (!panel.core.nativeScreen) return send(panel, serverPath, data);
    const msg = { path: playerPath };
    if (data !== void 0) msg.data = data;
    panel.core.sendBrowserMessage(msg);
  }
  function refresh(panel, showStatus) {
    if (panel.core.requestState()) {
      panel.refreshing = showStatus;
      if (showStatus) panel.setStatus("Refreshing...", 0);
    } else if (showStatus) {
      panel.setStatus("Not connected to the server. Reconnecting...");
    }
  }

  // src/playlist-panel/actions-control.ts
  function controlLevel(player) {
    if (!player || player.canTakeOver) return "takeover";
    return player.locked ? "host" : "everyone";
  }
  function controlLevels(panel) {
    return [
      ["host", false, themeColour(panel, "accent"), "Only the host"],
      ["everyone", true, "rgb(200, 150, 40)", "Everyone"],
      ["takeover", true, "rgb(190, 64, 64)", "Everyone + Take Over"]
    ];
  }
  function controlText(panel, level) {
    const k = panel.karaoke;
    if (level === "host") {
      return (k ? "Only the host starts songs, and new songs wait for the host to approve them." : "Only the host changes videos, and new ones wait for the host to approve them.") + " Nobody can take over while the host is here.";
    }
    if (level === "everyone") {
      return (k ? "Anyone can join the queue, and the next singer can start their own song." : "Anyone can add videos. Only the host can play, skip, move or remove them.") + " Nobody can take over while the host is here.";
    }
    return "Anyone can press Take Over and become the host, and then change anything.";
  }
  function setControl(panel, level) {
    const p = panel.core.player;
    if (!p) return;
    if (!isHost(panel)) {
      panel.setStatus(
        p.canTakeOver ? "Only the host can change this. Press Take Over to become the host." : "Only the host can change this. A space admin can press Admin Take Over to become the host."
      );
      return;
    }
    const locked = level === "host";
    const takeOver = level === "takeover";
    if (!!p.locked !== locked || !!p.canTakeOver !== takeOver) {
      send(panel, Commands.SET_CONTROL, { locked, canTakeOver: takeOver });
    }
    panel.setStatus(controlText(panel, level), 6e3);
  }
  function modeName(mode) {
    return mode === "karaoke" ? "Karaoke" : "Playlist";
  }
  function switchMode(panel) {
    const next = panel.karaoke ? "playlist" : "karaoke";
    const asked = panel.core.setModeOverride(next);
    if (asked) panel.setStatus(`Switching everyone to ${modeName(next)} mode...`, 0);
    else if (asked === false) panel.setStatus("The mode can only be changed in a Creator SDK world.");
  }
  function adminTakeOver(panel) {
    const asked = panel.core.adminTakeOver();
    if (asked) panel.setStatus("Taking control as a space admin...", 0);
    else if (asked === false) panel.setStatus("Admin Take Over only works in a Creator SDK world.");
  }
  function useDefaultMode(panel) {
    const asked = panel.core.setModeOverride(null);
    if (asked) panel.setStatus(`Going back to the snippet's ${modeName(panel.core.defaultMode)} mode...`, 0);
    else if (asked === false) panel.setStatus("The mode can only be changed in a Creator SDK world.");
  }

  // src/playlist-panel/actions-add.ts
  function addVideo(panel, v) {
    send(panel, Commands.ADD_TO_PLAYLIST, v);
    panel.setStatus(addWaits(panel) ? `Asking the host to add "${v.title}"...` : `Added "${v.title}"`);
  }
  function addLink(panel) {
    const q = (panel.linkQuery || "").trim();
    if (!q) {
      panel.setStatus("Paste a link first.");
      return;
    }
    if (askAboutList(panel, q)) return;
    if (!panel.core.getId(q) && !/^(https?|rtspt?):\/\//i.test(q)) {
      panel.setStatus("That is not a video link.");
      return;
    }
    send(panel, Commands.ADD_TO_PLAYLIST, q);
    panel.setStatus("Adding video...");
  }
  function openSearch(panel) {
    if (panel.tab !== "search") panel.tabBeforeSearch = panel.tab;
    if (!panel.searchFound) {
      panel.searchFound = true;
      saveSetting("fvpSearchFound", "1");
    }
    if (!panel.visible) panel.searchWhileClosed = true;
    panel.view = "main";
    setTab(panel, "search");
    if (panel.searchField && typeof panel.searchField.Focus === "function" && !panel.searchResults.length) {
      try {
        panel.searchField.Focus();
      } catch (e) {
      }
    }
  }
  function pulseSearchNudge(panel, on) {
    if (!on) {
      if (panel.nudgeTimer) clearInterval(panel.nudgeTimer);
      panel.nudgeTimer = null;
      return;
    }
    if (panel.nudgeTimer) return;
    let k = 0;
    panel.nudgeTimer = setInterval(() => {
      const btn = panel.searchNudgeBtn;
      if (!btn || !panel.visible || panel.searchFound) {
        pulseSearchNudge(panel, false);
        return;
      }
      k = (k + 1) % SEARCH_NUDGE_PINKS.length;
      panel.setStyle(btn, "backgroundColor", SEARCH_NUDGE_PINKS[k]);
      panel.setStyle(btn, "borderColor", SEARCH_NUDGE_GLOWS[k]);
    }, 500);
  }
  function closeSearch(panel) {
    if (panel.tab !== "search") return;
    setTab(panel, panel.tabBeforeSearch && panel.tabBeforeSearch !== "search" ? panel.tabBeforeSearch : "playlist");
  }
  function toggleSpeech(panel) {
    const scene = panel.core.banterScene();
    if (!scene) return;
    if (!panel.speechListening) {
      panel.speechListening = true;
      panel.setText(panel.speakBtn, "Stop");
      panel.setStyle(panel.speakBtn, "backgroundColor", "#c62828");
      panel.setStatus("Listening... press Stop when you have said it.", 0);
      if (scene.StartTTS) {
        Promise.resolve(scene.StartTTS(false)).catch((e) => console.warn("[PlaylistPanel] StartTTS failed:", e));
      }
      return;
    }
    panel.speechListening = false;
    panel.setText(panel.speakBtn, "Speak");
    panel.setStyle(panel.speakBtn, "backgroundColor", "#ad1457");
    const id = `fvp-${Date.now()}`;
    panel.speechId = id;
    if (!panel.onTranscription) {
      const onTrans = (e) => {
        const d = e && e.detail || {};
        if (!panel.speechId || d.id && d.id !== panel.speechId) return;
        panel.speechId = null;
        if (panel.speechTimer) clearTimeout(panel.speechTimer);
        const words = String(d.message || "").trim();
        if (!words) {
          panel.setStatus("Didn't catch that. Try again.");
          return;
        }
        openSearch(panel);
        setSearchText(panel, words);
        doSearch(panel);
      };
      panel.onTranscription = onTrans;
      try {
        if (scene.On) scene.On("transcription", panel.onTranscription);
      } catch (e) {
      }
    }
    panel.setStatus("Turning your words into text...", 0);
    if (panel.speechTimer) clearTimeout(panel.speechTimer);
    panel.speechTimer = setTimeout(() => {
      if (panel.speechId !== id) return;
      panel.speechId = null;
      panel.setStatus("Speech to text didn't answer.", 8e3);
    }, 15e3);
    if (scene.StopTTS) {
      Promise.resolve(scene.StopTTS(id)).catch((e) => console.warn("[PlaylistPanel] StopTTS failed:", e));
    }
  }
  function isPreviewing(panel, v) {
    return !!(v && panel.core.previewVideo && panel.core.previewVideo.link === v.link);
  }
  function previewSong(panel, v) {
    if (!v || !v.link) return;
    if (isPreviewing(panel, v)) {
      stopPreview(panel);
      return;
    }
    if (typeof panel.core.startPreview === "function") panel.core.startPreview(v);
    panel.previewLyricsRev = (panel.previewLyricsRev || 0) + 1;
    if (!v.lyrics && wantsLyrics(v, panel.core.lyrics, true)) askPreviewLyrics(panel, v, { kept: true });
    panel.setStatus(`Previewing "${v.title || "song"}" on your screen — only you see and hear this.`);
    panel.render();
  }
  function stopPreview(panel, silent) {
    if (!panel.core || !panel.core.previewVideo) return;
    if (typeof panel.core.stopPreview === "function") panel.core.stopPreview();
    if (!silent) panel.setStatus("Stopped preview.");
    panel.renderSoon();
  }
  function singIt(panel, v) {
    if (isInQueue(panel)) {
      panel.setStatus("You are already in the singer queue.");
      return;
    }
    const shown = isPreviewing(panel, v) && panel.lyricsFeed ? panel.lyricsFeed.source : null;
    const song = shown && shown.id && (!v.lyrics || !v.lyrics.id && v.lyrics.offset) ? Object.assign({}, v, { lyrics: Object.assign({ id: shown.id }, v.lyrics, v.lyrics ? {} : { auto: true }) }) : v;
    stopPreview(panel, true);
    send(panel, Commands.ADD_TO_PLAYERS, song);
    panel.setStatus(canAdd(panel) ? `You're in the queue to sing "${v.title}"` : `"${v.title}" will be added once the host approves it`);
    setTab(panel, "playlist");
  }

  // src/playlist-panel/actions-phone.ts
  function askPasteCode(panel) {
    openSearch(panel);
    send(panel, Commands.PASTE_CODE_REQUEST);
    panel.setStatus("Getting a code for your phone...", 0);
  }
  function showPasteCode(panel, data) {
    const code = data && data.code;
    if (!code) return;
    const ms = data.expiresIn || 6e5;
    panel.pasteCode = code;
    panel.setText(panel.phoneUrlLabel, `${panel.core.hostUrl}/paste`);
    showPasteQr(panel, code);
    panel.setText(panel.phoneCodeLabel, `${code.slice(0, 3)} ${code.slice(3)}`);
    panel.setText(panel.phoneExpiryLabel, `Works for ${Math.round(ms / 6e4)} minutes, only for you.`);
    panel.setStatus("");
    if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
    panel.pasteCodeTimer = setTimeout(() => hidePasteCode(panel), ms);
    openSearch(panel);
    panel.render();
  }
  async function showPasteQr(panel, code) {
    if (panel.destroyed) return;
    panel.display(panel.phoneQrEl, false);
    if (typeof FireQR === "undefined") await panel.core.setupScript(null, "qr");
    if (panel.destroyed || panel.pasteCode !== code) return;
    const rows = typeof FireQR !== "undefined" ? FireQR.make(`${panel.core.getProtocol()}://${panel.core.hostUrl}/p/${code}`.toUpperCase()) : null;
    panel.setText(panel.phoneScanLabel, rows ? "Scan this with your phone, or go to" : "On your phone, go to");
    if (!rows || !panel.phoneQrEl || !panel.phoneQrBoxes) return;
    await drawQr(panel, panel.phoneQrEl, rows, panel.phoneQrBoxes);
    if (panel.destroyed || panel.pasteCode !== code) return;
    panel.display(panel.phoneQrEl, true);
  }
  function hidePasteCode(panel) {
    if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
    panel.pasteCode = null;
    panel.render();
  }
  function pasteFromPhone(panel, data) {
    const text = String(data && data.text || "").trim();
    if (!text) return;
    hidePasteCode(panel);
    openSearch(panel);
    setSearchText(panel, text.slice(0, 500));
    doSearch(panel);
    panel.core.showToast("Got the link from your phone");
  }

  // src/playlist-panel/messages.ts
  function onMessage(panel, json) {
    const p = panel.core.player;
    switch (json.path) {
      case Commands.PASTE_CODE:
        showPasteCode(panel, json.data);
        break;
      case Commands.PASTE_RECEIVED:
        pasteFromPhone(panel, json.data);
        break;
      case Commands.SEARCH_RESULTS: {
        if (json.searchId !== void 0 && json.searchId !== panel.searchId) break;
        if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
        panel.searchTimer = null;
        panel.searchResults = Array.isArray(json.data) ? json.data : [];
        panel.searchHidden = Math.max(0, Math.floor(Number(json.hidden) || 0));
        console.log(
          `[PlaylistPanel] Got ${panel.searchResults.length} search results${panel.searchHidden ? ` (${panel.searchHidden} hidden as titles for adults)` : ""}.`
        );
        if (panel.pendingSearchKey && panel.searchResults.length) {
          saveSearch(panel, panel.pendingSearchKey.key, panel.pendingSearchKey.query, panel.searchResults, panel.searchHidden);
        }
        panel.pendingSearchKey = null;
        panel.view = "main";
        panel.searchPage = 0;
        resetScroll(panel);
        panel.tab = "search";
        const n = panel.searchResults.length;
        panel.setStatus(n ? panel.tr(n === 1 ? "{count} result" : "{count} results", { count: n }) : "No results.");
        panel.renderSoon();
        break;
      }
      case Commands.ERROR: {
        if (json.searchId !== void 0 && json.searchId !== panel.searchId) break;
        const errObj = json.data && typeof json.data === "object" ? json.data : null;
        const m = errObj && errObj.message ? errObj.message : typeof json.data === "string" ? json.data : "I can't let you do that...";
        if (panel.searchTimer !== null) clearInterval(panel.searchTimer);
        panel.searchTimer = null;
        panel.setStatus(m, 5e3);
        panel.renderSoon();
        break;
      }
      case Commands.SHOW_REPLACE_PROMPT: {
        const rp = json.data;
        if (rp && rp.original && rp.alternative) {
          panel.pendingReplacement = {
            original: rp.original,
            alternative: JSON.parse(JSON.stringify(rp.alternative))
          };
        }
        break;
      }
      case Commands.AUTO_SYNC_STATE_CHANGED: {
        const auto = json.data;
        if (auto && typeof auto.enabled === "boolean") panel.autoSync = auto.enabled;
        break;
      }
      case Commands.LIST_PREVIEW_RESULT:
        onListPreview(panel, json.data);
        break;
      case Commands.RADIO_CHECK_RESULT: {
        const o = panel.browseOffer;
        const d = json.data || {};
        if (o && o.kind === "station" && d.link === o.link) {
          o.check = d.ok ? "ok" : "bad";
          o.error = d.ok ? "" : String(d.error || "").slice(0, 200);
          setBrowseOffer(panel, o);
        }
        break;
      }
      case Commands.LYRICS_CHANGED: {
        const d = json.data;
        const pv = panel.core.previewVideo;
        const late = !!d && typeof d.rev === "number" && d.rev !== (panel.previewLyricsRev || 0);
        if (d && !late && d.preview && d.lyrics && pv && pv.link === d.link && !(d.kept && pv.lyrics)) setPreviewLyrics(panel, d.lyrics);
        break;
      }
      case Commands.LYRICS_LIST:
        onLyricsList(panel, json.data).catch((e) => console.warn("[PlaylistPanel] Could not show the lyrics to pick:", e));
        break;
      case Commands.LISTS_UPDATED:
        loadSavedLists(panel);
        break;
      case Commands.PLAYBACK_UPDATE: {
        const pu = json.data;
        if (pu && pu.type === "initial-sync") pumpLists(panel);
        if (pu && pu.type === "initial-sync" && panel.refreshing) {
          panel.refreshing = false;
          panel.setStatus(panel.karaoke ? "Singer list is up to date." : "Playlist is up to date.");
        }
        break;
      }
    }
    if (json.path === Commands.TRACK_CHANGED) panel.trackPlays = (panel.trackPlays || 0) + 1;
    if (p && !p.paused && p.lastStartTime && [Commands.PLAYBACK_UPDATE, Commands.TRACK_CHANGED, Commands.HOST_SEEK, Commands.PAUSE_STATE_CHANGED].includes(json.path)) {
      panel.clockSkew = Date.now() / 1e3 - (p.lastStartTime + (p.currentTime || 0));
    }
    panel.renderSoon();
  }

  // src/playlist-panel/panel.ts
  var FirePlaylistPanel = class {
    constructor(core) {
      this.core = core;
      this.karaoke = !!core.isKaraoke;
      this.W = 1080;
      this.H = 855;
      this.tab = "playlist";
      this.page = 0;
      this.searchPage = 0;
      this.listsPage = 0;
      this.savedLists = null;
      this.extraLists = [];
      this.listData = /* @__PURE__ */ new Map();
      this.listQueue = [];
      this.listsOut = /* @__PURE__ */ new Map();
      this.listsSocket = null;
      this.searchId = 0;
      this.openListId = null;
      this.searchResults = [];
      this.searchHidden = 0;
      this.searchQuery = "";
      this.searchSource = "youtube";
      this.recentKey = `recent${this.karaoke ? "Karaoke" : "Playlist"}Searches`;
      this.recentSearches = this.loadRecent();
      try {
        localStorage.removeItem(`fvpSearchCache${this.karaoke ? "Karaoke" : ""}`);
      } catch (e) {
      }
      this.searchCacheKey = `fvpSearchCache2${this.karaoke ? "Karaoke" : ""}`;
      this.pendingSearchKey = null;
      this.restoreLastSearch();
      this.userListsKey = `fvpSavedLists:${core.params && (core.params["world-instance"] || core.params.instance) || ""}`;
      const legacyLists = core.params && (core.params["world-legacy-instance"] || core.params["legacy-instance"]);
      this.legacyListsKey = legacyLists ? `fvpSavedLists:${legacyLists}` : null;
      this.userLists = this.loadUserLists();
      this.pendingList = null;
      this.visible = false;
      this.built = false;
      this.failed = false;
      this.clockSkew = 0;
      this.cache = /* @__PURE__ */ new Map();
      this.iconParts = /* @__PURE__ */ new Map();
      this.renderTimer = null;
      this.tickTimer = null;
      this.statusTimer = null;
      this.view = "main";
      this.autoSync = core.autoSync === true;
      this.seekQuery = "";
      this.linkQuery = "";
      this.pendingReplacement = null;
      this.searchTimer = null;
      this.theme = this.loadSetting("fvpPanelTheme", Object.keys(THEMES), "dark");
      this.accent = this.loadSetting("fvpPanelAccent", Object.keys(ACCENTS), "teal");
      this.themedEls = /* @__PURE__ */ new Set();
      this.textEls = /* @__PURE__ */ new Set();
      this.kitButtons = /* @__PURE__ */ new Set();
      this.i18n = typeof FvpI18n !== "undefined" ? new FvpI18n((name) => core.setupScript(null, name)) : null;
      this.onMessageFn = (msg) => this.onMessage(msg);
      core.addMessageListener(this.onMessageFn);
    }
    // ---- storage
    loadSetting(key, choices, def) {
      return loadSetting(key, choices, def);
    }
    saveSetting(key, value) {
      saveSetting(key, value);
    }
    loadRecent() {
      return loadRecent(this);
    }
    saveRecent(query) {
      saveRecent(this, query);
    }
    searchKey(query, source) {
      return searchKey(this, query, source);
    }
    matureTag() {
      return matureTag(this);
    }
    keptResults(hit) {
      return keptResults(this, hit);
    }
    readSearchCache() {
      return readSearchCache(this);
    }
    cachedSearch(key) {
      return cachedSearch(this, key);
    }
    saveSearch(key, query, results, hidden) {
      saveSearch(this, key, query, results, hidden);
    }
    markShown(key) {
      markShown(this, key);
    }
    restoreLastSearch() {
      restoreLastSearch(this);
    }
    loadUserLists() {
      return loadUserLists(this);
    }
    saveUserLists() {
      saveUserLists(this);
    }
    withoutMature(items) {
      return withoutMature(this, items);
    }
    searchSources() {
      return searchSources(this);
    }
    // ---- language
    tr(text, vars) {
      return translate(this, text, vars);
    }
    trText(text) {
      return trText(this, text);
    }
    setLanguage(code) {
      return setLanguage(this, code);
    }
    // ---- theme
    themeColour(token) {
      return themeColour(this, token);
    }
    themed(el, key, value) {
      return themed(this, el, key, value);
    }
    applyStyles(el, styles, parent) {
      applyStyles(this, el, styles, parent);
    }
    applyTheme() {
      applyTheme(this);
    }
    applyTabsLook() {
      applyTabsLook(this);
    }
    setTheme(theme) {
      setTheme(this, theme);
    }
    setAccent(accent) {
      setAccent(this, accent);
    }
    // ---- UI kit controls
    kitIconUrl(name) {
      return kitIconUrl(this, name);
    }
    kitVariant(el, variant) {
      kitVariant(this, el, variant);
    }
    kitText(el, text) {
      kitText(this, el, text);
    }
    kitButton(parent, text, onClick, styles, round) {
      return kitButton(this, parent, text, onClick, styles, round);
    }
    kitStyle(el, key, value) {
      kitStyle(this, el, key, value);
    }
    kitIcons(parent, text) {
      return kitIcons(this, parent, text);
    }
    kitScrollColumn(parent, styles) {
      return kitScrollColumn(this, parent, styles);
    }
    kitDropdown(parent, choices, onPick, styles) {
      return kitDropdown(this, parent, choices, onPick, styles);
    }
    setDropdownChoices(dd, choices) {
      setDropdownChoices(this, dd, choices);
    }
    setDropdownValue(dd, key) {
      setDropdownValue(this, dd, key);
    }
    fillLookChoices() {
      fillLookChoices(this);
    }
    bindClick(el, onClick) {
      bindClick(this, el, onClick);
    }
    kitSurface(parent, styles) {
      return kitSurface(this, parent, styles);
    }
    kitHeading(parent, text, eyebrow) {
      return kitHeading(this, parent, text, eyebrow);
    }
    kitOption(parent, labelText, description) {
      return kitOption(this, parent, labelText, description);
    }
    kitToggle(parent, onChange) {
      return kitToggle(this, parent, onChange);
    }
    kitSlider(parent, onChange) {
      return kitSlider(this, parent, onChange);
    }
    kitChip(parent, text, onClick, variant, icon) {
      return kitChip(this, parent, text, onClick, variant, icon);
    }
    lockIcon(parent, isOpen, size) {
      return lockIcon(this, parent, isOpen, size);
    }
    kitRowLook(el, value) {
      kitRowLook(this, el, value);
    }
    vec3(str, def) {
      return def === null ? vec3(str, null) : vec3(str, def);
    }
    toUnityPos(v) {
      return toUnityPos(v);
    }
    toUnityEuler(v) {
      return toUnityEuler(v);
    }
    v3(p) {
      return v3(p);
    }
    q4(q) {
      return q4(q);
    }
    qInv(q) {
      return qInv(q);
    }
    qMul(a, b) {
      return qMul(a, b);
    }
    qEuler(e) {
      return qEuler(e);
    }
    qRotate(q, v) {
      return qRotate(q, v);
    }
    qToEuler(q) {
      return qToEuler(q);
    }
    poseOf(pos, euler) {
      return poseOf(pos, euler);
    }
    timeCode(seconds) {
      return timeCode(seconds);
    }
    parseTime(str) {
      return parseTime(str);
    }
    withTimeout(promise, ms, what) {
      return withTimeout(promise, ms, what);
    }
    plainSymbols(text) {
      return plainSymbols(text);
    }
    sourceName(link2) {
      return sourceName(link2);
    }
    // ---- elements & factories
    ready(el) {
      return ready(el);
    }
    _changed(el, key, value) {
      return changed(this, el, key, value);
    }
    setText(el, text, literal) {
      setText(this, el, text, literal);
    }
    setIconText(el, file, rest) {
      setIconText(this, el, file, rest);
    }
    applyIconText(part) {
      applyIconText(this, part);
    }
    display(el, on) {
      display(this, el, on);
    }
    setStyle(el, key, value) {
      setStyle(this, el, key, value);
    }
    setStatus(text, ms) {
      setStatus(this, text, ms);
    }
    sendToggle(toggle2, path, key) {
      sendToggle(this, toggle2, path, key);
    }
    setOnOff(toggle2, on) {
      setOnOff(this, toggle2, on);
    }
    div(parent, styles) {
      return div(this, parent, styles);
    }
    label(parent, text, styles) {
      return label(this, parent, text, styles);
    }
    button(parent, text, onClick, styles) {
      return button(this, parent, text, onClick, styles);
    }
    link(parent, text, url, styles) {
      return link(this, parent, text, url, styles);
    }
    openLink(url) {
      openLink(this, url);
    }
    scrollColumn(parent) {
      return scrollColumn(this, parent);
    }
    textField(parent, placeholder, onValue, onEnter, isSearch) {
      return textField(this, parent, placeholder, onValue, onEnter, isSearch);
    }
    // ---- build & teardown
    build() {
      return build(this);
    }
    _build() {
      return buildInternal(this);
    }
    buildPageNav(parent) {
      return buildPageNav(this, parent);
    }
    buildKitMore(rootEl, row) {
      return buildKitMore(this, rootEl, row);
    }
    makeRow(parent) {
      return makeRow(this, parent);
    }
    setRowLines(slot, parts, dur) {
      setRowLines(this, slot, parts, dur);
    }
    growRows() {
      return growRows(this);
    }
    resetScroll() {
      resetScroll(this);
    }
    addProgressSeek(el) {
      addProgressSeek(this, el);
    }
    checkAlive() {
      checkAlive(this);
    }
    destroy() {
      destroy(this);
    }
    // ---- logs, build marks & QR
    youtubeTracks() {
      return youtubeTracks(this);
    }
    mixedFiles() {
      return mixedFiles();
    }
    warnMixedFiles() {
      warnMixedFiles(this);
    }
    showLog() {
      showLog(this);
    }
    showLogSoon() {
      showLogSoon(this);
    }
    logDetails() {
      return logDetails(this);
    }
    shareLog() {
      return shareLog(this);
    }
    showQr() {
      return showQr(this);
    }
    drawQr(el, rows, boxes) {
      return drawQr(this, el, rows, boxes);
    }
    drawQrNow(el, rows, boxes, run) {
      return drawQrNow(this, el, rows, boxes, run);
    }
    // ---- placement & grab handle
    addGrabHandle() {
      return addGrabHandle(this);
    }
    setKinematic(on) {
      setKinematic(this, on);
    }
    watchMover() {
      return watchMover(this);
    }
    moverLocalPose() {
      return moverLocalPose(this);
    }
    stopDrift() {
      stopDrift(this);
    }
    toggle(where) {
      return toggle(this, where);
    }
    moveTo(pos) {
      return moveTo(this, pos);
    }
    fixedPlace(posAttr, rotAttr, defRot) {
      return fixedPlace(this, posAttr, rotAttr, defRot);
    }
    frontPose(fromHand) {
      return frontPose(this, fromHand);
    }
    lookedAway() {
      return lookedAway(this);
    }
    singerPose() {
      return singerPose(this);
    }
    singerPoseFromLayout() {
      return singerPoseFromLayout(this);
    }
    place(where, fromHand, fresh) {
      return place(this, where, fromHand, fresh);
    }
    placeNow(where, fromHand, fresh) {
      return placeNow(this, where, fromHand, fresh);
    }
    setLocal(o, pos, euler, onPos) {
      return setLocal(this, o, pos, euler, onPos);
    }
    open(keepView) {
      return open(this, keepView);
    }
    close() {
      return close(this);
    }
    // ---- dragging
    buildDragBar() {
      return buildDragBar(this);
    }
    localUid() {
      return localUid(this);
    }
    setupHandMarkers() {
      return setupHandMarkers(this);
    }
    removeHandMarkers() {
      removeHandMarkers(this);
    }
    watchButtons() {
      watchButtons(this);
    }
    pickHand(grab, t, at) {
      return pickHand(this, grab, t, at);
    }
    startPanelDrag(e) {
      startPanelDrag(this, e);
    }
    beginPanelDrag(d, e) {
      return beginPanelDrag(this, d, e);
    }
    dragTick() {
      dragTick(this);
    }
    ensureCatchPlane() {
      return ensureCatchPlane(this);
    }
    showGrip() {
      showGrip(this);
    }
    endPanelDrag() {
      endPanelDrag(this);
    }
    // ---- actions
    isHost() {
      return isHost(this);
    }
    listItems() {
      return listItems(this);
    }
    addWaits() {
      return addWaits(this);
    }
    isInQueue() {
      return isInQueue(this);
    }
    currentSinger() {
      return currentSinger(this);
    }
    canAdd() {
      return canAdd(this);
    }
    send(path, data) {
      return send(this, path, data);
    }
    sendMine(serverPath, playerPath, data) {
      return sendMine(this, serverPath, playerPath, data);
    }
    pageSize() {
      return pageSize();
    }
    tabStart() {
      return tabStart(this);
    }
    setTabStart(start) {
      setTabStart(this, start);
    }
    tabItems() {
      return tabItems(this);
    }
    maxStart(total) {
      return maxStart(total);
    }
    changePage(delta) {
      changePage(this, delta);
    }
    showFrom(start) {
      showFrom(this, start);
    }
    currentStart() {
      return currentStart(this);
    }
    showCurrent() {
      showCurrent(this);
    }
    refresh(showStatus) {
      refresh(this, showStatus);
    }
    changeTrack(delta) {
      changeTrack(this, delta);
    }
    setTab(tab) {
      setTab(this, tab);
    }
    setView(view) {
      setView(this, view);
    }
    controlLevel(player) {
      return controlLevel(player);
    }
    controlLevels() {
      return controlLevels(this);
    }
    controlText(level) {
      return controlText(this, level);
    }
    setControl(level) {
      setControl(this, level);
    }
    trackLength() {
      return trackLength(this);
    }
    currentPlaybackTime() {
      return currentPlaybackTime(this);
    }
    liveRange() {
      return liveRange(this);
    }
    doSeek() {
      doSeek(this);
    }
    goLive() {
      goLive(this);
    }
    seekBy(delta) {
      seekBy(this, delta);
    }
    addVideo(v) {
      addVideo(this, v);
    }
    addLink() {
      addLink(this);
    }
    openSearch() {
      openSearch(this);
    }
    pulseSearchNudge(on) {
      pulseSearchNudge(this, on);
    }
    closeSearch() {
      closeSearch(this);
    }
    confirmReplace() {
      confirmReplace(this);
    }
    dismissReplace() {
      dismissReplace(this);
    }
    modeName(mode) {
      return modeName(mode);
    }
    switchMode() {
      switchMode(this);
    }
    adminTakeOver() {
      adminTakeOver(this);
    }
    useDefaultMode() {
      useDefaultMode(this);
    }
    toggleSpeech() {
      toggleSpeech(this);
    }
    askPasteCode() {
      askPasteCode(this);
    }
    showPasteCode(data) {
      showPasteCode(this, data);
    }
    showPasteQr(code) {
      return showPasteQr(this, code);
    }
    hidePasteCode() {
      hidePasteCode(this);
    }
    pasteFromPhone(data) {
      pasteFromPhone(this, data);
    }
    isPreviewing(v) {
      return isPreviewing(this, v);
    }
    previewSong(v) {
      previewSong(this, v);
    }
    stopPreview(silent) {
      stopPreview(this, silent);
    }
    singIt(v) {
      singIt(this, v);
    }
    ytVideoNow() {
      return ytVideoNow(this);
    }
    // ---- browse & donate
    canBrowse() {
      return canBrowse(this);
    }
    toggleBrowse() {
      return toggleBrowse(this);
    }
    browsePlace() {
      return browsePlace();
    }
    browsePosition(place2) {
      return browsePosition(this, place2);
    }
    moveBrowse() {
      moveBrowse(this);
    }
    toggleDonate() {
      return toggleDonate(this);
    }
    onDonateMessage(e) {
      onDonateMessage(this, e);
    }
    closeDonate() {
      closeDonate(this);
    }
    closeBrowse() {
      closeBrowse(this);
    }
    onBrowseMessage(msg) {
      onBrowseMessage(this, msg);
    }
    askRadioCheck(link2) {
      askRadioCheck(this, link2);
    }
    setBrowseOffer(offer) {
      setBrowseOffer(this, offer);
    }
    addBrowseOffer(now) {
      return addBrowseOffer(this, now);
    }
    showEpisodes(link2) {
      showEpisodes(this, link2);
    }
    // ---- search
    showSearchSource() {
      showSearchSource(this);
    }
    toggleSourceGrid() {
      return toggleSourceGrid(this);
    }
    pickSource(key) {
      pickSource(this, key);
    }
    setSearchText(text) {
      setSearchText(this, text);
    }
    searchOption(option) {
      searchOption(this, option);
    }
    addSearchWord(word) {
      addSearchWord(this, word);
    }
    clearResults() {
      clearResults(this);
    }
    clearRecent() {
      clearRecent(this);
    }
    doSearch() {
      doSearch(this);
    }
    searchTubiHere(q, data) {
      return searchTubiHere(this, q, data);
    }
    // ---- saved lists
    listIn(text) {
      return listIn(this, text);
    }
    askAboutList(text) {
      return askAboutList(this, text);
    }
    showStation(item) {
      showStation(this, item);
    }
    answerListPrompt(choice) {
      answerListPrompt(this, choice);
    }
    sharedLists() {
      return sharedLists(this);
    }
    shareList(id) {
      shareList(this, id);
    }
    unshareList(list) {
      unshareList(this, list);
    }
    saveList(id) {
      saveList(this, id);
    }
    removeList(id) {
      removeList(this, id);
    }
    removeExtraList(id) {
      removeExtraList(this, id);
    }
    getLists() {
      return getLists(this);
    }
    listEntries() {
      return listEntries(this);
    }
    loadSavedLists() {
      loadSavedLists(this);
    }
    requestList(id, force) {
      requestList(this, id, force);
    }
    isTubiSeries(link2) {
      return isTubiSeries(link2);
    }
    loadSeriesHere(id) {
      return loadSeriesHere(this, id);
    }
    pumpLists() {
      pumpLists(this);
    }
    scheduleListExpiry() {
      scheduleListExpiry(this);
    }
    checkListRequests() {
      checkListRequests(this);
    }
    onListPreview(data) {
      onListPreview(this, data);
    }
    toggleList(id) {
      toggleList(this, id);
    }
    readingHere(id) {
      return readingHere(this, id);
    }
    appendList(id) {
      appendList(this, id);
    }
    replaceWithList(id) {
      replaceWithList(this, id);
    }
    browseList(id) {
      browseList(this, id);
    }
    // ---- messages
    onMessage(json) {
      onMessage(this, json);
    }
    // ---- render
    renderSoon() {
      renderSoon(this);
    }
    setTimeText(text) {
      setTimeText(this, text);
    }
    progressWidth() {
      return progressWidth(this);
    }
    updateTime() {
      updateTime(this);
    }
    livePercent(t, range) {
      return livePercent(t, range);
    }
    render() {
      render(this);
    }
    thumbUrl(url, link2) {
      return thumbUrl(this, url, link2);
    }
    setThumb(slot, url, link2) {
      setThumb(this, slot, url, link2);
    }
    reapplyThumbsSoon() {
      reapplyThumbsSoon(this);
    }
    setButtons(slot, defs) {
      setButtons(this, slot, defs);
    }
    fillPlaylistRow(slot, v, i, player, host) {
      fillPlaylistRow(this, slot, v, i, player, host);
    }
    fillWaitingRow(slot, w, host) {
      fillWaitingRow(this, slot, w, host);
    }
    fillSingerRow(slot, s, i, singers, host) {
      fillSingerRow(this, slot, s, i, singers, host);
    }
    fillSearchRow(slot, v, host, inPlaylist) {
      fillSearchRow(this, slot, v, host, inPlaylist);
    }
    fillListRow(slot, list, host, allowAdd) {
      fillListRow(this, slot, list, host, allowAdd);
    }
    fillListItemRow(slot, entry, host, allowAdd, inPlaylist) {
      fillListItemRow(this, slot, entry, host, allowAdd, inPlaylist);
    }
  };
  return __toCommonJS(index_exports);
})();
var ACCENTS = __fvpPlaylistPanel.ACCENTS;
var FirePlaylistPanel = __fvpPlaylistPanel.FirePlaylistPanel;
if (typeof window !== 'undefined') window.FirePlaylistPanel = FirePlaylistPanel;
