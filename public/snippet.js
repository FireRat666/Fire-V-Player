// Generated from src/bootstrap/ by `npm run build`. Do not edit directly.

(() => {
  // src/shared/open-playlist.ts
  var PENDING_OPEN_MS = 15e3;
  var STATE_KEY = "__fvpOpenPlaylist";
  function safeLog(level, message, err) {
    try {
      if (typeof console === "undefined") return;
      const fn = console[level];
      if (typeof fn !== "function") return;
      if (err !== void 0) fn.call(console, message, err);
      else fn.call(console, message);
    } catch (_) {
    }
  }
  function getFvp() {
    if (typeof window === "undefined") return null;
    const win = window;
    return win.FireVPlayer || (win.FireVPlayer = {});
  }
  function getState(fvp) {
    const holder = fvp;
    const existing = holder[STATE_KEY];
    if (existing && typeof existing === "object") return existing;
    const state = {
      pendingAt: 0,
      timer: null,
      destroyed: false,
      starting: false,
      readyCore: null
    };
    try {
      Object.defineProperty(fvp, STATE_KEY, {
        value: state,
        writable: true,
        configurable: true,
        enumerable: false
      });
    } catch (_) {
      holder[STATE_KEY] = state;
    }
    return state;
  }
  function clearPending(state) {
    if (state.timer !== null) {
      try {
        if (typeof clearTimeout === "function") clearTimeout(state.timer);
      } catch (_) {
      }
      state.timer = null;
    }
    state.pendingAt = 0;
  }
  function openPlaylistCommand() {
    try {
      const fvp = getFvp();
      if (!fvp) return;
      const state = getState(fvp);
      const win = window;
      const rawCore = win.videoPlayerCore;
      const core = rawCore && typeof rawCore === "object" ? rawCore : null;
      if (core && core.blocked) {
        clearPending(state);
        return;
      }
      if (core && core.destroyed || !core && state.destroyed) {
        clearPending(state);
        safeLog("warn", "[Core] FireVPlayer.openPlaylist(): cannot open the playlist panel because the player was destroyed.");
        return;
      }
      const ready = !!(core && typeof core.openPlaylist === "function" && !state.starting && (core.playlistPanel || core.playlistPanelFailed || state.readyCore === core));
      if (ready) {
        clearPending(state);
        core.openPlaylist("front");
        return;
      }
      clearPending(state);
      state.pendingAt = Date.now();
      safeLog("log", "[Core] FireVPlayer.openPlaylist(): player is not ready yet; will open the panel when ready.");
      if (typeof setTimeout === "function") {
        state.timer = setTimeout(() => {
          state.timer = null;
          if (!state.pendingAt) return;
          state.pendingAt = 0;
          safeLog("warn", "[Core] FireVPlayer.openPlaylist(): player did not become ready in time, dropping the press.");
        }, PENDING_OPEN_MS);
      }
    } catch (e) {
      safeLog("error", "[Core] FireVPlayer.openPlaylist(): could not open the playlist panel:", e);
    }
  }
  function installOpenPlaylist() {
    const fvp = getFvp();
    if (!fvp) return;
    getState(fvp);
    fvp.openPlaylist = openPlaylistCommand;
  }

  // src/bootstrap/snippet-math.ts
  var parse = (str) => String(str || "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
  var fmt = (arr) => arr.map((n) => Object.is(n, -0) ? 0 : n).join(" ");
  var convert = (value, kind) => {
    const p = parse(value);
    if (kind === "scale") {
      if (p.length === 1 && !isNaN(p[0])) return fmt([p[0], p[0], p[0]]);
      return value;
    }
    if (p.length === 1 && !isNaN(p[0])) p.push(p[0], p[0]);
    if (p.length < 3 || p.slice(0, 3).some(isNaN)) return value;
    const [x, y, z] = p;
    return kind === "pos" ? fmt([x, y, -z]) : fmt([-x, -y, z]);
  };
  var KIND = {
    "position": "pos",
    "button-position": "pos",
    "box-trigger-position": "pos",
    "singer-button-position": "pos",
    "playlist-panel-position": "pos",
    "playlist-panel-offset": "pos",
    "audio-position": "pos",
    "audio-position-left": "pos",
    "audio-position-right": "pos",
    "rotation": "rot",
    "button-rotation": "rot",
    "box-trigger-rotation": "rot",
    "singer-button-rotation": "rot",
    "playlist-panel-rotation": "rot",
    "scale": "scale",
    "button-scale": "scale",
    "box-trigger-scale": "scale",
    "own-panel-position": "pos",
    "own-panel-rotation": "rot"
  };
  var baseName = (name) => name.replace(/^button-\d+-(position|rotation|scale)$/, "button-$1").replace(/^(?:playlist-panel-\d+|singer-panel)-(position|rotation)$/, "own-panel-$1");
  var D = Math.PI / 180;
  var qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
  var qAxis = (axis, deg) => {
    const q = [0, 0, 0, Math.cos(deg * D / 2)];
    q[axis] = Math.sin(deg * D / 2);
    return q;
  };
  var qEuler = ([x, y, z]) => qMul(qMul(qAxis(1, y), qAxis(0, x)), qAxis(2, z));
  var qToEuler = ([x, y, z, w]) => {
    const r = (v) => Math.round((v / D % 360 + 360) % 360 * 1e3) / 1e3;
    const sx = 2 * (w * x - y * z);
    if (Math.abs(sx) > 0.999999) {
      const m00 = 1 - 2 * (y * y + z * z);
      const m01 = 2 * (x * y - w * z);
      return [r(Math.sign(sx) * Math.PI / 2), r(Math.atan2(Math.sign(sx) * m01, m00)), 0];
    }
    return [
      r(Math.asin(Math.max(-1, Math.min(1, 2 * (w * x - y * z))))),
      r(Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y))),
      r(Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)))
    ];
  };
  var qRotate = (q, v) => {
    const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
    return [p[0], p[1], p[2]];
  };
  function vec(str, def) {
    const p = parse(str);
    if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
    return p.length >= 3 && !p.slice(0, 3).some(isNaN) ? [p[0], p[1], p[2]] : def;
  }
  var round = (v) => [
    Math.round(v[0] * 1e3) / 1e3,
    Math.round(v[1] * 1e3) / 1e3,
    Math.round(v[2] * 1e3) / 1e3
  ];

  // src/bootstrap/snippet.ts
  function initSnippet() {
    installOpenPlaylist();
    const SNIPPET_NAME = "fire-v-player";
    const thisScript = document.currentScript;
    const adapter = (el) => {
      const ownSrc = thisScript && "src" in thisScript ? thisScript.src : "";
      const scriptUrl = new URL(el.getAttribute("script") || ownSrc || "https://vidya.firer.at/snippet.js", location.href);
      const attr = (name) => (el.getAttribute(name) || "").trim();
      const follow = attr("controls-follow-screen") === "true";
      const screenVec = (name, kind) => {
        if (el.getAttribute(name)) return vec(attr(name), [0, 0, 0]);
        const q = new URLSearchParams(location.search).get(name);
        return q ? vec(convert(q, kind), [0, 0, 0]) : [0, 0, 0];
      };
      const screenPos = screenVec("position", "pos");
      const screenQ = qEuler(screenVec("rotation", "rot"));
      const setVec = (name) => {
        const v = vec(attr(name), null);
        return v && v.some((n) => n !== 0) ? v : null;
      };
      const relative = (name) => {
        if (name === "playlist-panel-position") return null;
        if (name === "playlist-panel-offset") {
          const v = attr("playlist-panel-position") || attr("playlist-panel-offset");
          return v ? convert(v, "pos") : null;
        }
        const base = baseName(name);
        if (base === "button-position" || base === "own-panel-position") {
          const off = setVec(name);
          if (!off) return null;
          const r = qRotate(screenQ, off);
          return convert(fmt(round([screenPos[0] + r[0], screenPos[1] + r[1], screenPos[2] + r[2]])), "pos");
        }
        if (base === "button-rotation" || base === "own-panel-rotation") {
          const rot = vec(attr(name), null);
          if (!rot) return null;
          if (base === "own-panel-rotation" && rot.every((n) => n === 0)) return null;
          const e = qToEuler(qMul(screenQ, qEuler(rot)));
          if (e.every((n) => n === 0) && rot.some((n) => n !== 0)) e[0] = 360;
          return convert(fmt(e), "rot");
        }
        return void 0;
      };
      const SINGER_TILT = [30, -180, 0];
      const singer = (name) => {
        const pos = setVec("singer-button-position");
        if (!pos) return name === "singer-button-space" ? null : setVec(name) ? void 0 : null;
        if (name === "singer-button-space") return "world";
        if (name === "singer-button-position") {
          if (!follow) return convert(fmt(pos), "pos");
          const r = qRotate(screenQ, pos);
          return convert(fmt(round([screenPos[0] + r[0], screenPos[1] + r[1], screenPos[2] + r[2]])), "pos");
        }
        const rot = setVec("singer-button-rotation");
        if (rot && !follow) return convert(fmt(rot), "rot");
        return convert(fmt(qToEuler(qMul(screenQ, qEuler(rot || SINGER_TILT)))), "rot");
      };
      const karaoke = attr("karaoke").toLowerCase() === "true" || attr("mode").toLowerCase() === "karaoke";
      const mode = karaoke ? "karaoke" : "playlist";
      return {
        mode,
        src: `${scriptUrl.origin}/${karaoke ? "karaoke" : "playlist"}.js`,
        snippet: el,
        getAttribute(name) {
          if (name === "instance") return el.getAttribute("room") || null;
          if (name === "placement-id") return el.getAttribute("instance") || null;
          const isSet = /^(button(?:-\d+)?-position|playlist-panel-\d+-position|singer-panel-position)-is-set$/.exec(name);
          if (isSet) return follow && setVec(isSet[1]) ? "true" : null;
          if (name === "singer-button-space" || name === "singer-button-position" || name === "singer-button-rotation") {
            const v2 = singer(name);
            if (v2 !== void 0) return v2;
          }
          if (follow) {
            const v2 = relative(name);
            if (v2 !== void 0) return v2;
          }
          const v = el.getAttribute(name);
          const kind = KIND[baseName(name)];
          if (v == null || v === "" || !kind) return v;
          return convert(v, kind);
        }
      };
    };
    const loadScript = (src) => new Promise((resolve) => {
      const s = document.createElement("script");
      s.setAttribute("src", src);
      s.addEventListener("load", () => resolve(true), false);
      s.addEventListener("error", () => {
        console.error(`Vidya (snippet): failed to load ${src}`);
        resolve(false);
      }, false);
      document.body.appendChild(s);
    });
    const run = async () => {
      const els = Array.from(document.querySelectorAll("bs-snippet")).filter((el) => (el.getAttribute("name") || "").trim().toLowerCase() === SNIPPET_NAME);
      if (!els.length) {
        console.warn(`Vidya (snippet): no <bs-snippet name="${SNIPPET_NAME}"> found.`);
        return;
      }
      if (els.length > 1) {
        console.warn("Vidya (snippet): only one Fire-V-Player per world is supported; using the first.");
      }
      const source = adapter(els[0]);
      if (!(window.FireVPlayer && window.FireVPlayer.startPlayer)) {
        const ok = await loadScript(`${new URL(source.src).origin}/playlist-player.js?r=${Date.now()}`);
        if (!ok) return;
      }
      console.log(`Vidya (snippet): starting in ${source.mode} mode.`);
      window.FireVPlayer.startPlayer(source, source.mode);
      if ((els[0].getAttribute("screen-3d") || "").trim().toLowerCase() === "true") {
        const ok = await loadScript(`${new URL(source.src).origin}/screen-3d.js?r=${Date.now()}`);
        if (ok) window.FireVPlayer.startScreen3d(els[0]);
      }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
    else run();
  }
  initSnippet();
})();
