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

  // src/bootstrap/entry.ts
  function launchEntry(method) {
    installOpenPlaylist();
    const playerScript = document.currentScript;
    const currentScriptUrl = new URL(playerScript.src);
    const start = () => {
      window.FireVPlayer[method](playerScript);
    };
    if (window.FireVPlayer && window.FireVPlayer[method]) {
      start();
      return;
    }
    const s = document.createElement("script");
    s.setAttribute("src", `${currentScriptUrl.origin}/playlist-player.js?r=${Date.now()}`);
    s.addEventListener("load", start, false);
    s.addEventListener("error", () => console.error("Vidya: failed to load playlist-player.js"), false);
    document.body.appendChild(s);
  }

  // src/bootstrap/playlist.ts
  launchEntry("startPlaylistPlayer");
})();
