/**
 * @fileoverview Counts what the server sends, and logs a summary every hour (TRAFFIC_LOG_MINUTES
 * changes how often), so the host's data transfer figures can be traced to their cause.
 *
 * Two kinds of traffic are counted:
 * - WebSocket messages, by command: their JSON size before compression, and the bytes the
 *   connections actually wrote (after compression), so the saving shows.
 * - Files (scripts, pages, images), by path: the bytes sent after gzip, and how many requests were
 *   answered "not changed" (304) because the browser already had the latest copy.
 * @module server/traffic
 */

import type { NextFunction, Request, RequestHandler, Response } from 'express';

interface MessageEntry {
  count: number;
  bytes: number;
}

interface FileEntry {
  count: number;
  bytes: number;
  notModified: number;
}

interface TrackedNetSocket {
  bytesWritten?: number;
  bytesRead?: number;
  once(event: 'close', listener: () => void): unknown;
}

interface TrackedSocketState {
  net: TrackedNetSocket;
  out: number;
  in: number;
}

interface OpenResponseRecord {
  req: Request;
  res: Response;
  bytes: number;
  reported: number;
}

type WriteMethod = (
  this: Response,
  chunk: string | Uint8Array,
  encoding?: BufferEncoding | ((error: Error | null | undefined) => void),
  cb?: (error: Error | null | undefined) => void
) => boolean;

type EndMethod = (
  this: Response,
  chunk?: string | Uint8Array | (() => void),
  encoding?: BufferEncoding | (() => void),
  cb?: () => void
) => Response;

const DEFAULT_MINUTES = 60;
const TOP = 8;
/** Most different paths counted between summaries; more are counted together as "(other)". */
const MAX_FILE_KEYS = 1000;

const mb = (n: number): string => `${(n / (1024 * 1024)).toFixed(2)} MB`;

class Traffic {
  startedAt!: number;
  messages!: Map<string, MessageEntry>;
  files!: Map<string, FileEntry>;
  pathKeys!: number;
  wireOut!: number;
  wireIn!: number;
  connections!: number;
  sockets: Set<TrackedSocketState>;
  open: Set<OpenResponseRecord>;
  timer?: ReturnType<typeof setInterval>;

  constructor() {
    this.reset();
    /** Sockets open now, to read how much each wrote since the last summary. */
    this.sockets = new Set();
    /**
     * Responses still being sent (a relayed station can last hours): each summary counts what they
     * sent since the last one, so a long stream isn't counted all at once when it ends.
     */
    this.open = new Set();
  }

  reset(): void {
    this.startedAt = Date.now();
    this.messages = new Map(); // command -> { count, bytes } (JSON, before compression)
    this.files = new Map(); // path -> { count, bytes, notModified }
    this.pathKeys = 0; // entries in `files` that are paths, not "(not found)" and the like
    this.wireOut = 0; // bytes the WebSocket connections wrote, after compression
    this.wireIn = 0;
    this.connections = 0;
  }

  /** A message sent on a WebSocket, before compression. */
  message(path: string, payload: string | NodeJS.ArrayBufferView | ArrayBuffer | SharedArrayBuffer): void {
    const entry = this.messages.get(path) || { count: 0, bytes: 0 };
    entry.count++;
    entry.bytes += Buffer.byteLength(payload);
    this.messages.set(path, entry);
  }

  /** Starts counting a new WebSocket connection's bytes on the wire. */
  track(netSocket: TrackedNetSocket | null | undefined): void {
    if (!netSocket) return;
    this.connections++;
    // Counting starts from what the connection has already carried: the host's proxy can send
    // page and file requests on a connection before upgrading it, and those are counted as files.
    const s: TrackedSocketState = { net: netSocket, out: netSocket.bytesWritten || 0, in: netSocket.bytesRead || 0 };
    this.sockets.add(s);
    netSocket.once('close', () => {
      this.take(s);
      this.sockets.delete(s);
    });
  }

  take(s: TrackedSocketState): void {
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
  middleware(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      // bytes: sent so far; reported: how many of them a summary has counted already.
      const rec: OpenResponseRecord = { req, res, bytes: 0, reported: 0 };
      this.open.add(rec);
      const write = res.write as WriteMethod;
      const end = res.end as EndMethod;
      const wrappedWrite: WriteMethod = function (this: Response, chunk, encoding, cb) {
        if (chunk) rec.bytes += typeof chunk === 'string' ? Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : undefined) : chunk.length;
        return write.call(this, chunk, encoding, cb);
      };
      const wrappedEnd: EndMethod = function (this: Response, chunk, encoding, cb) {
        if (chunk && typeof chunk !== 'function') rec.bytes += typeof chunk === 'string' ? Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : undefined) : chunk.length;
        return end.call(this, chunk, encoding, cb);
      };
      res.write = wrappedWrite as Response['write'];
      res.end = wrappedEnd as Response['end'];
      // A stream the viewer leaves (a relayed station) closes without finishing: counted then.
      let counted = false;
      const count = (): void => {
        if (counted) return;
        counted = true;
        this.open.delete(rec);
        this.countFile(rec, true);
      };
      res.on('finish', count);
      res.on('close', count);
      next();
    };
  }

  /**
   * Counts what a response has sent since it was last counted, under its path; `done` (it has
   * finished or closed) counts it as a request too.
   */
  countFile(rec: OpenResponseRecord, done: boolean): void {
    const { req, res } = rec;
    // Missing pages and errors are folded, paths are cut short, and past MAX_FILE_KEYS paths
    // the rest share one entry, so requests for made-up addresses can't grow the list.
    let key: string;
    if (res.statusCode === 404) key = '(not found)';
    else if (res.statusCode >= 400) key = '(error)';
    else {
      key = req.path.slice(0, 80);
      if (!this.files.has(key) && this.pathKeys >= MAX_FILE_KEYS) key = '(other)';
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
  report(): void {
    this.sockets.forEach(s => this.take(s));
    // What responses still being sent have sent so far (the rest is counted when they end).
    this.open.forEach(rec => this.countFile(rec, false));
    const minutes = Math.round((Date.now() - this.startedAt) / 60000);
    const raw = [...this.messages.values()].reduce((sum, e) => sum + e.bytes, 0);
    const fileBytes = [...this.files.values()].reduce((sum, e) => sum + e.bytes, 0);
    const requests = [...this.files.values()].reduce((sum, e) => sum + e.count, 0);
    const notModified = [...this.files.values()].reduce((sum, e) => sum + e.notModified, 0);
    if (!raw && !requests && !fileBytes && !this.wireOut && !this.wireIn && !this.connections) {
      this.reset();
      return;
    }
    const saved = this.wireOut > 0 && raw > 0 ? ` (${mb(raw)} before compression)` : '';
    console.log(`[TRAFFIC] Last ${minutes} min: sent ${mb(this.wireOut + fileBytes)} in total. `
      + `WebSockets ${mb(this.wireOut)}${saved}, received ${mb(this.wireIn)}, ${this.connections} new connections, ${this.sockets.size} open. `
      + `Files ${mb(fileBytes)} in ${requests} requests, ${notModified} of them "not changed".`);
    const top = <T extends { bytes: number }>(map: Map<string, T>, line: (entry: [string, T]) => string): string =>
      [...map.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, TOP).map(line).join(', ');
    if (this.messages.size) {
      console.log(`[TRAFFIC] Messages by size before compression: ${top(this.messages, ([p, e]) => `${p} ${mb(e.bytes)} x${e.count}`)}`);
    }
    if (this.files.size) {
      console.log(`[TRAFFIC] Files by size sent: ${top(this.files, ([p, e]) => `${p} ${mb(e.bytes)} x${e.count}${e.notModified ? ` (${e.notModified} not changed)` : ''}`)}`);
    }
    this.reset();
  }

  /** Starts the regular summary. */
  start(): void {
    const minutes = Number(process.env.TRAFFIC_LOG_MINUTES) > 0 ? Number(process.env.TRAFFIC_LOG_MINUTES) : DEFAULT_MINUTES;
    this.timer = setInterval(() => this.report(), minutes * 60 * 1000);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }
}

export = new Traffic();
