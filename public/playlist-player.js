// Generated from src/bootstrap/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['playlist-player'] = '__FVP_BUILD__';

(() => {
  // src/bootstrap/playlist-player.ts
  function initPlaylistPlayer() {
    const FVP = window.FireVPlayer = window.FireVPlayer || {};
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
      try {
        return await startPlayer(source, resolvedMode);
      } finally {
        FVP.playerStarting = false;
      }
    };
    FVP.startPlaylistPlayer = (source) => FVP.startPlayer(source, "playlist");
    FVP.startKaraokePlayer = (source) => FVP.startPlayer(source, "karaoke");
    const startPlayer = async (source, defaultMode) => {
      const origin = new URL(source.src).origin;
      await FVP.waitForBanter(defaultMode);
      if (typeof BasePlayer === "undefined") {
        const loaded = await FVP.loadScript(`${origin}/base-player.js?r=${Date.now()}`);
        if (!loaded || typeof BasePlayer === "undefined") {
          console.error(`Vidya: could not load ${origin}/base-player.js, so the ${defaultMode} player can't start.`);
          return;
        }
      }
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
          if (!core.modeStateRead) core.retryModeOverride().catch((e) => console.warn("[Core] Could not read the mode:", e));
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
