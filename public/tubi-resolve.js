// Generated from src/tubi/ by `npm run build`. Do not edit directly.

(function() {
  if (window.__fvpTubiResolve) return;
  // src/tubi/resolve-constants.ts
  var MAX_RESULTS = 40;
  var MAX_EPISODES = 300;
  var EPISODES_AT_ONCE = 4;
  var SERIES_DEADLINE_MS = 6e4;
  var SERIES_BUDGET_MS = 85e3;
  var PAGE_TIMEOUT_MS = 15e3;
  var SEARCH_TIMEOUT_MS = 2e4;
  function clean(s, max) {
    return String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 200);
  }
  function httpsUrl(u) {
    var str = String(u || "");
    return str.indexOf("//") === 0 ? "https:" + str : str;
  }
  function parseLength(text) {
    var m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i.exec(String(text || "").trim());
    if (!m || !m[1] && !m[2]) return 0;
    return ((Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60) * 1e3;
  }
  function errorText(e) {
    if (e && (typeof e === "object" || typeof e === "function") && "message" in e) {
      var m = e.message;
      if (m) return String(m);
    }
    return String(e);
  }

  // src/tubi/resolve-pages.ts
  function seasonsOf(html) {
    var start = html.indexOf("window.__REACT_QUERY_STATE__=");
    if (start < 0) return null;
    var end = html.indexOf("<\/script>", start);
    try {
      var body = html.slice(start + "window.__REACT_QUERY_STATE__=".length, end).trim().replace(/;\s*$/, "").replace(/([:[,])undefined(?=[,}\]])/g, "$1null");
      var parsed = JSON.parse(body);
      var queries = parsed.queries || [];
      for (var i = 0; i < queries.length; i++) {
        var q = queries[i];
        if (q && q.queryKey && q.queryKey[0] === "seriesPaginationInfo") {
          var seasons = q.state && q.state.data && q.state.data.seasons;
          return Array.isArray(seasons) ? seasons : null;
        }
      }
    } catch (e) {
    }
    return null;
  }
  function pageData(path, timeoutMs) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = 0;
    var expired = new Promise(function(_resolve, reject) {
      timer = setTimeout(function() {
        try {
          if (ctrl) ctrl.abort();
        } catch (e) {
        }
        reject(new Error("Tubi didn't answer in time."));
      }, Math.max(1, timeoutMs || PAGE_TIMEOUT_MS));
    });
    var read = fetch("/" + path, { credentials: "omit", signal: ctrl ? ctrl.signal : void 0 }).then(function(res) {
      if (res.status === 404) throw new Error("That Tubi page doesn't exist (or isn't available here).");
      if (!res.ok) throw new Error("Tubi answered " + res.status + ".");
      return res.text();
    }).then(function(html) {
      var start = html.indexOf("window.__data=");
      if (start < 0) throw new Error("Couldn't read that Tubi page here.");
      var end = html.indexOf("<\/script>", start);
      var body = html.slice(start + "window.__data=".length, end).trim().replace(/;\s*$/, "").replace(/:undefined(?=[,}\]])/g, ":null");
      var data = JSON.parse(body);
      if (/^series\//.test(path)) data.fvpSeasons = seasonsOf(html);
      return data;
    });
    return Promise.race([read, expired]).then(
      function(data) {
        clearTimeout(timer);
        return data;
      },
      function(e) {
        clearTimeout(timer);
        throw e;
      }
    );
  }
  function ratings(c) {
    return (c && c.ratings || []).map(function(r) {
      return clean(r && (r.value || r.code), 20);
    }).filter(Boolean);
  }
  function picture(c) {
    var list = c && (c.thumbnails || c.landscape_images || c.posterarts) || [];
    return httpsUrl(list[0] || "");
  }
  function lookupStream(send, n, kind, id) {
    pageData((kind === "episode" ? "tv-shows/" : "movies/") + id).then(function(data) {
      var c = data.video && data.video.byId && data.video.byId[id];
      if (!c) throw new Error("That Tubi video isn't available here.");
      var content = c;
      var plain = (content.video_resources || []).filter(function(r) {
        return !!(r && r.manifest && r.manifest.url && /^hls/i.test(r.type || "") && !/widevine|playready|fairplay|drm/i.test(r.type || "") && !r.license_server);
      });
      var pick = plain.filter(function(r) {
        return /264|avc/i.test(r.codec || "");
      })[0] || plain.filter(function(r) {
        return !/265|hevc/i.test(r.codec || "");
      })[0] || plain[0];
      if (!pick) throw new Error(content.needs_login ? "Tubi only plays this one for signed-in viewers." : "Tubi only offers this one with copy protection, which can't play here.");
      var pickUrl = String(pick.manifest && pick.manifest.url || "");
      var sid = String(content.series_id || "").replace(/^0/, "");
      var series = /^\d{1,12}$/.test(sid) ? pageData("series/" + sid).then(function(d) {
        var b = d.video && d.video.byId || {};
        var s = b["0" + sid] || b[sid];
        return s ? ratings(s) : null;
      }, function() {
        return null;
      }) : Promise.resolve(kind === "episode" ? null : void 0);
      return series.then(function(seriesRatings) {
        var msg = {
          type: "result",
          n: n,
          ok: true,
          url: pickUrl,
          title: clean(content.title, 200),
          duration: Math.round(Number(content.duration) || 0) * 1e3,
          thumbnail: picture(content),
          ratings: ratings(content)
        };
        if (seriesRatings !== void 0) msg.seriesRatings = seriesRatings;
        send(msg);
      });
    }).catch(function(e) {
      send({ type: "result", n: n, ok: false, reason: errorText(e) });
    });
  }
  function createSeriesLookup(send) {
    var episodes = {};
    function episode(id) {
      if (!episodes[id]) {
        episodes[id] = pageData("tv-shows/" + id).then(function(data) {
          var c = data.video && data.video.byId && data.video.byId[id];
          if (!c) throw new Error("That Tubi episode isn't available here.");
          return c;
        });
        episodes[id].catch(function() {
          delete episodes[id];
        });
      }
      return episodes[id];
    }
    return function series(n, id, season) {
      var started = Date.now();
      function left() {
        return started + SERIES_BUDGET_MS - Date.now();
      }
      pageData("series/" + id, Math.min(PAGE_TIMEOUT_MS, left())).then(function(data) {
        var byId = data.video && data.video.byId || {};
        var s = byId["0" + id] || byId[id];
        if (!s) throw new Error("That Tubi series isn't available here.");
        function num(v, fallback2) {
          return v != null && isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : fallback2;
        }
        var fallback = !(data.fvpSeasons && data.fvpSeasons.length);
        var sourceSeasons = fallback ? s.seasons || [] : data.fvpSeasons || [];
        var listed = sourceSeasons.map(function(x, i2) {
          return {
            n: num(x.number, 1e3 + i2),
            eps: (x.episodes || []).map(function(ep, k) {
              var known = byId[String(ep.id || "")] || {};
              return {
                id: String(ep.id || ""),
                num: num(ep.num != null ? ep.num : ep.episode_number != null ? ep.episode_number : known.episode_number, 1e3 + k)
              };
            }).filter(function(ep) {
              return /^\d{1,12}$/.test(ep.id);
            })
          };
        }).sort(function(a, b) {
          return a.n - b.n;
        });
        var seasons = season != null ? listed.filter(function(x) {
          return x.n === season;
        }) : listed;
        if (season != null && !seasons.length) throw new Error("That Tubi series has no season " + season + " here.");
        var wanted = [];
        var truncated = false;
        seasons.forEach(function(x) {
          x.eps.slice().sort(function(a, b) {
            return a.num - b.num;
          }).forEach(function(ep) {
            if (wanted.length < MAX_EPISODES) wanted.push({ season: x.n, ep: ep });
            else truncated = true;
          });
        });
        var items = new Array(wanted.length);
        var partial = fallback;
        var late = false;
        var next = 0;
        function entry(k, c) {
          var w = wanted[k];
          var title = c ? clean(c.title, 150) : "";
          if (!/^S\d+\s*:?\s*E\d+/i.test(title) && w.season < 1e3 && w.ep.num < 1e3) {
            title = "S" + String(w.season).padStart(2, "0") + ":E" + String(w.ep.num).padStart(2, "0") + (title ? " - " + title : "");
          }
          return {
            title: title || "Tubi episode",
            thumbnail: c ? picture(c) : "",
            duration: c ? Math.max(0, Math.round(Number(c.duration) || 0)) * 1e3 : 0,
            link: "https://tubitv.com/tv-shows/" + w.ep.id,
            // Without its details, the series' own rating stands for it.
            ratings: c ? ratings(c) : null
          };
        }
        function worker() {
          if (late || next >= wanted.length) return Promise.resolve();
          var k = next++;
          var known = byId[wanted[k].ep.id];
          return (known ? Promise.resolve(known) : episode(wanted[k].ep.id)).then(
            function(c) {
              return c;
            },
            function() {
              partial = true;
              return null;
            }
          ).then(function(c) {
            if (!late) items[k] = entry(k, c);
            return worker();
          });
        }
        var workers = [];
        for (var i = 0; i < EPISODES_AT_ONCE; i++) workers.push(worker());
        var timer;
        return Promise.race([
          Promise.all(workers),
          new Promise(function(resolve) {
            timer = setTimeout(resolve, Math.max(0, Math.min(SERIES_DEADLINE_MS, left())));
          })
        ]).then(function() {
          clearTimeout(timer);
          late = true;
          var finalItems = [];
          for (var k = 0; k < items.length; k++) {
            var existing = items[k];
            if (existing) {
              finalItems.push(existing);
              continue;
            }
            var known = byId[wanted[k].ep.id];
            finalItems.push(entry(k, known || null));
            if (!known) partial = true;
          }
          var name = clean(s.title, 120) || "Tubi series";
          send({
            type: "result",
            n: n,
            ok: true,
            title: season != null ? clean(name + ", Season " + season, 120) : name,
            items: finalItems,
            partial: partial,
            truncated: truncated,
            ratings: ratings(s)
          });
        });
      }).catch(function(e) {
        send({ type: "result", n: n, ok: false, reason: errorText(e) });
      });
    };
  }

  // src/tubi/resolve-search.ts
  function createSearcher(send) {
    var searching = null;
    return function search(n, term) {
      if (searching) searching.cancel("A newer search replaced it.");
      var frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:12000px;border:0;transform:scale(0.01);transform-origin:0 0;opacity:0.01;pointer-events:none;";
      frame.src = "/search/" + encodeURIComponent(term);
      var done = false;
      var timer = 0;
      var started = Date.now();
      var prev = -1;
      var stable = 0;
      function finish(msg) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (searching && searching.n === n) searching = null;
        try {
          frame.remove();
        } catch (e) {
        }
        msg.type = "result";
        msg.n = n;
        send(msg);
      }
      searching = { n: n, cancel: function(reason) {
        finish({ ok: false, reason: reason });
      } };
      function read(doc) {
        var tiles = doc.querySelectorAll('[data-test-id="web-ui-content-tile"]');
        var out = [];
        var seen = {};
        for (var i = 0; i < tiles.length && out.length < MAX_RESULTS; i++) {
          var t = tiles[i];
          var a = t.querySelector("a.web-content-tile__title") || t.querySelector("a[href]");
          var href = a ? a.getAttribute("href") || "" : "";
          var m = /^\/(movies|tv-shows|series)\/(\d{1,12})(?:\/|$)/.exec(href);
          if (!m || seen[m[2]]) continue;
          seen[m[2]] = true;
          var img = t.querySelector("img");
          var year = t.querySelector(".web-content-tile__year");
          var length = t.querySelector(".web-content-tile__duration");
          var tags = t.querySelector(".web-content-tile__tags");
          var rating = t.querySelector(".web-content-tile__rating .web-rating") || t.querySelector(".web-rating");
          out.push({
            kind: m[1] === "series" ? "series" : m[1] === "tv-shows" ? "episode" : "movie",
            id: m[2],
            title: clean(a && a.textContent, 150),
            year: clean(year && year.textContent, 4),
            duration: parseLength(length && length.textContent),
            tags: clean(tags && tags.textContent, 120),
            rating: clean(rating && rating.textContent, 20),
            thumbnail: img ? String(img.currentSrc || img.src || "") : ""
          });
        }
        return { tiles: tiles.length, items: out };
      }
      function poll() {
        if (done) return;
        var doc = null;
        try {
          doc = frame.contentDocument;
        } catch (e) {
        }
        if (doc && doc.body) {
          var got = read(doc);
          var empty = !got.tiles && Date.now() - started > 8e3 && /no results|couldn.t find|try searching/i.test(doc.body.innerText || "");
          if (empty) {
            finish({ ok: true, items: [] });
            return;
          }
          if (got.tiles && got.tiles === prev) stable++;
          else stable = 0;
          prev = got.tiles;
          var pictures = got.items.filter(function(x) {
            return !!x.thumbnail;
          }).length;
          if (got.tiles && stable >= 3 && (pictures >= got.items.length || stable >= 6)) {
            finish({ ok: true, items: got.items });
            return;
          }
        }
        if (Date.now() - started > SEARCH_TIMEOUT_MS) {
          var last = doc && doc.body ? read(doc) : null;
          if (last && last.items.length) finish({ ok: true, items: last.items });
          else finish({ ok: false, reason: "Tubi's search page didn't answer in time." });
          return;
        }
        timer = setTimeout(poll, 400);
      }
      document.body.appendChild(frame);
      timer = setTimeout(poll, 800);
    };
  }

  // src/tubi/tubi-resolve.ts
  function startTubiResolve() {
    if (window.__fvpTubiResolve) return;
    window.__fvpTubiResolve = true;
    function send(msg) {
      msg.from = "tubi-resolve";
      var json = JSON.stringify(msg);
      var tries = 0;
      (function attempt() {
        if (window.O && typeof window.O.sendMessage === "function") {
          try {
            window.O.sendMessage("app", json);
          } catch (e) {
            try {
              console.log("[tubi-resolve] Could not send: " + e);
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
        console.log("[tubi-resolve] " + msg);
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
    var search = createSearcher(send);
    var series = createSeriesLookup(send);
    window.addEventListener("bsmessage", function(e) {
      var raw = e && e.detail;
      if (raw && typeof raw === "object" && "message" in raw) raw = raw.message;
      if (typeof raw === "string") {
        try {
          raw = JSON.parse(raw);
        } catch (err) {
          return;
        }
      }
      if (!raw || typeof raw !== "object" || typeof raw.n !== "number") return;
      var msg = raw;
      if (msg.type === "search" && typeof msg.term === "string") search(msg.n, clean(msg.term, 100));
      else if (msg.type === "stream" && /^\d{1,12}$/.test(String(msg.id))) lookupStream(send, msg.n, msg.kind === "episode" ? "episode" : "movie", String(msg.id));
      else if (msg.type === "series" && /^\d{1,12}$/.test(String(msg.id))) series(msg.n, String(msg.id), /^\d{1,3}$/.test(String(msg.season)) ? Number(msg.season) : null);
    });
    send({ type: "ready" });
    log("Ready.");
  }
  startTubiResolve();
})();
