// Generated from src/server/youtube/search.ts by `npm run build`. Do not edit directly.

const { TtlCache } = require("../cache.js");
const SEARCH_URL = "https://www.youtube.com/youtubei/v1/search?prettyPrint=false";
const WEB_CONTEXT = { client: { clientName: "WEB", clientVersion: "2.20250101.00.00", hl: "en", gl: "US" } };
const VIDEOS_ONLY = "EgIQAQ%3D%3D";
const TIMEOUT_MS = 8e3;
const SEARCH_RESULTS = 50;
const MAX_PAGES = 2;
const CACHE_TTL_MS = 10 * 60 * 1e3;
const cache = new TtlCache({ maxEntries: 300 });
let fallbackScraper = null;
function scraper() {
  if (!fallbackScraper) {
    const Scraper = require("./scraper.js");
    fallbackScraper = new Scraper();
  }
  return fallbackScraper;
}
function text(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (typeof node !== "object") return "";
  const n = node;
  if (typeof n.simpleText === "string") return n.simpleText;
  if (Array.isArray(n.runs)) return n.runs.map((r) => r && r.text || "").join("");
  return "";
}
function findAll(root, key, out = [], depth = 0) {
  if (!root || typeof root !== "object" || depth > 40) return out;
  if (Array.isArray(root)) {
    for (const item of root) findAll(item, key, out, depth + 1);
    return out;
  }
  const rec = root;
  if (Object.prototype.hasOwnProperty.call(rec, key)) out.push(rec[key]);
  for (const value of Object.values(rec)) {
    if (value && typeof value === "object") findAll(value, key, out, depth + 1);
  }
  return out;
}
function clockSeconds(t) {
  if (!/^\d+(:\d+)*$/.test(String(t || "").trim())) return 0;
  return String(t).trim().split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
}
function parseVideoRenderer(r) {
  if (!r || typeof r !== "object") return null;
  const renderer = r;
  if (typeof renderer.videoId !== "string") return null;
  const id = renderer.videoId;
  const durationRaw = text(renderer.lengthText);
  const seconds = clockSeconds(durationRaw);
  const thumbs = renderer.thumbnail && Array.isArray(renderer.thumbnail.thumbnails) ? renderer.thumbnail.thumbnails : [];
  const owner = renderer.ownerText && renderer.ownerText.runs && renderer.ownerText.runs[0] || renderer.longBylineText && renderer.longBylineText.runs && renderer.longBylineText.runs[0];
  const channelPath = owner && owner.navigationEndpoint && owner.navigationEndpoint.commandMetadata && owner.navigationEndpoint.commandMetadata.webCommandMetadata && owner.navigationEndpoint.commandMetadata.webCommandMetadata.url;
  const badges = (renderer.ownerBadges || []).map((b) => b && b.metadataBadgeRenderer && b.metadataBadgeRenderer.style);
  const snippet = renderer.detailedMetadataSnippets && renderer.detailedMetadataSnippets[0] && renderer.detailedMetadataSnippets[0].snippetText;
  const live = (renderer.badges || []).some((b) => b && b.metadataBadgeRenderer && b.metadataBadgeRenderer.style === "BADGE_STYLE_TYPE_LIVE_NOW");
  return {
    description: text(snippet || renderer.descriptionSnippet),
    duration: seconds * 1e3,
    duration_raw: durationRaw || "00:00",
    uploaded: text(renderer.publishedTimeText),
    views: parseInt(text(renderer.viewCountText).replace(/[^0-9]/g, ""), 10) || 0,
    channel: {
      name: owner && owner.text || "Unknown Channel",
      link: channelPath ? `https://www.youtube.com${channelPath}` : "",
      verified: badges.includes("BADGE_STYLE_TYPE_VERIFIED") || badges.includes("BADGE_STYLE_TYPE_VERIFIED_ARTIST")
    },
    id,
    link: `https://www.youtube.com/watch?v=${id}`,
    thumbnail: thumbs.length ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    title: text(renderer.title) || "Unknown Title",
    shareLink: `https://youtu.be/${id}`,
    live
  };
}
async function searchRequest(body) {
  const res = await fetch(SEARCH_URL, {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "content-type": "application/json",
      origin: "https://www.youtube.com",
      referer: "https://www.youtube.com/",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      "accept-language": "en-US,en;q=0.9"
    },
    body: JSON.stringify({ context: WEB_CONTEXT, ...body })
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
function nextPageToken(json) {
  const command = findAll(json, "continuationCommand").find(
    (c) => !!(c && typeof c === "object" && typeof c.token === "string")
  );
  return command ? command.token : "";
}
async function directSearch(term, { max = 0 } = {}) {
  const seen = /* @__PURE__ */ new Set();
  const videos = [];
  const take = (json2) => {
    for (const r of findAll(json2, "videoRenderer")) {
      const v = parseVideoRenderer(r);
      if (!v || seen.has(v.id)) continue;
      seen.add(v.id);
      videos.push(v);
    }
  };
  let json = await searchRequest({ query: term, params: VIDEOS_ONLY });
  take(json);
  for (let page = 1; page < MAX_PAGES && max && videos.length < max; page++) {
    const token = nextPageToken(json);
    if (!token) break;
    const before = videos.length;
    try {
      json = await searchRequest({ continuation: token });
    } catch (e) {
      break;
    }
    take(json);
    if (videos.length === before) break;
  }
  return max ? videos.slice(0, max) : videos;
}
async function searchVideos(term) {
  const q = String(term || "").trim();
  if (!q) return { videos: [], via: "direct" };
  const key = `search:${q.toLowerCase()}`;
  let via = cache.get(key) !== void 0 ? "cache" : "direct";
  try {
    const videos = await cache.remember(key, CACHE_TTL_MS, async () => {
      try {
        const found = await directSearch(q, { max: SEARCH_RESULTS });
        if (found.length) return found;
        throw new Error("no results");
      } catch (err) {
        const e = err;
        console.warn(`[SEARCH] Direct YouTube search failed for ${JSON.stringify(q)} (${e.message}); trying youtubei.js.`);
        via = "youtubei";
        const results = await scraper().search(q);
        const found = results && results.videos || [];
        if (!found.length) throw new Error("no results");
        return found;
      }
    });
    return { videos, via };
  } catch (err) {
    return { videos: [], via };
  }
}
async function videoById(id) {
  try {
    const found = await cache.remember(`id:${id}`, CACHE_TTL_MS, async () => {
      const v = (await directSearch(id)).find((r) => r.id === id);
      if (!v || !v.duration && !v.live) throw new Error("not found by search");
      return v;
    });
    return found;
  } catch (e) {
    return scraper().getVideoByUrl(`https://www.youtube.com/watch?v=${id}`);
  }
}
module.exports = { searchVideos, videoById, parseVideoRenderer, directSearch };
