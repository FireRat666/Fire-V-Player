// Generated from src/server/youtube/hls.ts by `npm run build`. Do not edit directly.

const crypto = require("crypto");
const zlib = require("zlib");
const express = require("express");
const MAX_PARAM = 14e3;
const MAX_UNPACKED = 2e5;
const MAX_REFS = 6e3;
const MAX_PLAYLIST = 16 * 1024 * 1024;
const LINES_PER_REF = 80;
const SEEN_MS = 10 * 60 * 1e3, SEEN_MAX = 2e3;
const KEEP_MS = 9 * 60 * 60 * 1e3, KEEP_MAX = 1e3;
const PLAYLISTS = /* @__PURE__ */ new Map([
  ["master.m3u8", "master"],
  ["video.m3u8", "video"],
  ["audio.m3u8", "audio"]
]);
function isCount(n) {
  return Number.isSafeInteger(n) && n >= 0;
}
function isRange(r) {
  return Array.isArray(r) && r.length === 2 && isCount(r[0]) && isCount(r[1]) && r[1] >= r[0];
}
function isGoogleVideo(u) {
  if (typeof u !== "string" || u.length > 4e3) return false;
  try {
    const url = new URL(u);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && (host === "googlevideo.com" || host.endsWith(".googlevideo.com"));
  } catch (e) {
    return false;
  }
}
function checkTrack(t, video) {
  if (!t || typeof t !== "object") return null;
  const track = t;
  if (!isGoogleVideo(track.u)) return null;
  if (!isRange(track.init) || !isRange(track.idx) || !isCount(track.first) || !isCount(track.bw)) return null;
  if (typeof track.codecs !== "string" || !/^[A-Za-z0-9.]{1,40}$/.test(track.codecs)) return null;
  if (!Array.isArray(track.refs) || !track.refs.length || track.refs.length > MAX_REFS) return null;
  if (track.refs.length * (Buffer.byteLength(safeUri(track.u)) + LINES_PER_REF) > MAX_PLAYLIST) return null;
  if (!track.refs.every((r) => Array.isArray(r) && r.length === 2 && isCount(r[0]) && r[0] > 0 && isCount(r[1]) && r[1] > 0)) return null;
  if (video && !(isCount(track.w) && track.w > 0 && isCount(track.h) && track.h > 0)) return null;
  if (!isCount(track.refs.reduce((end, r) => end + r[0], track.first))) return null;
  return track;
}
function unpack(m) {
  if (typeof m !== "string" || !m || m.length > MAX_PARAM || !/^[A-Za-z0-9_-]+$/.test(m)) return null;
  let spec;
  try {
    const raw = zlib.inflateRawSync(Buffer.from(m, "base64url"), { maxOutputLength: MAX_UNPACKED });
    spec = JSON.parse(raw.toString("utf8"));
  } catch (e) {
    return null;
  }
  if (!spec || typeof spec !== "object") return null;
  const candidate = spec;
  if (!checkTrack(candidate.v, true) || !checkTrack(candidate.a, false)) return null;
  return candidate;
}
function safeUri(u) {
  return String(u).replace(/["\r\n]/g, encodeURIComponent);
}
function peakBandwidth(t) {
  return Math.ceil(t.refs.reduce((max, [size, ms]) => Math.max(max, size * 8e3 / ms), 0));
}
function masterPlaylist(spec, m, ref = `m=${m}`) {
  const { v, a } = spec;
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="audio.m3u8?${ref}"`,
    `#EXT-X-STREAM-INF:BANDWIDTH=${peakBandwidth(v) + peakBandwidth(a)},CODECS="${v.codecs},${a.codecs}",RESOLUTION=${v.w}x${v.h},AUDIO="a"`,
    `video.m3u8?${ref}`,
    ""
  ].join("\n");
}
function mediaPlaylist(t) {
  const u = safeUri(t.u);
  const longest = t.refs.reduce((max, r) => Math.max(max, r[1]), 0);
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    `#EXT-X-TARGETDURATION:${Math.max(1, Math.ceil(longest / 1e3))}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-MAP:URI="${u}",BYTERANGE="${t.init[1] - t.init[0] + 1}@${t.init[0]}"`
  ];
  let offset = t.first;
  for (const [size, ms] of t.refs) {
    lines.push(`#EXTINF:${(ms / 1e3).toFixed(3)},`, `#EXT-X-BYTERANGE:${size}@${offset}`, u);
    offset += size;
  }
  lines.push("#EXT-X-ENDLIST", "");
  return lines.join("\n");
}
function familyOf(ip) {
  const s = String(ip || "").trim();
  if (/^(::ffff:)?\d{1,3}(\.\d{1,3}){3}$/i.test(s)) return 4;
  return /^[0-9a-f:]+$/i.test(s) && s.includes(":") ? 6 : 0;
}
function boundFamily(u) {
  try {
    return familyOf(new URL(u).searchParams.get("ip"));
  } catch (e) {
    return 0;
  }
}
function clientAddress(req) {
  return String(req.get("cf-connecting-ip") || req.ip || req.socket && req.socket.remoteAddress || "");
}
const seen = /* @__PURE__ */ new Map();
const seenKey = (m) => crypto.createHash("sha256").update(m).digest("base64url");
function noteSeen(m, spec, req) {
  const now = Date.now();
  for (const [k, v] of seen) {
    if (now - v.at < SEEN_MS) break;
    seen.delete(k);
  }
  const key = seenKey(m);
  const client = familyOf(clientAddress(req));
  const prev = seen.get(key);
  seen.delete(key);
  seen.set(key, { client: prev && prev.client === 4 ? 4 : client, bound: boundFamily(spec.v.u), at: now });
  while (seen.size > SEEN_MAX) {
    const oldest = seen.keys().next();
    if (oldest.done) break;
    seen.delete(oldest.value);
  }
}
function seenFor(m) {
  const v = seen.get(seenKey(m));
  if (!v || Date.now() - v.at >= SEEN_MS) return { seen: false, mismatch: false };
  return { seen: true, mismatch: v.bound === 6 && v.client === 4, client: v.client, bound: v.bound };
}
const DEBUG = process.env.FVP_HLS_DEBUG === "1";
function debugLog(req, name, ref, spec, bytes, refused) {
  const family = familyOf(clientAddress(req));
  const k = typeof req.query.k === "string" && req.query.k;
  const via = k ? /^[A-Za-z0-9_-]{43}$/.test(k) ? `?k=${k.slice(0, 8)}...` : "?k= (not a valid name)" : `?m= (${String(req.query.m || "").length} characters)`;
  const from = `over ${family ? `IPv${family}` : "an unknown IP"}, user agent ${JSON.stringify(String(req.get("user-agent") || "").slice(0, 120))}`;
  if (refused) {
    console.warn(`[yt-hls] ${name}.m3u8 ${via} ${from}: refused, ${refused}.`);
    return;
  }
  const s = spec;
  const t = name === "audio" ? s.a : s.v;
  const ipName = (n) => n ? `IPv${n}` : "no IP";
  const bv = boundFamily(s.v.u), ba = boundFamily(s.a.u);
  const bound = name === "master" ? bv === ba ? ipName(bv) : `${ipName(bv)} (video) and ${ipName(ba)} (audio)` : ipName(boundFamily(t.u));
  const what = name === "master" ? `${s.v.w}x${s.v.h}, ${s.v.codecs} + ${s.a.codecs}` : `${t.refs.length} fragments, ${Math.round(t.refs.reduce((sum, r) => sum + r[1], 0) / 1e3)}s, from ${new URL(t.u).hostname}`;
  console.log(`[yt-hls] ${name}.m3u8 ${via} ${from}, tied to ${bound}: ${what}, ${bytes} bytes sent.`);
}
const kept = /* @__PURE__ */ new Map();
function keep(m) {
  const now = Date.now();
  for (const [k, v] of kept) {
    if (now - v.at < KEEP_MS) break;
    kept.delete(k);
  }
  const key = seenKey(m);
  kept.delete(key);
  kept.set(key, { m, at: now });
  while (kept.size > KEEP_MAX) {
    const oldest = kept.keys().next();
    if (oldest.done) break;
    kept.delete(oldest.value);
  }
  return key;
}
function requested(req) {
  const k = typeof req.query.k === "string" ? req.query.k : "";
  if (k) {
    const v = /^[A-Za-z0-9_-]{43}$/.test(k) ? kept.get(k) : null;
    if (!v || Date.now() - v.at >= KEEP_MS) return { m: "", ref: "" };
    kept.delete(k);
    v.at = Date.now();
    kept.set(k, v);
    return { m: v.m, ref: `k=${k}` };
  }
  const m = typeof req.query.m === "string" ? req.query.m : "";
  return { m, ref: `m=${m}` };
}
function setupRoutes(app) {
  app.get("/yt-hls/seen", (req, res) => {
    const m = typeof req.query.m === "string" ? req.query.m : "";
    res.set({ "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
    if (!unpack(m)) {
      res.status(400).json({ error: "Not a YouTube stream this server can describe." });
      return;
    }
    res.json(seenFor(m));
  });
  const answerKeep = (m, res) => {
    res.set({ "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
    if (!unpack(m)) {
      res.status(400).json({ error: "Not a YouTube stream this server can describe." });
      return;
    }
    res.json({ k: keep(m) });
  };
  app.get("/yt-hls/keep", (req, res) => answerKeep(typeof req.query.m === "string" ? req.query.m : "", res));
  app.post(
    "/yt-hls/keep",
    express.text({ type: () => true, limit: MAX_PARAM + 1024 }),
    (req, res) => answerKeep(typeof req.body === "string" ? req.body.trim() : "", res),
    // A body too big or unreadable is refused quietly, without Express's stack trace in the log.
    // eslint-disable-next-line no-unused-vars
    (err, req, res, next) => {
      const e = err;
      res.set({ "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
      res.status(e && e.status === 413 ? 413 : 400).json({ error: "Not a YouTube stream this server can describe." });
    }
  );
  app.get("/yt-hls/:file", (req, res, next) => {
    const file = typeof req.params.file === "string" ? req.params.file : "";
    const name = PLAYLISTS.get(file);
    if (!name) {
      next();
      return;
    }
    const { m, ref } = requested(req);
    const spec = unpack(m);
    res.set("Cache-Control", "no-store");
    if (!spec) {
      if (DEBUG) debugLog(req, name, ref, null, 0, typeof req.query.k === "string" && !m ? "a short name this server no longer has" : "not a stream it can describe");
      res.status(400).type("text/plain").send("Not a YouTube stream this server can describe.");
      return;
    }
    noteSeen(m, spec, req);
    const body = name === "master" ? masterPlaylist(spec, m, ref) : mediaPlaylist(name === "video" ? spec.v : spec.a);
    if (DEBUG) debugLog(req, name, ref, spec, Buffer.byteLength(body), "");
    res.set("Content-Type", "application/vnd.apple.mpegurl").send(body);
  });
}
module.exports = { setupRoutes, unpack, masterPlaylist, mediaPlaylist, familyOf, seenFor };
