// Generated from src/youtube/ by `npm run build`. Do not edit directly.

(function() {
  if (window.__fvpYtResolve) return;
  // src/youtube/resolve-constants.ts
  var CLIENT = {
    clientName: "VISIONOS",
    clientVersion: "1.02",
    deviceMake: "Apple",
    deviceModel: "RealityDevice17,1",
    osName: "visionOS",
    osVersion: "26.5.23O471",
    hl: "en",
    gl: "US"
  };
  var CLIENT_ID = "101";
  var VISITOR_KEY = "fvpYtVisitor";
  var VISITOR_AT_KEY = "fvpYtVisitorAt";
  var QUALITIES = [1080, 720, 480, 360, 240];
  var MAX_PARAM = 14e3;
  var MAX_UNPACKED = 2e5;
  var MAX_REFS = 6e3;
  var MAX_PLAYLIST = 16 * 1024 * 1024;
  var LINES_PER_REF = 80;
  var JOINS = [1, 2, 3, 4, 6, 8];
  var PLAYER_CACHE_MS = 5 * 60 * 1e3;
  var PLAYER_CACHE_MAX = 10;
  var WEB_VERSION_KEY = "fvpYtWebVersion";
  var DEFAULT_WEB_VERSION = "2.20261209.09.00";
  var POT_BUDGET_MS = 4e3;
  var POT_RESERVE_MS = 5e3;
  var POT_MIN_MS = 1500;
  var BLOCK_TESTS = [
    { name: "the usual lookup", id: CLIENT_ID, client: CLIENT },
    { name: "YouTube's embedded player", id: "56", web: "WEB_EMBEDDED_PLAYER", embed: true },
    { name: "YouTube's website", id: "1", web: "WEB" }
  ];
  var BLOCK_TEST_MS = 5e3;
  var USUAL_RESERVE_MS = 1500;
  var INDEX_TIMEOUT_MS = 3e3;
  var INDEX_BUDGET_MS = 12e3;
  var INDEX_MIN_MS = 1e3;
  var MAX_HOPS = 3;
  var MAX_CUES = 4e3;
  var MAX_CUE_TEXT = 300;
  var MAX_CUE_CHARS = 3e5;
  var CAPTIONS_TIMEOUT_MS = 6e3;
  var CAPTIONS_GRACE_MS = 500;
  function errorText(e) {
    if (e && (typeof e === "object" || typeof e === "function") && "message" in e) {
      var m = e.message;
      if (m) return String(m);
    }
    return String(e);
  }
  function isAbortError(e) {
    return !!(e && (typeof e === "object" || typeof e === "function") && "name" in e && e.name === "AbortError");
  }

  // src/youtube/resolve-captions.ts
  function captionTrackList(json) {
    return ((json && json.captions || {}).playerCaptionsTracklistRenderer || {}).captionTracks || [];
  }
  function captionTrackId(t) {
    if (!t) return "";
    if (t.vssId) return String(t.vssId);
    return t.languageCode ? (t.kind === "asr" ? "a" : "") + "." + String(t.languageCode) : "";
  }
  function captionTracks(json) {
    return captionTrackList(json).map(function(t) {
      var n = t.name || {};
      var name = n.simpleText || (Array.isArray(n.runs) ? n.runs.map(function(r) {
        return r && r.text || "";
      }).join("") : "");
      return { id: captionTrackId(t), name: String(name || t.languageCode || "?").slice(0, 80) };
    }).filter(function(t) {
      return !!t.id;
    });
  }
  function pickCaption(json, want) {
    var list = captionTrackList(json);
    var chosen = want ? list.filter(function(t) {
      return captionTrackId(t) === want;
    })[0] : null;
    if (chosen) return chosen;
    var en = list.filter(function(t) {
      return /^en/i.test(String(t.languageCode || ""));
    });
    var own = function(ts) {
      return ts.filter(function(t) {
        return t.kind !== "asr";
      })[0];
    };
    return own(en) || en[0] || own(list) || list[0] || null;
  }
  function fetchCaptions(pick) {
    if (!pick) return Promise.resolve([]);
    var url = String(pick.baseUrl || "");
    if (!/^(https:\/\/www\.youtube\.com)?\/api\/timedtext\?/.test(url)) return Promise.resolve(null);
    var controller = new AbortController();
    var timer = setTimeout(function() {
      controller.abort();
    }, CAPTIONS_TIMEOUT_MS);
    var got = fetch(url + "&fmt=json3", { credentials: "omit", signal: controller.signal }).then(function(r) {
      return r.ok ? r.json() : null;
    }).then(function(js) {
      if (!js) return null;
      var cues = [];
      var chars = 0;
      (js && js.events || []).forEach(function(e) {
        if (!e || !e.segs || cues.length >= MAX_CUES || chars > MAX_CUE_CHARS) return;
        var text = e.segs.map(function(s) {
          return String(s && s.utf8 || "");
        }).join("").replace(/[ \t]*\n[ \t]*/g, "\n").trim().slice(0, MAX_CUE_TEXT);
        if (!text) return;
        chars += text.length;
        cues.push([Math.max(0, Number(e.tStartMs) || 0), Math.max(0, Number(e.dDurationMs) || 0), text]);
      });
      return cues;
    });
    return got.catch(function() {
      return null;
    }).finally(function() {
      clearTimeout(timer);
    });
  }
  function captionsFor(state, id, json, want) {
    var key = id + "|" + (want || "");
    var hit = state.captionCache[key];
    if (hit && hit.p && hit.json === json && Date.now() - hit.at < PLAYER_CACHE_MS) {
      return { pick: hit.pick, p: hit.p };
    }
    Object.keys(state.captionCache).forEach(function(k) {
      if (Date.now() - state.captionCache[k].at >= PLAYER_CACHE_MS) delete state.captionCache[k];
    });
    var entry = { at: Date.now(), json: json, pick: pickCaption(json, want) };
    var p = fetchCaptions(entry.pick).then(function(cues) {
      if (cues === null && state.captionCache[key] === entry) delete state.captionCache[key];
      return cues;
    });
    entry.p = p;
    state.captionCache[key] = entry;
    return { pick: entry.pick, p: p };
  }

  // src/youtube/resolve-player.ts
  function fetchVisitor(state, signal) {
    return fetch("/watch?v=jNQXAC9IVRw&bpctr=9999999999&has_verified=1", { credentials: "omit", signal: signal }).then(function(r) {
      return r.text();
    }).then(function(html) {
      var m = /"VISITOR_DATA"\s*:\s*"([^"]+)"/.exec(html) || /"visitorData"\s*:\s*"([^"]+)"/.exec(html);
      if (!m) throw new Error("No visitor id on the watch page.");
      state.visitor = m[1];
      state.visitorAt = Date.now();
      try {
        localStorage.setItem(VISITOR_KEY, state.visitor);
        localStorage.setItem(VISITOR_AT_KEY, String(state.visitorAt));
      } catch (e) {
      }
      var v = /"INNERTUBE_CLIENT_VERSION"\s*:\s*"(2\.\d{8}\.\d{2}\.\d{2})"/.exec(html);
      if (v) {
        state.webVersion = v[1];
        try {
          localStorage.setItem(WEB_VERSION_KEY, state.webVersion);
        } catch (e) {
        }
      }
      var sts = /"STS"\s*:\s*(\d{5})\b/.exec(html);
      if (sts) state.webSts = Number(sts[1]);
      state.log("A new visitor id from the watch page" + (v ? " (web client " + state.webVersion + ")" : "") + ".");
      return state.visitor;
    });
  }
  function playerRequest(state, id, opts) {
    var o = opts || {};
    var who = o.visitor || state.visitor;
    var body = {
      videoId: id,
      context: { client: Object.assign({}, CLIENT, { visitorData: who }) },
      contentCheckOk: true,
      racyCheckOk: true
    };
    if (o.pot) body.serviceIntegrityDimensions = { poToken: o.pot };
    return fetch("/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      credentials: o.cookies ? "include" : "omit",
      signal: o.signal,
      headers: {
        "content-type": "application/json",
        "x-youtube-client-name": CLIENT_ID,
        "x-youtube-client-version": CLIENT.clientVersion,
        "x-goog-visitor-id": who
      },
      body: JSON.stringify(body)
    }).then(function(r) {
      if (!r.ok) throw new Error("YouTube answered " + r.status + ".");
      return r.json();
    });
  }
  function isBotCheck(json) {
    var ps = json && json.playabilityStatus || {};
    return ps.status !== "OK" && /not a bot/i.test(String(ps.reason || ""));
  }
  function playabilityText(json) {
    var ps = json && json.playabilityStatus || {};
    var r = ps.errorScreen && ps.errorScreen.playerErrorMessageRenderer;
    var sub = r && r.subreason;
    var subText = sub ? sub.simpleText || (sub.runs || []).map(function(x) {
      return x && x.text || "";
    }).join("") : "";
    return (ps.status || "no status") + (ps.reason ? ": " + ps.reason : "") + (subText ? " (" + subText + ")" : "");
  }
  function visitorAge(state) {
    if (!state.visitor) return "none";
    if (!state.visitorAt) return "kept from before its age was noted";
    var h = (Date.now() - state.visitorAt) / 36e5;
    return h < 1 ? Math.round(h * 60) + " min old" : h < 48 ? Math.round(h) + " h old" : Math.round(h / 24) + " days old";
  }
  function signedIn() {
    try {
      return /(?:^|;\s*)(?:__Secure-[13]P)?S?APISID=/.test(document.cookie);
    } catch (e) {
      return false;
    }
  }
  function blockTest(state, t, id, who) {
    var client = Object.assign(
      {},
      t.client || { clientName: t.web || "", clientVersion: state.webVersion, hl: "en", gl: "US" },
      { visitorData: who }
    );
    var body = { videoId: id, context: { client: client }, contentCheckOk: true, racyCheckOk: true };
    if (t.embed) body.context.thirdParty = { embedUrl: "https://www.youtube.com/" };
    if (t.web && state.webSts) {
      body.playbackContext = { contentPlaybackContext: { html5Preference: "HTML5_PREF_WANTS", signatureTimestamp: state.webSts } };
    }
    var controller = new AbortController();
    var timer = setTimeout(function() {
      controller.abort();
    }, BLOCK_TEST_MS);
    return fetch("/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      credentials: "omit",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-youtube-client-name": t.id,
        "x-youtube-client-version": client.clientVersion,
        "x-goog-visitor-id": who
      },
      body: JSON.stringify(body)
    }).then(function(r) {
      if (!r.ok) throw new Error("YouTube answered " + r.status);
      return r.json();
    }).then(function(json) {
      var sd = json && json.streamingData || {};
      var all = (sd.adaptiveFormats || []).concat(sd.formats || []);
      var plain = all.filter(function(f) {
        return !!(f && f.url);
      }).length;
      var scrambled = all.filter(function(f) {
        return !!(f && !f.url && (f.signatureCipher || f.cipher));
      }).length;
      return playabilityText(json) + (all.length || sd.hlsManifestUrl ? ", " + all.length + " streams (" + plain + " with an address, " + scrambled + " scrambled), HLS " + (sd.hlsManifestUrl ? "yes" : "no") : ", no streams");
    }).catch(function(e) {
      return "failed (" + (controller.signal.aborted ? "no answer in " + BLOCK_TEST_MS / 1e3 + " s" : errorText(e)) + ")";
    }).finally(function() {
      clearTimeout(timer);
    });
  }
  function testBlock(state, req) {
    var id = String(req.id || "");
    var done = function() {
      state.send({ type: "block-tested" });
    };
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
      done();
      return;
    }
    var controller = new AbortController();
    var timer = setTimeout(function() {
      controller.abort();
    }, BLOCK_TEST_MS);
    fetchVisitor(state, controller.signal).catch(function(e) {
      state.log("Block test: no watch page (" + (controller.signal.aborted ? "no answer in " + BLOCK_TEST_MS / 1e3 + " s" : errorText(e)) + ").");
    }).then(function() {
      clearTimeout(timer);
      var who = state.visitor;
      state.log("Block test: " + id + ", signed in to YouTube here: " + (signedIn() ? "yes" : "no") + " (asked signed out), signature timestamp " + (state.webSts || "none") + ", client hints " + (navigator.userAgentData ? "yes" : "no") + ", user agent " + navigator.userAgent);
      return BLOCK_TESTS.reduce(function(before, t) {
        return before.then(function() {
          return blockTest(state, t, id, who);
        }).then(function(said) {
          state.log("Block test: " + t.name + ": " + said + ".");
        });
      }, Promise.resolve());
    }).then(done, function(e) {
      state.log("Block test: stopped (" + errorText(e) + ").");
      done();
    });
  }
  function loadScript(src) {
    return new Promise(function(resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = function() {
        resolve();
      };
      s.onerror = function() {
        s.remove();
        reject(new Error("Couldn't load " + src.replace(/\?.*/, "") + "."));
      };
      (document.head || document.documentElement).appendChild(s);
    });
  }
  function poTokens(state) {
    if (state.potTokens) return state.potTokens;
    var src = state.selfSrc.replace(/yt-resolve\.js(?=\?|$)/, "yt-potoken.js");
    if (!src || src === state.selfSrc) return Promise.reject(new Error("No address for yt-potoken.js."));
    state.potTokens = (window.FvpPoTokens ? Promise.resolve() : loadScript(src)).then(function() {
      if (!window.FvpPoTokens) throw new Error("yt-potoken.js has no FvpPoTokens.");
      return window.FvpPoTokens.create({
        fetch: function(u, i) {
          return fetch(u, i);
        },
        loadScript: loadScript,
        global: window,
        clientVersion: state.webVersion
      });
    });
    state.potTokens.catch(function() {
      state.potTokens = null;
    });
    return state.potTokens;
  }
  function potRetry(state, id, json, began) {
    var deadline = Math.min(Date.now() + POT_BUDGET_MS, began + INDEX_BUDGET_MS - POT_RESERVE_MS);
    if (deadline - Date.now() < POT_MIN_MS) {
      state.potNote(id, "no time left to try one");
      return Promise.resolve(json);
    }
    var t0 = Date.now();
    state.log("PO token: trying, with " + (deadline - t0) + " ms for it.");
    var controller = new AbortController();
    var timer;
    var who = state.visitor;
    var tried = poTokens(state).then(function(pt) {
      return pt.token(id, who, deadline);
    }).then(function(pot) {
      return playerRequest(state, id, { pot: pot, visitor: who, cookies: true, signal: controller.signal });
    });
    var late = new Promise(function(_, reject) {
      timer = setTimeout(function() {
        controller.abort();
        reject(new Error("it took too long"));
      }, deadline - Date.now());
    });
    return Promise.race([tried, late]).then(function(again) {
      var ps = again && again.playabilityStatus || {};
      var ok = ps.status === "OK";
      state.potNote(id, (ok ? "got past the bot check" : "tried, didn't help (" + (ps.reason || ps.status || "no answer") + ")") + " in " + (Date.now() - t0) + " ms");
      if (!ok) state.potOff = true;
      return ok ? again : json;
    }, function(e) {
      state.potOff = true;
      state.potNote(id, "tried, failed (" + errorText(e) + ") in " + (Date.now() - t0) + " ms, so not tried again this visit");
      return json;
    }).finally(function() {
      clearTimeout(timer);
    });
  }
  function keepPlayer(state, id, json) {
    var now = Date.now();
    Object.keys(state.playerCache).forEach(function(k) {
      if (now - state.playerCache[k].at >= PLAYER_CACHE_MS) delete state.playerCache[k];
    });
    delete state.playerCache[id];
    state.playerCache[id] = { at: now, json: json };
    var keys = Object.keys(state.playerCache);
    keys.sort(function(a, b) {
      return state.playerCache[a].at - state.playerCache[b].at;
    });
    while (keys.length > PLAYER_CACHE_MAX) {
      var oldest = keys.shift();
      if (oldest !== void 0) delete state.playerCache[oldest];
    }
  }
  function player(state, id, pot, began) {
    var cached = state.playerCache[id];
    if (cached && Date.now() - cached.at < PLAYER_CACHE_MS) return Promise.resolve(cached.json);
    var epoch = state.playerEpoch[id] || 0;
    return playerRequest(state, id).then(function(json) {
      var status = json && json.playabilityStatus && json.playabilityStatus.status;
      if (status !== "LOGIN_REQUIRED") return json;
      state.log(id + ": YouTube asked to sign in (" + playabilityText(json) + "), so a new visitor id is had and it is asked again.");
      return fetchVisitor(state).then(function() {
        return playerRequest(state, id);
      }, function() {
        return json;
      });
    }).then(function(json) {
      if (!isBotCheck(json)) return json;
      state.log(id + ": bot check (" + playabilityText(json) + "), visitor id " + visitorAge(state) + ", web client " + state.webVersion + ".");
      if (pot && !state.potOff) return potRetry(state, id, json, began);
      state.potNote(id, pot ? "not tried, as it didn't help earlier this visit" : "off (the youtube-po-token setting)");
      return json;
    }).then(function(json) {
      var status = json && json.playabilityStatus && json.playabilityStatus.status;
      if (status === "OK" && (state.playerEpoch[id] || 0) === epoch) keepPlayer(state, id, json);
      return json;
    });
  }

  // src/youtube/resolve-streams.ts
  function playlistFits(t) {
    return t.refs.length * (new TextEncoder().encode(String(t.u)).length + LINES_PER_REF) <= MAX_PLAYLIST;
  }
  function labelOf(f) {
    var q = parseInt(f.qualityLabel == null ? "" : String(f.qualityLabel), 10);
    return Number.isFinite(q) ? q : Number(f.height) || 0;
  }
  function hasRanges(f) {
    return !!(f && f.url && f.indexRange && f.initRange);
  }
  function videoChoices(formats, maxHeight) {
    var usable = formats.filter(function(f) {
      return hasRanges(f) && /^video\/mp4/.test(f.mimeType || "") && /avc1/.test(f.mimeType || "") && !(Number(f.width) < Number(f.height));
    });
    var ladder = QUALITIES.filter(function(q) {
      return q <= maxHeight;
    });
    if (!ladder.length) ladder = [QUALITIES[QUALITIES.length - 1]];
    var out = [];
    ladder.forEach(function(q) {
      var at = usable.filter(function(f) {
        return labelOf(f) === q;
      });
      at.sort(function(a, b) {
        return (Number(a.fps) || 0) - (Number(b.fps) || 0) || (Number(a.bitrate) || 0) - (Number(b.bitrate) || 0);
      });
      out = out.concat(at);
    });
    return out;
  }
  function audioMarks(f) {
    var x = "";
    try {
      x = new URL(String(f.url || "")).searchParams.get("xtags") || "";
    } catch (e) {
    }
    var acont = /(?:^|:)acont=([a-z-]+)/.exec(x);
    return { acont: acont ? acont[1] : "", isDefault: !!(f.audioTrack && f.audioTrack.audioIsDefault) };
  }
  function audioRank(f) {
    var k = audioMarks(f);
    if (k.acont === "original") return 0;
    if (k.isDefault && k.acont !== "dubbed" && k.acont !== "dubbed-auto" && k.acont !== "descriptive") return 1;
    if (!k.acont) return 2;
    return k.isDefault ? 3 : 4;
  }
  function audioTrackId(f) {
    return String(f && f.audioTrack && f.audioTrack.id || "");
  }
  function audioChoice(formats, want) {
    var aac = formats.filter(function(f) {
      return Number(f.itag) === 140 && hasRanges(f);
    });
    var ranked = aac.map(function(f, i) {
      return { f: f, i: i, r: audioRank(f) };
    });
    ranked.sort(function(x, y) {
      return x.r - y.r || (x.f.isDrc ? 1 : 0) - (y.f.isDrc ? 1 : 0) || x.i - y.i;
    });
    var best = ranked.map(function(x) {
      return x.f;
    });
    var chosen = want === "-" ? best.filter(function(f) {
      return !audioTrackId(f);
    })[0] || null : want ? best.filter(function(f) {
      return audioTrackId(f) === want;
    })[0] : null;
    var named = best.some(function(f) {
      return !!audioTrackId(f);
    });
    var idOf = function(f) {
      return f ? audioTrackId(f) || (named ? "-" : "") : "";
    };
    var seen = {};
    var tracks = [];
    best.forEach(function(f) {
      var id = idOf(f);
      if (!id || seen[id]) return;
      seen[id] = true;
      var marks = audioMarks(f);
      var name = f.audioTrack && f.audioTrack.displayName ? f.audioTrack.displayName : marks.acont === "original" || id === "-" ? "Original" : id;
      tracks.push({ id: id, name: String(name).slice(0, 80), original: marks.acont === "original" });
    });
    var a = chosen || best[0];
    var streamsOf = function(f) {
      return f ? best.filter(function(g) {
        return audioTrackId(g) === audioTrackId(f);
      }) : [];
    };
    var own = streamsOf(a);
    var usual = chosen && best[0] && audioTrackId(best[0]) !== audioTrackId(chosen) ? streamsOf(best[0]) : [];
    var others = best.filter(function(f) {
      return !!(a && audioTrackId(f) !== audioTrackId(a) && (!usual.length || audioTrackId(f) !== audioTrackId(best[0])));
    });
    var mine = own.slice(0, usual.length || others.length ? 3 : 4);
    var alts = Object.assign(mine.concat(usual, others).slice(0, 4), {
      usualAt: usual.length ? mine.length : -1,
      otherAt: !usual.length && others.length ? mine.length : -1
    });
    return { a: a, alts: alts, tracks: tracks.length > 1 ? tracks : [], id: idOf(a), idOf: idOf };
  }
  function track(f, sidx, video) {
    var codecs = /codecs="([^"]+)"/.exec(f.mimeType || "");
    var initRange = f.initRange;
    var indexRange = f.indexRange;
    var t = {
      u: String(f.url || ""),
      init: [Number(initRange.start), Number(initRange.end)],
      idx: [Number(indexRange.start), Number(indexRange.end)],
      codecs: codecs ? codecs[1].replace(/\s+/g, "") : video ? "avc1.4d401f" : "mp4a.40.2",
      bw: Number(f.bitrate) || 0,
      first: sidx.first,
      refs: sidx.refs
    };
    if (video) {
      t.w = Number(f.width) || 0;
      t.h = Number(f.height) || 0;
    }
    return t;
  }
  function pack(spec) {
    if (typeof CompressionStream !== "function") return Promise.reject(new Error("This browser can't compress the stream's details."));
    var stream = new Blob([JSON.stringify(spec)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Response(stream).arrayBuffer().then(function(buf) {
      var bytes = new Uint8Array(buf);
      var bin = "";
      for (var i = 0; i < bytes.length; i += 32768) {
        var end = Math.min(i + 32768, bytes.length);
        var chunk = [];
        for (var j = i; j < end; j++) chunk.push(bytes[j]);
        bin += String.fromCharCode.apply(null, chunk);
      }
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    });
  }
  function joinRefs(refs, k) {
    if (k <= 1) return refs;
    var out = [];
    for (var i = 0; i < refs.length; i += k) {
      var size = 0;
      var ms = 0;
      for (var j = i; j < Math.min(i + k, refs.length); j++) {
        size += refs[j][0];
        ms += refs[j][1];
      }
      out.push([size, ms]);
    }
    return out;
  }
  function packToFit(spec, log, i) {
    var idx = i || 0;
    var k = JOINS[idx];
    var joined = {
      v: Object.assign({}, spec.v, { refs: joinRefs(spec.v.refs, k) }),
      a: Object.assign({}, spec.a, { refs: joinRefs(spec.a.refs, k) }),
      durMs: spec.durMs
    };
    var fits = joined.v.refs.length <= MAX_REFS && joined.a.refs.length <= MAX_REFS && playlistFits(joined.v) && playlistFits(joined.a) && new TextEncoder().encode(JSON.stringify(joined)).length <= MAX_UNPACKED;
    return (fits ? pack(joined) : Promise.resolve(null)).then(function(m) {
      if (m && m.length <= MAX_PARAM) {
        if (k > 1) log("Joined each " + k + " fragments to fit.");
        return m;
      }
      if (idx + 1 >= JOINS.length) throw new Error("It's too long to play on the world's video player.");
      return packToFit(spec, log, idx + 1);
    });
  }
  function ipFamily(u) {
    var ip = "";
    try {
      ip = new URL(String(u || "")).searchParams.get("ip") || "";
    } catch (e) {
    }
    return ip.indexOf(":") >= 0 ? 6 : /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? 4 : 0;
  }

  // src/youtube/resolve-sidx.ts
  function parseSidx(buf, idxStart) {
    var dv = new DataView(buf);
    var off = 0;
    while (off + 8 <= dv.byteLength) {
      var size = dv.getUint32(off);
      var type = String.fromCharCode(dv.getUint8(off + 4), dv.getUint8(off + 5), dv.getUint8(off + 6), dv.getUint8(off + 7));
      if (type === "sidx") break;
      if (size < 8) return null;
      off += size;
    }
    if (off + 8 > dv.byteLength) return null;
    var boxSize = dv.getUint32(off);
    if (boxSize < 8 || off + boxSize > dv.byteLength) return null;
    var q = off + 8;
    var version = dv.getUint8(q);
    q += 8;
    var timescale = dv.getUint32(q);
    q += 4;
    if (!timescale) return null;
    var firstOffset;
    if (version === 0) {
      q += 4;
      firstOffset = dv.getUint32(q);
      q += 4;
    } else {
      q += 8;
      firstOffset = Number(dv.getBigUint64(q));
      q += 8;
    }
    q += 2;
    var count = dv.getUint16(q);
    q += 2;
    var refs = [];
    for (var i = 0; i < count && q + 12 <= off + boxSize; i++) {
      if (dv.getUint32(q) >>> 31) return null;
      refs.push([dv.getUint32(q) & 2147483647, Math.max(1, Math.round(dv.getUint32(q + 4) * 1e3 / timescale))]);
      q += 12;
    }
    return refs.length && refs.length === count ? { first: idxStart + off + boxSize + firstOffset, refs: refs } : null;
  }
  function fallbackUrl(url) {
    try {
      var u = new URL(String(url || ""));
      var p = u.searchParams;
      var next = String(p.get("mn") || "").split(",")[1];
      var fvip = p.get("fvip");
      if (!next || !/^[a-z0-9-]+$/i.test(next) || !/^\d+$/.test(fvip || "") || p.get("fallback_count")) return null;
      u.hostname = "rr" + fvip + "---" + next + ".googlevideo.com";
      p.set("fallback_count", "1");
      return u.href;
    } catch (e) {
      return null;
    }
  }
  function redirectTarget(buf, range) {
    var head = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
    var headStr = "";
    for (var i = 0; i < head.length; i++) headStr += String.fromCharCode(head[i]);
    if (headStr !== "https://") return null;
    var u;
    try {
      u = new URL(new TextDecoder().decode(buf).trim());
    } catch (e) {
      return null;
    }
    if (u.protocol !== "https:" || !/\.googlevideo\.com$/i.test(u.hostname) || u.pathname !== "/videoplayback") return null;
    var named = u.searchParams.get("range");
    if (named && named !== range) throw new Error("The stream index moved to another byte range (" + named + ").");
    if (!named) u.searchParams.set("range", range);
    if (!u.searchParams.get("alr")) u.searchParams.set("alr", "yes");
    return u.href;
  }
  function readIndexOnce(f, deadline, log) {
    var indexRange = f.indexRange;
    var start = Number(indexRange.start);
    var end = Number(indexRange.end);
    var range = start + "-" + end;
    var controller = new AbortController();
    var wait = Math.max(INDEX_MIN_MS, Math.min(INDEX_TIMEOUT_MS, (deadline || Infinity) - Date.now()));
    var timer = setTimeout(function() {
      controller.abort();
    }, wait);
    function ask(url, hops) {
      return fetch(url, { credentials: "omit", signal: controller.signal }).then(function(r) {
        if (!r.ok) throw new Error("The stream index answered " + r.status + ".");
        return r.arrayBuffer();
      }).then(function(buf) {
        var next = redirectTarget(buf, range);
        if (!next) return buf;
        if (hops >= MAX_HOPS) throw new Error("The stream was sent on too many times.");
        log("The stream index is on another server (" + new URL(next).hostname + "), asking it there.");
        return ask(next, hops + 1);
      });
    }
    var baseUrl = String(f.url || "");
    var first = baseUrl + (/[?&]alr=/.test(baseUrl) ? "" : "&alr=yes") + "&range=" + range;
    return ask(first, 0).then(function(buf) {
      var sidx = parseSidx(buf, start);
      if (!sidx) throw new Error("Couldn't read the stream's index.");
      return sidx;
    }).finally(function() {
      clearTimeout(timer);
    });
  }
  function readIndex(f, deadline, log, retried) {
    return readIndexOnce(f, deadline, log).catch(function(e) {
      if (retried || isAbortError(e) || deadline - Date.now() < INDEX_MIN_MS + 400) throw e;
      var next = fallbackUrl(f.url);
      log("The stream index failed (" + errorText(e) + "), asking " + (next ? "its next server" : "again") + ".");
      if (!next) return new Promise(function(r) {
        setTimeout(r, 400);
      }).then(function() {
        return readIndex(f, deadline, log, true);
      });
      var nextUrl = next;
      var g = Object.assign({}, f, { url: nextUrl });
      return readIndex(g, deadline, log, true).then(function(sidx) {
        f.url = nextUrl;
        return sidx;
      });
    });
  }
  function firstVideo(choices, deadline, log, i) {
    var idx = i || 0;
    var f = choices[idx];
    return readIndex(f, deadline, log).then(function(sidx) {
      return { f: f, sidx: sidx };
    }, function(e) {
      if (idx + 1 >= Math.min(choices.length, 4) || deadline - Date.now() < INDEX_MIN_MS) throw e;
      log("Trying another stream (" + (labelOf(choices[idx + 1]) || "?") + "p) instead.");
      return firstVideo(choices, deadline, log, idx + 1);
    });
  }
  function firstAudio(alts, deadline, log, i) {
    var idx = i || 0;
    if (alts.reserve === void 0) alts.reserve = alts.usualAt > 0 || alts.otherAt > 0 && deadline - Date.now() >= INDEX_TIMEOUT_MS + USUAL_RESERVE_MS;
    var at = alts.usualAt > 0 ? alts.usualAt : alts.otherAt > 0 && alts.reserve ? alts.otherAt : -1;
    var until = function(k) {
      return at > 0 && k < at ? deadline - USUAL_RESERVE_MS : deadline;
    };
    if (idx === 0 && alts.usualAt > 0 && until(0) - Date.now() < INDEX_MIN_MS && deadline - Date.now() >= INDEX_MIN_MS) idx = alts.usualAt;
    var f = alts[idx];
    return readIndex(f, until(idx), log).then(function(sidx) {
      return { f: f, sidx: sidx };
    }, function(e) {
      var next = idx + 1;
      if (at > 0 && next < at && until(next) - Date.now() < INDEX_MIN_MS) next = at;
      if (next >= Math.min(alts.length, 4) || until(next) - Date.now() < INDEX_MIN_MS) throw e;
      log("Trying another sound stream instead.");
      return firstAudio(alts, deadline, log, next);
    });
  }

  // src/youtube/yt-resolve.ts
  function startYtResolve() {
    if (window.__fvpYtResolve) return;
    window.__fvpYtResolve = true;
    function send(msg) {
      msg.from = "yt-resolve";
      var json = JSON.stringify(msg);
      var tries = 0;
      (function attempt() {
        if (window.O && typeof window.O.sendMessage === "function") {
          try {
            window.O.sendMessage("app", json);
          } catch (e) {
            try {
              console.log("[yt-resolve] Could not send: " + e);
            } catch (err) {
            }
          }
          return;
        }
        if (++tries < 400) setTimeout(attempt, 50);
      })();
    }
    function log(msg) {
      try {
        console.log("[yt-resolve] " + msg);
      } catch (e) {
      }
      send({ type: "log", text: String(msg).slice(0, 500) });
    }
    var pageErrors = 0;
    window.addEventListener("error", function(e) {
      if (++pageErrors > 20) return;
      log("Page error: " + (e && e.message || "unknown") + (e && e.filename ? " (" + String(e.filename).replace(/\?.*/, "") + ":" + e.lineno + ")" : ""));
    });
    window.addEventListener("unhandledrejection", function(e) {
      if (++pageErrors > 20) return;
      var r = e && e.reason;
      log("Unhandled: " + errorText(r));
    });
    var cs = document.currentScript;
    var selfSrc = cs && "src" in cs && cs.src || "";
    var state = {
      playerCache: {},
      playerEpoch: {},
      captionCache: {},
      visitor: "",
      visitorAt: 0,
      selfSrc: selfSrc,
      webVersion: DEFAULT_WEB_VERSION,
      webSts: 0,
      potOff: false,
      potTokens: null,
      potWhy: {},
      send: send,
      log: log,
      potNote: function(id, text) {
        state.potWhy[id] = text;
        log("PO token: " + text);
      }
    };
    function fail(n, reason, extra) {
      var msg = { type: "result", n: n, ok: false, reason: reason };
      if (extra) {
        if (extra.unplayable !== void 0) msg.unplayable = extra.unplayable;
        if (extra.live !== void 0) msg.live = extra.live;
        if (extra.shorts !== void 0) msg.shorts = extra.shorts;
        if (extra.botCheck !== void 0) msg.botCheck = extra.botCheck;
        if (extra.pot !== void 0) msg.pot = extra.pot;
      }
      send(msg);
    }
    function resolve(req) {
      var n = req.n;
      var id = String(req.id || "");
      var maxHeight = Number(req.maxHeight) || 1080;
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
        fail(n, "Not a YouTube video id.");
        return;
      }
      if (req.fresh) {
        delete state.playerCache[id];
        state.playerEpoch[id] = (state.playerEpoch[id] || 0) + 1;
      }
      var began = Date.now();
      player(state, id, req.pot !== false, began).then(function(json) {
        var ps = json && json.playabilityStatus || {};
        if (ps.status !== "OK") {
          if (!isBotCheck(json)) log(id + ": YouTube won't give it: " + playabilityText(json) + ".");
          var extra = { unplayable: true };
          if (isBotCheck(json)) {
            extra.botCheck = true;
            extra.pot = state.potWhy[id] || "";
          }
          fail(n, ps.reason || ps.status || "YouTube didn't say why.", extra);
          return;
        }
        var details = json.videoDetails || {};
        if (details.isLive || details.isUpcoming) {
          fail(n, "Live streams play in the browser.", { live: true });
          return;
        }
        var formats = json.streamingData && json.streamingData.adaptiveFormats || [];
        var choices = videoChoices(formats, maxHeight);
        var v = choices[0];
        var sound = audioChoice(formats, String(req.audio || ""));
        var a = sound.a;
        var capsWant = String(req.caps || "");
        if (!v || !a) {
          var tall = formats.some(function(f) {
            return /^video\//.test(f.mimeType || "") && Number(f.width) < Number(f.height);
          });
          fail(n, tall ? "It's a vertical video (a Short)." : "YouTube gave no H.264 and AAC streams for it.", { shorts: tall });
          return;
        }
        var capsEntry = captionsFor(state, id, json, capsWant);
        var capPick = capsEntry.pick;
        var caps = capsEntry.p.then(function(cues) {
          return { cues: cues || [], late: cues === null };
        });
        var deadline = began + INDEX_BUDGET_MS;
        if (deadline - Date.now() < INDEX_MIN_MS) throw new Error("YouTube took too long to answer.");
        return Promise.all([firstVideo(choices, deadline, log), firstAudio(sound.alts, deadline, log)]).then(function(idx) {
          var late = new Promise(function(r) {
            setTimeout(function() {
              r({ cues: [], late: true });
            }, CAPTIONS_GRACE_MS);
          });
          return Promise.race([caps, late]).then(function(c) {
            return [idx[0], idx[1], c.cues, !!c.late];
          });
        }).then(function(idx) {
          v = idx[0].f;
          a = idx[1].f;
          var spec = {
            v: track(v, idx[0].sidx, true),
            a: track(a, idx[1].sidx, false),
            durMs: Number(v.approxDurationMs) || Number(a.approxDurationMs) || 0
          };
          return packToFit(spec, log).then(function(m) {
            send({
              type: "result",
              n: n,
              ok: true,
              m: m,
              title: details.title || "",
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
            if (idx[3]) caps.then(function(c) {
              if (!c.late) send({ type: "captions", n: n, id: id, cues: c.cues });
            });
          });
        });
      }).catch(function(e) {
        log(id + ": the lookup failed: " + errorText(e) + " (after " + (Date.now() - began) + " ms).");
        fail(n, errorText(e));
      });
    }
    function captionsOnly(req) {
      var n = req.n;
      var id = String(req.id || "");
      var want = String(req.caps || "");
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
        fail(n, "Not a YouTube video id.");
        return;
      }
      player(state, id, req.pot !== false, Date.now()).then(function(json) {
        var ps = json && json.playabilityStatus || {};
        if (ps.status !== "OK") {
          fail(n, ps.reason || ps.status || "YouTube didn't say why.");
          return;
        }
        if (want && !captionTrackList(json).some(function(t) {
          return captionTrackId(t) === want;
        })) {
          fail(n, "The video doesn't have those captions now.");
          return;
        }
        var entry = captionsFor(state, id, json, want);
        if (entry.pick && !/^(https:\/\/www\.youtube\.com)?\/api\/timedtext\?/.test(String(entry.pick && entry.pick.baseUrl || ""))) {
          fail(n, "Those captions can't be had.");
          return;
        }
        return entry.p.then(function(cues) {
          if (cues === null) {
            fail(n, "The captions didn't come.");
            return;
          }
          send({ type: "result", n: n, ok: true, cues: cues, caption: captionTrackId(entry.pick) });
        });
      }).catch(function(e) {
        fail(n, errorText(e));
      });
    }
    window.addEventListener("bsmessage", function(e) {
      var msg;
      try {
        var detail = e.detail;
        if (!detail || typeof detail.message !== "string") return;
        msg = JSON.parse(detail.message);
      } catch (err) {
        return;
      }
      if (msg && msg.type === "resolve") resolve(msg);
      else if (msg && msg.type === "captions-for") captionsOnly(msg);
      else if (msg && msg.type === "test-block") testBlock(state, msg);
    });
    try {
      state.visitor = localStorage.getItem(VISITOR_KEY) || "";
    } catch (e) {
    }
    try {
      state.webVersion = localStorage.getItem(WEB_VERSION_KEY) || state.webVersion;
    } catch (e) {
    }
    try {
      state.visitorAt = Number(localStorage.getItem(VISITOR_AT_KEY)) || 0;
    } catch (e) {
    }
    log("Started: " + (state.visitor ? "a visitor id kept on this device, " + visitorAge(state) : "no visitor id kept, so one is had") + ", web client " + state.webVersion + ".");
    (state.visitor ? Promise.resolve(state.visitor) : fetchVisitor(state)).catch(function(e) {
      log("No visitor id: " + errorText(e));
    }).then(function() {
      send({ type: "ready" });
      window.__fvpYtHello = function() {
        send({ type: "ready" });
      };
    });
  }
  startYtResolve();
})();
