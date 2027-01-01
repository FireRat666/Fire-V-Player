// Generated from src/bootstrap/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['playlist-player'] = '__FVP_BUILD__';

(() => {
  // src/shared/open-playlist.ts
  var PENDING_OPEN_MS = 15e3;
  var TOASTIFY_URL = "https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.js";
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
  function markPlayerStarting(holdUntilReady = true) {
    const fvp = getFvp();
    if (!fvp) return;
    const state = getState(fvp);
    state.destroyed = false;
    state.readyCore = null;
    if (holdUntilReady) state.starting = true;
  }
  function markPlayerStartEnded() {
    if (typeof window === "undefined") return;
    const fvp = window.FireVPlayer;
    if (!fvp) return;
    getState(fvp).starting = false;
  }
  function markPlaylistReady(core, fromStartup = false) {
    const fvp = getFvp();
    if (!fvp) return;
    const state = getState(fvp);
    if (fromStartup) state.starting = false;
    if (!core || core.destroyed) return;
    if (state.starting) return;
    state.destroyed = false;
    state.readyCore = core;
    if (!state.pendingAt) return;
    const age = Date.now() - state.pendingAt;
    clearPending(state);
    if (age > PENDING_OPEN_MS) {
      safeLog("warn", "[Core] FireVPlayer.openPlaylist(): press expired before the player was ready.");
      return;
    }
    if (core.blocked || core.destroyed || typeof core.openPlaylist !== "function") return;
    try {
      core.openPlaylist("front");
    } catch (e) {
      safeLog("error", "[Core] FireVPlayer.openPlaylist(): could not open the playlist panel:", e);
    }
  }

  // src/bootstrap/playlist-player.ts
  function initPlaylistPlayer() {
    const FVP = window.FireVPlayer = window.FireVPlayer || {};
    installOpenPlaylist();
    if (FVP.startPlaylistPlayer) return;
    FVP.waitForBanter = (label) => new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          resolve();
        }
      };
      const fallbackTimeout = setTimeout(() => {
        console.warn(`Vidya (${label}): bs-loaded/unity-loaded timed out after 30s. Assuming non-Banter context.`);
        finish();
      }, 3e4);
      const init = () => {
        console.log("VIDYA: INIT");
        try {
          const banterScene = (BS.Scene || BS.BanterScene).GetInstance();
          clearTimeout(fallbackTimeout);
          if (banterScene.unityLoaded) {
            console.log("VIDYA: UNITY LOADED");
            finish();
          } else {
            banterScene.On("unity-loaded", finish);
          }
        } catch (e) {
          console.error("Vidya: Banter detection failed, continuing without it.", e);
          clearTimeout(fallbackTimeout);
          finish();
        }
      };
      if (window.BS) init();
      else window.addEventListener("bs-loaded", init);
    });
    FVP.loadScript = (src) => new Promise((resolve) => {
      const s = document.createElement("script");
      s.setAttribute("src", src);
      s.addEventListener("load", () => resolve(true), false);
      s.addEventListener("error", () => {
        console.error(`Vidya: failed to load ${src}`);
        resolve(false);
      }, false);
      document.body.appendChild(s);
    });
    const running = () => window.playlistPlayerInstance || window.karaokePlayerInstance;
    FVP.startPlayer = async (source, mode) => {
      const resolvedMode = mode === "karaoke" ? "karaoke" : "playlist";
      if (running() || FVP.playerStarting) {
        console.warn("Vidya: a player is already running on this page. Only one is supported.");
        return;
      }
      FVP.playerStarting = true;
      markPlayerStarting(true);
      let started;
      try {
        started = await startPlayer(source, resolvedMode);
        return started;
      } finally {
        FVP.playerStarting = false;
        if (!started) markPlayerStartEnded();
      }
    };
    FVP.startPlaylistPlayer = (source) => FVP.startPlayer(source, "playlist");
    FVP.startKaraokePlayer = (source) => FVP.startPlayer(source, "karaoke");
    const preloadPlayer = (source, origin) => {
      if (!FVP.preloadScripts) return;
      const own = (names) => FVP.preloadScripts(names.map((name) => `${origin}/${name}.js`));
      own(["config", "core", "commands", "media-sources", "native-video"]);
      if (typeof Toastify === "undefined") FVP.preloadScripts([TOASTIFY_URL], false);
      const world = () => {
        const youtube = String(source.getAttribute("youtube-native") || !!source.snippet).toLowerCase() === "true";
        own([...youtube ? ["youtube-native"] : [], "i18n", "playlist-panel"]);
      };
      if (window.BS) world();
      else window.addEventListener("bs-loaded", world, { once: true });
    };
    const startPlayer = async (source, defaultMode) => {
      const origin = new URL(source.src).origin;
      const scene = FVP.waitForBanter(defaultMode);
      if (typeof BasePlayer === "undefined") {
        const loaded = await FVP.loadScript(`${origin}/base-player.js?r=${Date.now()}`);
        if (!loaded || typeof BasePlayer === "undefined") {
          console.error(`Vidya: could not load ${origin}/base-player.js, so the ${defaultMode} player can't start.`);
          return;
        }
      }
      preloadPlayer(source, origin);
      await scene;
      const Player = class extends BasePlayer {
        constructor() {
          super(source);
          this.ready = this.init().catch((e) => {
            if (e && typeof e === "object" && e.cancelled) {
              console.log(`Vidya: ${defaultMode} player removed before it finished starting.`);
            } else {
              console.error(`Vidya: ${defaultMode} player failed to start.`, e);
            }
          });
        }
        async init() {
          try {
            await super.init();
            const core = this.core;
            core.defaultMode = defaultMode;
            core.modeOverride = await core.loadModeOverride();
            const mode = core.modeOverride || defaultMode;
            const karaoke = mode === "karaoke";
            core.isKaraoke = karaoke;
            if (core.modeOverride && core.modeOverride !== defaultMode) {
              console.log(`Vidya: a space admin set ${mode} mode, so starting in that instead of ${defaultMode}.`);
            }
            await core.setupWebsocket("space", (d) => core.parseMessage(d), () => {
              core.sendMessage({
                path: "instance",
                data: core.params.instance,
                u: window.user,
                untrusted: core.allowUntrusted === true,
                mature: core.allowMature === true,
                legacy: core.params["legacy-instance"] || void 0,
                readyDelay: core.params["ready-delay"],
                // How long the room keeps in-world changes once everyone has gone (server/app.js resetAfterMs).
                resetAfter: core.params["playlist-reset-after"] || ""
              });
              if (!core.instanceRoomUnknown) core.sendMessage({ path: Commands.SET_INSTANCE_MODE, data: core.getMode() });
            });
            const proto = this.core.hostProtocol || (this.core.hostUrl.startsWith("localhost") || this.core.hostUrl.startsWith("127.0.0.1") ? "http" : "https");
            const url = `${proto}://${this.core.hostUrl}/?youtube=${encodeURIComponent(String(this.core.params.youtube))}&start=${this.core.params.start}&playlist=${encodeURIComponent(String(this.core.params.playlist))}&mute=${this.core.params.mute}&volume=${this.core.tempVolume}&instance=${encodeURIComponent(String(this.core.params.instance))}&legacy-instance=${encodeURIComponent(String(this.core.params["legacy-instance"] || ""))}${this.core.worldRoomQuery()}&user=${window.user.id}-_-${encodeURIComponent(String(window.user.name))}&mode=${mode}&captions=${core.loadCaptionsPref()}&untrusted-links=${core.allowUntrusted === true}&mature-links=${core.allowMature === true}&screen-debug=${core.params["screen-debug"] === "true"}&spatial-toasts=${core.params["spatial-toasts"] !== "false"}`;
            core.loadResolutionPref();
            await core.setupScript(null, "media-sources");
            await core.setupScript(null, "native-video");
            if (String(core.params["youtube-native"]).toLowerCase() === "true" && core.inWorld()) {
              let timer;
              await Promise.race([
                core.setupScript(null, "youtube-native"),
                new Promise((resolve) => {
                  timer = setTimeout(resolve, 2e4);
                })
              ]);
              clearTimeout(timer);
            }
            await this.core.setupBrowserElement(url);
            if (karaoke) {
              try {
                await this.core.setupJoinLeaveButton();
              } catch (e) {
                console.error("Vidya: could not create the Singers button.", e);
              }
            }
            if (this.core.shouldUsePlaylistPanel()) {
              await this.core.setupPlaylistPanel();
            }
            core.watchModeOverride();
            const latest = core.readModeOverride();
            if (latest && latest !== core.modeOverride) {
              core.modeOverride = latest;
              await core.switchMode(latest || defaultMode);
            }
            markPlaylistReady(this.core, true);
            if (!core.modeStateRead) core.retryModeOverride().catch((e) => console.warn("[Core] Could not read the mode:", e));
          } finally {
            markPlayerStartEnded();
          }
        }
      };
      const instance = new Player();
      if (defaultMode === "karaoke") window.karaokePlayerInstance = instance;
      else window.playlistPlayerInstance = instance;
      return instance;
    };
  }
  initPlaylistPlayer();
})();
