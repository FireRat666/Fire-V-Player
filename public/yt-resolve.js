/**
 * @fileoverview Finds a YouTube video's streams for the world's own video player. It runs on
 * youtube.com itself (https://www.youtube.com/robots.txt), in a tiny hidden BS Browser that
 * youtube-native.js keeps in the world, so YouTube's player API answers it with no CORS wall, and
 * the stream addresses it gives are tied to this viewer's own address, so they play for them.
 *
 * For each video it picks the video-only H.264 fragmented MP4 stream (as sharp as asked, and never
 * taller than wide) and the AAC sound, reads each one's fragment index (its sidx box), and packs
 * that into one parameter for the server's /yt-hls/ playlists (server/youtube/hls.js).
 *
 * A video YouTube has dubbed has a sound for each language: the original plays unless the viewer
 * chose another (`audio`, see audioChoice), and the result lists them all, as it lists the
 * captions' languages, for the viewer's playlist panel.
 *
 * Messages in (BS Browser "postmessage" actions, as bsmessage events):
 *   { type: 'resolve', n, id, maxHeight, fresh, pot, audio, caps }   pot: false turns the PO-token try off (see potRetry);
 *                                                                    audio, caps: the sound's and the captions' track
 *                                                                    the viewer chose ('' or none: the original sound,
 *                                                                    and the captions pickCaption chooses)
 *   { type: 'captions-for', n, id, caps }                            just the captions, in another language
 *   { type: 'test-block', id }                                       which ways of asking YouTube refuses (see testBlock)
 * Messages out (window.O.sendMessage), all with from: 'yt-resolve':
 *   { type: 'ready' }                                                once, when it can take requests
 *   { type: 'result', n, ok: true, m, title, height, durMs, cues, capsLate, audioTracks, audio, captionTracks, caption }
 *                                                                    cues: its captions, [startMs, durMs, text] each;
 *                                                                    capsLate: they didn't come in time;
 *                                                                    audioTracks: [{ id, name, original }] when there are
 *                                                                    two or more, and audio the one playing;
 *                                                                    captionTracks: [{ id, name }], and caption the one shown
 *   { type: 'result', n, ok: false, reason, unplayable, live }
 *   { type: 'result', n, ok: true, cues, caption }                   for captions-for
 *   { type: 'captions', n, id, cues }    captions that came after a result with capsLate
 *   { type: 'block-tested' }             test-block is done (what it found is in the log)
 *   { type: 'log', text }                a line of this page's log, for the player's own log
 */
(function () {
  if (window.__fvpYtResolve) return;
  window.__fvpYtResolve = true;
  // Errors on this page (a script that broke, a promise nobody caught), for the player's log: the
  // first 20 of a visit, so a script that keeps failing doesn't fill it.
  var pageErrors = 0;
  window.addEventListener('error', function (e) {
    if (++pageErrors > 20) return;
    log('Page error: ' + ((e && e.message) || 'unknown') + (e && e.filename ? ' (' + String(e.filename).replace(/\?.*/, '') + ':' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    if (++pageErrors > 20) return;
    var r = e && e.reason;
    log('Unhandled: ' + ((r && r.message) || String(r)));
  });

  // VISIONOS gives plain stream addresses: no signature cipher, no n-parameter puzzle. IOS and
  // WEB answered with SABR only (no addresses), and TVHTML5 hit the bot check.
  var CLIENT = { clientName: 'VISIONOS', clientVersion: '1.02', deviceMake: 'Apple', deviceModel: 'RealityDevice17,1', osName: 'visionOS', osVersion: '26.5.23O471', hl: 'en', gl: 'US' };
  var CLIENT_ID = '101';
  var VISITOR_KEY = 'fvpYtVisitor';
  // When the kept visitor id was had (for the log: an old one may be what YouTube distrusts).
  var VISITOR_AT_KEY = 'fvpYtVisitorAt';
  var QUALITIES = [1080, 720, 480, 360, 240];
  // The longest packed parameter the server takes (server/youtube/hls.js), as it goes in an address.
  var MAX_PARAM = 14000;
  // And the server's other limits: the unpacked JSON's length, and each stream's fragments.
  var MAX_UNPACKED = 200000, MAX_REFS = 6000;
  // And each stream's playlist size, counted as the server's checkTrack does: per fragment, its
  // address and LINES_PER_REF more.
  var MAX_PLAYLIST = 16 * 1024 * 1024, LINES_PER_REF = 80;
  function playlistFits(t) { return t.refs.length * (new TextEncoder().encode(String(t.u)).length + LINES_PER_REF) <= MAX_PLAYLIST; }
  // A long video's fragments are joined into longer segments until it fits: each n in a row as one
  // (a segment may hold several fragments). Longer segments make seeking a little slower.
  var JOINS = [1, 2, 3, 4, 6, 8];
  // Player answers kept for a few minutes, so a lower quality asked for after a stall is quick.
  var PLAYER_CACHE_MS = 5 * 60 * 1000, PLAYER_CACHE_MAX = 10;
  var playerCache = {};
  // Each video's Reload Screen count: an answer asked for before the latest one isn't kept, so it
  // can't put back the addresses that reload threw away.
  var playerEpoch = {};
  var visitor = '', visitorAt = 0;
  // This script's own address, for yt-potoken.js beside it (loaded only when it's needed).
  var SELF_SRC = (document.currentScript && document.currentScript.src) || '';
  // The WEB client version, for YouTube's BotGuard challenge (yt-potoken.js): from the watch page
  // when fetchVisitor reads one, kept on this device.
  var WEB_VERSION_KEY = 'fvpYtWebVersion';
  var webVersion = '2.20261209.09.00';
  // The signature timestamp of YouTube's current player, from the watch page too: its web clients
  // send it with each ask (testBlock). 0: not had yet.
  var webSts = 0;
  // The PO-token try after YouTube's bot check (see potRetry): its time, at most POT_BUDGET_MS, and
  // never into the last POT_RESERVE_MS of INDEX_BUDGET_MS, which the stream indexes need; it isn't
  // started with under POT_MIN_MS. Once it fails or doesn't help, it's off for the visit.
  var POT_BUDGET_MS = 4000, POT_RESERVE_MS = 5000, POT_MIN_MS = 1500;
  var potOff = false, potTokens = null;
  // What the PO-token try did for each video that met the bot check, sent with its failure so the
  // player's own log shows it (this page's console isn't in it).
  var potWhy = {};

  // Each line goes to the world too (as a 'log' message), so the player's own log, which is what
  // Share Log sends, has what happened on this page: its console isn't in it.
  function log(msg) {
    try { console.log('[yt-resolve] ' + msg); } catch (e) {}
    send({ type: 'log', text: String(msg).slice(0, 500) });
  }
  function potNote(id, text) { potWhy[id] = text; log('PO token: ' + text); }

  // window.O appears a little after the page loads: keep trying for a while.
  function send(msg) {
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

  // Without a visitor id YouTube asks to sign in. One from a watch page, kept on this device.
  // signal (testBlock only): to stop it.
  function fetchVisitor(signal) {
    return fetch('/watch?v=jNQXAC9IVRw&bpctr=9999999999&has_verified=1', { credentials: 'omit', signal: signal })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var m = /"VISITOR_DATA"\s*:\s*"([^"]+)"/.exec(html) || /"visitorData"\s*:\s*"([^"]+)"/.exec(html);
        if (!m) throw new Error('No visitor id on the watch page.');
        visitor = m[1];
        visitorAt = Date.now();
        try { localStorage.setItem(VISITOR_KEY, visitor); localStorage.setItem(VISITOR_AT_KEY, String(visitorAt)); } catch (e) {}
        var v = /"INNERTUBE_CLIENT_VERSION"\s*:\s*"(2\.\d{8}\.\d{2}\.\d{2})"/.exec(html);
        if (v) { webVersion = v[1]; try { localStorage.setItem(WEB_VERSION_KEY, webVersion); } catch (e) {} }
        var sts = /"STS"\s*:\s*(\d{5})\b/.exec(html);
        if (sts) webSts = Number(sts[1]);
        log('A new visitor id from the watch page' + (v ? ' (web client ' + webVersion + ')' : '') + '.');
        return visitor;
      });
  }

  // opts (the PO-token try only): pot, a PO token to send; visitor, the visitor id it was made for
  // (another lookup may have changed the kept one since); cookies, to send youtube.com's cookies
  // too; signal, to stop it.
  function playerRequest(id, opts) {
    opts = opts || {};
    var who = opts.visitor || visitor;
    var body = { videoId: id, context: { client: Object.assign({}, CLIENT, { visitorData: who }) }, contentCheckOk: true, racyCheckOk: true };
    if (opts.pot) body.serviceIntegrityDimensions = { poToken: opts.pot };
    return fetch('/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      credentials: opts.cookies ? 'include' : 'omit',
      signal: opts.signal,
      headers: { 'content-type': 'application/json', 'x-youtube-client-name': CLIENT_ID, 'x-youtube-client-version': CLIENT.clientVersion, 'x-goog-visitor-id': who },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error('YouTube answered ' + r.status + '.');
      return r.json();
    });
  }

  // YouTube's bot check: "Sign in to confirm you're not a bot" (asked in English, hl: 'en').
  function isBotCheck(json) {
    var ps = (json && json.playabilityStatus) || {};
    return ps.status !== 'OK' && /not a bot/i.test(String(ps.reason || ''));
  }

  // What YouTube said about a video it won't give, for the log: its status, reason and the
  // smaller print under it (errorScreen's subreason), when there is one.
  function playabilityText(json) {
    var ps = (json && json.playabilityStatus) || {};
    var r = ps.errorScreen && ps.errorScreen.playerErrorMessageRenderer;
    var sub = r && r.subreason;
    var subText = sub ? (sub.simpleText || (sub.runs || []).map(function (x) { return (x && x.text) || ''; }).join('')) : '';
    return (ps.status || 'no status') + (ps.reason ? ': ' + ps.reason : '') + (subText ? ' (' + subText + ')' : '');
  }

  // How old the visitor id in use is, as "5 h old" or "3 days old".
  function visitorAge() {
    if (!visitor) return 'none';
    if (!visitorAt) return 'kept from before its age was noted';
    var h = (Date.now() - visitorAt) / 3600000;
    return h < 1 ? Math.round(h * 60) + ' min old' : h < 48 ? Math.round(h) + ' h old' : Math.round(h / 24) + ' days old';
  }

  // After YouTube's bot check: the same video asked for in three ways, each answer a line in the
  // log, to tell what YouTube is refusing. The usual lookup alone, with the others answered: that
  // kind of lookup, not the viewer's address. All of them: the address, or this browser. The world
  // asks for this on this page and on one with a user agent that fits the lookup (youtube-native.js
  // testBlock), so the two sets of lines show whether the user agent matters. Signed out, like the
  // lookups. It only logs: nothing here is played.
  var BLOCK_TESTS = [
    { name: 'the usual lookup', id: CLIENT_ID, client: CLIENT },
    { name: "YouTube's embedded player", id: '56', web: 'WEB_EMBEDDED_PLAYER', embed: true },
    { name: "YouTube's website", id: '1', web: 'WEB' }
  ];
  var BLOCK_TEST_MS = 5000;

  // Whether this browser is signed in to YouTube, by the name of a cookie its pages can read.
  function signedIn() {
    try { return /(?:^|;\s*)(?:__Secure-[13]P)?S?APISID=/.test(document.cookie); } catch (e) { return false; }
  }

  function blockTest(t, id, who) {
    var client = Object.assign({}, t.client || { clientName: t.web, clientVersion: webVersion, hl: 'en', gl: 'US' }, { visitorData: who });
    var body = { videoId: id, context: { client: client }, contentCheckOk: true, racyCheckOk: true };
    if (t.embed) body.context.thirdParty = { embedUrl: 'https://www.youtube.com/' };
    if (t.web && webSts) body.playbackContext = { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', signatureTimestamp: webSts } };
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, BLOCK_TEST_MS);
    return fetch('/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      credentials: 'omit',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', 'x-youtube-client-name': t.id, 'x-youtube-client-version': client.clientVersion, 'x-goog-visitor-id': who },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error('YouTube answered ' + r.status);
      return r.json();
    }).then(function (json) {
      // What it gave to play: streams with a plain address, ones whose address is scrambled, HLS.
      var sd = (json && json.streamingData) || {};
      var all = (sd.adaptiveFormats || []).concat(sd.formats || []);
      var plain = all.filter(function (f) { return f && f.url; }).length;
      var scrambled = all.filter(function (f) { return f && !f.url && (f.signatureCipher || f.cipher); }).length;
      return playabilityText(json) + (all.length || sd.hlsManifestUrl ? ', ' + all.length + ' streams (' + plain + ' with an address, ' + scrambled + ' scrambled), HLS ' + (sd.hlsManifestUrl ? 'yes' : 'no') : ', no streams');
    }).catch(function (e) {
      return 'failed (' + (controller.signal.aborted ? 'no answer in ' + BLOCK_TEST_MS / 1000 + ' s' : (e && e.message) || e) + ')';
    }).finally(function () { clearTimeout(timer); });
  }

  function testBlock(req) {
    var id = String(req.id || '');
    var done = function () { send({ type: 'block-tested' }); };
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { done(); return; }
    // The watch page has the signature timestamp, and a visitor id made with this user agent.
    // Without an answer in time, the asks go with the visitor id already kept.
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, BLOCK_TEST_MS);
    fetchVisitor(controller.signal).catch(function (e) {
      log('Block test: no watch page (' + (controller.signal.aborted ? 'no answer in ' + BLOCK_TEST_MS / 1000 + ' s' : (e && e.message) || e) + ').');
    }).then(function () {
      clearTimeout(timer);
      var who = visitor;
      log('Block test: ' + id + ', signed in to YouTube here: ' + (signedIn() ? 'yes' : 'no') + ' (asked signed out), signature timestamp ' + (webSts || 'none')
        + ', client hints ' + (navigator.userAgentData ? 'yes' : 'no') + ', user agent ' + navigator.userAgent);
      return BLOCK_TESTS.reduce(function (before, t) {
        return before.then(function () { return blockTest(t, id, who); }).then(function (said) { log('Block test: ' + t.name + ': ' + said + '.'); });
      }, Promise.resolve());
    }).then(done, function (e) { log('Block test: stopped (' + ((e && e.message) || e) + ').'); done(); });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(); };
      s.onerror = function () { s.remove(); reject(new Error("Couldn't load " + src.replace(/\?.*/, '') + '.')); };
      (document.head || document.documentElement).appendChild(s);
    });
  }

  // yt-potoken.js, from beside this script, made once.
  function poTokens() {
    if (potTokens) return potTokens;
    var src = SELF_SRC.replace(/yt-resolve\.js(?=\?|$)/, 'yt-potoken.js');
    if (!src || src === SELF_SRC) return Promise.reject(new Error('No address for yt-potoken.js.'));
    potTokens = (window.FvpPoTokens ? Promise.resolve() : loadScript(src)).then(function () {
      if (!window.FvpPoTokens) throw new Error('yt-potoken.js has no FvpPoTokens.');
      return window.FvpPoTokens.create({ fetch: function (u, i) { return fetch(u, i); }, loadScript: loadScript, global: window, clientVersion: webVersion });
    });
    potTokens.catch(function () { potTokens = null; });
    return potTokens;
  }

  // After YouTube's bot check: asked once more with a PO token from YouTube's own BotGuard
  // (yt-potoken.js) and youtube.com's cookies. Not known to get past it, so
  // it's a try within a time limit (see POT_BUDGET_MS) that can only give the first answer back.
  // Any error, a timeout or no help turns it off for the visit.
  function potRetry(id, json, began) {
    var deadline = Math.min(Date.now() + POT_BUDGET_MS, began + INDEX_BUDGET_MS - POT_RESERVE_MS);
    if (deadline - Date.now() < POT_MIN_MS) { potNote(id, 'no time left to try one'); return Promise.resolve(json); }
    var t0 = Date.now();
    log('PO token: trying, with ' + (deadline - t0) + ' ms for it.');
    var controller = new AbortController();
    var timer;
    // The token is bound to this visitor id, so the request goes with the same one.
    var who = visitor;
    var tried = poTokens().then(function (pt) { return pt.token(id, who, deadline); }).then(function (pot) {
      return playerRequest(id, { pot: pot, visitor: who, cookies: true, signal: controller.signal });
    });
    var late = new Promise(function (_, reject) {
      timer = setTimeout(function () { controller.abort(); reject(new Error('it took too long')); }, deadline - Date.now());
    });
    return Promise.race([tried, late]).then(function (again) {
      var ps = (again && again.playabilityStatus) || {};
      var ok = ps.status === 'OK';
      potNote(id, (ok ? 'got past the bot check' : "tried, didn't help (" + (ps.reason || ps.status || 'no answer') + ')') + ' in ' + (Date.now() - t0) + ' ms');
      if (!ok) potOff = true;
      return ok ? again : json;
    }, function (e) {
      potOff = true;
      potNote(id, 'tried, failed (' + ((e && e.message) || e) + ') in ' + (Date.now() - t0) + ' ms, so not tried again this visit');
      return json;
    }).finally(function () { clearTimeout(timer); });
  }

  // The player's answer for a video. LOGIN_REQUIRED once means a stale visitor id: one more try
  // with a fresh one, and no more. Still the bot check after that: the PO-token try (potRetry),
  // where `pot` allows it. `began`: when the lookup started.
  function player(id, pot, began) {
    var cached = playerCache[id];
    if (cached && Date.now() - cached.at < PLAYER_CACHE_MS) return Promise.resolve(cached.json);
    var epoch = playerEpoch[id] || 0;
    return playerRequest(id).then(function (json) {
      var status = json && json.playabilityStatus && json.playabilityStatus.status;
      if (status !== 'LOGIN_REQUIRED') return json;
      log(id + ': YouTube asked to sign in (' + playabilityText(json) + '), so a new visitor id is had and it is asked again.');
      return fetchVisitor().then(function () { return playerRequest(id); }, function () { return json; });
    }).then(function (json) {
      if (!isBotCheck(json)) return json;
      log(id + ': bot check (' + playabilityText(json) + '), visitor id ' + visitorAge() + ', web client ' + webVersion + '.');
      if (pot && !potOff) return potRetry(id, json, began);
      potNote(id, pot ? "not tried, as it didn't help earlier this visit" : 'off (the youtube-po-token setting)');
      return json;
    }).then(function (json) {
      var status = json && json.playabilityStatus && json.playabilityStatus.status;
      if (status === 'OK' && (playerEpoch[id] || 0) === epoch) keepPlayer(id, json);
      return json;
    });
  }

  // Keeps a player answer: expired ones go, then the oldest past PLAYER_CACHE_MAX.
  function keepPlayer(id, json) {
    var now = Date.now();
    Object.keys(playerCache).forEach(function (k) { if (now - playerCache[k].at >= PLAYER_CACHE_MS) delete playerCache[k]; });
    delete playerCache[id];
    playerCache[id] = { at: now, json: json };
    var keys = Object.keys(playerCache);
    keys.sort(function (a, b) { return playerCache[a].at - playerCache[b].at; });
    while (keys.length > PLAYER_CACHE_MAX) delete playerCache[keys.shift()];
  }

  function labelOf(f) {
    var q = parseInt(f.qualityLabel, 10);
    return Number.isFinite(q) ? q : Number(f.height) || 0;
  }
  function hasRanges(f) {
    return !!(f && f.url && f.indexRange && f.initRange);
  }

  // The video stream: H.264 in MP4, as sharp as allowed. By the label, not the height (a widescreen
  // film's "1080p" is 1920x804), and never taller than wide (Shorts, which a 16:9 screen stretches).
  // Within a quality, the lowest frame rate, then the lowest bitrate.
  // Every usable stream, the best choice first, then the rest of that quality, then
  // the qualities below: a stream whose index won't load is passed over for the next (see resolve).
  function videoChoices(formats, maxHeight) {
    var usable = formats.filter(function (f) {
      return hasRanges(f) && /^video\/mp4/.test(f.mimeType || '') && /avc1/.test(f.mimeType || '')
        && !(Number(f.width) < Number(f.height));
    });
    var ladder = QUALITIES.filter(function (q) { return q <= maxHeight; });
    if (!ladder.length) ladder = [QUALITIES[QUALITIES.length - 1]];
    var out = [];
    ladder.forEach(function (q) {
      var at = usable.filter(function (f) { return labelOf(f) === q; });
      at.sort(function (a, b) { return (Number(a.fps) || 0) - (Number(b.fps) || 0) || (Number(a.bitrate) || 0) - (Number(b.bitrate) || 0); });
      out = out.concat(at);
    });
    return out;
  }

  // The sound: AAC in MP4 (itag 140). A video YouTube has dubbed has one for each language, each
  // with its audioTrack, and YouTube may list a dubbed one first (or call it the default, for a
  // viewer it takes to speak that language), so the original is looked for: "acont=original" in
  // the address's xtags, as YouTube's own player marks it, then audioIsDefault, then any not
  // marked dubbed or described. The track the viewer chose (`want`, an audioTrack id) comes first
  // when it's there. Within a track, the one without YouTube's loudness levelling (isDrc).
  function audioMarks(f) {
    var x = '';
    try { x = new URL(f.url).searchParams.get('xtags') || ''; } catch (e) {}
    var acont = /(?:^|:)acont=([a-z-]+)/.exec(x);
    return { acont: acont ? acont[1] : '', isDefault: !!(f.audioTrack && f.audioTrack.audioIsDefault) };
  }
  function audioRank(f) {
    var k = audioMarks(f);
    if (k.acont === 'original') return 0;
    if (k.isDefault && k.acont !== 'dubbed' && k.acont !== 'dubbed-auto' && k.acont !== 'descriptive') return 1;
    if (!k.acont) return 2;
    return k.isDefault ? 3 : 4;
  }
  function audioTrackId(f) { return String((f.audioTrack && f.audioTrack.id) || ''); }
  function audioChoice(formats, want) {
    var aac = formats.filter(function (f) { return Number(f.itag) === 140 && hasRanges(f); });
    var ranked = aac.map(function (f, i) { return { f: f, i: i, r: audioRank(f) }; });
    ranked.sort(function (x, y) { return x.r - y.r || (x.f.isDrc ? 1 : 0) - (y.f.isDrc ? 1 : 0) || x.i - y.i; });
    var best = ranked.map(function (x) { return x.f; });
    // '-': the stream with no track name (one that played while the others have names), as the
    // world asks for it again (native-video.js UNLABELLED_AUDIO); '' is none chosen.
    var chosen = want === '-' ? best.filter(function (f) { return !audioTrackId(f); })[0] || null
      : want ? best.filter(function (f) { return audioTrackId(f) === want; })[0] : null;
    // A stream with no track name is '-' while others have names (an unnamed original beside its
    // dubs), so it can be chosen and asked for again; with none named, there's nothing to choose.
    var named = best.some(function (f) { return !!audioTrackId(f); });
    var idOf = function (f) { return f ? audioTrackId(f) || (named ? '-' : '') : ''; };
    // Each track once (its best stream), for the viewer to choose from: none when there's just one.
    var seen = {}, tracks = [];
    best.forEach(function (f) {
      var id = idOf(f);
      if (!id || seen[id]) return;
      seen[id] = true;
      var marks = audioMarks(f);
      var name = f.audioTrack && f.audioTrack.displayName ? f.audioTrack.displayName : marks.acont === 'original' || id === '-' ? 'Original' : id;
      tracks.push({ id: id, name: String(name).slice(0, 80), original: marks.acont === 'original' });
    });
    var a = chosen || best[0];
    // To try in turn if a stream's index won't load (at most 4, see firstAudio): that track's
    // streams, best first (its levelled one, isDrc, too). For a chosen track other than the usual
    // one, the tries it doesn't use go to the usual sound's streams, at least one (the world then
    // tells the viewer their choice didn't load).
    var streamsOf = function (f) { return f ? best.filter(function (g) { return audioTrackId(g) === audioTrackId(f); }) : []; };
    var own = streamsOf(a);
    var usual = chosen && best[0] && audioTrackId(best[0]) !== audioTrackId(chosen) ? streamsOf(best[0]) : [];
    // Other tracks' streams after those, while tries are left (chosen first, then the usual sound).
    var others = best.filter(function (f) { return a && audioTrackId(f) !== audioTrackId(a) && (!usual.length || audioTrackId(f) !== audioTrackId(best[0])); });
    // The usual sound (chosen or not): at most 3 of its own when there's another sound, so one of those gets a try.
    var mine = own.slice(0, usual.length || others.length ? 3 : 4);
    // With none chosen, tries the usual sound's streams leave go to the other tracks' (in the same
    // order), so a dubbed video whose original won't load plays with another sound before the browser.
    // The same when the one chosen is the usual sound.
    var alts = mine.concat(usual, others).slice(0, 4);
    // Where the usual sound's tries start (none: -1), for firstAudio to keep time for them; and,
    // for the usual sound (chosen or not), where another track's start (the usual sound still first).
    alts.usualAt = usual.length ? mine.length : -1;
    alts.otherAt = !usual.length && others.length ? mine.length : -1;
    return { a: a, alts: alts, tracks: tracks.length > 1 ? tracks : [], id: idOf(a), idOf: idOf };
  }

  // The first sidx box in buf (which starts at byte idxStart of the file): each fragment's size in
  // bytes and length in ms, and the byte where the first one starts.
  function parseSidx(buf, idxStart) {
    var dv = new DataView(buf), off = 0;
    while (off + 8 <= dv.byteLength) {
      var size = dv.getUint32(off);
      var type = String.fromCharCode(dv.getUint8(off + 4), dv.getUint8(off + 5), dv.getUint8(off + 6), dv.getUint8(off + 7));
      if (type === 'sidx') break;
      if (size < 8) return null;
      off += size;
    }
    if (off + 8 > dv.byteLength) return null;
    var boxSize = dv.getUint32(off);
    if (boxSize < 8 || off + boxSize > dv.byteLength) return null; // cut short: asked for again
    var q = off + 8;
    var version = dv.getUint8(q); q += 8;            // version + flags, reference_ID
    var timescale = dv.getUint32(q); q += 4;
    if (!timescale) return null;
    var firstOffset;
    if (version === 0) { q += 4; firstOffset = dv.getUint32(q); q += 4; }
    else { q += 8; firstOffset = Number(dv.getBigUint64(q)); q += 8; }
    q += 2;                                           // reserved
    var count = dv.getUint16(q); q += 2;
    var refs = [];
    for (var i = 0; i < count && q + 12 <= off + boxSize; i++) {
      // A reference to another sidx (its top bit set), not to a fragment: not an index this reads.
      if (dv.getUint32(q) >>> 31) return null;
      refs.push([dv.getUint32(q) & 0x7fffffff, Math.max(1, Math.round(dv.getUint32(q + 4) * 1000 / timescale))]);
      q += 12;
    }
    // Every fragment it lists, or none: a partial index would cut the video short.
    return refs.length && refs.length === count ? { first: idxStart + off + boxSize + firstOffset, refs: refs } : null;
  }

  // The stream's address on its next server, as YouTube's own player falls back to it: the server
  // named second in `mn`, as rr<fvip>---<server>, marked fallback_count=1. Null when it names none.
  function fallbackUrl(url) {
    try {
      var u = new URL(url), p = u.searchParams;
      var next = String(p.get('mn') || '').split(',')[1], fvip = p.get('fvip');
      if (!next || !/^[a-z0-9-]+$/i.test(next) || !/^\d+$/.test(fvip || '') || p.get('fallback_count')) return null;
      u.hostname = 'rr' + fvip + '---' + next + '.googlevideo.com';
      p.set('fallback_count', '1');
      return u.href;
    } catch (e) { return null; }
  }

  // A stream's index, asked for again once if it fails quickly: YouTube sometimes sends the request
  // on to another of its servers, which the browser doesn't let this page read (the request loses
  // its origin on the way), so the second try asks that next server itself, and the stream plays
  // from there if it answers. One that was slow (timed out) isn't asked again, and neither is one
  // with no time left before `deadline`.
  function readIndex(f, deadline, retried) {
    return readIndexOnce(f, deadline).catch(function (e) {
      if (retried || (e && e.name === 'AbortError') || deadline - Date.now() < INDEX_MIN_MS + 400) throw e;
      var next = fallbackUrl(f.url);
      log('The stream index failed (' + ((e && e.message) || e) + '), asking ' + (next ? 'its next server' : 'again') + '.');
      if (!next) return new Promise(function (r) { setTimeout(r, 400); }).then(function () { return readIndex(f, deadline, true); });
      var g = Object.assign({}, f, { url: next });
      return readIndex(g, deadline, true).then(function (sidx) { f.url = next; return sidx; });
    });
  }

  // The video stream and its index: the first of `choices` whose index loads (at most 4 tried, and
  // none started past `deadline`).
  function firstVideo(choices, deadline, i) {
    i = i || 0;
    var f = choices[i];
    return readIndex(f, deadline).then(function (sidx) { return { f: f, sidx: sidx }; }, function (e) {
      if (i + 1 >= Math.min(choices.length, 4) || deadline - Date.now() < INDEX_MIN_MS) throw e;
      log('Trying another stream (' + (labelOf(choices[i + 1]) || '?') + 'p) instead.');
      return firstVideo(choices, deadline, i + 1);
    });
  }

  // The sound stream and its index: the first of `alts` (see audioChoice) whose index loads.
  // A chosen track's tries stop USUAL_RESERVE_MS early, so a stalled one leaves time for the
  // usual sound's (alts.usualAt): a whole try (INDEX_MIN_MS) and the moments a timed-out try takes
  // to give way to it. With no other sound to fall back on, they get all of it.
  var USUAL_RESERVE_MS = 1500;
  function firstAudio(alts, deadline, i) {
    i = i || 0;
    // The usual sound's tries keep the same time for another track's (alts.otherAt), but only when
    // both fit at the outset: a whole try of its own (INDEX_TIMEOUT_MS) and the reserve; else it
    // gets all of it. Decided once (alts.reserve), so later tries keep to it.
    if (alts.reserve === undefined) alts.reserve = alts.usualAt > 0 || (alts.otherAt > 0 && deadline - Date.now() >= INDEX_TIMEOUT_MS + USUAL_RESERVE_MS);
    var at = alts.usualAt > 0 ? alts.usualAt : alts.otherAt > 0 && alts.reserve ? alts.otherAt : -1;
    var until = function (k) { return at > 0 && k < at ? deadline - USUAL_RESERVE_MS : deadline; };
    // No time left for the chosen track's first try either: straight to the usual sound's.
    if (i === 0 && alts.usualAt > 0 && until(0) - Date.now() < INDEX_MIN_MS && deadline - Date.now() >= INDEX_MIN_MS) i = alts.usualAt;
    var f = alts[i];
    return readIndex(f, until(i)).then(function (sidx) { return { f: f, sidx: sidx }; }, function (e) {
      var next = i + 1;
      // No time for another of the chosen track's: on to the usual sound's, with the full deadline.
      if (at > 0 && next < at && until(next) - Date.now() < INDEX_MIN_MS) next = at;
      if (next >= Math.min(alts.length, 4) || until(next) - Date.now() < INDEX_MIN_MS) throw e;
      log('Trying another sound stream instead.');
      return firstAudio(alts, deadline, next);
    });
  }

  // How long one try at a stream's index may take (asking and reading it), so a slow one gives way
  // to the next. All of them together keep within INDEX_BUDGET_MS of the lookup's start, as the
  // world gives a lookup 15 s (youtube-native.js); a try isn't started with under INDEX_MIN_MS left.
  var INDEX_TIMEOUT_MS = 3000, INDEX_BUDGET_MS = 12000, INDEX_MIN_MS = 1000;
  // YouTube often sends a stream's request on to another of its servers (a cache near the viewer).
  // As an HTTP redirect to another host, that loses this page's origin on the way, and the answer
  // can't be read here ("Failed to fetch": no Access-Control-Allow-Origin). So the index is asked
  // for with alr=yes, as YouTube's own player asks for every stream: the server then names the
  // next one in its answer's body instead, and that is asked here directly, at most MAX_HOPS times.
  // The address kept for the playlist (f.url) stays as it was, without alr: the world's video player
  // follows an HTTP redirect itself, with no origin to lose.
  var MAX_HOPS = 3;
  function readIndexOnce(f, deadline) {
    var start = Number(f.indexRange.start), end = Number(f.indexRange.end);
    var range = start + '-' + end;
    // Aborting stops the request and the reading of its answer alike.
    var controller = new AbortController();
    var wait = Math.max(INDEX_MIN_MS, Math.min(INDEX_TIMEOUT_MS, (deadline || Infinity) - Date.now()));
    var timer = setTimeout(function () { controller.abort(); }, wait);
    function ask(url, hops) {
      return fetch(url, { credentials: 'omit', signal: controller.signal })
        .then(function (r) {
          if (!r.ok) throw new Error('The stream index answered ' + r.status + '.');
          return r.arrayBuffer();
        })
        .then(function (buf) {
          var next = redirectTarget(buf, range);
          if (!next) return buf;
          if (hops >= MAX_HOPS) throw new Error('The stream was sent on too many times.');
          log('The stream index is on another server (' + new URL(next).hostname + '), asking it there.');
          return ask(next, hops + 1);
        });
    }
    var first = f.url + (/[?&]alr=/.test(f.url) ? '' : '&alr=yes') + '&range=' + range;
    return ask(first, 0)
      .then(function (buf) {
        var sidx = parseSidx(buf, start);
        if (!sidx) throw new Error("Couldn't read the stream's index.");
        return sidx;
      })
      .finally(function () { clearTimeout(timer); });
  }

  // The address an alr=yes answer names in its body, or null when it's the index itself (a sidx box
  // never starts with "https://"). Only another of YouTube's stream servers is followed, and with
  // the same byte range.
  function redirectTarget(buf, range) {
    var head = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
    if (String.fromCharCode.apply(null, head) !== 'https://') return null;
    var u;
    try {
      u = new URL(new TextDecoder().decode(buf).trim());
    } catch (e) { return null; }
    if (u.protocol !== 'https:' || !/\.googlevideo\.com$/i.test(u.hostname) || u.pathname !== '/videoplayback') return null;
    // The same bytes, as the answer is read from the index's start: a range it names must be
    // that one (one missing is filled in); another can't be read as this index.
    var named = u.searchParams.get('range');
    if (named && named !== range) throw new Error('The stream index moved to another byte range (' + named + ').');
    if (!named) u.searchParams.set('range', range);
    if (!u.searchParams.get('alr')) u.searchParams.set('alr', 'yes');
    return u.href;
  }

  function track(f, sidx, video) {
    var codecs = /codecs="([^"]+)"/.exec(f.mimeType || '');
    var t = {
      u: f.url,
      init: [Number(f.initRange.start), Number(f.initRange.end)],
      idx: [Number(f.indexRange.start), Number(f.indexRange.end)],
      codecs: codecs ? codecs[1].replace(/\s+/g, '') : (video ? 'avc1.4d401f' : 'mp4a.40.2'),
      bw: Number(f.bitrate) || 0,
      first: sidx.first,
      refs: sidx.refs
    };
    if (video) { t.w = Number(f.width) || 0; t.h = Number(f.height) || 0; }
    return t;
  }

  // JSON, deflated (raw), as unpadded base64url: the server's `m` parameter.
  function pack(spec) {
    if (typeof CompressionStream !== 'function') return Promise.reject(new Error("This browser can't compress the stream's details."));
    var stream = new Blob([JSON.stringify(spec)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), bin = '';
      for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    });
  }

  // Each `k` fragments in a row as one segment: their sizes and lengths added up.
  function joinRefs(refs, k) {
    if (k <= 1) return refs;
    var out = [];
    for (var i = 0; i < refs.length; i += k) {
      var size = 0, ms = 0;
      for (var j = i; j < Math.min(i + k, refs.length); j++) { size += refs[j][0]; ms += refs[j][1]; }
      out.push([size, ms]);
    }
    return out;
  }

  // Packs the spec, joining fragments as much as it takes to fit (see JOINS).
  function packToFit(spec, i) {
    i = i || 0;
    var k = JOINS[i];
    var joined = { v: Object.assign({}, spec.v, { refs: joinRefs(spec.v.refs, k) }), a: Object.assign({}, spec.a, { refs: joinRefs(spec.a.refs, k) }), durMs: spec.durMs };
    var fits = joined.v.refs.length <= MAX_REFS && joined.a.refs.length <= MAX_REFS
      && playlistFits(joined.v) && playlistFits(joined.a)
      && new TextEncoder().encode(JSON.stringify(joined)).length <= MAX_UNPACKED;
    return (fits ? pack(joined) : Promise.resolve(null)).then(function (m) {
      if (m && m.length <= MAX_PARAM) {
        if (k > 1) log('Joined each ' + k + ' fragments to fit.');
        return m;
      }
      if (i + 1 >= JOINS.length) throw new Error("It's too long to play on the world's video player.");
      return packToFit(spec, i + 1);
    });
  }

  // The video's captions, as [startMs, durMs, text] lines: an English track when there is one (one
  // made by people before YouTube's automatic one), else the first made by people, else any. None
  // is fine: the video plays without. Kept small, as they go over to the world in one message.
  var MAX_CUES = 4000, MAX_CUE_TEXT = 300, MAX_CUE_CHARS = 300000, CAPTIONS_TIMEOUT_MS = 6000;
  // How long a lookup whose streams are ready waits for captions still on their way.
  var CAPTIONS_GRACE_MS = 500;
  // Each video's captions, kept while its player answer is (the same lookup again, after captions
  // came too late for the first one, gets them at once).
  var captionCache = {};
  // Each by video and the track chosen ('' for pickCaption's), for that player answer only: the
  // track picked ({ pick, p }: the track, and a promise of its cues), kept with its cues.
  function captionsFor(id, json, want) {
    var key = id + '|' + (want || '');
    var hit = captionCache[key];
    if (hit && hit.json === json && Date.now() - hit.at < PLAYER_CACHE_MS) return hit;
    Object.keys(captionCache).forEach(function (k) { if (Date.now() - captionCache[k].at >= PLAYER_CACHE_MS) delete captionCache[k]; });
    // One that failed or timed out (null) isn't kept, so the next lookup asks again.
    var entry = { at: Date.now(), json: json, pick: pickCaption(json, want) };
    // null (couldn't be had) is passed on, so the lookup says capsLate and the world asks again.
    entry.p = captions(entry.pick).then(function (cues) {
      if (cues === null && captionCache[key] === entry) delete captionCache[key];
      return cues;
    });
    captionCache[key] = entry;
    return entry;
  }
  function captionTrackList(json) {
    return (((json && json.captions) || {}).playerCaptionsTracklistRenderer || {}).captionTracks || [];
  }
  // Its vssId, else as player.js names it (".en", "a.en" for automatic ones), so a choice holds on either player.
  function captionTrackId(t) {
    if (!t) return '';
    if (t.vssId) return String(t.vssId);
    return t.languageCode ? (t.kind === 'asr' ? 'a' : '') + '.' + String(t.languageCode) : '';
  }
  // The captions' languages, for the viewer to choose from.
  function captionTracks(json) {
    return captionTrackList(json).map(function (t) {
      var n = t.name || {};
      var name = n.simpleText || (Array.isArray(n.runs) ? n.runs.map(function (r) { return (r && r.text) || ''; }).join('') : '');
      return { id: captionTrackId(t), name: String(name || t.languageCode || '?').slice(0, 80) };
    }).filter(function (t) { return t.id; });
  }
  // The track to show: the one chosen (`want`, its vssId) when it's there, else an English one.
  function pickCaption(json, want) {
    var list = captionTrackList(json);
    var chosen = want ? list.filter(function (t) { return captionTrackId(t) === want; })[0] : null;
    if (chosen) return chosen;
    var en = list.filter(function (t) { return /^en/i.test(String(t.languageCode || '')); });
    var own = function (ts) { return ts.filter(function (t) { return t.kind !== 'asr'; })[0]; };
    return own(en) || en[0] || own(list) || list[0] || null;
  }
  function captions(pick) {
    if (!pick) return Promise.resolve([]); // none to show
    var url = String(pick.baseUrl || '');
    // A track whose address isn't YouTube's captions one can't be had (null), as in captionsOnly.
    if (!/^(https:\/\/www\.youtube\.com)?\/api\/timedtext\?/.test(url)) return Promise.resolve(null);
    // Stopped at the deadline (asking and reading alike), so a stalled one isn't left running.
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, CAPTIONS_TIMEOUT_MS);
    var got = fetch(url + '&fmt=json3', { credentials: 'omit', signal: controller.signal })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (js) {
        if (!js) return null;
        var cues = [], chars = 0;
        ((js && js.events) || []).forEach(function (e) {
          if (!e || !e.segs || cues.length >= MAX_CUES || chars > MAX_CUE_CHARS) return;
          var text = e.segs.map(function (s) { return String((s && s.utf8) || ''); }).join('').replace(/[ \t]*\n[ \t]*/g, '\n').trim().slice(0, MAX_CUE_TEXT);
          if (!text) return;
          chars += text.length;
          cues.push([Math.max(0, Number(e.tStartMs) || 0), Math.max(0, Number(e.dDurationMs) || 0), text]);
        });
        return cues;
      });
    // null: they couldn't be had (they failed, or took too long), as opposed to none.
    return got.catch(function () { return null; }).finally(function () { clearTimeout(timer); });
  }

  // Which kind of IP address YouTube tied the stream to (4 or 6), from its `ip`: logged by the
  // world, as one tied to IPv6 doesn't play for a player that fetches it over IPv4.
  function ipFamily(u) {
    var ip = '';
    try { ip = new URL(u).searchParams.get('ip') || ''; } catch (e) {}
    return ip.indexOf(':') >= 0 ? 6 : /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? 4 : 0;
  }

  function fail(n, reason, extra) {
    var msg = { type: 'result', n: n, ok: false, reason: reason };
    if (extra) Object.keys(extra).forEach(function (k) { msg[k] = extra[k]; });
    send(msg);
  }

  function resolve(req) {
    var n = req.n;
    var id = String(req.id || '');
    var maxHeight = Number(req.maxHeight) || 1080;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { fail(n, 'Not a YouTube video id.'); return; }
    // Reload Screen: YouTube is asked again, as the kept addresses may be what didn't play.
    if (req.fresh) { delete playerCache[id]; playerEpoch[id] = (playerEpoch[id] || 0) + 1; }
    var began = Date.now();
    player(id, req.pot !== false, began).then(function (json) {
      var ps = (json && json.playabilityStatus) || {};
      if (ps.status !== 'OK') {
        if (!isBotCheck(json)) log(id + ': YouTube won\'t give it: ' + playabilityText(json) + '.');
        var extra = { unplayable: true };
        if (isBotCheck(json)) { extra.botCheck = true; extra.pot = potWhy[id] || ''; }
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
      var capsEntry = captionsFor(id, json, capsWant);
      var capPick = capsEntry.pick;
      // Captions are asked for alongside, but the video doesn't wait for them: once the streams
      // are ready they get CAPTIONS_GRACE_MS more, and it plays without them after that.
      // capsLate: they didn't come in time (there may be some), so the world asks again later.
      var caps = capsEntry.p.then(function (cues) { return { cues: cues || [], late: cues === null }; });
      var deadline = began + INDEX_BUDGET_MS;
      // Too little time left to read the indexes before the world stops waiting: given up now.
      if (deadline - Date.now() < INDEX_MIN_MS) throw new Error("YouTube took too long to answer.");
      return Promise.all([firstVideo(choices, deadline), firstAudio(sound.alts, deadline)]).then(function (idx) {
        var late = new Promise(function (r) { setTimeout(function () { r({ cues: [], late: true }); }, CAPTIONS_GRACE_MS); });
        return Promise.race([caps, late]).then(function (c) { return [idx[0], idx[1], c.cues, !!c.late]; });
      }).then(function (idx) {
        v = idx[0].f;
        a = idx[1].f;
        var spec = { v: track(v, idx[0].sidx, true), a: track(a, idx[1].sidx, false), durMs: Number(v.approxDurationMs) || Number(a.approxDurationMs) || 0 };
        return packToFit(spec).then(function (m) {
          send({ type: 'result', n: n, ok: true, m: m, title: details.title || '', height: labelOf(v), durMs: spec.durMs, cues: idx[2], capsLate: idx[3], ipv: ipFamily(v.url),
            audioTracks: sound.tracks, audio: sound.idOf(a), audioFallback: sound.idOf(a) !== sound.id, captionTracks: captionTracks(json), caption: captionTrackId(capPick) });
          // Captions that come after the video started are sent on their own, for its screen.
          if (idx[3]) caps.then(function (c) { if (!c.late) send({ type: 'captions', n: n, id: id, cues: c.cues }); });
        });
      });
    }).catch(function (e) {
      log(id + ': the lookup failed: ' + ((e && e.message) || e) + ' (after ' + (Date.now() - began) + ' ms).');
      fail(n, (e && e.message) || String(e));
    });
  }

  // Just a video's captions, in the language the viewer chose (`caps`, a track's vssId): the
  // player's answer is usually still kept from its lookup.
  function captionsOnly(req) {
    var n = req.n;
    var id = String(req.id || '');
    var want = String(req.caps || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { fail(n, 'Not a YouTube video id.'); return; }
    // A bot check is met with a PO token as for a lookup (unless that's been given up for the
    // visit), which may still not get the captions.
    player(id, req.pot !== false, Date.now()).then(function (json) {
      var ps = (json && json.playabilityStatus) || {};
      if (ps.status !== 'OK') { fail(n, ps.reason || ps.status || "YouTube didn't say why."); return; }
      // A track no longer there isn't swapped for another (a full lookup picks one; this doesn't),
      // and nothing is fetched or kept for it.
      if (want && !captionTrackList(json).some(function (t) { return captionTrackId(t) === want; })) { fail(n, "The video doesn't have those captions now."); return; }
      var entry = captionsFor(id, json, want);
      // A track whose address isn't YouTube's captions one can't be had (captions() gives none for it).
      if (entry.pick && !/^(https:\/\/www\.youtube\.com)?\/api\/timedtext\?/.test(String((entry.pick && entry.pick.baseUrl) || ''))) { fail(n, "Those captions can't be had."); return; }
      return entry.p.then(function (cues) {
        if (cues === null) { fail(n, "The captions didn't come."); return; }
        send({ type: 'result', n: n, ok: true, cues: cues, caption: captionTrackId(entry.pick) });
      });
    }).catch(function (e) {
      fail(n, (e && e.message) || String(e));
    });
  }

  window.addEventListener('bsmessage', function (e) {
    var msg;
    try { msg = JSON.parse(e.detail.message); } catch (err) { return; }
    if (msg && msg.type === 'resolve') resolve(msg);
    else if (msg && msg.type === 'captions-for') captionsOnly(msg);
    else if (msg && msg.type === 'test-block') testBlock(msg);
  });

  try { visitor = localStorage.getItem(VISITOR_KEY) || ''; } catch (e) {}
  try { webVersion = localStorage.getItem(WEB_VERSION_KEY) || webVersion; } catch (e) {}
  try { visitorAt = Number(localStorage.getItem(VISITOR_AT_KEY)) || 0; } catch (e) {}
  log('Started: ' + (visitor ? 'a visitor id kept on this device, ' + visitorAge() : 'no visitor id kept, so one is had') + ', web client ' + webVersion + '.');
  (visitor ? Promise.resolve(visitor) : fetchVisitor())
    .catch(function (e) { log('No visitor id: ' + ((e && e.message) || e)); })
    .then(function () {
      send({ type: 'ready' });
      // The world asks again when a lookup went unanswered: still here, it says so again.
      window.__fvpYtHello = function () { send({ type: 'ready' }); };
    });
})();
