// Generated from src/server/streamable.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const { TtlCache } = require("./cache.js");
const API = "https://api.streamable.com/videos/";
const TIMEOUT_MS = 8e3;
const TTL_MS = 10 * 60 * 1e3;
const READY = 2;
const cache = new TtlCache({ maxEntries: 500 });
const address = (v) => {
  const url = `https://${String(v || "").replace(/^(https?:)*\/\//, "")}`;
  return /^https:\/\/[a-z0-9.-]+\.streamable\.com\/\S+$/i.test(url) ? url : "";
};
async function resolveLink(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "streamable" || !media.id) throw new Error("That isn't a link to a Streamable clip.");
  const id = media.id;
  return cache.remember(id, TTL_MS, async () => {
    const down = "Couldn't reach Streamable. Try again in a moment.";
    let res;
    try {
      res = await fetch(API + id, { headers: { "user-agent": "karaoke-player/1.0", accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new Error(down);
    }
    if ([401, 403, 404, 410].includes(res.status)) throw new Error("That clip isn't on Streamable. It may have been removed, or have expired.");
    if (!res.ok) throw new Error(down);
    const v = await res.json().catch(() => null);
    if (!v || typeof v !== "object") throw new Error(down);
    const status = Number(v.status);
    if (status < READY) throw new Error("Streamable is still getting that clip ready. Try again in a moment.");
    if (status !== READY) throw new Error("That Streamable clip can't be played.");
    const seconds = Math.max(0, ...Object.values(v.files || {}).map((f) => Number(f && f.duration) || 0));
    return {
      title: String(v.title || "").replace(/\s+/g, " ").trim().slice(0, 200) || "Streamable clip",
      thumbnail: address(v.thumbnail_url),
      duration: Math.round(seconds * 1e3),
      // 0 for an old one: the player page learns it as it plays
      link: `https://streamable.com/${id}`
    };
  });
}
module.exports = { resolveLink };
