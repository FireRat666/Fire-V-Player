// Generated from src/server/bilibili.ts by `npm run build`. Do not edit directly.

const { TtlCache } = require("./cache.js");
const MediaSources = require("../public/media-sources.js");
const TIMEOUT_MS = 8e3;
const TTL_MS = 6 * 60 * 60 * 1e3;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const MAX_PAGE_CHARS = 2 * 1024 * 1024;
const cache = new TtlCache({ maxEntries: 500 });
const clean = (s, max = 200) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
function videoLink(id, part) {
  return `https://www.bilibili.com/video/${id}/${part > 1 ? `?p=${part}` : ""}`;
}
function pageState(html) {
  const start = html.indexOf("window.__INITIAL_STATE__=");
  if (start < 0) return null;
  const from = start + "window.__INITIAL_STATE__=".length;
  const end = html.indexOf(";(function", from);
  if (end < 0) return null;
  try {
    return JSON.parse(html.slice(from, end));
  } catch (e) {
    return null;
  }
}
function videoData(id) {
  return cache.remember(`video:${id}`, TTL_MS, async () => {
    const res = await fetch(videoLink(id, 1), {
      headers: { "user-agent": UA, "accept-language": "en" },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!res.ok) throw new Error(`Couldn't reach Bilibili (it answered ${res.status}). Try again in a moment.`);
    const state = pageState((await res.text()).slice(0, MAX_PAGE_CHARS));
    const data = state && state.videoData;
    if (!data || !data.bvid) throw new Error("That Bilibili video doesn't exist, or can't be watched without signing in.");
    return data;
  });
}
function https(url) {
  const s = String(url || "");
  return /^https?:\/\/[a-z0-9.-]+\.hdslb\.com\//i.test(s) ? s.replace(/^http:/i, "https:") : "";
}
async function resolveLink(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "bilibili") throw new Error("That isn't a Bilibili video link.");
  const data = await videoData(media.id);
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const mediaPart = media.part || 1;
  const page = pages.find((p) => Number(p && p.page) === mediaPart) || (mediaPart === 1 ? pages[0] : null);
  if (mediaPart > 1 && !page) throw new Error(`That Bilibili video has no part ${mediaPart}.`);
  const title = clean(data.title) || `Bilibili video ${data.bvid}`;
  const part = page && pages.length > 1 ? clean(page.part, 120) : "";
  const seconds = Number(page && page.duration || data.duration) || 0;
  const picture = https(data.pic);
  return {
    title: clean(part && part !== title ? `${title} (${part})` : title, 200),
    thumbnail: picture ? `${picture}@320w_180h.jpg` : "",
    duration: Math.max(0, Math.round(seconds)) * 1e3,
    link: videoLink(data.bvid, mediaPart),
    mature: true
  };
}
module.exports = { resolveLink, pageState };
