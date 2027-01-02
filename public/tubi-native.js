// Generated from src/tubi/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['tubi-native'] = '__FVP_BUILD__';

var FireTubiResolver = (() => {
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

  // src/tubi/tubi-native.ts
  var tubi_native_exports = {};
  __export(tubi_native_exports, {
    FireTubiResolver: () => FireTubiResolver
  });

  // src/tubi/native-constants.ts
  var PAGE_URL = "https://tubitv.com/robots.txt";
  var SCRIPT_VERSION = 11;
  var INJECT_EVERY_MS = 500;
  var READY_TIMEOUT_MS = 2e4;
  var SEARCH_TIMEOUT_MS = 25e3;
  var REQUEST_TIMEOUT_MS = 15e3;
  var SERIES_TIMEOUT_MS = 9e4;
  var STREAM_CACHE_MS = 60 * 60 * 1e3;
  var SERIES_CACHE_MS = 30 * 60 * 1e3;
  var IDLE_MS = 10 * 60 * 1e3;
  function nativeErrorText(e) {
    if (e && (typeof e === "object" || typeof e === "function") && "message" in e) {
      const m = e.message;
      if (m) return String(m);
    }
    return String(e);
  }

  // src/tubi/native-browser.ts
  async function create(self) {
    const core = self.core;
    const t = core.screenTransform();
    const position = new BS.Vector3(t.position.x, t.position.y - 52, t.position.z);
    const go = await core.makeObject("FireVPlayer_TubiLookup", { position, scale: new BS.Vector3(1e-4, 1e-4, 1e-4) });
    if (self.destroyed || self.failed) {
      core.destroyObject(go);
      return;
    }
    self.go = go;
    go.On("browser-message", (e) => self.onMessage(e));
    const component = await core.addComponent(
      go,
      core.bsComponent(
        "Browser",
        { url: PAGE_URL, pageWidth: 320, pageHeight: 180 },
        "BanterBrowser",
        [PAGE_URL, false, 1300, 320, 180, null]
      )
    );
    if (self.destroyed || self.failed) return;
    self.component = component;
    try {
      if (typeof component.ToggleInteraction === "function") component.ToggleInteraction(false);
    } catch (e) {
    }
    try {
      if ("volume" in component) component.volume = 0;
    } catch (e) {
    }
    const code = `(function(){if(location.hostname!=="tubitv.com"||window.__fvpTubiLoader)return;window.__fvpTubiLoader=1;var s=document.createElement("script");s.src=${JSON.stringify(self.scriptUrl())};s.onerror=function(){window.__fvpTubiLoader=0;s.remove();};(document.head||document.documentElement).appendChild(s);})();`;
    const json = JSON.stringify({ actions: [{ actionType: "runscript", strParam1: code }] });
    const inject = () => {
      if (self.isReady || self.destroyed || self.failed) return;
      try {
        if (component.RunActions) component.RunActions(json);
      } catch (e) {
      }
      self.injectTimer = setTimeout(inject, INJECT_EVERY_MS);
    };
    inject();
  }
  function giveUp(self, reason) {
    if (self.isReady || self.failed) return;
    self.failed = reason;
    self.failedAt = Date.now();
    clearTimeout(self.injectTimer);
    clearTimeout(self.readyTimer);
    console.warn(`[TubiNative] ${reason}`);
    if (self.go) self.core.destroyObject(self.go);
    self.go = null;
    self.component = null;
    self.readyWaiters.splice(0).forEach((w) => w(false));
  }
  function restWhenIdle(self) {
    clearTimeout(self.idleTimer);
    self.idleTimer = setTimeout(() => {
      if (self.destroyed || self.resting || self.failed) return;
      if (!self.isReady || self.pending.size) {
        self.restWhenIdle();
        return;
      }
      rest(self);
      console.log("[TubiNative] Nothing to look up for a while, so the lookup page is closed until the next one.");
    }, IDLE_MS);
  }
  function rest(self) {
    self.resting = true;
    self.isReady = false;
    clearTimeout(self.injectTimer);
    clearTimeout(self.readyTimer);
    clearTimeout(self.idleTimer);
    if (self.go) self.core.destroyObject(self.go);
    self.go = null;
    self.component = null;
  }
  function wake(self) {
    self.resting = false;
    self.failed = null;
    self.createdAt = performance.now();
    self.readyTimer = setTimeout(() => self.giveUp("The Tubi lookup page didn't start again."), READY_TIMEOUT_MS);
    self.ready = self.create().catch((e) => self.giveUp(`Couldn't make the Tubi lookup browser again: ${nativeErrorText(e)}`));
  }
  function whenReady(self) {
    if (self.resting && !self.destroyed) wake(self);
    self.restWhenIdle();
    if (self.isReady) return Promise.resolve(true);
    if (self.failed || self.destroyed) return Promise.resolve(false);
    return new Promise((resolve) => self.readyWaiters.push(resolve));
  }
  function onMessage(self, e) {
    let raw = e && e.detail;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch (err) {
        return;
      }
    }
    if (!raw || typeof raw !== "object" || raw.from !== "tubi-resolve") return;
    const msg = raw;
    if (msg.type === "log") {
      console.log(`[TubiNative] Lookup page: ${String(msg.text || "").slice(0, 500)}`);
      return;
    }
    if (msg.type === "ready") {
      if (self.isReady) return;
      self.isReady = true;
      self.failed = null;
      clearTimeout(self.injectTimer);
      clearTimeout(self.readyTimer);
      console.log(`[TubiNative] The lookup page is ready (${Math.round(performance.now() - self.createdAt)} ms).`);
      self.readyWaiters.splice(0).forEach((w) => w(true));
      return;
    }
    if (msg.type === "result" && typeof msg.n === "number") {
      const p = self.pending.get(msg.n);
      if (!p) return;
      self.pending.delete(msg.n);
      clearTimeout(p.timer);
      p.resolve(msg);
    }
  }
  async function ask(self, request, timeoutMs) {
    if (!await self.whenReady()) return { ok: false, reason: self.failed || "The Tubi lookup page is gone." };
    const n = ++self.n;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        self.pending.delete(n);
        resolve({ ok: false, reason: "Tubi didn't answer in time." });
      }, timeoutMs);
      self.pending.set(n, { resolve, timer });
      const json = JSON.stringify({ actions: [{ actionType: "postmessage", strParam1: JSON.stringify(Object.assign({ n }, request)) }] });
      try {
        self.component.RunActions(json);
      } catch (e) {
        clearTimeout(timer);
        self.pending.delete(n);
        resolve({ ok: false, reason: `Couldn't ask the lookup page: ${nativeErrorText(e)}` });
      }
    });
  }
  function destroy(self) {
    self.destroyed = true;
    clearTimeout(self.idleTimer);
    clearTimeout(self.injectTimer);
    clearTimeout(self.readyTimer);
    self.pending.forEach((p) => {
      clearTimeout(p.timer);
      p.resolve({ ok: false, reason: "The player was removed." });
    });
    self.pending.clear();
    self.readyWaiters.splice(0).forEach((w) => w(false));
    if (self.go) self.core.destroyObject(self.go);
    self.go = null;
    self.component = null;
  }

  // src/tubi/native-lookup.ts
  function cached(self, key, ms) {
    const hit = self.cache.get(key);
    return hit && Date.now() - hit.at < ms ? hit.answer : null;
  }
  async function search(self, term) {
    const started = performance.now();
    const msg = await self.ask({ type: "search", term: String(term || "").slice(0, 100) }, SEARCH_TIMEOUT_MS);
    if (!msg.ok || !("items" in msg) || !Array.isArray(msg.items)) {
      const reason = "reason" in msg ? msg.reason : "";
      console.warn(`[TubiNative] Search ${JSON.stringify(term)}: ${reason || "no answer"}`);
      return null;
    }
    const okMsg = msg;
    console.log(`[TubiNative] Search ${JSON.stringify(term)}: ${okMsg.items.length} results in ${Math.round(performance.now() - started)} ms.`);
    return okMsg.items.filter((x) => x && /^\d{1,12}$/.test(String(x.id))).map((x) => {
      const isSeries = x.kind === "series";
      const path = isSeries ? "series" : x.kind === "episode" ? "tv-shows" : "movies";
      const year = /^\d{4}$/.test(String(x.year || "")) ? x.year : "";
      return {
        id: String(x.id),
        title: `${String(x.title || "Tubi video").slice(0, 150)}${isSeries ? " (series)" : ""}`,
        thumbnail: /^https:\/\//.test(String(x.thumbnail || "")) ? x.thumbnail : "",
        duration: isSeries ? 0 : Math.max(0, Number(x.duration) || 0),
        link: `https://tubitv.com/${path}/${x.id}`,
        channel: { name: [year ? `Tubi, ${year}` : "Tubi", String(x.tags || "").replace(/\u00a0/g, " ")].filter(Boolean).join(": ").slice(0, 160), link: "" },
        description: "",
        source: "tubi",
        // R, TV-MA, not rated (see MediaSources.tubiMature): left out where the world doesn't allow them.
        mature: MediaSources.tubiMature(x.rating)
      };
    });
  }
  async function stream(self, link) {
    const media = window.MediaSources ? MediaSources.detect(link) : null;
    if (!media || media.type !== "tubi" || media.kind === "series" || !media.kind || !media.id) {
      return { ok: false, reason: "That isn't a Tubi movie or episode." };
    }
    const key = `stream:${media.kind}:${media.id}`;
    const hit = self.cached(key, STREAM_CACHE_MS);
    if (hit) return hit;
    const msg = await self.ask({ type: "stream", kind: media.kind, id: media.id }, REQUEST_TIMEOUT_MS);
    if (!msg.ok || !("url" in msg) || !/^https:\/\//.test(String(msg.url || ""))) {
      const reason = "reason" in msg ? msg.reason : "";
      console.warn(`[TubiNative] Stream for ${link}: ${reason || "no address"}`);
      return { ok: false, reason: String(reason || "Couldn't find the stream.") };
    }
    const okMsg = msg;
    const answer = {
      ok: true,
      url: okMsg.url,
      title: String(okMsg.title || "").slice(0, 200),
      duration: Math.max(0, Number(okMsg.duration) || 0),
      thumbnail: /^https:\/\//.test(String(okMsg.thumbnail || "")) ? okMsg.thumbnail : "",
      // Its own rating, or its series' (unknown, when the series couldn't be read: for adults).
      mature: MediaSources.tubiMature(okMsg.ratings) || "seriesRatings" in okMsg && (okMsg.seriesRatings === null || MediaSources.tubiMature(okMsg.seriesRatings))
    };
    self.cache.set(key, { at: Date.now(), answer });
    return answer;
  }
  async function series(self, link) {
    const media = window.MediaSources ? MediaSources.detect(link) : null;
    if (!media || media.type !== "tubi" || media.kind !== "series" || !media.id) return null;
    const one = Number.isInteger(media.season);
    const key = `series:${media.id}:${one ? media.season : "all"}`;
    const hit = self.cached(key, SERIES_CACHE_MS);
    if (hit) return hit;
    const msg = await self.ask(
      Object.assign({ type: "series", id: media.id }, one ? { season: media.season } : {}),
      SERIES_TIMEOUT_MS
    );
    if (!msg.ok || !("items" in msg) || !Array.isArray(msg.items)) {
      const reason = "reason" in msg ? msg.reason : "";
      console.warn(`[TubiNative] Series ${link}: ${reason || "no answer"}`);
      return null;
    }
    const okMsg = msg;
    const seriesMature = MediaSources.tubiMature(okMsg.ratings);
    const answer = {
      title: String(okMsg.title || "Tubi series").slice(0, 120),
      mature: seriesMature,
      // Some episodes listed without their details: the panel reads it again next time.
      partial: !!okMsg.partial,
      // More episodes than are listed: the first ones.
      truncated: !!okMsg.truncated,
      items: okMsg.items.filter((x) => x && /^https:\/\/tubitv\.com\/tv-shows\/\d{1,12}$/.test(String(x.link))).map((x) => ({
        title: String(x.title || "Tubi video").slice(0, 200),
        thumbnail: /^https:\/\//.test(String(x.thumbnail || "")) ? x.thumbnail : "",
        duration: Math.max(0, Number(x.duration) || 0),
        link: x.link,
        // Without its ratings (its details weren't read) it counts as for adults, as Tubi's
        // "not rated" does, so it isn't shown where the world doesn't allow them.
        mature: seriesMature || (Array.isArray(x.ratings) ? MediaSources.tubiMature(x.ratings) : true)
      }))
    };
    if (!okMsg.partial) self.cache.set(key, { at: Date.now(), answer });
    return answer;
  }

  // src/tubi/native-resolver.ts
  var FireTubiResolver = class {
    constructor(core) {
      this.core = core;
      this.n = 0;
      this.pending = /* @__PURE__ */ new Map();
      this.cache = /* @__PURE__ */ new Map();
      this.readyWaiters = [];
      this.isReady = false;
      this.failed = null;
      this.createdAt = performance.now();
      this.readyTimer = setTimeout(() => this.giveUp("The Tubi lookup page didn't start."), READY_TIMEOUT_MS);
      this.ready = this.create().catch((e) => this.giveUp(`Couldn't make the Tubi lookup browser: ${nativeErrorText(e)}`));
    }
    /** Whether this client can make the hidden browser at all. */
    static possible() {
      return !!window.isBanter && typeof BS !== "undefined" && (typeof BS.Browser === "function" || typeof BS.BanterBrowser === "function");
    }
    scriptUrl() {
      return `${this.core.getProtocol()}://${this.core.hostUrl}/tubi-resolve.js?v=${SCRIPT_VERSION}`;
    }
    create() {
      return create(this);
    }
    giveUp(reason) {
      giveUp(this, reason);
    }
    whenReady() {
      return whenReady(this);
    }
    restWhenIdle() {
      restWhenIdle(this);
    }
    onMessage(e) {
      onMessage(this, e);
    }
    ask(request, timeoutMs) {
      return ask(this, request, timeoutMs);
    }
    cached(key, ms) {
      return cached(this, key, ms);
    }
    search(term) {
      return search(this, term);
    }
    stream(link) {
      return stream(this, link);
    }
    series(link) {
      return series(this, link);
    }
    destroy() {
      destroy(this);
    }
  };
  return __toCommonJS(tubi_native_exports);
})().FireTubiResolver;
if (typeof window !== 'undefined') window.FireTubiResolver = FireTubiResolver;
