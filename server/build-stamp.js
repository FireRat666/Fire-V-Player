// Generated from src/server/build-stamp.ts by `npm run build`. Do not edit directly.

const fs = require("fs");
const path = require("path");
const BUILD_TOKEN = "__FVP_BUILD__";
function buildLabel(version) {
  return String(version || "").replace(/[^\w .()-]/g, "");
}
function stamp(source, version) {
  const label = buildLabel(version);
  return label ? source.split(BUILD_TOKEN).join(label) : source;
}
function cacheControl(req, version) {
  const label = buildLabel(version);
  const own = !!process.env.RENDER_GIT_COMMIT && label !== "" && !!req && !!req.query && req.query.v === label && req.query.r === void 0;
  return own ? "public, max-age=2592000, immutable" : "no-cache";
}
function middleware(root, version) {
  const base = path.resolve(root);
  const cache = /* @__PURE__ */ new Map();
  return async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD" || !/\.js$/i.test(req.path)) return next();
    let file;
    try {
      file = path.resolve(base, "." + decodeURIComponent(req.path));
    } catch (e) {
      return next();
    }
    if (!file.startsWith(base + path.sep)) return next();
    try {
      const st = await fs.promises.stat(file);
      if (!st.isFile()) return next();
      let entry = cache.get(file);
      if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
        const text = await fs.promises.readFile(file, "utf8");
        entry = { mtimeMs: st.mtimeMs, size: st.size, body: text.includes(BUILD_TOKEN) ? stamp(text, version) : null };
        cache.set(file, entry);
      }
      if (entry.body === null) return next();
      res.set("Cache-Control", cacheControl(req, version));
      res.type("application/javascript; charset=utf-8");
      res.send(entry.body);
    } catch (e) {
      next();
    }
  };
}
module.exports = { BUILD_TOKEN, buildLabel, stamp, cacheControl, middleware };
