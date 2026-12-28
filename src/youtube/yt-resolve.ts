// Entry point for public/yt-resolve.js: runs inside a hidden youtube.com browser,
// finds H.264/AAC streams, reads sidx fragment indexes, packs the server /yt-hls/ parameter,
// fetches captions, handles bot-check PO-token retries and block diagnostics.

import type { YouTubeCaptionCue } from '../shared';
import type {
  YtCaptionsForMessage,
  YtFailureExtra,
  YtResolveFailureMessage,
  YtResolveInMessage,
  YtResolveOutMessage,
  YtResolveRequestMessage
} from './messages';
import {
  captionTrackId,
  captionTrackList,
  captionTracks,
  captionsFor
} from './resolve-captions';
import {
  CAPTIONS_GRACE_MS,
  DEFAULT_WEB_VERSION,
  INDEX_BUDGET_MS,
  INDEX_MIN_MS,
  VISITOR_AT_KEY,
  VISITOR_KEY,
  WEB_VERSION_KEY,
  errorText
} from './resolve-constants';
import {
  fetchVisitor,
  isBotCheck,
  playabilityText,
  player,
  testBlock,
  visitorAge
} from './resolve-player';
import { firstAudio, firstVideo } from './resolve-sidx';
import { audioChoice, ipFamily, labelOf, packToFit, track, videoChoices } from './resolve-streams';
import type { PackedStreamSpec, ResolvedStreamIndex, YtResolveState } from './resolve-types';

interface BsMessageEventLike {
  detail?: { message?: string };
}

function startYtResolve(): void {
  if (window.__fvpYtResolve) return;
  window.__fvpYtResolve = true;

  // window.O appears a little after the page loads: keep trying for a while.
  function send(msg: YtResolveOutMessage): void {
    msg.from = 'yt-resolve';
    var json = JSON.stringify(msg);
    var tries = 0;
    (function attempt() {
      if (window.O && typeof window.O.sendMessage === 'function') {
        try { window.O.sendMessage('app', json); } catch (e) { try { console.log('[yt-resolve] Could not send: ' + e); } catch (err) {} }
        return;
      }
      if (++tries < 400) setTimeout(attempt, 50);
    })();
  }

  // Each line goes to the world too (as a 'log' message), so the player's own log, which is what
  // Share Log sends, has what happened on this page: its console isn't in it.
  function log(msg: string): void {
    try { console.log('[yt-resolve] ' + msg); } catch (e) {}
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

  // This script's own address, for yt-potoken.js beside it (loaded only when it's needed).
  var cs = document.currentScript;
  var selfSrc = (cs && 'src' in cs && cs.src) || '';

  var state: YtResolveState = {
    playerCache: {},
    playerEpoch: {},
    captionCache: {},
    visitor: '',
    visitorAt: 0,
    selfSrc: selfSrc,
    webVersion: DEFAULT_WEB_VERSION,
    webSts: 0,
    potOff: false,
    potTokens: null,
    potWhy: {},
    send: send,
    log: log,
    potNote: function (id: string, text: string): void {
      state.potWhy[id] = text;
      log('PO token: ' + text);
    }
  };

  function fail(n: number, reason: string, extra?: YtFailureExtra): void {
    var msg: YtResolveFailureMessage = { type: 'result', n: n, ok: false, reason: reason };
    if (extra) {
      if (extra.unplayable !== undefined) msg.unplayable = extra.unplayable;
      if (extra.live !== undefined) msg.live = extra.live;
      if (extra.shorts !== undefined) msg.shorts = extra.shorts;
      if (extra.botCheck !== undefined) msg.botCheck = extra.botCheck;
      if (extra.pot !== undefined) msg.pot = extra.pot;
    }
    send(msg);
  }

  function resolve(req: YtResolveRequestMessage): void {
    var n = req.n;
    var id = String(req.id || '');
    var maxHeight = Number(req.maxHeight) || 1080;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { fail(n, 'Not a YouTube video id.'); return; }
    // Reload Screen: YouTube is asked again, as the kept addresses may be what didn't play.
    if (req.fresh) {
      delete state.playerCache[id];
      state.playerEpoch[id] = (state.playerEpoch[id] || 0) + 1;
    }
    var began = Date.now();
    player(state, id, req.pot !== false, began).then(function (json) {
      var ps = (json && json.playabilityStatus) || {};
      if (ps.status !== 'OK') {
        if (!isBotCheck(json)) log(id + ": YouTube won't give it: " + playabilityText(json) + '.');
        var extra: YtFailureExtra = { unplayable: true };
        if (isBotCheck(json)) { extra.botCheck = true; extra.pot = state.potWhy[id] || ''; }
        fail(n, ps.reason || ps.status || "YouTube didn't say why.", extra);
        return;
      }
      var details = json.videoDetails || {};
      if (details.isLive || details.isUpcoming) { fail(n, 'Live streams play in the browser.', { live: true }); return; }
      var formats = (json.streamingData && json.streamingData.adaptiveFormats) || [];
      var choices = videoChoices(formats, maxHeight);
      var v = choices[0];
      var sound = audioChoice(formats, String(req.audio || ''));
      var a = sound.a;
      var capsWant = String(req.caps || '');
      if (!v || !a) {
        var tall = formats.some(function (f) { return /^video\//.test(f.mimeType || '') && Number(f.width) < Number(f.height); });
        fail(n, tall ? "It's a vertical video (a Short)." : 'YouTube gave no H.264 and AAC streams for it.', { shorts: tall });
        return;
      }
      var capsEntry = captionsFor(state, id, json, capsWant);
      var capPick = capsEntry.pick;
      // Captions are asked for alongside, but the video doesn't wait for them: once the streams
      // are ready they get CAPTIONS_GRACE_MS more, and it plays without them after that.
      // capsLate: they didn't come in time (there may be some), so the world asks again later.
      var caps = capsEntry.p.then(function (cues): { cues: YouTubeCaptionCue[]; late: boolean } {
        return { cues: cues || [], late: cues === null };
      });
      var deadline = began + INDEX_BUDGET_MS;
      // Too little time left to read the indexes before the world stops waiting: given up now.
      if (deadline - Date.now() < INDEX_MIN_MS) throw new Error('YouTube took too long to answer.');
      return Promise.all([firstVideo(choices, deadline, log), firstAudio(sound.alts, deadline, log)]).then(function (idx): Promise<[ResolvedStreamIndex, ResolvedStreamIndex, YouTubeCaptionCue[], boolean]> {
        var late = new Promise<{ cues: YouTubeCaptionCue[]; late: boolean }>(function (r) {
          setTimeout(function () { r({ cues: [], late: true }); }, CAPTIONS_GRACE_MS);
        });
        return Promise.race([caps, late]).then(function (c): [ResolvedStreamIndex, ResolvedStreamIndex, YouTubeCaptionCue[], boolean] {
          return [idx[0], idx[1], c.cues, !!c.late];
        });
      }).then(function (idx) {
        v = idx[0].f;
        a = idx[1].f;
        var spec: PackedStreamSpec = {
          v: track(v, idx[0].sidx, true),
          a: track(a, idx[1].sidx, false),
          durMs: Number(v.approxDurationMs) || Number(a.approxDurationMs) || 0
        };
        return packToFit(spec, log).then(function (m) {
          send({
            type: 'result',
            n: n,
            ok: true,
            m: m,
            title: details.title || '',
            height: labelOf(v),
            durMs: spec.durMs,
            cues: idx[2],
            capsLate: idx[3],
            ipv: ipFamily(v.url),
            audioTracks: sound.tracks,
            audio: sound.idOf(a),
            audioFallback: sound.idOf(a) !== sound.id,
            captionTracks: captionTracks(json),
            caption: captionTrackId(capPick)
          });
          // Captions that come after the video started are sent on their own, for its screen.
          if (idx[3]) caps.then(function (c) { if (!c.late) send({ type: 'captions', n: n, id: id, cues: c.cues }); });
        });
      });
    }).catch(function (e: unknown) {
      log(id + ': the lookup failed: ' + errorText(e) + ' (after ' + (Date.now() - began) + ' ms).');
      fail(n, errorText(e));
    });
  }

  // Just a video's captions, in the language the viewer chose (`caps`, a track's vssId): the
  // player's answer is usually still kept from its lookup.
  function captionsOnly(req: YtCaptionsForMessage): void {
    var n = req.n;
    var id = String(req.id || '');
    var want = String(req.caps || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { fail(n, 'Not a YouTube video id.'); return; }
    // A bot check is met with a PO token as for a lookup (unless that's been given up for the
    // visit), which may still not get the captions.
    player(state, id, req.pot !== false, Date.now()).then(function (json) {
      var ps = (json && json.playabilityStatus) || {};
      if (ps.status !== 'OK') { fail(n, ps.reason || ps.status || "YouTube didn't say why."); return; }
      // A track no longer there isn't swapped for another (a full lookup picks one; this doesn't),
      // and nothing is fetched or kept for it.
      if (want && !captionTrackList(json).some(function (t) { return captionTrackId(t) === want; })) {
        fail(n, "The video doesn't have those captions now.");
        return;
      }
      var entry = captionsFor(state, id, json, want);
      // A track whose address isn't YouTube's captions one can't be had (captions() gives none for it).
      if (entry.pick && !/^(https:\/\/www\.youtube\.com)?\/api\/timedtext\?/.test(String((entry.pick && entry.pick.baseUrl) || ''))) {
        fail(n, "Those captions can't be had.");
        return;
      }
      return entry.p.then(function (cues) {
        if (cues === null) { fail(n, "The captions didn't come."); return; }
        send({ type: 'result', n: n, ok: true, cues: cues, caption: captionTrackId(entry.pick) });
      });
    }).catch(function (e: unknown) {
      fail(n, errorText(e));
    });
  }

  window.addEventListener('bsmessage', function (e: Event) {
    var msg: YtResolveInMessage | null;
    try {
      var detail = (e as BsMessageEventLike).detail;
      if (!detail || typeof detail.message !== 'string') return;
      msg = JSON.parse(detail.message) as YtResolveInMessage | null;
    } catch (err) { return; }
    if (msg && msg.type === 'resolve') resolve(msg);
    else if (msg && msg.type === 'captions-for') captionsOnly(msg);
    else if (msg && msg.type === 'test-block') testBlock(state, msg);
  });

  try { state.visitor = localStorage.getItem(VISITOR_KEY) || ''; } catch (e) {}
  try { state.webVersion = localStorage.getItem(WEB_VERSION_KEY) || state.webVersion; } catch (e) {}
  try { state.visitorAt = Number(localStorage.getItem(VISITOR_AT_KEY)) || 0; } catch (e) {}
  log('Started: ' + (state.visitor ? 'a visitor id kept on this device, ' + visitorAge(state) : 'no visitor id kept, so one is had') + ', web client ' + state.webVersion + '.');
  (state.visitor ? Promise.resolve(state.visitor) : fetchVisitor(state))
    .catch(function (e: unknown) { log('No visitor id: ' + errorText(e)); })
    .then(function () {
      send({ type: 'ready' });
      // The world asks again when a lookup went unanswered: still here, it says so again.
      window.__fvpYtHello = function () { send({ type: 'ready' }); };
    });
}

startYtResolve();
