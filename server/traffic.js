// Generated from src/server/traffic.ts by `npm run build`. Do not edit directly.

const DEFAULT_MINUTES = 60;
const TOP = 8;
const MAX_FILE_KEYS = 1e3;
const mb = (n) => `${(n / (1024 * 1024)).toFixed(2)} MB`;
class Traffic {
  constructor() {
    this.reset();
    this.sockets = /* @__PURE__ */ new Set();
    this.open = /* @__PURE__ */ new Set();
  }
  reset() {
    this.startedAt = Date.now();
    this.messages = /* @__PURE__ */ new Map();
    this.files = /* @__PURE__ */ new Map();
    this.pathKeys = 0;
    this.wireOut = 0;
    this.wireIn = 0;
    this.connections = 0;
  }
  /** A message sent on a WebSocket, before compression. */
  message(path, payload) {
    const entry = this.messages.get(path) || { count: 0, bytes: 0 };
    entry.count++;
    entry.bytes += Buffer.byteLength(payload);
    this.messages.set(path, entry);
  }
  /** Starts counting a new WebSocket connection's bytes on the wire. */
  track(netSocket) {
    if (!netSocket) return;
    this.connections++;
    const s = { net: netSocket, out: netSocket.bytesWritten || 0, in: netSocket.bytesRead || 0 };
    this.sockets.add(s);
    netSocket.once("close", () => {
      this.take(s);
      this.sockets.delete(s);
    });
  }
  take(s) {
    const out = s.net.bytesWritten || 0;
    const inn = s.net.bytesRead || 0;
    this.wireOut += out - s.out;
    this.wireIn += inn - s.in;
    s.out = out;
    s.in = inn;
  }
  /**
   * Express middleware counting each file response's bytes. It goes before the compression
   * middleware, so the bytes it sees are the gzipped ones that leave the server.
   */
  middleware() {
    return (req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      const rec = { req, res, bytes: 0, reported: 0 };
      this.open.add(rec);
      const write = res.write;
      const end = res.end;
      const wrappedWrite = function(chunk, encoding, cb) {
        if (chunk) rec.bytes += typeof chunk === "string" ? Buffer.byteLength(chunk, typeof encoding === "string" ? encoding : void 0) : chunk.length;
        return write.call(this, chunk, encoding, cb);
      };
      const wrappedEnd = function(chunk, encoding, cb) {
        if (chunk && typeof chunk !== "function") rec.bytes += typeof chunk === "string" ? Buffer.byteLength(chunk, typeof encoding === "string" ? encoding : void 0) : chunk.length;
        return end.call(this, chunk, encoding, cb);
      };
      res.write = wrappedWrite;
      res.end = wrappedEnd;
      let counted = false;
      const count = () => {
        if (counted) return;
        counted = true;
        this.open.delete(rec);
        this.countFile(rec, true);
      };
      res.on("finish", count);
      res.on("close", count);
      next();
    };
  }
  /**
   * Counts what a response has sent since it was last counted, under its path; `done` (it has
   * finished or closed) counts it as a request too.
   */
  countFile(rec, done) {
    const { req, res } = rec;
    let key;
    if (res.statusCode === 404) key = "(not found)";
    else if (res.statusCode >= 400) key = "(error)";
    else {
      key = req.path.slice(0, 80);
      if (!this.files.has(key) && this.pathKeys >= MAX_FILE_KEYS) key = "(other)";
      else if (!this.files.has(key)) this.pathKeys++;
    }
    const sent = rec.bytes - rec.reported;
    rec.reported = rec.bytes;
    if (!done && !sent) return;
    const entry = this.files.get(key) || { count: 0, bytes: 0, notModified: 0 };
    entry.bytes += sent;
    if (done) {
      entry.count++;
      if (res.statusCode === 304) entry.notModified++;
    }
    this.files.set(key, entry);
  }
  /** Logs what was sent since the last summary, then starts counting again. */
  report() {
    this.sockets.forEach((s) => this.take(s));
    this.open.forEach((rec) => this.countFile(rec, false));
    const minutes = Math.round((Date.now() - this.startedAt) / 6e4);
    const raw = [...this.messages.values()].reduce((sum, e) => sum + e.bytes, 0);
    const fileBytes = [...this.files.values()].reduce((sum, e) => sum + e.bytes, 0);
    const requests = [...this.files.values()].reduce((sum, e) => sum + e.count, 0);
    const notModified = [...this.files.values()].reduce((sum, e) => sum + e.notModified, 0);
    if (!raw && !requests && !fileBytes && !this.wireOut && !this.wireIn && !this.connections) {
      this.reset();
      return;
    }
    const saved = this.wireOut > 0 && raw > 0 ? ` (${mb(raw)} before compression)` : "";
    console.log(`[TRAFFIC] Last ${minutes} min: sent ${mb(this.wireOut + fileBytes)} in total. WebSockets ${mb(this.wireOut)}${saved}, received ${mb(this.wireIn)}, ${this.connections} new connections, ${this.sockets.size} open. Files ${mb(fileBytes)} in ${requests} requests, ${notModified} of them "not changed".`);
    const top = (map, line) => [...map.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, TOP).map(line).join(", ");
    if (this.messages.size) {
      console.log(`[TRAFFIC] Messages by size before compression: ${top(this.messages, ([p, e]) => `${p} ${mb(e.bytes)} x${e.count}`)}`);
    }
    if (this.files.size) {
      console.log(`[TRAFFIC] Files by size sent: ${top(this.files, ([p, e]) => `${p} ${mb(e.bytes)} x${e.count}${e.notModified ? ` (${e.notModified} not changed)` : ""}`)}`);
    }
    this.reset();
  }
  /** Starts the regular summary. */
  start() {
    const minutes = Number(process.env.TRAFFIC_LOG_MINUTES) > 0 ? Number(process.env.TRAFFIC_LOG_MINUTES) : DEFAULT_MINUTES;
    this.timer = setInterval(() => this.report(), minutes * 60 * 1e3);
    this.timer.unref();
  }
  stop() {
    clearInterval(this.timer);
  }
}
module.exports = new Traffic();
