// Generated from src/server/radio.ts by `npm run build`. Do not edit directly.

// src/server/radio/deps.ts
var { Readable } = require("stream");
var httpsLib = require("https");
var { TtlCache } = require("./cache.js");
var MediaSources = require("../public/media-sources.js");

// src/server/radio/common.ts
var AUDIO_FILE = /\.(mp3|m4a|aac|wav|flac|opus|ogg|oga)$/i;
var SHOUTCAST = "https://directory.shoutcast.com";
var INTERNET_RADIO = "https://www.internet-radio.com";
var UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
var RELAY_UA = "FireVPlayer/1.0 (radio relay)";
var TIMEOUT_MS = 1e4;
var SEARCH_TTL_MS = 10 * 60 * 1e3;
var STATION_TTL_MS = 10 * 60 * 1e3;
var HTTPS_TTL_MS = 60 * 60 * 1e3;
var RETRY_TTL_MS = 60 * 1e3;
var MAX_RESULTS = 40;
var MAX_PLAYLIST_BYTES = 64 * 1024;
var AUDIO_TYPE = /^(audio\/|application\/ogg|video\/mp2t|application\/octet-stream)/i;
var PLAYLIST_TYPE = /mpegurl|scpls|xspf|x-pls/i;
var HLS_TYPE = /^(application|audio)\/(vnd\.apple\.mpegurl|x-mpegurl|mpegurl)$/i;
var PLAYLIST_START = /^\s*(#EXTM3U|\[playlist\]|<\?xml|<playlist[\s>]|https?:\/\/)/i;
var startsPlaylist = (head) => PLAYLIST_START.test(String(head || "").replace(/^\ufeff|^\xef\xbb\xbf/, ""));
var HLS = "application/vnd.apple.mpegurl";
var cache = new TtlCache({ maxEntries: 500 });
var lists = () => require("./lists.js");
var clean = (s, max = 200) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
var decodeEntities = (s) => String(s || "").replace(/&#(\d+);/g, (m, n) => Number(n) > 0 && Number(n) <= 1114111 ? String.fromCodePoint(Number(n)) : m).replace(/&#x([0-9a-f]+);/gi, (m, n) => parseInt(n, 16) > 0 && parseInt(n, 16) <= 1114111 ? String.fromCodePoint(parseInt(n, 16)) : m).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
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

// src/server/radio/relay.ts
var MAX_RELAYS = Number(process.env.RADIO_RELAY_MAX) > 0 ? Number(process.env.RADIO_RELAY_MAX) : 40;
var MAX_RELAYS_PER_IP = 3;
var MAX_RELAY_MS = 8 * 60 * 60 * 1e3;
var ATTEMPT_MS = 6e3;
var relays = { total: 0, byIp: /* @__PURE__ */ new Map() };
async function relayType(url) {
  const key = `relaytype:${url}`;
  try {
    let fresh = false;
    const type = await cache.remember(key, HTTPS_TTL_MS, () => {
      fresh = true;
      return answersWithSound(url, RELAY_UA, false);
    });
    if (!type && fresh) cache.set(key, "", RETRY_TTL_MS);
    return type;
  } catch (e) {
    return "";
  }
}
async function relay(req, res, allowed) {
  const link = String(req.query.link || "");
  const ip = String(req.ip || "");
  if (link.length > 1e3) {
    res.status(422).json({ error: "That link is too long." });
    return;
  }
  if (!relayOn()) {
    res.status(403).json({ error: "The radio relay is turned off on this server." });
    return;
  }
  if (!allowed(link)) {
    res.status(403).json({ error: "Only stations in a playlist here are relayed." });
    return;
  }
  if (relays.total >= MAX_RELAYS || (relays.byIp.get(ip) || 0) >= MAX_RELAYS_PER_IP) {
    res.status(429).json({ error: "Too many radio streams at once. Try again in a moment." });
    return;
  }
  relays.total++;
  relays.byIp.set(ip, (relays.byIp.get(ip) || 0) + 1);
  const controller = new AbortController();
  let released = false;
  let longest;
  const release = () => {
    if (released) return;
    released = true;
    controller.abort();
    clearTimeout(longest);
    relays.total--;
    const n = (relays.byIp.get(ip) || 1) - 1;
    if (n > 0) relays.byIp.set(ip, n);
    else relays.byIp.delete(ip);
  };
  res.on("close", release);
  let s;
  try {
    s = await station(link);
  } catch (e) {
    release();
    if (!res.headersSent && !res.destroyed) res.status(422).json({ error: e.message });
    return;
  }
  if (released || res.destroyed) {
    release();
    return;
  }
  longest = setTimeout(() => {
    release();
    res.destroy();
  }, MAX_RELAY_MS);
  let lastError = "The station sent no sound.";
  const streams = s.streams.slice(0, 3);
  const picked = typeof req.query.u === "string" ? req.query.u : null;
  if (picked !== null && !streams.includes(picked)) {
    release();
    if (!res.headersSent) res.status(409).json({ error: "The station's streams changed. Play it again." });
    return;
  }
  const from = picked !== null ? streams.indexOf(picked) : Math.max(0, Math.min(streams.length - 1, parseInt(String(req.query.s || ""), 10) || 0));
  const kind = req.query.kind === "ts" || req.query.kind === "audio" ? req.query.kind : "";
  const startBy = Date.now() + TIMEOUT_MS;
  for (const url of [streams[from], ...streams.filter((u, i) => i !== from)].filter(Boolean)) {
    if (released) return;
    const left = startBy - Date.now();
    if (left <= 0) {
      lastError = "The station didn't answer.";
      break;
    }
    const attempt = new AbortController();
    const stop = () => attempt.abort();
    controller.signal.addEventListener("abort", stop);
    const timer = setTimeout(stop, Math.min(left, ATTEMPT_MS));
    let started = false;
    try {
      const upstream = await lists().fetchPublic(url, { signal: attempt.signal, headers: { "User-Agent": RELAY_UA, "Accept": "*/*", "Accept-Encoding": "identity" } });
      const type = String(upstream.headers.get("content-type") || "");
      const wrongKind = kind && (/^video\/mp2t/i.test(type) ? "ts" : "audio") !== kind;
      if (!upstream.ok || !AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type) || wrongKind) {
        lastError = !upstream.ok ? `The station answered ${upstream.status}.` : wrongKind ? "The station's stream isn't the kind it was a moment ago." : "The station's stream isn't sound.";
        try {
          await upstream.body?.cancel();
        } catch (e) {
        }
        continue;
      }
      const reader = upstream.body.getReader();
      const generic = /^application\/octet-stream/i.test(type);
      const got = [];
      let size = 0;
      for (; ; ) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length) {
          got.push(Buffer.from(value));
          size += value.length;
        }
        if (size && (!generic || size >= 512)) break;
      }
      const first = size ? Buffer.concat(got) : null;
      if (!first) {
        lastError = "The station sent no sound.";
        continue;
      }
      if (generic && startsPlaylist(first.toString("latin1", 0, 512))) {
        lastError = "The station's stream isn't sound.";
        try {
          await reader.cancel();
        } catch (e) {
        }
        continue;
      }
      if (released || res.destroyed) {
        try {
          await reader.cancel();
        } catch (e) {
        }
        return;
      }
      started = true;
      clearTimeout(timer);
      const sent = type.split(";")[0].trim().replace(/^audio\/aacp$/i, "audio/aac");
      res.status(200).set({ "Content-Type": sent, "Cache-Control": "no-store" });
      async function* sound() {
        try {
          yield first;
          for (; ; ) {
            const { done, value } = await reader.read();
            if (done) return;
            if (value && value.length) yield Buffer.from(value);
          }
        } finally {
          reader.cancel().catch(() => {
          });
        }
      }
      const body = Readable.from(sound());
      body.on("error", () => {
        release();
        res.destroy();
      });
      body.on("end", () => {
        release();
        res.end();
      });
      body.pipe(res);
      return;
    } catch (e) {
      const err = e;
      lastError = err && err.name === "AbortError" ? "The station didn't answer." : err && err.message || "Couldn't reach the station.";
    } finally {
      if (!started) {
        clearTimeout(timer);
        controller.signal.removeEventListener("abort", stop);
      }
    }
  }
  release();
  if (!res.headersSent) res.status(502).json({ error: lastError });
}

// src/server/radio/streams.ts
function relayOn() {
  return /^(on|true|1|yes)$/i.test(String(process.env.RADIO_RELAY || "").trim());
}
async function answersWithSound(url, ua = UA, httpsOnly = /^https:/i.test(url), info = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5e3);
  try {
    const res = await lists().fetchPublic(url, { signal: controller.signal, httpsOnly, headers: { "User-Agent": ua, "Accept": "*/*", "Accept-Encoding": "identity" } });
    info.status = res.status;
    const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const generic = type === "application/octet-stream";
    const m3u8 = [url, res.finalUrl || url].some((u) => /\.m3u8($|\?)/i.test(u));
    if (res.ok && (HLS_TYPE.test(type) || m3u8 || generic)) {
      let head = "";
      try {
        const reader = res.body.getReader();
        while (head.length < 2048) {
          const { done, value } = await reader.read();
          if (done) break;
          head += Buffer.from(value).toString("latin1");
        }
        try {
          await reader.cancel();
        } catch (e) {
        }
      } catch (e) {
      }
      controller.abort();
      if (/^\s*#EXTM3U[\s\S]*#EXT-X-/.test(head)) return HLS;
      if (generic && !head) throw new Error("The stream sent nothing in time.");
      return generic && !startsPlaylist(head) ? type : "";
    }
    if (!(res.ok && AUDIO_TYPE.test(type) && !PLAYLIST_TYPE.test(type))) {
      controller.abort();
      try {
        await res.body?.cancel();
      } catch (e) {
      }
      return "";
    }
    let got = false;
    try {
      const reader = res.body.getReader();
      for (; ; ) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length) {
          got = true;
          break;
        }
      }
      try {
        await reader.cancel();
      } catch (e) {
      }
    } catch (e) {
    }
    controller.abort();
    if (!got) throw new Error("The stream sent no sound.");
    return type;
  } finally {
    clearTimeout(timer);
  }
}
async function httpsVersion(url, onUnreachable) {
  const key = `https:${url}`;
  try {
    let fresh = false;
    const found = await cache.remember(key, HTTPS_TTL_MS, async () => {
      fresh = true;
      const u = new URL(url);
      u.protocol = "https:";
      if (u.port === "80") u.port = "";
      const tries = [u.href];
      if (u.pathname === "/" && !u.search) tries.push(`${u.origin}/;`);
      let unreachable = null;
      let refused = null;
      for (const t of tries) {
        try {
          const info = {};
          const type = await answersWithSound(t, UA, void 0, info);
          if (type) return { url: t, type };
          if (!refused && info.status !== void 0 && [401, 403, 451].includes(info.status)) refused = t;
        } catch (e) {
          unreachable = e;
        }
      }
      if (refused) return { url: refused, type: "", refused: true };
      if (unreachable) throw unreachable;
      return null;
    });
    if (!found && fresh) cache.set(key, null, RETRY_TTL_MS);
    return found;
  } catch (e) {
    if (onUnreachable) onUnreachable(e);
    return null;
  }
}
async function streamFor(link) {
  const s = await station(link);
  let unsure = false;
  let refused = null;
  for (const url of s.streams.slice(0, 3)) {
    const m3u8 = /\.m3u8($|\?)/i.test(url);
    const ownPort = /^http:/i.test(url) && !!new URL(url).port;
    const https = await httpsVersion(url, () => {
      if (!ownPort) unsure = true;
    });
    if (https && https.refused) {
      refused = refused || https.url;
      continue;
    }
    if (m3u8 && /^https:/i.test(url)) {
      if (https) return { url: https.url, live: true };
      continue;
    }
    if (https && https.type === HLS) return { url: https.url, live: true };
    if (m3u8) continue;
    if (https) return /^video\/mp2t$/i.test(https.type) ? { url: https.url, live: true, type: "mpegts" } : { url: https.url, live: true, audio: true };
  }
  const media = MediaSources.detect(link);
  if (unsure && !refused && media && !media.site && AUDIO_FILE.test(new URL(link).pathname) && /^https:/i.test(s.streams[0] || "")) {
    return { url: s.streams[0], live: true, audio: true };
  }
  const guess = () => /\.m3u8($|\?)/i.test(refused) ? { url: refused, live: true } : { url: refused, live: true, audio: true };
  if (refused && !relayOn()) return guess();
  if (!relayOn() && unsure) throw new Error("Couldn't reach that station over https just now. Try again in a moment.");
  if (!relayOn()) throw new Error("This station only streams over http, which can't play here (only https streams can). Try another station.");
  let first = -1, type = "";
  for (let i = 0; i < Math.min(3, s.streams.length); i++) {
    const t = await relayType(s.streams[i]);
    if (t && t !== HLS && AUDIO_TYPE.test(t) && !PLAYLIST_TYPE.test(t)) {
      first = i;
      type = t;
      break;
    }
  }
  if (first < 0 && refused) return guess();
  if (first < 0) throw new Error("This station's stream couldn't be reached as sound, so it can't play here. Try another station.");
  const ts = /^video\/mp2t$/i.test(type);
  const relayed = { url: `/api/radio?link=${encodeURIComponent(link)}&u=${encodeURIComponent(s.streams[first])}&kind=${ts ? "ts" : "audio"}`, live: true };
  return ts ? { ...relayed, type: "mpegts" } : { ...relayed, audio: true };
}

// src/server/radio/directories.ts
function shoutcastItem(st) {
  const bits = [clean(st.Genre, 40), st.Bitrate ? `${st.Bitrate} kbps` : "", st.Listeners ? `${st.Listeners} listening` : ""].filter(Boolean);
  return {
    id: String(st.ID),
    title: `${clean(st.Name, 120) || "Radio station"} (radio)`,
    thumbnail: "",
    duration: 0,
    link: stationLink(st.ID),
    channel: { name: bits.length ? `Shoutcast: ${bits.join(", ")}` : "Shoutcast", link: "" },
    description: clean(st.CurrentTrack, 200),
    source: "shoutcast"
  };
}
function searchShoutcast(term) {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  return cache.remember(`search:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const res = await fetch(`${SHOUTCAST}/Search/UpdateSearch`, {
      method: "POST",
      headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest" },
      body: new URLSearchParams({ query: q }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = await res.json();
    return (Array.isArray(list) ? list : []).filter((st) => st && /^\d{1,12}$/.test(String(st.ID))).slice(0, MAX_RESULTS).map(shoutcastItem);
  });
}
var RB_UA = "FireVPlayer/1.0";
var RB_FALLBACK = ["de1.api.radio-browser.info", "de2.api.radio-browser.info", "fi1.api.radio-browser.info"];
function rbJson(url) {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => req.destroy(new Error("Timed out")), TIMEOUT_MS);
    const done = (fn) => (v) => {
      clearTimeout(deadline);
      fn(v);
    };
    const ok = done(resolve);
    const fail = done(reject);
    const opts = {
      headers: { "user-agent": RB_UA, accept: "application/json" },
      autoSelectFamily: true,
      autoSelectFamilyAttemptTimeout: 500,
      timeout: TIMEOUT_MS
    };
    const req = httpsLib.get(url, opts, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        fail(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      let total = 0;
      res.on("data", (c) => {
        total += c.length;
        if (total > 4 * 1024 * 1024) {
          req.destroy(new Error("Too big"));
          return;
        }
        chunks.push(c);
      });
      res.on("end", () => {
        try {
          ok(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (e) {
          fail(e);
        }
      });
      res.on("error", fail);
    });
    req.on("timeout", () => req.destroy(new Error("Timed out")));
    req.on("error", fail);
  });
}
function radioBrowserServers() {
  return cache.remember("rb:servers", 24 * 60 * 60 * 1e3, async () => {
    try {
      const raw = await rbJson("https://all.api.radio-browser.info/json/servers");
      const list = raw.map((x) => String(x && x.name || "")).filter((n) => /^[a-z0-9.-]+\.api\.radio-browser\.info$/.test(n));
      const unique = [...new Set(list)];
      return unique.length ? unique : RB_FALLBACK;
    } catch (e) {
      return RB_FALLBACK;
    }
  });
}
async function radioBrowserApi(path) {
  let lastError;
  for (const host of (await radioBrowserServers()).slice(0, 3)) {
    try {
      return await rbJson(`https://${host}/json/${path}`);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error("Couldn't reach Radio Browser.");
}
async function radioBrowserStation(id) {
  const list = await radioBrowserApi(`stations/byuuid/${id}`);
  const st = Array.isArray(list) ? list[0] : void 0;
  if (!st) throw new Error("That Radio Browser station doesn't exist (any more).");
  const streams = [st.url_resolved, st.url].map((u) => String(u || "")).filter((u) => /^https?:\/\//i.test(u));
  if (!streams.length) throw new Error("That Radio Browser station has no stream.");
  return { title: clean(st.name, 120), streams: [...new Set(streams)] };
}
function radioBrowserItem(st) {
  const tags = String(st.tags || "").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 3).join(", ");
  const bits = [tags, st.countrycode, Number(st.bitrate) > 0 ? `${st.bitrate} kbps` : ""].filter(Boolean);
  const icon = String(st.favicon || "");
  return {
    id: String(st.stationuuid),
    title: `${clean(st.name, 120) || "Radio station"} (radio)`,
    thumbnail: /^https:\/\//i.test(icon) ? icon : "",
    duration: 0,
    link: `https://www.radio-browser.info/history/${st.stationuuid}`,
    channel: { name: bits.length ? `Radio Browser: ${clean(bits.join(", "), 120)}` : "Radio Browser", link: "" },
    description: "",
    source: "radiobrowser"
  };
}
function searchRadioBrowser(term) {
  const q = clean(term, 100);
  if (!q) return Promise.resolve([]);
  const https = relayOn() ? "" : "&is_https=true";
  return cache.remember(`rb:search:${https}:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const common = `limit=${MAX_RESULTS}&hidebroken=true&order=clickcount&reverse=true${https}`;
    const [byName, byTag] = await Promise.all([
      radioBrowserApi(`stations/search?name=${encodeURIComponent(q)}&${common}`),
      radioBrowserApi(`stations/search?tag=${encodeURIComponent(q.toLowerCase())}&${common}`).catch(() => [])
    ]);
    const seen = /* @__PURE__ */ new Map();
    for (const st of [...Array.isArray(byName) ? byName : [], ...Array.isArray(byTag) ? byTag : []]) {
      if (!st || !/^[0-9a-f-]{36}$/i.test(String(st.stationuuid)) || seen.has(st.stationuuid)) continue;
      if (Number(st.ssl_error) && !relayOn()) continue;
      seen.set(st.stationuuid, st);
    }
    return [...seen.values()].sort((a, b) => (Number(b.clickcount) || 0) - (Number(a.clickcount) || 0)).slice(0, MAX_RESULTS).map(radioBrowserItem);
  });
}
function somaChannels() {
  return cache.remember("soma:channels", SEARCH_TTL_MS, async () => {
    const res = await fetch("https://api.somafm.com/channels.json", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const list = (body || {}).channels;
    return (Array.isArray(list) ? list : []).filter((c) => c && /^[a-z0-9]{2,40}$/.test(String(c.id)));
  });
}
function somaItem(c) {
  const listeners = Number(c.listeners) || 0;
  const bits = [clean(c.genre, 60).replace(/\|/g, ", "), listeners ? `${listeners} listening` : ""].filter(Boolean);
  return {
    id: String(c.id),
    title: `SomaFM: ${clean(c.title, 100)} (radio)`,
    thumbnail: String(c.largeimage || c.image || ""),
    duration: 0,
    link: `https://somafm.com/${c.id}/`,
    channel: { name: bits.length ? `SomaFM: ${bits.join(", ")}` : "SomaFM", link: "" },
    description: clean(c.description, 200),
    source: "somafm"
  };
}
async function searchSomaFM(term) {
  const words = clean(term, 100).toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = await somaChannels();
  const everything = words.every((w) => /^(soma|somafm|all|\*)$/.test(w));
  const text = (c) => [c.title, c.genre, c.description, c.dj, c.id].map((x) => String(x || "").toLowerCase()).join(" ");
  return all.filter((c) => everything || words.every((w) => text(c).includes(w))).sort((a, b) => (Number(b.listeners) || 0) - (Number(a.listeners) || 0)).slice(0, 100).map(somaItem);
}
var internetRadioLink = (id) => `${INTERNET_RADIO}/station/${id}/`;
async function internetRadioPage(url) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    throw new Error("That internet-radio.com station doesn't exist (any more).");
  }
  if (!res.ok) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    throw new Error(`internet-radio.com answered ${res.status}.`);
  }
  const text = (await readLimited(res, 2 * 1024 * 1024, "internet-radio.com's page is too big.")).toString("utf8");
  return { url: res.url || url, text };
}
function internetRadioButton(html) {
  const attr = (name) => decodeEntities((new RegExp(`\\b${name}="([^"]*)"`).exec(html) || [])[1] || "").trim();
  const streams = [...new Set([attr("data-stream-url"), attr("data-fallback-url")].filter((u) => /^https?:\/\/\S+$/i.test(u)))];
  return { streams, title: clean(attr("data-title"), 120), meta: clean(attr("data-meta"), 200) };
}
async function internetRadioStation(id) {
  const { text } = await internetRadioPage(internetRadioLink(id));
  const start = text.indexOf('class="station-band"');
  const end = start < 0 ? -1 : text.indexOf("</section>", start);
  const band = start < 0 ? "" : text.slice(start, end < 0 ? void 0 : end);
  const button = /<button\b[^>]*data-stream-url="[^>]*>/i.exec(band);
  const st = button ? internetRadioButton(button[0]) : { streams: [] };
  if (!st.streams.length) throw new Error("That internet-radio.com station has no stream.");
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(band);
  return { title: st.title || clean(decodeEntities(h1 ? h1[1].replace(/<[^>]*>/g, " ") : ""), 120), streams: st.streams };
}
function internetRadioItem(row) {
  const slug = /href="\/station\/([a-z0-9][a-z0-9._-]{0,79})\/"/i.exec(row);
  const button = /<button\b[^>]*data-stream-url="[^>]*>/i.exec(row);
  if (!button) return null;
  const st = internetRadioButton(button[0]);
  if (!slug && !st.streams.length) return null;
  const link = slug ? internetRadioLink(slug[1].toLowerCase()) : `${st.streams[0].replace(/#.*$/, "")}#internet-radio`;
  const id = slug ? slug[1].toLowerCase() : link;
  const text = (s) => clean(decodeEntities(String(s || "").replace(/<[^>]*>/g, " ")), 200);
  const genres = /Genres:([\s\S]*?)<\/div>/i.exec(row);
  const listeners = /([\d,]+)\s+listeners?\b/i.exec(row);
  const kbps = /(\d+)\s*kbps/i.exec(row);
  const bits = [
    genres ? text(genres[1]).split(/\s+/).slice(0, 3).join(", ") : "",
    kbps ? `${kbps[1]} kbps` : "",
    listeners ? `${listeners[1]} listening` : ""
  ].filter(Boolean);
  const name = st.title || text((/<strong>([\s\S]*?)<\/strong>/i.exec(row) || [])[1]) || "Radio station";
  const item = {
    id,
    title: `${clean(name, 120)} (radio)`,
    thumbnail: "",
    duration: 0,
    link,
    channel: { name: bits.length ? `internet-radio.com: ${bits.join(", ")}` : "internet-radio.com", link: "" },
    description: st.meta || "",
    source: "internetradio"
  };
  return item;
}
function searchInternetRadio(term) {
  const q = clean(term, 100);
  if (q.length < 3) return Promise.resolve([]);
  return cache.remember(`ir:search:${q.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    let page = await internetRadioPage(`${INTERNET_RADIO}/search/?radio=${encodeURIComponent(q)}&size=50`);
    const genre = /^https:\/\/www\.internet-radio\.com\/stations\/[^/?#]+\/$/i.test(page.url);
    if (genre) page = await internetRadioPage(`${page.url}?size=50`);
    const seen = /* @__PURE__ */ new Set();
    const items = [];
    for (const row of page.text.split(/<tr\b[^>]*class="station-row/i).slice(1)) {
      const item = internetRadioItem(row.split(/<\/tr>/i)[0]);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return items.slice(0, 50);
  });
}

// src/server/radio/station-sites.ts
var RMC = "https://www.radiomontecarlo.net";
var RMC_MAIN_STREAM = "https://icy.unitedradio.it/RMC.aac";
async function rmcPage(path, exact) {
  const res = await fetch(`${RMC}/${path}/`, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    if (res.status === 404) return null;
    throw new Error(`Radio Monte Carlo's site answered ${res.status}.`);
  }
  if (exact && res.url && new URL(res.url).pathname.replace(/\/+$/, "") !== `/${path}`) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    return null;
  }
  return (await readLimited(res, 2 * 1024 * 1024, "Radio Monte Carlo's page is too big.")).toString("utf8");
}
var rmcStream = (html) => ((/https:\\?\/\\?\/icy\.unitedradio\.it\\?\/[A-Za-z0-9._-]{1,80}/.exec(html || "") || [])[0] || "").replace(/\\/g, "");
var rmcTitle = (html) => clean(decodeEntities((/<meta property="og:title" content="([^"]*)"/.exec(html || "") || [])[1] || "").replace(/\s*-\s*Radio Monte Carlo\s*$/i, ""), 120);
async function rmcStation(id) {
  const [kind, slug] = id.split("/");
  if (kind === "web-radio" || kind === "playlist") {
    const html = await rmcPage(`web-radio/${slug}`, true);
    const stream2 = rmcStream(html);
    if (stream2) return { title: rmcTitle(html) || "Radio Monte Carlo", streams: [stream2] };
    if (kind === "web-radio") throw new Error(html ? "That Radio Monte Carlo page has no radio stream in it." : "That Radio Monte Carlo station doesn't exist (any more).");
  }
  let stream = "";
  try {
    stream = rmcStream(await rmcPage("radio-onair"));
  } catch (e) {
  }
  return { title: "Radio Monte Carlo", streams: [stream || RMC_MAIN_STREAM] };
}
async function ondacastStation(slug) {
  const res = await fetch(
    `https://ondacast.com/api/v2/stations/${encodeURIComponent(slug)}`,
    { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15e3) }
  );
  if (res.status === 404) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    throw new Error("That OndaCast station doesn't exist (any more).");
  }
  if (!res.ok) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    throw new Error(`OndaCast answered ${res.status}.`);
  }
  const body = JSON.parse((await readLimited(res, 256 * 1024, "OndaCast's answer is too big.")).toString("utf8"));
  const st = body && body.data;
  const stream = String(st && st.stream_url || "");
  if (!/^https?:\/\//i.test(stream)) throw new Error("That OndaCast station has no stream.");
  return { title: clean(st.name, 120) || "OndaCast station", streams: [stream] };
}

// src/server/radio/stations.ts
function stationLink(id) {
  return `${SHOUTCAST}/sbin/tunein-station.m3u?id=${id}`;
}
function parsePlaylist(text) {
  const body = String(text || "").replace(/^\ufeff/, "");
  const isUrl = (s) => /^https?:\/\/\S+$/i.test(s);
  if (/^\s*<\?xml|<playlist[\s>]/i.test(body) && /<location>/i.test(body)) {
    const streams2 = [];
    for (const m of body.matchAll(/<track>([\s\S]*?)<\/track>/gi)) {
      const url = decodeEntities(((/<location>([\s\S]*?)<\/location>/i.exec(m[1]) || [])[1] || "").trim());
      const title2 = decodeEntities(((/<title>([\s\S]*?)<\/title>/i.exec(m[1]) || [])[1] || "").trim());
      if (isUrl(url)) streams2.push({ url, title: clean(title2) });
    }
    const outside = body.replace(/<trackList>[\s\S]*<\/trackList>/i, "");
    const title = decodeEntities(((/<title>([\s\S]*?)<\/title>/i.exec(outside) || [])[1] || "").trim());
    return { title: clean(title) || streams2[0] && streams2[0].title || "", streams: streams2, format: "xspf" };
  }
  if (/^\s*\[playlist\]/i.test(body)) {
    const files = {};
    const titles = {};
    for (const raw of body.split(/\r?\n/)) {
      const m = /^\s*(File|Title)(\d+)\s*=\s*(.*?)\s*$/i.exec(raw);
      if (!m) continue;
      (m[1].toLowerCase() === "file" ? files : titles)[m[2]] = m[3];
    }
    const streams2 = Object.keys(files).sort((a, b) => Number(a) - Number(b)).filter((n) => isUrl(files[n])).map((n) => ({ url: files[n], title: clean(titles[n]) }));
    return { title: streams2[0] && streams2[0].title || "", streams: streams2, format: "pls" };
  }
  const streams = [];
  let pending = "";
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const inf = /^#EXTINF:[^,]*,(.*)$/i.exec(line);
      if (inf) pending = inf[1].trim();
      continue;
    }
    if (isUrl(line)) streams.push({ url: line, title: clean(pending) });
    pending = "";
  }
  return { title: streams[0] && streams[0].title || "", streams, format: "m3u" };
}
function looksLikeRadio(text, type) {
  const parsed = parsePlaylist(text);
  if (!parsed.streams.length) return false;
  if (parsed.format !== "m3u") return true;
  if (new Set(parsed.streams.map((s) => s.title.toLowerCase()).filter(Boolean)).size > 1) return false;
  if (parsed.streams.some((s) => {
    const d = MediaSources.detect(s.url);
    return !!d && d.type !== "radio";
  })) return false;
  if (parsed.streams.some((s) => {
    const l = lists().listSource(s.url);
    return !!l && l.kind !== "file";
  })) return false;
  return /mpegurl|scpls/i.test(type || "") || parsed.streams.length <= 10;
}
async function readStation(url, asPlayer) {
  const res = await lists().fetchPublic(url, { headers: { "User-Agent": asPlayer ? RELAY_UA : UA, "Accept": "*/*" } });
  const type = String(res.headers.get("content-type") || "").toLowerCase();
  const cancel = async () => {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
  };
  if (!res.ok) {
    await cancel();
    throw new Error(res.status === 404 ? "That station doesn't exist (any more)." : `The station's site answered ${res.status}.`);
  }
  const stream = async () => {
    await cancel();
    return { title: clean(res.headers.get("icy-name"), 120), streams: [url] };
  };
  const sound = AUDIO_TYPE.test(type) && !PLAYLIST_TYPE.test(type);
  if (sound && !/^application\/octet-stream/i.test(type)) return stream();
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  if (sound) {
    let done = false;
    while (total < 512 && !done) {
      const next = await reader.read();
      done = next.done;
      if (next.value) {
        chunks.push(next.value);
        total += next.value.length;
      }
    }
    if (!startsPlaylist(Buffer.concat(chunks).toString("latin1", 0, 512))) {
      try {
        await reader.cancel();
      } catch (e) {
      }
      return { title: clean(res.headers.get("icy-name"), 120), streams: [url] };
    }
    if (total > MAX_PLAYLIST_BYTES) {
      try {
        await reader.cancel();
      } catch (e) {
      }
      throw new Error("That isn't a radio station's playlist (it's too big).");
    }
    if (done) return finish();
  }
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_PLAYLIST_BYTES) {
      try {
        await reader.cancel();
      } catch (e) {
      }
      throw new Error("That isn't a radio station's playlist (it's too big).");
    }
    chunks.push(value);
  }
  return finish();
  function finish() {
    const latin = /charset=iso-8859-1/i.test(type) && !/xspf/i.test(type);
    const text = Buffer.concat(chunks).toString(latin ? "latin1" : "utf8");
    const parsed = parsePlaylist(text);
    if (!parsed.streams.length) {
      if (!asPlayer && /text\/html/i.test(type)) return readStation(url, true);
      throw new Error("That link has no radio stream in it.");
    }
    const named = parsed.format === "m3u" && new Set(parsed.streams.map((s) => s.title.toLowerCase()).filter(Boolean)).size > 1;
    return { title: parsed.title, streams: parsed.streams.map((s) => s.url).slice(0, 10), named };
  }
}
function fetchAddress(link, media) {
  if (media.site === "shoutcast") return `${SHOUTCAST}/sbin/tunein-station.xspf?id=${media.id}`;
  const u = new URL(link);
  u.hash = "";
  return u.href;
}
function station(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "radio") return Promise.reject(new Error("That isn't a radio station's link."));
  const key = media.site ? `${media.site}:${media.id}` : `link:${fetchAddress(link, media)}`;
  return cache.remember(`station:${key}`, STATION_TTL_MS, async () => {
    try {
      if (media.site === "radiobrowser") return await radioBrowserStation(media.id);
      if (media.site === "internetradio" && media.listed) return await readStation(media.id);
      if (media.site === "internetradio") return await internetRadioStation(media.id);
      if (!media.site && AUDIO_FILE.test(new URL(link).pathname)) {
        const stream = fetchAddress(link, media);
        const named = await readStation(stream).then((st) => st.title, () => "");
        const title = /^[\w.-]*_[\w.-]*$/.test(named) ? "" : named;
        return { title, streams: [stream] };
      }
      if (media.site === "rcast") return await readStation(`https://stream.rcast.net/${media.id}`);
      if (media.site === "rmc") return await rmcStation(media.id);
      if (media.site === "ondacast") return await ondacastStation(media.id);
      if (media.site === "somafm") {
        const s = await readStation(`https://api.somafm.com/${media.id}.pls`);
        return { title: s.title.replace(/\s*\(#\d+\).*$/, ""), streams: s.streams };
      }
      return await readStation(fetchAddress(link, media));
    } catch (e) {
      const msg = e.message;
      console.warn(`[RADIO] ${key}: ${msg}`);
      throw new Error(e instanceof lists().ListError || /station|radio|answered/.test(msg || "") ? msg : "Couldn't reach that radio station. Try again in a moment.");
    }
  });
}
var stationTitle = (t) => clean(String(t || "").replace(/^\(#\d+\s*-\s*\d+\/\d+\)\s*/, ""), 120);
async function resolveLink(link) {
  const media = MediaSources.detect(link);
  if (!media || media.type !== "radio") return null;
  const s = await station(link);
  const keep = media.site === "shoutcast" ? stationLink(media.id) : media.site === "radiobrowser" ? `https://www.radio-browser.info/history/${media.id}` : media.site === "somafm" ? `https://somafm.com/${media.id}/` : media.site === "internetradio" ? media.listed ? `${media.id}#internet-radio` : internetRadioLink(media.id) : media.site === "rcast" ? `https://www.rcast.net/dir/${media.id}` : media.site === "rmc" ? `${RMC}/${media.id}/` : media.site === "ondacast" ? `https://ondacast.com/station/${media.id}` : String(link).trim();
  return { title: `${stationTitle(s.title) || MediaSources.nameFromLink(keep)} (radio)`, thumbnail: "", duration: 0, link: keep };
}
function isStationStream(url) {
  const m = MediaSources.detect(url);
  if (!m || m.type === "radio") return true;
  const p = MediaSources.parseUrl(m.url || url);
  return m.type === "file" && !!p && AUDIO_FILE.test(p.pathname);
}
async function soundStation(link) {
  const m = MediaSources.detect(link);
  const u = MediaSources.parseUrl(link);
  if (!m || m.type !== "file" || m.url || m.archive || m.loc || m.eso || !u || !/^https?:$/.test(u.protocol) || !AUDIO_FILE.test(u.pathname)) return null;
  const marked = new URL(u.href);
  marked.hash = "radio";
  if (marked.href.length > 1e3) return null;
  const live = await isLive(u.href);
  if (!live || live === "refused" && u.protocol === "https:") return null;
  try {
    const item = await resolveLink(marked.href);
    return item && live === "refused" ? { ...item, refused: true } : item;
  } catch (e) {
    return null;
  }
}
async function isLive(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5e3);
  try {
    const headers = { "User-Agent": RELAY_UA, "Accept": "*/*", "Accept-Encoding": "identity", "Icy-MetaData": "0" };
    const res = await lists().fetchPublic(url, { signal: controller.signal, headers });
    const h = res.headers;
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    if ([401, 403, 451].includes(res.status)) return /xml|json/i.test(h.get("content-type") || "") ? false : "refused";
    if (!res.ok) return false;
    if (h.get("content-length") && /bytes/i.test(h.get("accept-ranges") || "")) return false;
    if ([...h.keys()].some((k) => /^icy-/i.test(k))) return true;
    const type = String(h.get("content-type") || "");
    if (!AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type) || h.get("content-length") || /bytes/i.test(h.get("accept-ranges") || "")) return false;
    const probe = await lists().fetchPublic(url, { signal: controller.signal, headers: { ...headers, Range: "bytes=0-0" } });
    try {
      await probe.body?.cancel();
    } catch (e) {
    }
    const probeType = String(probe.headers.get("content-type") || "");
    return probe.status === 200 && AUDIO_TYPE.test(probeType) && !PLAYLIST_TYPE.test(probeType);
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
async function sniff(link) {
  const u = MediaSources.parseUrl(link);
  if (!u || MediaSources.detect(link)) return null;
  u.hash = "radio";
  try {
    const s = await station(u.href);
    if (s.named || !s.streams.every(isStationStream)) return null;
    const addr = fetchAddress(u.href, MediaSources.detect(u.href));
    const files = s.streams.filter((x) => x !== addr && (MediaSources.detect(x) || {}).type === "file");
    if (files.length && !(await Promise.all(files.map(isLive))).every(Boolean)) return null;
    return await resolveLink(u.href);
  } catch (e) {
    return null;
  }
}
var REFUSED_NOTE = "That station's server refused this server, so it may only stream in some regions, or none. It was added anyway, so each viewer's device can try it.";

// src/server/radio/now-playing.ts
var NOW_PLAYING_TTL_MS = 12 * 1e3;
var NO_SONG_TTL_MS = 5 * 60 * 1e3;
var NOW_PLAYING_TIMEOUT_MS = 1e4;
var MAX_METAINT = 128 * 1024;
var SONG_DATE_SLACK_MS = 3 * 60 * 60 * 1e3;
function songText(raw) {
  let t = clean(raw, 4080);
  if (/~/.test(t)) {
    const f = t.split("~").map((x) => x.trim());
    const start = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(f[6] || "") ? Date.parse(`${f[6]}Z`) : NaN;
    const secs = Number(f[5]) || 0;
    if (Number.isFinite(start) && (start > Date.now() + SONG_DATE_SLACK_MS || start + secs * 1e3 < Date.now() - SONG_DATE_SLACK_MS)) return null;
    t = f.slice(0, 2).filter(Boolean).map((x) => x.slice(0, 150)).join(" - ");
  }
  if (/^(-|unknown|n\/a|null|undefined|\s)*$/i.test(t)) return "";
  return t.slice(0, 160);
}
async function icySong(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOW_PLAYING_TIMEOUT_MS);
  try {
    const res = await lists().fetchPublic(url, {
      signal: controller.signal,
      headers: { "User-Agent": RELAY_UA, "Accept": "*/*", "Accept-Encoding": "identity", "Icy-MetaData": "1" }
    });
    const metaint = Number(res.headers.get("icy-metaint"));
    const type = String(res.headers.get("content-type") || "");
    if (!res.ok || !(metaint > 0) || metaint > MAX_METAINT || !AUDIO_TYPE.test(type) || PLAYLIST_TYPE.test(type)) {
      try {
        await res.body?.cancel();
      } catch (e) {
      }
      if (!res.ok) throw new Error(`The stream answered ${res.status}.`);
      return null;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (; ; ) {
        const head = total > metaint ? Buffer.concat(chunks) : null;
        if (head && total >= metaint + 1 + head[metaint] * 16) break;
        if (total > metaint + 1 + 255 * 16) break;
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
      }
    } finally {
      try {
        await reader.cancel();
      } catch (e) {
      }
    }
    const buf = Buffer.concat(chunks);
    if (buf.length <= metaint || buf.length < metaint + 1 + buf[metaint] * 16) throw new Error("The stream ended before its song title.");
    const block = buf.subarray(metaint + 1, metaint + 1 + buf[metaint] * 16);
    let text = block.toString("utf8");
    if (text.includes("�")) text = block.toString("latin1");
    const m = /StreamTitle='([\s\S]*?)';/.exec(text) || /StreamTitle='([^\u0000]*)/.exec(text);
    return m ? songText(m[1]) : "";
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
var SPOON_PLAYERS = {
  acousticrock: "5fc8fa038291380019741fc3",
  alternativerock: "5fc8f9eeb0791f001a98424f",
  classicrock: "5c48784c1cef2800172ebe69",
  hardrock: "5fc8f9d05ac635001a994e1d",
  modernrock: "5fc8fa66b0791f001a98426b",
  rockballads: "5fc8f8e45ac635001a994dd4"
};
var MAX_SONG_INFO_BYTES = 256 * 1024;
function spoonPlayer(url) {
  const m = /^spoonradio([a-z]+)\.ice\.infomaniak\.ch$/i.exec((MediaSources.parseUrl(url) || {}).hostname || "");
  return m && Object.prototype.hasOwnProperty.call(SPOON_PLAYERS, m[1].toLowerCase()) ? SPOON_PLAYERS[m[1].toLowerCase()] : "";
}
async function spoonSong(player) {
  const res = await fetch(
    `https://www.spoonradio.com/fetchPlayers.php/?playerid=${player}`,
    { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(NOW_PLAYING_TIMEOUT_MS) }
  );
  if (!res.ok) {
    try {
      await res.body?.cancel();
    } catch (e) {
    }
    throw new Error(`Spoon Radio answered ${res.status}.`);
  }
  const body = JSON.parse((await readLimited(res, MAX_SONG_INFO_BYTES, "Spoon Radio's answer is too big.")).toString("utf8"));
  const current = body && body.data && body.data.channel && body.data.channel.playingnow && body.data.channel.playingnow.current;
  const meta = current && current.metadata;
  if (!meta) return "";
  const artist = clean(meta.artist, 120);
  const title = clean(meta.title, 160);
  const text = artist && title ? `${artist} - ${title}` : artist || title;
  if (!text) return "";
  const ends = Date.parse(current.start_time || "") + Number(current.duration_ms);
  return { text: text.slice(0, 160), endsAt: Number.isFinite(ends) ? ends : void 0 };
}
function nowPlayingKind(link) {
  const m = MediaSources.detect(link);
  if (!m) return null;
  if (m.type === "radio") return "radio";
  const u = MediaSources.parseUrl(link);
  return m.type === "file" && !m.url && u && AUDIO_FILE.test(u.pathname) ? "file" : null;
}
var nowPlayingLookups = /* @__PURE__ */ new Map();
async function nowPlaying(link) {
  const kind = nowPlayingKind(link);
  if (!kind) return null;
  const key = `np:${link}`;
  const hit = cache.get(key);
  if (hit !== void 0) return hit;
  const running = nowPlayingLookups.get(key);
  if (running) return running;
  let ttl = NOW_PLAYING_TTL_MS;
  const lookup = (async () => {
    let streams;
    let name = "";
    try {
      const s = kind === "radio" ? await station(link) : { title: "", streams: [link.replace(/#.*$/, "")] };
      streams = s.streams;
      name = stationTitle(s.title).toLowerCase();
    } catch (e) {
      return null;
    }
    let sawNone = false;
    let failed = false;
    const spoon = streams.map(spoonPlayer).find(Boolean);
    if (spoon) {
      try {
        const song = await spoonSong(spoon);
        if (song && song.endsAt !== void 0 && song.endsAt > Date.now()) ttl = Math.min(Math.max(song.endsAt - Date.now() + 1e3, 5e3), 5 * 60 * 1e3);
        if (song && !(song.endsAt !== void 0 && song.endsAt <= Date.now())) return song;
      } catch (e) {
      }
    }
    for (const url of streams.filter((u) => !/\.m3u8($|\?)/i.test(u)).slice(0, 2)) {
      try {
        const song = await icySong(url);
        if (song === null) {
          sawNone = true;
          continue;
        }
        return song && song.toLowerCase() !== name ? { text: song } : null;
      } catch (e) {
        failed = true;
      }
    }
    if (sawNone && !failed && !spoon) ttl = NO_SONG_TTL_MS;
    return null;
  })().catch(() => null).then((found) => {
    cache.set(key, found, ttl);
    return found;
  }).finally(() => nowPlayingLookups.delete(key));
  nowPlayingLookups.set(key, lookup);
  return lookup;
}

// src/server/radio.ts
module.exports = {
  REFUSED_NOTE,
  parsePlaylist,
  looksLikeRadio,
  resolveLink,
  sniff,
  soundStation,
  streamFor,
  relay,
  stationLink,
  nowPlaying,
  nowPlayingKind,
  songText,
  searchShoutcast,
  searchRadioBrowser,
  searchSomaFM,
  searchInternetRadio
};
