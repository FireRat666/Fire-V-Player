// Generated from src/media-players/ by `npm run build`. Do not edit directly.

(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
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
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // src/media-players/fullscreen.ts
  function installFullscreenGuard() {
    ["fullscreenchange", "webkitfullscreenchange"].forEach(
      (name) => document.addEventListener(name, () => {
        const el = document.fullscreenElement || document.webkitFullscreenElement;
        if (!el) return;
        console.log("Fire-V-Player: leaving fullscreen");
        try {
          (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        } catch (e) {
        }
      })
    );
  }

  // src/media-players/base-source.ts
  var BaseMediaSource = class {
    constructor(opts) {
      this.opts = opts;
      this.captions = opts.captions !== false;
      this.wantPaused = false;
      this.live = false;
      this.ready = false;
    }
    /** Sets playback rate. */
    setRate(r) {
    }
    /** Gets playback rate. */
    rate() {
      return 1;
    }
    /** Checks if media is a live stream. */
    isLive() {
      return this.live;
    }
    /**
     * Shows or hides the video's own captions, where the player has any (English when there is a
     * choice). Players without captions ignore it.
     */
    setCaptions(on) {
      this.captions = !!on;
    }
    /**
     * Reports discovered media duration to host/server.
     */
    reportDuration(seconds) {
      if (seconds > 0 && isFinite(seconds) && !this.reported) {
        this.reported = true;
        this.opts.onDuration(seconds);
      }
    }
  };

  // src/media-players/constants.ts
  var MEDIA_STATE = {
    UNSTARTED: -1,
    ENDED: 0,
    PLAYING: 1,
    PAUSED: 2,
    BUFFERING: 3
  };
  var SONG_TYPES = ["beatsaver", "audius", "hayasaka", "monochrome"];
  var RATING_TIMEOUT_MS = 15e3;
  var MEDIA_SCRIPTS = {
    hls: "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js",
    mpegts: "https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.js",
    dash: "https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js",
    twitch: "https://player.twitch.tv/js/embed/v1.js",
    vimeo: "https://player.vimeo.com/api/player.js",
    soundcloud: "https://w.soundcloud.com/player/api.js",
    mixcloud: "https://widget.mixcloud.com/media/js/widgetApi.js"
  };
  var ROOM_GONE = /room does not exist/i;
  var SDQ_REJOIN_MS = 3e3;
  var AUDIOMACK_MESSAGE = "Audiomack songs only play on the screen in a world, and this one didn't load there. Try another upload of it.";

  // src/media-players/bilibili-source.ts
  var BilibiliSource = class extends BaseMediaSource {
    constructor(opts, media) {
      super(opts);
      this.media = media;
      this.muted = !!opts.muted;
      this.volume = Number(opts.volume);
      this.t = Math.max(0, Number(opts.start) || 0);
      this.tAt = performance.now();
      this.running = false;
      const box = this.box = document.createElement("div");
      Object.assign(box.style, {
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#000",
        overflow: "hidden"
      });
      if (opts.thumbnail) {
        const img = this.picture = document.createElement("img");
        img.referrerPolicy = "no-referrer";
        img.src = opts.thumbnail.replace(/@\d+w_\d+h\.jpg$/, "");
        Object.assign(img.style, {
          position: "absolute",
          inset: "0",
          width: "100%",
          height: "100%",
          objectFit: "contain"
        });
        box.appendChild(img);
      }
      const ua = navigator.userAgent || "";
      const cover = this.cover = document.createElement("div");
      if (!(/AppleWebKit.*Mobile/.test(ua) && !/Domono/.test(ua))) {
        Object.assign(cover.style, { position: "absolute", inset: "0", zIndex: "2" });
        box.appendChild(cover);
      }
      opts.container.appendChild(box);
      this.ready = true;
      this.load(this.t);
    }
    /** The embed player's address, starting at `at` seconds. */
    embedLink(at) {
      const id = this.media.id;
      const key = /^av/i.test(id) ? `aid=${id.slice(2)}` : `bvid=${encodeURIComponent(id)}`;
      const muted = this.muted || this.volume <= 0;
      return `https://player.bilibili.com/player.html?${key}&p=${this.media.part || 1}&t=${Math.max(0, at).toFixed(1)}&autoplay=1&danmaku=0&high_quality=1&muted=${muted ? 1 : 0}`;
    }
    /** (Re)loads the embed, playing from `at`. */
    load(at) {
      this.unload();
      const f = this.frame = document.createElement("iframe");
      f.src = this.embedLink(at);
      f.allow = "autoplay";
      f.allowFullscreen = false;
      Object.assign(f.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        border: "0",
        zIndex: "1"
      });
      this.box.insertBefore(f, this.cover.parentNode ? this.cover : null);
      this.t = Math.max(0, at);
      this.tAt = performance.now();
      this.running = true;
    }
    unload() {
      if (this.frame) {
        this.frame.remove();
        this.frame = null;
      }
    }
    play() {
      this.wantPaused = false;
      if (!this.frame) this.load(this.t);
    }
    pause() {
      this.wantPaused = true;
      if (!this.frame) return;
      this.t = this.time();
      this.running = false;
      this.unload();
    }
    seek(t) {
      t = Math.max(0, Number(t) || 0);
      if (!this.frame) {
        this.t = t;
        this.tAt = performance.now();
        return;
      }
      if (Math.abs(t - this.time()) < 1.5) return;
      if (this.frame) this.load(t);
      else {
        this.t = t;
        this.tAt = performance.now();
      }
    }
    time() {
      return this.running ? this.t + (performance.now() - this.tAt) / 1e3 : this.t;
    }
    state() {
      return this.frame ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
    }
    setVolume(v) {
      const was = this.muted || this.volume <= 0;
      this.volume = Number(v);
      if (this.frame && was !== (this.muted || this.volume <= 0)) this.load(this.time());
    }
    setMuted(m) {
      if (!!m === this.muted) return;
      const was = this.muted || this.volume <= 0;
      this.muted = !!m;
      if (this.frame && was !== (this.muted || this.volume <= 0)) this.load(this.time());
    }
    destroy() {
      this.destroyed = true;
      this.unload();
      this.box.remove();
    }
  };

  // src/media-players/image-source.ts
  var ImageSource = class extends BaseMediaSource {
    constructor(opts) {
      super(opts);
      this.live = true;
      const img = this.el = document.createElement("img");
      img.referrerPolicy = "no-referrer";
      img.alt = "";
      Object.assign(img.style, {
        width: "100%",
        height: "100%",
        objectFit: "contain",
        background: "#000",
        display: "block"
      });
      img.addEventListener("load", () => {
        this.ready = true;
      });
      img.addEventListener("error", () => {
        if (!this.destroyed) {
          opts.onError("Couldn't show this image. The link may be wrong, or the site may not allow it here.");
        }
      });
      img.src = opts.link;
      opts.container.appendChild(img);
    }
    play() {
    }
    pause() {
    }
    seek() {
    }
    time() {
      return 0;
    }
    state() {
      return this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING;
    }
    setVolume() {
    }
    setMuted() {
    }
    destroy() {
      this.destroyed = true;
      this.el.remove();
    }
  };

  // src/media-players/notice-source.ts
  var NoticeSource = class extends BaseMediaSource {
    constructor(opts, text) {
      super(opts);
      this.live = true;
      this.ready = true;
      const d = this.el = document.createElement("div");
      d.textContent = text;
      Object.assign(d.style, {
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        width: "100%",
        height: "100%",
        padding: "0 10%",
        boxSizing: "border-box",
        color: "#ddd",
        background: "#000",
        font: "4vw sans-serif"
      });
      opts.container.appendChild(d);
    }
    play() {
    }
    pause() {
    }
    seek() {
    }
    time() {
      return 0;
    }
    state() {
      return MEDIA_STATE.PAUSED;
    }
    setVolume() {
    }
    setMuted() {
    }
    destroy() {
      this.el.remove();
    }
  };

  // src/media-players/scripts.ts
  var mediaScriptLoads = {};
  function loadMediaScript(name) {
    if (!mediaScriptLoads[name]) {
      mediaScriptLoads[name] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = MEDIA_SCRIPTS[name] || name;
        s.onload = resolve;
        s.onerror = () => {
          delete mediaScriptLoads[name];
          reject(new Error(`Could not load the ${name} player.`));
        };
        document.head.appendChild(s);
      });
    }
    return mediaScriptLoads[name];
  }

  // src/media-players/sdq-source.ts
  var SdqSource = class extends BaseMediaSource {
    constructor(opts, media) {
      super(opts);
      this.live = true;
      this.room = media.room;
      this.origin = media.origin;
      this.startedAt = performance.now();
      const box = this.box = document.createElement("div");
      Object.assign(box.style, { position: "relative", width: "100%", height: "100%", background: "#000" });
      const el = this.el = document.createElement("video");
      el.playsInline = true;
      Object.assign(el.style, { width: "100%", height: "100%", objectFit: "contain", background: "#000" });
      const note = this.note = document.createElement("div");
      Object.assign(note.style, {
        position: "absolute",
        inset: "0",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "0 10%",
        boxSizing: "border-box",
        color: "#ddd",
        background: "#000",
        font: "4vw sans-serif"
      });
      box.appendChild(el);
      box.appendChild(note);
      opts.container.appendChild(box);
      this.setVolume(opts.volume);
      this.setMuted(opts.muted);
      this.showNote(`Connecting to ${this.room}...`);
      this.connect();
    }
    /** Shows a message over the video, or the video when `text` is empty. */
    showNote(text) {
      this.note.textContent = text || "";
      this.note.style.display = text ? "flex" : "none";
    }
    /** Joins the room and plays whatever is shared in it, now or later. */
    async connect() {
      if (this.destroyed) return;
      this.leave();
      const run = this.run = { consumers: {}, busy: {}, closed: {} };
      const stale = () => this.destroyed || this.run !== run;
      try {
        await Promise.all([
          loadMediaScript(`${this.origin}/js/mediasoup-client.min.js`),
          loadMediaScript(`${this.origin}/socket.io/socket.io.js`)
        ]);
        if (stale()) return;
        if (!window.io || !window.mediasoupClient) throw new Error("the site's player did not load");
        const socket = run.socket = window.io(this.origin, { reconnection: false });
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("no answer from the server")), 15e3);
          socket.on("message", (m) => {
            if (m && m.type === "welcome") {
              clearTimeout(timer);
              resolve();
            }
          });
          ["connect_error", "error"].forEach(
            (name) => socket.on(name, (e) => {
              clearTimeout(timer);
              reject(e instanceof Error ? e : new Error(String(e)));
            })
          );
        });
        if (stale()) return;
        socket.on("disconnect", () => this.retry(run, "the connection dropped"));
        const request = (type, data) => new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`${type} got no answer`)), 15e3);
          socket.emit(type, data, (err, answer) => {
            clearTimeout(timer);
            err ? reject(err instanceof Error ? err : new Error(String(err))) : resolve(answer);
          });
        });
        await request("connectRoom", { room: this.room });
        const device = new window.mediasoupClient.Device();
        await device.load({ routerRtpCapabilities: await request("getRouterRtpCapabilities", {}) });
        const transport = run.transport = device.createRecvTransport(
          await request("createConsumerTransport", {})
        );
        if (stale()) return this.leave(run);
        transport.on("connect", ({ dtlsParameters }, done, fail) => {
          request("connectConsumerTransport", { dtlsParameters }).then(done, fail);
        });
        transport.on("connectionstatechange", (state) => {
          if (state === "failed" || state === "disconnected") {
            this.retry(run, `the stream's connection ${state}`);
          }
        });
        const consume = async (kind) => {
          if (stale() || run.busy[kind] || run.consumers[kind]) return;
          run.busy[kind] = true;
          run.closed[kind] = false;
          let consumer = null;
          const drop = () => {
            try {
              if (consumer) consumer.close();
            } catch (e) {
            }
            if (consumer && run.consumers[kind] === consumer) {
              delete run.consumers[kind];
              this.showTracks(run);
            }
          };
          try {
            const data = await request("consume", {
              rtpCapabilities: device.rtpCapabilities,
              kind
            }).catch((e) => {
              const msg = String(e && e.message || e);
              if (ROOM_GONE.test(msg)) this.retry(run, msg);
              return null;
            });
            if (stale() || !data || !data.producerId) return;
            consumer = await transport.consume({
              id: data.id,
              producerId: data.producerId,
              kind: data.kind,
              rtpParameters: data.rtpParameters
            });
            if (stale() || run.closed[kind]) {
              drop();
              return;
            }
            run.consumers[kind] = consumer;
            console.log(`[Screen share] ${this.room}: ${kind} started`);
            this.showTracks(run);
            if (kind === "video") await request("resume", { kind });
          } catch (e) {
            drop();
            console.log(
              `[Screen share] ${this.room}: could not take the ${kind}:`,
              e && e.message || e
            );
          } finally {
            run.busy[kind] = false;
          }
        };
        socket.on("newProducer", (m) => {
          if (m && m.kind) {
            clearTimeout(run.rejoin);
            consume(m.kind);
          }
        });
        socket.on("producerClosed", (m) => {
          const kind = m && m.kind;
          if (kind && run.busy[kind]) run.closed[kind] = true;
          if (!kind || !run.consumers[kind]) return;
          try {
            run.consumers[kind].close();
          } catch (e) {
          }
          delete run.consumers[kind];
          console.log(`[Screen share] ${this.room}: ${kind} stopped`);
          this.showTracks(run);
          clearTimeout(run.rejoin);
          if (!Object.keys(run.consumers).length) {
            run.rejoin = setTimeout(() => {
              if (!stale() && !Object.keys(run.consumers).length) {
                this.retry(run, "room does not exist (the sharing stopped)");
              }
            }, SDQ_REJOIN_MS);
          }
        });
        this.ready = true;
        this.saidWaiting = false;
        this.showTracks(run);
        await consume("video");
        await consume("audio");
        if (stale()) return;
        run.poll = setInterval(() => {
          consume("video");
          consume("audio");
        }, 1e4);
      } catch (e) {
        const err = e;
        this.retry(run, err && err.message || String(e));
      }
    }
    /** Plays the tracks this run has, or says the room is waiting when it has no picture. */
    showTracks(run) {
      if (this.destroyed || this.run !== run) return;
      const tracks = Object.values(run.consumers).map((c) => c.track).filter((t) => Boolean(t));
      this.el.srcObject = tracks.length ? new MediaStream(tracks) : null;
      this.showNote(run.consumers.video ? "" : `Waiting for ${this.room} to start sharing...`);
      if (tracks.length && !this.wantPaused) this.tryPlay();
    }
    /** Leaves the room and joins again in a few seconds. */
    retry(run, why) {
      if (this.destroyed || this.run !== run) return;
      const waiting = ROOM_GONE.test(String(why));
      if (!waiting || !this.saidWaiting) {
        console.log(
          `[Screen share] ${this.room}: ${waiting ? "nobody is sharing yet, checking every 5s" : why + ", joining again in 5s"}`
        );
      }
      this.saidWaiting = waiting;
      this.leave();
      this.showNote(waiting ? `Waiting for ${this.room} to start sharing...` : `Connecting to ${this.room}...`);
      this.retryTimer = setTimeout(() => this.connect(), 5e3);
    }
    /** Closes this run's (or the current run's) connection. */
    leave(run = this.run) {
      if (!run) return;
      if (this.run === run) {
        clearTimeout(this.retryTimer);
        this.run = null;
        this.el.srcObject = null;
      }
      clearInterval(run.poll);
      clearTimeout(run.rejoin);
      Object.values(run.consumers).forEach((c) => {
        try {
          c.close();
        } catch (e) {
        }
      });
      run.consumers = {};
      try {
        if (run.transport) run.transport.close();
      } catch (e) {
      }
      try {
        if (run.socket) run.socket.close();
      } catch (e) {
      }
    }
    /** Plays, muted if the browser won't start it with sound (see VideoElementSource.tryPlay). */
    tryPlay() {
      const p = this.el.play();
      if (p && p.catch) {
        p.catch((err) => {
          if (this.destroyed || !err || err.name !== "NotAllowedError" || this.el.muted) return;
          this.el.muted = true;
          this.el.play().catch(() => {
          });
          this.autoMuted = true;
          if (!this.unmuteOnClick) {
            this.unmuteOnClick = () => {
              if (this.autoMuted && !this.destroyed) {
                this.autoMuted = false;
                this.el.muted = !!this.wantMuted;
              }
            };
            document.addEventListener("pointerdown", this.unmuteOnClick, true);
            document.addEventListener("click", this.unmuteOnClick, true);
          }
          this.opts.requestClick();
        });
      }
    }
    play() {
      this.wantPaused = false;
      if (this.el.srcObject) this.tryPlay();
    }
    pause() {
      this.wantPaused = true;
      this.el.pause();
    }
    seek() {
    }
    time() {
      return (performance.now() - this.startedAt) / 1e3;
    }
    state() {
      return this.wantPaused ? MEDIA_STATE.PAUSED : this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING;
    }
    setVolume(v) {
      this.el.volume = Math.max(0, Math.min(1, Number(v) / 100));
    }
    setMuted(m) {
      this.wantMuted = !!m;
      if (!this.autoMuted) this.el.muted = !!m;
    }
    destroy() {
      this.destroyed = true;
      if (this.unmuteOnClick) {
        document.removeEventListener("pointerdown", this.unmuteOnClick, true);
        document.removeEventListener("click", this.unmuteOnClick, true);
      }
      clearTimeout(this.retryTimer);
      this.leave();
      this.box.remove();
    }
  };

  // src/media-players/twitch-helpers.ts
  var twitchEmbed = {
    player: null,
    div: null,
    ready: false,
    owner: null,
    key: "",
    loaded: ""
  };
  function twitchParents() {
    const hosts = [location.hostname];
    const add = (url) => {
      try {
        const h = new URL(url).hostname;
        if (h && !hosts.includes(h)) hosts.push(h);
      } catch (e) {
      }
    };
    if (location.ancestorOrigins) Array.from(location.ancestorOrigins).forEach(add);
    else if (window.top !== window && document.referrer) add(document.referrer);
    return hosts;
  }
  function twitchVisibility() {
    const frame = twitchEmbed.div && twitchEmbed.div.querySelector("iframe");
    const parts = [
      `page ${document.visibilityState}`,
      `focus ${document.hasFocus()}`,
      `dpr ${window.devicePixelRatio}`
    ];
    const stage = document.getElementById("stage");
    if (stage) parts.push(`stage transform ${getComputedStyle(stage).transform}`);
    if (frame) {
      const r = frame.getBoundingClientRect();
      parts.push(`embed ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`);
      for (let el = frame; el && el !== document.documentElement; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility !== "visible" || Number(s.opacity) < 1 || s.transform !== "none") {
          parts.push(
            `hidden by ${el.id || el.tagName} (display ${s.display}, visibility ${s.visibility}, opacity ${s.opacity}, transform ${s.transform})`
          );
        }
      }
      const covers = /* @__PURE__ */ new Set();
      [
        [r.left + 1, r.top + 1],
        [r.right - 2, r.top + 1],
        [r.left + 1, r.bottom - 2],
        [r.right - 2, r.bottom - 2],
        [r.left + r.width / 2, r.top + r.height / 2]
      ].forEach(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        if (top && top !== frame) covers.add(top.id || top.tagName.toLowerCase());
      });
      if (covers.size) parts.push(`covered by ${Array.from(covers).join(", ")}`);
    }
    return parts.join(", ");
  }
  function logTwitchSeen() {
    const frame = twitchEmbed.div && twitchEmbed.div.querySelector("iframe");
    if (!frame || typeof IntersectionObserver !== "function") return;
    try {
      const io = new IntersectionObserver(
        (entries) => {
          const e = entries[entries.length - 1];
          console.log(
            `[Twitch] the browser says the embed is ${e.isVisible === void 0 ? "of unknown visibility" : e.isVisible ? "visible" : "not visible"} (${Math.round(e.intersectionRatio * 100)}% in view)`
          );
          io.disconnect();
        },
        { trackVisibility: true, delay: 100 }
      );
      io.observe(frame);
    } catch (e) {
      console.log("[Twitch] could not ask the browser about visibility:", e.message);
    }
  }
  function twitchHost(fallback) {
    return document.getElementById("stage-flat") || fallback;
  }
  function twitchTime(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    return `${Math.floor(s / 3600)}h${Math.floor(s % 3600 / 60)}m${s % 60}s`;
  }

  // src/media-players/twitch-clip-source.ts
  var TwitchClipSource = class extends BaseMediaSource {
    constructor(opts, media) {
      super(opts);
      this.live = true;
      this.clip = media.clip;
      this.muted = !!opts.muted;
      this.startedAt = performance.now();
      this.load();
    }
    load() {
      if (this.frame) this.frame.remove();
      const f = this.frame = document.createElement("iframe");
      f.src = `https://clips.twitch.tv/embed?clip=${encodeURIComponent(this.clip)}&${twitchParents().map((h) => `parent=${encodeURIComponent(h)}`).join("&")}&autoplay=true&muted=${this.muted}`;
      f.allow = "autoplay; fullscreen";
      Object.assign(f.style, {
        width: "100%",
        height: "100%",
        border: "0",
        display: "block",
        background: "#000",
        pointerEvents: "auto"
      });
      twitchHost(this.opts.container).appendChild(f);
      this.ready = true;
    }
    play() {
      this.wantPaused = false;
    }
    pause() {
      this.wantPaused = true;
    }
    seek() {
    }
    time() {
      return (performance.now() - this.startedAt) / 1e3;
    }
    state() {
      return MEDIA_STATE.PLAYING;
    }
    setVolume() {
    }
    setMuted(m) {
      if (!!m === this.muted) return;
      this.muted = !!m;
      if (!this.toldMute) {
        this.toldMute = true;
        this.opts.onError("Twitch clips can't be muted or turned down here.", true);
      }
    }
    destroy() {
      this.destroyed = true;
      if (this.frame) this.frame.remove();
    }
  };

  // src/media-players/twitch-source.ts
  var TwitchSource = class extends BaseMediaSource {
    constructor(opts, media) {
      super(opts);
      this.media = media;
      this.live = !!media.channel;
      this.channel = media.channel || "";
      this.video = media.video ? "v" + String(media.video).replace(/^v/, "") : "";
      this.key = this.live ? "c:" + this.channel : "v:" + this.video;
      this.muted = !!opts.muted;
      this.volume = opts.volume;
      this.playing = false;
      this.pendingSeek = this.live ? 0 : Math.max(0, opts.start || 0);
      this.setPos(this.pendingSeek);
      loadMediaScript("twitch").then(() => {
        if (this.destroyed) return;
        if (!window.Twitch || !Twitch.Player) throw new Error("Could not load the Twitch player.");
        this.attach();
      }).catch((err) => {
        if (!this.destroyed) opts.onError(err.message);
      });
    }
    /** True while this source is the one using the shared embed. */
    mine() {
      return !this.destroyed && twitchEmbed.owner === this;
    }
    get p() {
      return twitchEmbed.player;
    }
    /** Builds the shared embed, or points it at this source's channel or video. */
    attach() {
      const e = twitchEmbed;
      e.owner = this;
      if (!e.div) {
        e.div = document.createElement("div");
        e.div.id = "twitch-embed";
        Object.assign(e.div.style, { width: "100%", height: "100%", background: "#000", pointerEvents: "auto" });
      }
      const host = twitchHost(this.opts.container);
      if (e.div.parentNode !== host) host.appendChild(e.div);
      e.div.style.display = "";
      if (!e.player) {
        const o = {
          // Muted: Twitch refuses to autoplay with sound until it has seen the embed on screen,
          // which in a world's browser is never in time for the first load. The sound is turned on
          // once it plays (applyAudio).
          width: "100%",
          height: "100%",
          autoplay: true,
          muted: true,
          parent: twitchParents()
        };
        if (this.live) o.channel = this.channel;
        else o.video = this.video;
        if (this.pendingSeek > 0) o.time = twitchTime(this.pendingSeek);
        e.key = e.loaded = this.key;
        e.player = new Twitch.Player(e.div.id, o);
        this.listen(e.player);
        this.ensurePlaying(6e3);
        return;
      }
      e.key = this.key;
      if (!e.ready) {
        if (!this.wantPaused) this.ensurePlaying(6e3);
        return;
      }
      if (e.loaded !== this.key) this.repoint();
      else if (!this.live) {
        this.seekOnPlay = true;
        try {
          e.player.seek(this.pendingSeek);
        } catch (err) {
        }
      }
      this.ready = true;
      this.applyAudio();
      if (this.wantPaused) {
        try {
          e.player.pause();
        } catch (err) {
        }
        return;
      }
      try {
        e.player.play();
      } catch (err) {
      }
      this.ensurePlaying();
    }
    /** Points the embed at this source's channel or video, and notes that it was. */
    repoint() {
      const e = twitchEmbed;
      try {
        this.live ? e.player.setChannel(this.channel) : e.player.setVideo(this.video);
      } catch (err) {
        console.log("[Twitch] re-point failed", err);
      }
      e.loaded = this.key;
    }
    /** The embed's events, added once for the life of the page and passed to whichever source owns it. */
    listen(p) {
      const T = Twitch.Player;
      const owner = () => twitchEmbed.owner && twitchEmbed.owner.mine() ? twitchEmbed.owner : null;
      p.addEventListener(T.READY, () => {
        twitchEmbed.ready = true;
        const s = owner();
        if (s) s.onReady();
      });
      p.addEventListener(T.PLAYING, () => {
        const s = owner();
        if (s) s.onPlaying();
      });
      p.addEventListener(T.PAUSE, () => {
        const s = owner();
        if (s) s.setPlaying(false);
      });
      if (T.ENDED) {
        p.addEventListener(T.ENDED, () => {
          const s = owner();
          if (s) {
            s.setPlaying(false);
            s.ended = true;
          }
        });
      }
      if (T.OFFLINE) {
        p.addEventListener(T.OFFLINE, () => {
          const s = owner();
          if (s && s.live) {
            s.offline = true;
            s.opts.onError(`${s.channel} isn't live on Twitch right now.`, true);
          }
        });
      }
      if (T.ONLINE) {
        p.addEventListener(T.ONLINE, () => {
          const s = owner();
          if (s) s.offline = false;
        });
      }
    }
    onReady() {
      if (twitchEmbed.loaded !== this.key) this.repoint();
      this.ready = true;
      this.applyAudio();
      if (this.wantPaused) {
        try {
          this.p.pause();
        } catch (e) {
        }
        return;
      }
      try {
        this.p.play();
      } catch (e) {
      }
    }
    onPlaying() {
      this.setPlaying(true);
      this.applyAudio();
      this.ended = false;
      this.offline = false;
      if (!this.live) {
        try {
          this.reportDuration(this.p.getDuration());
        } catch (e) {
        }
        if (this.pendingSeek > 0 || this.seekOnPlay) {
          const t = this.pendingSeek;
          this.pendingSeek = 0;
          this.seekOnPlay = false;
          try {
            if (Math.abs(this.p.getCurrentTime() - t) > 2) this.p.seek(t);
          } catch (e) {
          }
          this.setPos(t);
        }
      }
      if (this.wantPaused) {
        try {
          this.p.pause();
        } catch (e) {
        }
      }
    }
    // getCurrentTime() reports ~0 for VODs in some embed builds even while playing, so the position
    // is also counted here.
    setPos(t) {
      this.posBase = Math.max(0, t || 0);
      this.posAt = performance.now();
    }
    setPlaying(on) {
      if (on === this.playing) return;
      if (!on) this.posBase = this.localTime();
      this.posAt = performance.now();
      this.playing = on;
    }
    localTime() {
      return this.posBase + (this.playing ? (performance.now() - this.posAt) / 1e3 : 0);
    }
    /** The volume, and sound on or off; it stays off until the stream plays (see attach). */
    applyAudio() {
      if (!this.p) return;
      try {
        this.p.setVolume(Math.max(0, Math.min(1, Number(this.volume) / 100)));
        this.p.setMuted(this.muted || !this.playing);
      } catch (e) {
      }
    }
    /**
     * Reloads the embed's iframe pointed at this source, playing from `startAt`. Unlike a new
     * Twitch.Player it adds no listener, and it's the one thing that wakes an Idle embed.
     */
    reloadIframe(startAt) {
      const frame = twitchEmbed.div && twitchEmbed.div.querySelector("iframe");
      if (!frame || !frame.src) return false;
      let url;
      try {
        url = new URL(frame.src);
      } catch (e) {
        return false;
      }
      if (this.live) {
        url.searchParams.set("channel", this.channel);
        url.searchParams.delete("video");
        url.searchParams.delete("time");
      } else {
        url.searchParams.set("video", this.video);
        url.searchParams.delete("channel");
        if (startAt > 0) url.searchParams.set("time", twitchTime(startAt));
        else url.searchParams.delete("time");
        this.pendingSeek = startAt;
      }
      url.searchParams.set("autoplay", "true");
      url.searchParams.set("muted", "true");
      url.searchParams.delete("parent");
      twitchParents().forEach((h) => url.searchParams.append("parent", h));
      this.setPlaying(false);
      frame.src = url.toString();
      twitchEmbed.loaded = this.key;
      return true;
    }
    /**
     * Makes sure the stream starts, and with sound unless muted is wanted. Each step waits, then
     * checks: play() is given ~1.5s (a newly built embed longer), then the iframe is reloaded; if
     * that didn't work either, the screen is clicked (twice at most).
     */
    ensurePlaying(ms = 1500) {
      if (this.kick) return;
      this.step = 0;
      this.check(ms);
    }
    check(ms) {
      this.kick = setTimeout(() => {
        this.kick = null;
        if (!this.mine() || this.wantPaused || !this.p || this.offline || this.ended) return;
        const step = this.step++;
        if (step > 8) return;
        let paused = true;
        let muted = false;
        try {
          paused = this.p.isPaused();
          muted = this.p.getMuted();
        } catch (e) {
        }
        if (this.playing && !paused) {
          this.pendingSeek = 0;
          if (this.muted || !muted) return;
          console.log("[Twitch] playing muted, unmuting");
          try {
            this.p.setMuted(false);
          } catch (e) {
          }
          this.unmuted = (this.unmuted || 0) + 1;
          if (this.unmuted <= 3) this.check(2500);
          return;
        }
        if (!this.reloaded) {
          this.reloaded = true;
          console.log("[Twitch] not playing yet, reloading the embed. " + twitchVisibility());
          logTwitchSeen();
          if (this.reloadIframe(this.live ? 0 : this.pendingSeek || this.time())) {
            this.check(1e4);
            return;
          }
        }
        if ((this.clicks || 0) < 2) {
          this.clicks = (this.clicks || 0) + 1;
          console.log("[Twitch] still not playing, clicking the screen");
          try {
            this.p.play();
          } catch (e) {
          }
          this.opts.requestClick();
          this.check(3e3);
        }
      }, ms);
    }
    play() {
      this.wantPaused = false;
      if (!this.mine() || !this.p) return;
      if (this.playing) return;
      try {
        this.p.play();
      } catch (e) {
      }
      this.reloaded = false;
      this.ensurePlaying();
    }
    pause() {
      this.wantPaused = true;
      clearTimeout(this.kick || void 0);
      this.kick = null;
      if (this.mine() && this.p) {
        try {
          this.p.pause();
        } catch (e) {
        }
      }
    }
    seek(t) {
      if (this.live) return;
      t = Math.max(0, t);
      this.setPos(t);
      this.pendingSeek = t;
      if (!this.ready || !this.mine()) return;
      try {
        this.p.seek(t);
      } catch (e) {
      }
      if (!this.wantPaused) this.ensurePlaying();
    }
    time() {
      if (this.pendingSeek > 0 && !this.playing) return this.pendingSeek;
      let real = 0;
      try {
        if (this.ready && this.mine()) real = this.p.getCurrentTime() || 0;
      } catch (e) {
      }
      if (real > 1) {
        this.posBase = real;
        this.posAt = performance.now();
        return real;
      }
      return this.localTime();
    }
    state() {
      if (!this.ready || !this.mine()) return MEDIA_STATE.UNSTARTED;
      try {
        if (this.ended || this.p.getEnded && this.p.getEnded()) return MEDIA_STATE.ENDED;
        if (this.playing) return MEDIA_STATE.PLAYING;
        if (!this.wantPaused && this.kick) return MEDIA_STATE.BUFFERING;
        return this.p.isPaused() ? MEDIA_STATE.PAUSED : MEDIA_STATE.PLAYING;
      } catch (e) {
        return MEDIA_STATE.UNSTARTED;
      }
    }
    setVolume(v) {
      this.volume = v;
      if (this.mine() && this.p) {
        try {
          this.p.setVolume(Math.max(0, Math.min(1, Number(v) / 100)));
        } catch (e) {
        }
      }
    }
    setMuted(m) {
      this.muted = !!m;
      if (this.mine() && this.p) {
        try {
          this.p.setMuted(this.muted || !this.playing);
        } catch (e) {
        }
      }
    }
    destroy() {
      const owned = this.mine();
      this.destroyed = true;
      clearTimeout(this.kick || void 0);
      this.kick = null;
      if (!owned) return;
      twitchEmbed.owner = null;
      try {
        this.p.pause();
      } catch (e) {
      }
      if (twitchEmbed.div) twitchEmbed.div.style.display = "none";
    }
  };

  // src/media-players/vdo-ninja-source.ts
  var VdoNinjaSource = class _VdoNinjaSource extends BaseMediaSource {
    constructor(opts) {
      super(opts);
      this.live = true;
      this.muted = !!opts.muted;
      this.volume = opts.volume;
      this.startedAt = performance.now();
      const f = this.frame = document.createElement("iframe");
      f.src = _VdoNinjaSource.embedLink(opts.link);
      f.allow = "autoplay";
      f.allowFullscreen = false;
      Object.assign(f.style, { width: "100%", height: "100%", border: "0" });
      f.addEventListener("load", () => {
        this.ready = true;
        this.sendSettings();
        this.kick = setTimeout(() => {
          if (!this.destroyed) opts.requestClick();
        }, 4e3);
      });
      opts.container.appendChild(f);
    }
    /**
     * Adds nocontrols and cleanoutput to a VDO.Ninja link, unless it already has them.
     * cleanoutput also turns off VDO.Ninja's right-click menu, which the click that unlocks
     * the sound opened on Quest (it arrives there as a long press).
     */
    static embedLink(link) {
      link = String(link);
      const hash = link.indexOf("#");
      let base = hash < 0 ? link : link.slice(0, hash);
      const tail = hash < 0 ? "" : link.slice(hash);
      const has = (...names) => names.some((n) => new RegExp(`[?&]${n}(=|&|$)`).test(base));
      const add = (name) => {
        base += (base.includes("?") ? "&" : "?") + name;
      };
      if (!has("nocontrols")) add("nocontrols");
      if (!has("cleanoutput", "clean", "cleanish")) add("cleanoutput");
      return base + tail;
    }
    /**
     * Dispatches a message to the VDO.Ninja iframe window via postMessage.
     */
    post(msg) {
      try {
        this.frame.contentWindow.postMessage(msg, "*");
      } catch (e) {
      }
    }
    sendSettings() {
      this.post({ volume: Math.max(0, Math.min(1, Number(this.volume) / 100)) });
      this.post({ mute: this.muted });
    }
    play() {
      this.wantPaused = false;
    }
    pause() {
      this.wantPaused = true;
    }
    seek() {
    }
    time() {
      return (performance.now() - this.startedAt) / 1e3;
    }
    state() {
      return this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING;
    }
    setVolume(v) {
      this.volume = v;
      if (this.ready) this.post({ volume: Math.max(0, Math.min(1, Number(v) / 100)) });
    }
    setMuted(m) {
      this.muted = !!m;
      if (this.ready) this.post({ mute: this.muted });
    }
    destroy() {
      this.destroyed = true;
      clearTimeout(this.kick);
      this.frame.remove();
    }
  };

  // src/media-players/beatsaver.ts
  var MAX_ZIP_BYTES = 80 * 1024 * 1024;
  function zipEntries(zip) {
    const v = new DataView(zip);
    const bad = new Error("Not a .zip file.");
    let end = zip.byteLength - 22;
    while (end >= 0 && v.getUint32(end, true) !== 101010256) end--;
    if (end < 0) throw bad;
    const list = [];
    let p = v.getUint32(end + 16, true);
    for (let n = v.getUint16(end + 10, true); n > 0; n--) {
      if (v.getUint32(p, true) !== 33639248) throw bad;
      const nameLength = v.getUint16(p + 28, true);
      list.push({
        name: new TextDecoder().decode(new Uint8Array(zip, p + 46, nameLength)),
        method: v.getUint16(p + 10, true),
        size: v.getUint32(p + 20, true),
        at: v.getUint32(p + 42, true)
      });
      p += 46 + nameLength + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return list;
  }
  function unzip(zip, entry) {
    const v = new DataView(zip);
    const from = entry.at + 30 + v.getUint16(entry.at + 26, true) + v.getUint16(entry.at + 28, true);
    const data = zip.slice(from, from + entry.size);
    if (entry.method === 0) return Promise.resolve(data);
    if (entry.method !== 8) return Promise.reject(new Error(`Unknown .zip method ${entry.method}.`));
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
  }
  async function beatSaverSong(url, signal) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length")) > MAX_ZIP_BYTES) throw new Error("The map is too big.");
    const zip = await res.arrayBuffer();
    const files = zipEntries(zip);
    const named = (name) => files.find((f) => f.name.toLowerCase() === name.toLowerCase());
    let song;
    const info = named("info.dat");
    if (info) {
      try {
        const text = new TextDecoder().decode(await unzip(zip, info)).replace(/^\uFEFF/, "");
        const map = JSON.parse(text);
        song = named(String(map._songFilename || map.audio && map.audio.songFilename || ""));
      } catch (e) {
        console.warn("[MediaSwitch] Couldn't read the map's Info.dat:", e);
      }
    }
    song = song || files.filter((f) => /\.(egg|ogg|wav)$/i.test(f.name)).sort((a, b) => b.size - a.size)[0];
    if (!song) throw new Error("No song in the map.");
    return new Blob([await unzip(zip, song)], { type: /\.wav$/i.test(song.name) ? "audio/wav" : "audio/ogg" });
  }
  function makeSongCard(opts) {
    const card = document.createElement("div");
    Object.assign(card.style, {
      position: "absolute",
      inset: "0",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      // Lyrics take the bottom half (see src/player/lyrics.ts).
      justifyContent: "flex-start",
      paddingTop: "5vh",
      boxSizing: "border-box",
      textAlign: "center",
      color: "#fff",
      background: "radial-gradient(circle at 50% 30%, #3a1466 0%, #160a2e 55%, #000 100%)"
    });
    if (/^https:\/\//.test(opts.thumbnail || "")) {
      const img = document.createElement("img");
      img.src = opts.thumbnail;
      Object.assign(img.style, { height: "34vh", borderRadius: "2vh", objectFit: "contain" });
      img.onerror = () => img.remove();
      card.appendChild(img);
    }
    const title = document.createElement("div");
    title.textContent = opts.title || "Song";
    Object.assign(title.style, {
      font: "bold 5vh sans-serif",
      marginTop: "2vh",
      maxWidth: "90vw",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    card.appendChild(title);
    opts.container.appendChild(card);
    return card;
  }

  // src/media-players/radio-card.ts
  var RadioCard = class {
    constructor(opts, media, el) {
      const sites = {
        shoutcast: "Shoutcast",
        radiobrowser: "Radio Browser",
        somafm: "SomaFM",
        internetradio: "internet-radio.com",
        rcast: "rcast.net",
        rmc: "Radio Monte Carlo",
        ondacast: "OndaCast"
      };
      let site = media.site && sites[media.site] || "";
      if (!site) {
        try {
          site = new URL(opts.link).hostname.replace(/^www\./, "");
        } catch (e) {
        }
      }
      if (/^spoonradio[a-z]*\.ice\.infomaniak\.ch$/i.test(site)) site = "Spoon Radio";
      const name = String(opts.title || "").replace(/\s*\(radio\)\s*$/i, "").trim() || (window.MediaSources ? MediaSources.nameFromLink(opts.link) : "") || "Radio station";
      if (!document.getElementById("fvp-radio-style")) {
        const style = document.createElement("style");
        style.id = "fvp-radio-style";
        style.textContent = "@keyframes fvpRadioBar{0%,100%{transform:scaleY(0.25)}50%{transform:scaleY(1)}}.fvp-radio-bars span{display:inline-block;width:2.2vw;height:9vw;margin:0 0.6vw;border-radius:1vw;background:#4fc3f7;transform-origin:50% 100%;transform:scaleY(0.25)}.fvp-radio-bars.on span{animation:fvpRadioBar 1s ease-in-out infinite}";
        document.head.appendChild(style);
      }
      const card = this.el = document.createElement("div");
      Object.assign(card.style, {
        position: "absolute",
        inset: "0",
        zIndex: "1",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "0 8%",
        boxSizing: "border-box",
        color: "#fff",
        font: "3vw sans-serif",
        background: "radial-gradient(circle at 50% 40%, #1a237e 0%, #0d1033 55%, #000 100%)"
      });
      if (/^https:\/\//.test(opts.thumbnail || "")) {
        const img = document.createElement("img");
        img.src = opts.thumbnail;
        img.referrerPolicy = "no-referrer";
        Object.assign(img.style, {
          maxWidth: "18vw",
          maxHeight: "18vw",
          borderRadius: "2vw",
          marginBottom: "3vw",
          objectFit: "contain"
        });
        img.onerror = () => img.remove();
        card.appendChild(img);
      }
      const bars = this.bars = document.createElement("div");
      bars.className = "fvp-radio-bars";
      bars.style.marginBottom = "3vw";
      for (let i = 0; i < 5; i++) {
        const b = document.createElement("span");
        b.style.animationDelay = `${i * 0.17 % 0.8}s`;
        bars.appendChild(b);
      }
      card.appendChild(bars);
      const title = document.createElement("div");
      title.textContent = name;
      Object.assign(title.style, {
        font: "bold 5.5vw sans-serif",
        lineHeight: "1.15",
        maxHeight: "13vw",
        overflow: "hidden",
        wordBreak: "break-word"
      });
      card.appendChild(title);
      const song = this.song = document.createElement("div");
      Object.assign(song.style, {
        marginTop: "2vw",
        font: "3.6vw sans-serif",
        color: "#fff59d",
        lineHeight: "1.2",
        maxHeight: "9vw",
        overflow: "hidden",
        wordBreak: "break-word",
        display: "none"
      });
      card.appendChild(song);
      const sub = this.sub = document.createElement("div");
      Object.assign(sub.style, { marginTop: "2vw", color: "#b3e5fc" });
      card.appendChild(sub);
      this.site = site;
      opts.container.appendChild(card);
      const update = () => this.show(!el.paused && el.readyState >= 3, el.paused && el.readyState >= 2);
      ["playing", "pause", "waiting", "stalled", "canplay", "loadstart", "emptied"].forEach(
        (n) => el.addEventListener(n, update)
      );
      el.addEventListener("error", () => this.show(false, false, true));
      this.show(false, false);
    }
    show(playing, paused, failed) {
      this.bars.classList.toggle("on", playing);
      const state = failed ? "Couldn't play this station" : playing ? "Live radio" : paused ? "Paused" : "Tuning in...";
      this.sub.textContent = this.site ? `${state}  ·  ${this.site}` : state;
    }
    /** Shows the song the station says it's playing ('' hides it). */
    setSong(text) {
      text = String(text || "").trim();
      this.song.textContent = text ? `♪ ${text}` : "";
      this.song.style.display = text ? "block" : "none";
    }
    destroy() {
      this.el.remove();
    }
  };

  // src/media-players/monochrome-session.ts
  var TURNSTILE_SITE_KEY = "0x4AAAAAAGmew3RJQYpSCpQZ";
  var SESSION_ENDPOINT = "https://apiv2.monochrome.st/session";
  var STORAGE_KEY = "playback-session";
  var RENEW_MARGIN_SECS = 30 * 60;
  var SOLVE_TIMEOUT_MS = 45e3;
  var RETRY_AFTER_FAILURE_MS = 3e4;
  var PROTECTED_HOSTS = ["apiv2", "apiv2n2", "search-api", "tracks", "senl"].map((h) => h + ".monochrome.st");
  var TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  var pending = null;
  var lastFailure = 0;
  var nowSecs = () => Math.floor(Date.now() / 1e3);
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return v && typeof v.session === "string" && typeof v.expires === "number" ? v : null;
    } catch (_e) {
      return null;
    }
  }
  function save(s) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (_e) {
    }
  }
  function clearPlaybackSession() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_e) {
    }
  }
  function needsFramedChallenge() {
    return !/^https?:$/.test(location.protocol) || location.hostname === "tauri.localhost";
  }
  function loadTurnstile() {
    const win = window;
    if (win.turnstile) return Promise.resolve(win.turnstile);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = TURNSTILE_SRC;
      script.async = true;
      script.onload = () => win.turnstile ? resolve(win.turnstile) : reject(new Error("Turnstile unavailable"));
      script.onerror = () => reject(new Error("Turnstile failed to load"));
      document.head.appendChild(script);
    });
  }
  function solveDirect() {
    return loadTurnstile().then((turnstile) => new Promise((resolve, reject) => {
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483647";
      document.body.appendChild(box);
      let widgetId = "";
      const done = () => {
        clearTimeout(timer);
        try {
          if (widgetId) turnstile.remove(widgetId);
        } catch (_e) {
        }
        box.remove();
      };
      const timer = setTimeout(() => {
        done();
        reject(new Error("Timed out waiting for the Monochrome check"));
      }, SOLVE_TIMEOUT_MS);
      widgetId = turnstile.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: "interaction-only",
        callback: (token) => {
          done();
          resolve(token);
        },
        "error-callback": () => {
          done();
          reject(new Error("The Monochrome check failed"));
        }
      });
    }));
  }
  function solveFramed() {
    return new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      frame.src = "https://monochrome.st/challenge";
      frame.style.cssText = "position:fixed;left:50%;top:50%;width:320px;height:120px;border:0;transform:translate(-50%,-50%);z-index:2147483647";
      const finish = () => {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        frame.remove();
      };
      const onMessage = (ev) => {
        const d = ev.data;
        if (ev.source !== frame.contentWindow || !d || d.source !== "monochrome-challenge") return;
        if (d.type === "token" && typeof d.token === "string") {
          finish();
          resolve(d.token);
        }
      };
      const timer = setTimeout(() => {
        finish();
        reject(new Error("Timed out waiting for the Monochrome check"));
      }, SOLVE_TIMEOUT_MS);
      window.addEventListener("message", onMessage);
      document.body.appendChild(frame);
    });
  }
  function trade(token) {
    return fetch(SESSION_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token })
    }).then((res) => {
      if (!res.ok) throw new Error("Monochrome refused the check (" + res.status + ")");
      return res.json();
    }).then((body) => {
      if (!body || typeof body.session !== "string" || typeof body.expires !== "number") {
        throw new Error("Monochrome gave no session");
      }
      save({ session: body.session, expires: body.expires });
      return body.session;
    });
  }
  function ensurePlaybackSession() {
    const current = load();
    if (current && current.expires - nowSecs() > RENEW_MARGIN_SECS) return Promise.resolve(current.session);
    if (pending) return pending;
    if (Date.now() - lastFailure < RETRY_AFTER_FAILURE_MS) {
      return Promise.reject(new Error("Couldn't pass Monochrome's check. Try again in a moment."));
    }
    pending = (needsFramedChallenge() ? solveFramed() : solveDirect()).then(trade).catch((err) => {
      lastFailure = Date.now();
      throw err;
    }).then(
      (session) => {
        pending = null;
        return session;
      },
      (err) => {
        pending = null;
        throw err;
      }
    );
    return pending;
  }
  function withPlaybackSession(url, session) {
    try {
      const u = new URL(url);
      if (PROTECTED_HOSTS.indexOf(u.hostname) < 0) return url;
      u.searchParams.set("s", session);
      return u.toString();
    } catch (_e) {
      return url;
    }
  }

  // src/media-players/video-element-stream.ts
  function checkRating(source, opts, then) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RATING_TIMEOUT_MS);
    const unrated = "Couldn't check this video's rating, so it doesn't play here.";
    fetch(`/api/rating?link=${encodeURIComponent(opts.link)}`, { signal: controller.signal }).then(
      (res) => res.json().catch((e) => {
        if (e && e.name === "AbortError") throw e;
        return {};
      }).then((body) => {
        if (!res.ok || typeof body.mature !== "boolean") throw new Error(body.error || unrated);
        return body.mature;
      })
    ).then((mature) => {
      if (source.destroyed) return;
      if (mature) source.refuseMature(opts);
      else then();
    }).catch((err) => {
      if (!source.destroyed) opts.onError(err && err.name === "AbortError" ? unrated : err.message);
    }).finally(() => clearTimeout(timer));
  }
  function refuseMature(source, opts) {
    if (source.notice) return;
    const d = source.notice = document.createElement("div");
    d.textContent = MediaSources.MATURE_MESSAGE;
    Object.assign(d.style, {
      position: "absolute",
      inset: "0",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
      padding: "0 10%",
      boxSizing: "border-box",
      color: "#ddd",
      background: "#000",
      font: "4vw sans-serif"
    });
    opts.container.appendChild(d);
    opts.onError(MediaSources.MATURE_MESSAGE);
  }
  function loadStream(source, opts, el) {
    const media = MediaSources.detect(opts.link);
    if (media && media.type === "tubi" && typeof opts.deviceStream === "function") {
      Promise.resolve(opts.deviceStream(opts.link)).catch(() => null).then((found) => {
        if (source.destroyed) return;
        if (found && found.url && found.mature && !source.matureAllowed(opts)) source.refuseMature(opts);
        else if (found && found.url) source.load(opts, { type: "hls" }, el, found.url);
        else source.loadServerStream(opts, el);
      });
      return;
    }
    source.loadServerStream(opts, el);
  }
  function matureAllowed(source, opts) {
    return !!(opts.allowMature && opts.allowMature());
  }
  function loadServerStream(source, opts, el) {
    const media = MediaSources.detect(opts.link);
    fetch(`/api/stream?link=${encodeURIComponent(opts.link)}`).then(
      (res) => res.json().catch(() => ({})).then((body) => {
        if (!res.ok || !body.url) throw new Error(body.error || "Couldn't find this video's stream.");
        return body;
      })
    ).then((body) => {
      if (source.destroyed) return;
      if (media && (media.type === "tubi" || media.type === "peertube" || media.type === "owncast") && body.mature !== false && !source.matureAllowed(opts)) {
        source.refuseMature(opts);
        return;
      }
      if (body.live) source.live = true;
      if (body.type === "beatsaver") {
        source.loadBeatSaver(opts, el, body.url);
        return;
      }
      if (body.type === "monochrome") {
        loadMonochrome(source, opts, el, body.url);
        return;
      }
      const type = body.type === "mpegts" ? "mpegts" : body.audio || body.type === "file" ? "file" : "hls";
      source.load(opts, { type, live: !!body.live, noReferrer: !!body.noReferrer }, el, body.url);
    }).catch((err) => {
      if (source.destroyed) return;
      if (source.radioCard) source.radioCard.show(false, false, true);
      opts.onError(err.message);
    });
  }
  function loadMonochrome(source, opts, el, url) {
    ensurePlaybackSession().then((session) => {
      if (source.destroyed) return;
      el.src = withPlaybackSession(url, session);
      source.monoState = { url: el.src, base: url, retried: !!(source.monoState && source.monoState.retried) };
    }).catch((err) => {
      if (source.destroyed) return;
      console.warn("[MediaSwitch] Monochrome session failed:", err);
      opts.onError("Couldn't get past Monochrome's check, so this song doesn't play. Monochrome is unreliable and may not be working right now: try another site.");
    });
  }
  function loadBeatSaver(source, opts, el, url) {
    const stop = source.zipFetch = new AbortController();
    beatSaverSong(url, stop.signal).then((song) => {
      if (source.destroyed) return;
      source.songUrl = URL.createObjectURL(song);
      el.src = source.songUrl;
    }).catch((err) => {
      if (source.destroyed) return;
      console.warn("[MediaSwitch] BeatSaver song failed:", err);
      opts.onError("Couldn't load this song from BeatSaver.");
    });
  }

  // src/media-players/no-referrer-loader.ts
  var NoReferrerLoader = class {
    constructor() {
      this.stats = {
        aborted: false,
        loaded: 0,
        retry: 0,
        total: 0,
        chunkCount: 0,
        bwEstimate: 0,
        loading: { start: 0, first: 0, end: 0 },
        parsing: { start: 0, end: 0 },
        buffering: { start: 0, first: 0, end: 0 }
      };
      this.controller = null;
    }
    load(context, config, callbacks) {
      const stats = this.stats;
      stats.loading.start = performance.now();
      const controller = this.controller = new AbortController();
      const headers = {};
      if (context.rangeEnd) headers.Range = `bytes=${context.rangeStart || 0}-${context.rangeEnd - 1}`;
      let settled = false;
      const settle = () => {
        if (settled || stats.aborted) return false;
        settled = true;
        clearTimeout(timer);
        return true;
      };
      const timer = setTimeout(() => {
        if (!settle()) return;
        controller.abort();
        callbacks.onTimeout(stats, context, null);
      }, config && config.timeout || 2e4);
      this.timer = timer;
      fetch(context.url, { referrerPolicy: "no-referrer", credentials: "omit", signal: controller.signal, headers }).then((res) => {
        if (settled || stats.aborted) return null;
        stats.loading.first = Math.max(performance.now(), stats.loading.start);
        if (!res.ok) {
          if (settle()) callbacks.onError({ code: res.status, text: res.statusText }, context, res, stats);
          return null;
        }
        const read = context.responseType === "arraybuffer" ? res.arrayBuffer() : res.text();
        return read.then((data) => {
          if (!settle()) return;
          stats.loading.end = Math.max(performance.now(), stats.loading.first);
          stats.loaded = stats.total = typeof data === "string" ? data.length : data.byteLength;
          callbacks.onSuccess({ url: res.url, data, code: res.status }, stats, context, res);
        });
      }).catch((err) => {
        if (settle()) callbacks.onError({ code: 0, text: err.message }, context, null, stats);
      });
    }
    abort() {
      this.stats.aborted = true;
      clearTimeout(this.timer);
      if (this.controller) this.controller.abort();
    }
    destroy() {
      this.abort();
    }
  };

  // src/media-players/video-element-load.ts
  function load2(source, opts, media, el, url) {
    const hls = media.type === "hls";
    if (media.type === "mpegts") {
      loadMpegTs(source, opts, media, el, url);
    } else if (media.type === "dash") {
      loadDash(source, opts, el, url);
    } else if (!hls) {
      el.src = url;
    } else {
      loadHls(source, opts, media, el, url);
    }
  }
  function loadMpegTs(source, opts, media, el, url) {
    const fail = (message) => {
      if (source.radioCard) source.radioCard.show(false, false, true);
      opts.onError(message);
    };
    loadMediaScript("mpegts").then(() => {
      if (source.destroyed) return;
      if (!window.mpegts || !mpegts.isSupported()) {
        fail("This browser can't play this stream.");
        return;
      }
      const m = source.mpegts = mpegts.createPlayer(
        { type: "mpegts", isLive: !!media.live, url: media.url || url },
        // Live, it starts on the first data rather than waiting to gather some (the stash), so
        // a VRCDN stream starts in a second or two instead of many.
        media.live ? { liveBufferLatencyChasing: true, lazyLoad: false, enableStashBuffer: false } : { lazyLoad: true }
      );
      m.on(
        mpegts.Events.ERROR,
        () => fail("Couldn't play this stream. It may be offline, or the site may not allow it here.")
      );
      m.attachMediaElement(el);
      m.load();
    }).catch((err) => {
      if (!source.destroyed) fail(err.message);
    });
  }
  function loadDash(source, opts, el, url) {
    loadMediaScript("dash").then(() => {
      if (source.destroyed) return;
      if (!window.dashjs || !dashjs.supportsMediaSource()) {
        opts.onError("This browser can't play this stream.");
        return;
      }
      const d = source.dash = dashjs.MediaPlayer().create();
      d.updateSettings({
        debug: { logLevel: dashjs.Debug.LOG_LEVEL_WARNING },
        streaming: { abr: { limitBitrateByPortal: true } }
      });
      d.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
        if (d.isDynamic()) source.live = true;
        source.applyCaptions();
      });
      d.on(dashjs.MediaPlayer.events.TEXT_TRACKS_ADDED, () => source.applyCaptions());
      d.on(dashjs.MediaPlayer.events.ERROR, (e) => {
        if (source.dashFailed) return;
        const code = e && e.error && e.error.code;
        if (code === 33) {
          console.warn("[MediaSwitch] A DASH caption track could not be read.", e.error.message || "");
          return;
        }
        source.dashFailed = true;
        const drm = code !== void 0 && code >= 100 && code < 120 || /key|licen[cs]e|protection|drm/i.test(String(e && e.error && e.error.message || ""));
        opts.onError(
          drm ? "This stream is protected (DRM), so it can't play here." : "Couldn't play this stream. It may be offline, or the site may not allow it here."
        );
      });
      d.initialize(el, url, true);
    }).catch((err) => {
      if (!source.destroyed) opts.onError(err.message);
    });
  }
  function loadHls(source, opts, media, el, url) {
    loadMediaScript("hls").then(() => {
      if (source.destroyed) return;
      if (!window.Hls || !Hls.isSupported()) {
        el.src = url;
        return;
      }
      const config = { liveDurationInfinity: true, capLevelToPlayerSize: true, ignoreDevicePixelRatio: true };
      const h = source.hls = new Hls(media.noReferrer ? __spreadProps(__spreadValues({}, config), { loader: NoReferrerLoader }) : config);
      h.on(Hls.Events.LEVEL_LOADED, (e, data) => {
        if (data.details && data.details.live) source.live = true;
      });
      h.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => source.applyCaptions());
      h.on(Hls.Events.ERROR, (e, data) => {
        if (data.fatal) {
          opts.onError("Couldn't play this stream. It may be offline, or the site may not allow it here.");
        }
      });
      h.loadSource(url);
      h.attachMedia(el);
    }).catch((err) => {
      if (source.destroyed) return;
      if (el.canPlayType("application/vnd.apple.mpegurl")) el.src = url;
      else opts.onError(err.message);
    });
  }

  // src/media-players/video-element-captions.ts
  function applyCaptions(source) {
    if (source.destroyed) return;
    const on = source.captions;
    const english = (list) => list.findIndex((t) => /^en/i.test(String(t && (t.lang || t.language) || "")));
    try {
      if (source.hls && source.hls.subtitleTracks) {
        const list = source.hls.subtitleTracks;
        source.hls.subtitleDisplay = on;
        if (list.length) source.hls.subtitleTrack = on ? Math.max(0, english(list)) : -1;
      }
      if (source.dash) {
        const list = source.dash.getTracksFor("text") || [];
        source.dash.enableText(on && list.length > 0);
        if (on && list.length) source.dash.setTextTrack(Math.max(0, english(list)));
      }
    } catch (e) {
      console.warn("[Media] Could not change captions:", e);
    }
    if (source.dash || source.hls && source.hls.subtitleTracks && source.hls.subtitleTracks.length) {
      if (!on) {
        Array.from(source.el.textTracks || []).forEach((t) => {
          if (t.mode === "showing") t.mode = "hidden";
        });
      }
      return;
    }
    const tracks = Array.from(source.el.textTracks || []).filter(
      (t) => t.kind === "captions" || t.kind === "subtitles"
    );
    const pick = on ? tracks[Math.max(0, english(tracks))] || null : null;
    tracks.forEach((t) => {
      t.mode = t === pick ? "showing" : "disabled";
    });
  }

  // src/media-players/video-element-source.ts
  var VideoElementSource = class extends BaseMediaSource {
    constructor(opts, media) {
      super(opts);
      const hls = media.type === "hls" || !!media.stream && media.type !== "radio" && !SONG_TYPES.includes(media.type);
      if (media.type === "radio") this.live = true;
      if (media.type === "mpegts" && media.live) this.live = true;
      const el = this.el = document.createElement("video");
      el.playsInline = true;
      el.autoplay = true;
      el.crossOrigin = null;
      Object.assign(el.style, { width: "100%", height: "100%", objectFit: "contain", background: "#000" });
      opts.container.appendChild(el);
      this.setVolume(opts.volume);
      this.setMuted(opts.muted);
      if (media.type === "radio") {
        el.style.visibility = "hidden";
        this.radioCard = new RadioCard(opts, media, el);
      }
      if (SONG_TYPES.includes(media.type) || media.archive && /\.(mp3|m4a|ogg)$/i.test(String(media.file || ""))) {
        el.style.visibility = "hidden";
        this.songCard = makeSongCard(opts);
      }
      el.addEventListener("loadedmetadata", () => {
        this.ready = true;
        if (el.duration === Infinity && hls && !this.hls) this.live = true;
        this.reportDuration(el.duration);
        this.applyPendingSeek();
        this.wantPaused ? el.pause() : this.tryPlay();
      });
      el.addEventListener("durationchange", () => {
        this.reportDuration(el.duration);
        this.applyPendingSeek();
      });
      el.addEventListener("progress", () => this.applyPendingSeek());
      el.addEventListener("error", () => {
        const mono = this.monoState;
        if (mono && !mono.retried && el.src === mono.url) {
          mono.retried = true;
          clearPlaybackSession();
          loadMonochrome(this, opts, el, mono.base);
          return;
        }
        opts.onError("Couldn't play this video. The link may be wrong, or the site may not allow it here.");
      });
      if (el.textTracks && el.textTracks.addEventListener) {
        el.textTracks.addEventListener("addtrack", () => this.applyCaptions());
      }
      this.pendingSeek = opts.start > 0 ? opts.start : null;
      if (media.type === "beatsaver" && !this.matureAllowed(opts)) {
        this.checkRating(opts, () => this.loadStream(opts, el));
        return;
      }
      if (media.stream) {
        this.loadStream(opts, el);
        return;
      }
      if (media.type === "file" && media.archive && !(opts.allowMature && opts.allowMature())) {
        this.checkRating(opts, () => this.load(opts, media, el, opts.link));
        return;
      }
      this.load(opts, media, el, opts.link);
    }
    setCaptions(on) {
      super.setCaptions(on);
      this.applyCaptions();
    }
    /**
     * Attempts playback, gracefully falling back to muted autoplay if browser autoplay policy blocks sound.
     */
    tryPlay() {
      const p = this.el.play();
      if (p && p.catch) {
        p.catch((err) => {
          if (err && err.name === "NotAllowedError" && !this.el.muted) {
            this.el.muted = true;
            this.el.play().catch(() => {
            });
            this.autoMuted = true;
            if (!this.unmuteOnClick) {
              this.unmuteOnClick = () => {
                if (this.autoMuted && !this.destroyed) {
                  this.autoMuted = false;
                  this.el.muted = !!this.wantMuted;
                }
              };
              document.addEventListener("pointerdown", this.unmuteOnClick, true);
              document.addEventListener("click", this.unmuteOnClick, true);
            }
            this.opts.requestClick();
          }
        });
      }
    }
    play() {
      this.wantPaused = false;
      if (this.ready) this.tryPlay();
    }
    pause() {
      this.wantPaused = true;
      if (this.ready) this.el.pause();
    }
    seek(t) {
      if (this.live) return;
      this.pendingSeek = Math.max(0, Number(t) || 0);
      if (this.ready) this.applyPendingSeek();
    }
    /** Moves to the waiting seek once the file can go there: within its length, or what has loaded. */
    applyPendingSeek() {
      const el = this.el;
      const t = this.pendingSeek;
      if (!this.ready || this.live || t == null) return;
      if (isFinite(el.duration)) {
        el.currentTime = Math.min(t, el.duration);
        this.pendingSeek = null;
        return;
      }
      const s = el.seekable;
      if (s && s.length && t <= s.end(s.length - 1)) {
        el.currentTime = t;
        this.pendingSeek = null;
      }
    }
    time() {
      return this.ready && this.pendingSeek == null ? this.el.currentTime : this.pendingSeek || 0;
    }
    state() {
      const el = this.el;
      if (!this.ready) return MEDIA_STATE.UNSTARTED;
      if (el.ended) return MEDIA_STATE.ENDED;
      if (el.paused) return MEDIA_STATE.PAUSED;
      return el.readyState < 3 ? MEDIA_STATE.BUFFERING : MEDIA_STATE.PLAYING;
    }
    setRate(r) {
      if (!this.live) this.el.playbackRate = r;
    }
    rate() {
      return this.el.playbackRate;
    }
    setVolume(v) {
      this.el.volume = Math.max(0, Math.min(1, Number(v) / 100));
    }
    setMuted(m) {
      this.wantMuted = !!m;
      if (!this.autoMuted) this.el.muted = !!m;
    }
    destroy() {
      if (this.radioCard) {
        this.radioCard.destroy();
        this.radioCard = null;
      }
      if (this.notice) {
        this.notice.remove();
        this.notice = null;
      }
      this.destroyed = true;
      if (this.unmuteOnClick) {
        document.removeEventListener("pointerdown", this.unmuteOnClick, true);
        document.removeEventListener("click", this.unmuteOnClick, true);
      }
      if (this.hls) this.hls.destroy();
      if (this.dash) {
        try {
          this.dash.reset();
        } catch (e) {
        }
      }
      if (this.mpegts) this.mpegts.destroy();
      if (this.zipFetch) this.zipFetch.abort();
      if (this.songCard) this.songCard.remove();
      this.el.pause();
      this.el.removeAttribute("src");
      this.el.load();
      this.el.remove();
      if (this.songUrl) URL.revokeObjectURL(this.songUrl);
    }
    // ---- finding what to play (see video-element-stream.ts)
    checkRating(opts, then) {
      checkRating(this, opts, then);
    }
    refuseMature(opts) {
      refuseMature(this, opts);
    }
    loadStream(opts, el) {
      loadStream(this, opts, el);
    }
    matureAllowed(opts) {
      return matureAllowed(this, opts);
    }
    loadServerStream(opts, el) {
      loadServerStream(this, opts, el);
    }
    loadBeatSaver(opts, el, url) {
      loadBeatSaver(this, opts, el, url);
    }
    // ---- loading it (see video-element-load.ts)
    load(opts, media, el, url) {
      load2(this, opts, media, el, url);
    }
    // ---- captions (see video-element-captions.ts)
    applyCaptions() {
      applyCaptions(this);
    }
  };

  // src/media-players/music-widgets.ts
  var CLICK_AFTER_MS = 4e3;
  var CLICKS = 3;
  var SHOW_AFTER_MS = 15e3;
  var LOAD_TIMEOUT_MS = 6e4;
  var MIXCLOUD_PLAYER = "https://player-widget.mixcloud.com";
  var WidgetSource = class extends BaseMediaSource {
    constructor(opts, src) {
      super(opts);
      this.t = opts.start || 0;
      this.tAt = performance.now();
      this.playing = false;
      this.volume = Number(opts.volume);
      this.muted = !!opts.muted;
      const f = this.frame = document.createElement("iframe");
      f.src = src;
      f.allow = "autoplay; encrypted-media";
      Object.assign(f.style, { position: "absolute", inset: "0", width: "100%", height: "100%", border: "0" });
      opts.container.appendChild(f);
      const cover = this.cover = document.createElement("div");
      Object.assign(cover.style, { position: "absolute", inset: "0" });
      cover.addEventListener("click", () => {
        if (!this.wantPaused) this.start();
      });
      opts.container.appendChild(cover);
    }
    /** The site's player is there: it goes where it should be. */
    begin() {
      clearTimeout(this.loadTimer);
      clearTimeout(this.showTimer);
      this.ready = true;
      this.setVolume(this.volume);
      if (this.t > 0) {
        this.early = this.t;
        this.goTo(this.t);
      }
      if (!this.wantPaused) this.start();
      let clicks = 0;
      this.clickTimer = setInterval(() => {
        if (this.playing) clicks = 0;
        if (this.wantPaused || this.playing || this.ended) return;
        if (++clicks <= CLICKS) this.opts.requestClick();
        else if (clicks === CLICKS + 1) this.showPage();
      }, CLICK_AFTER_MS);
    }
    /** The site's player didn't start, so the viewer gets to click it, until it plays. */
    showPage() {
      this.cover.style.display = "none";
      if (this.opts.showPage) this.opts.showPage();
    }
    waitForLoad(site) {
      this.showTimer = setTimeout(() => {
        if (!this.destroyed && !this.ready) this.showPage();
      }, SHOW_AFTER_MS);
      this.loadTimer = setTimeout(() => {
        if (!this.destroyed && !this.ready) this.opts.onError(`${site}'s player didn't load.`);
      }, LOAD_TIMEOUT_MS);
    }
    /** Where the site's player says it is. One that ignored a move made before it played is moved again, once. */
    progress(seconds) {
      const want = this.early;
      this.early = void 0;
      if (want !== void 0 && Math.abs(seconds - want) > 3) {
        this.goTo(want);
        return;
      }
      this.moved(seconds);
    }
    moved(seconds) {
      this.t = seconds;
      this.tAt = performance.now();
    }
    setState(playing, ended = false) {
      if (this.playing && !playing) this.t = this.time();
      this.playing = playing;
      if (playing) {
        this.played = true;
        this.cover.style.display = "";
      }
      this.ended = ended;
      this.tAt = performance.now();
    }
    heard() {
      return this.muted ? 0 : Math.max(0, Math.min(100, this.volume || 0));
    }
    play() {
      this.wantPaused = false;
      if (this.ready) this.start();
    }
    pause() {
      this.wantPaused = true;
      if (this.ready) this.stop();
    }
    seek(t) {
      this.moved(Math.max(0, Number(t) || 0));
      this.ended = false;
      if (this.early !== void 0 || !this.played) this.early = this.t;
      if (this.ready) this.goTo(this.t);
    }
    time() {
      return this.playing ? this.t + (performance.now() - this.tAt) / 1e3 : this.t;
    }
    state() {
      if (!this.ready) return MEDIA_STATE.UNSTARTED;
      if (this.ended) return MEDIA_STATE.ENDED;
      return this.playing ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
    }
    setVolume(v) {
      this.volume = Number(v);
      if (this.ready) this.applyVolume();
    }
    setMuted(m) {
      this.muted = !!m;
      if (this.ready) this.applyVolume();
    }
    destroy() {
      this.destroyed = true;
      clearInterval(this.clickTimer);
      clearTimeout(this.loadTimer);
      clearTimeout(this.showTimer);
      this.frame.remove();
      this.cover.remove();
    }
  };
  async function canUnlock() {
    const sound = [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }];
    for (const [system, type] of [["com.widevine.alpha", "cenc"], ["com.apple.fps", "sinf"]]) {
      try {
        await navigator.requestMediaKeySystemAccess(system, [{ initDataTypes: [type], audioCapabilities: sound }]);
        return true;
      } catch (e) {
      }
    }
    return false;
  }
  var SoundCloudSource = class extends WidgetSource {
    constructor(opts, media) {
      const link = encodeURIComponent(`https://soundcloud.com/${media.id}`);
      super(opts, `https://w.soundcloud.com/player/?url=${link}&visual=true&auto_play=false&hide_related=true&show_comments=false&show_reposts=false`);
      this.waitForLoad("SoundCloud");
      loadMediaScript("soundcloud").then(() => {
        if (this.destroyed) return;
        const w = this.w = window.SC.Widget(this.frame);
        w.bind("ready", () => {
          if (this.destroyed || this.ready) return;
          this.begin();
          this.pollTimer = setInterval(() => this.poll(), 1e3);
          w.getDuration((ms) => this.reportDuration(ms / 1e3));
          w.getCurrentSound((sound) => {
            if (this.destroyed || !sound) return;
            if (sound.policy === "SNIP") opts.onError("SoundCloud only gives a 30 second preview of this song. Try another upload of it.", true);
            else if (sound.policy === "BLOCK") opts.onError("SoundCloud doesn't allow this song in your country.");
            const kinds = sound.media && sound.media.transcodings || [];
            if (sound.policy !== "BLOCK" && kinds.length && kinds.every((k) => /encrypted/.test(String(k.format && k.format.protocol)))) {
              canUnlock().then((can) => {
                if (!can && !this.destroyed) opts.onError("SoundCloud copy-protects this song, so it can't play here. Try another upload of it, or Audiomack.");
              });
            }
          });
        });
        w.bind("playProgress", (e) => this.progress(e.currentPosition / 1e3));
        w.bind("play", () => this.setState(true));
        w.bind("pause", () => this.setState(false));
        w.bind("finish", () => this.setState(false, true));
        w.bind("error", () => {
          if (!this.destroyed) opts.onError("SoundCloud couldn't play this song. Its owner may not allow it on other sites.");
        });
      }).catch((err) => opts.onError(err.message));
    }
    /** Its events don't always come (the first song's, mostly), so it's asked as well. */
    poll() {
      this.w.isPaused((paused) => {
        if (this.destroyed || paused !== this.playing) return;
        this.setState(!paused, paused && this.ended);
      });
      this.w.getPosition((ms) => {
        if (!this.destroyed && this.playing) this.progress(ms / 1e3);
      });
    }
    start() {
      this.w.play();
    }
    stop() {
      this.w.pause();
    }
    goTo(seconds) {
      this.w.seekTo(Math.round(seconds * 1e3));
    }
    applyVolume() {
      this.w.setVolume(this.heard());
    }
    destroy() {
      clearInterval(this.pollTimer);
      super.destroy();
    }
  };
  var MixcloudSource = class extends WidgetSource {
    constructor(opts, media) {
      super(opts, `${MIXCLOUD_PLAYER}/widget/iframe/?feed=${encodeURIComponent(`/${media.id}/`)}&hide_tracklist=1`);
      this.waitForLoad("Mixcloud");
      this.frame.addEventListener("load", () => {
        this.loaded = true;
      });
      loadMediaScript("mixcloud").then(() => {
        if (this.destroyed) return;
        const w = this.w = window.Mixcloud.PlayerWidget(this.frame);
        this.askTimer = setInterval(() => {
          const frame = this.frame.contentWindow;
          if (this.loaded && frame) frame.postMessage(JSON.stringify({ type: "getApi" }), MIXCLOUD_PLAYER);
        }, 500);
        return w.ready.then(async () => {
          clearInterval(this.askTimer);
          await new Promise((done) => setTimeout(done, 400));
          if (this.destroyed) return;
          w.events.progress.on((at) => {
            if (this.playing) this.progress(at);
          });
          w.events.play.on(() => this.setState(true));
          w.events.pause.on(() => this.setState(false));
          w.events.ended.on(() => this.setState(false, true));
          w.events.error.on(() => {
            if (!this.destroyed) opts.onError("Mixcloud couldn't play this show.");
          });
          this.begin();
          w.getDuration().then((d) => this.reportDuration(d)).catch(() => {
          });
        });
      }).catch((err) => opts.onError(err.message));
    }
    start() {
      this.w.play().catch(() => {
      });
    }
    stop() {
      this.w.pause().catch(() => {
      });
    }
    // Mixcloud refuses some seeks (going back in a show, without its subscription).
    goTo(seconds) {
      this.w.seek(seconds).then((ok) => {
        if (ok === false && this.w) return this.w.getPosition().then((at) => this.moved(at));
      }).catch(() => {
      });
    }
    applyVolume() {
      if (typeof this.w.setVolume === "function") this.w.setVolume(this.heard() / 100);
    }
    destroy() {
      clearInterval(this.askTimer);
      super.destroy();
    }
  };

  // src/media-players/streamable-source.ts
  var SITE = "https://streamable.com";
  var ASK_EVERY_MS = 1e3;
  var END_S = 0.5;
  var StreamableSource = class extends WidgetSource {
    constructor(opts, media) {
      super(opts, `${SITE}/e/${media.id}`);
      this.length = 0;
      this.onMessage = (e) => {
        if (this.destroyed || e.origin !== SITE || e.source !== this.frame.contentWindow) return;
        let msg = null;
        try {
          msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        } catch (err) {
        }
        if (msg && msg.context === "player.js") this.heardBack(msg);
      };
      window.addEventListener("message", this.onMessage);
      this.waitForLoad("Streamable");
    }
    tell(method, value) {
      const frame = this.frame.contentWindow;
      if (frame) frame.postMessage(JSON.stringify({ context: "player.js", version: "0.0.11", method, value, listener: method }), SITE);
    }
    heardBack(msg) {
      if (msg.event === "ready") {
        if (this.ready) return;
        this.tell("addEventListener", "timeupdate");
        this.tell("setLoop", false);
        this.begin();
        this.askTimer = setInterval(() => {
          if (!this.reported) this.tell("getDuration");
          this.tell("getPaused");
        }, ASK_EVERY_MS);
      } else if (msg.event === "timeupdate") {
        const v = msg.value || {};
        const seconds = Number(v.seconds);
        this.setLength(v.duration);
        if (!isFinite(seconds)) return;
        if (!this.playing && !this.wantPaused && this.at !== void 0 && seconds > this.at && seconds - this.at < 2) this.setState(true);
        this.at = seconds;
        this.progress(seconds);
      } else if (msg.event === "getDuration") {
        this.setLength(msg.value);
      } else if (msg.event === "getPaused" && msg.value === true) {
        const ended = this.length > 0 && this.at !== void 0 && this.at >= this.length - END_S;
        if (this.playing || ended !== !!this.ended) this.setState(false, ended);
      }
    }
    setLength(seconds) {
      const n = Number(seconds);
      if (!(n > 0) || !isFinite(n)) return;
      this.length = n;
      this.reportDuration(n);
    }
    start() {
      this.tell("play");
    }
    stop() {
      this.tell("pause");
    }
    goTo(seconds) {
      this.at = void 0;
      this.tell("setCurrentTime", seconds);
    }
    applyVolume() {
      const v = this.heard();
      this.tell("setVolume", v);
      this.tell(v > 0 ? "unmute" : "mute");
    }
    destroy() {
      clearInterval(this.askTimer);
      window.removeEventListener("message", this.onMessage);
      super.destroy();
    }
  };

  // src/media-players/vimeo-source.ts
  var SHOW_AFTER_MS2 = 15e3;
  var VimeoSource = class extends BaseMediaSource {
    constructor(opts, media) {
      super(opts);
      this.div = document.createElement("div");
      Object.assign(this.div.style, { width: "100%", height: "100%" });
      opts.container.appendChild(this.div);
      this.t = opts.start || 0;
      this.tAt = performance.now();
      this.playing = false;
      this.r = 1;
      let failed = false;
      loadMediaScript("vimeo").then(() => {
        if (this.destroyed) return;
        const url = `https://player.vimeo.com/video/${media.id}${media.hash ? "?h=" + encodeURIComponent(media.hash) : ""}`;
        const p = this.p = new Vimeo.Player(this.div, {
          url,
          autoplay: true,
          controls: false,
          muted: !!opts.muted,
          dnt: true,
          title: false,
          byline: false,
          portrait: false
        });
        this.showTimer = setTimeout(() => {
          if (!this.wantPaused && !this.playing && !this.ended && !failed && opts.showPage) opts.showPage();
        }, SHOW_AFTER_MS2);
        p.on("loaded", () => {
          this.ready = true;
          const iframe = this.div.querySelector("iframe");
          if (iframe) Object.assign(iframe.style, { width: "100%", height: "100%" });
          this.setVolume(opts.volume);
          if (this.t > 0) p.setCurrentTime(this.t).catch(() => {
          });
          (this.wantPaused ? p.pause() : p.play()).catch(() => {
          });
          p.getDuration().then((d) => this.reportDuration(d)).catch(() => {
          });
          this.applyCaptions();
        });
        p.on("timeupdate", (d) => {
          this.t = d.seconds;
          this.tAt = performance.now();
        });
        p.on("playing", () => {
          this.playing = true;
          this.tAt = performance.now();
        });
        p.on("pause", () => {
          this.playing = false;
        });
        p.on("ended", () => {
          this.playing = false;
          this.ended = true;
        });
        p.on("error", (e) => {
          failed = true;
          opts.onError(`Vimeo: ${e && e.message || "couldn't play this video."}`);
        });
      }).catch((err) => opts.onError(err.message));
    }
    play() {
      this.wantPaused = false;
      if (this.ready) this.p.play().catch(() => {
      });
    }
    pause() {
      this.wantPaused = true;
      if (this.ready) this.p.pause().catch(() => {
      });
    }
    seek(t) {
      this.t = Math.max(0, t);
      this.tAt = performance.now();
      this.ended = false;
      if (this.ready) this.p.setCurrentTime(this.t).catch(() => {
      });
    }
    time() {
      return this.playing ? this.t + (performance.now() - this.tAt) / 1e3 * this.r : this.t;
    }
    state() {
      if (!this.ready) return MEDIA_STATE.UNSTARTED;
      if (this.ended) return MEDIA_STATE.ENDED;
      return this.playing ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
    }
    // Only some Vimeo videos allow speed changes; once one refuses, small drifts are left alone.
    setRate(r) {
      if (!this.ready || this.noRate || r === this.r) return;
      this.p.setPlaybackRate(r).then(() => {
        this.r = r;
      }).catch(() => {
        this.noRate = true;
      });
    }
    rate() {
      return this.r;
    }
    setVolume(v) {
      if (this.ready) this.p.setVolume(Math.max(0, Math.min(1, Number(v) / 100))).catch(() => {
      });
    }
    setMuted(m) {
      if (this.ready) this.p.setMuted(!!m).catch(() => {
      });
    }
    setCaptions(on) {
      super.setCaptions(on);
      this.applyCaptions();
    }
    /** Vimeo's own captions: an English track when there is one, else the first; or none. */
    applyCaptions() {
      if (!this.ready || this.destroyed) return;
      const p = this.p;
      if (!this.captions) {
        p.disableTextTrack().catch(() => {
        });
        return;
      }
      p.getTextTracks().then((tracks) => {
        if (this.destroyed || !this.captions || !tracks || !tracks.length) return;
        const t = tracks.find((x) => /^en/i.test(x.language || "")) || tracks[0];
        return p.enableTextTrack(t.language, t.kind);
      }).catch(() => {
      });
    }
    destroy() {
      this.destroyed = true;
      clearTimeout(this.showTimer);
      if (this.p) this.p.destroy().catch(() => {
      });
      this.div.remove();
    }
  };

  // src/media-players/media-switch.ts
  var MediaSwitch = class {
    constructor(yt, opts) {
      this.yt = yt;
      this.opts = opts;
      this.source = null;
      this.volume = 100;
      this.muted = false;
      this.captions = true;
      let container = document.getElementById("media-other");
      if (!container) {
        container = document.createElement("div");
        container.id = "media-other";
        Object.assign(container.style, {
          position: "absolute",
          inset: "0",
          background: "#000",
          display: "none",
          zIndex: "5"
        });
        (document.getElementById("stage") || document.body).appendChild(container);
      }
      this.container = container;
    }
    /**
     * Loads and initiates playback for a media URL with the appropriate player adapter.
     */
    loadMedia(link, start, item) {
      const media = window.MediaSources ? MediaSources.detect(link) : null;
      if (!media || media.type === "youtube") {
        this.loadVideoById(this.opts.getId(link), start);
        return;
      }
      this.stopSource();
      try {
        this.yt.stopVideo();
      } catch (e) {
      }
      this.showYouTube(false);
      if (!MediaSources.isTrusted(media) && !(this.opts.allowUntrusted && this.opts.allowUntrusted())) {
        this.source = new NoticeSource({ container: this.container }, MediaSources.UNTRUSTED_MESSAGE);
        this.opts.onError(MediaSources.UNTRUSTED_MESSAGE, false, link);
        return;
      }
      const opts = {
        container: this.container,
        link,
        start: Number(start) || 0,
        volume: this.volume,
        muted: this.muted,
        captions: this.captions,
        title: String(item && item.title || ""),
        thumbnail: String(item && item.thumbnail || ""),
        onDuration: (seconds) => this.opts.onDuration(link, seconds),
        // Only while it's still the source: one replaced or stopped since says nothing (see stopSource).
        onError: (message, notice) => {
          if (!opts.stale) this.opts.onError(message, notice, link);
        },
        requestClick: () => {
          if (this.opts.requestClick) this.opts.requestClick();
        },
        showPage: () => {
          if (!opts.stale && this.opts.showPage) this.opts.showPage(link);
        },
        deviceStream: this.opts.deviceStream,
        allowMature: this.opts.allowMature
      };
      if (media.type === "twitch") this.source = new TwitchSource(opts, media);
      else if (media.type === "twitchclip") this.source = new TwitchClipSource(opts, media);
      else if (media.type === "vimeo") this.source = new VimeoSource(opts, media);
      else if (media.type === "vdoninja") this.source = new VdoNinjaSource(opts);
      else if (media.type === "sdq") this.source = new SdqSource(opts, media);
      else if (media.type === "soundcloud") this.source = new SoundCloudSource(opts, media);
      else if (media.type === "mixcloud") this.source = new MixcloudSource(opts, media);
      else if (media.type === "streamable") this.source = new StreamableSource(opts, media);
      else if (media.type === "amhook") {
        const message = "am-hook and Fantastic songs require the in-world screen to load the song page.";
        this.source = new NoticeSource({ container: this.container }, message);
        this.opts.onError(message, false, link);
      } else if (media.type === "audiomack") {
        this.source = new NoticeSource({ container: this.container }, AUDIOMACK_MESSAGE);
        this.opts.onError(AUDIOMACK_MESSAGE, false, link);
      } else if (media.type === "image") this.source = new ImageSource(opts);
      else if (media.type === "bilibili") {
        if (this.opts.allowMature && this.opts.allowMature()) this.source = new BilibiliSource(opts, media);
        else {
          this.source = new NoticeSource({ container: this.container }, MediaSources.matureMessage(media));
          this.opts.onError(MediaSources.matureMessage(media), false, link);
        }
      } else this.source = new VideoElementSource(opts, media);
      this.showNowPlaying();
    }
    /**
     * The song a radio station says it's playing (the server's NOW_PLAYING), shown on the station's
     * card while that station plays. Kept with its link, as it may come before the card is made.
     */
    setNowPlaying(link, text) {
      this.nowPlaying = { link: String(link || ""), text: String(text || "") };
      this.showNowPlaying();
    }
    showNowPlaying() {
      const card = this.source && this.source.radioCard;
      if (!card) return;
      const np = this.nowPlaying;
      card.setSong(np && this.source.opts && np.link === this.source.opts.link ? np.text : "");
    }
    /** Destroys the active non-YouTube player source instance. */
    stopSource() {
      if (this.source) {
        if (this.source.opts) this.source.opts.stale = true;
        this.source.destroy();
        this.source = null;
      }
    }
    /** Toggles visibility between YouTube iframe and alternative media container. */
    showYouTube(show) {
      this.container.style.display = show ? "none" : "block";
      const iframe = this.yt.getIframe && this.yt.getIframe();
      if (iframe) iframe.style.visibility = show ? "visible" : "hidden";
    }
    /** Checks if the active media stream is live. */
    isLive() {
      return !!(this.source && this.source.isLive());
    }
    /** Checks if currently playing a YouTube source. */
    isYouTube() {
      return !this.source;
    }
    // --- The YouTube player's methods that player.js uses ---
    loadVideoById(id, start) {
      if (this.source) {
        this.stopSource();
        this.showYouTube(true);
      }
      this.yt.loadVideoById(id, start);
    }
    playVideo() {
      this.source ? this.source.play() : this.yt.playVideo();
    }
    pauseVideo() {
      this.source ? this.source.pause() : this.yt.pauseVideo();
    }
    seekTo(t) {
      this.source ? this.source.seek(t) : this.yt.seekTo(t);
    }
    getCurrentTime() {
      return this.source ? this.source.time() : this.yt.getCurrentTime();
    }
    getPlayerState() {
      return this.source ? this.source.state() : this.yt.getPlayerState();
    }
    setPlaybackRate(r) {
      this.source ? this.source.setRate(r) : this.yt.setPlaybackRate(r);
    }
    getPlaybackRate() {
      return this.source ? this.source.rate() : this.yt.getPlaybackRate();
    }
    getVolume() {
      return this.source ? this.volume : this.yt.getVolume();
    }
    setVolume(v) {
      this.volume = Number(v);
      this.yt.setVolume(v);
      if (this.source) this.source.setVolume(v);
    }
    mute() {
      this.muted = true;
      this.yt.mute();
      if (this.source) this.source.setMuted(true);
    }
    unMute() {
      this.muted = false;
      this.yt.unMute();
      if (this.source) this.source.setMuted(false);
    }
    /** Captions on or off for the other players (YouTube's are set through its captions module). */
    setCaptions(on) {
      this.captions = !!on;
      if (this.source) this.source.setCaptions(this.captions);
    }
    // YouTube's captions module, so these do nothing while another source is playing.
    getVideoData() {
      return this.source ? { video_id: "" } : this.yt.getVideoData();
    }
    loadModule(n) {
      if (!this.source) this.yt.loadModule(n);
    }
    unloadModule(n) {
      if (!this.source) this.yt.unloadModule(n);
    }
    setOption(a, b, c) {
      if (!this.source) this.yt.setOption(a, b, c);
    }
    getOption(a, b) {
      return this.source ? void 0 : this.yt.getOption(a, b);
    }
  };

  // src/media-players/index.ts
  window.MediaSwitch = MediaSwitch;
  installFullscreenGuard();
})();
