// Generated from src/media-sources/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['media-sources'] = '__FVP_BUILD__';

var MediaSources = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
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

  // src/media-sources/index.ts
  var index_exports = {};
  __export(index_exports, {
    MediaSources: () => MediaSources
  });

  // src/media-sources/constants.ts
  var FILE_EXT = /\.(mp4|webm|ogv|ogg|mov|m4v|mp3|m4a|wav|flac|aac|opus)$/i;
  var IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;
  var SOMAFM_PAGES = /* @__PURE__ */ new Set([
    "about",
    "support",
    "contact",
    "faq",
    "news",
    "listen",
    "player",
    "player24",
    "merch",
    "store",
    "donate",
    "privacy",
    "legal",
    "playlists",
    "recent",
    "songhistory",
    "shop",
    "app",
    "apps",
    "login",
    "search",
    "popular",
    "archive"
  ]);
  var MUSIC_PAGES = /* @__PURE__ */ new Set([
    "discover",
    "explore",
    "trending",
    "search",
    "charts",
    "stream",
    "you",
    "pages",
    "settings",
    "upload",
    "feed",
    "library",
    "genres",
    "tags",
    "jobs",
    "legal",
    "developers",
    "oembed",
    "login",
    "signup",
    "popular",
    "world",
    "playlists",
    "dashboard",
    "signin",
    "messages",
    "notifications",
    "premium",
    "pro",
    "about",
    "blog",
    "live"
  ]);
  var MUSIC_LISTS = /* @__PURE__ */ new Set([
    "sets",
    "albums",
    "tracks",
    "popular-tracks",
    "reposts",
    "likes",
    "followers",
    "following",
    "comments",
    "playlists",
    "playlist",
    "album",
    "song",
    "songs",
    "uploads",
    "favorites",
    "listens",
    "stream",
    "spotlight",
    "collectibles"
  ]);
  var TWITCH_PAGES = /* @__PURE__ */ new Set([
    "videos",
    "directory",
    "p",
    "downloads",
    "jobs",
    "settings",
    "subscriptions",
    "inventory",
    "wallet",
    "search",
    "friends",
    "messages",
    "drops",
    "turbo",
    "prime",
    "store",
    "login",
    "signup"
  ]);
  var STREAMABLE_PAGES = /* @__PURE__ */ new Set([
    "login",
    "logout",
    "signup",
    "pricing",
    "upload",
    "terms",
    "privacy",
    "about",
    "contact",
    "help",
    "settings",
    "videos",
    "support",
    "blog",
    "jobs",
    "press",
    "tools",
    "faq",
    "features",
    "enterprise",
    "business",
    "copyright",
    "dmca",
    "account",
    "library",
    "labels",
    "discover",
    "guidelines"
  ]);
  var TRUSTED = /* @__PURE__ */ new Set([
    "youtube",
    "twitch",
    "twitchclip",
    "vimeo",
    "archive",
    "loc",
    "tubi",
    "nasa",
    "eso",
    "bilibili",
    "beatsaver",
    "soundcloud",
    "audiomack",
    "mixcloud",
    "audius",
    "hayasaka",
    "monochrome",
    "amhook",
    "peertube",
    "owncast",
    "streamable"
  ]);
  var UNTRUSTED_MESSAGE = "This world only plays YouTube, Twitch, Vimeo, Tubi, NASA+, Internet Archive, Library of Congress, ESO, PeerTube, Owncast, Streamable, BeatSaver, SoundCloud, Audiomack, Mixcloud, Audius, Hayasaka (JioSaavn), Monochrome, am-hook, Fantastic and radio directory (Shoutcast, Radio Browser, SomaFM, internet-radio.com) links. Its owner can allow other links with the untrusted-links snippet setting.";
  var SUITABLE_RATINGS = /* @__PURE__ */ new Set([
    "G",
    "PG",
    "PG-13",
    "TV-Y",
    "TV-Y7",
    "TV-Y7-FV",
    "TV-G",
    "TV-PG",
    "TV-14"
  ]);
  var MATURE_MESSAGE = "This video is for adults, and this world doesn't allow those. Its owner can allow them with the mature-links snippet setting.";
  var UNRATED_SITE_MESSAGE = "Bilibili videos have no ratings, so they only play where the world allows titles for adults. Its owner can allow them with the mature-links snippet setting.";

  // src/media-sources/am-hook.ts
  var SONG = /^song\/[^/]+\/([1-9]\d{0,19})\/?$/;
  var ALBUM = /^album\/(?:[^/]+\/)?[1-9]\d{0,19}\/?$/;
  function parseAmHookSong(link) {
    let url;
    try {
      url = new URL(link);
    } catch (e) {
      return null;
    }
    const host = url.hostname;
    if (host !== "music.zhaarey.cn" && host !== "music.1412520.xyz") return null;
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    const page = /^\/https:\/{1,2}music\.apple\.com\/([a-z]{2})\/(.+)$/.exec(url.pathname);
    if (!page) return null;
    const [, storefront, path] = page;
    const song = SONG.exec(path);
    if (song) return { host, storefront, id: song[1] };
    const tracks = url.searchParams.getAll("i");
    if (!ALBUM.test(path) || tracks.length !== 1 || !/^[1-9]\d{0,19}$/.test(tracks[0])) return null;
    return { host, storefront, id: tracks[0] };
  }

  // src/media-sources/detect.ts
  function parseUrl(link) {
    try {
      const u = new URL(String(link || "").trim());
      return /^https?:$/.test(u.protocol) ? u : null;
    } catch (e) {
      return null;
    }
  }
  function detect(link) {
    const rtsp = /^rtspt?:\/\/((?:[a-z0-9-]+\.)*vrcdn\.(?:live|video|cloud))(?::\d+)?\/live\/([A-Za-z0-9_-]{1,100})\/?$/i.exec(String(link || "").trim());
    if (rtsp) return { type: "mpegts", live: true, url: `https://${rtsp[1].toLowerCase()}/live/${rtsp[2]}.live.ts` };
    const u = parseUrl(link);
    if (!u) return null;
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com") {
      return { type: "youtube" };
    }
    const CLIP = /^[A-Za-z0-9_-]{3,100}$/;
    if (host === "clips.twitch.tv") {
      const slug = parts[0] === "embed" ? u.searchParams.get("clip") || "" : parts[0] || "";
      return CLIP.test(slug) ? { type: "twitchclip", clip: slug, channel: "" } : null;
    }
    if (host === "twitch.tv" && parts[1] === "clip" && CLIP.test(parts[2] || "") && /^[a-zA-Z0-9_]{2,25}$/.test(parts[0])) {
      return { type: "twitchclip", clip: parts[2], channel: parts[0].toLowerCase() };
    }
    if (host === "twitch.tv" && parts[0] === "clip" && CLIP.test(parts[1] || "")) {
      return { type: "twitchclip", clip: parts[1], channel: "" };
    }
    if (host === "twitch.tv" || host === "player.twitch.tv") {
      if (host === "player.twitch.tv") {
        const video = (u.searchParams.get("video") || "").replace(/^v/, "");
        if (/^\d+$/.test(video)) return { type: "twitch", video };
        const channel = u.searchParams.get("channel") || "";
        return /^[a-zA-Z0-9_]{2,25}$/.test(channel) ? { type: "twitch", channel: channel.toLowerCase() } : null;
      }
      if (parts[0] === "videos" && /^\d+$/.test(parts[1] || "")) return { type: "twitch", video: parts[1] };
      if (parts.length === 1 && /^[a-zA-Z0-9_]{2,25}$/.test(parts[0]) && !TWITCH_PAGES.has(parts[0].toLowerCase())) {
        return { type: "twitch", channel: parts[0].toLowerCase() };
      }
      return null;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const i = parts.findIndex((p) => /^\d+$/.test(p));
      if (i === -1) return null;
      const next = parts[i + 1] || "";
      const hash = u.searchParams.get("h") || (/^[0-9a-f]{6,}$/i.test(next) ? next : "");
      return { type: "vimeo", id: parts[i], hash };
    }
    if (host === "biliplayer.91vrchat.com" && /^\/player\/?$/.test(u.pathname)) {
      const inner = detect(u.searchParams.get("url") || "");
      if (!inner || inner.type !== "bilibili") return null;
      const page = `https://www.bilibili.com/video/${inner.id}/${(inner.part || 1) > 1 ? `?p=${inner.part}` : ""}`;
      return { type: "file", url: `https://biliplayer.91vrchat.com/player/?url=${encodeURIComponent(page)}`, bilibili: page };
    }
    if (host === "btv.rspark.cn") {
      const inner = parts.length === 1 && /^(BV[0-9A-Za-z]{10}|av\d{1,12})$/i.test(parts[0]) ? detect(`https://www.bilibili.com/video/${parts[0]}/`) : !parts.length ? detect(u.searchParams.get("url") || "") : null;
      if (!inner || inner.type !== "bilibili") return null;
      const page = `https://www.bilibili.com/video/${inner.id}/${(inner.part || 1) > 1 ? `?p=${inner.part}` : ""}`;
      return { type: "file", url: `https://btv.rspark.cn/?url=${encodeURIComponent(page)}`, bilibili: page };
    }
    if (host === "bilibili.com" || host === "player.bilibili.com") {
      const part = Math.max(1, Math.min(999, parseInt(u.searchParams.get("p") || u.searchParams.get("page") || "1", 10) || 1));
      let id = "";
      if (host === "player.bilibili.com") {
        const aid = u.searchParams.get("aid") || "";
        id = u.searchParams.get("bvid") || (/^\d{1,12}$/.test(aid) ? `av${aid}` : "");
      } else {
        const i = parts.indexOf("video");
        if (i === 0 || i === 1 && /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/i.test(parts[0])) id = parts[i + 1] || "";
      }
      if (/^BV[0-9A-Za-z]{10}$/.test(id)) return { type: "bilibili", id, part };
      if (/^av\d{1,12}$/i.test(id)) return { type: "bilibili", id: id.toLowerCase(), part };
      return null;
    }
    if (/(^|\.)(vdo|obs)\.ninja$/.test(host)) {
      const q = (k) => u.searchParams.get(k) || "";
      const scene = u.searchParams.has("scene") || u.searchParams.has("s");
      const name = q("view") || q("v") || (scene ? q("room") || q("r") : "");
      return name ? { type: "vdoninja", name: name.slice(0, 100) } : null;
    }
    if (host === "screen.sdq.st" && u.protocol === "https:") {
      const room = (u.searchParams.get("room") || "").trim();
      return room ? { type: "sdq", room: room.slice(0, 100), origin: u.origin } : null;
    }
    if (host === "archive.org" || /\.archive\.org$/.test(host)) {
      const ID = /^[A-Za-z0-9._-]{1,200}$/;
      let i = -1;
      if (host === "archive.org" && ["details", "embed", "download"].includes(parts[0])) i = 1;
      else if (host !== "archive.org" && parts.indexOf("items") !== -1) i = parts.indexOf("items") + 1;
      const id = i > 0 ? parts[i] || "" : "";
      if (!ID.test(id)) return null;
      let file = "";
      try {
        file = parts.slice(i + 1).map(decodeURIComponent).join("/");
      } catch (e) {
      }
      if (!FILE_EXT.test(file)) file = "";
      if (parts[0] !== "details" && file) return { type: "file", archive: id, file };
      return { type: "archive", id, file };
    }
    if (host === "publicdomainmovie.net") {
      const id = parts[0] === "movie.php" ? u.searchParams.get("id") || "" : "";
      if (id) return /^[A-Za-z0-9._-]{1,200}$/.test(id) ? { type: "archive", id, file: "" } : null;
      if (parts[0] === "movie" && parts[1]) return { type: "archive", page: `https://publicdomainmovie.net/movie/${encodeURIComponent(parts[1])}` };
      return null;
    }
    if (host === "music.zhaarey.cn" || host === "music.1412520.xyz") {
      const song = parseAmHookSong(link);
      if (!song) return null;
      const { host: site, storefront, id } = song;
      return {
        type: "amhook",
        id,
        site,
        storefront,
        url: `https://${site}/https://music.apple.com/${storefront}/song/_/${id}`
      };
    }
    if (host === "beatsaver.com") {
      const id = /^(maps|beatmap)$/.test(parts[0] || "") && parts.length === 2 ? parts[1].toLowerCase() : "";
      return /^[0-9a-f]{1,8}$/.test(id) ? { type: "beatsaver", id, stream: true } : null;
    }
    if (["soundcloud.com", "m.soundcloud.com", "audiomack.com", "mixcloud.com", "audius.co"].includes(host)) {
      const NAME = /^[\p{L}\p{N}._%~()'!*-]{1,200}$/u;
      let names = parts;
      if (host === "audiomack.com") {
        const p = parts[0] === "embed" ? parts.slice(1) : parts;
        names = p.length !== 3 ? [] : p[1] === "song" ? [p[0], p[2]] : p[0] === "song" ? [p[1], p[2]] : [];
      }
      const secret = host.endsWith("soundcloud.com") && names.length === 3 && /^s-[A-Za-z0-9]{4,40}$/.test(names[2]);
      if (!(names.length === 2 || secret) || !names.every((n) => NAME.test(n))) return null;
      if (MUSIC_PAGES.has(names[0].toLowerCase()) || MUSIC_LISTS.has(names[1].toLowerCase())) return null;
      const id = names.join("/");
      if (host === "audius.co") return { type: "audius", id, stream: true };
      return { type: host === "audiomack.com" ? "audiomack" : host === "mixcloud.com" ? "mixcloud" : "soundcloud", id };
    }
    if (host === "jiosaavn.com" && parts[0] === "song" && (parts.length === 2 || parts.length === 3)) {
      const id = parts[parts.length - 1];
      return /^[A-Za-z0-9_,-]{6,20}$/.test(id) ? { type: "hayasaka", id, stream: true } : null;
    }
    if ((host === "monochrome.st" || host === "monochrome.tf") && parts[0] === "track" && parts.length === 2) {
      const id = parts[1];
      return /^\d{17,20}$/.test(id) ? { type: "monochrome", id, stream: true } : null;
    }
    if (host === "loc.gov" || host === "lccn.loc.gov" || host === "hdl.loc.gov") {
      const ID = /^[A-Za-z]{0,8}\d{6,14}$/;
      if (host === "loc.gov" && parts[0] === "item" && ID.test(parts[1] || "")) return { type: "loc", id: parts[1] };
      if (host === "lccn.loc.gov" && parts.length === 1 && ID.test(parts[0])) return { type: "loc", id: parts[0] };
      const handle = host === "hdl.loc.gov" && parts[0] === "loc.mbrsmi" ? parts[1] : host === "loc.gov" && parts[0] === "resource" && /^mbrsmi\./.test(parts[1] || "") ? parts[1].slice(7) : "";
      const m = /^([a-z]{2,20})\.(\d{1,12})$/.exec(handle || "");
      if (m) return { type: "loc", collection: m[1], number: m[2] };
    }
    if (host === "tile.loc.gov" && FILE_EXT.test(u.pathname)) return { type: "file", loc: true };
    if (host === "tubitv.com") {
      const kinds = {
        movies: "movie",
        "tv-shows": "episode",
        series: "series"
      };
      const kind = kinds[parts[0]];
      const id = parts[1] || "";
      if (!kind || !/^\d{1,12}$/.test(id)) return null;
      if (kind !== "series") return { type: "tubi", kind, id, stream: true };
      const season = /^season-(\d{1,3})$/.exec(parts[3] || parts[2] || "");
      return season ? { type: "tubi", kind, id, season: Number(season[1]) } : { type: "tubi", kind, id };
    }
    if (host === "eso.org" || host === "esahubble.org") {
      const at = host === "eso.org" ? parts[0] === "public" ? parts.indexOf("videos") : -1 : parts[0] === "videos" ? 0 : -1;
      const rest = at >= 0 && at <= 2 ? parts.slice(at + 1) : [];
      const id = rest.length === 1 ? rest[0] : "";
      if (/^[A-Za-z0-9_.-]{1,120}$/.test(id) && !/^(archive|search|feed|list|category|viewall)$/.test(id)) {
        return { type: "eso", site: host === "eso.org" ? "eso" : "hubble", id };
      }
      return null;
    }
    if ((host === "cdn.eso.org" || host === "cdn.esahubble.org") && FILE_EXT.test(u.pathname)) return { type: "file", eso: true };
    if (host === "plus.nasa.gov") {
      const slug = parts[0] === "video" ? parts[1] || "" : "";
      return /^[a-z0-9-]{1,200}$/.test(slug) ? { type: "nasa", slug, stream: true } : null;
    }
    const tube = /^\/(?:w|videos\/(?:watch|embed))\/([1-9A-HJ-NP-Za-km-z]{22}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/.exec(u.pathname);
    if (tube && u.protocol === "https:" && !u.port && host.includes(".")) {
      return { type: "peertube", site: u.hostname.toLowerCase(), id: tube[1], stream: true };
    }
    if (u.hash === "#owncast") {
      return u.protocol === "https:" && !u.port && !parts.length && !u.search && host.includes(".") ? { type: "owncast", site: u.hostname.toLowerCase(), live: true, stream: true } : null;
    }
    if (host === "streamable.com") {
      const code = (/^[eos]$/.test(parts[0] || "") ? parts[1] : parts.length === 1 ? parts[0] : "") || "";
      return /^[a-z0-9]{3,12}$/.test(code) && !STREAMABLE_PAGES.has(code) ? { type: "streamable", id: code } : null;
    }
    if (host === "drive.google.com") {
      const id = parts[0] === "file" && parts[1] === "d" ? parts[2] : /^(open|uc)$/.test(parts[0] || "") ? u.searchParams.get("id") : "";
      return id && /^[A-Za-z0-9_-]{10,}$/.test(id) ? { type: "file", drive: true, url: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t` } : null;
    }
    if (host === "drive.usercontent.google.com") {
      const id = u.searchParams.get("id") || "";
      return parts[0] === "download" && /^[A-Za-z0-9_-]{10,}$/.test(id) ? { type: "file", drive: true } : null;
    }
    if (host === "dropbox.com" && FILE_EXT.test(u.pathname)) {
      const url = new URL(u.href);
      url.searchParams.delete("dl");
      url.searchParams.set("raw", "1");
      return { type: "file", url: url.href };
    }
    if (/^(directory|yp)\.shoutcast\.com$/.test(host) && /^\/sbin\/tunein-station\.(m3u|pls|xspf)$/i.test(u.pathname)) {
      const id = u.searchParams.get("id") || "";
      return /^\d{1,12}$/.test(id) ? { type: "radio", site: "shoutcast", id, stream: true } : null;
    }
    if (host === "radio-browser.info" && parts[0] === "history") {
      const id = (parts[1] || "").toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? { type: "radio", site: "radiobrowser", id, stream: true } : null;
    }
    if (host === "somafm.com" && parts.length === 1 && /^[a-z0-9]{2,40}$/.test(parts[0]) && !SOMAFM_PAGES.has(parts[0])) {
      return { type: "radio", site: "somafm", id: parts[0], stream: true };
    }
    if (u.hash === "#internet-radio" && /^https?:$/.test(u.protocol)) {
      const id = u.href.replace(/#.*$/, "");
      return id.length <= 500 ? { type: "radio", site: "internetradio", id, listed: true, stream: true } : null;
    }
    if (host === "internet-radio.com" && parts[0] === "station" && parts.length === 2 && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(parts[1])) {
      return { type: "radio", site: "internetradio", id: parts[1].toLowerCase(), stream: true };
    }
    if (host === "rcast.net" && parts[0] === "dir" && /^\d{1,9}$/.test(parts[1] || "") && parts.length <= 3) {
      return { type: "radio", site: "rcast", id: parts[1], stream: true };
    }
    if (host === "radiomontecarlo.net" && (["web-radio", "playlist"].includes(parts[0]) && parts.length === 2 && /^[a-z0-9][a-z0-9-]{0,119}$/.test(parts[1]) || parts[0] === "radio-onair" && parts.length === 1)) {
      return { type: "radio", site: "rmc", id: parts.join("/"), stream: true };
    }
    if (host === "ondacast.com") {
      const p = /^[a-z]{2}$/.test(parts[0] || "") ? parts.slice(1) : parts.slice();
      if (p[0] === "listen") p.shift();
      if (p[0] === "station" && p.length === 2 && /^[a-z0-9][a-z0-9-]{0,119}$/.test(p[1])) return { type: "radio", site: "ondacast", id: p[1], stream: true };
    }
    const pls = host === "api.somafm.com" && parts.length === 1 ? /^([a-z0-9]{2,40}?)(?:32|64|128|130|256|320)?\.pls$/i.exec(parts[0]) : null;
    if (pls) return { type: "radio", site: "somafm", id: pls[1].toLowerCase(), stream: true };
    if (u.hash === "#radio" || /\.(pls|xspf)$/i.test(u.pathname)) return { type: "radio", stream: true };
    if (/\.m3u8$/i.test(u.pathname)) return { type: "hls" };
    if (/\.mpd$/i.test(u.pathname)) return { type: "dash" };
    if (/\.ts$/i.test(u.pathname)) return { type: "mpegts", live: /\.live\.ts$/i.test(u.pathname) };
    if (FILE_EXT.test(u.pathname)) return { type: "file" };
    if (IMAGE_EXT.test(u.pathname)) return { type: "image" };
    return null;
  }
  function nameFromLink(link) {
    const m = detect(link);
    if (m && m.drive) return "Google Drive video";
    const u = parseUrl(m && m.url || link);
    if (!u) return "Video";
    const file = u.pathname.split("/").filter(Boolean).pop() || "";
    let name = file;
    try {
      name = decodeURIComponent(file);
    } catch (e) {
    }
    name = name.replace(/(\.live)?\.[a-z0-9]{2,5}$/i, "").replace(/[_+]+/g, " ").trim();
    if (!name || /^(index|playlist|master|live|stream|chunklist|manifest|dash)$/i.test(name)) name = `Stream from ${u.hostname}`;
    return name.slice(0, 120);
  }
  function youtubeId(link) {
    const s = String(link || "").trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
    const media = detect(full);
    if (!media || media.type !== "youtube") return false;
    const u = parseUrl(full);
    if (!u) return false;
    const parts = u.pathname.split("/").filter(Boolean);
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    let id = "";
    if (host === "youtu.be") id = parts[0] || "";
    else if (["embed", "shorts", "live", "v", "e"].includes(parts[0])) id = parts[1] || "";
    else id = u.searchParams.get("v") || "";
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : false;
  }

  // src/media-sources/policy.ts
  function isTrusted(media) {
    return !!media && (TRUSTED.has(media.type) || media.type === "file" && (!!media.archive || !!media.loc || !!media.eso) || media.type === "radio" && !!media.site);
  }
  function tubiMature(ratings) {
    const list = (Array.isArray(ratings) ? ratings : [ratings]).map((r) => {
      const obj = r && typeof r === "object" ? r : null;
      return String((obj ? obj.value || obj.code : r) || "").trim().toUpperCase();
    }).filter(Boolean);
    return !list.length || list.some((r) => !SUITABLE_RATINGS.has(r));
  }
  function needsRating(media) {
    return !!media && (media.type === "tubi" || media.type === "archive" || media.type === "bilibili" || media.type === "beatsaver" || media.type === "peertube" || media.type === "owncast" || media.type === "file" && (!!media.archive || !!media.bilibili));
  }
  function matureMessage(media) {
    const m = typeof media === "string" ? detect(media) : media;
    return m && (m.type === "bilibili" || m.bilibili) ? UNRATED_SITE_MESSAGE : MATURE_MESSAGE;
  }

  // src/media-sources/index.ts
  var MediaSources = {
    detect,
    nameFromLink,
    parseUrl,
    isTrusted,
    youtubeId,
    tubiMature,
    needsRating,
    matureMessage,
    UNTRUSTED_MESSAGE,
    MATURE_MESSAGE
  };
  return __toCommonJS(index_exports);
})().MediaSources;
if ((typeof process !== 'undefined') && process.release && process.release.name.search(/node|io.js/) !== -1) {
  module.exports = MediaSources;
}
