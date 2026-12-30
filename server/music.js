// Generated from src/server/music.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const { TtlCache } = require("./cache.js");
const NAMES = {
  audius: "Audius",
  mixcloud: "Mixcloud",
  soundcloud: "SoundCloud",
  audiomack: "Audiomack"
};
const AUDIUS = "https://api.audius.co/v1";
const APP = "karaoke-player";
const HEADERS = { "user-agent": `${APP}/1.0`, accept: "application/json" };
const TIMEOUT_MS = 8e3;
const SEARCH_TTL_MS = 10 * 60 * 1e3;
const ITEM_TTL_MS = 60 * 60 * 1e3;
const MAX_RESULTS = 40;
const cache = new TtlCache({ maxEntries: 500 });
const text = (v, max = 200) => String(v || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const picture = (v) => /^https:\/\/\S+$/.test(String(v || "")) ? String(v) : "";
const ms = (seconds) => Number(seconds) > 0 ? Math.round(Number(seconds) * 1e3) : 0;
async function fetchJson(site, url, gone) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404 || res.status === 403) throw new Error(gone);
  if (!res.ok) throw new Error(`Couldn't reach ${NAMES[site]} (it answered ${res.status}). Try again in a moment.`);
  return res.json();
}
function songTitle(name, by) {
  const song = text(name);
  const artist = text(by, 100);
  if (!song || !artist || /\s[-–—]\s/.test(song) || song.toLowerCase().includes(artist.toLowerCase()) || /karaoke|in the style of|made famous by|originally performed/i.test(song)) return song;
  return `${artist} - ${song}`.slice(0, 200);
}
function item(site, link, title, by, thumbnail, duration) {
  return {
    title: title || `${NAMES[site]} song`,
    thumbnail,
    duration,
    link,
    channel: { name: text(by, 80) || NAMES[site], link },
    source: site
  };
}
function audiusItem(t) {
  const path = String(t && t.permalink || "");
  if (!t || !/^\/[^/\s]+\/[^/\s]+$/.test(path) || t.is_streamable === false || t.is_stream_gated === true || t.is_delete === true || t.is_unlisted === true) return null;
  const by = t.user && t.user.name;
  return item("audius", `https://audius.co${path}`, songTitle(t.title, by), by, picture(t.artwork && t.artwork["480x480"]), ms(t.duration));
}
function mixcloudItem(s) {
  const key = String(s && s.key || "");
  if (!s || !/^\/[^/\s]+\/[^/\s]+\/$/.test(key)) return null;
  const by = s.user && s.user.name;
  return item("mixcloud", `https://www.mixcloud.com${key}`, text(s.name), by, picture(s.pictures && s.pictures.large), ms(s.audio_length));
}
function search(site, term) {
  const q = String(term || "").trim().slice(0, 200);
  return cache.remember(`search|${site}|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const none = `${NAMES[site]} couldn't search for that.`;
    let found;
    if (site === "audius") {
      const body = await fetchJson(site, `${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=${MAX_RESULTS}&app_name=${APP}`, none);
      found = (Array.isArray(body.data) ? body.data : []).map(audiusItem);
    } else {
      const body = await fetchJson(site, `https://api.mixcloud.com/search/?q=${encodeURIComponent(q)}&type=cloudcast&limit=${MAX_RESULTS}`, none);
      found = (Array.isArray(body.data) ? body.data : []).map(mixcloudItem);
    }
    return found.filter((v) => !!v);
  });
}
function mediaOf(link) {
  const media = MediaSources.detect(link);
  if (!media || !(media.type in NAMES) || !media.id) throw new Error("That isn't a link to a song I can play.");
  return { site: media.type, id: media.id };
}
function audiusTrack(id) {
  return cache.remember(`audius|${id}`, ITEM_TTL_MS, async () => {
    const gone = "That Audius song isn't there.";
    const url = encodeURIComponent(`https://audius.co/${id}`);
    const body = await fetchJson("audius", `${AUDIUS}/resolve?url=${url}&app_name=${APP}`, gone);
    const track = Array.isArray(body.data) ? body.data[0] : body.data;
    if (!track || !track.id) throw new Error(gone);
    return track;
  });
}
async function embedItem(site, id) {
  const link = site === "soundcloud" ? `https://soundcloud.com/${id}` : `https://audiomack.com/${id.replace("/", "/song/")}`;
  const api = site === "soundcloud" ? "https://soundcloud.com/oembed" : "https://creators.audiomack.com/oembed";
  const info = await fetchJson(
    site,
    `${api}?format=json&url=${encodeURIComponent(link)}`,
    `That ${NAMES[site]} song isn't there, or its owner doesn't let other sites play it.`
  );
  const by = text(info.author_name, 100);
  let title = text(info.title, 300);
  if (by && title.endsWith(` by ${by}`)) title = title.slice(0, -(by.length + 4));
  let thumbnail = picture(info.thumbnail_url);
  if (site === "audiomack" && /^https:\/\/i\.audiomack\.com\/[^?]+$/.test(thumbnail)) thumbnail += "?width=320&format=jpg";
  return item(site, link, songTitle(title, by), by, thumbnail, 0);
}
async function resolveLink(link) {
  const { site, id } = mediaOf(link);
  if (site === "soundcloud" || site === "audiomack") {
    return cache.remember(`${site}|${id}`, ITEM_TTL_MS, () => embedItem(site, id));
  }
  const found = site === "audius" ? audiusItem(await audiusTrack(id)) : mixcloudItem(await cache.remember(
    `mixcloud|${id}`,
    ITEM_TTL_MS,
    () => fetchJson("mixcloud", `https://api.mixcloud.com/${id}/`, "That Mixcloud show isn't there.")
  ));
  if (!found) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return found;
}
async function streamFor(link) {
  const { site, id } = mediaOf(link);
  let url = "";
  if (site === "audius") {
    const track = await audiusTrack(id);
    if (audiusItem(track)) url = `${AUDIUS}/tracks/${encodeURIComponent(String(track.id))}/stream?app_name=${APP}`;
  }
  if (!url) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return { url, live: false, audio: true };
}
module.exports = { search, resolveLink, streamFor };
