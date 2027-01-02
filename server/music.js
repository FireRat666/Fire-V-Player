// Generated from src/server/music.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const { TtlCache } = require("./cache.js");
const NAMES = {
  audius: "Audius",
  mixcloud: "Mixcloud",
  soundcloud: "SoundCloud",
  audiomack: "Audiomack",
  hayasaka: "Hayasaka",
  monochrome: "Monochrome",
  amhook: "am-hook / Fantastic",
  fantastic: "Fantastic"
};
const JUKEBOX = "https://api.jukebox.work";
const MONO = "https://apiv2.monochrome.st";
const AUDIUS = "https://api.audius.co/v1";
const SAAVN = "https://saavn-home.8man.in/api";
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
const JIOSAAVN_SONG = /^https:\/\/(?:www\.)?jiosaavn\.com\/song\/[^\s/?#]+\/[^\s/?#]+$/;
function hayasakaItem(s) {
  const link = text(s && s.url);
  if (!s || !JIOSAAVN_SONG.test(link)) return null;
  const primary = s.artists && s.artists.primary && s.artists.primary[0] && s.artists.primary[0].name;
  const by = text(primary || s.primaryArtists, 100);
  const images = Array.isArray(s.image) ? s.image : [];
  const biggest = images.length ? images[images.length - 1] : null;
  return item("hayasaka", link, songTitle(s.name || s.title, by), by, picture(biggest && biggest.url), ms(s.duration));
}
function monochromeItem(t) {
  const id = String(t && (t.trackId || t.id) || "");
  if (!t || !/^\d{17,20}$/.test(id) || t.playable === false) return null;
  const names = Array.isArray(t.artistNames) ? t.artistNames : [];
  const first = t.artists && t.artists[0];
  const by = text(names[0] || first && (first.name || first.displayName), 100);
  const duration = Number(t.duration);
  return item(
    "monochrome",
    `https://monochrome.st/track/${id}`,
    songTitle(text(t.title, 300), by),
    by,
    picture(t.artwork),
    duration > 0 ? Math.round(duration) : 0
  );
}
function monochromeTrack(id) {
  return cache.remember(
    `mono|${id}`,
    ITEM_TTL_MS,
    () => fetchJson("monochrome", `${JUKEBOX}/catalog/tracks/${encodeURIComponent(id)}`, "That Monochrome song isn't there.")
  );
}
function saavnSong(link) {
  return cache.remember(`saavn|${link}`, ITEM_TTL_MS, async () => {
    const gone = "That Hayasaka song isn't there.";
    const body = await fetchJson("hayasaka", `${SAAVN}/songs?link=${encodeURIComponent(link)}`, gone);
    const song = Array.isArray(body.data) ? body.data[0] : null;
    if (!song) throw new Error(gone);
    return song;
  });
}
function saavnStreamUrl(song) {
  const downloads = Array.isArray(song.downloadUrl) ? song.downloadUrl : [];
  const https = (v) => /^https:\/\/\S+$/.test(String(v || ""));
  for (const quality of ["320kbps", "160kbps", "96kbps", "48kbps", "12kbps"]) {
    const hit = downloads.find((d) => d && String(d.quality) === quality && https(d.url));
    if (hit) return String(hit.url);
  }
  const any = downloads.find((d) => d && https(d.url));
  return any ? String(any.url) : "";
}
function search(site, term) {
  const q = String(term || "").trim().slice(0, 200);
  return cache.remember(`search|${site}|${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const none = `${NAMES[site]} couldn't search for that.`;
    let found;
    if (site === "audius") {
      const body = await fetchJson(site, `${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=${MAX_RESULTS}&app_name=${APP}`, none);
      found = (Array.isArray(body.data) ? body.data : []).map(audiusItem);
    } else if (site === "amhook" || site === "fantastic") {
      const host = site === "amhook" ? "music.zhaarey.cn" : "music.1412520.xyz";
      const body = await fetchJson(site, `https://${host}/amp/v1/catalog/us/search?term=${encodeURIComponent(q)}&types=songs&limit=${MAX_RESULTS}`, none);
      const songs = body.results && body.results.songs && body.results.songs.data;
      found = (Array.isArray(songs) ? songs : []).map((s) => amHookSearchItem(site, host, s));
    } else if (site === "monochrome") {
      const body = await fetchJson(site, `${JUKEBOX}/default/search?q=${encodeURIComponent(q)}`, none);
      found = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, MAX_RESULTS).map(monochromeItem);
    } else if (site === "hayasaka") {
      const body = await fetchJson(site, `${SAAVN}/search?query=${encodeURIComponent(q)}`, none);
      const songs = body.data && typeof body.data === "object" ? body.data.songs : null;
      const results = songs && typeof songs === "object" ? songs.results : null;
      found = (Array.isArray(results) ? results : []).map(hayasakaItem);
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
function amHookSearchItem(site, host, s) {
  const id = String(s && s.id || "");
  const a = s && s.attributes;
  if (!s || s.type !== "songs" || !/^[1-9]\d{0,19}$/.test(id) || !a || !text(a.name)) return null;
  const art = picture(a.artwork && a.artwork.url);
  const cover = /^https:\/\/is[0-9]+-ssl\.mzstatic\.com\//.test(art) ? art.replace("{w}", "320").replace("{h}", "320") : "";
  const duration = Number(a.durationInMillis);
  return item(
    site,
    `https://${host}/https://music.apple.com/us/song/_/${id}`,
    songTitle(text(a.name, 300), a.artistName),
    a.artistName,
    cover,
    Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0
  );
}
async function amHookItem(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "amhook" || !media.url) throw new Error("Invalid song link.");
  const { site, storefront, id, url } = media;
  return cache.remember(`amhook|${url}`, ITEM_TTL_MS, async () => {
    const gone = "That song isn't available in this storefront.";
    const res = await fetch(`https://${site}/amp/v1/catalog/${storefront}/songs/${id}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error"
    });
    if (res.status === 404) throw new Error(gone);
    if (!res.ok) throw new Error(`Couldn't reach ${site} (HTTP ${res.status}).`);
    const body = await res.json();
    const song = body?.data?.[0];
    const a = song?.attributes;
    if (song?.type !== "songs" || song.id !== id || !a || !text(a.name)) throw new Error(gone);
    const art = picture(a.artwork?.url);
    const cover = /^https:\/\/is[0-9]+-ssl\.mzstatic\.com\//.test(art) ? art.replace("{w}", "320").replace("{h}", "320") : "";
    const duration = Number(a.durationInMillis);
    return item(
      "amhook",
      url,
      songTitle(a.name, a.artistName),
      a.artistName,
      cover,
      Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0
    );
  });
}
async function resolveLink(link) {
  const { site, id } = mediaOf(link);
  if (site === "amhook") return amHookItem(link);
  if (site === "monochrome") {
    const found2 = monochromeItem(await monochromeTrack(id));
    if (!found2) throw new Error("That Monochrome song can't be played here.");
    return found2;
  }
  if (site === "hayasaka") {
    const found2 = hayasakaItem(await saavnSong(link));
    if (!found2) throw new Error("That Hayasaka song can't be played here.");
    return found2;
  }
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
  } else if (site === "monochrome") {
    if (!monochromeItem(await monochromeTrack(id))) throw new Error(`That ${NAMES[site]} song can't be played here.`);
    return { url: `${MONO}/default/track/${id}`, live: false, audio: true, type: "monochrome" };
  } else if (site === "hayasaka") {
    url = saavnStreamUrl(await saavnSong(link));
  }
  if (!url) throw new Error(`That ${NAMES[site]} song can't be played here.`);
  return { url, live: false, audio: true };
}
module.exports = { search, resolveLink, streamFor };
