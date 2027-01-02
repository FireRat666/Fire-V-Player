// Generated from src/server/streaming.ts by `npm run build`. Do not edit directly.

// src/server/streaming/deps.ts
var { TtlCache } = require("./cache.js");
var MediaSources = require("../public/media-sources.js");

// src/server/streaming/common.ts
var UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
var TIMEOUT_MS = 12e3;
var MAX_RESULTS = 40;
var cache = new TtlCache({ maxEntries: 400 });
var clean = (s, max = 200) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
var decodeEntities = (s) => String(s || "").replace(/&#(\d+);/g, (m, n) => Number(n) > 0 && Number(n) <= 1114111 ? String.fromCodePoint(Number(n)) : m).replace(/&#x([0-9a-f]+);/gi, (m, n) => parseInt(n, 16) > 0 && parseInt(n, 16) <= 1114111 ? String.fromCodePoint(parseInt(n, 16)) : m).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
async function readLimited(res, max, tooBig) {
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      try {
        await reader.cancel();
      } catch (e) {
      }
      throw new Error(tooBig);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
var https = (url) => String(url || "").startsWith("//") ? `https:${url}` : String(url || "");
async function fetchText(url, info) {
  const res = await fetch(url, { headers: { "user-agent": UA, "accept-language": "en" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (info) {
    info.status = res.status;
    info.url = res.url;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// src/server/streaming/tubi-pages.ts
var PAGE_TTL_MS = 3 * 60 * 60 * 1e3;
var episodeCache = new TtlCache({ maxEntries: 3e3 });
function parseTubiData(html) {
  const start = html.indexOf("window.__data=");
  if (start < 0) throw new Error("Couldn't read that Tubi page.");
  const end = html.indexOf("</script>", start);
  const body = html.slice(start + "window.__data=".length, end).trim().replace(/;\s*$/, "").replace(/:undefined(?=[,}\]])/g, ":null");
  return JSON.parse(body);
}
function parseTubiSeasons(html) {
  const start = html.indexOf("window.__REACT_QUERY_STATE__=");
  if (start < 0) return null;
  const end = html.indexOf("</script>", start);
  try {
    const body = html.slice(start + "window.__REACT_QUERY_STATE__=".length, end).trim().replace(/;\s*$/, "").replace(/([:[,])undefined(?=[,}\]])/g, "$1null");
    const parsed = JSON.parse(body);
    const query = (parsed.queries || []).find((q) => q && Array.isArray(q.queryKey) && q.queryKey[0] === "seriesPaginationInfo");
    const seasons = query && query.state && query.state.data && query.state.data.seasons;
    return Array.isArray(seasons) ? seasons : null;
  } catch (e) {
    return null;
  }
}
async function fetchTubiPage(path) {
  let html;
  const info = {};
  try {
    html = await fetchText(`https://tubitv.com/${path}`, info);
  } catch (e) {
    const msg = e.message;
    console.warn(`[TUBI] ${path}: ${msg}${info.url ? ` from ${info.url}` : ""}`);
    throw new Error(/HTTP 404/.test(msg || "") ? "That Tubi page doesn't exist (or isn't available here)." : "Couldn't reach Tubi. Try again in a moment.");
  }
  if (html.indexOf("window.__data=") < 0) {
    const pageTitle = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || "";
    const words = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    console.warn(`[TUBI] ${path}: no page data. HTTP ${info.status} from ${info.url}, ${html.length} bytes, title "${clean(pageTitle, 80)}", text "${clean(words, 300)}"`);
    if (/not (yet )?available in your|isn't available in your|unavailable in your|outside (of )?the|your (country|region|location)/i.test(words)) {
      throw new Error("Tubi isn't available in the country this server is in.");
    }
    throw new Error("Tubi sent this server a different page than usual, so its titles can't be read. It may not serve this server.");
  }
  const data = parseTubiData(html);
  if (/^series\//.test(path)) data.fvpSeasons = parseTubiSeasons(html);
  return data;
}
function tubiPage(path) {
  return cache.remember(`tubi:${path}`, PAGE_TTL_MS, () => fetchTubiPage(path));
}
function tubiPicture(c) {
  const list = c && (c.thumbnails || c.landscape_images || c.posterarts) || [];
  return https(list[0] || "");
}
var TUBI_PICTURES = /^https:\/\/canvas-lb\.tubitv\.com\/[A-Za-z0-9_=\/.-]{1,400}$/;
var MAX_PICTURE_BYTES = 3 * 1024 * 1024;
var pictureCache = new TtlCache({ maxEntries: 400 });
function tubiPictureFile(url) {
  const strUrl = String(url || "");
  if (!TUBI_PICTURES.test(strUrl)) return Promise.reject(new Error("That isn't a Tubi picture."));
  return pictureCache.remember(strUrl, PAGE_TTL_MS, async () => {
    const res = await fetch(strUrl, { headers: { "user-agent": UA, accept: "image/jpeg,image/png;q=0.9" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!res.ok) throw new Error(`Tubi answered ${res.status}.`);
    if (type !== "image/jpeg" && type !== "image/png") throw new Error(`Tubi sent ${type || "something else"}.`);
    const body = await readLimited(res, MAX_PICTURE_BYTES, "That picture is too big.");
    return { type, body };
  });
}
function tubiItem(c, kind) {
  const isSeries = kind === "series" || c.type === "s";
  const path = isSeries ? "series" : kind === "episode" ? "tv-shows" : "movies";
  const year = c.year ? String(c.year).slice(0, 4) : "";
  return {
    id: String(c.id),
    title: clean(isSeries ? `${c.title} (series)` : c.title) || "Tubi video",
    thumbnail: tubiPicture(c),
    duration: isSeries ? 0 : Math.max(0, Math.round(Number(c.duration) || 0)) * 1e3,
    link: `https://tubitv.com/${path}/${c.id}`,
    channel: { name: year ? `Tubi, ${year}` : "Tubi", link: "" },
    description: clean(c.description, 300),
    source: "tubi",
    // R, TV-MA, not rated (see MediaSources.tubiMature): only where the world allows them.
    mature: MediaSources.tubiMature(c.ratings)
  };
}
async function tubiContent(kind, id) {
  const data = await tubiPage(`${kind === "episode" ? "tv-shows" : "movies"}/${id}`);
  const c = data.video && data.video.byId && data.video.byId[id];
  if (!c) throw new Error("That Tubi video isn't available.");
  return c;
}
async function tubiSeriesMature(id) {
  const data = await tubiPage(`series/${id}`);
  const byId = data.video && data.video.byId || {};
  const series = byId[`0${id}`] || byId[id];
  if (!series) throw new Error("That Tubi series isn't available.");
  return MediaSources.tubiMature(series.ratings);
}
async function contentMature(c) {
  if (MediaSources.tubiMature(c.ratings)) return true;
  const series = String(c.series_id || "").replace(/^0/, "");
  return /^\d{1,12}$/.test(series) ? tubiSeriesMature(series) : false;
}
async function tubiStream(kind, id) {
  const c = await tubiContent(kind, id);
  const plain = (c.video_resources || []).filter((r) => r && r.manifest && r.manifest.url && /^hls/i.test(r.type || "") && !/widevine|playready|fairplay|drm/i.test(r.type || "") && !r.license_server);
  const pick = plain.find((r) => /264|avc/i.test(r.codec || "")) || plain.find((r) => !/265|hevc/i.test(r.codec || "")) || plain[0];
  if (!pick) {
    if (c.needs_login) throw new Error("Tubi only plays this one for signed-in viewers.");
    throw new Error("Tubi only offers this one with copy protection, which can't play here.");
  }
  const mature = await contentMature(c).catch(() => true);
  return { url: pick.manifest.url, live: false, mature };
}
function tubiEpisode(id) {
  return episodeCache.remember(`tubi:episode:${id}`, PAGE_TTL_MS, async () => {
    const data = await fetchTubiPage(`tv-shows/${id}`);
    const c = data.video && data.video.byId && data.video.byId[id];
    if (!c) throw new Error("That Tubi episode isn't available.");
    return tubiItem(c, "episode");
  });
}

// src/server/streaming/tubi-lists.ts
var CATALOG_TTL_MS = 6 * 60 * 60 * 1e3;
var CATALOG_RETRY_MS = 5 * 60 * 1e3;
var MAX_EPISODES = 300;
var EPISODES_AT_ONCE = 4;
var SERIES_DEADLINE_MS = 6e4;
var PARTIAL_TTL_MS = 60 * 1e3;
var SKIP_CATEGORIES = /* @__PURE__ */ new Set(["recommended_for_you", "continue_watching", "queue", "weekly_watchlist"]);
async function tubiSeries(id, season, limit) {
  const key = `tubi:series:${id}:${season != null && season !== "" ? season : "all"}${limit ? `:${limit}` : ""}`;
  const list = await cache.remember(key, PAGE_TTL_MS, () => readTubiSeries(id, season, limit));
  if (list.partial && !list.shortened) {
    list.shortened = true;
    cache.set(key, list, PARTIAL_TTL_MS);
  }
  return list;
}
async function readTubiSeries(id, season, limit) {
  const data = await tubiPage(`series/${id}`);
  const byId = data.video && data.video.byId || {};
  const series = byId[`0${id}`] || byId[id];
  if (!series) throw new Error("That Tubi series isn't available.");
  const seriesMature = MediaSources.tubiMature(series.ratings);
  const num = (v, fallback2) => v != null && Number.isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : fallback2;
  const fallback = !(data.fvpSeasons && data.fvpSeasons.length);
  if (fallback) cache.delete(`tubi:series/${id}`);
  const listed = (fallback ? series.seasons || [] : data.fvpSeasons).map((s, i) => ({
    n: num(s.number, 1e3 + i),
    eps: (s.episodes || []).map((ep, k) => ({
      id: String(ep.id || ""),
      num: num(
        ep.num != null ? ep.num : ep.episode_number != null ? ep.episode_number : (byId[String(ep.id)] || {}).episode_number,
        1e3 + k
      )
    })).filter((ep) => /^\d{1,12}$/.test(ep.id))
  })).sort((a, b) => a.n - b.n);
  let seasons = listed;
  const one = season != null && season !== "";
  if (season === "first") seasons = listed.slice(0, 1);
  else if (one) seasons = listed.filter((s) => s.n === Number(season));
  if (one && !seasons.length) throw new Error(`That Tubi series has no season ${season} here.`);
  const wanted = [];
  let truncated = false;
  for (const s of seasons) {
    for (const ep of s.eps.slice().sort((a, b) => a.num - b.num)) {
      if (wanted.length < Math.min(MAX_EPISODES, limit || MAX_EPISODES)) wanted.push({ season: s.n, ep });
      else truncated = true;
    }
  }
  const items = new Array(wanted.length);
  let partial = fallback;
  const entry = (k, rawItem) => {
    const { season: n, ep } = wanted[k];
    const item = Object.assign(
      {},
      rawItem || { title: "", thumbnail: "", duration: 0, link: `https://tubitv.com/tv-shows/${ep.id}` }
    );
    if (seriesMature) item.mature = true;
    else if (typeof item.mature !== "boolean") delete item.mature;
    if (!/^S\d+\s*:?\s*E\d+/i.test(item.title) && n < 1e3 && ep.num < 1e3) {
      item.title = clean(`S${String(n).padStart(2, "0")}:E${String(ep.num).padStart(2, "0")}${item.title ? ` - ${item.title}` : ""}`);
    }
    if (!item.title) item.title = "Tubi episode";
    return item;
  };
  let next = 0;
  let late = false;
  const worker = async () => {
    while (next < wanted.length && !late) {
      const k = next++;
      const { ep } = wanted[k];
      let item = null;
      if (byId[ep.id]) item = tubiItem(byId[ep.id], "episode");
      else {
        try {
          item = await tubiEpisode(ep.id);
        } catch (e) {
          partial = true;
        }
      }
      if (!late) items[k] = entry(k, item);
    }
  };
  let timer;
  await Promise.race([
    Promise.all(Array.from({ length: EPISODES_AT_ONCE }, worker)),
    new Promise((resolve) => {
      timer = setTimeout(resolve, SERIES_DEADLINE_MS);
    })
  ]);
  clearTimeout(timer);
  late = true;
  for (let k = 0; k < items.length; k++) {
    if (items[k]) continue;
    const known = byId[wanted[k].ep.id];
    items[k] = entry(k, known ? tubiItem(known, "episode") : null);
    if (!known) partial = true;
  }
  if (fallback) console.warn(`[TUBI] series/${id}: the page had no list of every season, so only the first season's episodes are listed.`);
  else if (partial) console.warn(`[TUBI] series/${id}: some episodes are listed without their details.`);
  const title = clean(series.title, 120) || "Tubi series";
  return { title: one && season !== "first" ? clean(`${title}, Season ${season}`, 120) : title, items, partial, truncated, mature: seriesMature };
}
function tubiCategory(slug) {
  return cache.remember(`tubi:category:${slug}`, PAGE_TTL_MS, async () => {
    const data = await fetchTubiPage(`category/${slug}`);
    const container = data.container || {};
    const ids = (container.containerChildrenIdMap || {})[slug] || [];
    const byId = data.video && data.video.byId || {};
    const info = (container.containerIdMap || {})[slug] || {};
    const items = ids.map((id) => byId[String(id)] || byId[String(id).replace(/^0/, "")]).filter((c) => Boolean(c)).map((c) => tubiItem(c));
    return { title: clean(info.title ? `Tubi: ${info.title}` : `Tubi: ${slug}`, 120), items };
  });
}
var MENU_PAGES = ["featured", "most_popular", "action"];
function tubiCategories() {
  return cache.remember("tubi:categories", CATALOG_TTL_MS, async () => {
    let lastError;
    for (const page of MENU_PAGES) {
      try {
        const container = (await fetchTubiPage(`category/${page}`)).container || {};
        const map = container.containerIdMap || {};
        const list = (container.containerMenuList || Object.keys(map)).filter((slug) => /^[a-z0-9_-]{1,80}$/.test(slug) && !SKIP_CATEGORIES.has(slug)).map((slug) => ({ slug, title: clean(map[slug] && map[slug].title || slug, 80) }));
        if (!list.length) throw new Error("Tubi's list of categories was empty.");
        return list;
      } catch (e) {
        console.warn(`[TUBI] No category list from category/${page}: ${e.message}`);
        lastError = e;
      }
    }
    throw lastError;
  });
}
async function tubiCatalog() {
  const { entries, partial } = await cache.remember("tubi:catalog", CATALOG_TTL_MS, async () => {
    const categories = await tubiCategories();
    const seen = /* @__PURE__ */ new Map();
    let partial2 = false;
    let next = 0;
    const worker = async () => {
      while (next < categories.length) {
        const { slug, title } = categories[next++];
        try {
          const list = await tubiCategory(slug);
          for (const item of list.items) {
            const known = seen.get(item.link);
            if (known) known.categories.push(title);
            else seen.set(item.link, { item, categories: [title] });
          }
        } catch (e) {
          partial2 = true;
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    if (!seen.size) throw new Error("Couldn't load Tubi's titles. Try again in a moment.");
    return { entries: [...seen.values()], partial: partial2 };
  });
  if (partial) cache.set("tubi:catalog", { entries, partial }, CATALOG_RETRY_MS);
  return entries;
}
async function searchTubi(term) {
  const words = clean(term, 100).toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const catalog = await tubiCatalog();
  const score = ({ item, categories }) => {
    const title = item.title.toLowerCase();
    if (!words.every((w) => title.includes(w) || categories.some((c) => c.toLowerCase().includes(w)))) return -1;
    return (words.every((w) => title.includes(w)) ? 2 : 0) + (title.startsWith(words[0]) ? 1 : 0);
  };
  return catalog.map((e) => ({ e, s: score(e) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, MAX_RESULTS).map((x) => x.e.item);
}

// src/server/streaming/nasa.ts
var NASA_TTL_MS = 60 * 60 * 1e3;
var NASA_API = "https://plus.nasa.gov/wp-json/wp/v2";
var NASA_FIELDS = "_fields=id,link,title,meta,featured_image,date";
async function nasaApi(path) {
  const res = await fetch(`${NASA_API}/${path}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error("Couldn't reach NASA+. Try again in a moment.");
  return res.json();
}
function nasaStreamOf(v) {
  const meta = v && v.meta || {};
  const url = String(meta["video-url"] || "");
  const u = MediaSources.parseUrl(url);
  if (u && u.protocol === "https:" && /(^|\.)(nasa\.gov|akamaized\.net)$/i.test(u.hostname) && /\.m3u8$/i.test(u.pathname)) return { url };
  const yt = MediaSources.youtubeId(String(meta["youtube-url"] || ""));
  return yt ? { youtube: `https://www.youtube.com/watch?v=${yt}` } : null;
}
function nasaItem(v) {
  const meta = v.meta || {};
  const stream = nasaStreamOf(v);
  const year = String(v.date || "").slice(0, 4);
  return {
    id: String(v.id),
    title: clean(decodeEntities(v.title && v.title.rendered)) || "NASA+ video",
    thumbnail: typeof v.featured_image === "string" ? v.featured_image : "",
    duration: Math.max(0, Math.round(Number(meta.runtime) || 0)) * 1e3,
    // A video NASA+ only has on YouTube plays from YouTube.
    link: stream && stream.youtube ? stream.youtube : String(v.link || ""),
    channel: { name: year ? `NASA+, ${year}` : "NASA+", link: "" },
    description: "",
    source: "nasa"
  };
}
function nasaVideo(slug) {
  return cache.remember(`nasa:video:${slug}`, NASA_TTL_MS, async () => {
    const list = await nasaApi(`video?slug=${encodeURIComponent(slug)}&${NASA_FIELDS}`);
    if (!Array.isArray(list) || !list[0]) throw new Error("That NASA+ video doesn't exist.");
    return list[0];
  });
}
async function nasaStream(slug) {
  const stream = nasaStreamOf(await nasaVideo(slug));
  if (!stream || !stream.url) throw new Error("That NASA+ video has no stream that can play here.");
  return { url: stream.url, live: false, noReferrer: true };
}
function searchNasa(term) {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  return cache.remember(`nasa:search:${q.toLowerCase()}`, NASA_TTL_MS, async () => {
    const list = await nasaApi(`video?search=${encodeURIComponent(q)}&per_page=${MAX_RESULTS}&${NASA_FIELDS}`);
    return (Array.isArray(list) ? list : []).filter((v) => nasaStreamOf(v)).map(nasaItem);
  });
}
function nasaSeries(slug) {
  return cache.remember(`nasa:series:${slug}`, NASA_TTL_MS, async () => {
    const terms = await nasaApi(`series?slug=${encodeURIComponent(slug)}&_fields=id,name`);
    if (!Array.isArray(terms) || !terms[0]) throw new Error("That NASA+ series doesn't exist.");
    const first = terms[0];
    const list = await nasaApi(`video?series=${first.id}&per_page=100&${NASA_FIELDS}`);
    const items = (Array.isArray(list) ? list : []).filter((v) => nasaStreamOf(v)).map(nasaItem).reverse();
    return { title: clean(`NASA+: ${decodeEntities(first.name)}`, 120), items };
  });
}

// src/server/streaming/links.ts
async function resolveLink(link) {
  const media = MediaSources.detect(link);
  if (!media) return null;
  if (media.type === "tubi") {
    if (media.kind === "series") {
      const { items } = await tubiSeries(media.id, media.season != null ? media.season : "first", 1);
      if (!items.length) throw new Error("That Tubi series has no episodes here.");
      return strip(items[0]);
    }
    const c = await tubiContent(media.kind, media.id);
    const item = strip(tubiItem(c, media.kind));
    try {
      item.mature = await contentMature(c);
    } catch (e) {
      delete item.mature;
    }
    return item;
  }
  if (media.type === "nasa") return strip(nasaItem(await nasaVideo(media.slug)));
  return null;
}
async function resolveLinks(link) {
  const media = MediaSources.detect(link);
  if (media && media.type === "tubi" && media.kind === "series") return (await tubiSeries(media.id, media.season)).items.map(strip);
  const one = await resolveLink(link);
  return one ? [one] : [];
}
function strip(item) {
  const kept = { title: item.title, thumbnail: item.thumbnail, duration: item.duration, link: item.link };
  if (typeof item.mature === "boolean") kept.mature = item.mature;
  return kept;
}
async function isMature(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "tubi") throw new Error("That isn't a Tubi link.");
  if (media.kind === "series") return tubiSeriesMature(media.id);
  return contentMature(await tubiContent(media.kind, media.id));
}
function streamFor(link) {
  const media = MediaSources.detect(link);
  if (media && media.type === "tubi" && media.kind !== "series") return tubiStream(media.kind, media.id);
  if (media && media.type === "nasa") return nasaStream(media.slug);
  return Promise.reject(new Error("That link doesn't have a stream to look up."));
}
function listSource(u) {
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "tubitv.com" && parts[0] === "category" && /^[a-z0-9_-]{1,80}$/.test(parts[1] || "")) return { kind: "streaming", site: "tubi-category", id: parts[1], name: "Tubi category" };
  if (host === "tubitv.com" && parts[0] === "series" && /^\d{1,12}$/.test(parts[1] || "")) {
    const season = MediaSources.detect(u.href);
    return { kind: "streaming", site: "tubi-series", id: parts[1], season: season && season.season, name: "Tubi series" };
  }
  if (host === "plus.nasa.gov" && parts[0] === "video_series" && /^[a-z0-9-]{1,200}$/.test(parts[1] || "")) return { kind: "streaming", site: "nasa-series", id: parts[1], name: "NASA+ series" };
  return null;
}
async function loadList(source) {
  const list = source.site === "tubi-category" ? await tubiCategory(source.id) : source.site === "tubi-series" ? await tubiSeries(source.id, source.season) : await nasaSeries(source.id);
  const videos = list.items.filter((item) => !/^https:\/\/tubitv\.com\/series\//.test(item.link));
  return { title: list.title, items: videos.map(strip), partial: !!list.partial, truncated: !!list.truncated };
}

// src/server/streaming.ts
module.exports = {
  resolveLink,
  resolveLinks,
  streamFor,
  listSource,
  loadList,
  isMature,
  searchTubi,
  searchNasa,
  tubiCategories,
  parseTubiData,
  tubiPictureFile
};
