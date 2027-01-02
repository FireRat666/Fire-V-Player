// Generated from src/server/beatsaver.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const { TtlCache } = require("./cache.js");
const API = "https://api.beatsaver.com";
const HEADERS = { "user-agent": "karaoke-player/1.0", accept: "application/json" };
const TIMEOUT_MS = 8e3;
const SEARCH_TTL_MS = 10 * 60 * 1e3;
const MAP_TTL_MS = 60 * 60 * 1e3;
const SHORT_S = 60;
const cache = new TtlCache({ maxEntries: 300 });
async function fetchJson(path) {
  const res = await fetch(`${API}/${path}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) throw new Error("That BeatSaver map doesn't exist.");
  if (!res.ok) throw new Error(`Couldn't reach BeatSaver (it answered ${res.status}). Try again in a moment.`);
  return res.json();
}
const text = (v) => String(v || "").replace(/\s+/g, " ").trim();
const versionOf = (map) => {
  const list = (map.versions || []).filter((v) => !!v);
  return list.find((v) => v.state === "Published") || list[0] || null;
};
function ownUrl(v) {
  try {
    const u = new URL(String(v || ""));
    return u.protocol === "https:" && /(^|\.)beatsaver\.com$/.test(u.hostname) ? u.href : "";
  } catch (e) {
    return "";
  }
}
function toItem(map) {
  const id = text(map && map.id).toLowerCase();
  const version = map && versionOf(map);
  if (!map || !/^[0-9a-f]{1,8}$/.test(id) || !version || !ownUrl(version.downloadURL)) return null;
  const meta = map.metadata || {};
  const artist = text(meta.songAuthorName);
  const sub = text(meta.songSubName).replace(/^[-–—]\s*/, "");
  const song = [text(meta.songName), sub && sub.toLowerCase() !== artist.toLowerCase() ? sub : ""].filter(Boolean).join(" ");
  const title = (song ? artist ? `${artist} - ${song}` : song : text(map.name)).slice(0, 200) || `BeatSaver map ${id}`;
  const link = `https://beatsaver.com/maps/${id}`;
  return {
    title,
    thumbnail: ownUrl(version.coverURL),
    duration: Number(meta.duration) > 0 ? Number(meta.duration) * 1e3 : 0,
    link,
    channel: { name: `Map by ${text(map.uploader && map.uploader.name) || "someone"}`.slice(0, 80), link },
    source: "beatsaver",
    mature: map.nsfw === true
  };
}
function search(query) {
  const q = String(query || "").trim().slice(0, 200);
  return cache.remember(`search|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const page = async (n) => {
      const body = await fetchJson(`search/text/${n}?q=${encodeURIComponent(q)}&sortOrder=Relevance`);
      return Array.isArray(body.docs) ? body.docs : [];
    };
    const [first, second] = await Promise.all([page(0), page(1).catch(() => [])]);
    const kept = [];
    for (const map of [...first, ...second]) {
      const item = toItem(map);
      if (!item) continue;
      const key = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      const likes = Number(map.stats && map.stats.upvotes) || 0;
      const same = kept.find((k) => k.key === key && Math.abs(k.item.duration - item.duration) <= 5e3);
      if (!same) kept.push({ item, key, likes });
      else if (likes > same.likes) Object.assign(same, { item, likes });
    }
    const flat = (s) => s.toLowerCase().replace(/['’]/g, "");
    const words = flat(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const missing = (i) => words.filter((w) => !flat(i.title).includes(w)).length;
    const short = (i) => i.duration > 0 && i.duration < SHORT_S * 1e3 ? 1 : 0;
    return kept.map((k) => k.item).sort((a, b) => short(a) - short(b) || missing(a) - missing(b));
  });
}
function mapOf(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "beatsaver") return Promise.reject(new Error("That isn't a BeatSaver map link."));
  return cache.remember(`map|${media.id}`, MAP_TTL_MS, () => fetchJson(`maps/id/${media.id}`));
}
async function resolveLink(link) {
  const item = toItem(await mapOf(link));
  if (!item) throw new Error("That BeatSaver map can't be played here.");
  return item;
}
async function isMature(link) {
  return (await mapOf(link)).nsfw === true;
}
async function streamFor(link) {
  const version = versionOf(await mapOf(link));
  const url = version ? ownUrl(version.downloadURL) : "";
  if (!url) throw new Error("That BeatSaver map can't be played here.");
  return { url, live: false, audio: true, type: "beatsaver" };
}
module.exports = { search, resolveLink, isMature, streamFor };
