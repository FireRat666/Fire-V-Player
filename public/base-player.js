// Generated from src/bootstrap/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['base-player'] = '__FVP_BUILD__';

var BasePlayer = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/bootstrap/base-player.ts
  var base_player_exports = {};
  __export(base_player_exports, {
    BasePlayer: () => BasePlayer
  });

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

  // src/bootstrap/build-loader.ts
  function installBuildLoader() {
    const FVP = window.FireVPlayer = window.FireVPlayer || {};
    installOpenPlaylist();
    FVP.realBuild = (b) => typeof b === "string" && b !== "" && b.indexOf("__FVP") === -1;
    const own = FVP.builds && FVP.builds["base-player"];
    if (FVP.realBuild(own)) FVP.build = own;
    FVP.addStaleFile = (name, build) => {
      const list = FVP.staleFiles = FVP.staleFiles || [];
      if (list.some((x) => x.name === name)) return;
      list.push({ name, build: build || "" });
      console.error(`Vidya: ${name}.js is still from ${build ? `build ${build}` : "an older build"}, not ${FVP.build}: this device keeps handing out an old copy, so parts of the player may not work.`);
    };
    const address = (url, fresh = false) => {
      const build = FVP.realBuild(FVP.build) ? FVP.build : "";
      const query = [build && `v=${encodeURIComponent(build)}`, fresh && `r=${Date.now()}`].filter(Boolean).join("&");
      return query ? `${url}?${query}` : url;
    };
    FVP.preloadScripts = (urls, own2 = true) => {
      urls.forEach((url) => {
        const link = document.createElement("link");
        link.setAttribute("rel", "preload");
        link.setAttribute("as", "script");
        link.setAttribute("href", own2 ? address(url) : url);
        document.body.appendChild(link);
      });
    };
    FVP.loadOwnScript = async (url, name, { attrs, check = true, track } = {}) => {
      const build = FVP.realBuild(FVP.build) ? FVP.build : "";
      const builds = FVP.builds = FVP.builds || {};
      const load = (fresh2) => new Promise((resolve) => {
        const s = document.createElement("script");
        s.setAttribute("src", address(url, fresh2));
        if (attrs) Object.keys(attrs).forEach((k) => s.setAttribute(k, attrs[k]));
        s.addEventListener("load", () => resolve(true), false);
        s.addEventListener("error", () => resolve(false), false);
        if (track) track(s);
        document.body.appendChild(s);
      });
      if (check) delete builds[name];
      if (!await load(false)) return false;
      const fresh = () => {
        if (FVP.staleFiles) FVP.staleFiles = FVP.staleFiles.filter((x) => x.name !== name);
        return true;
      };
      if (!check || !build) return true;
      if (builds[name] === build) return fresh();
      const first = builds[name];
      console.warn(`Vidya: ${name}.js came from ${first ? `build ${first}` : "an older build"}, not ${build}, so it's loaded again.`);
      delete builds[name];
      const again = await load(true);
      if (builds[name] === build) {
        console.log(`Vidya: ${name}.js is from build ${build} now.`);
        return fresh();
      }
      if (!again && first !== void 0) builds[name] = first;
      FVP.addStaleFile(name, builds[name]);
      return true;
    };
  }

  // src/bootstrap/base-player.ts
  installBuildLoader();
  var BasePlayer = class {
    constructor(currentScript) {
      this.currentScript = currentScript;
    }
    /**
     * Resolves the authoritative backend host URL from APP_CONFIG or script origin.
     */
    getHostUrl() {
      let host = window.APP_CONFIG ? window.APP_CONFIG.HOST_URL : "";
      if (window.APP_CONFIG && typeof window.APP_CONFIG.resolveHostUrl === "function") {
        host = window.APP_CONFIG.resolveHostUrl(host);
      } else if (Array.isArray(host)) {
        let currentScriptHost = "";
        if (this.currentScript && this.currentScript.src) {
          try {
            currentScriptHost = new URL(this.currentScript.src).host;
          } catch (_) {
          }
        }
        const clean = (h) => String(h).replace(/^[a-zA-Z]+:\/\//, "").replace(/\/+$/, "").trim();
        host = host.find((h) => clean(h) === currentScriptHost) || host[0];
      }
      if (typeof host === "string") {
        host = host.replace(/^[a-zA-Z]+:\/\//, "").replace(/\/+$/, "").trim();
      }
      return host;
    }
    /**
     * Determines the network protocol ('http' or 'https') for connecting to the host.
     */
    getProtocol(host) {
      const targetHost = host || this.getHostUrl();
      if (this.currentScript && this.currentScript.src) {
        try {
          const scriptProto = new URL(this.currentScript.src).protocol;
          if (scriptProto === "http:" || scriptProto === "https:") {
            return scriptProto.replace(":", "");
          }
        } catch (_) {
        }
      }
      if (targetHost && (targetHost.startsWith("localhost") || targetHost.startsWith("127.0.0.1"))) {
        return "http";
      }
      if (typeof location !== "undefined" && location.protocol === "http:") {
        return "http";
      }
      return "https";
    }
    /**
     * Executes the common bootstrapping sequence: loads config, injects core.js,
     * configures parameters, and initiates core engine.
     */
    async init() {
      await this.setupConfigScript();
      const hostUrl = this.getHostUrl();
      if (window.APP_CONFIG) {
        window.APP_CONFIG.HOST_URL = hostUrl;
      }
      await this.setupCoreScript();
      if (!window.videoPlayerCore) throw new Error("core.js did not load.");
      this.core = window.videoPlayerCore;
      this.core.hostUrl = hostUrl;
      this.core.hostProtocol = this.getProtocol(hostUrl);
      this.core.parseParams(this.currentScript);
      await this.core.setupCommandsScript();
      await this.core.init();
    }
    /**
     * Injects the `core.js` engine script element into the document.
     */
    setupCoreScript() {
      const host = this.getHostUrl();
      const proto = this.getProtocol(host);
      return window.FireVPlayer.loadOwnScript(`${proto}://${host}/core.js`, "core");
    }
    /**
     * Injects the `config.js` script element into the document.
     */
    setupConfigScript() {
      const currentScriptUrl = new URL(this.currentScript.src);
      return window.FireVPlayer.loadOwnScript(`${currentScriptUrl.origin}/config.js`, "config");
    }
  };
  return __toCommonJS(base_player_exports);
})().BasePlayer;
