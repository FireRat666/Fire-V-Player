// Generated from src/server/peertube.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const { TtlCache } = require("./cache.js");
const lists = () => require("./lists.js");
const SEARCH = "https://sepiasearch.org/api/v1/search/videos";
const DIRECTORY = "https://instances.joinpeertube.org/api/v1/instances/hosts";
const HEADERS = { "user-agent": "karaoke-player/1.0", accept: "application/json" };
const TIMEOUT_MS = 8e3;
const SEARCH_TTL_MS = 10 * 60 * 1e3;
const VIDEO_TTL_MS = 10 * 60 * 1e3;
const DIRECTORY_TTL_MS = 24 * 60 * 60 * 1e3;
const DIRECTORY_PAGE = 1e3;
const DIRECTORY_PAGES = 10;
const MAX_RESULTS = 40;
const MAX_HEIGHT = 1080;
const WAITING = 4;
const ENDED = 5;
const cache = new TtlCache({ maxEntries: 500 });
const ratings = new TtlCache({ maxEntries: 5e3 });
const text = (v, max = 200) => String(v || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const https = (v) => /^https:\/\/\S+$/.test(String(v || "")) ? String(v) : "";
async function fetchJson(url, failed) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(failed);
  return res.json();
}
let known = null;
let asking = null;
function directory() {
  if (known && Date.now() - known.at < DIRECTORY_TTL_MS) return Promise.resolve(known.hosts);
  if (!asking) {
    asking = (async () => {
      try {
        const hosts = /* @__PURE__ */ new Set();
        for (let page = 0; page < DIRECTORY_PAGES; page++) {
          const body = await fetchJson(`${DIRECTORY}?count=${DIRECTORY_PAGE}&start=${page * DIRECTORY_PAGE}`, "directory");
          const found = Array.isArray(body.data) ? body.data : [];
          for (const site of found) if (site && typeof site.host === "string") hosts.add(site.host.toLowerCase());
          if (found.length < DIRECTORY_PAGE) break;
        }
        if (!hosts.size) throw new Error("directory");
        known = { at: Date.now(), hosts };
        return hosts;
      } catch (e) {
        if (known) return known.hosts;
        throw new Error("Couldn't check that link with PeerTube's directory. Try again in a moment.");
      } finally {
        asking = null;
      }
    })();
  }
  return asking;
}
function videoOf(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "peertube" || !media.site || !media.id) throw new Error("That isn't a link to a PeerTube video.");
  return { host: media.site, id: media.id };
}
async function lookUp(link) {
  const { host, id } = videoOf(link);
  const video = await cache.remember(`video|${host}|${id}`, VIDEO_TTL_MS, async () => {
    if (!(await directory()).has(host)) throw new Error(`${host} isn't in PeerTube's directory, so its videos can't play here.`);
    const gone = `That video isn't on ${host}, or isn't public.`;
    const unreachable = `Couldn't reach ${host}. Try again in a moment.`;
    let res;
    try {
      res = await lists().fetchPublic(`https://${host}/api/v1/videos/${id}`, { httpsOnly: true, headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new Error(unreachable);
    }
    if ([400, 401, 403, 404].includes(res.status)) throw new Error(gone);
    if (!res.ok) throw new Error(unreachable);
    const body = await res.json().catch(() => null);
    if (!body || typeof body !== "object" || !body.name) throw new Error(gone);
    return body;
  });
  return { host, video };
}
function item(host, v) {
  const id = [v.shortUUID, v.uuid].find((x) => typeof x === "string" && x);
  const link = `https://${host}/w/${id}`;
  const media = MediaSources.detect(link);
  if (!media || media.type !== "peertube") return null;
  const mature = v.nsfw === true;
  ratings.set(link, mature, VIDEO_TTL_MS);
  const by = v.channel || v.account;
  const live = v.isLive === true;
  return {
    title: text(v.name) || "PeerTube video",
    thumbnail: typeof v.thumbnailPath === "string" && v.thumbnailPath[0] === "/" ? https(`https://${host}${v.thumbnailPath}`) : "",
    duration: !live && Number(v.duration) > 0 ? Math.round(Number(v.duration) * 1e3) : 0,
    // a live one plays until someone skips
    link,
    channel: { name: [text(by && by.displayName, 80), host].filter(Boolean).join(", "), link },
    source: "peertube",
    mature
  };
}
function search(term) {
  const q = String(term || "").trim().slice(0, 200);
  return cache.remember(`search|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const body = await fetchJson(`${SEARCH}?search=${encodeURIComponent(q)}&count=${MAX_RESULTS}&nsfw=false`, "PeerTube couldn't search for that.");
    return (Array.isArray(body.data) ? body.data : []).map((v) => v && v.channel && typeof v.channel.host === "string" ? item(v.channel.host.toLowerCase(), v) : null).filter((v) => !!v && !v.mature);
  });
}
async function resolveLink(link) {
  const { host, video } = await lookUp(link);
  const found = item(host, video);
  if (!found) throw new Error("That PeerTube video can't be played here.");
  const { channel, source, ...rest } = found;
  return rest;
}
async function isMature(link) {
  const { host, id } = videoOf(link);
  const rated = await ratings.get(`https://${host}/w/${id}`);
  return typeof rated === "boolean" ? rated : (await lookUp(link)).video.nsfw === true;
}
async function streamFor(link) {
  const { video } = await lookUp(link);
  const mature = video.nsfw === true;
  const live = video.isLive === true;
  const state = Number(video.state && video.state.id);
  if (live && state === WAITING) throw new Error("This PeerTube live stream hasn't started.");
  if (live && state === ENDED) throw new Error("This PeerTube live stream is over.");
  const hls = (video.streamingPlaylists || []).map((p) => https(p && p.playlistUrl)).find(Boolean);
  if (hls) return { url: hls, mature, ...live ? { live } : {} };
  const height = (f) => Number(f && f.resolution && f.resolution.id) || 0;
  const files = (video.files || []).filter((f) => https(f && f.fileUrl)).sort((a, b) => height(b) - height(a));
  const file = files.find((f) => height(f) <= MAX_HEIGHT) || files[files.length - 1];
  if (!file) throw new Error("That PeerTube video can't be played here.");
  return { url: https(file.fileUrl), type: "file", mature };
}
module.exports = { search, resolveLink, isMature, streamFor };
