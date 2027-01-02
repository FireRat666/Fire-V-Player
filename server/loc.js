// Generated from src/server/loc.ts by `npm run build`. Do not edit directly.

const { TtlCache } = require("./cache.js");
const MediaSources = require("../public/media-sources.js");
const TIMEOUT_MS = 8e3;
const TTL_MS = 24 * 60 * 60 * 1e3;
const TILE = "https://tile.loc.gov/storage-services/service/mbrs";
const HEADERS = { "user-agent": "Mozilla/5.0 (Fire-V-Player)" };
const MAX_LIST = 100;
const CONCURRENCY = 3;
const NOT_FOUND = "I couldn't find that Library of Congress film's video. Open its page on loc.gov and paste the link from its Download menu (the MP4) instead.";
const REGISTRY_PAGE = "https://www.loc.gov/free-to-use/public-domain-films-from-the-national-film-registry/";
const REGISTRY_PICTURES = "https://www.loc.gov/static/portals/free-to-use/public-domain/national-film-registry/";
const REGISTRY_TITLE = "Public Domain Films from the National Film Registry";
const REGISTRY = [
  ["mbrs00063365", "St. Louis Blues", "ntscrm.00063365", "image1.jpg"],
  ["mbrs00068306", "Popeye the Sailor Meets Sindbad the Sailor", "ntscrm.00068306", "image2.jpg"],
  ["mbrs00009167", "The House I Live In", "ntscrm.00009167", "image3.jpg"],
  ["mbrs00021068", "The Middleton Family at the New York World's Fair", "ntscrm.00021068", "image4.jpg"],
  ["mbrs00045468", "Modesta", "ntscrm.00045468", "image5.jpg"],
  ["mbrs02297907", "Master Hands", "ntscrm.02297907", "image6.jpg"],
  ["mbrs00009301", "The Memphis Belle: A Story of a Flying Fortress", "ntscrm.00009301", "image7.jpg"],
  ["2017604960", "All My Babies: A Midwife's Own Story", "ntscrm.00197476", "image8.jpg"],
  ["mbrs02023537", "Under Western Stars", "ntscrm.02023537", "image9.jpg"],
  ["mbrs01836081", "Duck and Cover", "ntscrm.01836081", "image10.jpg"],
  ["mbrs00047382", "The Hitch-Hiker", "ntscrm.00047382", "image11.jpg"],
  ["mbrs02425201", "Trance and Dance in Bali", "ntscrm.02425201", "image12.jpg"],
  ["mbrs00046435", "Within Our Gates", "ntscrm.00046435", "image13.jpg"],
  ["00694425", "San Francisco Earthquake and Fire, April 18, 1906", "", "image14.jpg"],
  ["00694336", "President McKinley Taking the Oath", "", "image15.jpg"],
  ["00694220", "The Great Train Robbery", "ntscrm.00000765", "image16.jpg"],
  ["96522104", "Panorama of Machine Co. Aisle, Westinghouse Co. Works", "westhpp.2122", "image17.jpg"],
  ["00694131", "May Irwin Kiss", "", "image18.jpg"]
].map(([id, title, handle, picture]) => ({ id, title, handle, thumbnail: REGISTRY_PICTURES + picture }));
const cache = new TtlCache({ maxEntries: 500 });
const clean = (s, max = 200) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const decodeEntities = (s) => String(s || "").replace(/&#(\d+);/g, (m, n) => Number(n) > 0 && Number(n) <= 1114111 ? String.fromCodePoint(Number(n)) : m).replace(/&#x([0-9a-f]+);/gi, (m, n) => parseInt(n, 16) > 0 && parseInt(n, 16) <= 1114111 ? String.fromCodePoint(parseInt(n, 16)) : m).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
async function fetchOk(url, opts = {}) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS), ...opts });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}
function fileFor(collection, number) {
  if (number === void 0) [collection, number] = String(collection).split(".");
  return `${TILE}/${collection}/${number}/${number}.mp4`;
}
async function fileExists(url) {
  try {
    return await cache.remember(`exists:${url}`, TTL_MS, async () => {
      await fetchOk(url, { method: "HEAD" });
      return true;
    });
  } catch (e) {
    return false;
  }
}
function registryFilm(id, url) {
  return REGISTRY.find((f) => !!id && f.id === id || !!url && !!f.handle && fileFor(f.handle) === url) || null;
}
async function catalogueRecord(id) {
  const xml = await (await fetchOk(`https://lccn.loc.gov/${encodeURIComponent(id)}/mods`)).text();
  const handle = /hdl\.loc\.gov\/loc\.mbrsmi\/([a-z]+)\.(\d{1,12})/.exec(xml);
  const titleInfo = /<titleInfo(?![^>]*type=)[^>]*>([\s\S]*?)<\/titleInfo>/.exec(xml);
  const part = (tag) => {
    const m = titleInfo && new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(titleInfo[1]);
    return m ? decodeEntities(m[1]) : "";
  };
  return { title: clean([part("nonSort"), part("title")].join(" ")), url: handle ? fileFor(handle[1], handle[2]) : "" };
}
async function apiRecord(id) {
  const data = await (await fetchOk(`https://www.loc.gov/item/${encodeURIComponent(id)}/?fo=json`)).json();
  const urls = [];
  for (const r of data.resources || []) {
    if (typeof r.video === "string") urls.push(r.video);
    const flatFiles = [].concat(...r.files || []);
    for (const f of flatFiles) {
      if (f && typeof f.url === "string" && /video\/mp4/i.test(String(f.mimetype || ""))) urls.push(f.url);
    }
  }
  return { title: clean(data.item && data.item.title || ""), url: urls.find((u) => /^https:\/\/tile\.loc\.gov\/.+\.mp4$/i.test(u)) || "" };
}
function itemById(id) {
  return cache.remember(`item:${id}`, TTL_MS, async () => {
    const film = registryFilm(id);
    let title = film ? film.title : "";
    let url = "";
    const direct = /^mbrs(\d{8})$/i.exec(id);
    const known = film && film.handle ? fileFor(film.handle) : direct ? fileFor("ntscrm", direct[1]) : "";
    if (known && await fileExists(known)) url = known;
    for (const lookup of [catalogueRecord, apiRecord]) {
      if (url && title) break;
      try {
        const rec = await lookup(id);
        title = title || rec.title;
        if (!url && rec.url && await fileExists(rec.url)) url = rec.url;
      } catch (e) {
      }
    }
    if (!url) throw new Error(NOT_FOUND);
    return { title: title || `Library of Congress film ${id}`, thumbnail: film ? film.thumbnail : "", duration: 0, link: url };
  });
}
async function resolveLink(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "loc" && !media.loc) throw new Error(NOT_FOUND);
  if (media.type === "loc" && media.id) return itemById(media.id);
  const url = media.type === "loc" ? fileFor(media.collection, media.number) : String(link).trim();
  if (media.type === "loc" && !await fileExists(url)) throw new Error(NOT_FOUND);
  const film = registryFilm("", url);
  return { title: film ? film.title : MediaSources.nameFromLink(url), thumbnail: film ? film.thumbnail : "", duration: 0, link: url };
}
function listSource(u) {
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "loc.gov" && parts[0] === "free-to-use" && parts.length === 2 && /^[a-z0-9-]{1,120}$/.test(parts[1])) {
    return { kind: "loc", url: `https://www.loc.gov/free-to-use/${parts[1]}/`, name: "Library of Congress" };
  }
  return null;
}
function freeToUsePage(page) {
  if (page === REGISTRY_PAGE) return Promise.resolve({ title: REGISTRY_TITLE, items: REGISTRY });
  return cache.remember(`ftu:${page}`, TTL_MS, async () => {
    let data;
    try {
      data = await (await fetchOk(`${page}?fo=json`)).json();
    } catch (e) {
      throw new Error("loc.gov didn't let me read that page. Paste its films' video links (each film's Download menu, the MP4) into a list file instead.");
    }
    const items = [];
    const seen = /* @__PURE__ */ new Set();
    const visit = (node, depth) => {
      if (!node || typeof node !== "object" || depth > 8) return;
      if (Array.isArray(node)) {
        node.forEach((n) => visit(n, depth + 1));
        return;
      }
      const obj = node;
      const m = typeof obj.link === "string" && /^(?:https?:\/\/(?:www\.)?loc\.gov)?\/item\/([A-Za-z0-9]{6,20})\/?$/.exec(obj.link);
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        const image = typeof obj.image === "string" ? obj.image : "";
        items.push({
          id: m[1],
          title: clean(decodeEntities(obj.title)),
          thumbnail: /^\/[^/]/.test(image) ? `https://www.loc.gov${image}` : /^https:\/\//.test(image) ? image : ""
        });
      }
      Object.values(obj).forEach((n) => visit(n, depth + 1));
    };
    visit(data.content, 0);
    return { title: clean(decodeEntities(data.title), 120) || "Library of Congress", items: items.slice(0, MAX_LIST) };
  });
}
async function loadList(source) {
  const page = await freeToUsePage(source.url);
  const results = new Array(page.items.length);
  let next = 0;
  const worker = async () => {
    while (next < page.items.length) {
      const i = next++;
      try {
        results[i] = await itemById(page.items[i].id);
      } catch (e) {
        results[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, page.items.length) }, worker));
  const items = results.map((item, i) => item && {
    ...item,
    title: page.items[i].title || item.title,
    thumbnail: page.items[i].thumbnail || item.thumbnail
  }).filter((item) => Boolean(item));
  return { title: page.title, items };
}
module.exports = { resolveLink, listSource, loadList, fileFor, REGISTRY };
