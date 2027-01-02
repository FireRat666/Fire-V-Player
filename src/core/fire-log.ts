// The player's own log, for viewers without the developer tools: the panel's Info view shows its
// last lines and can share them (see FireLog.share). It keeps only the lines this player's scripts
// write (by their [Prefix]), and the notices viewers are shown, so other scripts' lines and other
// people's details stay out of a shared log. Made once, however many players the page has.

import type { FireLogApi, FireLogShareResult } from '../shared';

type ConsoleLevel = 'log' | 'info' | 'warn' | 'error';

function createFireLog(): FireLogApi {
  const MAX_LINES = 400;
  const MAX_LINE = 600;
  const OURS =
    /^(\[(Core|CORE|PlaylistPanel|NativeScreen|YouTubeNative|TubiNative|SiteBrowser|Screen|Screen share|Twitch|Media|MediaSwitch|Player|PLAYER|i18n|Notice)\]|Websocket |VIDYA: )/;
  const lines: string[] = [];
  const listeners = new Set<(line?: string) => void>();
  const started = Date.now();
  const clock = (): string => {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
  };
  const text = (arg: unknown): string => {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
    if (arg && typeof arg === 'object') {
      try {
        return JSON.stringify(arg).slice(0, 200);
      } catch (e) {
        return String(arg);
      }
    }
    return String(arg);
  };
  // Lines can be shared (see share), so secrets in links (signed addresses' query values) and
  // people's ids in logged data are taken out first; the address's host and path stay.
  const SECRET_QUERY =
    /([?&](?:access_token|accesstoken|token|auth|key|api_key|apikey|sig|signature|secret|password|session|sessionid|x-amz-[a-z-]+|x-goog-[a-z-]+|expires|policy|key-pair-id)=)[^&\s"'#]*/gi;
  const SECRET_FIELD =
    /("(?:userId|user_id|uid|token|accessToken|access_token|password|secret|session)"\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d+)/gi;
  const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/?#"']+@/gi; // user:password@ in a link, up to its last @ (a password may have one)
  const redact = (s: string): string =>
    s.replace(URL_LOGIN, '$1...@').replace(SECRET_QUERY, '$1...').replace(SECRET_FIELD, '$1"..."');
  const add = (level: ConsoleLevel, args: unknown[]): void => {
    if (!args.length || typeof args[0] !== 'string' || !OURS.test(args[0])) return;
    const line = redact(`${clock()} ${level === 'log' ? '' : `${level.toUpperCase()} `}${args.map(text).join(' ')}`).slice(0, MAX_LINE);
    lines.push(line);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    listeners.forEach(f => {
      try {
        f(line);
      } catch (e) {}
    });
  };
  const levels: readonly ConsoleLevel[] = ['log', 'info', 'warn', 'error'];
  for (const level of levels) {
    const original = console[level];
    if (typeof original !== 'function') continue;
    console[level] = function (...args: unknown[]) {
      try {
        add(level, args);
      } catch (e) {}
      return original.apply(this, args);
    };
  }
  return {
    /** The last `n` lines (all of them by default), oldest first. */
    lines(n?: number): string[] {
      return n ? lines.slice(-n) : lines.slice();
    },
    /** Calls f(line) for each line from now on; returns a function that stops it. */
    listen(f: (line?: string) => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    /** When it began, for share. */
    started,
    // Replaced immediately below by Object.assign so every reload gets the latest share().
    share: async () => ({ ok: false, reason: '' })
  };
}

// Keep the existing global FireLog from an earlier core.js load if there is one, so the log
// carries on without wrapping console twice. Named `fireLog` locally so it never shadows the
// outer global `FireLog` inside the bundled IIFE.
export const fireLog: FireLogApi = typeof FireLog !== 'undefined' ? FireLog : createFireLog();

// Put on again by each core.js the page loads: the log itself may be from an older one loaded first
// (see base-player.js loadOwnScript), whose share would send to an address anyone can read from.
Object.assign(fireLog, {
  /**
   * Uploads the log to this player's server (server/logs.js), which keeps it a week at a short
   * address to share. `about` lines go first (the player's version, the client, the screen).
   */
  async share(serverUrl: string, about?: string[]): Promise<FireLogShareResult> {
    // The most server/logs.js takes (MAX_BYTES), in UTF-8 bytes: 400 lines of other scripts' text
    // can be more than that, so the newest lines that fit are sent.
    const MAX_SHARE_BYTES = 300 * 1024;
    const logRef = typeof FireLog !== 'undefined' ? FireLog : fireLog;
    const lines = logRef.lines();
    // Names, ids and full links aren't sent unencrypted, except to this computer (as for reading
    // one: server/blacklist.js requireAdminLogin).
    const to = new URL(serverUrl);
    if (to.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(to.hostname)) {
      return { ok: false, reason: "The server isn't on https, so the log would be sent unencrypted." };
    }
    const head = [
      ...(about || []),
      ...(logRef.started ? [`Log started ${Math.round((Date.now() - logRef.started) / 1000)}s before it was shared.`] : []),
      ''
    ].join('\n');
    const bytes = (str: string): number => new TextEncoder().encode(str).length;
    let left = MAX_SHARE_BYTES - bytes(head);
    let from = lines.length;
    while (from > 0) {
      const size = bytes(lines[from - 1]) + 1; // and its newline
      if (size > left) break;
      left -= size;
      from--;
    }
    const body = [head, ...lines.slice(from)].join('\n');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      // Plain text, so the browser sends it straight away, without asking the server first. To
      // the address only servers that need the password for reading have: an older one (the
      // server rolled back while this page is open) refuses it, rather than keep it for anyone.
      const r = await fetch(`${serverUrl}/api/locked-logs`, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'text/plain' },
        credentials: 'omit',
        signal: controller.signal
      });
      const answer: { code?: unknown; error?: string } = await r.json().catch(() => ({}));
      if (!r.ok || !answer.code) return { ok: false, reason: answer.error || `The server answered ${r.status}.` };
      return { ok: true, code: String(answer.code), url: `${serverUrl}/log/${answer.code}` };
    } catch (e) {
      const err = e as { name?: string } | null;
      return {
        ok: false,
        reason: err && err.name === 'AbortError' ? "The server didn't answer in time." : "Couldn't reach the server."
      };
    } finally {
      clearTimeout(timer);
    }
  }
});
