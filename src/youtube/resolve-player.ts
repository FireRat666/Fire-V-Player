// YouTube visitor id fetching, InnerTube /youtubei/v1/player requests, bot-check detection,
// PO-token retry via yt-potoken.js, player response caching, and block-test diagnostics.

import type { YtTestBlockMessage } from './messages';
import type { PoTokenMinterClient } from './potoken-types';
import {
  BLOCK_TESTS,
  BLOCK_TEST_MS,
  CLIENT,
  CLIENT_ID,
  INDEX_BUDGET_MS,
  PLAYER_CACHE_MAX,
  PLAYER_CACHE_MS,
  POT_BUDGET_MS,
  POT_MIN_MS,
  POT_RESERVE_MS,
  VISITOR_AT_KEY,
  VISITOR_KEY,
  WEB_VERSION_KEY,
  errorText
} from './resolve-constants';
import type {
  YtBlockTestDef,
  YtClientConfig,
  YtPlayerBody,
  YtPlayerRequestOpts,
  YtPlayerResponse,
  YtResolveState
} from './resolve-types';

// Without a visitor id YouTube asks to sign in. One from a watch page, kept on this device.
// signal (testBlock only): to stop it.
export function fetchVisitor(state: YtResolveState, signal?: AbortSignal): Promise<string> {
  return fetch('/watch?v=jNQXAC9IVRw&bpctr=9999999999&has_verified=1', { credentials: 'omit', signal: signal })
    .then(function (r) { return r.text(); })
    .then(function (html) {
      var m = /"VISITOR_DATA"\s*:\s*"([^"]+)"/.exec(html) || /"visitorData"\s*:\s*"([^"]+)"/.exec(html);
      if (!m) throw new Error('No visitor id on the watch page.');
      state.visitor = m[1];
      state.visitorAt = Date.now();
      try {
        localStorage.setItem(VISITOR_KEY, state.visitor);
        localStorage.setItem(VISITOR_AT_KEY, String(state.visitorAt));
      } catch (e) {}
      var v = /"INNERTUBE_CLIENT_VERSION"\s*:\s*"(2\.\d{8}\.\d{2}\.\d{2})"/.exec(html);
      if (v) {
        state.webVersion = v[1];
        try { localStorage.setItem(WEB_VERSION_KEY, state.webVersion); } catch (e) {}
      }
      var sts = /"STS"\s*:\s*(\d{5})\b/.exec(html);
      if (sts) state.webSts = Number(sts[1]);
      state.log('A new visitor id from the watch page' + (v ? ' (web client ' + state.webVersion + ')' : '') + '.');
      return state.visitor;
    });
}

// opts (the PO-token try only): pot, a PO token to send; visitor, the visitor id it was made for
// (another lookup may have changed the kept one since); cookies, to send youtube.com's cookies
// too; signal, to stop it.
export function playerRequest(state: YtResolveState, id: string, opts?: YtPlayerRequestOpts): Promise<YtPlayerResponse> {
  var o = opts || {};
  var who = o.visitor || state.visitor;
  var body: YtPlayerBody = {
    videoId: id,
    context: { client: Object.assign({}, CLIENT, { visitorData: who }) },
    contentCheckOk: true,
    racyCheckOk: true
  };
  if (o.pot) body.serviceIntegrityDimensions = { poToken: o.pot };
  return fetch('/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    credentials: o.cookies ? 'include' : 'omit',
    signal: o.signal,
    headers: {
      'content-type': 'application/json',
      'x-youtube-client-name': CLIENT_ID,
      'x-youtube-client-version': CLIENT.clientVersion,
      'x-goog-visitor-id': who
    },
    body: JSON.stringify(body)
  }).then(function (r) {
    if (!r.ok) throw new Error('YouTube answered ' + r.status + '.');
    return r.json() as Promise<YtPlayerResponse>;
  });
}

// YouTube's bot check: "Sign in to confirm you're not a bot" (asked in English, hl: 'en').
export function isBotCheck(json: YtPlayerResponse | null | undefined): boolean {
  var ps = (json && json.playabilityStatus) || {};
  return ps.status !== 'OK' && /not a bot/i.test(String(ps.reason || ''));
}

// What YouTube said about a video it won't give, for the log: its status, reason and the
// smaller print under it (errorScreen's subreason), when there is one.
export function playabilityText(json: YtPlayerResponse | null | undefined): string {
  var ps = (json && json.playabilityStatus) || {};
  var r = ps.errorScreen && ps.errorScreen.playerErrorMessageRenderer;
  var sub = r && r.subreason;
  var subText = sub ? (sub.simpleText || (sub.runs || []).map(function (x) { return (x && x.text) || ''; }).join('')) : '';
  return (ps.status || 'no status') + (ps.reason ? ': ' + ps.reason : '') + (subText ? ' (' + subText + ')' : '');
}

// How old the visitor id in use is, as "5 h old" or "3 days old".
export function visitorAge(state: YtResolveState): string {
  if (!state.visitor) return 'none';
  if (!state.visitorAt) return 'kept from before its age was noted';
  var h = (Date.now() - state.visitorAt) / 3600000;
  return h < 1 ? Math.round(h * 60) + ' min old' : h < 48 ? Math.round(h) + ' h old' : Math.round(h / 24) + ' days old';
}

// Whether this browser is signed in to YouTube, by the name of a cookie its pages can read.
export function signedIn(): boolean {
  try { return /(?:^|;\s*)(?:__Secure-[13]P)?S?APISID=/.test(document.cookie); } catch (e) { return false; }
}

export function blockTest(state: YtResolveState, t: YtBlockTestDef, id: string, who: string): Promise<string> {
  var client: YtClientConfig = Object.assign(
    {},
    t.client || { clientName: t.web || '', clientVersion: state.webVersion, hl: 'en', gl: 'US' },
    { visitorData: who }
  );
  var body: YtPlayerBody = { videoId: id, context: { client: client }, contentCheckOk: true, racyCheckOk: true };
  if (t.embed) body.context.thirdParty = { embedUrl: 'https://www.youtube.com/' };
  if (t.web && state.webSts) {
    body.playbackContext = { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', signatureTimestamp: state.webSts } };
  }
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, BLOCK_TEST_MS);
  return fetch('/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit',
    signal: controller.signal,
    headers: {
      'content-type': 'application/json',
      'x-youtube-client-name': t.id,
      'x-youtube-client-version': client.clientVersion,
      'x-goog-visitor-id': who
    },
    body: JSON.stringify(body)
  }).then(function (r) {
    if (!r.ok) throw new Error('YouTube answered ' + r.status);
    return r.json() as Promise<YtPlayerResponse>;
  }).then(function (json) {
    // What it gave to play: streams with a plain address, ones whose address is scrambled, HLS.
    var sd = (json && json.streamingData) || {};
    var all = (sd.adaptiveFormats || []).concat(sd.formats || []);
    var plain = all.filter(function (f) { return !!(f && f.url); }).length;
    var scrambled = all.filter(function (f) { return !!(f && !f.url && (f.signatureCipher || f.cipher)); }).length;
    return playabilityText(json) + (all.length || sd.hlsManifestUrl
      ? ', ' + all.length + ' streams (' + plain + ' with an address, ' + scrambled + ' scrambled), HLS ' + (sd.hlsManifestUrl ? 'yes' : 'no')
      : ', no streams');
  }).catch(function (e: unknown) {
    return 'failed (' + (controller.signal.aborted ? 'no answer in ' + BLOCK_TEST_MS / 1000 + ' s' : errorText(e)) + ')';
  }).finally(function () { clearTimeout(timer); });
}

export function testBlock(state: YtResolveState, req: YtTestBlockMessage): void {
  var id = String(req.id || '');
  var done = function (): void { state.send({ type: 'block-tested' }); };
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { done(); return; }
  // The watch page has the signature timestamp, and a visitor id made with this user agent.
  // Without an answer in time, the asks go with the visitor id already kept.
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, BLOCK_TEST_MS);
  fetchVisitor(state, controller.signal).catch(function (e: unknown) {
    state.log('Block test: no watch page (' + (controller.signal.aborted ? 'no answer in ' + BLOCK_TEST_MS / 1000 + ' s' : errorText(e)) + ').');
  }).then(function () {
    clearTimeout(timer);
    var who = state.visitor;
    state.log('Block test: ' + id + ', signed in to YouTube here: ' + (signedIn() ? 'yes' : 'no') + ' (asked signed out), signature timestamp ' + (state.webSts || 'none')
      + ', client hints ' + (navigator.userAgentData ? 'yes' : 'no') + ', user agent ' + navigator.userAgent);
    return BLOCK_TESTS.reduce(function (before, t) {
      return before.then(function () { return blockTest(state, t, id, who); }).then(function (said) {
        state.log('Block test: ' + t.name + ': ' + said + '.');
      });
    }, Promise.resolve());
  }).then(done, function (e: unknown) {
    state.log('Block test: stopped (' + errorText(e) + ').');
    done();
  });
}

export function loadScript(src: string): Promise<void> {
  return new Promise<void>(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () { resolve(); };
    s.onerror = function () { s.remove(); reject(new Error("Couldn't load " + src.replace(/\?.*/, '') + '.')); };
    (document.head || document.documentElement).appendChild(s);
  });
}

// yt-potoken.js, from beside this script, made once.
export function poTokens(state: YtResolveState): Promise<PoTokenMinterClient> {
  if (state.potTokens) return state.potTokens;
  var src = state.selfSrc.replace(/yt-resolve\.js(?=\?|$)/, 'yt-potoken.js');
  if (!src || src === state.selfSrc) return Promise.reject(new Error('No address for yt-potoken.js.'));
  state.potTokens = (window.FvpPoTokens ? Promise.resolve() : loadScript(src)).then(function () {
    if (!window.FvpPoTokens) throw new Error('yt-potoken.js has no FvpPoTokens.');
    return window.FvpPoTokens.create({
      fetch: function (u, i) { return fetch(u, i); },
      loadScript: loadScript,
      global: window,
      clientVersion: state.webVersion
    });
  });
  state.potTokens.catch(function () { state.potTokens = null; });
  return state.potTokens;
}

// After YouTube's bot check: asked once more with a PO token from YouTube's own BotGuard
// (yt-potoken.js) and youtube.com's cookies. Not known to get past it, so
// it's a try within a time limit (see POT_BUDGET_MS) that can only give the first answer back.
// Any error, a timeout or no help turns it off for the visit.
export function potRetry(state: YtResolveState, id: string, json: YtPlayerResponse, began: number): Promise<YtPlayerResponse> {
  var deadline = Math.min(Date.now() + POT_BUDGET_MS, began + INDEX_BUDGET_MS - POT_RESERVE_MS);
  if (deadline - Date.now() < POT_MIN_MS) {
    state.potNote(id, 'no time left to try one');
    return Promise.resolve(json);
  }
  var t0 = Date.now();
  state.log('PO token: trying, with ' + (deadline - t0) + ' ms for it.');
  var controller = new AbortController();
  var timer: ReturnType<typeof setTimeout>;
  // The token is bound to this visitor id, so the request goes with the same one.
  var who = state.visitor;
  var tried = poTokens(state).then(function (pt) { return pt.token(id, who, deadline); }).then(function (pot) {
    return playerRequest(state, id, { pot: pot, visitor: who, cookies: true, signal: controller.signal });
  });
  var late = new Promise<YtPlayerResponse>(function (_, reject) {
    timer = setTimeout(function () { controller.abort(); reject(new Error('it took too long')); }, deadline - Date.now());
  });
  return Promise.race([tried, late]).then(function (again) {
    var ps = (again && again.playabilityStatus) || {};
    var ok = ps.status === 'OK';
    state.potNote(id, (ok ? 'got past the bot check' : "tried, didn't help (" + (ps.reason || ps.status || 'no answer') + ')') + ' in ' + (Date.now() - t0) + ' ms');
    if (!ok) state.potOff = true;
    return ok ? again : json;
  }, function (e: unknown) {
    state.potOff = true;
    state.potNote(id, 'tried, failed (' + errorText(e) + ') in ' + (Date.now() - t0) + ' ms, so not tried again this visit');
    return json;
  }).finally(function () { clearTimeout(timer); });
}

// Keeps a player answer: expired ones go, then the oldest past PLAYER_CACHE_MAX.
export function keepPlayer(state: YtResolveState, id: string, json: YtPlayerResponse): void {
  var now = Date.now();
  Object.keys(state.playerCache).forEach(function (k) {
    if (now - state.playerCache[k].at >= PLAYER_CACHE_MS) delete state.playerCache[k];
  });
  delete state.playerCache[id];
  state.playerCache[id] = { at: now, json: json };
  var keys = Object.keys(state.playerCache);
  keys.sort(function (a, b) { return state.playerCache[a].at - state.playerCache[b].at; });
  while (keys.length > PLAYER_CACHE_MAX) {
    var oldest = keys.shift();
    if (oldest !== undefined) delete state.playerCache[oldest];
  }
}

// The player's answer for a video. LOGIN_REQUIRED once means a stale visitor id: one more try
// with a fresh one, and no more. Still the bot check after that: the PO-token try (potRetry),
// where `pot` allows it. `began`: when the lookup started.
export function player(state: YtResolveState, id: string, pot: boolean, began: number): Promise<YtPlayerResponse> {
  var cached = state.playerCache[id];
  if (cached && Date.now() - cached.at < PLAYER_CACHE_MS) return Promise.resolve(cached.json);
  var epoch = state.playerEpoch[id] || 0;
  return playerRequest(state, id).then(function (json) {
    var status = json && json.playabilityStatus && json.playabilityStatus.status;
    if (status !== 'LOGIN_REQUIRED') return json;
    state.log(id + ': YouTube asked to sign in (' + playabilityText(json) + '), so a new visitor id is had and it is asked again.');
    return fetchVisitor(state).then(function () { return playerRequest(state, id); }, function () { return json; });
  }).then(function (json) {
    if (!isBotCheck(json)) return json;
    state.log(id + ': bot check (' + playabilityText(json) + '), visitor id ' + visitorAge(state) + ', web client ' + state.webVersion + '.');
    if (pot && !state.potOff) return potRetry(state, id, json, began);
    state.potNote(id, pot ? "not tried, as it didn't help earlier this visit" : 'off (the youtube-po-token setting)');
    return json;
  }).then(function (json) {
    var status = json && json.playabilityStatus && json.playabilityStatus.status;
    if (status === 'OK' && (state.playerEpoch[id] || 0) === epoch) keepPlayer(state, id, json);
    return json;
  });
}
