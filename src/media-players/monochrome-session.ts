// Monochrome's playback session: its CDN answers 401 until a Cloudflare Turnstile challenge has been
// solved and traded for a session token, which is sent as ?s=<session>.
// (This bundle avoids ?. and ?? on purpose; see test/media-players-build.test.js.)

const TURNSTILE_SITE_KEY = '0x4AAAAAAGmew3RJQYpSCpQZ';
const SESSION_ENDPOINT = 'https://apiv2.monochrome.st/session';
const STORAGE_KEY = 'playback-session';
const RENEW_MARGIN_SECS = 30 * 60;
const SOLVE_TIMEOUT_MS = 45000;
const RETRY_AFTER_FAILURE_MS = 30000;
const PROTECTED_HOSTS = ['apiv2', 'apiv2n2', 'search-api', 'tracks', 'senl'].map(h => h + '.monochrome.st');
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface Session { session: string; expires: number }
interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}

let pending: Promise<string> | null = null;
let lastFailure = 0;

const nowSecs = (): number => Math.floor(Date.now() / 1000);

function load(): Session | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return v && typeof v.session === 'string' && typeof v.expires === 'number' ? v : null;
  } catch (_e) {
    return null;
  }
}

function save(s: Session): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch (_e) { /* storage unavailable: the session lasts this page */ }
}

/** Forgets the stored session (the CDN rejected it). */
export function clearPlaybackSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (_e) { /* nothing stored */ }
}

function needsFramedChallenge(): boolean {
  return !/^https?:$/.test(location.protocol) || location.hostname === 'tauri.localhost';
}

function loadTurnstile(): Promise<TurnstileApi> {
  const win = window as unknown as { turnstile?: TurnstileApi };
  if (win.turnstile) return Promise.resolve(win.turnstile);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.onload = () => (win.turnstile ? resolve(win.turnstile) : reject(new Error('Turnstile unavailable')));
    script.onerror = () => reject(new Error('Turnstile failed to load'));
    document.head.appendChild(script);
  });
}

function solveDirect(): Promise<string> {
  return loadTurnstile().then(turnstile => new Promise<string>((resolve, reject) => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483647';
    document.body.appendChild(box);
    let widgetId = '';
    const done = (): void => {
      clearTimeout(timer);
      try {
        if (widgetId) turnstile.remove(widgetId);
      } catch (_e) { /* already gone */ }
      box.remove();
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error('Timed out waiting for the Monochrome check'));
    }, SOLVE_TIMEOUT_MS);
    widgetId = turnstile.render(box, {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: 'interaction-only',
      callback: (token: string) => {
        done();
        resolve(token);
      },
      'error-callback': () => {
        done();
        reject(new Error('The Monochrome check failed'));
      }
    });
  }));
}

function solveFramed(): Promise<string> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.src = 'https://monochrome.st/challenge';
    frame.style.cssText = 'position:fixed;left:50%;top:50%;width:320px;height:120px;border:0;transform:translate(-50%,-50%);z-index:2147483647';
    const finish = (): void => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      frame.remove();
    };
    const onMessage = (ev: MessageEvent): void => {
      const d = ev.data;
      if (ev.source !== frame.contentWindow || !d || d.source !== 'monochrome-challenge') return;
      if (d.type === 'token' && typeof d.token === 'string') {
        finish();
        resolve(d.token);
      }
    };
    const timer = setTimeout(() => {
      finish();
      reject(new Error('Timed out waiting for the Monochrome check'));
    }, SOLVE_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    document.body.appendChild(frame);
  });
}

function trade(token: string): Promise<string> {
  return fetch(SESSION_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  })
    .then(res => {
      if (!res.ok) throw new Error('Monochrome refused the check (' + res.status + ')');
      return res.json();
    })
    .then((body: Session) => {
      if (!body || typeof body.session !== 'string' || typeof body.expires !== 'number') {
        throw new Error('Monochrome gave no session');
      }
      save({ session: body.session, expires: body.expires });
      return body.session;
    });
}

/** A valid session token, solving Monochrome's challenge (once at a time) when there isn't one. */
export function ensurePlaybackSession(): Promise<string> {
  const current = load();
  if (current && current.expires - nowSecs() > RENEW_MARGIN_SECS) return Promise.resolve(current.session);
  if (pending) return pending;
  if (Date.now() - lastFailure < RETRY_AFTER_FAILURE_MS) {
    return Promise.reject(new Error("Couldn't pass Monochrome's check. Try again in a moment."));
  }
  pending = (needsFramedChallenge() ? solveFramed() : solveDirect())
    .then(trade)
    .catch((err: Error) => {
      lastFailure = Date.now();
      throw err;
    })
    .then(
      session => {
        pending = null;
        return session;
      },
      err => {
        pending = null;
        throw err;
      }
    );
  return pending;
}

/** Adds the session to a Monochrome CDN address. */
export function withPlaybackSession(url: string, session: string): string {
  try {
    const u = new URL(url);
    if (PROTECTED_HOSTS.indexOf(u.hostname) < 0) return url;
    u.searchParams.set('s', session);
    return u.toString();
  } catch (_e) {
    return url;
  }
}

/** Whether the CDN rejects this address's session (a 401). */
export function isPlaybackSessionRejected(url: string): Promise<boolean> {
  return fetch(url, { headers: { Range: 'bytes=0-0' } }).then(res => res.status === 401, () => false);
}
