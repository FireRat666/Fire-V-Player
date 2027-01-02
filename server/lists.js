// Generated from src/server/lists.ts by `npm run build`. Do not edit directly.

// src/server/lists/common.ts
var MAX_ITEMS = 300;
var MAX_LIST_BYTES = 256 * 1024;
var CONCURRENCY = 4;
var LIST_TTL = 5 * 60 * 1e3;
var PARTIAL_LIST_TTL = 60 * 1e3;
var VIDEO_TTL = 6 * 60 * 60 * 1e3;
var FETCH_TIMEOUT_MS = 1e4;
var USER_AGENT = "Mozilla/5.0 (compatible; Fire-V-Player)";
var TtlCache = class {
  constructor(max) {
    this.max = max;
    this.map = /* @__PURE__ */ new Map();
  }
  remember(key, ttl, fn) {
    const hit = this.map.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = Promise.resolve().then(fn);
    this.map.set(key, { value, expires: Date.now() + ttl });
    value.catch(() => {
      if (this.map.get(key) && this.map.get(key).value === value) this.map.delete(key);
    });
    if (this.map.size > this.max) {
      const oldest = this.map.keys().next();
      if (!oldest.done) this.map.delete(oldest.value);
    }
    return value;
  }
  /**
   * Keeps `key` for at most `ttl` from now (a list loaded with some of it missing), while it's still
   * `value` (the load that was partial), not one that has replaced it since.
   */
  shorten(key, ttl, value) {
    const hit = this.map.get(key);
    if (hit && (value === void 0 || hit.value === value)) hit.expires = Math.min(hit.expires, Date.now() + ttl);
  }
};
var listCache = new TtlCache(100);
var videoCache = new TtlCache(3e3);
var ListError = class extends Error {
};
function decodeEntities(text) {
  return String(text || "").replace(/&#(\d+);/g, (m, n) => Number(n) > 0 && Number(n) <= 1114111 ? String.fromCodePoint(Number(n)) : m).replace(/&#x([0-9a-f]+);/gi, (m, n) => parseInt(n, 16) > 0 && parseInt(n, 16) <= 1114111 ? String.fromCodePoint(parseInt(n, 16)) : m).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
var clean = (s, max = 200) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
var stripExtension = (name) => String(name || "").replace(/\.[a-z0-9]{2,5}$/i, "");
function errorMessage(err) {
  return err instanceof ListError ? err.message : "Could not load that playlist.";
}

// src/server/lists/deps.ts
var dns = require("dns");
var net = require("net");
var http = require("http");
var https = require("https");
var zlib = require("zlib");
var { Readable } = require("stream");
var MediaSources = require("../public/media-sources.js");
var media = require("./media.js");
var streaming = require("./streaming.js");
var archive = require("./archive.js");
var radio = require("./radio.js");
var loc = require("./loc.js");
var eso = require("./eso.js");
var { getInnertube } = require("./youtube/youtubeiService.js");
var Scraper = require("./youtube/scraper.js");

// src/server/lists/links.ts
function parseLinkList(text) {
  const entries = [];
  let title = "";
  let pendingTitle = "";
  for (const raw of String(text || "").replace(/^\ufeff/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const inf = /^#EXTINF:[^,]*,(.*)$/i.exec(line);
      if (inf) pendingTitle = inf[1].trim();
      const name = /^#PLAYLIST:(.*)$/i.exec(line);
      if (name && !title) title = name[1].trim();
      continue;
    }
    const tokens = line.split(/\s+/);
    const at = Math.max(0, tokens.findIndex((t) => /^(https?|rtspt?):\/\//i.test(t)));
    const inline = tokens.filter((_, i) => i !== at).join(" ").replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, "");
    const itemTitle = pendingTitle || inline;
    entries.push(itemTitle ? { input: tokens[at], title: itemTitle } : { input: tokens[at] });
    pendingTitle = "";
  }
  return { title, entries };
}
function youtubePlaylistId(input) {
  const s = String(input || "").trim();
  if (/^(PL|OLAK5uy_|UU|FL|LL)[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  const u = MediaSources.parseUrl(s);
  const detected = u ? MediaSources.detect(s) : null;
  if (!u || !detected || detected.type !== "youtube") return null;
  const list = u.searchParams.get("list") || "";
  return /^(PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]{10,}$/.test(list) ? list : null;
}
function youtubeVideoId(input) {
  return MediaSources.youtubeId(input) || null;
}
function listSource(input) {
  const s = String(input || "").trim();
  const u = MediaSources.parseUrl(s);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const detected = MediaSources.detect(s);
  if (detected && detected.type === "youtube") return null;
  const site = streaming.listSource(u);
  if (site) return site;
  const locPage = loc.listSource(u);
  if (locPage) return locPage;
  const esoPage = eso.listSource(u);
  if (esoPage) return esoPage;
  if (host === "docs.google.com" && parts[0] === "document" && parts[1] === "d" && parts[2]) {
    return { kind: "file", url: `https://docs.google.com/document/d/${encodeURIComponent(parts[2])}/export?format=txt`, name: "Google Doc" };
  }
  if (host === "drive.google.com") {
    const folder = parts.indexOf("folders");
    const folderId = folder >= 0 ? parts[folder + 1] : parts[0] === "embeddedfolderview" ? u.searchParams.get("id") : "";
    if (folderId && /^[A-Za-z0-9_-]{10,}$/.test(folderId)) return { kind: "drivefolder", id: folderId, name: "Google Drive folder" };
    const fileId = parts[0] === "file" && parts[1] === "d" ? parts[2] : u.searchParams.get("id");
    if (fileId && /^[A-Za-z0-9_-]{10,}$/.test(fileId)) {
      return { kind: "file", url: `https://drive.usercontent.google.com/download?id=${fileId}&export=download`, name: "Google Drive file" };
    }
    return null;
  }
  if (host === "archive.org" && parts[0] === "details" && parts[1]) {
    return { kind: "archive", id: parts[1], name: parts[1] };
  }
  const fileName = () => {
    let name = parts[parts.length - 1] || u.hostname;
    try {
      name = decodeURIComponent(name);
    } catch (e) {
    }
    return stripExtension(name);
  };
  if (host === "dropbox.com" || host.endsWith(".dropbox.com")) {
    const url = new URL(u.href);
    if (host === "dropbox.com") {
      url.searchParams.delete("raw");
      url.searchParams.set("dl", "1");
    }
    return { kind: "file", url: url.href, name: fileName() };
  }
  if (detected) return null;
  return { kind: "file", url: u.href, name: fileName() };
}
function isListSource(input) {
  return !!listSource(input);
}
function isSingleLink(src) {
  const s = String(src || "").trim();
  if (!MediaSources.parseUrl(s) || youtubePlaylistId(s) || isListSource(s)) return false;
  return !!youtubeVideoId(s) || !!MediaSources.detect(s);
}
function isPlaylistSource(src) {
  return !!youtubePlaylistId(src) || isListSource(src) || isSingleLink(src);
}

// src/server/lists/public-fetch.ts
function ipv6Words(ip) {
  let s = String(ip).toLowerCase().split("%")[0];
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    if (!net.isIPv4(tail[2])) return null;
    const [a, b, c, d] = tail[2].split(".").map(Number);
    s = `${tail[1]}${(a << 8 | b).toString(16)}:${(c << 8 | d).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || halves.length === 2 && fill === 0) return null;
  const parts = [...head, ...Array(fill).fill("0"), ...rest];
  if (parts.length !== 8 || parts.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;
  return parts.map((h) => parseInt(h, 16));
}
function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127 || a === 198 && (b === 18 || b === 19);
  }
  const w = ipv6Words(ip);
  if (!w) return true;
  const v4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  const firstFiveZero = w.slice(0, 5).every((x) => x === 0);
  if (firstFiveZero && w[5] === 65535) return isPrivateAddress(v4(w[6], w[7]));
  if (firstFiveZero && w[5] === 0) return w[6] === 0 && w[7] <= 1 || isPrivateAddress(v4(w[6], w[7]));
  if (w[0] === 100 && w[1] === 65435 && w.slice(2, 6).every((x) => x === 0)) return isPrivateAddress(v4(w[6], w[7]));
  if (w[0] === 100 && w[1] === 65435 && w[2] === 1) return true;
  if (w[0] === 8194) return isPrivateAddress(v4(w[1], w[2]));
  if (w[0] === 8193 && w[1] === 0) return true;
  return (w[0] & 65024) === 64512 || (w[0] & 65472) === 65152 || (w[0] & 65472) === 65216 || (w[0] & 65280) === 65280;
}
function assertPublicUrl(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new ListError("Only http and https links can be loaded.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new ListError("That link is not on the public internet.");
  if (net.isIP(host) && isPrivateAddress(host)) throw new ListError("That link is not on the public internet.");
}
function publicLookup(hostname, options, callback) {
  let opts;
  let cb;
  if (typeof options === "function") {
    cb = options;
    opts = {};
  } else {
    opts = options || {};
    cb = callback;
  }
  dns.lookup(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return cb(new ListError(`Could not find ${hostname}.`));
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
      return cb(new ListError("That link is not on the public internet."));
    }
    if (opts && opts.all) return cb(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
}
function requestPublic(url, signal, extraHeaders) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.request(u, {
      method: "GET",
      lookup: publicLookup,
      signal,
      headers: { "User-Agent": USER_AGENT, "Accept": "text/plain, */*;q=0.8", "Accept-Encoding": "gzip, deflate, br", ...extraHeaders || {} }
    }, (res) => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(res.headers)) {
        [].concat(value).forEach((v) => headers.append(name, String(v)));
      }
      const status = res.statusCode || 0;
      if (status < 200 || status > 599 || [204, 205, 304].includes(status)) {
        res.resume();
        resolve(new Response(null, { status: status >= 200 && status <= 599 ? status : 502, headers }));
        return;
      }
      const encoding = String(res.headers["content-encoding"] || "").toLowerCase();
      const unzip = encoding === "gzip" ? zlib.createGunzip() : encoding === "deflate" ? zlib.createInflate() : encoding === "br" ? zlib.createBrotliDecompress() : null;
      const body = unzip ? res.pipe(unzip) : res;
      if (unzip) {
        res.on("error", (e) => unzip.destroy(e));
        headers.delete("content-encoding");
        headers.delete("content-length");
      }
      resolve(new Response(Readable.toWeb(body), { status, headers }));
    });
    req.on("error", (err) => reject(err instanceof ListError ? err : err && err.name === "AbortError" ? new ListError("That link took too long to answer.") : new ListError("Could not load that link.")));
    req.end();
  });
}
async function fetchPublic(url, opts = {}) {
  const signal = opts.signal || AbortSignal.timeout(FETCH_TIMEOUT_MS);
  for (let hop = 0; hop < 6; hop++) {
    assertPublicUrl(url);
    if (opts.httpsOnly && !/^https:/i.test(url)) throw new ListError("That link redirects away from https.");
    const res = await requestPublic(url, signal, opts.headers);
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      try {
        await res.body?.cancel();
      } catch (e) {
      }
      url = new URL(location, url).href;
      continue;
    }
    try {
      res.finalUrl = url;
    } catch (e) {
    }
    return res;
  }
  throw new ListError("That link redirects too many times.");
}
function dispositionName(res) {
  const cd = res.headers.get("content-disposition") || "";
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd);
  let name = "";
  if (star) {
    try {
      name = decodeURIComponent(star[1]);
    } catch (e) {
    }
  }
  if (!name) name = ((/filename\s*=\s*"([^"]*)"/.exec(cd) || /filename\s*=\s*([^;]+)/.exec(cd) || [])[1] || "").trim();
  return stripExtension(name);
}
function looksBinary(bytes) {
  if (!bytes.length) return false;
  let odd = 0;
  for (const b of bytes) if (b === 0 || b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12) odd++;
  return odd / bytes.length > 0.02;
}
async function fetchListText(url) {
  const res = await fetchPublic(url);
  const cancel = async () => {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
  };
  if (!res.ok) {
    await cancel();
    if (res.status === 404) throw new ListError("List file not found.");
    if (res.status === 401 || res.status === 403) throw new ListError("That list file is not shared publicly.");
    throw new ListError(`The list file's site answered ${res.status}.`);
  }
  const type = (res.headers.get("content-type") || "").toLowerCase();
  if (/^(video|audio|image)\//.test(type) && !/mpegurl|scpls/.test(type)) {
    await cancel();
    throw new ListError("That link is a media file, not a list of links.");
  }
  if (Number(res.headers.get("content-length") || 0) > MAX_LIST_BYTES) {
    await cancel();
    throw new ListError("That list file is too big (256 KB at most).");
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  let checked = !/^application\/octet-stream/.test(type);
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_LIST_BYTES) {
      try {
        await reader.cancel();
      } catch (e) {
      }
      throw new ListError("That list file is too big (256 KB at most).");
    }
    chunks.push(value);
    if (!checked && total >= 512) {
      checked = true;
      if (looksBinary(Buffer.concat(chunks).subarray(0, 512))) {
        try {
          await reader.cancel();
        } catch (e) {
        }
        throw new ListError("That link is a media file, not a list of links.");
      }
    }
  }
  if (!checked && looksBinary(Buffer.concat(chunks))) throw new ListError("That link is a media file, not a list of links.");
  const text = Buffer.concat(chunks).toString("utf8");
  if (/^\s*<(!doctype|html)/i.test(text)) throw new ListError("That link opens a web page, not a text file of links. Share it publicly, or use its direct or download link.");
  return { text, name: dispositionName(res), type };
}
async function fetchJson(url) {
  const res = await fetchPublic(url);
  if (!res.ok) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    throw new ListError(`The site answered ${res.status}.`);
  }
  return res.json();
}

// src/server/lists/youtube.ts
var scraper = new Scraper();
function youtubeVideo(id) {
  return videoCache.remember(id, VIDEO_TTL, async () => {
    const v = await scraper.getVideoByUrl(`https://www.youtube.com/watch?v=${id}`);
    return { title: clean(v.title) || "YouTube video", thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, duration: Number(v.duration) || 0, link: `https://www.youtube.com/watch?v=${id}` };
  });
}
var ytText = (t) => {
  if (t == null) return "";
  if (typeof t === "string") return t;
  const obj = t;
  if (typeof obj.text === "string") return obj.text;
  return typeof obj.toString === "function" && obj.toString() !== "[object Object]" ? obj.toString() : "";
};
function youtubePlaylistEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const v = raw;
  const videoId = v.id || v.videoId || v.content_id;
  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
  let title = v.title ? ytText(v.title) : v.metadata && v.metadata.title ? ytText(v.metadata.title) : "";
  if (!title) title = "Unknown Title";
  let durationMs = 0;
  let durationText = "";
  if (v.duration) {
    if (typeof v.duration === "string") durationText = v.duration;
    else durationText = typeof v.duration.text === "string" ? v.duration.text : "";
  } else if (v.content_image && Array.isArray(v.content_image.overlays)) {
    const bottomOverlay = v.content_image.overlays.find((o) => o.type === "ThumbnailBottomOverlayView");
    if (bottomOverlay && Array.isArray(bottomOverlay.badges) && bottomOverlay.badges.length > 0) {
      durationText = bottomOverlay.badges[0].text || "";
    }
  }
  if (durationText) {
    const parts = durationText.split(":").map(Number);
    if (parts.length === 2) durationMs = (parts[0] * 60 + parts[1]) * 1e3;
    else if (parts.length === 3) durationMs = (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1e3;
  } else if (v.duration && typeof v.duration === "object" && typeof v.duration.seconds === "number") {
    durationMs = v.duration.seconds * 1e3;
  }
  if (!Number.isFinite(durationMs)) durationMs = 0;
  let thumbnail = "";
  if (Array.isArray(v.thumbnails) && v.thumbnails.length > 0) thumbnail = v.thumbnails[v.thumbnails.length - 1].url || "";
  else if (v.thumbnail && typeof v.thumbnail.url === "string") thumbnail = v.thumbnail.url;
  else if (v.thumbnail && Array.isArray(v.thumbnail.thumbnails) && v.thumbnail.thumbnails.length > 0) thumbnail = v.thumbnail.thumbnails[v.thumbnail.thumbnails.length - 1].url || "";
  else if (v.content_image && Array.isArray(v.content_image.image) && v.content_image.image.length > 0) thumbnail = v.content_image.image[v.content_image.image.length - 1].url || "";
  else thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  return { title: clean(title), thumbnail, duration: durationMs, link: `https://www.youtube.com/watch?v=${videoId}` };
}
function youtubePlaylist(playlistId, max) {
  return listCache.remember(`yt:${max}:${playlistId}`, LIST_TTL, async () => {
    const yt = await getInnertube();
    let page;
    try {
      page = await yt.getPlaylist(playlistId);
    } catch (e) {
      throw new ListError("Could not load that YouTube playlist. It might be private or empty.");
    }
    const title = clean(page.info && ytText(page.info.title) || "") || "YouTube playlist";
    let videos = [...page.items || []];
    let more = !!page.has_continuation;
    while (videos.length < max && more) {
      page = await page.getContinuation();
      if (!page.items || !page.items.length) {
        more = false;
        break;
      }
      videos = videos.concat(page.items);
      more = !!page.has_continuation;
    }
    const seen = /* @__PURE__ */ new Set();
    const items = [];
    for (const v of videos) {
      const item = youtubePlaylistEntry(v);
      if (!item || seen.has(item.link)) continue;
      seen.add(item.link);
      items.push(item);
      if (items.length >= max) break;
    }
    if (!items.length) throw new ListError("That YouTube playlist has no videos that can be played.");
    return { title, items, truncated: more || videos.length > max };
  });
}

// src/server/lists/folders.ts
function parseDriveFolderPage(html) {
  const title = decodeEntities((/<title>([^<]*)<\/title>/i.exec(String(html || "")) || [])[1] || "").trim();
  const files = [];
  for (const part of String(html || "").split('<div class="flip-entry" id="entry-').slice(1)) {
    const id = part.slice(0, part.indexOf('"'));
    const name = decodeEntities((/<div class="flip-entry-title">([^<]*)</.exec(part) || [])[1] || "").trim();
    const mimeType = (/\/type\/([a-z]+\/[a-z0-9.+-]+)"/i.exec(part) || [])[1] || (/aria-label="Folder"/.test(part) ? "application/vnd.google-apps.folder" : "");
    if (id && name) files.push({ id, name, mimeType });
  }
  return { title, files };
}
var ARCHIVE_EXT = /\.(mp4|m4v|webm|ogv|mp3|ogg|m4a|flac|wav|opus)$/i;
function archiveItem(id, max) {
  return listCache.remember(`ia:${max}:${id}`, LIST_TTL, async () => {
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) throw new ListError("That is not an archive.org item.");
    const meta = await fetchJson(`https://archive.org/metadata/${encodeURIComponent(id)}`);
    const files = meta && Array.isArray(meta.files) ? meta.files : [];
    const playable = files.filter((f) => Boolean(f && typeof f.name === "string" && ARCHIVE_EXT.test(f.name) && !/\/?__ia_thumb|\.ia\.mp4$/i.test(f.name)));
    const rank = (n) => /\.mp4$/i.test(n) ? 0 : /\.webm$/i.test(n) ? 1 : /\.(m4v|ogv)$/i.test(n) ? 2 : 3;
    const byVideo = /* @__PURE__ */ new Map();
    for (const f of playable) {
      const key = String(f.original || f.name).replace(/\.[a-z0-9]{2,5}$/i, "").replace(/(_512kb|\.ia)$/i, "");
      const had = byVideo.get(key);
      if (!had || rank(f.name) < rank(had.name)) byVideo.set(key, f);
    }
    const chosen = [...byVideo.values()].sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" }));
    if (!chosen.length) throw new ListError("That archive.org item has no video or audio files.");
    const rawMetaTitle = meta && meta.metadata ? meta.metadata.title : void 0;
    const itemTitle = clean((Array.isArray(rawMetaTitle) ? rawMetaTitle[0] : rawMetaTitle) || id);
    const mature = archive.isMatureMeta(meta && meta.metadata);
    const items = chosen.slice(0, max).map((f) => ({
      title: clean(chosen.length === 1 ? itemTitle : f.title || stripExtension(f.name.split("/").pop())) || itemTitle,
      thumbnail: `https://archive.org/services/img/${encodeURIComponent(id)}`,
      // Seconds ("370.3"), or sometimes "m:ss" / "h:mm:ss".
      duration: Math.round(String(f.length || "").split(":").reduce((acc, n) => acc * 60 + Number(n), 0) * 1e3) || 0,
      link: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split("/").map(encodeURIComponent).join("/")}`,
      mature
    }));
    return { title: itemTitle, items, truncated: chosen.length > max };
  });
}
async function driveFolder(id, max) {
  const res = await fetchPublic(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}`);
  const html = await res.text();
  if (res.status === 404) throw new ListError("Drive folder not found, or not shared with anyone who has the link.");
  if (!res.ok) throw new ListError(`Google Drive answered ${res.status}.`);
  const listing = parseDriveFolderPage(html);
  const videos = listing.files.filter((f) => /^(video|audio)\//i.test(f.mimeType)).sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" }));
  if (!videos.length) throw new ListError("That Drive folder has no videos in it (or is not shared publicly).");
  const items = [];
  for (const f of videos.slice(0, max)) {
    const link = `https://drive.google.com/file/d/${f.id}/view`;
    const m = MediaSources.detect(link);
    items.push({ title: clean(stripExtension(f.name)) || "Google Drive video", thumbnail: "", duration: 0, link: m && m.url || link });
  }
  return { title: clean(listing.title) || "Google Drive folder", items, truncated: videos.length > max };
}

// src/server/lists/load.ts
async function resolveEntry(entry, limit, state = {}) {
  const input = entry.input;
  if (!input || input.length > 2048) return [];
  const titled = (item2) => entry.title ? { ...item2, title: clean(entry.title) || item2.title } : item2;
  const playlistId = youtubePlaylistId(input);
  const videoId = youtubeVideoId(input);
  if (playlistId && !videoId) return (await youtubePlaylist(playlistId, limit)).items;
  if (videoId) {
    try {
      return [titled(await youtubeVideo(videoId))];
    } catch (e) {
      return [];
    }
  }
  const source = listSource(input);
  if (source && source.kind === "streaming") {
    const list = await streaming.loadList(source);
    if (list.partial) state.partial = true;
    if (list.truncated) state.truncated = true;
    return list.items.slice(0, limit);
  }
  if (source && source.kind === "loc") return (await loc.loadList(source)).items.slice(0, limit);
  if (source && source.kind === "eso") return (await eso.loadList(source)).items.slice(0, limit);
  if (source && source.kind === "archive") {
    const item2 = await archiveItem(source.id, limit);
    return item2.items.length === 1 ? [titled(item2.items[0])] : item2.items;
  }
  const named = (st) => [entry.title ? { ...st, title: `${clean(entry.title, 190)} (radio)` } : st];
  const detected = MediaSources.detect(input);
  const station = !detected ? await media.sniffRadio(input) : null;
  if (station) return named(station);
  if (!detected) return [];
  const item = await media.resolveMediaLink(input);
  if (item && /#radio$/.test(item.link)) return named(item);
  return item ? [titled({
    title: clean(item.title),
    thumbnail: item.thumbnail || "",
    duration: Number(item.duration) || 0,
    link: item.link,
    ...typeof item.mature === "boolean" ? { mature: item.mature } : {}
  })] : [];
}
async function resolveEntries(entries, limit) {
  const results = new Array(entries.length);
  const state = { partial: false };
  let next = 0;
  const worker = async () => {
    while (next < entries.length) {
      const i = next++;
      try {
        results[i] = await resolveEntry(entries[i], limit, state);
      } catch (e) {
        results[i] = [];
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, entries.length) }, worker));
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const item of results.flat()) {
    const key = youtubeVideoId(item.link) || item.link;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return {
    items: items.slice(0, limit),
    truncated: items.length > limit || !!state.truncated,
    dropped: entries.length - results.filter((r) => r && r.length).length,
    partial: !!state.partial
  };
}
function loadList(src, limit = MAX_ITEMS) {
  const source = listSource(src);
  if (!source) return Promise.reject(new ListError("That link is not a playlist, a list file of links, a Google Doc, a Drive folder or an archive.org item."));
  limit = Math.max(1, Math.min(MAX_ITEMS, limit));
  const key = `list:${limit}:${src}`;
  const loaded = listCache.remember(key, LIST_TTL, async () => {
    if (source.kind === "drivefolder") return { dropped: 0, ...await driveFolder(source.id, limit) };
    if (source.kind === "archive") return { dropped: 0, ...await archiveItem(source.id, limit) };
    if (source.kind === "streaming" || source.kind === "loc" || source.kind === "eso") {
      const list = source.kind === "loc" ? await loc.loadList(source) : source.kind === "eso" ? await eso.loadList(source) : await streaming.loadList(source);
      if (!list.items.length) throw new ListError("That list has nothing in it that can play here.");
      return { title: list.title, items: list.items.slice(0, limit), truncated: !!list.truncated || list.items.length > limit, dropped: 0, partial: !!list.partial };
    }
    let fetched;
    try {
      fetched = await fetchListText(source.url);
    } catch (e) {
      const msg = e.message;
      const station = /media file/.test(msg || "") ? await media.sniffRadio(src) : null;
      if (station) return { title: clean(station.title, 120), items: [station], truncated: false, dropped: 0, station: true };
      throw e;
    }
    const { text, name, type } = fetched;
    if (radio.looksLikeRadio(text, type)) {
      const station = await media.sniffRadio(src);
      if (station) return { title: clean(station.title, 120), items: [station], truncated: false, dropped: 0, station: true };
    }
    const parsed = parseLinkList(text);
    const entries = parsed.entries.slice(0, MAX_ITEMS);
    if (!entries.length) throw new ListError("That file has no links in it.");
    const { items, truncated, dropped, partial } = await resolveEntries(entries, limit);
    if (!items.length) throw new ListError("None of the links in that file can be played.");
    return { title: clean(parsed.title || name || source.name, 120) || "Playlist", items, truncated: truncated || parsed.entries.length > MAX_ITEMS, dropped, partial };
  });
  loaded.then((list) => {
    if (list && list.partial) listCache.shorten(key, PARTIAL_LIST_TTL, loaded);
  }, () => {
  });
  return loaded;
}
function loadAny(src, youtubeMax = 500) {
  const s = String(src || "").trim();
  const playlistId = youtubePlaylistId(s);
  if (playlistId) return youtubePlaylist(playlistId, youtubeMax);
  if (isSingleLink(s)) return loadSingle(s);
  return loadList(s);
}
function loadSingle(src, limit = MAX_ITEMS) {
  return listCache.remember(`single:${src}`, LIST_TTL, async () => {
    const { items } = await resolveEntries([{ input: src }], limit);
    if (!items.length) throw new ListError("That video or stream can't be found or played.");
    return { title: clean(items.length === 1 ? items[0].title : src, 120) || "Video", items, truncated: false, dropped: 0 };
  });
}

// src/server/lists.ts
module.exports = {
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
