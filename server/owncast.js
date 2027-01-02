// Generated from src/server/owncast.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const { TtlCache } = require("./cache.js");
const lists = () => require("./lists.js");
const DIRECTORY = "https://owncast.directory/api/home";
const LIVE_NOW = "What's Streaming Now";
const HEADERS = { "user-agent": "karaoke-player/1.0", accept: "application/json" };
const TIMEOUT_MS = 8e3;
const FRESH_MS = 2 * 60 * 1e3;
const RETRY_MS = 30 * 1e3;
const STATUS_TTL_MS = 20 * 1e3;
const MAX_RESULTS = 100;
const ALL = /^(owncast|live|all|\*)$/;
const status = new TtlCache({ maxEntries: 500 });
const text = (v, max = 200) => String(v || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
let known = null;
let asking = null;
function directory() {
  if (known && Date.now() - known.at < FRESH_MS) return Promise.resolve(known.streams);
  if (!asking) {
    asking = (async () => {
      try {
        const res = await fetch(DIRECTORY, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error("directory");
        const body = await res.json();
        const streams = /* @__PURE__ */ new Map();
        for (const section of Array.isArray(body.sections) ? body.sections : []) {
          for (const s of section && section.instances || []) {
            const u = s && MediaSources.parseUrl(String(s.url || ""));
            if (!s || !u || u.protocol !== "https:" || u.port || u.pathname !== "/" || streams.has(u.hostname)) continue;
            const name = text(s.name, 80) || u.hostname;
            const on = text(s.streamTitle, 120);
            const tags = (Array.isArray(s.tags) ? s.tags : []).map((t) => text(t && t.name, 60));
            streams.set(u.hostname, {
              host: u.hostname,
              name,
              on,
              words: [name, on, text(s.description, 1e3), ...tags].join(" ").toLowerCase(),
              live: section.name === LIVE_NOW,
              mature: s.nsfw === true
            });
          }
        }
        if (!streams.size) throw new Error("directory");
        known = { at: Date.now(), streams };
        return streams;
      } catch (e) {
        if (!known) throw new Error("Couldn't reach Owncast's directory. Try again in a moment.");
        known.at = Date.now() - FRESH_MS + RETRY_MS;
        return known.streams;
      } finally {
        asking = null;
      }
    })();
  }
  return asking;
}
function item(s) {
  const link = `https://${s.host}/#owncast`;
  return {
    title: text(s.on && s.on.toLowerCase() !== s.name.toLowerCase() ? `${s.name}: ${s.on}` : s.name),
    thumbnail: `https://${s.host}/thumbnail.jpg`,
    duration: 0,
    // live: plays until someone skips
    link,
    channel: { name: `Owncast, ${s.host}`, link },
    source: "owncast",
    mature: s.mature
  };
}
async function search(term) {
  const q = String(term || "").trim().toLowerCase().slice(0, 200);
  const words = ALL.test(q) ? [] : q.split(/\s+/).filter(Boolean);
  return [...(await directory()).values()].filter((s) => s.live && words.every((w) => s.words.includes(w))).slice(0, MAX_RESULTS).map(item);
}
async function streamOf(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "owncast" || !media.site) throw new Error("That isn't a link to an Owncast stream.");
  const s = (await directory()).get(media.site);
  if (!s) throw new Error(`${media.site} isn't in Owncast's directory, so its stream can't play here.`);
  return s;
}
async function resolveLink(link) {
  const { channel, source, ...rest } = item(await streamOf(link));
  return rest;
}
async function find(link) {
  const u = MediaSources.parseUrl(link);
  if (!u || u.protocol !== "https:" || u.port || !/^\/(embed\/video\/?)?$/.test(u.pathname)) return null;
  try {
    return await resolveLink(`https://${u.hostname}/#owncast`);
  } catch (e) {
    return null;
  }
}
async function isMature(link) {
  return (await streamOf(link)).mature;
}
async function streamFor(link) {
  const s = await streamOf(link);
  const on = await status.remember(s.host, STATUS_TTL_MS, async () => {
    const unreachable = `Couldn't reach ${s.host}. Try again in a moment.`;
    let res;
    try {
      res = await lists().fetchPublic(`https://${s.host}/api/status`, { httpsOnly: true, headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new Error(unreachable);
    }
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (!body) throw new Error(unreachable);
    return body.online === true;
  });
  if (!on) throw new Error(`${s.name} isn't live right now.`);
  return { url: `https://${s.host}/hls/stream.m3u8`, live: true, mature: s.mature };
}
module.exports = { search, resolveLink, find, isMature, streamFor };
