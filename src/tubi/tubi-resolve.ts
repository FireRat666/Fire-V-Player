// Entry point for public/tubi-resolve.js: runs inside a hidden tubitv.com browser,
// handles search, stream, and series lookup messages from tubi-native.js.

import type { TubiResolveInMessage, TubiResolveOutMessage } from './messages';
import { clean, errorText } from './resolve-constants';
import { createSeriesLookup, lookupStream } from './resolve-pages';
import { createSearcher } from './resolve-search';

interface BsDetailEvent {
  detail?: unknown;
}

function startTubiResolve(): void {
  if (window.__fvpTubiResolve) return;
  window.__fvpTubiResolve = true;

  function send(msg: TubiResolveOutMessage): void {
    msg.from = 'tubi-resolve';
    var json = JSON.stringify(msg);
    var tries = 0;
    (function attempt() {
      if (window.O && typeof window.O.sendMessage === 'function') {
        try { window.O.sendMessage('app', json); } catch (e) { try { console.log('[tubi-resolve] Could not send: ' + e); } catch (err) {} }
        return;
      }
      if (++tries < 400) setTimeout(attempt, 50);
    })();
  }

  // Each line goes to the world too (as a 'log' message), so the player's own log, which is what
  // Share Log sends, has what happened on this page: its console isn't in it.
  function log(msg: string): void {
    try { console.log('[tubi-resolve] ' + msg); } catch (e) {}
    send({ type: 'log', text: String(msg).slice(0, 500) });
  }

  // Errors on this page (a script that broke, a promise nobody caught), for the player's log: the
  // first 20 of a visit, so a script that keeps failing doesn't fill it.
  var pageErrors = 0;
  window.addEventListener('error', function (e: ErrorEvent) {
    if (++pageErrors > 20) return;
    log('Page error: ' + ((e && e.message) || 'unknown') + (e && e.filename ? ' (' + String(e.filename).replace(/\?.*/, '') + ':' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e: PromiseRejectionEvent) {
    if (++pageErrors > 20) return;
    var r: unknown = e && e.reason;
    log('Unhandled: ' + errorText(r));
  });

  var search = createSearcher(send);
  var series = createSeriesLookup(send);

  window.addEventListener('bsmessage', function (e: Event) {
    // The action's text comes as e.detail.message (as yt-resolve.js reads it).
    var raw: unknown = e && (e as BsDetailEvent).detail;
    if (raw && typeof raw === 'object' && 'message' in raw) raw = (raw as { message?: unknown }).message;
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (err) { return; } }
    if (!raw || typeof raw !== 'object' || typeof (raw as { n?: unknown }).n !== 'number') return;
    var msg = raw as Partial<TubiResolveInMessage> & { n: number; term?: unknown; kind?: unknown; id?: unknown; season?: unknown };
    if (msg.type === 'search' && typeof msg.term === 'string') search(msg.n, clean(msg.term, 100));
    else if (msg.type === 'stream' && /^\d{1,12}$/.test(String(msg.id))) lookupStream(send, msg.n, msg.kind === 'episode' ? 'episode' : 'movie', String(msg.id));
    else if (msg.type === 'series' && /^\d{1,12}$/.test(String(msg.id))) series(msg.n, String(msg.id), /^\d{1,3}$/.test(String(msg.season)) ? Number(msg.season) : null);
  });

  send({ type: 'ready' });
  log('Ready.');
}

startTubiResolve();
