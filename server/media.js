// Generated from src/server/media.ts by `npm run build`. Do not edit directly.

const MediaSources = require("../public/media-sources.js");
const archive = require("./archive.js");
const loc = require("./loc.js");
const eso = require("./eso.js");
const streaming = require("./streaming.js");
const radio = require("./radio.js");
const bilibili = require("./bilibili.js");
const beatsaver = require("./beatsaver.js");
const music = require("./music.js");
const peertube = require("./peertube.js");
const owncast = require("./owncast.js");
const streamable = require("./streamable.js");
const FETCH_TIMEOUT_MS = 5e3;
const MAX_LINK_LENGTH = 1e3;
async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
async function fetchPageTitle(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 2e5);
    const m = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    if (!m) return null;
    return m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
  } catch (e) {
    return null;
  }
}
async function resolveMediaLink(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type === "youtube") return null;
  link = String(link).trim();
  if (media.type === "twitchclip") {
    return {
      title: media.channel ? `Clip from ${media.channel} (Twitch)` : "Twitch clip",
      thumbnail: "",
      duration: 6e4,
      link: media.channel ? `https://www.twitch.tv/${media.channel}/clip/${media.clip}` : `https://clips.twitch.tv/${media.clip}`
    };
  }
  if (media.type === "twitch") {
    if (media.channel) {
      const page2 = `https://www.twitch.tv/${media.channel}`;
      const title2 = await fetchPageTitle(page2);
      return {
        title: `${title2 && !/^twitch$/i.test(title2) ? title2.replace(/ - (Live on )?Twitch$/i, "") : media.channel} (live on Twitch)`,
        thumbnail: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${media.channel}-320x180.jpg`,
        duration: 0,
        // live: plays until someone skips
        link: page2
      };
    }
    const page = `https://www.twitch.tv/videos/${media.video}`;
    const title = await fetchPageTitle(page);
    return {
      title: title && !/^twitch$/i.test(title) ? title.replace(/ - (Live on )?Twitch$/i, "") : `Twitch video ${media.video}`,
      thumbnail: "",
      duration: 0,
      link: page
    };
  }
  if (media.type === "vimeo") {
    try {
      const info = await fetchJson(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(link)}`);
      return {
        title: String(info.title || `Vimeo video ${media.id}`).slice(0, 200),
        thumbnail: info.thumbnail_url || "",
        duration: Number(info.duration) > 0 ? Number(info.duration) * 1e3 : 0,
        link
      };
    } catch (e) {
      throw new Error("That Vimeo video can't be played here. Its owner may not allow it on other sites.");
    }
  }
  if (media.type === "archive") return archive.resolveLink(link);
  if (media.type === "file" && media.archive) {
    try {
      return await archive.resolveLink(link);
    } catch (e) {
    }
  }
  if (media.type === "loc" || media.type === "file" && media.loc) return loc.resolveLink(link);
  if (media.type === "eso") return eso.resolveLink(link);
  if (media.type === "file" && media.eso) {
    try {
      return await eso.resolveLink(link);
    } catch (e) {
    }
  }
  if (media.type === "tubi" || media.type === "nasa") return streaming.resolveLink(link);
  if (media.type === "beatsaver") return beatsaver.resolveLink(link);
  if (["soundcloud", "audiomack", "mixcloud", "audius", "hayasaka", "monochrome", "amhook"].includes(media.type)) return music.resolveLink(link);
  if (media.type === "peertube") return peertube.resolveLink(link);
  if (media.type === "owncast") return owncast.resolveLink(link);
  if (media.type === "streamable") return streamable.resolveLink(link);
  if (media.type === "bilibili") return bilibili.resolveLink(link);
  if (media.type === "file" && media.bilibili) return { ...await bilibili.resolveLink(media.bilibili), link: media.url };
  if (media.type === "radio") return radio.resolveLink(link);
  if (media.type === "vdoninja") {
    return { title: `VDO.Ninja: ${media.name}`, thumbnail: "", duration: 0, link };
  }
  if (media.type === "image") {
    return { title: MediaSources.nameFromLink(link), thumbnail: "", duration: 0, link };
  }
  if (media.type === "sdq") {
    return { title: `Screen share: ${media.room}`, thumbnail: "", duration: 0, link };
  }
  if (media.type === "file") {
    const live = await radio.soundStation(link);
    if (live) return live;
  }
  const url = media.url || link;
  const vrcdn = media.type === "mpegts" && media.live && /(^|\.)vrcdn\.(live|video|cloud)$/i.test(MediaSources.parseUrl(url).hostname);
  return { title: MediaSources.nameFromLink(link) + (vrcdn ? " (live on VRCDN)" : ""), thumbnail: "", duration: 0, link: url };
}
async function resolveMediaLinks(link) {
  const media = MediaSources.detect(link);
  if (media && media.type === "archive") return archive.resolveLinkAll(String(link).trim());
  if (media && media.type === "tubi") return streaming.resolveLinks(String(link).trim());
  const one = await resolveMediaLink(link);
  return one ? [one] : [];
}
function allowedFor(ws, link) {
  const m = MediaSources.detect(link);
  return MediaSources.isTrusted(m) || !!(ws && ws.allowUntrusted);
}
async function isMature(link) {
  const m = MediaSources.detect(link);
  if (!MediaSources.needsRating(m)) return false;
  if (m.type === "bilibili" || m.bilibili) return true;
  if (m.type === "beatsaver") return beatsaver.isMature(link);
  if (m.type === "peertube") return peertube.isMature(link);
  if (m.type === "owncast") return owncast.isMature(link);
  return m.type === "tubi" ? streaming.isMature(link) : archive.isMature(link);
}
const TUBI_RETRY_MS = 60 * 1e3;
const UNRATED_MESSAGE = "Couldn't check whether this title is for adults, which this world doesn't allow. Try again in a moment.";
let tubiDownUntil = 0;
function allowsMature(ws) {
  return !!(ws && ws.allowMature);
}
async function screenMature(ws, item, said) {
  if (!item || typeof item !== "object") return item;
  const { mature, ...rest } = item;
  const link = typeof rest.link === "string" ? rest.link : "";
  if (allowsMature(ws) || !MediaSources.needsRating(MediaSources.detect(link))) return rest;
  let adult = typeof mature === "boolean" ? mature : null;
  const tubi = MediaSources.detect(link).type === "tubi";
  if (adult === null && !(tubi && Date.now() < tubiDownUntil)) {
    try {
      adult = await isMature(link);
    } catch (e) {
      const msg = e && typeof e === "object" ? e.message : void 0;
      if (tubi && /Couldn't reach Tubi|country this server|different page/.test(String(msg))) tubiDownUntil = Date.now() + TUBI_RETRY_MS;
    }
  }
  if (adult === null && tubi) adult = typeof said === "boolean" ? said : null;
  if (adult === null) throw new Error(UNRATED_MESSAGE);
  if (adult) throw new Error(MediaSources.matureMessage(link));
  return rest;
}
function filterMature(ws, items) {
  const allow = allowsMature(ws);
  const kept = [];
  for (const item of items || []) {
    if (!item || typeof item !== "object") continue;
    const { mature, ...rest } = item;
    if (mature === true && !allow) continue;
    kept.push(rest);
  }
  return { items: kept, skipped: (items || []).length - kept.length };
}
async function sniffRadio(link) {
  const url = String(link || "").trim();
  return await owncast.find(url) || await radio.sniff(url);
}
function needsRating(link) {
  return MediaSources.needsRating(MediaSources.detect(String(link || "")));
}
module.exports = {
  resolveMediaLink,
  resolveMediaLinks,
  sniffRadio,
  detect: MediaSources.detect,
  allowedFor,
  isMature,
  allowsMature,
  screenMature,
  filterMature,
  needsRating,
  matureMessage: MediaSources.matureMessage,
  MAX_LINK_LENGTH,
  UNTRUSTED_MESSAGE: MediaSources.UNTRUSTED_MESSAGE,
  MATURE_MESSAGE: MediaSources.MATURE_MESSAGE
};
