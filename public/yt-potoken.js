// Generated from src/youtube/ by `npm run build`. Do not edit directly.

(function(root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FvpPoTokens = factory();
})(typeof self !== "undefined" ? self : this, function() {
  return (function() {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = function(target, all) {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = function(to, from, except, desc) {
    if (from && typeof from === "object" || typeof from === "function")
      for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
        key = keys[i];
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: function(k) {
            return from[k];
          }.bind(null, key), enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
    return to;
  };
  var __toCommonJS = function(mod) {
    return __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  };

  // src/youtube/yt-potoken.ts
  var yt_potoken_exports = {};
  __export(yt_potoken_exports, {
    FvpPoTokens: function() {
      return FvpPoTokens;
    }
  });

  // src/youtube/potoken-b64.ts
  function b64ToBytes(s) {
    "use strict";
    var normalized = String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/\./g, "=");
    while (normalized.length % 4) normalized += "=";
    var bin = atob(normalized);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64url(u) {
    "use strict";
    var bin = "";
    for (var i = 0; i < u.length; i += 32768) {
      var end = Math.min(i + 32768, u.length);
      var chunk = [];
      for (var j = i; j < end; j++) chunk.push(u[j]);
      bin += String.fromCharCode.apply(null, chunk);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_");
  }

  // src/youtube/potoken-minter.ts
  var REQUEST_KEY = "O43z0dpjhgX20SCx4KAo";
  var API_KEY = "AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw";
  var GENERATE_IT = "https://www.youtube.com/api/jnn/v1/GenerateIT";
  var INTERPRETER = /^https:\/\/www\.google\.com\/js\/th\/[A-Za-z0-9_-]+\.js$/;
  var REFRESH_MARGIN_MS = 10 * 60 * 1e3;
  var DEFAULT_TTL_S = 6 * 60 * 60;
  var MAX_VISITORS = 4;
  var MAX_TOKENS = 50;
  function create(env) {
    "use strict";
    var now = env.now || Date.now;
    var minters = {};
    var tokens = {};
    function by(deadline, p) {
      var ms = deadline - now();
      if (!(ms > 0)) {
        Promise.resolve(p).catch(function() {
        });
        return Promise.reject(new Error("No time left for a PO token."));
      }
      var timer;
      return Promise.race([
        p,
        new Promise(function(_, reject) {
          timer = setTimeout(function() {
            reject(new Error("The PO token took too long."));
          }, ms);
        })
      ]).finally(function() {
        clearTimeout(timer);
      });
    }
    function fetchJson(url, init, deadline) {
      var controller = typeof AbortController === "function" ? new AbortController() : null;
      var timer = controller ? setTimeout(function() {
        if (controller) controller.abort();
      }, Math.max(0, deadline - now())) : null;
      return env.fetch(url, Object.assign({ credentials: "omit", signal: controller ? controller.signal : null }, init)).then(function(r) {
        if (!r.ok) throw new Error(url.replace(/\?.*/, "") + " answered " + r.status + ".");
        return r.json();
      }).finally(function() {
        if (timer) clearTimeout(timer);
      });
    }
    function challenge(visitor, deadline) {
      return fetchJson("/youtubei/v1/att/get?prettyPrint=false", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-youtube-client-name": "1",
          "x-youtube-client-version": env.clientVersion,
          "x-goog-visitor-id": visitor
        },
        body: JSON.stringify({
          context: { client: { clientName: "WEB", clientVersion: env.clientVersion, hl: "en", gl: "US", visitorData: visitor } },
          engagementType: "ENGAGEMENT_TYPE_UNBOUND"
        })
      }, deadline).then(function(json) {
        var payload = json && typeof json === "object" ? json : {};
        var c = payload.bgChallenge || {};
        var url = String((c.interpreterUrl || {}).privateDoNotAccessOrElseTrustedResourceUrlWrappedValue || "");
        if (url.indexOf("//") === 0) url = "https:" + url;
        if (!INTERPRETER.test(url)) throw new Error("No usable BotGuard challenge.");
        if (!/^[A-Za-z_$][\w$]*$/.test(String(c.globalName || "")) || !c.program) throw new Error("No usable BotGuard challenge.");
        return { url: url, program: c.program, globalName: c.globalName };
      });
    }
    function runBotGuard(c, deadline) {
      return env.loadScript(c.url).then(function() {
        if (!(deadline - now() > 0)) throw new Error("No time left for a PO token.");
        var globalRecord = env.global;
        var vm = globalRecord[c.globalName];
        if (!vm || typeof vm.a !== "function") throw new Error("BotGuard didn't start.");
        var startVm = vm.a;
        return new Promise(function(resolve, reject) {
          var done = false;
          startVm.call(vm, c.program, function(asyncSnapshot) {
            if (done) return;
            done = true;
            if (typeof asyncSnapshot !== "function") {
              reject(new Error("BotGuard didn't start."));
              return;
            }
            var out = [];
            try {
              asyncSnapshot(function(response) {
                if (typeof out[0] !== "function" || !response) reject(new Error("BotGuard gave no minter."));
                else resolve({ response: response, getMinter: out[0] });
              }, [void 0, void 0, out, void 0]);
            } catch (e) {
              reject(e);
            }
          }, true, void 0, function() {
          }, [[], []]);
        });
      });
    }
    function newMinter(visitor, deadline) {
      return challenge(visitor, deadline).then(function(c) {
        return by(deadline, runBotGuard(c, deadline));
      }).then(function(bg) {
        return fetchJson(GENERATE_IT, {
          method: "POST",
          headers: {
            "content-type": "application/json+protobuf",
            "x-goog-api-key": API_KEY,
            "x-user-agent": "grpc-web-javascript/0.1"
          },
          body: JSON.stringify([REQUEST_KEY, bg.response])
        }, deadline).then(function(it) {
          if (!Array.isArray(it) || typeof it[0] !== "string" || !it[0]) throw new Error("YouTube gave no integrity token.");
          var ttl = Number(it[1]) > 0 ? Number(it[1]) : DEFAULT_TTL_S;
          return Promise.resolve(bg.getMinter(b64ToBytes(it[0]))).then(function(minter) {
            if (typeof minter !== "function") throw new Error("BotGuard gave no minter.");
            return { minter: minter, until: now() + ttl * 1e3 - REFRESH_MARGIN_MS };
          });
        });
      });
    }
    function minterFor(visitor, deadline) {
      var kept = minters[visitor];
      if (kept && kept.minter && kept.until > now()) return kept.minter;
      var entry = { until: Infinity };
      var minterPromise = by(deadline, newMinter(visitor, deadline)).then(function(m) {
        entry.until = m.until;
        return m;
      }, function(e) {
        if (minters[visitor] === entry) delete minters[visitor];
        throw e;
      });
      entry.minter = minterPromise;
      minters[visitor] = entry;
      var keys = Object.keys(minters);
      while (keys.length > MAX_VISITORS) {
        var oldest = keys.shift();
        if (oldest !== void 0) delete minters[oldest];
      }
      return minterPromise;
    }
    function token(videoId, visitor, deadline) {
      var key = visitor + " " + videoId;
      var kept = tokens[key];
      if (kept && kept.until > now()) return Promise.resolve(kept.token);
      return by(deadline, minterFor(visitor, deadline).then(function(m) {
        return Promise.resolve(m.minter(new TextEncoder().encode(videoId))).then(function(bytes) {
          if (!bytes || !bytes.length) throw new Error("BotGuard minted nothing.");
          var t = bytesToB64url(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
          tokens[key] = { token: t, until: m.until };
          var keys = Object.keys(tokens);
          while (keys.length > MAX_TOKENS) {
            var oldest = keys.shift();
            if (oldest !== void 0) delete tokens[oldest];
          }
          return t;
        });
      }));
    }
    return { token: token };
  }

  // src/youtube/yt-potoken.ts
  var FvpPoTokens = {
    create: create,
    b64ToBytes: b64ToBytes,
    bytesToB64url: bytesToB64url
  };
  return __toCommonJS(yt_potoken_exports);
})().FvpPoTokens;
});
