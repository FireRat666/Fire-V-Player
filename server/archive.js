// Generated from src/server/archive.ts by `npm run build`. Do not edit directly.

const https = require("https");
const { TtlCache } = require("./cache.js");
const MediaSources = require("../public/media-sources.js");
const TIMEOUT_MS = 8e3;
const SEARCH_TTL_MS = 10 * 60 * 1e3;
const ITEM_TTL_MS = 60 * 60 * 1e3;
const SEARCH_ROWS = 30;
const AUDIO_ITEMS = 12;
const SONGS_PER_ITEM = 6;
const MAX_ITEM_FILES = 100;
const cache = new TtlCache({ maxEntries: 300 });
const COLLECTIONS = [
  "feature_films",
  "classic_tv",
  "classic_tv_1950s",
  "Film_Noir",
  "SciFi_Horror",
  "silent_films",
  "short_films",
  "classic_cartoons",
  "vintage_cartoons"
];
const HEADERS = { "user-agent": "Mozilla/5.0 (Fire-V-Player)" };
async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
function fetchPage(url) {
  return new Promise((resolve, reject) => {
    const opts = { headers: HEADERS, timeout: TIMEOUT_MS, autoSelectFamilyAttemptTimeout: 2500 };
    const req = https.get(url, opts, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      let html = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        html += chunk;
        if (html.length > 5e5) res.destroy();
      });
      res.on("close", () => resolve(html));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
  });
}
function first(value) {
  return Array.isArray(value) ? value[0] : value;
}
function cleanText(value, max = 200) {
  return String(first(value) || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function parseSeconds(value) {
  const t = String(first(value) || "").trim();
  if (!t) return 0;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t));
  const clock = /(\d+(?::\d{1,2}){1,2})(?:\.\d+)?/.exec(t);
  if (clock) return clock[1].split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
  const h = /(\d+)\s*h/i.exec(t), m = /(\d+)\s*m/i.exec(t), s = /(\d+)\s*s/i.exec(t);
  if (h || m || s) return (h ? +h[1] * 3600 : 0) + (m ? +m[1] * 60 : 0) + (s ? +s[1] : 0);
  return 0;
}
const ADULT_MARKS = /* @__PURE__ */ new Set(["no-preview", "deemphasize"]);
const ADULT_WORDS = /\b(stag ?(films?|reels?|movies?|loops?)|vintage stag|porn|porno|pornography|pornographic|xxx|erotic[as]?|erotica|erotikon|sexploitation|nudie|nudist|nudism|nudes?|nudity|topless|strip-?tease|strippers?|fetish|peep ?shows?|roughies?|x-rated|hentai|sex scenes?|adult (films?|movies?|stars?|actress(es)?|entertainment|content)|adults only)\b/i;
const ADULT_TITLE_WORDS = /\b(naked|burlesque|bondage|spank(ing|ed)?|pin-?ups?|sexy|sex|sexuality|lingerie|cheesecake|stags?|bares?|playgirls?|strips|strip-?off)\b/i;
const ADULT_SUBJECTS = /^\s*(adult|adults|mature|erotic|18\+|nsfw)\s*$/i;
const isAudio = (meta) => /^(audio|etree)$/.test(String(first(meta && meta.mediatype) || ""));
function isMatureMeta(meta) {
  if (!meta) return true;
  const toList = (value) => (Array.isArray(value) ? value : value ? [value] : []).map(String);
  const collections = toList(meta.collection);
  const audio = isAudio(meta);
  if (!audio && !collections.some((c) => COLLECTIONS.includes(c))) return true;
  if (collections.some((c) => ADULT_MARKS.has(c.toLowerCase()))) return true;
  const subjects = toList(meta.subject).map(decodeEntities).flatMap((s) => s.split(/[;,]/));
  if (subjects.some((s) => ADULT_SUBJECTS.test(s))) return true;
  const named = toList(meta.title).map(decodeEntities).concat(subjects).join(" ").replace(/\s+/g, " ");
  if (!audio && ADULT_TITLE_WORDS.test(named)) return true;
  const description = decodeEntities(toList(meta.description).join(" ").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ");
  const all = `${named} ${description}`;
  return ADULT_WORDS.test(all);
}
const NAMED_ENTITIES = { nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", ndash: "-", mdash: "-" };
function decodeEntities(s) {
  const code = (n) => n > 0 && n <= 1114111 ? String.fromCodePoint(n) : " ";
  return String(s || "").replace(/&#(\d{1,7});/g, (m, n) => code(Number(n))).replace(/&#x([0-9a-f]{1,6});/gi, (m, n) => code(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, n.toLowerCase()) ? NAMED_ENTITIES[n.toLowerCase()] : m);
}
function thumbnailFor(id) {
  return `https://archive.org/services/img/${encodeURIComponent(id)}`;
}
function downloadLink(id, name) {
  return `https://archive.org/download/${encodeURIComponent(id)}/${String(name).split("/").map(encodeURIComponent).join("/")}`;
}
function queryWords(term) {
  return String(term || "").replace(/[^\p{L}\p{N}'\s-]/gu, " ").split(/\s+/).map((w) => w.replace(/^[-']+|[-']+$/g, "")).filter(Boolean).slice(0, 12);
}
async function advancedSearch(query, rows = SEARCH_ROWS) {
  const params = new URLSearchParams({ q: query, rows: String(rows), output: "json" });
  for (const f of ["identifier", "title", "runtime", "year", "collection", "subject", "description"]) params.append("fl[]", f);
  params.append("sort[]", "downloads desc");
  const json = await fetchJson(`https://archive.org/advancedsearch.php?${params}`);
  return json && json.response && json.response.docs || [];
}
async function search(term) {
  const words = queryWords(term);
  if (!words.length) return [];
  const key = words.join(" ").toLowerCase();
  return cache.remember(`search:${key}`, SEARCH_TTL_MS, async () => {
    const scope = `mediatype:movies AND collection:(${COLLECTIONS.join(" OR ")}) AND -access-restricted-item:true`;
    let docs = await advancedSearch(`title:(${words.join(" AND ")}) AND ${scope}`);
    if (!docs.length) docs = await advancedSearch(`(${words.join(" AND ")}) AND ${scope}`);
    return docs.filter((d) => !!(d && d.identifier)).map((d) => {
      const year = cleanText(d.year, 4);
      return {
        id: d.identifier,
        title: cleanText(d.title) || d.identifier,
        duration: parseSeconds(d.runtime) * 1e3,
        thumbnail: thumbnailFor(d.identifier),
        link: `https://archive.org/details/${d.identifier}`,
        channel: { name: year ? `Internet Archive, ${year}` : "Internet Archive", link: "" },
        description: "",
        source: "archive",
        mature: isMatureMeta(d)
      };
    });
  });
}
async function getItem(id) {
  if (!/^[A-Za-z0-9._-]{1,200}$/.test(id || "")) throw new Error("That isn't an Internet Archive item.");
  return cache.remember(`item:${id}`, ITEM_TTL_MS, async () => {
    let json;
    try {
      json = await fetchJson(`https://archive.org/metadata/${encodeURIComponent(id)}`);
    } catch (e) {
      throw new Error("Couldn't reach the Internet Archive. Try again in a moment.");
    }
    if (!json || !json.metadata || !Array.isArray(json.files)) throw new Error("That Internet Archive item wasn't found.");
    const meta = json.metadata;
    if (json.is_dark || String(first(meta["access-restricted-item"])) === "true") {
      throw new Error("That Internet Archive item can't be streamed (it is restricted).");
    }
    const audio = isAudio(meta);
    const groups = /* @__PURE__ */ new Map();
    for (const f of json.files) {
      if (!f || typeof f.name !== "string" || !(audio ? /\.(mp3|m4a|ogg)$/i : /\.(mp4|m4v)$/i).test(f.name) || String(f.private) === "true") continue;
      if (!audio && !/h\.?264|mpeg-?4/i.test(String(f.format || ""))) continue;
      const validFile = f;
      const key = validFile.source === "derivative" && validFile.original ? validFile.original : validFile.name;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(validFile);
    }
    const rank = (f) => {
      if (audio) return /64\s*kbps/i.test(String(f.format || "")) ? 2 : /\.mp3$/i.test(f.name) ? 0 : 1;
      const fmt = String(f.format || "");
      const height = Number(f.height) || 0;
      if (/^h\.264$/i.test(fmt)) return 0;
      if (/512kb/i.test(fmt)) return 1;
      return height && height <= 720 ? 2 : 3;
    };
    const files = [];
    for (const list of groups.values()) {
      list.sort((a, b) => rank(a) - rank(b) || Math.abs((Number(a.height) || 480) - 480) - Math.abs((Number(b.height) || 480) - 480));
      files.push(list[0]);
    }
    files.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
    const describe = (f) => ({
      name: f.name,
      title: audio ? trackTitle(f, meta) : cleanText(f.title) || (f.name.split("/").pop() || "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " "),
      duration: parseSeconds(f.length) * 1e3
    });
    const allRaw = [].concat(...groups.values());
    return {
      id,
      title: cleanText(meta.title) || id,
      mature: isMatureMeta(meta),
      ...audio ? { audio: true } : {},
      // The best copy of each video (each group above picked its own best).
      files: files.slice(0, MAX_ITEM_FILES).map(describe),
      // Every copy, for a link straight to one of them.
      allFiles: allRaw.map(describe)
    };
  });
}
function trackTitle(f, meta) {
  const song = cleanText(f.title);
  const artist = cleanText(f.artist) || cleanText(f.creator) || cleanText(meta.creator);
  if (song) return song.toLowerCase().includes(artist.toLowerCase()) ? song : `${artist} - ${song}`.slice(0, 200);
  let name = (String(f.name).split("/").pop() || "").replace(/\.[a-z0-9]+$/i, "");
  try {
    name = decodeURIComponent(name);
  } catch (e) {
  }
  name = cleanText(name.replace(/_/g, " ")).replace(/^(?:[A-Z]{2,6}\d{1,5}-\d{1,3}\s*-|\d{1,3}\s*[-.])\s*(?=\S)/, "");
  return new RegExp("\\p{L}", "u").test(name) ? name : cleanText(meta.title) || name;
}
async function searchAudio(term) {
  const words = queryWords(term);
  if (!words.length) return [];
  return cache.remember(`audio:${words.join(" ").toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const scope = "mediatype:(audio OR etree) AND -collection:(podcasts OR librivoxaudio OR stream_only) AND -access-restricted-item:true";
    let docs = await advancedSearch(`title:(${words.join(" AND ")}) AND ${scope}`, AUDIO_ITEMS);
    if (!docs.length) docs = await advancedSearch(`(${words.join(" AND ")}) AND ${scope}`, AUDIO_ITEMS);
    const items = await Promise.all(docs.map((d) => getItem(String(d.identifier || "")).catch(() => null)));
    const flat = (s) => s.toLowerCase().replace(/['’]/g, "");
    const missing = (title) => words.filter((w) => !flat(title).includes(flat(w))).length;
    const found = [];
    for (const it of items) {
      if (!it || !it.files.length) continue;
      const songs = it.files.map((f) => ({ v: toVideo(it, f, it.files.length > 1), n: missing(`${it.files.length > 1 ? "" : it.title} ${f.title}`) })).sort((a, b) => a.n - b.n);
      const best = songs[0].n;
      found.push(...songs.filter((s) => s.n === best).slice(0, SONGS_PER_ITEM));
    }
    return found.sort((a, b) => a.n - b.n).map((f) => f.v);
  });
}
function toVideo(item, file, many) {
  return {
    // A song goes by its own name (its lyrics are found by it), not its album's.
    title: (item.audio && file.title ? file.title : many ? `${item.title} - ${file.title}` : item.title).slice(0, 200),
    thumbnail: thumbnailFor(item.id),
    duration: file.duration,
    link: downloadLink(item.id, file.name),
    channel: { name: "Internet Archive", link: "" },
    source: "archive",
    mature: item.mature
  };
}
async function identify(link) {
  const m = MediaSources.detect(link);
  if (!m || !(m.type === "archive" || m.archive)) return { id: "", file: "" };
  if (m.id || m.archive) {
    return {
      id: m.id || (typeof m.archive === "string" ? m.archive : ""),
      file: typeof m.file === "string" ? m.file : ""
    };
  }
  if (!m.page) return { id: "", file: "" };
  const pageUrl = m.page;
  return cache.remember(`page:${pageUrl}`, ITEM_TTL_MS, async () => {
    let html = "";
    try {
      html = await fetchPage(pageUrl);
    } catch (e) {
    }
    const found = /movie\.php\?id=([A-Za-z0-9._-]+)(?:\\u0026|&amp;|&)type=\.mp4/.exec(html);
    if (!found) throw new Error("Couldn't find the movie on that page.");
    return { id: found[1], file: "" };
  });
}
async function resolveLinkAll(link) {
  const { id, file } = await identify(link);
  if (!id) throw new Error("That isn't an Internet Archive link.");
  const item = await getItem(id);
  if (file) {
    const own = item.allFiles.find((f) => f.name === file) || { name: file, title: "", duration: 0 };
    return [toVideo(item, own, item.files.length > 1 && !!own.title)];
  }
  if (!item.files.length) throw new Error("That Internet Archive item has no video that can be played here.");
  return item.files.map((f) => toVideo(item, f, item.files.length > 1));
}
async function resolveLink(link) {
  const { id, file } = await identify(link);
  if (id && !file) {
    const item = await getItem(id);
    if (!item.files.length) throw new Error("That Internet Archive item has no video that can be played here.");
    return toVideo(item, item.files[0], false);
  }
  return (await resolveLinkAll(link))[0];
}
async function isMature(link) {
  const { id } = await identify(link);
  if (!id) throw new Error("That isn't an Internet Archive link.");
  return (await getItem(id)).mature;
}
module.exports = { search, searchAudio, getItem, resolveLink, resolveLinkAll, parseSeconds, isMatureMeta, isMature, COLLECTIONS };
