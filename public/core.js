// Generated from src/core/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['core'] = '__FVP_BUILD__';

var __fvpCore = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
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

  // src/core/index.ts
  var index_exports = {};
  __export(index_exports, {
    Core: () => Core,
    LAYER_UI: () => LAYER_UI,
    SCREEN_PIXELS_PER_M: () => SCREEN_PIXELS_PER_M,
    SCREEN_WIDTH_M: () => SCREEN_WIDTH_M,
    fireLog: () => fireLog
  });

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
  function markPlaylistNotReady(core) {
    if (typeof window === "undefined") return;
    const fvp = window.FireVPlayer;
    if (!fvp) return;
    const state = getState(fvp);
    if (!core || state.readyCore === core) state.readyCore = null;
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
  function clearPendingOpenPlaylist() {
    if (typeof window === "undefined") return;
    const fvp = window.FireVPlayer;
    if (!fvp) return;
    clearPending(getState(fvp));
  }
  function markPlayerDestroyed() {
    if (typeof window === "undefined") return;
    const fvp = window.FireVPlayer;
    if (!fvp) return;
    const state = getState(fvp);
    clearPending(state);
    state.destroyed = true;
    state.starting = false;
    state.readyCore = null;
  }

  // src/core/constants.ts
  var MODE_STATE_KEY = "fire-v-player-mode";
  var MODE_WRITE_TIMEOUT_MS = 6e3;
  var ADMIN_STATE_KEY = "fire-v-player-admin";
  var INSTANCE_ROOM_WAIT_MS = 15e3;
  var HEARTBEAT_EVERY_MS = 2e4;
  var HEARTBEAT_DEAD_MS = 5e4;
  var HEARTBEAT_REPLY = '{"path":"heartbeat"}';
  var BLOCKED_VOLUME_MS = 5e3;
  var CAPTIONS_PREF_KEY = "fire-v-player-captions";
  var NATIVE_PASSING_FAILURES = [
    "not loaded in time",
    "setup failed",
    "kept stalling",
    "ip mismatch",
    "cut off",
    "never started",
    "player failed"
  ];
  var NATIVE_HARD_FAILURES = ["cut off", "never started", "player failed"];
  var NOTICE_MS = 12e3;
  function isYouTubeBotCheck(why) {
    return /not a bot/i.test(String(why || ""));
  }
  var YOUTUBE_BOT_NOTICE = "YouTube is blocking this video for you because it thinks your connection is a bot.";
  var YOUTUBE_BOT_HELP = "It still plays for everyone else. Try turning off IPv6, switching to a hotspot or another network, changing your IP or location, or using a VPN (or turning yours off).";
  var STALE_NOTICE_MS = 6e4;
  var LIVE_WINDOW_S = 12 * 3600;
  var LIVE_NEAR_S = 15;
  var LAYER_UI = 5;
  var LAYER_TRIGGER = 13;
  var SCREEN_PIXELS_PER_M = 1300;
  var SCREEN_WIDTH_M = 1;
  var SCREEN_MIN_RESOLUTION = 640;
  var SCREEN_MAX_RESOLUTION = 3840;
  var SCREEN_RESOLUTIONS = [1280, 1600, 1920, 2560, 3840];
  var SCREEN_STANDALONE_MAX_RESOLUTION = 2560;
  var RESOLUTION_PREF_KEY = "fire-v-player-resolution";
  var AUDIO_PREF_KEY = "fire-v-player-audio";
  var FADE_PREF_KEY = "fire-v-player-fade";
  var AUDIO_CHECK_MS = 1500;
  var HAND_PLACE_PREF_KEY = "fire-v-player-hand-place";
  var HAND_COLLAPSED_PREF_KEY = "fire-v-player-hand-collapsed";
  var DEFAULT_KARAOKE_SEARCH_OPTIONS = ["karaoke", "lyrics", "zoom karaoke", "edkara", "silence"];
  var VOLUME_STEPS_UP = [1, 3, 5, 10];
  var VOLUME_STEPS_DOWN = [3, 5, 10];
  var VOLUME_STREAK_MS = 700;
  var VOLUME_SAME_PRESS_MS = 60;
  var HAND_VOLUME_STEPS = 10;
  var COUNTDOWN_SAME_MS = 1500;
  var HAND_PLACES = {
    left: { label: "Left Wrist", attach: 2, position: [0, 0.046, 0.07], rotation: [0, 90, 180], scale: 0.1, desktop: false },
    right: { label: "Right Wrist", attach: 3, position: [0, 0.046, 0.07], rotation: [0, 270, 180], scale: 0.1, desktop: false },
    // The bottom right of what the player sees, for desktop players, whose hands don't turn.
    view: { label: "In View", attach: 0, position: [0.2, -0.16, 0.5], rotation: [0, 0, 0], scale: 0.1 },
    // The bottom right corner of a desktop window (16:10 or wider): big (the desktop default), or
    // small and out of the way. Both keep the same right and bottom edges.
    "big-corner": { label: "Big View Corner", attach: 0, position: [0.565, -0.34, 0.5], rotation: [0, 0, 0], scale: 0.12, vr: false },
    corner: { label: "View Corner", attach: 0, position: [0.6, -0.35, 0.5], rotation: [0, 0, 0], scale: 0.075, vr: false },
    front: { label: "In Front", scale: 0.15 },
    off: { label: "Off" }
  };
  var SPACE_BROWSER_TEXTURE = "asset_browser_world";
  var SET_WORLD_BROWSER_SIZE = "!swbs!";
  var RESTING_PAGE_SIZE = [320, 180];
  var SPARE_BROWSER_MS = 10 * 60 * 1e3;
  var SPACE_SIZE_CONFIRM_MS = 5e3;
  var SURFACE_FLIP_X = 1;
  var SURFACE_FLIP_Y = 1;
  var SECOND_SCREEN_TEXTURE = "fire-v-player";
  var BROWSER_TEXTURE_WAIT_MS = 8e3;
  var BROWSER_TEXTURE_REPOINT_MS = [5e3, 15e3, 4e4];
  var ASSETS_URL = "https://firer.at/files/fvp";
  var TUBI_SCRIPT_MS = 2e4;
  var TUBI_RESTART_MS = 6e4;
  var TUBI_RESTARTS = 2;
  var UPDATE_TRIES = 3;
  var UPDATE_TRY_EVERY_MS = 3e3;
  var UPDATE_START_MS = 3e4;

  // src/core/fire-log.ts
  function createFireLog() {
    const MAX_LINES = 400;
    const MAX_LINE = 600;
    const OURS = /^(\[(Core|CORE|PlaylistPanel|NativeScreen|YouTubeNative|TubiNative|SiteBrowser|Screen|Screen share|Twitch|Media|MediaSwitch|Player|PLAYER|i18n|Notice)\]|Websocket |VIDYA: )/;
    const lines = [];
    const listeners = /* @__PURE__ */ new Set();
    const started2 = Date.now();
    const clock = () => {
      const d = /* @__PURE__ */ new Date();
      return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
    };
    const text = (arg) => {
      if (typeof arg === "string") return arg;
      if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
      if (arg && typeof arg === "object") {
        try {
          return JSON.stringify(arg).slice(0, 200);
        } catch (e) {
          return String(arg);
        }
      }
      return String(arg);
    };
    const SECRET_QUERY = /([?&](?:access_token|accesstoken|token|auth|key|api_key|apikey|sig|signature|secret|password|session|sessionid|x-amz-[a-z-]+|x-goog-[a-z-]+|expires|policy|key-pair-id)=)[^&\s"'#]*/gi;
    const SECRET_FIELD = /("(?:userId|user_id|uid|token|accessToken|access_token|password|secret|session)"\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d+)/gi;
    const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/?#"']+@/gi;
    const redact = (s) => s.replace(URL_LOGIN, "$1...@").replace(SECRET_QUERY, "$1...").replace(SECRET_FIELD, '$1"..."');
    const add = (level, args) => {
      if (!args.length || typeof args[0] !== "string" || !OURS.test(args[0])) return;
      const line = redact(`${clock()} ${level === "log" ? "" : `${level.toUpperCase()} `}${args.map(text).join(" ")}`).slice(0, MAX_LINE);
      lines.push(line);
      if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
      listeners.forEach((f) => {
        try {
          f(line);
        } catch (e) {
        }
      });
    };
    const levels = ["log", "info", "warn", "error"];
    for (const level of levels) {
      const original = console[level];
      if (typeof original !== "function") continue;
      console[level] = function(...args) {
        try {
          add(level, args);
        } catch (e) {
        }
        return original.apply(this, args);
      };
    }
    return {
      /** The last `n` lines (all of them by default), oldest first. */
      lines(n) {
        return n ? lines.slice(-n) : lines.slice();
      },
      /** Calls f(line) for each line from now on; returns a function that stops it. */
      listen(f) {
        listeners.add(f);
        return () => listeners.delete(f);
      },
      /** When it began, for share. */
      started: started2,
      // Replaced immediately below by Object.assign so every reload gets the latest share().
      share: async () => ({ ok: false, reason: "" })
    };
  }
  var fireLog = typeof FireLog !== "undefined" ? FireLog : createFireLog();
  Object.assign(fireLog, {
    /**
     * Uploads the log to this player's server (server/logs.js), which keeps it a week at a short
     * address to share. `about` lines go first (the player's version, the client, the screen).
     */
    async share(serverUrl, about) {
      const MAX_SHARE_BYTES = 300 * 1024;
      const logRef = typeof FireLog !== "undefined" ? FireLog : fireLog;
      const lines = logRef.lines();
      const to = new URL(serverUrl);
      if (to.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(to.hostname)) {
        return { ok: false, reason: "The server isn't on https, so the log would be sent unencrypted." };
      }
      const head = [
        ...about || [],
        ...logRef.started ? [`Log started ${Math.round((Date.now() - logRef.started) / 1e3)}s before it was shared.`] : [],
        ""
      ].join("\n");
      const bytes = (str) => new TextEncoder().encode(str).length;
      let left = MAX_SHARE_BYTES - bytes(head);
      let from = lines.length;
      while (from > 0) {
        const size = bytes(lines[from - 1]) + 1;
        if (size > left) break;
        left -= size;
        from--;
      }
      const body = [head, ...lines.slice(from)].join("\n");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15e3);
      try {
        const r = await fetch(`${serverUrl}/api/locked-logs`, {
          method: "POST",
          body,
          headers: { "Content-Type": "text/plain" },
          credentials: "omit",
          signal: controller.signal
        });
        const answer = await r.json().catch(() => ({}));
        if (!r.ok || !answer.code) return { ok: false, reason: answer.error || `The server answered ${r.status}.` };
        return { ok: true, code: String(answer.code), url: `${serverUrl}/log/${answer.code}` };
      } catch (e) {
        const err = e;
        return {
          ok: false,
          reason: err && err.name === "AbortError" ? "The server didn't answer in time." : "Couldn't reach the server."
        };
      } finally {
        clearTimeout(timer);
      }
    }
  });

  // src/core/head-tracking.ts
  function trackHead(core) {
    const scene = core.banterScene();
    if (!scene || core.onHeadPose) return;
    core.onHeadPose = (e) => {
      const head = e && e.detail && e.detail.head;
      if (head && head.position && head.rotation) core.lastHead = head;
    };
    if (scene.On) scene.On("pose-update", core.onHeadPose);
  }
  async function setupHeadMarker(core) {
    const scene = core.banterScene();
    if (core.headMarker || core.destroyed || !scene || !core.inWorld()) return;
    if (!core.onHeadUserLeft) {
      core.onHeadUserLeft = (e) => {
        if (e && e.detail && e.detail.isLocal) core.removeHeadMarker();
      };
      core.onHeadUserJoined = (e) => {
        if (!(e && e.detail && e.detail.isLocal) || core.headMarker) return;
        clearTimeout(core.headRejoinTimer);
        core.headRejoinTimer = setTimeout(
          () => core.setupHeadMarker().catch((err) => console.warn("[Core] Could not follow the head:", err)),
          5e3
        );
      };
      if (scene.On) {
        scene.On("user-left", core.onHeadUserLeft);
        scene.On("user-joined", core.onHeadUserJoined);
      }
    }
    const uid = scene.localUser && scene.localUser.uid || window.user && window.user.id;
    if (!uid) return;
    const go = await core.makeObject("FireVPlayer_HeadMarker");
    if (core.headMarker || core.destroyed) {
      core.destroyObject(go);
      return;
    }
    core.headMarker = go;
    if (typeof BS.AttachedObject === "function") {
      const head = BS.AvatarBoneName && BS.AvatarBoneName.HEAD !== void 0 ? BS.AvatarBoneName.HEAD : 0;
      const attached = await core.addComponent(go, new BS.AttachedObject({ uid, avatarAttachmentPoint: head }));
      if (core.headMarker !== go) return;
      await attached.Attach(uid);
    } else if (typeof scene.LegacyAttachObject === "function" && BS.LegacyAttachmentPosition && BS.LegacyAttachmentPosition.HEAD !== void 0) {
      await scene.LegacyAttachObject(go, uid, BS.LegacyAttachmentPosition.HEAD);
    } else {
      console.log("[Core] No way to attach to the head here, so the panel uses pose-update.");
      return;
    }
    if (core.headMarker !== go) return;
    if (typeof go.WatchTransform !== "function" || !(BS.PN || BS.PropertyName)) return;
    try {
      await watchHead(core, go);
    } catch (e) {
      console.warn("[Core] Could not watch the head marker:", e);
      return;
    }
    core.headWatched = go;
    console.log("[Core] Following the head.");
    core.syncHeadWatch();
  }
  async function watchHead(core, go) {
    const PN = BS.PN || BS.PropertyName;
    await go.WatchTransform([PN.position, PN.rotation], (t) => {
      if (core.headMarker !== go || !t || !t.position) return;
      core.headMarkerPose = { position: t.position, rotation: t.rotation };
      core.updateSpatialVolume(t.position);
    });
  }
  function syncHeadWatch(core) {
    const go = core.headMarker;
    if (!go || core.destroyed || typeof go.WatchTransform !== "function") return;
    const U = typeof BS !== "undefined" && BS.Unity;
    const readable = !!(U && U.Transform && typeof go.GetComponentAsync === "function");
    const want = !readable || core.fadesVolume() || !!(core.playlistPanel && core.playlistPanel.visible);
    if (core.headWatched === void 0 || core.headWatched === go === want) return;
    core.headWatched = want ? go : null;
    Promise.resolve().then(() => want ? watchHead(core, go) : go.WatchTransform([], () => {
    })).catch((e) => {
      if (!want) return;
      if (core.headWatched === go) core.headWatched = null;
      console.warn("[Core] Could not watch the head marker:", e);
    });
  }
  function removeHeadMarker(core) {
    clearTimeout(core.headRejoinTimer);
    if (core.headMarker) core.destroyObject(core.headMarker);
    core.headMarker = null;
    core.headWatched = void 0;
    core.headMarkerPose = null;
  }
  async function watchWorldPose(core, go, key) {
    const PN = BS.PN || BS.PropertyName;
    if (!go || typeof go.WatchTransform !== "function" || !PN) return;
    try {
      await go.WatchTransform([PN.position, PN.rotation], (t) => {
        if (t && t.position) core[key] = { position: t.position, rotation: t.rotation };
      });
    } catch (e) {
      console.warn(`[Core] Could not watch ${go.name}:`, e);
    }
  }
  function headPose(core) {
    const m = core.headMarkerPose;
    if (m && m.position) return Object.assign({ source: "marker" }, m);
    return core.lastHead ? Object.assign({ source: "pose-update" }, core.lastHead) : null;
  }
  async function freshHeadPose(core) {
    const marker = core.headMarker;
    const U = typeof BS !== "undefined" && BS.Unity;
    try {
      if (marker && U && U.Transform && typeof marker.GetComponentAsync === "function") {
        if (core.headTransformOf !== marker) {
          core.headTransform = await marker.GetComponentAsync(U.Transform);
          core.headTransformOf = marker;
        }
        const t = core.headTransform;
        if (t) {
          const [position, rotation] = await Promise.all([
            t.GetPosition(),
            t.GetRotation()
          ]);
          if (position && rotation && core.headMarker === marker) core.headMarkerPose = { position, rotation };
        }
      }
    } catch (e) {
      if (core.headWatched === null) core.headMarkerPose = null;
    }
    return core.headPose();
  }

  // src/core/audio-mode.ts
  function setupSpatial(core) {
    const scene = core.banterScene();
    if (!scene || core.onPoseUpdate) return;
    core.loadAudioPref();
    core.spatialSentAt = Date.now();
    core.onPoseUpdate = (e) => {
      const marker = core.headMarkerPose;
      const head = marker && marker.position ? marker : e && e.detail && e.detail.head;
      core.updateSpatialVolume(head && head.position);
    };
    if (scene.On) scene.On("pose-update", core.onPoseUpdate);
    if ((core.audioMode() === "2d" || core.hasAudioPosition()) && !core.canSetSpeakers()) {
      console.warn(
        `[Core] audio-3d="false" (2D) and the audio positions need the SDK's typed API (BS.Unity), which this app doesn't have: they do nothing here.`
      );
    }
    core.audioTimer = setInterval(() => {
      core.audioTick = (core.audioTick || 0) + 1;
      if (Date.now() < (core.audioBusyUntil || 0) || core.audioTick % 6 === 0) core.applyAudio(false);
    }, AUDIO_CHECK_MS);
  }
  function updateSpatialVolume(core, position, now) {
    if (position) core.spatialHead = position;
    position = position || core.spatialHead;
    if (core.blocked) return;
    const at = Date.now();
    if (!now && at - (core.spatialSentAt || 0) <= 500) return;
    core.spatialSentAt = at;
    if (core.fadesVolume() && position) {
      const from = core.audioWorldPosition();
      const minDistance = Number(core.params["spatial-min-distance"]);
      const maxDistance = Number(core.params["spatial-max-distance"]);
      const a = position.x - from.x;
      const b = position.y - from.y;
      const c = position.z - from.z;
      const distance = Math.sqrt(a * a + b * b + c * c);
      const fade = Math.max(0, Math.min(1, (maxDistance - (distance - minDistance)) / maxDistance));
      core.spatialFade = Number.isFinite(fade) ? fade : 1;
    } else {
      core.spatialFade = 1;
    }
    const roundedVolume = core.heardVolume();
    if (core.tempVolume != roundedVolume && (core.tempVolume !== void 0 || core.fadesVolume())) {
      Promise.resolve(core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: roundedVolume, type: "spatial" })).catch(
        () => {
        }
      );
    }
    core.tempVolume = roundedVolume;
  }
  function audioMode(core) {
    if (core.viewerAudio === "2d" || core.viewerAudio === "3d") return core.viewerAudio;
    return String(core.params["audio-3d"]).toLowerCase() === "false" ? "2d" : "3d";
  }
  function audioWorldPosition(core) {
    const p = core.vec3(core.params["audio-position"], null) || core.vec3(core.params.position, [0, 0, 0]);
    return { x: p[0], y: p[1], z: -p[2] };
  }
  function audioSidePosition(core, side) {
    const p = core.vec3(core.params["audio-position-" + side], null);
    return p ? { x: p[0], y: p[1], z: -p[2] } : null;
  }
  function hasAudioPosition(core) {
    return !!(core.vec3(core.params["audio-position"], null) || core.audioSidePosition("left") || core.audioSidePosition("right"));
  }
  function canSetSpeakers() {
    const U = typeof BS !== "undefined" && BS.Unity;
    return !!(U && U.AudioSource);
  }
  function wantsRealAudio(core) {
    return core.canSetSpeakers() && (core.audioMode() === "2d" || core.hasAudioPosition());
  }
  function fadeOn(core) {
    return core.viewerFade ? core.viewerFade === "on" : core.params.spatial === "true";
  }
  function fadesVolume(core) {
    return core.fadeOn() && !(core.audioMode() === "3d" && core.realAudio);
  }
  function loadAudioPref(core) {
    try {
      const saved = localStorage.getItem(AUDIO_PREF_KEY);
      if (saved === "2d" || saved === "3d") core.viewerAudio = saved;
      const fade = localStorage.getItem(FADE_PREF_KEY);
      if (fade === "on" || fade === "off") core.viewerFade = fade;
    } catch (e) {
    }
    return core.audioMode();
  }
  function setFade(core, fade) {
    if (core.blocked) return;
    const space = core.params.spatial === "true" ? "on" : "off";
    core.viewerFade = (fade === "on" || fade === "off") && fade !== space ? fade : null;
    try {
      if (core.viewerFade) localStorage.setItem(FADE_PREF_KEY, core.viewerFade);
      else localStorage.removeItem(FADE_PREF_KEY);
    } catch (e) {
    }
    core.applyAudio(true).then(() => core.showToast(`Distance fade: ${core.fadeOn() ? "on" : "off"}${core.viewerFade ? "" : " (the space's setting)"}`, 4e3));
  }
  function fadeLabel(core) {
    return (core.fadeOn() ? "On" : "Off") + (core.viewerFade ? "" : " (default)");
  }
  function audioFadeRange(core) {
    if (!core.fadeOn()) return [1e5, 100001];
    const min = Math.max(0.01, Number(core.params["spatial-min-distance"]) || 0.01);
    return [min, min + Math.max(0.01, Number(core.params["spatial-max-distance"]) || 0.01)];
  }
  function setAudioMode(core, mode) {
    if (core.blocked) return;
    const space = String(core.params["audio-3d"]).toLowerCase() === "false" ? "2d" : "3d";
    core.viewerAudio = (mode === "2d" || mode === "3d") && mode !== space ? mode : null;
    try {
      if (core.viewerAudio) localStorage.setItem(AUDIO_PREF_KEY, core.viewerAudio);
      else localStorage.removeItem(AUDIO_PREF_KEY);
    } catch (e) {
    }
    core.updateScreen();
    core.applyAudio(true).then(() => {
      const now = core.audioMode();
      if (!core.canSetSpeakers()) {
        return core.showToast(
          `This app can't change where sound comes from yet, so ${now.toUpperCase()} does nothing here.`,
          7e3
        );
      }
      core.showToast(`Sound: ${now.toUpperCase()}${core.viewerAudio ? "" : " (the space's setting)"}`, 4e3);
    });
  }
  function audioModeLabel(core) {
    return core.audioMode().toUpperCase() + (core.viewerAudio ? "" : " (default)");
  }

  // src/core/audio-speakers.ts
  function audioScreenObject(core) {
    const U = typeof BS !== "undefined" && BS.Unity;
    if (!U || !U.AudioSource) return null;
    const go = core.nativeScreen ? core.nativeScreen.go : core.browser && !core.browser.surface ? core.browser.go : null;
    return go && typeof go.GetComponentsInChildrenAsync === "function" ? go : null;
  }
  async function applyAudio(core, force) {
    if (force) core.audioBusyUntil = Date.now() + 2e4;
    if (core.destroyed || core.audioApplying) {
      if (force) core.audioAgain = true;
      return;
    }
    core.audioApplying = true;
    try {
      const mode = core.audioMode();
      const browser = core.browser;
      if (browser && browser.component && !browser.surface && ("rolloffMode" in browser.component || core.modernSdk())) {
        const linear = mode === "3d" && core.fadeOn();
        const [min, max] = core.audioFadeRange();
        const fade = linear ? `2|${min}|${max}` : "0";
        if (browser.audioFade !== fade) {
          browser.audioFade = fade;
          browser.component.rolloffMode = linear ? 2 : 0;
          if (linear) {
            browser.component.maxDistance = max;
            browser.component.minDistance = min;
          }
        }
      }
      const go = core.audioScreenObject();
      const moved = core.hasAudioPosition();
      let real = false;
      if (go) {
        let sources = [];
        try {
          sources = await go.GetComponentsInChildrenAsync(BS.Unity.AudioSource) || [];
        } catch (e) {
          sources = [];
        }
        const p = core.params;
        const ids = sources.map((s) => s && (s.handle != null ? s.handle : s.unityId));
        const speakers = ids.every((id) => id != null) ? ids.join(",") : sources.length;
        const key = `${mode}|${core.fadeOn()}|${moved ? [p["audio-position"], p["audio-position-left"], p["audio-position-right"]].join("/") : ""}|${speakers}`;
        core.audioLooks = (core.audioLooks || 0) + 1;
        if (sources.length && (force || core.audioTouched !== go || core.audioKey !== key || core.audioLooks % 5 === 0)) {
          const places = await core.speakerPlaces(go, sources.length);
          const set = await Promise.all(sources.map((source, i) => core.setSpeaker(source, mode, moved, places[i])));
          core.audioSides = set.map((r) => r.label);
          core.audioSet = set.some((r) => r.side !== "failed");
          if (core.audioTouched !== go || core.audioKey !== key) {
            console.log(
              `[Core] Sound: ${mode}${moved ? ", placed" : ""}, on ${sources.length} speaker(s): ${(core.audioSides || []).join(", ")}.`
            );
          }
          core.audioTouched = go;
          core.audioKey = key;
        }
        real = sources.length > 0 && core.audioTouched === go && !!core.audioSet;
      }
      if (real !== !!core.realAudio || force) {
        core.realAudio = real;
        core.updateSpatialVolume(null, true);
      }
    } catch (e) {
      console.warn("[Core] Could not set the sound:", e);
    } finally {
      core.audioApplying = false;
      core.syncHeadWatch();
      if (core.audioAgain) {
        core.audioAgain = false;
        core.applyAudio(true);
      }
    }
  }
  async function setSpeaker(core, sourceRaw, mode, moved, place) {
    const source = sourceRaw;
    try {
      await source.SetSpatialBlend(mode === "3d" ? 1 : 0);
      if (mode === "3d" && core.nativeScreen) {
        const [min, max] = core.audioFadeRange();
        const modes = BS.Unity && BS.Unity.AudioRolloffMode;
        await source.SetRolloffMode(modes && modes.Linear !== void 0 ? modes.Linear : 1);
        await source.SetMinDistance(0.01);
        await source.SetMaxDistance(max);
        await source.SetMinDistance(min);
      }
      const name = String(place ? place.name : typeof source.GetName === "function" ? await source.GetName() : "");
      const side = /left/i.test(name) ? "left" : /right/i.test(name) ? "right" : "both";
      if (moved) {
        const at = side !== "both" && core.audioSidePosition(side) || core.audioWorldPosition();
        const transform = place ? place.transform : await core.speakerTransform(source);
        if (transform) await transform.SetPosition(new BS.Vector3(at.x, at.y, at.z));
        else if (!core.audioWarned) {
          core.audioWarned = true;
          console.warn("[Core] This app gives no way to move a speaker.");
        }
      }
      return { side, label: `${name || "speaker"} (${side})` };
    } catch (e) {
      if (!core.audioWarned) {
        core.audioWarned = true;
        console.warn("[Core] Could not set a speaker:", e);
      }
      return { side: "failed", label: "failed" };
    }
  }
  async function speakerPlaces(go, count) {
    try {
      const all = await go.GetComponentsInChildrenAsync(BS.Unity.Transform) || [];
      const named = await Promise.all(
        all.map(async (transform) => ({
          transform,
          name: String(typeof transform.GetName === "function" ? await transform.GetName() : "")
        }))
      );
      const speakers = named.filter(
        (p) => /speaker|sound/i.test(p.name) && typeof p.transform.SetPosition === "function"
      );
      return speakers.length === count ? speakers : [];
    } catch (e) {
      return [];
    }
  }
  async function speakerTransform(sourceRaw) {
    const source = sourceRaw;
    const callGetTransform = async (o) => o && typeof o.GetTransform === "function" ? await o.GetTransform() : null;
    const callGetGameObject = async (o) => o && typeof o.GetGameObject === "function" ? await o.GetGameObject() : null;
    let t = await callGetTransform(source);
    if (!t) {
      const go = await callGetGameObject(source);
      t = await callGetTransform(go) || (go && typeof go.GetComponentAsync === "function" && BS.Unity && BS.Unity.Transform ? await go.GetComponentAsync(BS.Unity.Transform) : null);
    }
    return t && typeof t.SetPosition === "function" ? t : null;
  }

  // src/core/buttons-screen.ts
  function screenButtonLayout(core) {
    const playPause = core.params["play-pause-button"] !== "false";
    const reload = core.params["reload-button"] !== "false";
    if (!playPause && !reload) {
      return { Playlist: -0.633, SkipBack: -0.332, SkipForward: -0.081, Mute: 0.23, VolumeDown: 0.471, VolumeUp: 0.693 };
    }
    const groups = [
      ["Playlist", reload && "Reload"],
      [playPause && "PlayPause", "SkipBack", "SkipForward"],
      ["Mute", "VolumeDown", "VolumeUp"]
    ].map((g) => g.filter((item) => Boolean(item)));
    const STEP = 0.24;
    const GAP = 0.31;
    const CENTRE = 0.03;
    const layout = {};
    let x = 0;
    groups.forEach((group, i) => {
      if (i) x += GAP - STEP;
      group.forEach((name) => {
        layout[name] = x;
        x += STEP;
      });
    });
    const shift = CENTRE - (x - STEP) / 2;
    Object.keys(layout).forEach((name) => {
      layout[name] = Math.round((layout[name] + shift) * 1e3) / 1e3;
    });
    return layout;
  }
  async function setupBrowserUi(core) {
    const p = core.params;
    const screenPos = core.vec3(p.position, [0, 0, 0]);
    const yScale = core.vec3(p.scale, [1, 1, 1])[1];
    const under = [screenPos[0], screenPos[1] - yScale * 0.335, screenPos[2]];
    const position = p["button-position"] === "0 0 0" && !core.positionIsSet("button-position") ? under : core.vec3(p["button-position"], under);
    const rotation = core.vec3(p["button-rotation"] === "0 0 0" ? p.rotation : p["button-rotation"], [0, 0, 0]);
    core.buttonsTransform = {
      position: core.toUnityPos(position),
      rotation: core.toUnityEuler(rotation),
      scale: core.toVector3(core.vec3(p["button-scale"], [1, 1, 1]))
    };
    core.playlistContainer = await core.makeObject("FireVPlayer_Buttons", core.buttonsTransform);
    const row = await core.fillButtonRow(core.playlistContainer);
    core.playlistButtonHolder = row.playlistHolder;
    core.playlistButtonText = row.playlistLabel;
    core.playlistLabelKaraoke = row.labelKaraoke;
    core.muteButton = row.muteButton;
    core.playPauseButton = row.playPauseButton;
    core.extraButtonRows = [];
    for (const n of core.extraButtonRowNumbers || []) {
      try {
        const rot = p[`button-${n}-rotation`];
        const container = await core.makeObject(`FireVPlayer_Buttons${n}`, {
          position: core.toUnityPos(core.vec3(p[`button-${n}-position`], under)),
          rotation: core.toUnityEuler(core.vec3(!rot || rot === "0 0 0" ? p.rotation : rot, [0, 0, 0])),
          scale: core.toVector3(core.vec3(p[`button-${n}-scale`], [1, 1, 1]))
        });
        core.extraButtonRows.push(__spreadValues({ container }, await core.fillButtonRow(container, n)));
      } catch (e) {
        console.error(`[Core] Could not create button row ${n}:`, e);
      }
    }
    const labelled = [row, ...core.extraButtonRows].filter((r) => r.playlistHolder);
    if (labelled.some((r) => r.labelKaraoke !== !!core.isKaraoke)) {
      core.setPlaylistLabel(!!core.isKaraoke).catch((e) => console.error("[Core] Could not change the Playlist button label:", e));
    }
    core.updateScreenButtons();
  }
  async function fillButtonRow(core, container, n = "") {
    const layout = core.screenButtonLayout();
    const labelKaraoke = !!core.isKaraoke;
    const playlist = core.hasPlaylistButton(n) ? await core.setupPlaylistButton(container, n) : { holder: null, label: null };
    await core.setupVolButton(true, container, n);
    await core.setupVolButton(false, container, n);
    const muteButton = await core.setupMuteButton(container, n);
    await core.setupSkipButton(true, container, n);
    await core.setupSkipButton(false, container, n);
    if (layout.Reload !== void 0) {
      await core.setupButton(
        container,
        `Reload${n}`,
        layout.Reload,
        core.params["data-reload-icon-url"],
        () => core.reloadScreen()
      );
    }
    let playPauseButton = null;
    if (layout.PlayPause !== void 0) {
      playPauseButton = await core.setupSwapButton(
        container,
        `ButtonPlayPause${n}`,
        new BS.Vector3(layout.PlayPause, 0, 0),
        {
          pause: core.params["data-pause-icon-url"],
          play: core.params["data-play-icon-url"]
        },
        () => core.sendMessage({ path: Commands.TOGGLE_PAUSE })
      );
    }
    return {
      playlistHolder: playlist.holder,
      playlistLabel: playlist.label,
      labelKaraoke,
      muteButton,
      playPauseButton
    };
  }
  function hasPlaylistButton(core, n = "") {
    return core.params[n ? `button-${n}-playlist` : "button-playlist"] !== "false";
  }
  async function setupSwapButton(core, parent, name, position, icons, callback, size = 0.2, alive) {
    const holder = await core.makeObject(`FireVPlayer_${name}`, { parent, position });
    if (alive && !alive()) return null;
    const button = { holder, icons: {}, state: null, shown: true };
    for (const state of Object.keys(icons)) {
      const go = await core.makeIconButton(
        `FireVPlayer_${name}_${state}`,
        holder,
        new BS.Vector3(0, 0, 0),
        size,
        icons[state],
        callback,
        void 0,
        alive
      );
      if (alive && !alive()) return null;
      button.icons[state] = go;
      core.setActive(go, false);
    }
    const group = Object.values(button.icons);
    group.forEach((go) => {
      go.fvpPressGroup = group;
    });
    return button;
  }
  function showSwapButton(core, button, state, shown = true) {
    if (!button) return;
    if (button.shown !== shown) {
      button.shown = shown;
      core.setActive(button.holder, shown);
    }
    if (button.state === state) return;
    button.state = state;
    Object.keys(button.icons).forEach((key) => core.setActive(button.icons[key], key === state));
  }
  function isHost(core) {
    const p = core.player;
    return !!(p && p.host && window.user && p.host.id === window.user.id);
  }
  function updateScreenButtons(core) {
    const mute2 = core.params.mute === "true" ? "unmute" : "mute";
    const p = core.player;
    const play = p && p.paused ? "play" : "pause";
    const host = core.isHost();
    core.showSwapButton(core.muteButton, mute2);
    core.showSwapButton(core.handMuteButton, mute2);
    core.updateHandVolume();
    core.showSwapButton(core.playPauseButton, play, host);
    (core.extraButtonRows || []).forEach((row) => {
      core.showSwapButton(row.muteButton, mute2);
      core.showSwapButton(row.playPauseButton, play, host);
    });
  }
  async function setupButton(core, playlistContainer, name, xOffset, iconUrl, callback, text) {
    const holder = await core.makeObject(`FireVPlayer_Button${name}`, {
      parent: playlistContainer,
      position: new BS.Vector3(xOffset, 0, 0)
    });
    await core.makeIconButton(`FireVPlayer_Button${name}Icon`, holder, new BS.Vector3(0, 0, 0), 0.2, iconUrl, callback);
    const label2 = text ? await core.makeButtonLabel(name, holder, text) : null;
    return { holder, label: label2 };
  }
  async function setupPlaylistButton(core, playlistContainer, n = "") {
    const playlistIconUrl = core.params["data-playlist-icon-url"];
    const buttonText = core.isKaraoke ? "Singers" : "Playlist";
    return core.setupButton(
      playlistContainer,
      `Playlist${n}`,
      core.screenButtonLayout().Playlist,
      playlistIconUrl,
      () => core.openPlaylist(n ? `row${n}` : void 0),
      buttonText
    );
  }
  function makeButtonLabel(core, name, holder, text) {
    return core.makeImage(
      `FireVPlayer_Button${name}Text`,
      holder,
      new BS.Vector3(0, -0.15, -5e-3),
      0.32,
      0.08,
      core.assetUrl(`${text}Label.png`)
    );
  }
  async function setPlaylistLabel(core, karaoke) {
    if (!core.playlistContainer) return;
    const token = core.playlistLabelToken = {};
    const text = karaoke ? "Singers" : "Playlist";
    if (core.playlistButtonHolder) {
      const old = core.playlistButtonText;
      const label2 = await core.makeButtonLabel("Playlist", core.playlistButtonHolder, text);
      if (token !== core.playlistLabelToken || !core.playlistButtonHolder) {
        core.destroyObject(label2);
        return;
      }
      core.playlistButtonText = label2;
      core.playlistLabelKaraoke = !!karaoke;
      core.destroyObject(old);
    }
    for (const row of core.extraButtonRows || []) {
      if (!row.playlistHolder) continue;
      const was = row.playlistLabel;
      const made = await core.makeButtonLabel("Playlist", row.playlistHolder, text);
      if (token !== core.playlistLabelToken || !core.extraButtonRows || !core.extraButtonRows.includes(row)) {
        core.destroyObject(made);
        return;
      }
      row.playlistLabel = made;
      row.labelKaraoke = !!karaoke;
      core.destroyObject(was);
    }
  }
  function setupVolButton(core, isUp, playlistContainer, n = "") {
    const volIconUrl = isUp ? core.params["data-vol-up-icon-url"] : core.params["data-vol-down-icon-url"];
    const name = isUp ? "VolumeUp" : "VolumeDown";
    return core.setupButton(
      playlistContainer,
      `${name}${n}`,
      core.screenButtonLayout()[name],
      volIconUrl,
      () => core.volume(isUp)
    );
  }
  function setupSkipButton(core, isBack, playlistContainer, n = "") {
    const skipIconUrl = isBack ? core.params["data-skip-backward-icon-url"] : core.params["data-skip-forward-icon-url"];
    const name = isBack ? "SkipBack" : "SkipForward";
    return core.setupButton(
      playlistContainer,
      `${name}${n}`,
      core.screenButtonLayout()[name],
      skipIconUrl,
      () => isBack ? core.back() : core.forward()
    );
  }
  function setupMuteButton(core, playlistContainer, n = "") {
    return core.setupSwapButton(
      playlistContainer,
      `ButtonMute${n}`,
      new BS.Vector3(core.screenButtonLayout().Mute, 0, 0),
      {
        mute: core.params["data-mute-icon-url"],
        unmute: core.params["data-unmute-icon-url"]
      },
      () => core.mute()
    );
  }
  function hasUiKit() {
    const UIClass = typeof window !== "undefined" && window.BS && (BS.UI || BS.BanterUI);
    return !!(UIClass && UIClass.prototype && typeof UIClass.prototype.CreateKitButton === "function");
  }

  // src/core/buttons-playlist.ts
  function playlistUnavailable(core, reason = "failed") {
    const what = core.isKaraoke ? "Singers" : "playlist";
    let logMsg;
    let screenMsg;
    switch (reason) {
      case "no-kit":
        logMsg = `[Core] Cannot open the ${what} panel: this client does not have the UI Kit.`;
        screenMsg = `This client can't open the ${what} panel.`;
        break;
      case "not-in-world":
        logMsg = `[Core] Cannot open the ${what} panel: not in a world with the BS SDK.`;
        screenMsg = `The ${what} panel only works in a world.`;
        break;
      case "not-ready":
        logMsg = `[Core] Cannot open the ${what} panel: the panel is still loading.`;
        screenMsg = `The ${what} panel is still loading.`;
        break;
      default:
        logMsg = `[Core] Cannot open the ${what} panel: the panel failed to build.`;
        screenMsg = `Couldn't open the ${what} panel.`;
        break;
    }
    console.warn(logMsg);
    try {
      core.notice(screenMsg);
    } catch (e) {
      console.error("[Core] Could not show playlist notice:", e);
    }
    try {
      if (core.browser && !core.nativeScreen && typeof Commands !== "undefined" && Commands.SCREEN_NOTICE) {
        Promise.resolve(core.sendBrowserMessage({ path: Commands.SCREEN_NOTICE, data: { text: screenMsg } }, true)).catch(
          () => {
          }
        );
      }
    } catch (e) {
    }
  }
  function openPlaylist(core, where) {
    if (core.blocked) return;
    if (core.destroyed) {
      console.warn("[Core] Cannot open the playlist panel: the player was destroyed.");
      return;
    }
    const now = Date.now();
    if (core._lastPlaylistToggle && now - core._lastPlaylistToggle < 600) return;
    core._lastPlaylistToggle = now;
    if (core.playlistPanel) {
      console.log("[Core] Playlist button pressed (toggling the in-world panel).");
      try {
        Promise.resolve(core.playlistPanel.toggle(where)).catch((e) => {
          console.error("[Core] Could not open the playlist panel:", e);
          core.playlistUnavailable("failed");
        });
      } catch (e) {
        console.error("[Core] Could not open the playlist panel:", e);
        core.playlistUnavailable("failed");
      }
      return;
    }
    const reason = core.playlistPanelFailed ? "failed" : !core.inWorld() ? "not-in-world" : !hasUiKit() ? "no-kit" : "not-ready";
    core.playlistUnavailable(reason);
  }
  function openPage(core, url) {
    const shown = core.urlForLog(url);
    try {
      if (typeof window.openPage === "function") {
        console.log("[Core] Opening page with window.openPage:", shown);
        window.openPage(url);
        return true;
      }
      if (window.banter && typeof window.banter.openPage === "function") {
        console.log("[Core] Opening page with banter.openPage:", shown);
        window.banter.openPage(url);
        return true;
      }
      const scene = core.banterScene();
      if (scene && typeof scene.OpenPage === "function") {
        console.log("[Core] Opening page with the scene's OpenPage:", shown);
        scene.OpenPage(url);
        return true;
      }
    } catch (e) {
      console.error("[Core] Failed to open page:", e);
      return false;
    }
    console.warn(`[Core] No openPage API available. URL: ${shown}`);
    return false;
  }
  function shouldUsePlaylistPanel(core) {
    if (!window.isBanter) return false;
    const hasKit = hasUiKit();
    const mode = String(core.params["playlist-ui"] || "auto").toLowerCase();
    if (mode === "page") {
      console.log('[Core] playlist-ui="page" is no longer supported; using the in-world panel instead.');
    }
    console.log(
      `[Core] UI Kit ${hasKit ? "found" : "missing"}: ${hasKit ? "using the in-world panel" : "the in-world playlist panel is unavailable in this client"}.`
    );
    return hasKit;
  }
  async function setupPlaylistPanel(core) {
    core.playlistPanelFailed = false;
    try {
      if (typeof FvpI18n === "undefined") {
        let timer;
        const waited = await Promise.race([
          core.setupScript(null, "i18n").then(() => true),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(false), 8e3);
          })
        ]);
        clearTimeout(timer);
        if (!waited) console.warn("[Core] i18n.js took over 8s to load: the panel stays in English.");
      }
      if (core.destroyed) return;
      if (typeof FirePlaylistPanel === "undefined") {
        await core.setupScript(null, "playlist-panel");
        if (core.destroyed) return;
      }
      if (typeof FirePlaylistPanel === "undefined") {
        throw new Error("FirePlaylistPanel did not load.");
      }
      console.log("[Core] Creating the in-world playlist panel.");
      core.playlistPanel = new FirePlaylistPanel(core);
      core.playlistPanel.build();
      markPlaylistReady(core);
    } catch (e) {
      console.error("[Core] Could not create the in-world playlist panel:", e);
      core.playlistPanel = null;
      core.playlistPanelFailed = true;
      if (!core.destroyed) markPlaylistReady(core);
    }
  }

  // src/core/buttons-singer.ts
  async function setupJoinLeaveButton(core) {
    if (!core.playlistContainer || !core.inWorld()) return;
    core.removeJoinLeaveButton();
    const token = core.singerToken = {};
    const made = core.singerButtonElements = [];
    const alive = () => {
      if (token === core.singerToken) return true;
      made.forEach((go) => core.destroyObject(go));
      return false;
    };
    const p = core.params;
    const world = p["singer-button-space"] === "world";
    const position = core.toUnityPos(core.vec3(p["singer-button-position"], [0, 0, 0]));
    const rotation = core.toUnityEuler(core.vec3(p["singer-button-rotation"], [0, 0, 0]));
    const button = await core.makeObject("FireVPlayer_SingerButton", {
      parent: world ? null : core.playlistContainer,
      position,
      rotation,
      layer: LAYER_UI
    });
    made.push(button);
    if (!alive()) return;
    const url = core.assetUrl("SingersButton.png");
    const front = await core.makeImage("FireVPlayer_SingerButtonFront", button, new BS.Vector3(0, 0, -5e-3), 1, 0.3, url, {
      made,
      layer: LAYER_UI
    });
    if (!alive()) return;
    const back2 = await core.makeImage("FireVPlayer_SingerButtonBack", button, new BS.Vector3(0, 0, 5e-3), 1, 0.3, url, {
      made,
      layer: LAYER_UI,
      rotation: new BS.Vector3(0, 180, 0)
    });
    if (!alive()) return;
    await core.addColliderBox(button, new BS.Vector3(1, 0.3, 0.05), true);
    button.On("click", () => {
      if (core.blocked) return;
      core.pressLook(front);
      core.pressLook(back2);
      core.openPlaylist("singer");
    });
    core.singerLayout = { world, position, rotation, parent: core.buttonsTransform };
    core.watchSingerButton(button, token);
    const triggerEnter = p["box-trigger-enter-enabled"] === "true";
    const triggerExit = p["box-trigger-exit-enabled"] === "true";
    if (triggerEnter || triggerExit) {
      const boxTrigger = await core.makeObject("FireVPlayer_BoxTrigger", {
        parent: core.playlistContainer,
        position: core.toUnityPos(core.vec3(p["box-trigger-position"], [0, 0, 0])),
        rotation: core.toUnityEuler(core.vec3(p["box-trigger-rotation"], [0, 0, 0])),
        scale: core.toVector3(core.vec3(p["box-trigger-scale"], [1, 1, 1])),
        layer: LAYER_TRIGGER
      });
      made.push(boxTrigger);
      if (!alive()) return;
      await core.addColliderBox(boxTrigger, new BS.Vector3(1, 1, 1), true);
      if (core.modernSdk() && typeof BS.ColliderEvents === "function") await core.addComponent(boxTrigger, new BS.ColliderEvents());
      else if (typeof BS.BanterColliderEvents === "function") await core.addComponent(boxTrigger, new BS.BanterColliderEvents());
      if (!alive()) return;
      core.watchBoxTrigger(boxTrigger, triggerEnter, triggerExit);
    }
  }
  function watchBoxTrigger(core, boxTrigger, triggerEnter, triggerExit) {
    const inside = /* @__PURE__ */ new Set();
    const isLocal = (d) => {
      const user = d && d.user;
      if (!user) return false;
      const scene = core.banterScene();
      return user.isLocal === true || !!(scene && scene.localUser && user.uid === scene.localUser.uid);
    };
    const part = (d) => {
      const c = d.collider;
      return String(c && typeof c === "object" ? c.id || c.name : c != null ? c : d.name);
    };
    let hasStarted = false;
    let hasStartedTimeout;
    boxTrigger.On("trigger-enter", (e) => {
      const d = e && e.detail;
      if (!isLocal(d)) return;
      const wasOutside = inside.size === 0;
      inside.add(part(d));
      if (!wasOutside) return;
      clearTimeout(hasStartedTimeout);
      const next = core.nextSinger();
      if (triggerEnter && next && window.user && next.id === window.user.id && !hasStarted) {
        if (core.player && core.player.locked) {
          core.showToast("Player is locked! The host needs to unlock it first!");
        } else if (core.player && core.player.playlist && core.player.playlist.length) {
          core.showToast("Wait for the current song to finish!");
        } else {
          core.sendMessage({ path: Commands.PLAY_KARAOKE_TRACK });
          hasStarted = true;
        }
      }
    });
    boxTrigger.On("trigger-exit", (e) => {
      const d = e && e.detail;
      if (!isLocal(d)) return;
      inside.delete(part(d));
      if (inside.size > 0) return;
      clearTimeout(hasStartedTimeout);
      hasStartedTimeout = setTimeout(() => {
        if (!hasStarted) return;
        hasStarted = false;
        if (!triggerExit) return;
        const song = core.player && core.player.playlist && core.player.playlist[0];
        if (song && song.user && window.user && song.user.id === window.user.id) {
          core.sendMessage({ path: Commands.REMOVE_FROM_PLAYERS, data: window.user.id });
        }
      }, 5e3);
    });
  }
  async function watchSingerButton(core, button, token) {
    const PN = BS.PN || BS.PropertyName;
    if (typeof button.WatchTransform !== "function" || !PN) return;
    try {
      await button.WatchTransform([PN.position, PN.rotation], (t) => {
        if (token === core.singerToken && t && t.position) core.singerPose = { position: t.position, rotation: t.rotation };
      });
    } catch (e) {
      console.warn("[Core] Could not watch the Singers button:", e);
    }
  }
  function removeJoinLeaveButton(core) {
    core.singerToken = null;
    core.singerPose = null;
    core.singerLayout = null;
    (core.singerButtonElements || []).forEach((go) => core.destroyObject(go));
    core.singerButtonElements = [];
  }
  function nextSinger(core) {
    const list = core.player && Array.isArray(core.player.players) ? core.player.players : [];
    return list.find((p) => p.a !== false) || null;
  }

  // src/core/world.ts
  function volumeShare() {
    return window.__fvpVolume || (window.__fvpVolume = { scale: 1, used: false, cores: /* @__PURE__ */ new Set() });
  }
  function getProtocol(core) {
    if (core.hostProtocol) return core.hostProtocol;
    if (core.hostUrl && (core.hostUrl.startsWith("localhost") || core.hostUrl.startsWith("127.0.0.1"))) {
      return "http";
    }
    if (typeof location !== "undefined" && location.protocol === "http:") {
      return "http";
    }
    return "https";
  }
  function getWsProtocol(core) {
    return core.getProtocol() === "http" ? "ws" : "wss";
  }
  function checkBuildMarks(core) {
    const FVP = window.FireVPlayer || {};
    if (typeof FVP.addStaleFile !== "function" || !FVP.realBuild || !FVP.realBuild(FVP.build)) return;
    const builds = FVP.builds || {};
    Object.keys(builds).forEach((name) => {
      if (FVP.realBuild(builds[name]) && builds[name] !== FVP.build) FVP.addStaleFile(name, builds[name]);
    });
    core.warnStaleFiles();
  }
  function staleFilesText() {
    const list = ((window.FireVPlayer || {}).staleFiles || []).map((x) => `${x.name}.js`);
    if (!list.length) return "";
    return `Parts of the player on this device are out of date (${list.join(", ")}), so some things may not work. Rejoining, or restarting the app, should fix it.`;
  }
  function warnStaleFiles(core) {
    const text = core.staleFilesText();
    if (!text || text === core.staleWarned || core.updateAvailable()) return;
    core.staleWarned = text;
    core.notice(text, STALE_NOTICE_MS);
  }
  function inWorld(core) {
    return !!(window.isBanter && window.BS && BS.GameObject && core.banterScene());
  }
  function vec3(str, def) {
    const p = String(str || "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
    return p.length >= 3 && !p.slice(0, 3).some(isNaN) ? [p[0], p[1], p[2]] : def;
  }
  function toUnityPos([x, y, z]) {
    return new BS.Vector3(x, y, -z);
  }
  function toUnityEuler([x, y, z]) {
    return new BS.Vector3(-x, -y, z);
  }
  function toVector3([x, y, z]) {
    return new BS.Vector3(x, y, z);
  }
  function screenTransform(core) {
    return {
      position: core.toUnityPos(core.vec3(core.params.position, [0, 0, 0])),
      rotation: core.toUnityEuler(core.vec3(core.params.rotation, [0, 0, 0])),
      scale: core.toVector3(core.vec3(core.params.scale, [1, 1, 1]))
    };
  }
  function modernSdk() {
    return !!BS.Scene && typeof BS.Browser === "function";
  }
  function bsComponent(core, name, settings, oldName, oldArgs) {
    const modernCtor = BS[name];
    if (core.modernSdk() && typeof modernCtor === "function") return new modernCtor(settings);
    const oldCtor = BS[oldName];
    if (typeof oldCtor === "function") return new oldCtor(...oldArgs || []);
    throw new Error(`This client has neither BS.${name} nor BS.${oldName}.`);
  }
  async function addComponent(go, component) {
    return await go.AddComponent(component) || component;
  }
  async function makeObject(core, name, opts = {}) {
    const config = { name };
    if (opts.parent) config.parent = opts.parent;
    if (opts.position) config.localPosition = opts.position;
    if (opts.rotation) config.localEulerAngles = opts.rotation;
    if (opts.quaternion) config.localRotation = opts.quaternion;
    if (opts.scale) config.localScale = opts.scale;
    if (opts.layer !== void 0) config.layer = opts.layer;
    const go = await new BS.GameObject(config).Async();
    if (core.destroyed) {
      try {
        if (go.Destroy) go.Destroy();
      } catch (e) {
      }
      throw new Error("The player was removed.");
    }
    core.worldObjects.push(go);
    return go;
  }
  function forgetObjects(core, list) {
    const gone = new Set(list.filter((o) => Boolean(o)));
    if (gone.size) core.worldObjects = core.worldObjects.filter((o) => !gone.has(o));
  }
  function destroyObject(core, go) {
    if (!go) return;
    core.worldObjects = core.worldObjects.filter((o) => o !== go);
    if (go.destroyed) return;
    try {
      if (go.Destroy) go.Destroy();
    } catch (e) {
      console.warn(`[Core] Could not destroy ${go.name}:`, e);
    }
  }
  function white() {
    return new BS.Vector4(1, 1, 1, 1);
  }
  async function makeIconButton(core, name, parent, position, size, iconUrl, callback, rotation, alive) {
    const go = await core.makeImage(name, parent, position, size, size, iconUrl, { rotation, layer: LAYER_UI, alive });
    if (alive && !alive()) return go;
    await core.addColliderBox(go, new BS.Vector3(size, size, 0.01), true);
    go.On("click", () => {
      if (core.blocked) return;
      (go.fvpPressGroup || [go]).forEach((g) => core.pressLook(g));
      callback();
    });
    return go;
  }
  function pressLook(core, go) {
    clearTimeout(go.fvpPressTimer);
    const material = go.fvpMaterial;
    const tint = core.accentTint();
    const scale = typeof go.SetActive === "function" && typeof go.SetLocalScale === "function";
    try {
      if (material) material.color = tint;
      if (scale) go.SetLocalScale(new BS.Vector3(0.86, 0.86, 0.86));
    } catch (e) {
    }
    go.fvpPressTimer = setTimeout(() => {
      if (go.destroyed) return;
      try {
        if (material) material.color = core.white();
        if (scale) go.SetLocalScale(new BS.Vector3(1, 1, 1));
      } catch (e) {
      }
    }, 220);
  }
  function accentTint(core) {
    let key = core.playlistPanel && core.playlistPanel.accent;
    if (!key) {
      try {
        key = localStorage.getItem("fvpPanelAccent");
      } catch (e) {
      }
    }
    const accents = typeof ACCENTS !== "undefined" ? ACCENTS : null;
    const accent = accents && ((key ? accents[key] : void 0) || accents.teal);
    const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(accent ? accent.bright : "rgb(120, 220, 222)");
    return new BS.Vector4(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, 1);
  }
  async function makeImage(core, name, parent, position, width, height, url, opts = {}) {
    const go = await core.makeObject(name, { parent, position, rotation: opts.rotation, layer: opts.layer });
    if (opts.made) opts.made.push(go);
    const shader = "Unlit/DiffuseTransparent";
    if (opts.alive && !opts.alive()) return go;
    await core.addComponent(go, core.bsComponent("Plane", { width, height }, "BanterPlane", [width, height]));
    if (opts.alive && !opts.alive()) return go;
    go.fvpMaterial = await core.addComponent(
      go,
      core.bsComponent(
        "Material",
        { shaderName: shader, texture: url, color: core.white() },
        "BanterMaterial",
        [shader, url, core.white(), 0, true]
      )
    );
    return go;
  }
  function assetUrl(file) {
    return `${ASSETS_URL}/${file}`;
  }
  function addColliderBox(core, go, size, isTrigger) {
    const center = new BS.Vector3(0, 0, 0);
    return core.addComponent(
      go,
      core.bsComponent("BoxCollider", { isTrigger, center, size }, "BoxCollider", [isTrigger, center, size])
    );
  }
  function setActive(go, on) {
    if (!go) return;
    try {
      if (typeof go.SetActive === "function") Promise.resolve(go.SetActive(!!on)).catch(() => {
      });
      else if (typeof go.SetLocalScale === "function") {
        go.SetLocalScale(on ? new BS.Vector3(1, 1, 1) : new BS.Vector3(1e-4, 1e-4, 1e-4));
      }
    } catch (e) {
      console.warn(`[Core] Could not ${on ? "show" : "hide"} ${go.name}:`, e);
    }
  }
  function notice(core, text, ms = NOTICE_MS) {
    console.log(`[Notice] ${text}`);
    core.screenNotice = { text, until: performance.now() + ms };
    if (core.playlistPanel) core.playlistPanel.setStatus(text, ms);
    core.showToast(text, ms);
  }
  function currentNotice(core) {
    const n = core.screenNotice;
    return n && performance.now() < n.until ? n.text : "";
  }
  function showToast(core, text, duration = 3e3) {
    if (typeof Toastify !== "undefined") {
      Toastify({
        text,
        duration,
        // close: true,
        gravity: "bottom",
        // `top` or `bottom`
        position: "right",
        // `left`, `center` or `right`
        offset: {
          y: "3em"
          // Moves the toast up from the bottom edge
        },
        // stopOnFocus: true, // Prevents dismissing of toast on hover
        style: {
          background: `url(${core.assetUrl("Button_bg.png")}) center center no-repeat`,
          backgroundSize: "cover",
          opacity: 0.7,
          fontSize: "2em",
          fontFamily: "'Roboto', sans-serif"
        }
        // onClick: function(){} // Callback after click
      }).showToast();
    }
  }
  function generateGuestUser(core) {
    const id = core.getUniquId();
    window.user = { id, name: "Guest " + id };
    localStorage.setItem("user", JSON.stringify(window.user));
  }
  function getUniquId() {
    return (Math.random() + 1).toString(36).substring(7);
  }
  async function setupToastify(core) {
    if (typeof Toastify === "undefined") {
      const cssLink = document.createElement("link");
      cssLink.rel = "stylesheet";
      cssLink.type = "text/css";
      cssLink.href = "https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.css";
      document.head.appendChild(cssLink);
      core.createdElements.push(cssLink);
      await core._loadExternalScript(TOASTIFY_URL);
    }
  }
  function _loadExternalScript(core, url) {
    return new Promise((resolve) => {
      const myScript = document.createElement("script");
      myScript.setAttribute("src", url);
      const timeout = setTimeout(() => {
        console.warn(`[Core] Timed out loading ${url}, continuing without it.`);
        resolve();
      }, 1e4);
      myScript.addEventListener(
        "load",
        () => {
          clearTimeout(timeout);
          resolve();
        },
        false
      );
      myScript.addEventListener(
        "error",
        () => {
          clearTimeout(timeout);
          console.warn(`[Core] Failed to load ${url}, continuing without it.`);
          resolve();
        },
        false
      );
      document.body.appendChild(myScript);
      core.createdElements.push(myScript);
    });
  }
  function setupSayNamesScript(core, callback) {
    return core.setupScript(callback, "say-names", {
      "four-twenty": core.params["announce-four-twenty"]
    });
  }
  function setupCommandsScript(core, callback) {
    return core.setupScript(callback, "commands");
  }
  function setupScript(core, _callback, name, attrs) {
    const FVP = window.FireVPlayer || {};
    if (typeof FVP.loadOwnScript === "function") {
      const check = !name.includes("/") && name !== "say-names" && name !== "media-players";
      return FVP.loadOwnScript(`${core.getProtocol()}://${core.hostUrl}/${name}.js`, name, {
        attrs,
        check,
        track: (s) => core.createdElements.push(s)
      }).then((ok) => {
        if (!ok) console.error(`[Core] Failed to load ${name}.js`);
        core.warnStaleFiles();
      });
    }
    return new Promise((resolve) => {
      const myScript = document.createElement("script");
      myScript.setAttribute("src", `${core.getProtocol()}://${core.hostUrl}/${name}.js`);
      if (attrs) {
        Object.keys(attrs).forEach((k) => {
          myScript.setAttribute(k, attrs[k]);
        });
      }
      myScript.addEventListener("load", resolve, false);
      myScript.addEventListener(
        "error",
        () => {
          console.error(`[Core] Failed to load ${name}.js`);
          resolve(void 0);
        },
        false
      );
      core.createdElements.push(myScript);
      document.body.appendChild(myScript);
    });
  }

  // src/core/buttons-volume.ts
  function setVolume(core, isUp, amount) {
    if (isUp) {
      core.params.volume += amount || 1;
      if (core.params.volume > 100) {
        core.params.volume = 100;
      }
    } else {
      core.params.volume -= amount || 3;
      if (core.params.volume < 0) {
        core.params.volume = 0;
      }
    }
  }
  function heardVolume(core) {
    const fade = core.fadesVolume() && Number.isFinite(core.spatialFade) ? core.spatialFade : 1;
    return Math.round(core.params.volume * fade * volumeShare().scale);
  }
  function setVolumeScale(scale) {
    if (typeof scale !== "number" || !Number.isFinite(scale)) {
      console.warn("[Core] setVolumeScale needs a number from 0 to 1, so it was ignored.");
      return;
    }
    const share = volumeShare();
    share.used = true;
    share.scale = Math.max(0, Math.min(1, scale));
    share.cores.forEach((c) => c.applyVolumeScale());
  }
  function applyVolumeScale(core) {
    if (core.blocked || core.destroyed || !core.params) return;
    const volume2 = core.heardVolume();
    if (volume2 === core.tempVolume) return;
    Promise.resolve(core.sendVolume("world")).catch(() => {
    });
  }
  function sendVolume(core, type) {
    core.updateHandVolume();
    core.tempVolume = core.heardVolume();
    return core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: core.tempVolume, type });
  }
  function setAbsoluteVolume(core, amount) {
    if (core.blocked) return;
    core.params.volume = amount;
    if (core.params.volume > 100) {
      core.params.volume = 100;
    } else if (core.params.volume < 0) {
      core.params.volume = 0;
    }
    core.sendVolume();
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  function setVolumeIncrement(core, amount) {
    if (core.blocked) return;
    core.params.volume += amount;
    if (core.params.volume > 100) {
      core.params.volume = 100;
    } else if (core.params.volume < 0) {
      core.params.volume = 0;
    }
    core.sendVolume();
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  function volume(core, isUp) {
    if (core.blocked) return;
    const step = core.volumeStep(isUp);
    if (step == null) return;
    core.setVolume(isUp, step);
    if (isUp && core.params.mute == "true") {
      core.params.mute = "false";
      core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
      core.updateScreenButtons();
    }
    core.sendVolume();
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  function volumeStep(core, isUp) {
    const now = Date.now();
    const s = core.volumeStreak;
    const steps = isUp ? VOLUME_STEPS_UP : VOLUME_STEPS_DOWN;
    if (s && s.up === isUp && now - s.at < VOLUME_SAME_PRESS_MS) return null;
    let n = 0;
    if (s && s.up === isUp && now - s.at < VOLUME_STREAK_MS) n = s.n + 1;
    core.volumeStreak = { up: isUp, at: now, n };
    return steps[Math.min(n, steps.length - 1)];
  }
  function setOwnVolume(core, value) {
    if (core.blocked) return;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return;
    const volume2 = Math.max(0, Math.min(100, n));
    const up = volume2 > core.params.volume;
    core.params.volume = volume2;
    if (up && core.params.mute == "true") {
      core.params.mute = "false";
      core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
      core.updateScreenButtons();
    }
    core.sendVolume();
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  function mute(core) {
    if (core.blocked) return;
    core.params.mute = core.params.mute == "true" ? "false" : "true";
    core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
    core.updateScreenButtons();
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  function back(core) {
    if (core.blocked) return;
    const isHostNow = core.player && core.player.host && window.user && core.player.host.id === window.user.id;
    if (isHostNow && !core.isKaraoke) {
      core.sendMessage({ path: Commands.HOST_SKIP_BACK });
    } else {
      core.sendBrowserMessage({ path: Commands.SKIP_BACK });
    }
  }
  function forward(core) {
    if (core.blocked) return;
    const isHostNow = core.player && core.player.host && window.user && core.player.host.id === window.user.id;
    if (isHostNow && !core.isKaraoke) {
      core.sendMessage({ path: Commands.HOST_SKIP_FORWARD });
    } else {
      core.sendBrowserMessage({ path: Commands.SKIP_FORWARD });
    }
  }
  function vol(core, num) {
    if (core.blocked) return;
    core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: num });
  }

  // src/core/hand-controls.ts
  async function isVR(core) {
    if (core.isStandaloneHeadset()) return true;
    if (core.vrCheck === void 0) {
      const scene = core.banterScene();
      core.vrCheck = (async () => {
        if (!scene || typeof scene.IsVR !== "function") return true;
        try {
          const answer = await Promise.race([
            scene.IsVR(),
            new Promise((resolve) => setTimeout(() => resolve(null), 3e3))
          ]);
          console.log(
            answer === null ? "[Core] The client did not say whether it is in VR." : `[Core] This client is ${answer ? "" : "not "}in VR.`
          );
          return answer !== false;
        } catch (e) {
          return true;
        }
      })();
    }
    return core.vrCheck;
  }
  function handPlaceChoice(core) {
    if (core.chosenHandPlace) return core.chosenHandPlace;
    try {
      const saved = localStorage.getItem(HAND_PLACE_PREF_KEY);
      if (saved && HAND_PLACES[saved]) return saved;
    } catch (e) {
    }
    const p = String(core.params["hand-controls-place"] || "auto").trim().toLowerCase();
    return HAND_PLACES[p] ? p : "auto";
  }
  function handPlaceFits(place, vr) {
    const p = HAND_PLACES[place];
    return !!p && (vr ? p.vr !== false : p.desktop !== false);
  }
  async function handPlaces(core) {
    const vr = await core.isVR();
    return Object.keys(HAND_PLACES).filter((p) => core.handPlaceFits(p, vr));
  }
  async function handPlace(core) {
    const choice = core.handPlaceChoice();
    const vr = await core.isVR();
    if (choice !== "auto" && core.handPlaceFits(choice, vr)) return choice;
    return vr ? "left" : "big-corner";
  }
  async function nextHandPlace(core) {
    const order = await core.handPlaces();
    const now = core.currentHandPlace || await core.handPlace();
    core.setHandPlace(order[(order.indexOf(now) + 1) % order.length]);
  }
  function setHandPlace(core, place) {
    if (!HAND_PLACES[place]) return;
    try {
      localStorage.setItem(HAND_PLACE_PREF_KEY, place);
    } catch (e) {
    }
    core.chosenHandPlace = core.currentHandPlace = place;
    core.handPlaceVersion = (core.handPlaceVersion || 0) + 1;
    core.showToast(`Hand controls: ${HAND_PLACES[place].label}`);
    if (core.handControlsBuilding) {
      core.handControlsRebuild = true;
      return;
    }
    core.removeHandControls();
    if (place !== "off") {
      core.setupHandControls().catch((e) => console.error("[Core] Could not set up the hand controls:", e));
    }
  }
  function handPlaceLabel(core) {
    const place = core.currentHandPlace ? HAND_PLACES[core.currentHandPlace] : void 0;
    return place ? place.label : "...";
  }
  async function setupHandControls(core) {
    if (core.destroyed) return;
    const scene = core.banterScene();
    if (!scene || !core.inWorld()) {
      console.warn("[Core] Not in a world with the BS SDK, so no hand controls.");
      return;
    }
    if (!core.watchingHandUser) {
      core.watchingHandUser = true;
      core.onHandUserLeft = (e) => {
        if (!(e && e.detail && e.detail.isLocal)) return;
        clearTimeout(core.handRejoinTimer);
        core.handJoinedDuringBuild = false;
        core.handLeftCount = (core.handLeftCount || 0) + 1;
        core.removeHandControls();
      };
      core.onHandUserJoined = (e) => {
        if (!(e && e.detail && e.detail.isLocal) || core.handControls) return;
        if (core.handControlsBuilding) {
          core.handJoinedDuringBuild = true;
          return;
        }
        core.scheduleHandRejoin();
      };
      if (scene.On) {
        scene.On("user-left", core.onHandUserLeft);
        scene.On("user-joined", core.onHandUserJoined);
      }
    }
    if (core.handControls || core.handControlsBuilding) return;
    core.handControlsBuilding = true;
    const left = core.handLeftCount;
    try {
      await core.buildHandControls(scene);
    } finally {
      core.handControlsBuilding = false;
      const joined = core.handJoinedDuringBuild;
      core.handJoinedDuringBuild = false;
      if (left !== core.handLeftCount) {
        core.handControlsRebuild = false;
        if (joined && !core.destroyed) core.scheduleHandRejoin();
      }
      if (core.handControlsRebuild) {
        core.handControlsRebuild = false;
        core.removeHandControls();
        if (!core.destroyed) {
          core.setupHandControls().catch((e) => console.error("[Core] Could not set up the hand controls:", e));
        }
      }
    }
  }
  function scheduleHandRejoin(core) {
    clearTimeout(core.handRejoinTimer);
    core.handRejoinTimer = setTimeout(
      () => core.setupHandControls().catch((err) => console.error("[Core] Could not set up the hand controls:", err)),
      5e3
    );
  }
  async function buildHandControls(core, scene) {
    const version = core.handPlaceVersion;
    const left = core.handLeftCount;
    const current = () => !core.destroyed && core.handPlaceVersion === version && core.handLeftCount === left;
    let root = null;
    const stale = () => {
      if (root === core.handControls && current()) return false;
      if (root && root === core.handControls) core.removeHandControls();
      return true;
    };
    const name = await core.handPlace();
    if (!current()) return;
    core.currentHandPlace = name;
    const place = HAND_PLACES[name];
    if (name === "off") return;
    const uid = scene.localUser && scene.localUser.uid || window.user && window.user.id;
    if (place.attach !== void 0 && (!uid || typeof scene.LegacyAttachObject !== "function")) {
      console.warn("[Core] The local player or LegacyAttachObject is missing, so no hand controls.");
      return;
    }
    const front = name === "front" ? await core.handFrontPose() : null;
    if (!current()) return;
    if (name === "front" && !front) {
      core.showToast(
        "Couldn't tell where you are, so the hand controls aren't in front of you. Move a little and choose In Front again.",
        6e3
      );
      return;
    }
    root = await core.makeObject("FireVPlayer_HandControls", front || {});
    if (!current()) {
      core.destroyObject(root);
      return;
    }
    core.handControls = root;
    let position = place.position || [0, 0, 0];
    let rotation = place.rotation || [0, 0, 0];
    if (name === "left" || name === "right") {
      const mirror = name === "right";
      const p = core.vec3(core.params["hand-controls-position"], null);
      const r = core.vec3(core.params["hand-controls-rotation"], null);
      if (p) position = mirror ? [-p[0], p[1], p[2]] : p;
      if (r) rotation = mirror ? [r[0], -r[1], -r[2]] : r;
    }
    const alive = () => !stale();
    const s = place.scale || 0.1;
    const wrapper = await core.makeObject("FireVPlayer_HandWrapper", {
      parent: root,
      position: core.toVector3(position),
      rotation: core.toVector3(rotation),
      scale: new BS.Vector3(s, s, s)
    });
    if (stale()) return;
    const group = await core.makeObject("FireVPlayer_HandButtons", { parent: wrapper });
    if (stale()) return;
    const toggle = await core.setupSwapButton(
      wrapper,
      "HandToggle",
      new BS.Vector3(-1, 0.175, -0.3),
      {
        show: core.params["data-controls-show-icon-url"],
        hide: core.params["data-controls-hide-icon-url"]
      },
      () => core.toggleHandControls(),
      0.36,
      alive
    );
    if (!toggle || stale()) return;
    core.handToggleButton = toggle;
    core.handButtonGroup = group;
    core.showHandButtons();
    const buttons = [
      ["Mute", -0.38, 0.4, "data-mute-icon-url", () => core.mute()],
      ["VolumeDown", 0, 0.4, "data-vol-down-icon-url", () => core.volume(false)],
      ["VolumeUp", 0.38, 0.4, "data-vol-up-icon-url", () => core.volume(true)],
      ["Reload", -0.57, -0.05, "data-reload-icon-url", () => core.reloadScreen()],
      ["SkipBack", -0.19, -0.05, "data-skip-backward-icon-url", () => core.sendBrowserMessage({ path: Commands.SKIP_BACK })],
      ["SkipForward", 0.19, -0.05, "data-skip-forward-icon-url", () => core.sendBrowserMessage({ path: Commands.SKIP_FORWARD })],
      ["Playlist", 0.57, -0.05, "data-playlist-icon-url", () => core.openPlaylist("front")]
    ];
    const visibleButtons = buttons.filter(([button]) => button !== "Playlist" || core.params["hand-controls-playlist"] !== "false");
    for (const [button, x, y, icon, callback] of visibleButtons) {
      if (stale()) return;
      const at = new BS.Vector3(x, y, -0.3);
      const click = () => {
        Promise.resolve(callback()).catch(() => {
        });
      };
      if (button === "Mute") {
        const mute2 = await core.setupSwapButton(
          group,
          "HandMute",
          at,
          {
            mute: core.params[icon],
            unmute: core.params["data-unmute-icon-url"]
          },
          click,
          0.36,
          alive
        );
        if (!mute2 || stale()) return;
        core.handMuteButton = mute2;
        core.updateScreenButtons();
      } else {
        await core.makeIconButton(
          `FireVPlayer_Hand${button}`,
          group,
          at,
          0.36,
          core.params[icon],
          click,
          void 0,
          alive
        );
      }
    }
    const blocks = [];
    for (let k = 1; k <= HAND_VOLUME_STEPS; k++) {
      if (stale()) return;
      const x = -0.68 + (k - 1) * 1.36 / (HAND_VOLUME_STEPS - 1);
      const block = await core.makeBlock(
        `FireVPlayer_HandVolume${k}`,
        group,
        new BS.Vector3(x, -0.39, -0.3),
        0.125,
        0.13,
        core.handVolumeColour(false),
        () => core.handVolumeStep(k),
        alive
      );
      if (stale()) return;
      blocks.push(block);
    }
    core.handVolumeBlocks = blocks;
    core.updateHandVolume();
    if (stale()) return;
    if (place.attach === void 0) {
      console.log("[Core] Hand controls put in front of the player.");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1e3));
    if (stale()) return;
    await scene.LegacyAttachObject(root, uid, place.attach);
    console.log(`[Core] Hand controls attached: ${place.label}.`);
    if (!core.headMarkerPose && (name === "left" || name === "right")) core.watchWorldPose(root, "handPose");
  }
  async function handFrontPose(core) {
    var _a;
    let head = await core.freshHeadPose();
    for (let k = 0; k < 10 && !(head && head.position && head.rotation); k++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      head = core.headPose();
    }
    if (!head || !head.position || !head.rotation) return null;
    const q = head.rotation;
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    if (Math.abs(fx) + Math.abs(fz) < 1e-6) return null;
    const yaw = Math.atan2(fx, fz);
    const d = 0.55;
    const frontHeight = parseFloat(String((_a = core.params["playlist-panel-front-height"]) != null ? _a : ""));
    const y = head.source === "pose-update" ? head.position.y + (Number.isFinite(frontHeight) ? frontHeight : 1.4) - 0.3 : head.position.y - 0.3;
    return {
      position: new BS.Vector3(head.position.x + Math.sin(yaw) * d, y, head.position.z + Math.cos(yaw) * d),
      rotation: new BS.Vector3(30, yaw * 180 / Math.PI, 0)
    };
  }
  function handControlsCollapsed() {
    try {
      return localStorage.getItem(HAND_COLLAPSED_PREF_KEY) === "true";
    } catch (e) {
      return false;
    }
  }
  function toggleHandControls(core) {
    const collapsed = !core.handControlsCollapsed();
    try {
      localStorage.setItem(HAND_COLLAPSED_PREF_KEY, String(collapsed));
    } catch (e) {
    }
    core.showHandButtons();
  }
  function showHandButtons(core) {
    const collapsed = core.handControlsCollapsed();
    core.setActive(core.handButtonGroup, !collapsed);
    core.showSwapButton(core.handToggleButton, collapsed ? "show" : "hide");
  }
  function removeHandControls(core) {
    core.handPose = null;
    core.handMuteButton = null;
    core.handVolumeBlocks = null;
    core.handToggleButton = null;
    core.handButtonGroup = null;
    if (!core.handControls) return;
    console.log("[Core] Removing the hand controls.");
    core.destroyObject(core.handControls);
    core.handControls = null;
  }
  function handVolumeStep(core, k) {
    const now = Date.now();
    const last = core.handVolumePress;
    if (last && last.k === k && now - last.at < VOLUME_SAME_PRESS_MS) return;
    const per = 100 / HAND_VOLUME_STEPS;
    const v = Math.round(k * per);
    const muted = core.params.mute == "true";
    const volume2 = !muted && k === 1 && core.params.volume > 0 && core.params.volume <= v ? 0 : v;
    core.handVolumePress = { k, at: now };
    if (muted) {
      core.params.mute = "false";
      core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
      core.updateScreenButtons();
    }
    core.setOwnVolume(volume2);
  }
  function handVolumeColour(core, lit, muted) {
    if (!lit) return new BS.Vector4(0.22, 0.22, 0.24, 1);
    return muted ? new BS.Vector4(0.55, 0.55, 0.58, 1) : core.accentTint();
  }
  function updateHandVolume(core) {
    const blocks = core.handVolumeBlocks;
    if (!blocks || typeof BS === "undefined") return;
    const lit = Math.round(core.params.volume / (100 / HAND_VOLUME_STEPS));
    const muted = core.params.mute === "true";
    blocks.forEach((go, i) => {
      const on = i < lit;
      const look = `${on}:${on && muted}:${core.playlistPanel && core.playlistPanel.accent}`;
      if (!go || go.destroyed || !go.fvpMaterial || go.fvpLook === look) return;
      go.fvpLook = look;
      try {
        go.fvpMaterial.color = core.handVolumeColour(on, muted);
      } catch (e) {
      }
    });
  }
  async function makeBlock(core, name, parent, position, width, height, colour, onClick, alive) {
    const go = await core.makeImage(name, parent, position, width, height, core.assetUrl("world-icons/VolumeBlock.png"), {
      layer: LAYER_UI,
      alive
    });
    if (alive && !alive()) return go;
    try {
      if (go.fvpMaterial) go.fvpMaterial.color = colour;
    } catch (e) {
    }
    if (!onClick) return go;
    await core.addColliderBox(go, new BS.Vector3(width, height, 0.01), true);
    go.On("click", () => {
      if (core.blocked) return;
      onClick();
    });
    return go;
  }

  // src/core/mode-admin.ts
  function getMode(core) {
    return core.isKaraoke ? "karaoke" : "playlist";
  }
  function banterScene() {
    try {
      const Scene = window.BS && (BS.Scene || BS.BanterScene);
      return Scene ? Scene.GetInstance() : null;
    } catch (e) {
      return null;
    }
  }
  function isSpaceAdmin(core) {
    const scene = core.banterScene();
    return !!(scene && scene.localUser && scene.localUser.isSpaceAdmin);
  }
  function parseModeValue(value) {
    if (value && typeof value === "object" && "value" in value) value = value.value;
    const v = String(value == null ? "" : value).trim().replace(/^"|"$/g, "").toLowerCase();
    return v === "karaoke" || v === "playlist" ? v : null;
  }
  function readModeOverride(core) {
    const scene = core.banterScene();
    if (!scene) return null;
    const json = scene.spaceStateJson && scene.spaceStateJson.protected;
    if (json && json[MODE_STATE_KEY] !== void 0) return core.parseModeValue(json[MODE_STATE_KEY]);
    const str = scene.spaceState && scene.spaceState.protected;
    return str ? core.parseModeValue(str[MODE_STATE_KEY]) : null;
  }
  async function loadModeOverride(core, timeoutMs = 4e3) {
    const scene = core.banterScene();
    if (!scene) return null;
    if (typeof scene.SpaceStateGetAll === "function") {
      try {
        const all = await Promise.race([
          scene.SpaceStateGetAll(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), timeoutMs))
        ]);
        if (all && all.protected) {
          core.modeStateRead = true;
          const v = all.protected[MODE_STATE_KEY];
          return v === void 0 ? core.readModeOverride() : core.parseModeValue(v);
        }
      } catch (e) {
        const err = e;
        console.log(`[Core] Could not read the space state (${err && (err.code || err.message)}), using the local copy.`);
      }
    }
    core.modeStateRead = false;
    return core.readModeOverride();
  }
  async function retryModeOverride(core, tries = 6, everyMs = 5e3) {
    for (let i = 0; i < tries && !core.modeStateRead; i++) {
      await new Promise((r) => setTimeout(r, everyMs));
      if (core.destroyed) return;
      const v = await core.loadModeOverride();
      if (core.destroyed) return;
      if (!core.modeStateRead && !v) continue;
      core.modeOverride = v;
      const mode = v || core.defaultMode;
      if (mode && mode !== core.getMode()) {
        console.log(`[Core] Read the space admin's mode late: ${mode}.`);
        await core.switchMode(mode);
      }
      return;
    }
  }
  function watchModeOverride(core) {
    const scene = core.banterScene();
    if (!scene || core.watchingMode) return;
    core.watchingMode = true;
    core.onSpaceStateChanged = (e) => {
      const d = e && e.detail;
      const changes = Array.isArray(d) ? d : d && Array.isArray(d.changes) ? d.changes : [];
      const admin = changes.find((c2) => c2 && c2.property === ADMIN_STATE_KEY);
      if (admin) core.adminStateChanged(admin);
      const c = changes.find((c2) => c2 && c2.property === MODE_STATE_KEY);
      if (!c) return;
      const isPublic = c.isPublic === true || c.type === "public";
      if (!isPublic) {
        if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
        core.modeWriteTimer = null;
      }
      const isProtected = c.isPublic === false || c.type === "protected";
      if (isPublic) return;
      const override = isProtected ? core.parseModeValue(c.newValue) : core.readModeOverride();
      core.modeOverride = override;
      core.switchMode(override || core.defaultMode || "playlist", isProtected);
    };
    core.onSpaceStateError = (e) => {
      const d = e && e.detail || {};
      if (d.key === ADMIN_STATE_KEY || d.path === ADMIN_STATE_KEY) {
        console.warn("[Core] Could not take control as a space admin:", d.code, d.message);
        core.adminWriteRefused(d.code);
        return;
      }
      if (d.key !== MODE_STATE_KEY && d.path !== MODE_STATE_KEY) return;
      console.warn("[Core] Could not save the mode:", d.code, d.message);
      core.modeWriteRefused(d.code);
    };
    if (scene.On) {
      scene.On("space-state-changed", core.onSpaceStateChanged);
      scene.On("space-state-error", core.onSpaceStateError);
    }
  }
  function setModeOverride(core, mode) {
    const scene = core.banterScene();
    if (!scene || typeof scene.SetProtectedSpaceProps !== "function") return false;
    if (core.instanceRoomUnknown) {
      const msg = "The mode can't be changed: the app didn't say which instance this is. Rejoin and try again.";
      core.showToast(msg);
      if (core.playlistPanel) core.playlistPanel.setStatus(msg);
      return null;
    }
    if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
    core.modeWriteTimer = setTimeout(() => core.modeWriteRefused(), MODE_WRITE_TIMEOUT_MS);
    scene.SetProtectedSpaceProps({ [MODE_STATE_KEY]: mode || "default" });
    return true;
  }
  function modeWriteRefused(core, code) {
    if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
    core.modeWriteTimer = null;
    const msg = code && code !== "not_authorized" ? "Could not change the mode." : "The mode didn't change. Only space admins can switch it.";
    core.showToast(msg);
    if (core.playlistPanel) core.playlistPanel.setStatus(msg);
  }
  function adminTakeOver(core) {
    const scene = core.banterScene();
    const uid = window.user && window.user.id;
    if (!scene || typeof scene.SetProtectedSpaceProps !== "function" || !uid) return false;
    if (core.instanceRoomUnknown) {
      const msg = "Admin Take Over isn't available: the app didn't say which instance this is. Rejoin and try again.";
      core.showToast(msg);
      if (core.playlistPanel) core.playlistPanel.setStatus(msg);
      return null;
    }
    core.watchModeOverride();
    if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
    core.adminWriteTimer = setTimeout(() => core.adminWriteRefused(), MODE_WRITE_TIMEOUT_MS);
    scene.SetProtectedSpaceProps({ [ADMIN_STATE_KEY]: `${String(uid).replace(/[|§¶:]/g, "")}:${Date.now()}` });
    return true;
  }
  function adminStateChanged(core, c) {
    if (c.isPublic === true || c.type === "public") return;
    let value = c.newValue;
    if (value && typeof value === "object" && "value" in value) value = value.value;
    const uid = String(value == null ? "" : value).trim().replace(/^"|"$/g, "").split(":")[0];
    const me = window.user && String(window.user.id).replace(/[|§¶:]/g, "");
    if (!uid || uid !== me) return;
    if (core.instanceRoomUnknown) {
      console.warn("[Core] Not taking control: the app didn't say which instance this is.");
      return;
    }
    if (c.isPublic !== false && c.type !== "protected" && !core.protectedValueHas(ADMIN_STATE_KEY, uid)) return;
    if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
    core.adminWriteTimer = null;
    console.log("[Core] Taking control of the player as a space admin.");
    core.sendMessage({ path: Commands.ADMIN_TAKE_OVER });
    const msg = "You have control of the player (space admin).";
    core.showToast(msg);
    if (core.playlistPanel) core.playlistPanel.setStatus(msg);
  }
  function protectedValueHas(core, key, text) {
    const scene = core.banterScene();
    if (!scene) return false;
    const json = scene.spaceStateJson && scene.spaceStateJson.protected;
    const str = scene.spaceState && scene.spaceState.protected;
    const v = json && json[key] !== void 0 ? json[key] : str ? str[key] : void 0;
    return v !== void 0 && String(typeof v === "object" && v && "value" in v ? v.value : v).includes(text);
  }
  function adminWriteRefused(core, code) {
    if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
    core.adminWriteTimer = null;
    const msg = code && code !== "not_authorized" ? "Could not take control." : "Only space admins can take control this way.";
    core.showToast(msg);
    if (core.playlistPanel) core.playlistPanel.setStatus(msg);
  }
  function setBlocked(core, blocked) {
    blocked = !!blocked;
    if (core.blocked === blocked) return;
    core.blocked = blocked;
    if (core.blockedTimer) clearInterval(core.blockedTimer);
    core.blockedTimer = null;
    core.setScreenInteraction(!blocked);
    if (!blocked) return;
    clearPendingOpenPlaylist();
    core.stopPreview();
    if (core.playlistPanel && core.playlistPanel.visible) {
      Promise.resolve(core.playlistPanel.close()).catch(() => {
      });
    }
    core.forceFullVolume(true);
    core.blockedTimer = setInterval(() => core.forceFullVolume(false), BLOCKED_VOLUME_MS);
  }
  function forceFullVolume(core, unmute) {
    core.params.volume = 100;
    core.tempVolume = 100;
    core.params.mute = "false";
    core.updateScreenButtons();
    if (unmute) Promise.resolve(core.sendBrowserMessage({ path: Commands.MUTE, data: "false" })).catch(() => {
    });
    Promise.resolve(core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: 100 })).catch(() => {
    });
  }
  function switchMode(core, mode, forEveryone = false) {
    const run = () => core._switchMode(mode, forEveryone).catch((e) => console.error("[Core] Mode switch failed:", e));
    core.modeSwitch = (core.modeSwitch || Promise.resolve()).then(run, run);
    return core.modeSwitch;
  }
  async function _switchMode(core, mode, forEveryone = false) {
    mode = mode === "karaoke" ? "karaoke" : "playlist";
    if (mode === core.getMode()) {
      if (core.playlistPanel) core.playlistPanel.renderSoon();
      return;
    }
    const karaoke = mode === "karaoke";
    console.log(`[Core] Switching to ${mode} mode${forEveryone ? " (a space admin changed it)" : ""}.`);
    core.stopPreview();
    core.isKaraoke = karaoke;
    if (!core.instanceRoomUnknown) {
      core.sendMessage({ path: Commands.SET_INSTANCE_MODE, data: mode, switch: forEveryone === true });
    }
    core.setPlaylistLabel(karaoke).catch((e) => console.error("[Core] Could not change the Playlist button label:", e));
    if (karaoke) core.setupJoinLeaveButton().catch((e) => console.error("[Core] Could not create the Singers button:", e));
    else core.removeJoinLeaveButton();
    if (core.playlistPanel) {
      const wasOpen = core.playlistPanel.visible;
      const view = core.playlistPanel.view;
      markPlaylistNotReady(core);
      core.playlistPanel.destroy();
      core.playlistPanel = null;
      await core.setupPlaylistPanel();
      const getPanel = () => core.playlistPanel;
      const rebuilt = getPanel();
      if (rebuilt) rebuilt.view = view;
      if (wasOpen && rebuilt && core.getMode() === mode) {
        await rebuilt.build();
        const readyPanel = getPanel();
        if (readyPanel && !readyPanel.failed) await readyPanel.open(true);
      }
    }
    core.showToast(karaoke ? "Switched to Karaoke mode" : "Switched to Playlist mode");
  }

  // src/core/native-choice.ts
  function wantsNativeScreen(core, link) {
    var _a;
    if (!link || !window.isBanter || typeof FireNativeScreen === "undefined" || !window.MediaSources) return false;
    if (!core.inWorld()) return false;
    const media = MediaSources.detect(link);
    if (media && (media.type === "bilibili" || media.type === "audiomack" || media.type === "amhook")) {
      return (media.type !== "bilibili" || core.allowMature === true) && (typeof BS.Browser === "function" || typeof BS.BanterBrowser === "function") && !(core.browserFiles && core.browserFiles.has(link));
    }
    if (!(BS.VideoPlayer || BS.BanterVideoPlayer)) return false;
    if (media && media.type === "youtube") {
      if (((_a = core.karaokeBackup) == null ? void 0 : _a.link) === link && core.karaokeBackup.url) return true;
      return core.wantsNativeYouTube(link);
    }
    if (!media || media.type !== "file" || core.allowUntrusted !== true) return false;
    if (media.archive && core.allowMature !== true) return false;
    const u = MediaSources.parseUrl ? MediaSources.parseUrl(media.url || link) : null;
    if (u && /\.(ogg|oga|opus|mp3|m4a|aac|wav|flac)$/i.test(u.pathname)) return false;
    if (u && /\.webm$/i.test(u.pathname) && (/[._-](vp9|av1)[._-]/i.test(u.pathname) || /(^|\.)wikimedia\.org$/i.test(u.hostname))) {
      return false;
    }
    return !(core.browserFiles && core.browserFiles.has(link));
  }
  function playFileInBrowser(core, link, why, reason) {
    var _a;
    if (!link) return;
    if (((_a = core.karaokeBackup) == null ? void 0 : _a.link) === link && core.karaokeBackup.url) {
      core.karaokeBackup.url = void 0;
      core.notice("The karaoke copy couldn't play. Returning to YouTube on your screen.");
      if (core.screenLink() === link) core.updateScreen();
      return;
    }
    (core.browserFiles = core.browserFiles || /* @__PURE__ */ new Map()).set(link, why || "");
    const youtube = !!(window.MediaSources && MediaSources.youtubeId(link));
    const failed = why !== void 0 && NATIVE_PASSING_FAILURES.includes(why);
    if (youtube && failed) {
      core.youtubeRefusals = (core.youtubeRefusals || 0) + 1;
      if (NATIVE_HARD_FAILURES.includes(why)) core.youtubeHardFailures = (core.youtubeHardFailures || 0) + 1;
      core.youtubeQualityCap = null;
      if ((core.youtubeRefusals >= 2 || (core.youtubeHardFailures || 0) >= 2) && !core.youtubeNativeOff) {
        core.youtubeNativeOff = true;
        console.log("[Core] The world's video player failed YouTube twice, so YouTube plays in the browser for the rest of the visit.");
      }
    }
    const detected = window.MediaSources ? MediaSources.detect(link) : null;
    const bilibili = !!(detected && detected.type === "bilibili");
    console.log(
      `[Core] The world's video player couldn't start ${link}${why ? ` (${why}${reason ? `: ${reason}` : ""})` : ""}, so it plays in the browser.`
    );
    if (detected && detected.type === "amhook") {
      core.notice("The song page couldn't start playback. Try Reload Screen or choose another song.");
    } else if (detected && detected.type === "audiomack") {
      core.notice("This Audiomack song didn't load. It may not be allowed in your country. Reload Screen tries it again.");
    } else if (bilibili) {
      core.notice(
        "Bilibili's player didn't load as the screen, so it plays inside the player page instead, where its volume can't be turned down."
      );
    } else if (youtube) {
      const off = core.youtubeNativeOff && failed ? " YouTube plays in the browser for the rest of your visit." : "";
      if (isYouTubeBotCheck(why)) core.notice(`${YOUTUBE_BOT_NOTICE} It plays in the browser instead.`);
      else if (why === "ip mismatch") {
        core.notice(
          `YouTube refused the world's video player: your connection mixes IPv4 and IPv6 (often a VPN). It plays in the browser.${off}`
        );
      } else if (why === "player failed") {
        core.notice(`The world's video player stopped${reason ? ` (${reason})` : ""}, so it plays in the browser.${off}`);
      } else if (why === "cut off") {
        core.notice(`YouTube stopped sending the video to the world's video player, so it plays in the browser.${off}`);
      } else if (why === "not loaded in time") {
        core.notice(`The world's video player didn't start this video in time, so it plays in the browser.${off}`);
      } else if (why === "kept stalling") {
        core.notice(`The video kept stalling on the world's video player, so it plays in the browser.${off}`);
      } else if (why === "never started") {
        core.notice(`The video didn't start on the world's video player, so it plays in the browser.${off}`);
      } else if (why !== "live" && why !== "shorts") {
        core.notice(`This video can't play on the world's video player, so it plays in the browser.${off}`);
      }
    } else {
      core.notice(`The world's video player can't play this file${reason ? ` (${reason})` : ""}, so it plays in the browser instead.`);
    }
    if (core.screenLink() === link) core.updateScreen();
  }
  function wantsNativeYouTube(core, link) {
    if (String(core.params["youtube-native"]).toLowerCase() !== "true") return false;
    if (typeof FireYouTubeResolver === "undefined" || !MediaSources.youtubeId(link)) return false;
    const u = MediaSources.parseUrl ? MediaSources.parseUrl(link) : null;
    if (u && /^\/shorts\//i.test(u.pathname)) return false;
    if (typeof BS.Browser !== "function" && typeof BS.BanterBrowser !== "function") return false;
    if (core.ytResolver && core.ytResolver.failed && !core.ytResolver.isReady) return false;
    if (core.youtubeNativeOff) return false;
    return !(core.browserFiles && core.browserFiles.has(link));
  }
  function needsClickableScreen(core, link) {
    const media = link && window.MediaSources ? MediaSources.detect(link) : null;
    if (media && media.type === "youtube" && core.youtubeNeedsClick) return true;
    if (media && core.clickSites && core.clickSites[media.type]) return true;
    return !!media && (media.type === "twitch" || media.type === "twitchclip" || media.type === "monochrome");
  }
  function currentLink(core) {
    if (core.previewVideo && core.previewVideo.link) return core.previewVideo.link;
    const p = core.player;
    const track = p && Array.isArray(p.playlist) && p.playlist.length && p.currentTrack !== void 0 ? p.playlist[p.currentTrack] : null;
    return track && track.link ? track.link : "";
  }
  function defaultLink(core) {
    const p = core.player;
    if (core.previewVideo || !p || !Array.isArray(p.playlist) || p.playlist.length) return "";
    let raw = "";
    let id = "";
    try {
      raw = decodeURIComponent(String(core.params.youtube || "")).trim();
      id = core.getId(raw) || "";
    } catch (e) {
      id = "";
    }
    if (!id) return "";
    const u = window.MediaSources && MediaSources.parseUrl ? MediaSources.parseUrl(raw) : null;
    return u && /^\/shorts\//i.test(u.pathname) ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
  }
  function askDefaultPlaylist(core) {
    if (core.isKaraoke || !core.params.playlist) return;
    core.sendMessage({ path: Commands.FROM_PLAYLIST, data: { id: core.params.playlist, fromPlayer: true } });
  }
  function screenLink(core) {
    return core.currentLink() || core.defaultLink();
  }
  function startPreview(core, video) {
    if (core.blocked || !video || !video.link) return;
    const hadBrowser = core.browser;
    const sameNative = core.nativeScreen && core.nativeScreen.link === video.link;
    core.previewVideo = video;
    core.previewResume = null;
    core.updateScreen();
    if (!core.nativeScreen && core.browser && core.browser === hadBrowser) {
      Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data: video })).catch(() => {
      });
    } else if (sameNative && core.nativeScreen) {
      core.nativeScreen.previewed = true;
      core.nativeScreen.clearHold();
      core.nativeScreen.wantPaused = false;
      core.nativeScreen.seek(0);
      core.nativeScreen.applyPaused();
    }
  }
  function stopPreview(core) {
    if (!core.previewVideo) return;
    const hadBrowser = core.browser;
    const link = core.previewVideo.link;
    if (link && core.browserFiles && NATIVE_PASSING_FAILURES.includes(core.browserFiles.get(link) || "")) {
      core.browserFiles.delete(link);
    }
    core.previewVideo = null;
    core.previewResume = null;
    core.updateScreen();
    if (!core.nativeScreen && core.browser && core.browser === hadBrowser) {
      Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data: null })).catch(() => {
      });
    } else if (core.nativeScreen) {
      core.nativeScreen.resync();
    }
  }

  // src/core/karaoke-backup.ts
  function clearKaraokeBackup(core) {
    var _a, _b;
    (_b = (_a = core.karaokeBackup) == null ? void 0 : _a.cancel) == null ? void 0 : _b.call(_a);
    core.karaokeBackup = void 0;
  }
  function checkKaraokeBackup(core, link, options) {
    var _a, _b, _c, _d, _e, _f, _g;
    const why = (_a = core.browserFiles) == null ? void 0 : _a.get(link);
    if (!core.isKaraoke || core.previewVideo || !((_b = core.browserFiles) == null ? void 0 : _b.has(link)) || why === "live" || why === "shorts") return false;
    const track = (_e = (_c = core.player) == null ? void 0 : _c.playlist) == null ? void 0 : _e[(_d = core.player.currentTrack) != null ? _d : 0];
    if (!track || track.link !== link || track.live || typeof document === "undefined") return false;
    const id = MediaSources.youtubeId(link);
    if (!id || !/^[\w-]{11}$/.test(id) || /^\/shorts\//i.test(((_f = MediaSources.parseUrl(link)) == null ? void 0 : _f.pathname) || "")) return false;
    if (((_g = core.karaokeBackup) == null ? void 0 : _g.link) === link) return !!core.karaokeBackup.cancel || !!core.karaokeBackup.url;
    const backup = { link };
    core.karaokeBackup = backup;
    const browser = core.browser;
    const navigation = browser == null ? void 0 : browser.navigation;
    const urls = [
      `https://fsn1.your-objectstorage.com/ksync/videos/${id}.mp4`,
      `https://ksync.arcanescripts.com/video/redir-id/${id}`,
      `https://videos.karaokecentral.com/${id}.mp4`
    ];
    const probes = [];
    let pending = urls.length;
    const timer = setTimeout(() => finish(), 4500);
    backup.cancel = () => {
      clearTimeout(timer);
      backup.cancel = void 0;
      for (const video of probes) {
        video.onloadedmetadata = video.onerror = null;
        video.removeAttribute("src");
        video.load();
      }
    };
    function finish(url) {
      if (!backup.cancel) return;
      backup.cancel();
      if (core.destroyed || core.blocked || !core.screenReady || core.browser !== browser || (browser == null ? void 0 : browser.navigation) !== navigation || core.nativeScreen || !core.isKaraoke || core.previewVideo || core.screenLink() !== link) return;
      if (!url) {
        core.browserYouTubeStuck(link, options);
        return;
      }
      backup.url = url;
      core.notice("YouTube couldn't play this song. Trying a karaoke copy on your screen only.");
      core.updateScreen();
    }
    for (const url of urls) {
      const video = document.createElement("video");
      probes.push(video);
      video.preload = "metadata";
      video.muted = true;
      video.onerror = video.onloadedmetadata = () => {
        video.onerror = video.onloadedmetadata = null;
        if (!video.error && video.videoWidth > 0 && Number.isFinite(video.duration) && video.duration > 0) finish(url);
        else if (--pending === 0) finish();
      };
      video.src = url;
    }
    return true;
  }

  // src/core/native-streams.ts
  function youtubeResolver(core) {
    if (!core.ytResolver) core.ytResolver = new FireYouTubeResolver(core);
    return core.ytResolver;
  }
  async function tubiResolver(core) {
    if (core.destroyed || !window.isBanter) return null;
    const getCtor = () => typeof FireTubiResolver === "undefined" ? void 0 : FireTubiResolver;
    let Ctor = getCtor();
    if (!Ctor) {
      if (!core.tubiScript) {
        const attempt = core.tubiScript = Promise.resolve(core.setupScript(null, "tubi-native"));
        const forget = () => {
          if (core.tubiScript === attempt && !getCtor()) core.tubiScript = null;
        };
        attempt.then(forget, forget);
      }
      const current = core.tubiScript;
      let timer;
      const late = await Promise.race([
        current.then(
          () => false,
          () => false
        ),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(true), TUBI_SCRIPT_MS);
        })
      ]);
      clearTimeout(timer);
      Ctor = getCtor();
      if (late && core.tubiScript === current && !Ctor) core.tubiScript = null;
      if (core.destroyed || !Ctor || !Ctor.possible()) return null;
    }
    if (!Ctor.possible()) return null;
    if (!core.tubiLookup) core.tubiLookup = new Ctor(core);
    if (core.tubiLookup.failed && !core.tubiLookup.isReady) {
      const old = core.tubiLookup;
      if ((core.tubiRestarts || 0) >= TUBI_RESTARTS || Date.now() - (old.failedAt || 0) < TUBI_RESTART_MS) return null;
      core.tubiRestarts = (core.tubiRestarts || 0) + 1;
      old.destroy();
      core.tubiLookup = new Ctor(core);
    }
    return core.tubiLookup;
  }
  async function answerTubiStream(core, data) {
    const n = data && data.n;
    const link = String(data && data.link || "").slice(0, 300);
    const asker = core.browser;
    const navigation = asker && asker.navigation;
    let answer = { ok: false, reason: "No Tubi lookup on this device." };
    try {
      const tubi = await core.tubiResolver();
      if (tubi) {
        const found = await tubi.stream(link);
        answer = found.ok ? { ok: true, url: found.url, mature: found.mature !== false } : __spreadValues({}, found);
      }
    } catch (e) {
      const err = e;
      answer = { ok: false, reason: String(err && err.message || e) };
    }
    if (core.destroyed || !asker || asker !== core.browser || asker.removed || asker.navigation !== navigation) return;
    Promise.resolve(
      core.sendBrowserMessage({ path: Commands.TUBI_STREAM_RESULT, data: Object.assign({ n }, answer) }, true)
    ).catch(() => {
    });
  }
  function youtubeMaxHeight(core) {
    const w = core.screenResolution();
    const fromWidth = w >= 1600 ? 1080 : w >= 1100 ? 720 : w >= 740 ? 480 : w >= 520 ? 360 : 240;
    return Math.min(fromWidth, core.youtubeQualityCap || Infinity);
  }
  function dropYouTubeQuality(core, height) {
    if ((core.youtubeRefusals || 0) >= 1) return false;
    const ladder = [1080, 720, 480, 360];
    const next = ladder.find((q) => q < (Number(height) || core.youtubeMaxHeight()));
    if (!next) return false;
    core.youtubeQualityCap = next;
    console.log(`[Core] YouTube kept stalling at ${height}p, so it drops to ${next}p for this viewer.`);
    core.notice(`The video kept stalling, so it drops to ${next}p.`);
    core.rebuildNativeScreen(void 0, true);
    return true;
  }
  function youtubeNativePlayed(core) {
    if (core.youtubeRefusals) console.log("[Core] YouTube is playing smoothly on the world's video player again.");
    core.youtubeRefusals = 0;
  }
  function forgetNativeFailures(core) {
    for (const [link, why] of [...core.browserFiles || []]) {
      if (!NATIVE_PASSING_FAILURES.includes(why)) continue;
      core.browserFiles.delete(link);
      const ytId = window.MediaSources ? MediaSources.youtubeId(link) : null;
      if (ytId && core.ytResolver && typeof core.ytResolver.forget === "function") core.ytResolver.forget(ytId);
    }
  }
  function nativeAnotherGo(core, link) {
    if (core.browserFiles && NATIVE_PASSING_FAILURES.includes(core.browserFiles.get(link) || "")) {
      core.browserFiles.delete(link);
    }
    if (core.youtubeNativeOff) {
      core.youtubeNativeOff = false;
      core.youtubeRefusals = 1;
      core.youtubeHardFailures = Math.min(core.youtubeHardFailures || 0, 1);
    }
    const ytId = link && window.MediaSources ? MediaSources.youtubeId(link) : null;
    if (ytId && core.ytResolver && typeof core.ytResolver.forget === "function") core.ytResolver.forget(ytId);
    if (core.ytResolver && core.ytResolver.failed && !core.ytResolver.isReady) {
      core.ytResolver.destroy();
      core.ytResolver = null;
    }
  }
  function youtubeGetsClickableScreen(core) {
    core.youtubeNeedsClick = true;
    console.log(
      "[Core] YouTube didn't start on the space-page screen, which can't be clicked, so YouTube gets a screen that can for the rest of the visit."
    );
    core.notice("YouTube didn't start. If it asks you to confirm you're not a bot, you can click the screen now.");
    core.updateScreen();
  }
  var CLICK_SITES = { soundcloud: "SoundCloud", mixcloud: "Mixcloud", vimeo: "Vimeo" };
  function siteGetsClickableScreen(core, type) {
    core.notice(`${CLICK_SITES[type]} didn't start. If it asks you to confirm you're not a bot, you can click the screen now.`);
    if (!core.browser || !core.browser.surface) return;
    core.clickSites = core.clickSites || {};
    core.clickSites[type] = true;
    console.log(`[Core] ${CLICK_SITES[type]} didn't start on the space-page screen, which can't be clicked, so it gets a screen that can.`);
    core.updateScreen();
  }
  function browserYouTubeStuck(core, link, { embed = false, unavailable = false, title = "" } = {}) {
    if (!link || !(window.MediaSources && MediaSources.youtubeId(link))) return;
    const report = () => {
      if (!unavailable) return;
      const bot = isYouTubeBotCheck(core.browserFiles && core.browserFiles.get(link));
      const text = bot ? `${YOUTUBE_BOT_NOTICE} ${YOUTUBE_BOT_HELP}` : `Video unavailable in your region: ${title || link}`;
      if (bot) core.notice(text, NOTICE_MS * 2);
      else core.showToast(text);
      if (core.browser) {
        Promise.resolve(core.sendBrowserMessage({ path: Commands.SCREEN_NOTICE, data: { text } }, true)).catch(() => {
        });
      }
      (core.unsentUnavailable = core.unsentUnavailable || /* @__PURE__ */ new Set()).add(link);
      core.sendUnavailable();
    };
    if (link !== core.screenLink()) return report();
    if (core.nativeScreen) return;
    if (checkKaraokeBackup(core, link, { embed, unavailable, title })) return;
    core.nativeRetried = core.nativeRetried || /* @__PURE__ */ new Set();
    if (core.nativeRetried.has(link)) return report();
    const why = core.browserFiles && core.browserFiles.get(link);
    const anotherGo = embed && why !== "live" && why !== "shorts";
    if (!anotherGo) return report();
    const before = { off: core.youtubeNativeOff, refusals: core.youtubeRefusals, hard: core.youtubeHardFailures };
    core.nativeAnotherGo(link);
    if (core.browserFiles) core.browserFiles.delete(link);
    if (!core.wantsNativeScreen(link)) {
      core.youtubeNativeOff = before.off;
      core.youtubeRefusals = before.refusals;
      core.youtubeHardFailures = before.hard;
      if (why !== void 0) (core.browserFiles = core.browserFiles || /* @__PURE__ */ new Map()).set(link, why);
      return report();
    }
    core.nativeRetried.add(link);
    console.log(
      `[Core] YouTube's own player isn't allowed to play ${link} in the browser, so the world's video player tries it again.`
    );
    core.notice("YouTube doesn't allow this video in the browser, so the world's video player tries it again.");
    core.updateScreen();
  }
  function sendUnavailable(core) {
    if (!core.roomJoined) return;
    for (const link of [...core.unsentUnavailable || []]) {
      if (!core.sendMessage({ path: Commands.VIDEO_UNAVAILABLE, data: { link } })) return;
      core.unsentUnavailable.delete(link);
    }
  }

  // src/core/screen-browser.ts
  async function setupBrowserElement(core, url) {
    core.initialUrl = url;
    if (!core.inWorld()) {
      console.log("Not in a world with the BS SDK. Creating a fallback 2D player.");
      const iframe = document.createElement("iframe");
      iframe.src = url;
      iframe.style.width = "80vw";
      iframe.style.height = "80vh";
      iframe.style.border = "none";
      iframe.style.position = "fixed";
      iframe.style.top = "10vh";
      iframe.style.left = "10vw";
      iframe.style.zIndex = "1000";
      document.body.appendChild(iframe);
      core.showToast("Player is in 2D mode.", 5e3);
      return;
    }
    try {
      core.syncSecondScreens();
    } catch (e) {
      console.warn("[Core] Could not set up second screens yet:", e);
    }
    const claim = core.spaceSurface ? Promise.resolve() : core.claimSpaceSurface().catch((e) => {
      console.warn("[Core] Could not use the space page as the screen:", e);
      core.releaseSpaceSurface();
    });
    try {
      await core.setupBrowserUi();
    } catch (e) {
      console.error("[Core] Could not create the in-world buttons:", e);
    }
    await claim;
    if (core.destroyed) return;
    core.screenReady = true;
    core.updateScreen();
    if (!core.secondScreenTimer) {
      core.secondScreenTimer = setInterval(() => {
        if (!core.destroyed) core.syncSecondScreens();
      }, 5e3);
    }
  }
  function browserUrl(core) {
    const volume2 = core.blocked ? core.params.volume : core.heardVolume();
    core.defaultResumeUrl = null;
    const url = String(core.initialUrl || "").replace(/([?&]mode=)[^&]*/, `$1${core.getMode()}`).replace(/([?&]captions=)[^&]*/, `$1${core.captions !== false}${core.lyrics && core.lyrics !== "auto" ? `&lyrics=${core.lyrics}` : ""}`).replace(/([?&]mute=)[^&]*/, `$1${core.params.mute}`).replace(/([?&]volume=)[^&]*/, `$1${volume2}`).replace(/([?&]start=)[^&]*/, (all, key) => {
      const r = core.defaultResume;
      if (!r || core.currentLink() || r.link !== core.defaultLink() || !Number.isFinite(r.start) || r.start < 0) return all;
      core.defaultResumeUrl = r;
      return `${key}${r.start}`;
    }).replace(/&notice=[^&]*/, "").replace(/&notice-until=[^&]*/, "");
    const notice2 = core.currentNotice();
    const until = notice2 && core.screenNotice ? Math.round(Date.now() + core.screenNotice.until - performance.now()) : 0;
    return notice2 && url ? `${url}${url.includes("?") ? "&" : "?"}notice=${encodeURIComponent(notice2.slice(0, 300))}&notice-until=${until}` : url;
  }
  function removeBrowser(core, keep) {
    const browser = core.browser;
    if (!browser) return;
    browser.removed = true;
    clearTimeout(browser.textureTimer);
    (browser.repointTimers || []).forEach(clearTimeout);
    if (!keep || !keepBrowser(core, browser)) core.destroyObject(browser.go);
    if (browser.iframe) {
      try {
        browser.iframe.src = "about:blank";
      } catch (e) {
      }
      browser.iframe.remove();
      browser.iframe = null;
    }
    core.browser = null;
    core.embedCaptions = null;
    core.embedCapsAsked = null;
    core.browserAcks = {};
  }
  function keepBrowser(core, browser) {
    const { go, component, link } = browser;
    if (browser.surface || !go || !component || !link || core.destroyed || typeof go.SetLocalPosition !== "function" || typeof go.SetLocalScale !== "function") {
      return false;
    }
    dropSpareBrowser(core);
    link.browser = null;
    try {
      component.url = "about:blank";
      component.pageWidth = RESTING_PAGE_SIZE[0];
      component.pageHeight = RESTING_PAGE_SIZE[1];
      if (typeof component.ToggleInteraction === "function") component.ToggleInteraction(false);
      const p = core.screenTransform().position;
      const quiet = (r) => {
        Promise.resolve(r).catch(() => {
        });
      };
      quiet(go.SetLocalPosition(new BS.Vector3(p.x, p.y - 50, p.z)));
      quiet(go.SetLocalScale(new BS.Vector3(1e-4, 1e-4, 1e-4)));
    } catch (e) {
      console.warn("[Core] Could not keep the browser for later:", e);
      return false;
    }
    core.spareBrowser = { go, component, link, timer: setTimeout(() => dropSpareBrowser(core), SPARE_BROWSER_MS) };
    console.log("[Core] The browser is kept, small and blank, for the next video that needs one.");
    return true;
  }
  function dropSpareBrowser(core) {
    const spare = core.spareBrowser;
    if (!spare) return;
    core.spareBrowser = null;
    clearTimeout(spare.timer);
    core.destroyObject(spare.go);
  }
  function createBrowser(core, url, surface = ((_a) => (_a = core.spaceSurface) != null ? _a : null)()) {
    const browser = core.browser = {
      url,
      go: null,
      component: null,
      queue: [],
      removed: false,
      surface: surface || null
    };
    browser.resume = core.defaultResumeUrl || null;
    core.defaultResumeUrl = null;
    browser.previewResume = core.previewVideo && core.previewResume || null;
    const build = browser.surface ? core.buildSpaceScreen(browser) : core.buildBrowser(browser);
    browser.ready = build.catch((e) => {
      console.error("[Core] Could not create the browser screen:", e);
      core.showToast("Couldn't create the screen.", 6e3);
    });
  }
  async function buildBrowser(core, browser) {
    const p = core.params;
    const t = core.screenTransform();
    if (core.spareBrowser) {
      useSpareBrowser(core, browser, core.spareBrowser);
      return;
    }
    const go = browser.go = await core.makeObject("FireVPlayer_Screen", {
      position: t.position,
      rotation: t.rotation,
      scale: core.browserScale(),
      layer: LAYER_UI
    });
    if (browser.removed) {
      core.destroyObject(go);
      return;
    }
    const link = browser.link = { browser };
    go.On("browser-message", (e) => {
      if (!link.browser) return;
      core.browserTextureReady(link.browser, "the page answered");
      core.onBrowserMessage(e);
    });
    const url = browser.url;
    const [w, h] = browser.size = core.screenPageSize();
    const ppu = SCREEN_PIXELS_PER_M;
    const component = await core.addComponent(
      go,
      core.bsComponent(
        "Browser",
        { url, pageWidth: w, pageHeight: h, mipMaps: p["mip-maps"], pixelsPerUnit: ppu },
        "BanterBrowser",
        [url, p["mip-maps"], ppu, w, h, null]
      )
    );
    if (browser.removed) {
      core.destroyObject(go);
      return;
    }
    browser.component = component;
    startBrowser(core, browser, component, url, w);
    if (p.geometry && p.geometry !== "false") await core.addScreenShape(go);
  }
  function useSpareBrowser(core, browser, spare) {
    core.spareBrowser = null;
    clearTimeout(spare.timer);
    const { go, component } = spare;
    browser.go = go;
    browser.component = component;
    browser.link = spare.link;
    spare.link.browser = browser;
    const [w, h] = browser.size = core.screenPageSize();
    component.pageWidth = w;
    component.pageHeight = h;
    component.url = browser.url;
    Promise.all([go.SetLocalScale(core.browserScale()), go.SetLocalPosition(core.screenTransform().position)]).catch((e) => {
      console.warn("[Core] Could not use the kept browser again, so a new one is made:", e);
      if (browser.removed || core.destroyed || core.browser !== browser) return;
      core.removeBrowser();
      core.updateScreen();
    });
    console.log("[Core] The browser kept from before is the screen again.");
    startBrowser(core, browser, component, browser.url, w);
  }
  function startBrowser(core, browser, component, url, w) {
    browser.textureTimer = setTimeout(
      () => core.browserTextureReady(browser, `after ${BROWSER_TEXTURE_WAIT_MS / 1e3}s`),
      BROWSER_TEXTURE_WAIT_MS
    );
    core.setScreenInteraction(!core.blocked);
    if ("rolloffMode" in component || core.modernSdk()) component.rolloffMode = 0;
    core.applyAudio(true);
    if (core.screenPageSize()[0] !== w) core.applyScreenResolution();
    if (browser.url !== url) component.url = browser.url;
    browser.queue.splice(0).forEach((json) => component.RunActions && component.RunActions(json));
    core.syncSecondScreens();
  }
  async function addScreenShape(core, parent) {
    const g = {};
    String(core.params.geometry).split(";").forEach((part) => {
      const i = part.indexOf(":");
      if (i > 0) g[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    });
    const n = (key, def) => Number.isFinite(parseFloat(g[key])) ? parseFloat(g[key]) : def;
    const shapes = {
      box: ["Box", { width: n("width", 1), height: n("height", 1), depth: n("depth", 1) }],
      plane: ["Plane", { width: n("width", 1), height: n("height", 1) }],
      sphere: ["Sphere", { radius: n("radius", 1) }],
      cylinder: ["Cylinder", { radiusTop: n("radius", 1), radiusBottom: n("radius", 1), height: n("height", 1) }]
    };
    const shape = shapes[String(g.primitive || "box").toLowerCase()];
    const shapeCtor = shape ? BS[shape[0]] : void 0;
    if (!shape || !core.modernSdk() || typeof shapeCtor !== "function") {
      console.warn(`[Core] Can't make the geometry "${core.params.geometry}" in this client.`);
      return;
    }
    const go = await core.makeObject("FireVPlayer_ScreenShape", { parent });
    await core.addComponent(go, new shapeCtor(shape[1]));
    if (BS.Material) await core.addComponent(go, new BS.Material({ shaderName: "Unlit/Diffuse", color: core.white() }));
  }

  // src/core/screen-messages.ts
  function runBrowserActions(core, actions) {
    const browser = core.browser;
    if (!browser) return false;
    if (browser.surface) {
      actions.forEach((a) => {
        if (a.actionType === "postmessage") core.postToSpaceScreen(browser, a.strParam1 || "");
        else console.log(`[Core] The space-page screen can't do the browser action "${a.actionType}".`);
      });
      return true;
    }
    const json = JSON.stringify({ actions });
    if (browser.component && browser.component.RunActions) browser.component.RunActions(json);
    else browser.queue.push(json);
    return true;
  }
  function setBrowserUrl(core, url) {
    const browser = core.browser;
    if (!browser) return;
    browser.navigation = (browser.navigation || 0) + 1;
    core.embedCaptions = null;
    core.embedCapsAsked = null;
    browser.url = url;
    if (browser.iframe) {
      browser.loaded = false;
      browser.iframe.src = core.spaceScreenUrl(url);
    }
    if (browser.component) browser.component.url = url;
  }
  function sendPreviewToPage(core) {
    const video = core.previewVideo;
    const r = core.previewResume;
    if (!video || core.nativeScreen) return;
    const data = r && r.link === video.link && r.start > 0 ? Object.assign({}, video, { start: r.start }) : video;
    Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data })).catch(() => {
    });
  }
  function onBrowserMessage(core, e) {
    let msg = e && e.detail;
    if (typeof msg === "string") {
      try {
        msg = JSON.parse(msg);
      } catch (e2) {
        return;
      }
    }
    const b = core.browser;
    if (b && b.resume && core.defaultResume === b.resume) core.defaultResume = null;
    const parsed = msg && typeof msg === "object" ? msg : null;
    if (b && parsed && parsed.path === Commands.SCREEN_PAGE_READY) {
      if (volumeShare().used && !core.blocked && !core.nativeScreen) {
        Promise.resolve(core.sendVolume("world")).catch(() => {
        });
      }
      if (core.autoSync === true) Promise.resolve(core.sendBrowserMessage({ path: Commands.AUTO_SYNC, data: true })).catch(() => {
      });
      core.sendPreviewToPage();
      if (b.previewResume && core.previewResume === b.previewResume) core.previewResume = null;
    }
    if (parsed) core.recieveBrowserMessage(parsed);
  }
  function clickBrowser(core, x, y, fx, fy) {
    const browser = core.browser;
    if (!browser) return;
    const [w, h] = browser.size || core.screenPageSize();
    if (Number.isFinite(fx) && Number.isFinite(fy)) {
      x = Math.round(w * fx);
      y = Math.round(h * fy);
    }
    core.runBrowserActions([{ actionType: "click2d", numParam1: x, numParam2: y }]);
  }
  function setScreenInteraction(core, enabled) {
    const component = core.browser && core.browser.component;
    if (!component || typeof component.ToggleInteraction !== "function") return;
    try {
      component.ToggleInteraction(!!enabled);
    } catch (e) {
      console.warn("[Core] Could not change screen interaction:", e);
    }
  }
  function recieveBrowserMessage(core, msg) {
    if (msg.id && core.browserAcks && core.browserAcks[msg.id]) {
      core.browserAcks[msg.id]();
      delete core.browserAcks[msg.id];
    } else {
      const data = msg.data && typeof msg.data === "object" ? msg.data : null;
      switch (msg.path) {
        case Commands.ERROR:
          if (data && data.preview) core.notifyListeners(msg);
          break;
        case Commands.TUBI_STREAM:
          core.answerTubiStream(data);
          break;
        case Commands.CAPTION_TRACKS:
          core.embedCaptionTracks(data);
          break;
        case Commands.NEEDS_CLICK: {
          const link = data && String(data.link || "");
          const media = link && window.MediaSources ? MediaSources.detect(link) : null;
          if (media && CLICK_SITES[media.type]) {
            if (link === core.currentLink()) siteGetsClickableScreen(core, media.type);
            break;
          }
          if (core.youtubeNeedsClick || !core.browser || !core.browser.surface || !link || link !== core.currentLink()) break;
          if (!(window.MediaSources && MediaSources.youtubeId(link))) break;
          core.youtubeGetsClickableScreen();
          break;
        }
        case Commands.BROWSER_YOUTUBE_STUCK:
          if (data && data.recovered === true) {
            const backup = core.karaokeBackup;
            if (backup && backup.link === data.link && backup.cancel) clearKaraokeBackup(core);
            break;
          }
          core.browserYouTubeStuck(data ? String(data.link || "") : "", {
            embed: !!(data && data.embed === true),
            unavailable: !!(data && data.unavailable === true),
            title: data && typeof data.title === "string" ? data.title.slice(0, 200) : ""
          });
          break;
        case Commands.SCREEN_LOG: {
          const text = `[Screen] ${String(data && data.text || "").slice(0, 500)}`;
          if (data && data.warn) console.warn(text);
          else console.log(text);
          const notice2 = data && typeof data.notice === "string" ? data.notice.slice(0, 300) : "";
          if (notice2 && core.playlistPanel) core.playlistPanel.setStatus(notice2, NOTICE_MS);
          break;
        }
      }
    }
  }
  function sendBrowserMessage(core, msg, noAck) {
    if (!window.isBanter) {
      return;
    }
    core.browserAcks = core.browserAcks || {};
    msg.u = window.user;
    msg.i = core.params.instance;
    msg.id = core.getUniquId();
    msg.km = !!core.isKaraoke;
    msg.cc = core.captions !== false;
    if (core.lyrics && core.lyrics !== "auto") msg.ly = core.lyrics;
    if (core.nativeScreen) {
      core.nativeScreen.handle(msg);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      if (core.browser) {
        if (!noAck) core.browserAcks[msg.id] = resolve;
        let sent = false;
        try {
          sent = core.runBrowserActions([{ actionType: "postmessage", strParam1: JSON.stringify(msg) }]) !== false;
        } catch (e) {
          delete core.browserAcks[msg.id];
          reject(e);
          return;
        }
        if (!sent) {
          delete core.browserAcks[msg.id];
          reject(new Error("The browser screen is gone."));
          return;
        }
        if (noAck) resolve();
      } else {
        reject(new Error("Browser element not initialized. Cannot send message."));
      }
    });
  }

  // src/core/screen-space-page.ts
  function restSpacePage(core) {
    const surface = core.spaceSurface;
    const [w, h] = RESTING_PAGE_SIZE;
    if (!surface || !surface.sized || surface.size && surface.size[0] === w) return;
    if (!core.requestSpacePageSize(w, h)) return;
    surface.size = [w, h];
    console.log(`[Core] The space page isn't the screen now, so it's ${w} x ${h}.`);
  }
  function spaceScreenSetting(core) {
    const v = String(core.params["space-screen"] || "auto").trim().toLowerCase();
    if (v === "false" || v === "off" || v === "no") return "off";
    return "auto";
  }
  function spacePageIs(w, h) {
    return Math.abs(window.innerWidth - w) <= 2 && Math.abs(window.innerHeight - h) <= 2;
  }
  function requestSpacePageSize(core, w, h) {
    const scene = core.banterScene();
    if (!scene) return false;
    try {
      if (typeof scene.SetWorldBrowserSize === "function") {
        scene.SetWorldBrowserSize(w, h);
        return true;
      }
      if (typeof scene.SetProp === "function") {
        scene.SetProp(SET_WORLD_BROWSER_SIZE, { w: String(w), h: String(h) });
        return true;
      }
    } catch (e) {
      console.warn("[Core] Could not size the space page:", e);
    }
    return false;
  }
  function setSpacePageSize(core, w, h) {
    const surface = core.spaceSurface;
    if (!core.requestSpacePageSize(w, h)) return Promise.resolve(false);
    if (surface) {
      surface.sized = true;
      surface.size = [w, h];
    }
    return new Promise((resolve) => {
      if (core.spacePageIs(w, h)) {
        resolve(true);
        return;
      }
      let timer = null;
      const done = (ok) => {
        window.removeEventListener("resize", onResize);
        if (timer !== null) clearTimeout(timer);
        if (!ok) {
          console.warn(`[Core] The space page never became ${w} x ${h} (it's ${window.innerWidth} x ${window.innerHeight}).`);
        }
        resolve(ok);
      };
      const onResize = () => {
        if (core.spacePageIs(w, h)) done(true);
      };
      timer = setTimeout(() => done(core.spacePageIs(w, h)), SPACE_SIZE_CONFIRM_MS);
      window.addEventListener("resize", onResize);
    });
  }
  async function claimSpaceSurface(core) {
    if (core.spaceScreenSetting() === "off") {
      console.log("[Core] space-screen is off: using a browser for the screen.");
      return null;
    }
    const scene = core.banterScene();
    const named = !!scene && typeof scene.SetWorldBrowserSize === "function";
    if (!scene || !core.modernSdk() || typeof BS.Plane !== "function" || typeof BS.Material !== "function" || !named && typeof scene.SetProp !== "function") {
      return null;
    }
    if (window.__vpSurfaceOwner) {
      console.log(
        `[Core] Another player (${core.roomForLog(window.__vpSurfaceOwner)}) has the space page, so this one uses a browser for its screen.`
      );
      return null;
    }
    const owner = window.__vpSurfaceOwner = `fire-v-player:${core.params.instance}`;
    const surface = core.spaceSurface = {
      owner,
      sized: false,
      size: null,
      named,
      layer: null,
      onMessage: null,
      original: [window.innerWidth, window.innerHeight]
    };
    const [w, h] = core.screenPageSize();
    let ok = true;
    if (!named && core.spacePageIs(w, h)) ok = await core.setSpacePageSize(w, h - 16);
    if (ok && core.spaceSurface === surface) ok = await core.setSpacePageSize(w, h);
    if (core.destroyed || core.spaceSurface !== surface) {
      if (core.spaceSurface === surface) core.releaseSpaceSurface();
      return null;
    }
    if (!ok) {
      console.log("[Core] This client did not size the space page, so the screen is a browser.");
      core.releaseSpaceSurface();
      return null;
    }
    const layer = surface.layer = document.createElement("div");
    layer.setAttribute("data-fire-v-player-screen", owner);
    Object.assign(layer.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "100vw",
      height: "100vh",
      margin: "0",
      padding: "0",
      overflow: "hidden",
      background: "#000",
      zIndex: "2147483647"
    });
    (document.body || document.documentElement).appendChild(layer);
    surface.onMessage = (e) => core.onSpaceScreenMessage(e);
    window.addEventListener("message", surface.onMessage);
    console.log(`[Core] The screen is the space page (${w} x ${h}).`);
    return surface;
  }
  function releaseSpaceSurface(core) {
    const surface = core.spaceSurface;
    if (!surface) return;
    core.spaceSurface = null;
    if (surface.onMessage) window.removeEventListener("message", surface.onMessage);
    if (surface.layer) surface.layer.remove();
    if (surface.sized) {
      const scene = core.banterScene();
      try {
        if (scene && typeof scene.SetProp === "function") scene.SetProp(SET_WORLD_BROWSER_SIZE, {});
        else if (scene && typeof scene.SetWorldBrowserSize === "function") {
          scene.SetWorldBrowserSize(surface.original[0], surface.original[1]);
        }
      } catch (e) {
        console.warn("[Core] Could not put the space page back to its size:", e);
      }
    }
    if (window.__vpSurfaceOwner === surface.owner) delete window.__vpSurfaceOwner;
  }
  function logSpaceScreenCover(iframe) {
    try {
      const describe = (el) => el === iframe ? "the player" : `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""}`;
      const top = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2).slice(0, 3).map(describe);
      const odd = [];
      for (let el = iframe; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (Number(s.opacity) < 1 || s.transform !== "none" || s.filter !== "none" || s.visibility !== "visible") {
          odd.push(`${describe(el)} (opacity ${s.opacity}, transform ${s.transform}, filter ${s.filter}, visibility ${s.visibility})`);
        }
      }
      console.log(
        `[Core] Space screen: on top at the centre ${top.join(" > ")}; page ${document.visibilityState}; ${odd.length ? "styled above it: " + odd.join(", ") : "nothing see-through or transformed above it"}.`
      );
    } catch (e) {
      console.log("[Core] Could not check the space screen:", e);
    }
  }
  function playerPageOrigin(core) {
    try {
      return new URL(core.initialUrl || "", location.href).origin;
    } catch (e) {
      return "";
    }
  }
  function spaceScreenUrl(core, url) {
    let origin = "";
    try {
      origin = new URL(url, location.href).origin;
    } catch (e) {
    }
    if (!origin || origin !== core.playerPageOrigin()) return url;
    return `${url}${url.includes("?") ? "&" : "?"}embed=space&po=${encodeURIComponent(location.origin)}`;
  }
  async function buildSpaceScreen(core, browser) {
    const surface = browser.surface;
    const p = core.params;
    browser.origin = core.playerPageOrigin();
    const iframe = browser.iframe = document.createElement("iframe");
    iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    Object.assign(iframe.style, { width: "100%", height: "100%", border: "0", display: "block", pointerEvents: "none" });
    iframe.addEventListener("load", () => {
      if (browser.removed || browser.iframe !== iframe) return;
      browser.loaded = true;
      browser.queue.splice(0).forEach((data) => core.postToSpaceScreen(browser, data));
      setTimeout(() => core.logSpaceScreenCover(iframe), 3e3);
    });
    iframe.src = core.spaceScreenUrl(browser.url);
    if (surface.layer) surface.layer.appendChild(iframe);
    const [w, h] = core.screenPageSize();
    browser.size = surface.size || [w, h];
    if (browser.size[0] !== w || browser.size[1] !== h) core.applyScreenResolution();
    const t = core.screenTransform();
    const [sx, sy, sz] = core.vec3(p.scale, [1, 1, 1]);
    const go = browser.go = await core.makeObject("FireVPlayer_SpaceScreen", {
      position: t.position,
      rotation: t.rotation,
      scale: new BS.Vector3(SURFACE_FLIP_X * sx, SURFACE_FLIP_Y * sy, sz)
    });
    if (browser.removed) {
      core.destroyObject(go);
      return;
    }
    if (BS.Plane) await core.addComponent(go, new BS.Plane({ width: SCREEN_WIDTH_M, height: SCREEN_WIDTH_M * 9 / 16 }));
    if (BS.Material) {
      await core.addComponent(
        go,
        new BS.Material({ shaderName: "Unlit/Texture", texture: SPACE_BROWSER_TEXTURE, color: core.white() })
      );
    }
    if (browser.removed) return;
    core.syncSecondScreens();
    if (p.geometry && p.geometry !== "false") await core.addScreenShape(go);
  }
  function postToSpaceScreen(browser, data) {
    if (browser.removed) return;
    const target = browser.iframe && browser.iframe.contentWindow;
    if (!browser.loaded || !target) {
      browser.queue.push(data);
      return;
    }
    try {
      target.postMessage(data, browser.origin || "");
    } catch (e) {
      console.warn("[Core] Could not message the screen:", e);
    }
  }
  function onSpaceScreenMessage(core, e) {
    const browser = core.browser;
    if (!browser || !browser.iframe || e.source !== browser.iframe.contentWindow) return;
    if (e.origin !== browser.origin || typeof e.data !== "string") return;
    core.onBrowserMessage({ detail: e.data });
  }

  // src/core/second-screens.ts
  function secondScreenTexture(core) {
    if (core.nativeScreen) {
      if (core.destroyed) return null;
      const picture = core.nativeScreen.secondScreenPicture();
      return picture ? core.assetUrl(picture) : core.nativeScreen.textureId();
    }
    const browser = core.browser;
    if (core.destroyed || !browser || browser.removed) return null;
    if (browser.surface) return browser.go ? SPACE_BROWSER_TEXTURE : null;
    const id = browser.component && browser.component.unityId;
    return id != null && id !== "" && browser.textureReady ? `asset_browser_${id}` : null;
  }
  function browserTextureReady(core, browser, why) {
    if (!browser || browser.textureReady || browser.removed || browser !== core.browser || core.destroyed) return;
    browser.textureReady = true;
    clearTimeout(browser.textureTimer);
    if (core.secondScreenCount) console.log(`[Core] Second screens show the browser screen (${why}).`);
    core.syncSecondScreens();
    browser.repointTimers = BROWSER_TEXTURE_REPOINT_MS.map((ms) => setTimeout(() => core.repointSecondScreens(browser), ms));
  }
  function repointSecondScreens(core, browser) {
    if (browser.removed || browser !== core.browser || core.destroyed || core.nativeScreen || !core.secondScreens) return;
    const texture = core.secondScreenTexture();
    if (!texture) return;
    core.secondScreens.forEach((material) => {
      if (material.__fvpShowing !== texture) return;
      try {
        material.texture = core.secondScreenLoadingUrl();
        material.texture = texture;
      } catch (e) {
        delete material.__fvpShowing;
        console.warn("[Core] Could not update a second screen:", e);
      }
    });
  }
  function secondScreenLoadingUrl(core) {
    return core.assetUrl("SecondScreenLoading.png");
  }
  function findSecondScreens(core) {
    const scene = core.banterScene();
    if (!scene || !scene.objects || !core.modernSdk() || !BS.CT || BS.CT.Material == null) return [];
    const known = core.secondScreens || (core.secondScreens = /* @__PURE__ */ new Set());
    const unasked = [];
    const materialCt = BS.CT.Material;
    Object.values(scene.objects).forEach((go) => {
      let material = null;
      try {
        material = go && go.GetComponent ? go.GetComponent(materialCt) : null;
      } catch (e) {
      }
      if (!material) return;
      if (String(material.texture || "").trim().toLowerCase() === SECOND_SCREEN_TEXTURE || String(go.name || "").trim().toLowerCase().startsWith(SECOND_SCREEN_TEXTURE)) {
        known.add(material);
      } else if (!known.has(material) && !material.__fvpAsked && material.unityId) {
        unasked.push(material);
      }
    });
    core.askMaterialTextures(scene, unasked);
    return Array.from(known);
  }
  function askMaterialTextures(core, scene, materials) {
    if (!materials.length || typeof BS.ComponentQuery !== "function" || !BS.PN || BS.PN.texture == null || typeof scene.QueryComponents !== "function") {
      return;
    }
    let asked;
    try {
      const query = new BS.ComponentQuery();
      materials.forEach((material) => {
        material.__fvpAsked = true;
        query.Add(material, [BS.PN.texture]);
      });
      asked = scene.QueryComponents(query);
    } catch (e) {
      console.warn("[Core] Could not ask for the scene's material textures:", e);
      materials.forEach((material) => {
        delete material.__fvpAsked;
      });
      return;
    }
    Promise.resolve(asked).then(() => {
      if (core.destroyed) return;
      core.syncSecondScreens();
      if (!core.secondScreenCount && !core.secondScreenAskLogged) {
        core.secondScreenAskLogged = true;
        console.log(
          `[Core] Still no second screen after asking Unity for ${materials.length} material(s). ${core.secondScreenSummary()}`
        );
      }
    }).catch((e) => console.warn("[Core] Could not read the scene's material textures:", e));
  }
  function secondScreenSummary(core) {
    try {
      const scene = core.banterScene();
      if (!core.modernSdk() || !BS.CT || BS.CT.Material == null) return "(this client has no BS.CT.Material)";
      const objects = Object.values(scene && scene.objects || {});
      let count = 0;
      const textured = [];
      const materialCt = BS.CT.Material;
      objects.forEach((go) => {
        const material = go && go.GetComponent ? go.GetComponent(materialCt) : null;
        if (!material) return;
        count++;
        const texture = String(material.texture || "");
        if (texture || /screen|fire-v/i.test(go.name || "")) textured.push(`${go.name || "?"}: "${texture}"`);
      });
      return `(${objects.length} objects, ${count} BS Materials; with a texture or "screen" in the name: ${textured.slice(0, 20).join(", ") || "none"})`;
    } catch (e) {
      const err = e;
      return `(could not list materials: ${err && err.message})`;
    }
  }
  function syncSecondScreens(core) {
    if (!core.inWorld()) return;
    const screens = core.findSecondScreens();
    if (screens.length !== core.secondScreenCount) {
      core.secondScreenCount = screens.length;
      console.log(`[Core] ${screens.length} second screen(s) in the scene. ${core.secondScreenSummary()}`);
    }
    let texture = core.secondScreenTexture();
    if (!texture && !core.nativeScreen && !core.destroyed) texture = core.secondScreenLoadingUrl();
    screens.forEach((material) => {
      if (material.__fvpShowing === texture) return;
      try {
        material.texture = texture || "";
        material.color = texture ? core.white() : new BS.Vector4(0, 0, 0, 1);
        material.__fvpShowing = texture;
      } catch (e) {
        delete material.__fvpShowing;
        console.warn("[Core] Could not update a second screen:", e);
      }
    });
  }
  function releaseSecondScreens(core) {
    if (!core.secondScreens) return;
    core.secondScreens.forEach((material) => {
      delete material.__fvpShowing;
      try {
        material.texture = SECOND_SCREEN_TEXTURE;
        material.color = new BS.Vector4(0, 0, 0, 1);
      } catch (e) {
        console.warn("[Core] Could not release a second screen:", e);
      }
    });
    core.secondScreens.clear();
  }

  // src/core/screen-resolution.ts
  function clampResolution(value) {
    const w = Math.round(Number(value));
    if (!Number.isFinite(w) || w <= 0) return null;
    return Math.max(SCREEN_MIN_RESOLUTION, Math.min(SCREEN_MAX_RESOLUTION, w));
  }
  function defaultResolution(core) {
    return core.clampResolution(core.params.resolution) || 1600;
  }
  function isStandaloneDevice() {
    try {
      const data = navigator.userAgentData;
      return /Android|Quest|OculusBrowser|Pico|Mobile/i.test(navigator.userAgent || "") || /Android|aarch64|arm/i.test(navigator.platform || "") || !!(data && /Android/i.test(data.platform || ""));
    } catch (e) {
      return false;
    }
  }
  function isStandaloneHeadset() {
    try {
      const ua = navigator.userAgent || "";
      if (/Quest|OculusBrowser|Pico/i.test(ua)) return true;
      const data = navigator.userAgentData;
      return !/Android|Mobile/i.test(ua) && (/aarch64|arm/i.test(navigator.platform || "") || !!(data && /Android/i.test(data.platform || "")));
    } catch (e) {
      return false;
    }
  }
  function viewerMaxResolution(core) {
    return core.isStandaloneDevice() ? SCREEN_STANDALONE_MAX_RESOLUTION : SCREEN_MAX_RESOLUTION;
  }
  function screenResolutionChoices(core) {
    const max = core.viewerMaxResolution();
    return SCREEN_RESOLUTIONS.filter((w) => w <= max && w !== core.defaultResolution());
  }
  function screenResolution(core) {
    return core.viewerResolution || core.defaultResolution();
  }
  function screenPageSize(core) {
    const w = core.screenResolution();
    return [w, Math.round(w * 9 / 16)];
  }
  function browserScale(core) {
    const k = SCREEN_WIDTH_M * SCREEN_PIXELS_PER_M / core.screenPageSize()[0];
    const [x, y, z] = core.vec3(core.params.scale, [1, 1, 1]);
    return new BS.Vector3(x * k, y * k, z);
  }
  function loadResolutionPref(core) {
    try {
      const saved = core.clampResolution(localStorage.getItem(RESOLUTION_PREF_KEY));
      if (saved) core.viewerResolution = Math.min(saved, core.viewerMaxResolution());
    } catch (e) {
    }
    return core.screenResolution();
  }
  function setScreenResolution(core, width) {
    const picked = core.clampResolution(width);
    const w = picked && Math.min(picked, core.viewerMaxResolution());
    core.viewerResolution = w && w !== core.defaultResolution() ? w : null;
    try {
      if (core.viewerResolution) localStorage.setItem(RESOLUTION_PREF_KEY, String(core.viewerResolution));
      else localStorage.removeItem(RESOLUTION_PREF_KEY);
    } catch (e) {
    }
    core.applyScreenResolution();
    const [pw, ph] = core.screenPageSize();
    core.showToast(`Screen resolution ${pw} x ${ph}`);
  }
  function applyScreenResolution(core) {
    const native = core.nativeScreen;
    if (native && native.youtubeId && native.maxHeight && native.maxHeight !== core.youtubeMaxHeight()) {
      core.rebuildNativeScreen();
    }
    if (native && native.bilibili) native.applyResolution();
    const browser = core.browser;
    if (browser && browser.surface) {
      const [w2, h2] = browser.size = core.screenPageSize();
      core.setSpacePageSize(w2, h2).then((ok) => {
        if (ok) console.log(`[Core] Screen page is now ${w2} x ${h2}.`);
      });
      return;
    }
    if (!browser || !browser.component) return;
    const [w, h] = browser.size = core.screenPageSize();
    browser.component.pageWidth = w;
    browser.component.pageHeight = h;
    if (browser.go && typeof browser.go.SetLocalScale === "function") browser.go.SetLocalScale(core.browserScale());
    console.log(`[Core] Screen page is now ${w} x ${h}.`);
  }

  // src/core/native-update.ts
  function rebuildNativeScreen(core, audioOnce, observed) {
    var _a, _b;
    if (!core.nativeScreen || !core.screenReady) return;
    const old = core.nativeScreen;
    const link = old.link;
    const p = core.player;
    let offset = null;
    if (!old.isDefault && Number.isFinite(old.localOffset) && (!old.prepared || !old.offsetSynced)) {
      offset = old.localOffset;
    } else if (old.autoSync === false && old.prepared && p && (p.paused || Number.isFinite(Number(p.lastStartTime)))) {
      offset = (observed ? old.localTimeAt(false) : old.localTime()) - (p.paused ? Number(p.currentTime) : Date.now() / 1e3 - Number(p.lastStartTime));
      if (!Number.isFinite(offset)) offset = null;
    }
    let start = old.defaultStart;
    let localStart = null;
    if (old.prepared && (old.isDefault || old.isPreview())) {
      const t = Number(observed ? old.localTimeAt(false) : old.localTime());
      if (Number.isFinite(t) && t >= 0) {
        if (old.isDefault) start = t;
        else localStart = t;
      }
    } else if (!old.prepared && !old.isDefault && old.isPreview() && old.startPending) {
      localStart = (_a = old.localStart) != null ? _a : null;
    }
    const carried = core.handOver(old, link);
    old.destroy();
    const opts = old.isDefault ? { isDefault: true, start } : localStart != null ? { localStart } : {};
    if (audioOnce === void 0) audioOnce = carried.audioOnce;
    if (typeof audioOnce === "string") opts.audioOnce = audioOnce;
    if (((_b = core.karaokeBackup) == null ? void 0 : _b.link) === link && core.karaokeBackup.url) opts.karaokeUrl = core.karaokeBackup.url;
    core.nativeScreen = new FireNativeScreen(core, link, opts);
    if (offset != null && !old.isDefault) core.nativeScreen.localOffset = offset;
    core.audioBusyUntil = Date.now() + 2e4;
    core.syncSecondScreens();
  }
  function updateScreen(core, json) {
    var _a;
    if (!core.screenReady) return;
    const room = core.currentLink();
    const isDefault = !room && !!core.defaultLink();
    const link = room || core.defaultLink();
    const path = json && json.path;
    if (core.karaokeBackup && (core.karaokeBackup.link !== link || !core.isKaraoke || core.previewVideo || isDefault)) {
      clearKaraokeBackup(core);
    }
    if (!core.previewVideo && link !== core.lastRoomLink) {
      core.lastRoomLink = link;
      core.forgetNativeFailures();
    }
    if (core.ytCapsCarry && (!window.MediaSources || core.ytCapsCarry.id !== MediaSources.youtubeId(link || ""))) {
      core.ytCapsCarry = null;
    }
    if (core.embedCapsIntent && (!window.MediaSources || core.embedCapsIntent.id !== MediaSources.youtubeId(link || ""))) {
      core.embedCapsIntent = null;
    }
    if (core.wantsNativeScreen(link)) {
      const same = core.nativeScreen && core.nativeScreen.link === link && !!core.nativeScreen.isDefault === isDefault;
      const countingDown = (Number(core.countdownUntil) || 0) > performance.now();
      const countdown = countingDown ? Number(core.countdownUntil) : null;
      const sameCountdown = countdown !== null && Number.isFinite(core.nativeScreen && core.nativeScreen.countdownFor) && Math.abs(core.nativeScreen.countdownFor - countdown) < COUNTDOWN_SAME_MS;
      const fresh = same && !core.previewVideo && (core.nativeScreen.previewed || countingDown && !sameCountdown && core.nativeScreen.hasPlayed());
      if (same && !fresh) {
        if (path === Commands.TRACK_CHANGED || path === Commands.HOST_SEEK || path === Commands.READY_START) {
          core.nativeScreen.resync(path === Commands.TRACK_CHANGED);
        }
        return;
      }
      if (fresh) console.log("[Core] The world's video player starts this track again from scratch.");
      core.removeBrowser(true);
      restSpacePage(core);
      const carried = core.nativeScreen ? core.handOver(core.nativeScreen, link) : {};
      const audioOnce = carried.audioOnce;
      if (core.nativeScreen) core.nativeScreen.destroy();
      console.log(
        `[Core] This ${isDefault ? "default video" : "track"} plays on the world's video player, so it takes the browser's place: ${link}${path ? ` (${path})` : ""}.`
      );
      const intent = core.embedCapsIntent;
      if (intent && window.MediaSources && intent.id === MediaSources.youtubeId(link)) {
        core.ytCapsCarry = { id: intent.id, trackId: intent.trackId };
      }
      core.embedCapsIntent = null;
      core.nativeScreen = new FireNativeScreen(
        core,
        link,
        Object.assign(
          isDefault ? { isDefault: true, start: core.params.start } : {},
          audioOnce != null ? { audioOnce } : {},
          ((_a = core.karaokeBackup) == null ? void 0 : _a.url) ? { karaokeUrl: core.karaokeBackup.url } : {}
        )
      );
      if (isDefault) core.askDefaultPlaylist();
      core.nativeScreen.countdownFor = countdown;
      core.audioBusyUntil = Date.now() + 2e4;
      core.syncSecondScreens();
      return;
    }
    if (core.nativeScreen) {
      console.log("[Core] Back to the browser screen.");
      const old = core.nativeScreen;
      core.defaultResume = null;
      core.previewResume = null;
      core.handOver(old, link);
      const preview = !old.isDefault && !isDefault && old.link === link && !!(core.previewVideo && core.previewVideo.link === link);
      if (old.isDefault && isDefault && old.link === link || preview) {
        const unity = Number(old.vp && old.vp.time);
        const t = !old.prepared ? preview ? old.localStart : old.defaultStart : Number.isFinite(unity) && unity > 0 ? unity : Number(old.localTimeAt(false));
        if (Number.isFinite(t) && t >= 0) {
          if (preview) core.previewResume = { link, start: Math.floor(t) };
          else core.defaultResume = { link, start: Math.floor(t) };
          console.log(`[Core] The ${preview ? "preview" : "default video"} goes on in the browser from ${Math.floor(t)}s.`);
        }
      }
      core.nativeScreen.destroy();
      core.nativeScreen = null;
    }
    const capsCarry = core.ytCapsCarry;
    if (capsCarry && window.MediaSources && capsCarry.id === MediaSources.youtubeId(link || "")) {
      core.embedCapsIntent = { id: capsCarry.id, trackId: capsCarry.trackId };
      core.ytCapsCarry = null;
    }
    const surface = core.spaceSurface && !core.needsClickableScreen(link) && !core.wantsRealAudio() ? core.spaceSurface : null;
    if (core.browser && (core.browser.surface || null) !== surface) {
      console.log(
        surface ? "[Core] Back to the space-page screen." : core.wantsRealAudio() ? "[Core] 2D sound or an audio position needs a browser's speakers, so the screen is a browser." : "[Core] This needs clicking, so the screen is a browser for now."
      );
      core.removeBrowser(true);
    }
    if (!surface) restSpacePage(core);
    if (!core.browser) core.createBrowser(core.browserUrl(), surface);
  }
  function carryCaptions(core, old) {
    const carried = core.ytCapsCarry && core.ytCapsCarry.id === old.youtubeId ? core.ytCapsCarry : null;
    core.ytCapsCarry = old.capsPending && old.capsPendingTrack && old.youtubeId ? { id: old.youtubeId, trackId: old.capsPendingTrack } : carried;
  }
  function handOver(core, old, link) {
    const id = old && old.youtubeId;
    if (!id || !window.MediaSources || MediaSources.youtubeId(link || "") !== id) return {};
    core.carryCaptions(old);
    return { audioOnce: !old.playedOnce && typeof old.audioOnce === "string" ? old.audioOnce : void 0 };
  }
  function reloadScreen(core) {
    if (core.blocked || !core.screenReady) return;
    const now = Date.now();
    if (core.lastScreenReload && now - core.lastScreenReload < 3e3) return;
    core.lastScreenReload = now;
    console.log("[Core] Reloading this viewer's screen.");
    const link = core.screenLink();
    clearKaraokeBackup(core);
    core.nativeAnotherGo(link);
    const old = core.nativeScreen;
    const carried = old ? core.handOver(old, link) : {};
    if (old) {
      old.destroy();
      core.nativeScreen = null;
    }
    core.removeBrowser();
    core.updateScreen();
    const s = core.nativeScreen;
    if (typeof carried.audioOnce === "string" && s && s !== old && old && s.youtubeId === old.youtubeId && s.audioOnce == null) {
      s.audioOnce = carried.audioOnce;
    }
    core.showToast("Reloading the video for you");
  }

  // src/core/native-tracks.ts
  function youtubeTrackChoice(core, id) {
    return Object.assign({}, core.ytTrackChoices && core.ytTrackChoices.get(id));
  }
  function youtubeTracks(core) {
    const s = core.nativeScreen;
    if (s) return !s.destroyed && s.youtubeId && s.tracks ? s.tracks : null;
    const e = core.embedCaptions;
    if (!e || !core.browser || e.browser !== core.browser || !window.MediaSources || e.videoId !== MediaSources.youtubeId(core.screenLink() || "")) {
      return null;
    }
    return {
      audioTracks: [],
      audio: "",
      captionTracks: e.tracks,
      caption: e.translated ? "" : e.current || null,
      translated: !!e.canTranslate,
      embed: true
    };
  }
  function youtubeCaptionsMissing(core) {
    const s = core.nativeScreen;
    return !!(s && !s.destroyed && s.tracks && s.capsReady === false && !s.capsPending);
  }
  function embedCaptionTracks(core, data) {
    var _a;
    const videoId = String(data && data.videoId || "");
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return;
    const rawTracks = data && Array.isArray(data.tracks) ? data.tracks : [];
    const tracks = rawTracks.filter((t) => Boolean(t && typeof t === "object" && typeof t.id === "string" && t.id)).slice(0, 60).map((t) => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80) }));
    const translated = !!(data && data.translated === true);
    if (!core.ytTranslated) core.ytTranslated = /* @__PURE__ */ new Set();
    if (translated) {
      core.ytTranslated.delete(videoId);
      core.ytTranslated.add(videoId);
      while (core.ytTranslated.size > 50) {
        const oldest = core.ytTranslated.values().next().value;
        if (oldest !== void 0) core.ytTranslated.delete(oldest);
      }
    }
    core.embedCaptions = {
      videoId,
      tracks,
      current: String(data && data.current || ""),
      translated,
      canTranslate: core.ytTranslated.has(videoId),
      browser: (_a = core.browser) != null ? _a : null
    };
    let intent = core.embedCapsIntent || null;
    if (intent && (intent.id !== videoId || !tracks.some((t) => t.id === intent.trackId))) {
      intent = core.embedCapsIntent = null;
    }
    const want = intent ? intent.trackId : core.youtubeTrackChoice(videoId).caps;
    const chose = typeof want === "string";
    const shows = chose && (want === "" ? translated : want === core.embedCaptions.current && !translated);
    if (intent && shows) {
      core.embedCapsIntent = null;
      core.chooseYouTubeTrack(videoId, "caps", want);
    }
    const asked = core.embedCapsAsked;
    if (shows || !asked || asked.videoId !== videoId || asked.id !== want) core.embedCapsAsked = null;
    const has = want === "" ? core.embedCaptions.canTranslate : tracks.some((t) => t.id === want);
    if (chose && !shows && core.captions !== false && has && !(core.embedCapsAsked && core.embedCapsAsked.n >= 2)) {
      const prev = core.embedCapsAsked;
      const next = core.embedCapsAsked = { videoId, id: want, n: (prev ? prev.n : 0) + 1 };
      Promise.resolve(core.sendBrowserMessage({ path: Commands.CAPTION_TRACK, data: { videoId, id: want } }, true)).catch(() => {
        if (core.embedCapsAsked === next) core.embedCapsAsked = prev;
      });
    }
    if (core.playlistPanel) core.playlistPanel.renderSoon();
  }
  function chooseYouTubeTrack(core, id, kind, trackId) {
    if (kind === "caps" && core.embedCapsIntent && core.embedCapsIntent.id === id) core.embedCapsIntent = null;
    if (!core.ytTrackChoices) core.ytTrackChoices = /* @__PURE__ */ new Map();
    const c = Object.assign({}, core.ytTrackChoices.get(id), { [kind]: String(trackId || "") });
    core.ytTrackChoices.delete(id);
    core.ytTrackChoices.set(id, c);
    while (core.ytTrackChoices.size > 50) {
      const oldest = core.ytTrackChoices.keys().next().value;
      if (oldest !== void 0) core.ytTrackChoices.delete(oldest);
    }
  }
  function setYouTubeAudio(core, trackId) {
    if (core.blocked || !core.screenReady) return;
    const tracks = core.youtubeTracks();
    const s = core.nativeScreen;
    if (!tracks || !s || !tracks.audioTracks.some((t2) => t2.id === trackId) || tracks.audio === trackId) return;
    const id = s.youtubeId;
    if (!core.ytSoundTrials) core.ytSoundTrials = /* @__PURE__ */ new Map();
    const earlier = core.ytSoundTrials.get(id);
    const proven = core.ytAudioPlayed && core.ytAudioPlayed.get(id);
    const was = earlier ? earlier.was : core.youtubeTrackChoice(id).audio || "";
    core.ytSoundTrials.set(id, { was, playing: earlier ? earlier.playing : proven != null ? proven || "" : was });
    while (core.ytSoundTrials.size > 50) {
      const oldest = core.ytSoundTrials.keys().next().value;
      if (oldest !== void 0) core.ytSoundTrials.delete(oldest);
    }
    core.chooseYouTubeTrack(id, "audio", trackId);
    const t = tracks.audioTracks.find((x) => x.id === trackId);
    console.log(`[Core] ${id}: this viewer's sound is now "${t.name}", so their screen is made again.`);
    core.rebuildNativeScreen(null);
    core.showToast("Changing the sound for you");
  }
  function youtubeSoundTrial(core, id) {
    return core.ytSoundTrials && core.ytSoundTrials.get(id) || null;
  }
  function youtubeSoundSettled(core, id, ok, trial) {
    if (!trial || !core.ytSoundTrials || core.ytSoundTrials.get(id) !== trial) return;
    core.ytSoundTrials.delete(id);
    if (ok) return;
    core.chooseYouTubeTrack(id, "audio", trial.was);
    core.showToast("That sound didn't play here, so yours is back as it was");
  }
  function setYouTubeCaptions(core, trackId, retry, carried) {
    if (core.blocked) return;
    if (!retry && core.ytCapsCarry) core.ytCapsCarry = null;
    const tracks = core.youtubeTracks();
    const toDefault = trackId === "" && !!(tracks && tracks.embed && tracks.translated);
    if (!tracks || !toDefault && !tracks.captionTracks.some((t) => t.id === trackId)) return;
    if (tracks.embed) {
      const videoId = core.embedCaptions.videoId;
      core.embedCapsIntent = null;
      core.chooseYouTubeTrack(videoId, "caps", trackId);
      if (core.captions === false) core.setCaptions(true);
      const prev = core.embedCapsAsked;
      const next = core.embedCapsAsked = { videoId, id: trackId, n: 1 };
      Promise.resolve(core.sendBrowserMessage({ path: Commands.CAPTION_TRACK, data: { videoId, id: trackId } }, true)).catch(() => {
        if (core.embedCapsAsked === next) core.embedCapsAsked = prev;
      });
      console.log(`[Core] ${videoId}: this viewer's captions are now ${trackId} (YouTube's own player).`);
      return;
    }
    const s = core.nativeScreen;
    const id = s.youtubeId;
    if (core.captions === false && !carried) core.setCaptions(true);
    if (tracks.caption === trackId && (s.capsReady !== false || s.capsPending)) {
      if (!retry && !s.capsPending) core.chooseYouTubeTrack(id, "caps", trackId);
      else if (!retry) s.capsPendingTrack = trackId;
      return;
    }
    if (!core.ytResolver) return;
    if (s.capsShown === void 0) s.capsShown = tracks.caption;
    const before = s.capsShown;
    tracks.caption = trackId;
    if (s.lookupN != null) {
      s.capsHeldN = s.lookupN;
      s.capsHeldCues = null;
    }
    s.lookupN = null;
    const req = s.capsReq = (s.capsReq || 0) + 1;
    s.capsPending = true;
    s.capsPendingTrack = retry ? null : trackId;
    core.ytResolver.captions(id, trackId).then((r) => {
      if (core.nativeScreen !== s || s.destroyed || s.capsReq !== req) return;
      const chosen = s.capsPendingTrack;
      s.capsPending = false;
      s.capsPendingTrack = null;
      if (!r.ok) {
        tracks.caption = before;
        if (s.capsHeldN != null) {
          s.lookupN = s.capsHeldN;
          if (s.capsHeldCues) {
            s.cues = s.capsHeldCues;
            s.capsReady = true;
            const carry2 = core.ytCapsCarry;
            if (carry2 && carry2.id === id && carry2.trackId === before) {
              core.ytCapsCarry = null;
              core.chooseYouTubeTrack(id, "caps", before);
            }
          }
        }
        s.capsHeldN = s.capsHeldCues = null;
        core.showToast("Those captions didn't load");
        if (core.playlistPanel) core.playlistPanel.renderSoon();
        return;
      }
      s.cues = r.cues;
      s.capsReady = true;
      if (chosen) core.chooseYouTubeTrack(id, "caps", chosen);
      const carry = core.ytCapsCarry;
      if (carry && carry.id === id && carry.trackId === trackId) {
        core.ytCapsCarry = null;
        if (!chosen) core.chooseYouTubeTrack(id, "caps", trackId);
      }
      s.capsHeldN = s.capsHeldCues = null;
      tracks.caption = r.caption || trackId;
      s.capsShown = tracks.caption;
      console.log(`[Core] ${id}: this viewer's captions are now ${trackId} (${r.cues.length} lines).`);
      if (core.playlistPanel) core.playlistPanel.renderSoon();
    });
  }
  function loadCaptionsPref(core) {
    try {
      localStorage.removeItem(CAPTIONS_PREF_KEY);
    } catch (e) {
    }
    return core.captions;
  }
  function setCaptions(core, on) {
    if (core.blocked) return;
    core.captions = !!on;
    Promise.resolve(core.sendBrowserMessage({ path: Commands.CAPTIONS, data: core.captions })).catch(() => {
    });
    core.showToast(core.captions ? "Captions on" : "Captions off");
  }
  function setLyrics(core, mode) {
    if (core.blocked) return;
    core.lyrics = mode;
    Promise.resolve(core.sendBrowserMessage({ path: Commands.LYRICS_MODE, data: mode }, true)).catch(() => {
    });
    core.showToast(mode === "on" ? "Lyrics on" : mode === "off" ? "Lyrics off" : "Lyrics in karaoke only");
  }

  // src/core/params-read.ts
  function parseParams(core, currentScript) {
    core.currentScript = currentScript;
    core.params = {};
    if (core.currentScript) {
      core.createdElements.push(core.currentScript);
    }
    core.setOrDefault("position", "0 0 0");
    core.setOrDefault("rotation", "0 0 0");
    core.setOrDefault("scale", "1 1 1");
    const yScale = core.vec3(core.params.scale, [1, 1, 1])[1];
    core.setOrDefault("singer-button-position", `0 ${-yScale * 0.335} 3`);
    core.setOrDefault("singer-button-rotation", "-30 180 0");
    core.setOrDefault("singer-button-space", "");
    core.setOrDefault("singer-panel-position", "");
    core.setOrDefault("singer-panel-rotation", "");
    core.setOrDefault("button-position", "0 0 0");
    core.setOrDefault("button-rotation", "0 0 0");
    core.setOrDefault("button-scale", "1 1 1");
    core.setOrDefault("button-playlist", "true");
    core.extraButtonRowNumbers = [];
    for (let n = 2; n < 100; n++) {
      core.setOrDefault(`button-${n}-position`, "");
      const pos = String(core.params[`button-${n}-position`] || "").trim();
      const v = core.vec3(pos, null);
      if (!v || v.every((x) => x === 0) && !core.positionIsSet(`button-${n}-position`)) {
        delete core.params[`button-${n}-position`];
        break;
      }
      core.setOrDefault(`button-${n}-rotation`, "0 0 0");
      core.setOrDefault(`button-${n}-scale`, "1 1 1");
      core.setOrDefault(`button-${n}-playlist`, "true");
      core.setOrDefault(`playlist-panel-${n}-position`, "");
      core.setOrDefault(`playlist-panel-${n}-rotation`, "");
      core.extraButtonRowNumbers.push(n);
    }
    core.setOrDefault("box-trigger-enter-enabled", "false");
    core.setOrDefault("box-trigger-exit-enabled", "false");
    core.setOrDefault("box-trigger-position", "0 0 0");
    core.setOrDefault("box-trigger-rotation", "0 0 0");
    core.setOrDefault("box-trigger-scale", "1 1 1");
    core.setOrDefault("resolution", core.currentScript && core.currentScript.snippet ? "1280" : "1600");
    core.setOrDefault("space-screen", "auto");
    core.setOrDefault("native-screen-size", "");
    core.setOrDefault("youtube-native", core.currentScript && core.currentScript.snippet ? "true" : "false");
    core.setOrDefault("youtube-po-token", "true");
    core.setOrDefault("youtube-block-test", "false");
    core.setOrDefault("one-for-each-instance", "false");
    core.setOrDefault("ready-delay", "8");
    core.setOrDefault("playlist-reset-after", "");
    const ownPage = !!core.hostUrl && location.host === core.hostUrl;
    const roomFromAddress = ownPage && !core.currentScript.getAttribute("instance") && core.urlParams.has("instance");
    core.roomFromAddress = roomFromAddress;
    if (ownPage) core.setOrDefault("instance", "");
    else core.params.instance = core.currentScript.getAttribute("instance") || "";
    if (!roomFromAddress) core.setRoom(core.params.instance || "");
    else {
      core.params["legacy-instance"] = core.urlParams.get("legacy-instance") || "";
      core.params["world-instance"] = core.urlParams.has("world-instance") ? core.urlParams.get("world-instance") || "" : String(core.params.instance || "").replace(/ (?:private|event):\S+$/, "");
      const world = core.params["world-instance"] || "";
      const at = world.indexOf(" room:");
      core.params["world-legacy-instance"] = core.params["legacy-instance"] || core.urlParams.get("world-legacy-instance") || (at !== -1 && world.indexOf(" snippet:") === -1 ? world.slice(at + 6) : "");
    }
    core.setOrDefault("playlist", "");
    core.setOrDefault("volume", "40");
    core.setOrDefault("mute", "false");
    core.setOrDefault("captions", "true");
    core.setOrDefault("screen-debug", "false");
    core.setOrDefault("untrusted-links", "false");
    core.setOrDefault("mature-links", "false");
    core.setOrDefault("is3d", "false");
    core.setOrDefault("announce", "true");
    core.setOrDefault("announce-four-twenty", "false");
    core.setOrDefault("reload-button", "true");
    core.setOrDefault("play-pause-button", "true");
    core.setOrDefault("hand-controls", "false");
    core.setOrDefault("hand-controls-place", "auto");
    core.setOrDefault("hand-controls-position", "");
    core.setOrDefault("hand-controls-rotation", "");
    core.setOrDefault("hand-controls-playlist", "true");
    core.setOrDefault("playlist-panel-front-height", "1.4");
    core.setOrDefault("mip-maps", "1");
    core.setOrDefault("spatial", "true");
    core.setOrDefault("geometry", "false");
    core.setOrDefault("spatial-min-distance", "5");
    core.setOrDefault("spatial-max-distance", "40");
    core.setOrDefault("spatial-toasts", "true");
    core.setOrDefault("audio-3d", "true");
    core.setOrDefault("audio-position", "");
    core.setOrDefault("audio-position-left", "");
    core.setOrDefault("audio-position-right", "");
    core.setOrDefault("youtube", "https://www.youtube.com/watch?v=GiwStUzx8fg");
    core.setOrDefault("start", "0");
    core.setOrDefault("playlist-ui", "auto");
    core.setOrDefault("playlist-panel-position", "");
    core.setOrDefault("playlist-panel-offset", "");
    core.setOrDefault("playlist-panel-rotation", "");
    core.setOrDefault("playlist-panel-scale", "1");
    core.setOrDefault("playlists", "");
    core.setOrDefault("karaoke-search-options", "");
    core.karaokeSearchOptions = core.parseSearchOptions(core.params["karaoke-search-options"]);
    if (core.params.playlist) {
      const extractedId = core.getPlaylistId(core.params.playlist) || core.getListLink(core.params.playlist);
      if (!extractedId) {
        console.warn(
          `Could not extract a valid playlist ID or list link from provided playlist parameter: "${core.params.playlist}". It will be ignored.`
        );
      }
      core.params.playlist = extractedId || "";
    }
    const keep = (window.FireVPlayer || {}).keep;
    if (keep) {
      core.params.volume = keep.volume;
      core.params.mute = String(keep.mute);
      core.params.captions = String(keep.captions);
      core.autoSync = keep.autoSync;
      core.connectedOnce = true;
    }
    core.params.volume = Number(core.params.volume);
    core.params["mip-maps"] = Number(core.params["mip-maps"]);
    core.tempVolume = Math.round(core.params.volume * volumeShare().scale);
    core.params.mute = core.params.mute === "true" ? "true" : "false";
    core.captions = String(core.params.captions).toLowerCase() !== "false";
    core.lyrics = keep && keep.lyrics || "auto";
    core.allowUntrusted = String(core.params["untrusted-links"]).toLowerCase() === "true";
    core.allowMature = String(core.params["mature-links"]).toLowerCase() === "true" || core.allowUntrusted === true;
    if (core.params["one-for-each-instance"] === "true" && window.user && window.user.instance) {
      core.params.instance = (core.params.instance || "") + window.user.instance;
      if (core.params["legacy-instance"]) core.params["legacy-instance"] += window.user.instance;
    }
  }
  function parseSearchOptions(value) {
    const text = String(value == null ? "" : value).trim();
    if (!text) return DEFAULT_KARAOKE_SEARCH_OPTIONS.slice();
    if (text.toLowerCase() === "none") return [];
    const seen = /* @__PURE__ */ new Set();
    return text.split(",").map((s) => s.trim().replace(/\s+/g, " ")).filter((s) => {
      const key = s.toLowerCase();
      if (!s || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function positionIsSet(core, attr) {
    const src = core.currentScript;
    try {
      return !!(src && typeof src.getAttribute === "function" && src.getAttribute(`${attr}-is-set`) === "true");
    } catch (e) {
      return false;
    }
  }
  function setOrDefault(core, attr, defaultValue) {
    const value = core.currentScript ? core.currentScript.getAttribute(attr) : null;
    if (defaultValue === "true" || defaultValue === "false") {
      const v = String(value == null ? "" : value).trim().toLowerCase();
      if (v === "true" || v === "false") {
        core.params[attr] = v;
        return;
      }
      if (value != null && v === "") {
        core.params[attr] = "false";
        return;
      }
    }
    core.params[attr] = value || (core.urlParams.has(attr) ? core.urlParams.get(attr) : defaultValue);
  }

  // src/core/params-room.ts
  function roomForLog(room) {
    return typeof room === "string" ? room.replace(/ private:\S+/g, " private:[redacted]") : room;
  }
  function urlForLog(core, url) {
    try {
      const u = new URL(url);
      const room = u.searchParams.get("instance");
      if (room && / private:\S/.test(room)) {
        u.searchParams.set("instance", core.roomForLog(room));
        return u.toString();
      }
      return url;
    } catch (e) {
      return String(url).replace(/(private(?::|%3A))[^&\s]+/gi, "$1[redacted]");
    }
  }
  function setRoom(core, code) {
    const trimmed = String(code || "").trim();
    let room = location.href;
    let legacy = "";
    if (/^shared:/i.test(trimmed)) room = trimmed.slice(7).trim() || location.href;
    else if (trimmed) {
      room = `${location.href} room:${trimmed}`;
      legacy = trimmed;
    }
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
    const placement = local && core.currentScript ? core.currentScript.getAttribute("placement-id") : null;
    if (placement) {
      room += ` snippet:${placement}`;
      legacy = "";
    }
    core.params.instance = room;
    core.params["legacy-instance"] = legacy;
  }
  function worldRoomQuery(core) {
    if (!core.instanceRoomJoined) return "";
    return `&world-instance=${encodeURIComponent(core.params["world-instance"] || "")}&world-legacy-instance=${encodeURIComponent(core.params["world-legacy-instance"] || "")}`;
  }
  async function joinInstanceRoom(core) {
    core.instanceRoomUnknown = false;
    if (core.roomFromAddress || core.instanceRoomJoined) return;
    const scene = core.banterScene();
    if (!scene || typeof scene.GetRoomInfo !== "function") return;
    const info = await new Promise((resolve) => {
      let done = false;
      let poll = null;
      let giveUp = null;
      let off = null;
      const finish = (v) => {
        if (done) return;
        done = true;
        if (poll !== null) clearInterval(poll);
        if (giveUp !== null) clearTimeout(giveUp);
        try {
          if (off) off();
        } catch (e) {
        }
        resolve(v);
      };
      const take = (r) => {
        if (!r) return;
        if (r.ok === false && r.error !== "loading" && r.error !== "unavailable") {
          finish(r);
          return;
        }
        if (r.roomKind) finish(r);
      };
      const ask = () => {
        if (core.destroyed) {
          finish(null);
          return;
        }
        try {
          Promise.race([scene.GetRoomInfo(), new Promise((r) => setTimeout(() => r(null), 3e3))]).then(
            take,
            (e) => console.warn("[Core] GetRoomInfo failed:", e)
          );
        } catch (e) {
          console.warn("[Core] GetRoomInfo failed:", e);
        }
      };
      const onRoom = (e) => {
        const d = e && e.detail;
        if (d && d.command === "instances" && d.evt === "room") take(Object.assign({ ok: true }, d.data));
      };
      poll = setInterval(ask, 2e3);
      giveUp = setTimeout(() => finish(null), INSTANCE_ROOM_WAIT_MS);
      try {
        if (typeof scene.On === "function") {
          const r = scene.On("host-ext", onRoom);
          off = typeof r === "function" ? r : () => scene.removeEventListener && scene.removeEventListener("host-ext", onRoom);
        } else if (typeof scene.addEventListener === "function") {
          scene.addEventListener("host-ext", onRoom);
          off = () => scene.removeEventListener && scene.removeEventListener("host-ext", onRoom);
        }
      } catch (e) {
      }
      ask();
    });
    if (core.destroyed) return;
    if (!info) {
      core.instanceRoomUnknown = true;
      console.warn(
        "[Core] The app didn't say which instance this is, so using the world's room. Admin Take Over is off until the page reloads."
      );
      return;
    }
    if (info.ok === false) {
      if (info.error !== "app_unavailable" && info.error !== "not_a_world") {
        core.instanceRoomUnknown = true;
        console.warn(
          "[Core] Could not tell which instance this is:",
          info.error,
          info.message,
          "- using the world's room; Admin Take Over is off."
        );
      }
      return;
    }
    console.log(
      "[Core] Room kind:",
      info.roomKind,
      info.isPrivateInstance ? `(private instance${info.key ? ", key [redacted]" : ", no key"})` : info.isEventInstance ? `(event ${info.eventsV2Id})` : ""
    );
    let suffix = "";
    if (info.isPrivateInstance || info.roomKind === "private") {
      if (!info.key) {
        core.instanceRoomUnknown = true;
        console.warn("[Core] A private instance without a key: using the world's room; Admin Take Over is off.");
        return;
      }
      suffix = ` private:${String(info.key).replace(/\s+/g, "")}`;
    } else if (info.isEventInstance || info.roomKind === "event") {
      const id = String(info.eventsV2Id || info.key || "").replace(/\s+/g, "");
      if (!id || id === "0") {
        core.instanceRoomUnknown = true;
        console.warn("[Core] An event's instance without an id: using the world's room; Admin Take Over is off.");
        return;
      }
      suffix = ` event:${id}`;
    }
    if (!suffix) return;
    core.instanceRoomJoined = true;
    core.params["world-instance"] = core.params.instance;
    core.params.instance = (core.params.instance || "") + suffix;
    core.params["world-legacy-instance"] = core.params["legacy-instance"];
    core.params["legacy-instance"] = "";
  }

  // src/core/params-links.ts
  function getId(url) {
    if (!url) return false;
    url = url.trim();
    if (url.length === 11 && /^[a-zA-Z0-9_-]{11}$/.test(url)) {
      return url;
    }
    if (window.MediaSources && MediaSources.youtubeId) return MediaSources.youtubeId(url);
    if (!/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:[\/?#:]|$)/i.test(url)) {
      return false;
    }
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|live\/|watch\?v=|\&v=)([^#\&\?\/]*).*/;
    const match = url.match(regExp);
    return match && match[2].length === 11 ? match[2] : false;
  }
  function getPlaylistId(urlOrId) {
    const s = String(urlOrId || "").trim();
    const kind = /^(PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]{10,}$/;
    if (kind.test(s)) return s;
    if (!/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:[\/?#:]|$)/i.test(s)) {
      return null;
    }
    const match = /[?&]list=([^#&?]+)/.exec(s);
    return match && kind.test(match[1]) ? match[1] : null;
  }
  function getListLink(input) {
    const s = String(input || "").trim();
    if (!/^https?:\/\/[^\s]+$/i.test(s) || s.length > 2e3) return null;
    const media = window.MediaSources ? MediaSources.detect(s) : null;
    const archiveItem = media && media.type === "archive" && !media.file && /^\/details\//i.test(new URL(s).pathname);
    if (media && !media.drive && !(media.type === "tubi" && media.kind === "series") && !archiveItem) return null;
    return s;
  }
  function getSingleLink(input) {
    const s = String(input || "").trim();
    if (!/^https?:\/\/[^\s]+$/i.test(s) || s.length > 2e3 || !window.MediaSources) return null;
    return MediaSources.detect(s) ? s : null;
  }
  function getSavedLists(core) {
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    const add = (raw, isDefault) => {
      const s = String(raw || "").trim().replace(/[\s,]+$/, "");
      const id = s && (core.getPlaylistId(s) || core.getListLink(s) || !isDefault && core.getSingleLink(s));
      if (!id || seen.has(id) || out.length >= 10) return;
      seen.add(id);
      out.push({ id, label: core.listLabel(id), isDefault: !!isDefault });
    };
    add(core.params && core.params.playlist, true);
    String(core.params && core.params.playlists || "").split(/\s*,\s*(?=https?:\/\/|PL|OLAK5uy_|UU|FL)|\s*\n\s*/).forEach((s) => add(s, false));
    return out;
  }
  function listLabel(core, id) {
    if (core.getPlaylistId(id)) return "YouTube playlist";
    const single = core.getSingleLink(id) && MediaSources.detect(id);
    if (single && single.type !== "archive") {
      const names = {
        youtube: "YouTube video",
        twitch: single.channel ? `Twitch: ${single.channel}` : "Twitch video",
        twitchclip: "Twitch clip",
        vimeo: "Vimeo video",
        vdoninja: "VDO.Ninja stream",
        sdq: `Screen share: ${single.room}`,
        hls: "Stream",
        mpegts: single.live ? "Live stream" : "Video",
        file: "Video file",
        tubi: single.kind === "series" ? "Tubi series" : "Tubi video",
        nasa: "NASA+ video",
        eso: "ESO video",
        radio: "Radio station",
        bilibili: "Bilibili video",
        peertube: "PeerTube video",
        owncast: "Owncast stream",
        streamable: "Streamable clip",
        beatsaver: "BeatSaver song",
        soundcloud: "SoundCloud song",
        amhook: "am-hook / Fantastic song",
        audiomack: "Audiomack song",
        mixcloud: "Mixcloud show",
        audius: "Audius song",
        hayasaka: "Hayasaka song",
        monochrome: "Monochrome song",
        image: "Image"
      };
      return names[single.type] || "Video";
    }
    try {
      const u = new URL(id);
      if (/docs\.google\.com$/i.test(u.hostname)) return "Google Doc";
      if (/drive\.google\.com$/i.test(u.hostname)) {
        return /folders|embeddedfolderview/.test(u.pathname) ? "Google Drive folder" : "Google Drive file";
      }
      if (/archive\.org$/i.test(u.hostname)) return `archive.org: ${u.pathname.split("/").filter(Boolean)[1] || "item"}`;
      if (/tubitv\.com$/i.test(u.hostname)) {
        return `Tubi: ${(u.pathname.split("/").filter(Boolean)[1] || "category").replace(/_/g, " ")}`;
      }
      if (/plus\.nasa\.gov$/i.test(u.hostname)) return "NASA+ series";
      if (/(^|\.)eso\.org$/i.test(u.hostname)) return "ESO videos";
      if (/(^|\.)esahubble\.org$/i.test(u.hostname)) return "ESA/Hubble videos";
      let name = u.pathname.split("/").filter(Boolean).pop() || u.hostname;
      try {
        name = decodeURIComponent(name);
      } catch (e) {
      }
      return name.replace(/\.(txt|m3u)$/i, "") || u.hostname;
    } catch (e) {
      return "Playlist";
    }
  }

  // src/core/params-live.ts
  function liveEnd(core, serverNow) {
    const p = core.player;
    const v = p && p.playlist && p.currentTrack !== void 0 ? p.playlist[p.currentTrack] : void 0;
    return v && v.live && v.liveStart ? Math.max(0, serverNow - v.liveStart) : 0;
  }
  function liveRange(core, serverNow) {
    const end = core.liveEnd(serverNow);
    return end > 0 ? { start: Math.max(0, end - LIVE_WINDOW_S), end } : null;
  }
  function liveTimeText(t, range, timeCode) {
    const behind = range.end - t;
    return behind < LIVE_NEAR_S ? "LIVE" : `-${timeCode(behind)} / LIVE`;
  }
  function atLivePoint(t, range) {
    return !!range && range.end - t < LIVE_NEAR_S;
  }

  // src/core/shutdown.ts
  function destroy(core) {
    console.log("Cleaning up Fire-V-Player instance...");
    core.destroyed = true;
    markPlayerDestroyed();
    Core.volumeShare().cores.delete(core);
    clearInterval(core.audioTimer);
    clearTimeout(core.handRejoinTimer);
    clearTimeout(core.headRejoinTimer);
    if (core.blockedTimer) clearInterval(core.blockedTimer);
    clearInterval(core.secondScreenTimer);
    core.blockedTimer = null;
    if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
    core.adminWriteTimer = null;
    if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
    core.modeWriteTimer = null;
    core.removeJoinLeaveButton();
    core.previewVideo = null;
    if (core.playlistPanel) {
      core.playlistPanel.destroy();
      core.playlistPanel = null;
    }
    clearInterval(core.heartbeatTimer);
    clearTimeout(core.silenceTimer);
    clearTimeout(core.reconnectTimer);
    if (core.ws) {
      core.ws.onclose = null;
      core.ws.close();
      console.log("WebSocket disconnected.");
    }
    core.createdElements.forEach((element) => {
      if (element.parentNode) {
        element.parentNode.removeChild(element);
      }
    });
    core.createdElements = [];
    console.log("Removed created DOM elements.");
    if (core.nativeScreen) {
      core.nativeScreen.destroy();
      core.nativeScreen = null;
    }
    if (core.tubiLookup) {
      core.tubiLookup.destroy();
      core.tubiLookup = null;
    }
    if (core.ytResolver) {
      core.ytResolver.destroy();
      core.ytResolver = null;
    }
    core.screenReady = false;
    core.removeBrowser();
    dropSpareBrowser(core);
    core.releaseSecondScreens();
    core.releaseSpaceSurface();
    core.removeHandControls();
    core.worldObjects.slice().forEach((go) => core.destroyObject(go));
    core.worldObjects = [];
    const scene = core.banterScene();
    if (scene && typeof scene.Off === "function") {
      if (core.onPoseUpdate) scene.Off("pose-update", core.onPoseUpdate);
      if (core.onHeadPose) scene.Off("pose-update", core.onHeadPose);
      if (core.onHandUserLeft) scene.Off("user-left", core.onHandUserLeft);
      if (core.onHandUserJoined) scene.Off("user-joined", core.onHandUserJoined);
      if (core.onHeadUserLeft) scene.Off("user-left", core.onHeadUserLeft);
      if (core.onHeadUserJoined) scene.Off("user-joined", core.onHeadUserJoined);
      if (core.onSpaceStateChanged) scene.Off("space-state-changed", core.onSpaceStateChanged);
      if (core.onSpaceStateError) scene.Off("space-state-error", core.onSpaceStateError);
    }
    core.onSpaceStateChanged = core.onSpaceStateError = null;
    core.onPoseUpdate = core.onHeadPose = core.onHandUserLeft = core.onHandUserJoined = core.onHeadUserLeft = core.onHeadUserJoined = null;
    core.watchingHandUser = false;
    console.log("Removed the world's objects.");
    core.browser = null;
    core.playlistContainer = null;
    core.playlistButtonHolder = null;
    core.playlistButtonText = null;
    core.muteButton = core.playPauseButton = null;
    core.extraButtonRows = null;
    core.ws = null;
    if (window.playlistPlayerInstance) {
      window.playlistPlayerInstance = null;
    }
    if (window.karaokePlayerInstance) {
      window.karaokePlayerInstance = null;
    }
    if (window.playerInstance) {
      window.playerInstance = null;
    }
    window.videoPlayerCore = null;
    window.onYouTubeIframeAPIReady = null;
    console.log("Clean up complete.");
  }

  // src/core/startup.ts
  async function init(core) {
    markPlayerStarting(false);
    Core.volumeShare().cores.add(core);
    core.checkBuildMarks();
    await core.setupToastify();
    core.isKaraoke = core.urlParams.get("mode") === "karaoke";
    core.imIn = false;
    core.setOrDefault("data-playlist-icon-url", core.assetUrl("world-icons/Playlist.png"));
    core.setOrDefault("data-vol-up-icon-url", core.assetUrl("world-icons/VolUp.png"));
    core.setOrDefault("data-vol-down-icon-url", core.assetUrl("world-icons/VolDown.png"));
    core.setOrDefault("data-mute-icon-url", core.assetUrl("world-icons/Mute.png"));
    core.setOrDefault("data-controls-show-icon-url", core.assetUrl("world-icons/ControlsShow.png"));
    core.setOrDefault("data-controls-hide-icon-url", core.assetUrl("world-icons/ControlsHide.png"));
    core.setOrDefault("data-skip-forward-icon-url", core.assetUrl("world-icons/Forward.png"));
    core.setOrDefault("data-skip-backward-icon-url", core.assetUrl("world-icons/Backwards.png"));
    core.setOrDefault("data-reload-icon-url", core.assetUrl("world-icons/Reload.png"));
    core.setOrDefault("data-unmute-icon-url", core.assetUrl("world-icons/Unmute.png"));
    core.setOrDefault("data-play-icon-url", core.assetUrl("world-icons/Play.png"));
    core.setOrDefault("data-pause-icon-url", core.assetUrl("world-icons/Pause.png"));
    if (core.params.announce === "true") {
    }
    if (window.isBanter) {
      try {
        const banterScene2 = core.banterScene();
        if (banterScene2 && banterScene2.localUser) {
          window.user = {
            id: banterScene2.localUser.uid,
            name: banterScene2.localUser.name || "User"
          };
        }
      } catch (e) {
        console.warn("[Core] Could not get user from the scene:", e);
      }
      await core.joinInstanceRoom();
      if (core.destroyed) {
        const e = new Error("The player was removed while it was starting.");
        e.cancelled = true;
        throw e;
      }
      core.setupSpatial();
      core.trackHead();
      core.setupHeadMarker().catch((e) => console.warn("[Core] Could not follow the head:", e));
      if (core.params["hand-controls"] === "true") {
        core.setupHandControls().catch((e) => console.error("[Core] Could not set up the hand controls:", e));
      }
    } else {
      try {
        if (!window.user) {
          if (core.urlParams.has("user")) {
            const userStr = (core.urlParams.get("user") || "").split("-_-");
            window.user = {
              id: userStr[0],
              name: decodeURIComponent(userStr[1])
            };
          } else {
            core.generateGuestUser();
          }
        }
      } catch (e) {
        core.generateGuestUser();
      }
    }
  }

  // src/core/update.ts
  var LOADED_ONCE = ["FirePlaylistPanel", "FvpI18n", "FVP_STRINGS", "FireSiteBrowser", "FireQR", "FireTubiResolver"];
  function label(FVP, build) {
    return typeof FVP.realBuild === "function" && FVP.realBuild(build) ? String(build).replace(/[^\w .()-]/g, "") : "";
  }
  function updateAvailable(core) {
    const FVP = window.FireVPlayer || {};
    const own = label(FVP, (FVP.builds || {}).core);
    const server = label(FVP, core.serverVersion);
    if (!own || !server || own === server || core.destroyed || FVP.playerStarting) return "";
    const started2 = window.playlistPlayerInstance || window.karaokePlayerInstance;
    return started2 && core.currentScript && core.currentScript.src && typeof FVP.startPlayer === "function" ? server : "";
  }
  async function started(ready) {
    let done = false;
    ready.then(() => {
      done = true;
    }, () => {
      done = true;
    });
    for (let waited = 0; ; waited += 250) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (done || window.videoPlayerCore && waited >= UPDATE_START_MS) return done;
    }
  }
  async function reopenPanel(FVP, ready) {
    const core = window.videoPlayerCore;
    try {
      await ready;
    } catch (e) {
    }
    if (!core || core.destroyed || window.videoPlayerCore !== core) return;
    if (core.playlistPanel && core.playlistPanel.visible) return;
    if (FVP.openPlaylist) FVP.openPlaylist();
  }
  async function updatePlayer(core) {
    const want = core.updateAvailable();
    if (!want || core.updating) return false;
    core.updating = true;
    const FVP = window.FireVPlayer;
    const source = core.currentScript;
    const origin = new URL(source.src).origin;
    const mode = core.defaultMode;
    const before = { build: FVP.build, mark: FVP.builds["base-player"], start: FVP.startPlaylistPlayer, startPlayer: FVP.startPlayer };
    let ok = await FVP.loadScript(`${origin}/base-player.js?r=${Date.now()}`);
    ok = ok && label(FVP, FVP.build) === want;
    if (ok) {
      delete FVP.startPlaylistPlayer;
      ok = await FVP.loadScript(`${origin}/playlist-player.js?r=${Date.now()}`) && !!FVP.startPlaylistPlayer;
    }
    if (!ok || core.destroyed) {
      FVP.build = before.build;
      FVP.builds["base-player"] = before.mark;
      FVP.startPlaylistPlayer = before.start;
      FVP.startPlayer = before.startPlayer;
      core.updating = false;
      console.warn(`[Core] Could not load build ${want}, so the player stays on ${before.build}.`);
      return false;
    }
    console.log(`[Core] Updating the player from build ${before.build} to ${want}.`);
    const keep = {
      volume: core.params.volume,
      mute: core.params.mute === "true",
      captions: core.captions !== false,
      lyrics: core.lyrics,
      autoSync: core.autoSync === true
    };
    core.destroy();
    const globals = window;
    LOADED_ONCE.forEach((name) => {
      globals[name] = void 0;
    });
    Object.keys(FVP.builds).forEach((name) => {
      if (name !== "base-player" && name !== "playlist-player") delete FVP.builds[name];
    });
    FVP.staleFiles = [];
    let ready = Promise.resolve();
    let done = true;
    for (let i = 0; i < UPDATE_TRIES; i++) {
      FVP.keep = keep;
      const player = await FVP.startPlayer(source, mode);
      ready = player && player.ready || Promise.resolve();
      done = await started(ready);
      if (window.videoPlayerCore) break;
      window.playlistPlayerInstance = window.karaokePlayerInstance = null;
      console.warn(`[Core] The updated player did not start (try ${i + 1} of ${UPDATE_TRIES}).`);
      await new Promise((resolve) => setTimeout(resolve, UPDATE_TRY_EVERY_MS));
    }
    delete FVP.keep;
    const reopened = reopenPanel(FVP, ready);
    if (done) await reopened;
    return true;
  }

  // src/core/websocket-connection.ts
  function addMessageListener(core, fn) {
    core.messageListeners = core.messageListeners || [];
    core.messageListeners.push(fn);
  }
  function removeMessageListener(core, fn) {
    if (core.messageListeners) core.messageListeners = core.messageListeners.filter((f) => f !== fn);
  }
  function notifyListeners(core, json) {
    if (core.messageListeners) {
      core.messageListeners.forEach((fn) => {
        try {
          fn(json);
        } catch (e) {
          console.error("[Core] Message listener error:", e);
        }
      });
    }
  }
  function setupWebsocket(core, type, messageCallback, connectedCallback, closeCallback) {
    return new Promise((resolve) => {
      if (core.destroyed) {
        resolve();
        return;
      }
      const ws = core.ws = new WebSocket(`${core.getWsProtocol()}://${core.hostUrl}/`);
      let reconnecting = false;
      let answered = false;
      let heard = false;
      const reconnect = () => {
        if (reconnecting) return;
        reconnecting = true;
        clearInterval(core.heartbeatTimer);
        clearTimeout(core.silenceTimer);
        core.roomJoined = false;
        clearTimeout(core.reconnectTimer);
        core.reconnectTimer = setTimeout(() => {
          if (core.destroyed) return;
          if (closeCallback) {
            closeCallback();
          }
          Promise.resolve(core.setupWebsocket(type, messageCallback, connectedCallback, closeCallback)).then(resolve);
        }, 1e3);
      };
      ws.onopen = () => {
        console.log("Websocket connected!");
        resolve();
        connectedCallback();
        core.sendMessage(core.connectedOnce ? { path: Commands.SET_WS_TYPE, data: type, again: true } : { path: Commands.SET_WS_TYPE, data: type });
        core.connectedOnce = true;
        core.lastHeard = performance.now();
        clearInterval(core.heartbeatTimer);
        core.heartbeatTimer = setInterval(() => {
          if (core.ws !== ws) {
            clearInterval(core.heartbeatTimer);
            return;
          }
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ path: Commands.HEARTBEAT }));
        }, HEARTBEAT_EVERY_MS);
        const checkSilence = () => {
          if (core.ws !== ws) return;
          const quiet = performance.now() - (core.lastHeard || 0);
          if (quiet >= HEARTBEAT_DEAD_MS && (answered || !heard)) {
            console.warn(`[Core] Nothing from the server for ${Math.round(quiet / 1e3)}s, so connecting again.`);
            ws.onclose = null;
            ws.onmessage = null;
            try {
              ws.close();
            } catch (e) {
            }
            reconnect();
            return;
          }
          core.silenceTimer = setTimeout(
            checkSilence,
            quiet < HEARTBEAT_DEAD_MS ? Math.max(1e3, HEARTBEAT_DEAD_MS - quiet) : HEARTBEAT_DEAD_MS
          );
        };
        clearTimeout(core.silenceTimer);
        core.silenceTimer = setTimeout(checkSilence, HEARTBEAT_DEAD_MS);
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ path: Commands.HEARTBEAT }));
      };
      ws.onmessage = (event) => {
        core.lastHeard = performance.now();
        heard = true;
        if (typeof event.data === "string") {
          if (event.data === HEARTBEAT_REPLY) {
            answered = true;
            return;
          }
          messageCallback ? messageCallback(event.data) : core.parseMessage(event.data);
        }
      };
      ws.onclose = () => {
        console.log("Websocket closed...");
        reconnect();
      };
    });
  }
  function connected(core) {
    return Boolean(core.ws && core.ws.readyState === WebSocket.OPEN);
  }
  function sendMessage(core, msg) {
    msg.u = window.user;
    if (core.connected()) {
      core.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }
  function requestState(core) {
    if (!core.connected()) return false;
    core.sendMessage({ path: Commands.REQUEST_STATE });
    return true;
  }

  // src/lyrics/feed.ts
  function setLyricsOf(items, data, preview = false) {
    const d = data || {};
    if (!!d.preview !== preview) return;
    items.forEach((v) => {
      if (v && d.link && v.link === d.link) v.lyrics = d.lyrics || {};
    });
  }

  // src/core/websocket-messages.ts
  function parseMessage(core, msg) {
    let json;
    try {
      json = JSON.parse(msg);
    } catch (e) {
      return;
    }
    const data = json.data && typeof json.data === "object" ? json.data : null;
    switch (json.path) {
      case Commands.ERROR:
        console.error(
          data && data.message || typeof json.data === "string" && json.data || "I can't let you do that..."
        );
        break;
      case Commands.SET_BLOCKED:
        core.setBlocked(!!(data && data.blocked === true));
        break;
      case Commands.RESET_BROWSER:
        if (window.isBanter && core.browser) {
          core.setBrowserUrl(core.browserUrl());
        }
        break;
      case Commands.ITEM_REMOVED:
        if (core.player && core.player.playlist && data) {
          const index = data.index;
          const newCurrentTrack = data.newCurrentTrack;
          core.player.playlist.splice(index, 1);
          core.player.currentTrack = newCurrentTrack;
          console.log(`In-world player updated: Removed item at index ${index}, new current track ${newCurrentTrack}`);
        }
        break;
      case Commands.ITEM_APPENDED:
        if (core.player && core.player.playlist && data) {
          const video = data.video;
          core.player.playlist.push(video);
          console.log(`In-world player updated: Appended item "${video.title}"`);
        }
        break;
      case Commands.ITEM_INSERTED:
        if (core.player && core.player.playlist && data) {
          const index = data.index;
          const video = data.video;
          core.player.playlist.splice(index, 0, video);
          console.log(`In-world player updated: Inserted item at index ${index}`);
        }
        break;
      case Commands.ITEM_MOVED:
        if (core.player && core.player.playlist && data) {
          const oldIndex = data.oldIndex;
          const newIndex = data.newIndex;
          const newCurrentTrack = data.newCurrentTrack;
          const [itemToMove] = core.player.playlist.splice(oldIndex, 1);
          core.player.playlist.splice(newIndex, 0, itemToMove);
          core.player.currentTrack = newCurrentTrack;
          console.log(
            `In-world player updated: Moved item from ${oldIndex} to ${newIndex}, new current track ${newCurrentTrack}`
          );
        }
        break;
      case Commands.ITEM_REPLACED:
        if (core.player && core.player.playlist && data) {
          const index = data.index;
          const newVideo = data.newVideo;
          if (core.player.playlist[index]) {
            core.player.playlist[index] = newVideo;
            console.log(`In-world player updated: Replaced item at index ${index}`);
          }
        }
        break;
      case Commands.STOP:
      case Commands.PLAYBACK_UPDATE:
        if (data) {
          core.player = Object.assign(core.player || {}, data.video);
          if (core.nowPlaying && core.nowPlaying.start !== core.player.lastStartTime) core.nowPlaying = null;
          if (data.type === "initial-sync") {
            core.roomJoined = true;
            if (core.unsentUnavailable && core.unsentUnavailable.size) core.sendUnavailable();
            const video = data.video || {};
            const countdown = -Number(video.currentTime);
            core.countdownUntil = countdown > 0 && video.paused !== true ? performance.now() + countdown * 1e3 : 0;
          }
          if (typeof data.version === "string") {
            const was = core.serverVersion;
            core.serverVersion = data.version;
            const FVP = window.FireVPlayer || {};
            if (was !== core.serverVersion && typeof FVP.realBuild === "function" && FVP.realBuild(FVP.build) && FVP.build !== core.serverVersion) {
              console.log(
                `[Core] The server runs build ${core.serverVersion}; this page's files are from build ${FVP.build}.`
              );
            }
          }
        }
        break;
      // Playlist mode: videos added while locked, waiting for the host. The host hears of new ones.
      case Commands.WAITING_VIDEOS:
        if (core.player && data && Array.isArray(data.waiting)) {
          const waiting = data.waiting;
          const before = new Set((core.player.waiting || []).map((w) => w.v && w.v.link));
          const added = waiting.filter((w) => w.v && !before.has(w.v.link));
          core.player.waiting = waiting;
          const isHostNow = core.player.host && window.user && core.player.host.id === window.user.id;
          if (isHostNow && added.length) {
            const w = added[added.length - 1];
            core.showToast(
              `${w.name || "Someone"} wants to add "${w.v && w.v.title || "a video"}". Approve it in the playlist.`
            );
          }
        }
        break;
      case Commands.SINGER_LIST_UPDATED:
        if (core.player && data) {
          core.player.players = data.players;
        }
        break;
      // Karaoke: keep the singer queue in step, for the Singers panel and the box trigger.
      case Commands.SINGER_ADDED:
        if (core.player && data && data.player) {
          const singer = data.player;
          if (!Array.isArray(core.player.players)) core.player.players = [];
          if (!core.player.players.some((p) => p.id === singer.id)) core.player.players.push(singer);
        }
        break;
      case Commands.SINGER_REMOVED:
        if (core.player && Array.isArray(core.player.players) && data) {
          core.player.players = core.player.players.filter((p) => p.id !== data.userId);
        }
        break;
      case Commands.SINGER_MOVED:
        if (core.player && Array.isArray(core.player.players) && data) {
          const oldIndex = data.oldIndex;
          const newIndex = data.newIndex;
          const list = core.player.players;
          if (oldIndex >= 0 && oldIndex < list.length && newIndex >= 0 && newIndex < list.length) {
            const [moved] = list.splice(oldIndex, 1);
            list.splice(newIndex, 0, moved);
          } else {
            core.requestState();
          }
        }
        break;
      case Commands.AUTO_ADVANCE_STATE_CHANGED:
        if (core.player && data) core.player.autoAdvance = data.autoAdvance;
        break;
      case Commands.SYNC_TIME:
        json.volume = core.tempVolume;
        core.sendBrowserMessage(json);
        break;
      // The viewer's own skips and Auto Sync, sent here while the world's
      // video player has the browser page's place (see the server's userScreens).
      case Commands.SKIP_FORWARD:
      case Commands.SKIP_BACK:
      case Commands.AUTO_SYNC:
        if (core.nativeScreen) core.nativeScreen.handle(json);
        break;
      case Commands.SET_BROWSER_URL:
        if (window.isBanter && core.browser && data) {
          core.setBrowserUrl(data.link);
        }
        break;
      case Commands.CLICK_BROWSER:
        if (window.isBanter && data) {
          core.clickBrowser(
            data.x,
            data.y,
            data.fx,
            data.fy
          );
        }
        break;
      case Commands.SHOW_REPLACE_PROMPT:
        core.showToast("Video unavailable for a user. Check playlist to replace.", 5e3);
        break;
      case Commands.SET_ABSOLUTE_VOLUME:
        core.setAbsoluteVolume(json.data);
        break;
      case Commands.SET_VOLUME_INCREMENT:
        core.setVolumeIncrement(json.data);
        break;
      case "pause-state-changed":
        console.log("[CORE] PAUSE_STATE_CHANGED received", json.data);
        if (core.player && data) {
          core.player.paused = data.paused;
          core.player.currentTime = data.currentTime;
          core.player.lastStartTime = data.lastStartTime;
          console.log("[CORE] Forwarding to browser player");
          core.sendBrowserMessage(json);
        } else {
          console.log("[CORE] Player state missing, cannot handle pause change.");
        }
        break;
      // The song the room's radio station says it's playing, for the panel (kept with its link, so
      // it only shows while that station is the current track).
      case Commands.NOW_PLAYING:
        core.nowPlaying = data && typeof data.link === "string" ? { link: data.link, text: String(data.text || "").slice(0, 200), start: data.start } : null;
        break;
      // The following keep this.player complete so in-world UI (and host checks) stay accurate.
      case Commands.TRACK_CHANGED:
        if (core.player && data) {
          if (data.playlist) core.player.playlist = data.playlist;
          core.player.currentTrack = data.newTrackIndex;
          core.player.lastStartTime = data.newLastStartTime;
          core.player.currentTime = data.newCurrentTime || 0;
          if (core.nowPlaying && core.nowPlaying.start !== data.newLastStartTime) core.nowPlaying = null;
          const countdown = -Number(data.newCurrentTime);
          core.countdownUntil = countdown > 0 && data.paused !== true ? performance.now() + countdown * 1e3 : 0;
          core.player.paused = typeof data.paused === "boolean" ? data.paused : false;
          core.fixTrackMismatch(core.player, data);
          const track = core.player.playlist && core.player.currentTrack !== void 0 ? core.player.playlist[core.player.currentTrack] : void 0;
          if (track) core.player.duration = Number(track.duration) / 1e3;
          if (core.isKaraoke && core.previewVideo && track && track.user && window.user && track.user.id === window.user.id) {
            core.stopPreview();
          }
        }
        break;
      case Commands.LISTS_UPDATED:
        if (core.player && data && Array.isArray(data.lists)) core.player.lists = data.lists;
        break;
      case Commands.PLAYLIST_UPDATED:
        if (core.player && data) {
          core.player.playlist = data.playlist;
          core.player.currentTrack = data.currentTrack;
          const current = core.player.playlist && core.player.currentTrack !== void 0 ? core.player.playlist[core.player.currentTrack] : void 0;
          if (current) core.player.duration = (current.duration || 0) / 1e3;
        }
        break;
      case Commands.LOCK_STATE_CHANGED:
        if (core.player && data) core.player.locked = data.locked;
        break;
      // This viewer's Auto Sync choice, as their screen page reports it: kept for the world's
      // video player, which takes the page's place while a file plays (see native-video.js).
      case Commands.AUTO_SYNC_STATE_CHANGED:
        if (data && typeof data.enabled === "boolean") core.autoSync = data.enabled;
        break;
      case Commands.CAN_TAKE_OVER_STATE_CHANGED:
        if (core.player && data) core.player.canTakeOver = data.canTakeOver;
        break;
      case Commands.HOST_CHANGED:
        if (core.player && data) core.player.host = data.host;
        break;
      case Commands.VOTING_STATE_CHANGED:
        if (core.player && data) core.player.canVote = data.canVote;
        break;
      case Commands.REPEAT_CHANGED:
        if (core.player && data) core.player.repeat = data.repeat;
        break;
      case Commands.HOST_SEEK:
        if (core.player && data) {
          core.player.lastStartTime = data.newLastStartTime;
          core.player.currentTime = data.newCurrentTime;
          if (typeof data.paused === "boolean") core.player.paused = data.paused;
        }
        break;
      case Commands.LYRICS_CHANGED:
        if (core.player && data) setLyricsOf(core.player.playlist || [], data);
        break;
      case Commands.LIVE_POSITION:
        if (core.player && data) {
          core.player.lastStartTime = data.newLastStartTime;
          core.player.currentTime = data.newCurrentTime;
          (core.player.playlist || []).forEach((v) => {
            if (v.link === data.link) {
              v.live = true;
              v.liveStart = data.liveStart;
            }
          });
        }
        break;
      case Commands.READY_START:
        if (core.player && data) {
          const track = core.player.playlist && core.player.currentTrack !== void 0 ? core.player.playlist[core.player.currentTrack] : void 0;
          if (track && track.link === data.link && !core.player.paused) {
            core.player.lastStartTime = data.newLastStartTime;
            core.player.currentTime = data.newCurrentTime;
            const left = -Number(data.newCurrentTime);
            core.countdownUntil = left > 0 ? performance.now() + left * 1e3 : 0;
          }
        }
        break;
    }
    try {
      core.updateScreen(json);
    } catch (e) {
      console.error("[Core] Could not switch screens:", e);
    }
    try {
      core.updateScreenButtons();
    } catch (e) {
      console.error("[Core] Could not update the screen buttons:", e);
    }
    core.notifyListeners(json);
  }
  function fixTrackMismatch(core, state, data) {
    if (!state || !data || !data.track) return false;
    if (!Array.isArray(state.playlist)) state.playlist = [];
    const idx = data.newTrackIndex;
    const copy = state.playlist[idx];
    if (copy && copy.link === data.track.link) return false;
    console.warn(`Playlist copy is out of date at track ${idx}; refreshing from the server.`);
    state.playlist[idx] = data.track;
    core.requestState();
    return true;
  }

  // src/core/core.ts
  var Core = class {
    constructor() {
      this.urlParams = new URLSearchParams(window.location.search);
      this.isKaraoke = false;
      this.createdElements = [];
      this.worldObjects = [];
    }
    static volumeShare() {
      return volumeShare();
    }
    getProtocol() {
      return getProtocol(this);
    }
    getWsProtocol() {
      return getWsProtocol(this);
    }
    checkBuildMarks() {
      return checkBuildMarks(this);
    }
    staleFilesText() {
      return staleFilesText();
    }
    warnStaleFiles() {
      return warnStaleFiles(this);
    }
    updateAvailable() {
      return updateAvailable(this);
    }
    updatePlayer() {
      return updatePlayer(this);
    }
    setupBrowserElement(url) {
      return setupBrowserElement(this, url);
    }
    inWorld() {
      return inWorld(this);
    }
    vec3(str, def) {
      return vec3(str, def);
    }
    toUnityPos(v) {
      return toUnityPos(v);
    }
    toUnityEuler(v) {
      return toUnityEuler(v);
    }
    toVector3(v) {
      return toVector3(v);
    }
    screenTransform() {
      return screenTransform(this);
    }
    modernSdk() {
      return modernSdk();
    }
    bsComponent(name, settings, oldName, oldArgs) {
      return bsComponent(this, name, settings, oldName, oldArgs);
    }
    addComponent(go, component) {
      return addComponent(go, component);
    }
    makeObject(name, opts) {
      return makeObject(this, name, opts);
    }
    forgetObjects(list) {
      return forgetObjects(this, list);
    }
    destroyObject(go) {
      return destroyObject(this, go);
    }
    white() {
      return white();
    }
    makeIconButton(name, parent, position, size, iconUrl, callback, rotation, alive) {
      return makeIconButton(this, name, parent, position, size, iconUrl, callback, rotation, alive);
    }
    pressLook(go) {
      return pressLook(this, go);
    }
    accentTint() {
      return accentTint(this);
    }
    makeImage(name, parent, position, width, height, url, opts) {
      return makeImage(this, name, parent, position, width, height, url, opts);
    }
    assetUrl(file) {
      return assetUrl(file);
    }
    addColliderBox(go, size, isTrigger) {
      return addColliderBox(this, go, size, isTrigger);
    }
    wantsNativeScreen(link) {
      return wantsNativeScreen(this, link);
    }
    playFileInBrowser(link, why, reason) {
      return playFileInBrowser(this, link, why, reason);
    }
    wantsNativeYouTube(link) {
      return wantsNativeYouTube(this, link);
    }
    youtubeResolver() {
      return youtubeResolver(this);
    }
    tubiResolver() {
      return tubiResolver(this);
    }
    answerTubiStream(data) {
      return answerTubiStream(this, data);
    }
    youtubeMaxHeight() {
      return youtubeMaxHeight(this);
    }
    dropYouTubeQuality(height) {
      return dropYouTubeQuality(this, height);
    }
    youtubeNativePlayed() {
      return youtubeNativePlayed(this);
    }
    rebuildNativeScreen(audioOnce, observed) {
      return rebuildNativeScreen(this, audioOnce, observed);
    }
    needsClickableScreen(link) {
      return needsClickableScreen(this, link);
    }
    currentLink() {
      return currentLink(this);
    }
    defaultLink() {
      return defaultLink(this);
    }
    askDefaultPlaylist() {
      return askDefaultPlaylist(this);
    }
    screenLink() {
      return screenLink(this);
    }
    startPreview(video) {
      return startPreview(this, video);
    }
    stopPreview() {
      return stopPreview(this);
    }
    browserUrl() {
      return browserUrl(this);
    }
    updateScreen(json) {
      return updateScreen(this, json);
    }
    carryCaptions(old) {
      return carryCaptions(this, old);
    }
    handOver(old, link) {
      return handOver(this, old, link);
    }
    reloadScreen() {
      return reloadScreen(this);
    }
    youtubeTrackChoice(id) {
      return youtubeTrackChoice(this, id);
    }
    youtubeTracks() {
      return youtubeTracks(this);
    }
    youtubeCaptionsMissing() {
      return youtubeCaptionsMissing(this);
    }
    embedCaptionTracks(data) {
      return embedCaptionTracks(this, data);
    }
    chooseYouTubeTrack(id, kind, trackId) {
      return chooseYouTubeTrack(this, id, kind, trackId);
    }
    setYouTubeAudio(trackId) {
      return setYouTubeAudio(this, trackId);
    }
    youtubeSoundTrial(id) {
      return youtubeSoundTrial(this, id);
    }
    youtubeSoundSettled(id, ok, trial) {
      return youtubeSoundSettled(this, id, ok, trial);
    }
    setYouTubeCaptions(trackId, retry, carried) {
      return setYouTubeCaptions(this, trackId, retry, carried);
    }
    forgetNativeFailures() {
      return forgetNativeFailures(this);
    }
    nativeAnotherGo(link) {
      return nativeAnotherGo(this, link);
    }
    youtubeGetsClickableScreen() {
      return youtubeGetsClickableScreen(this);
    }
    browserYouTubeStuck(link, opts) {
      return browserYouTubeStuck(this, link, opts);
    }
    sendUnavailable() {
      return sendUnavailable(this);
    }
    removeBrowser(keep) {
      return removeBrowser(this, keep);
    }
    createBrowser(url, surface) {
      return createBrowser(this, url, surface);
    }
    buildBrowser(browser) {
      return buildBrowser(this, browser);
    }
    addScreenShape(parent) {
      return addScreenShape(this, parent);
    }
    runBrowserActions(actions) {
      return runBrowserActions(this, actions);
    }
    setBrowserUrl(url) {
      return setBrowserUrl(this, url);
    }
    sendPreviewToPage() {
      return sendPreviewToPage(this);
    }
    onBrowserMessage(e) {
      return onBrowserMessage(this, e);
    }
    clickBrowser(x, y, fx, fy) {
      return clickBrowser(this, x, y, fx, fy);
    }
    spaceScreenSetting() {
      return spaceScreenSetting(this);
    }
    spacePageIs(w, h) {
      return spacePageIs(w, h);
    }
    requestSpacePageSize(w, h) {
      return requestSpacePageSize(this, w, h);
    }
    setSpacePageSize(w, h) {
      return setSpacePageSize(this, w, h);
    }
    claimSpaceSurface() {
      return claimSpaceSurface(this);
    }
    releaseSpaceSurface() {
      return releaseSpaceSurface(this);
    }
    logSpaceScreenCover(iframe) {
      return logSpaceScreenCover(iframe);
    }
    playerPageOrigin() {
      return playerPageOrigin(this);
    }
    spaceScreenUrl(url) {
      return spaceScreenUrl(this, url);
    }
    buildSpaceScreen(browser) {
      return buildSpaceScreen(this, browser);
    }
    postToSpaceScreen(browser, data) {
      return postToSpaceScreen(browser, data);
    }
    onSpaceScreenMessage(e) {
      return onSpaceScreenMessage(this, e);
    }
    secondScreenTexture() {
      return secondScreenTexture(this);
    }
    browserTextureReady(browser, why) {
      return browserTextureReady(this, browser, why);
    }
    repointSecondScreens(browser) {
      return repointSecondScreens(this, browser);
    }
    secondScreenLoadingUrl() {
      return secondScreenLoadingUrl(this);
    }
    findSecondScreens() {
      return findSecondScreens(this);
    }
    askMaterialTextures(scene, materials) {
      return askMaterialTextures(this, scene, materials);
    }
    secondScreenSummary() {
      return secondScreenSummary(this);
    }
    syncSecondScreens() {
      return syncSecondScreens(this);
    }
    releaseSecondScreens() {
      return releaseSecondScreens(this);
    }
    clampResolution(value) {
      return clampResolution(value);
    }
    defaultResolution() {
      return defaultResolution(this);
    }
    isStandaloneDevice() {
      return isStandaloneDevice();
    }
    isStandaloneHeadset() {
      return isStandaloneHeadset();
    }
    viewerMaxResolution() {
      return viewerMaxResolution(this);
    }
    screenResolutionChoices() {
      return screenResolutionChoices(this);
    }
    screenResolution() {
      return screenResolution(this);
    }
    screenPageSize() {
      return screenPageSize(this);
    }
    browserScale() {
      return browserScale(this);
    }
    loadResolutionPref() {
      return loadResolutionPref(this);
    }
    setScreenResolution(width) {
      return setScreenResolution(this, width);
    }
    applyScreenResolution() {
      return applyScreenResolution(this);
    }
    screenButtonLayout() {
      return screenButtonLayout(this);
    }
    setupBrowserUi() {
      return setupBrowserUi(this);
    }
    fillButtonRow(container, n) {
      return fillButtonRow(this, container, n);
    }
    hasPlaylistButton(n) {
      return hasPlaylistButton(this, n);
    }
    setupSwapButton(parent, name, position, icons, callback, size, alive) {
      return setupSwapButton(this, parent, name, position, icons, callback, size, alive);
    }
    showSwapButton(button, state, shown) {
      return showSwapButton(this, button, state, shown);
    }
    setActive(go, on) {
      return setActive(go, on);
    }
    isHost() {
      return isHost(this);
    }
    updateScreenButtons() {
      return updateScreenButtons(this);
    }
    setVolume(isUp, amount) {
      return setVolume(this, isUp, amount);
    }
    heardVolume() {
      return heardVolume(this);
    }
    setVolumeScale(scale) {
      return setVolumeScale(scale);
    }
    applyVolumeScale() {
      return applyVolumeScale(this);
    }
    sendVolume(type) {
      return sendVolume(this, type);
    }
    setAbsoluteVolume(amount) {
      return setAbsoluteVolume(this, amount);
    }
    setVolumeIncrement(amount) {
      return setVolumeIncrement(this, amount);
    }
    setupJoinLeaveButton() {
      return setupJoinLeaveButton(this);
    }
    watchBoxTrigger(boxTrigger, triggerEnter, triggerExit) {
      return watchBoxTrigger(this, boxTrigger, triggerEnter, triggerExit);
    }
    watchSingerButton(button, token) {
      return watchSingerButton(this, button, token);
    }
    removeJoinLeaveButton() {
      return removeJoinLeaveButton(this);
    }
    notice(text, ms) {
      return notice(this, text, ms);
    }
    currentNotice() {
      return currentNotice(this);
    }
    showToast(text, duration) {
      return showToast(this, text, duration);
    }
    setupPlaylistButton(playlistContainer, n) {
      return setupPlaylistButton(this, playlistContainer, n);
    }
    makeButtonLabel(name, holder, text) {
      return makeButtonLabel(this, name, holder, text);
    }
    setPlaylistLabel(karaoke) {
      return setPlaylistLabel(this, karaoke);
    }
    openPlaylist(where) {
      return openPlaylist(this, where);
    }
    playlistUnavailable(reason) {
      return playlistUnavailable(this, reason);
    }
    openPage(url) {
      return openPage(this, url);
    }
    roomForLog(room) {
      return roomForLog(room);
    }
    urlForLog(url) {
      return urlForLog(this, url);
    }
    shouldUsePlaylistPanel() {
      return shouldUsePlaylistPanel(this);
    }
    setupPlaylistPanel() {
      return setupPlaylistPanel(this);
    }
    getMode() {
      return getMode(this);
    }
    banterScene() {
      return banterScene();
    }
    isSpaceAdmin() {
      return isSpaceAdmin(this);
    }
    parseModeValue(value) {
      return parseModeValue(value);
    }
    readModeOverride() {
      return readModeOverride(this);
    }
    loadModeOverride(timeoutMs) {
      return loadModeOverride(this, timeoutMs);
    }
    retryModeOverride(tries, everyMs) {
      return retryModeOverride(this, tries, everyMs);
    }
    watchModeOverride() {
      return watchModeOverride(this);
    }
    setModeOverride(mode) {
      return setModeOverride(this, mode);
    }
    modeWriteRefused(code) {
      return modeWriteRefused(this, code);
    }
    adminTakeOver() {
      return adminTakeOver(this);
    }
    adminStateChanged(c) {
      return adminStateChanged(this, c);
    }
    protectedValueHas(key, text) {
      return protectedValueHas(this, key, text);
    }
    adminWriteRefused(code) {
      return adminWriteRefused(this, code);
    }
    nextSinger() {
      return nextSinger(this);
    }
    setBlocked(blocked) {
      return setBlocked(this, blocked);
    }
    setScreenInteraction(enabled) {
      return setScreenInteraction(this, enabled);
    }
    forceFullVolume(unmute) {
      return forceFullVolume(this, unmute);
    }
    switchMode(mode, forEveryone) {
      return switchMode(this, mode, forEveryone);
    }
    _switchMode(mode, forEveryone) {
      return _switchMode(this, mode, forEveryone);
    }
    addMessageListener(fn) {
      return addMessageListener(this, fn);
    }
    removeMessageListener(fn) {
      return removeMessageListener(this, fn);
    }
    setupVolButton(isUp, playlistContainer, n) {
      return setupVolButton(this, isUp, playlistContainer, n);
    }
    setupSkipButton(isBack, playlistContainer, n) {
      return setupSkipButton(this, isBack, playlistContainer, n);
    }
    volume(isUp) {
      return volume(this, isUp);
    }
    volumeStep(isUp) {
      return volumeStep(this, isUp);
    }
    setOwnVolume(value) {
      return setOwnVolume(this, value);
    }
    mute() {
      return mute(this);
    }
    setupMuteButton(playlistContainer, n) {
      return setupMuteButton(this, playlistContainer, n);
    }
    trackHead() {
      return trackHead(this);
    }
    setupHeadMarker() {
      return setupHeadMarker(this);
    }
    removeHeadMarker() {
      return removeHeadMarker(this);
    }
    syncHeadWatch() {
      return syncHeadWatch(this);
    }
    watchWorldPose(go, key) {
      return watchWorldPose(this, go, key);
    }
    headPose() {
      return headPose(this);
    }
    freshHeadPose() {
      return freshHeadPose(this);
    }
    setupSpatial() {
      return setupSpatial(this);
    }
    updateSpatialVolume(position, now) {
      return updateSpatialVolume(this, position, now);
    }
    audioMode() {
      return audioMode(this);
    }
    audioWorldPosition() {
      return audioWorldPosition(this);
    }
    audioSidePosition(side) {
      return audioSidePosition(this, side);
    }
    hasAudioPosition() {
      return hasAudioPosition(this);
    }
    canSetSpeakers() {
      return canSetSpeakers();
    }
    wantsRealAudio() {
      return wantsRealAudio(this);
    }
    fadeOn() {
      return fadeOn(this);
    }
    fadesVolume() {
      return fadesVolume(this);
    }
    loadAudioPref() {
      return loadAudioPref(this);
    }
    setFade(fade) {
      return setFade(this, fade);
    }
    fadeLabel() {
      return fadeLabel(this);
    }
    audioFadeRange() {
      return audioFadeRange(this);
    }
    setAudioMode(mode) {
      return setAudioMode(this, mode);
    }
    audioModeLabel() {
      return audioModeLabel(this);
    }
    audioScreenObject() {
      return audioScreenObject(this);
    }
    applyAudio(force) {
      return applyAudio(this, force);
    }
    setSpeaker(source, mode, moved, place) {
      return setSpeaker(this, source, mode, moved, place);
    }
    speakerPlaces(go, count) {
      return speakerPlaces(go, count);
    }
    speakerTransform(source) {
      return speakerTransform(source);
    }
    isVR() {
      return isVR(this);
    }
    handPlaceChoice() {
      return handPlaceChoice(this);
    }
    handPlaceFits(place, vr) {
      return handPlaceFits(place, vr);
    }
    handPlaces() {
      return handPlaces(this);
    }
    handPlace() {
      return handPlace(this);
    }
    nextHandPlace() {
      return nextHandPlace(this);
    }
    setHandPlace(place) {
      return setHandPlace(this, place);
    }
    handPlaceLabel() {
      return handPlaceLabel(this);
    }
    setupHandControls() {
      return setupHandControls(this);
    }
    scheduleHandRejoin() {
      return scheduleHandRejoin(this);
    }
    buildHandControls(scene) {
      return buildHandControls(this, scene);
    }
    handFrontPose() {
      return handFrontPose(this);
    }
    handControlsCollapsed() {
      return handControlsCollapsed();
    }
    toggleHandControls() {
      return toggleHandControls(this);
    }
    showHandButtons() {
      return showHandButtons(this);
    }
    removeHandControls() {
      return removeHandControls(this);
    }
    handVolumeStep(k) {
      return handVolumeStep(this, k);
    }
    handVolumeColour(lit, muted) {
      return handVolumeColour(this, lit, muted);
    }
    updateHandVolume() {
      return updateHandVolume(this);
    }
    makeBlock(name, parent, position, width, height, colour, onClick, alive) {
      return makeBlock(this, name, parent, position, width, height, colour, onClick, alive);
    }
    setupButton(playlistContainer, name, xOffset, iconUrl, callback, text) {
      return setupButton(this, playlistContainer, name, xOffset, iconUrl, callback, text);
    }
    generateGuestUser() {
      return generateGuestUser(this);
    }
    getUniquId() {
      return getUniquId();
    }
    parseParams(currentScript) {
      return parseParams(this, currentScript);
    }
    setRoom(code) {
      return setRoom(this, code);
    }
    worldRoomQuery() {
      return worldRoomQuery(this);
    }
    joinInstanceRoom() {
      return joinInstanceRoom(this);
    }
    parseSearchOptions(value) {
      return parseSearchOptions(value);
    }
    positionIsSet(attr) {
      return positionIsSet(this, attr);
    }
    setOrDefault(attr, defaultValue) {
      return setOrDefault(this, attr, defaultValue);
    }
    setupWebsocket(type, messageCallback, connectedCallback, closeCallback) {
      return setupWebsocket(this, type, messageCallback, connectedCallback, closeCallback);
    }
    connected() {
      return connected(this);
    }
    sendMessage(msg) {
      return sendMessage(this, msg);
    }
    recieveBrowserMessage(msg) {
      return recieveBrowserMessage(this, msg);
    }
    loadCaptionsPref() {
      return loadCaptionsPref(this);
    }
    setCaptions(on) {
      return setCaptions(this, on);
    }
    setLyrics(mode) {
      return setLyrics(this, mode);
    }
    sendBrowserMessage(msg, noAck) {
      return sendBrowserMessage(this, msg, noAck);
    }
    parseMessage(msg) {
      return parseMessage(this, msg);
    }
    liveEnd(serverNow) {
      return liveEnd(this, serverNow);
    }
    liveRange(serverNow) {
      return liveRange(this, serverNow);
    }
    liveTimeText(t, range, timeCode) {
      return liveTimeText(t, range, timeCode);
    }
    atLivePoint(t, range) {
      return atLivePoint(t, range);
    }
    notifyListeners(json) {
      return notifyListeners(this, json);
    }
    requestState() {
      return requestState(this);
    }
    fixTrackMismatch(state, data) {
      return fixTrackMismatch(this, state, data);
    }
    getId(url) {
      return getId(url);
    }
    getPlaylistId(urlOrId) {
      return getPlaylistId(urlOrId);
    }
    getListLink(input) {
      return getListLink(input);
    }
    getSingleLink(input) {
      return getSingleLink(input);
    }
    getSavedLists() {
      return getSavedLists(this);
    }
    listLabel(id) {
      return listLabel(this, id);
    }
    setupToastify() {
      return setupToastify(this);
    }
    _loadExternalScript(url) {
      return _loadExternalScript(this, url);
    }
    setupSayNamesScript(callback) {
      return setupSayNamesScript(this, callback);
    }
    setupCommandsScript(callback) {
      return setupCommandsScript(this, callback);
    }
    setupScript(callback, name, attrs) {
      return setupScript(this, callback, name, attrs);
    }
    back() {
      return back(this);
    }
    forward() {
      return forward(this);
    }
    vol(num) {
      return vol(this, num);
    }
    init() {
      return init(this);
    }
    destroy() {
      return destroy(this);
    }
  };

  // src/core/index.ts
  installOpenPlaylist();
  return __toCommonJS(index_exports);
})();
var LAYER_UI = __fvpCore.LAYER_UI;
var SCREEN_PIXELS_PER_M = __fvpCore.SCREEN_PIXELS_PER_M;
var SCREEN_WIDTH_M = __fvpCore.SCREEN_WIDTH_M;
var FireLog = __fvpCore.fireLog;
var Core = __fvpCore.Core;
window.videoPlayerCore = new Core();
window.cleanupVideoPlayer = () => {
  if (window.videoPlayerCore) {
    window.videoPlayerCore.destroy();
  }
};
