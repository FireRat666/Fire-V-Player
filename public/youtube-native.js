// Generated from src/youtube/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['youtube-native'] = '__FVP_BUILD__';

var FireYouTubeResolver = (() => {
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

  // src/youtube/youtube-native.ts
  var youtube_native_exports = {};
  __export(youtube_native_exports, {
    FireYouTubeResolver: () => FireYouTubeResolver
  });

  // src/youtube/native-constants.ts
  var PAGE_URL = "https://www.youtube.com/robots.txt";
  var SCRIPT_VERSION = 14;
  var INJECT_EVERY_MS = 500;
  var READY_TIMEOUT_MS = 2e4;
  var REQUEST_TIMEOUT_MS = 15e3;
  var FITTING_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
  var BLOCK_TEST_TIMEOUT_MS = 3e4;
  var CACHE_MS = 60 * 60 * 1e3;
  var CACHE_MAX = 40;
  var MAX_PLAYER_URL = 4e3;
  var PLAYER_URL_LIMIT = 4096;
  var SHORT_NAME_WAITS_MS = [4e3, 6e3];
  var SHORT_NAME_LOAD_RESERVE_MS = 4e3;
  var SHORT_NAME_MIN_WAIT_MS = 1e3;
  var IDLE_MS = 10 * 60 * 1e3;
  var MAX_WAKE_FAILURES = 2;
  function nativeErrorText(e) {
    if (e && (typeof e === "object" || typeof e === "function") && "message" in e) {
      const m = e.message;
      if (m) return String(m);
    }
    return String(e);
  }

  // src/youtube/native-browser.ts
  async function makeBrowser(self, holder, name, settings, onMessage2) {
    const core = self.core;
    const wakes = self.wakes;
    const stale = () => holder === self && (!!self.resting || self.wakes !== wakes);
    const t = core.screenTransform();
    const position = new BS.Vector3(t.position.x, t.position.y - 50, t.position.z);
    const go = await core.makeObject(name, { position, scale: new BS.Vector3(1e-4, 1e-4, 1e-4) });
    if (self.destroyed || holder.over || stale()) {
      core.destroyObject(go);
      return;
    }
    holder.go = go;
    go.On("browser-message", onMessage2);
    const component = await core.addComponent(
      go,
      core.bsComponent(
        "Browser",
        Object.assign({ url: PAGE_URL, pageWidth: 320, pageHeight: 180 }, settings),
        "BanterBrowser",
        [PAGE_URL, false, 1300, 320, 180, null]
      )
    );
    if (self.destroyed || stale()) return;
    holder.component = component;
    try {
      if (typeof component.ToggleInteraction === "function") component.ToggleInteraction(false);
    } catch (e) {
    }
    try {
      if ("volume" in component) component.volume = 0;
    } catch (e) {
    }
  }
  function loader(self) {
    const code = `(function(){if(location.hostname!=="www.youtube.com")return;if(window.__fvpYtLoader){if(window.__fvpYtHello)window.__fvpYtHello();return;}window.__fvpYtLoader=1;var s=document.createElement("script");s.src=${JSON.stringify(self.scriptUrl())};s.onerror=function(){window.__fvpYtLoader=0;s.remove();};(document.head||document.documentElement).appendChild(s);})();`;
    return JSON.stringify({ actions: [{ actionType: "runscript", strParam1: code }] });
  }
  function inject(self) {
    clearTimeout(self.injectTimer);
    if (self.isReady || self.destroyed || self.failed || !self.component) return;
    try {
      if (self.component.RunActions) self.component.RunActions(self.loader());
    } catch (e) {
    }
    self.injectTimer = setTimeout(() => self.inject(), INJECT_EVERY_MS);
  }
  function handshake(self) {
    if (!self.isReady || self.destroyed || !self.component) return;
    console.warn("[YouTubeNative] A lookup went unanswered, so the lookup page is checked again.");
    self.isReady = false;
    clearTimeout(self.readyTimer);
    self.readyTimer = setTimeout(() => self.giveUp("The YouTube lookup page stopped answering."), READY_TIMEOUT_MS);
    self.inject();
  }
  function giveUp(self, reason) {
    if (self.isReady || self.failed || self.resting) return;
    console.warn(`[YouTubeNative] ${reason}`);
    if (self.wakes && self.wakes <= MAX_WAKE_FAILURES) {
      rest(self);
    } else {
      self.failed = reason;
      clearTimeout(self.injectTimer);
      clearTimeout(self.readyTimer);
    }
    self.readyWaiters.splice(0).forEach((w) => w(false));
  }
  function restWhenIdle(self) {
    clearTimeout(self.idleTimer);
    self.idleTimer = setTimeout(() => {
      if (self.destroyed || self.resting || self.failed) return;
      if (!self.isReady || self.pending.size || self.awaitingName.size || self.second && !self.second.over) {
        self.restWhenIdle();
        return;
      }
      rest(self);
      console.log("[YouTubeNative] Nothing to look up for a while, so the lookup page is closed until the next one.");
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
    self.reopened = true;
    self.wakes = (self.wakes || 0) + 1;
    self.failed = null;
    self.createdAt = performance.now();
    self.readyTimer = setTimeout(() => self.giveUp("The YouTube lookup page didn't start again."), READY_TIMEOUT_MS);
    self.ready = self.create().catch((e) => self.giveUp(`Couldn't make the YouTube lookup browser again: ${nativeErrorText(e)}`));
  }
  function whenReady(self) {
    if (self.resting && !self.destroyed) wake(self);
    self.restWhenIdle();
    if (self.isReady) return Promise.resolve(true);
    if (self.failed || self.destroyed) return Promise.resolve(false);
    return new Promise((resolve2) => self.readyWaiters.push(resolve2));
  }
  async function testBlock(self, id) {
    if (self.blockTested || self.destroyed) return;
    self.blockTested = true;
    const payload = { type: "test-block", id };
    const ask2 = JSON.stringify({ actions: [{ actionType: "postmessage", strParam1: JSON.stringify(payload) }] });
    const wait = (start) => new Promise((resolve2, reject) => {
      const timer = setTimeout(() => reject(new Error(`no answer in ${BLOCK_TEST_TIMEOUT_MS / 1e3} s`)), BLOCK_TEST_TIMEOUT_MS);
      self.endBlockTest = () => {
        clearTimeout(timer);
        resolve2();
      };
      Promise.resolve().then(start).catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
    try {
      await wait(() => self.component.RunActions(ask2));
    } catch (e) {
      console.warn(`[YouTubeNative] Block test on the lookup page: ${nativeErrorText(e)}`);
    }
    if (self.destroyed) return;
    const second = self.second = { go: null, component: null, ready: false, over: false, timer: null };
    try {
      await wait(async () => {
        await self.makeBrowser(second, "FireVPlayer_YouTubeBlockTest", { useCustomUserAgent: true, userAgent: FITTING_USER_AGENT }, (e) => {
          const msg = self.pageMessage(e);
          if (!msg || second.over) return;
          if (msg.type === "log") console.log(`[YouTubeNative] Second lookup page: ${String(msg.text || "").slice(0, 500)}`);
          else if (msg.type === "block-tested") {
            if (self.endBlockTest) self.endBlockTest();
          } else if (msg.type === "ready" && !second.ready) {
            second.ready = true;
            if (second.timer !== null) clearTimeout(second.timer);
            try {
              if (second.component && second.component.RunActions) second.component.RunActions(ask2);
            } catch (err) {
            }
          }
        });
        const put = () => {
          if (second.ready || second.over || !second.component) return;
          try {
            if (second.component.RunActions) second.component.RunActions(self.loader());
          } catch (e) {
          }
          second.timer = setTimeout(put, INJECT_EVERY_MS);
        };
        if (second.over) self.removeSecond(second);
        else put();
      });
    } catch (e) {
      console.warn(`[YouTubeNative] Block test on a second lookup page: ${nativeErrorText(e)}`);
    }
    self.removeSecond(second);
  }
  function removeSecond(self, second) {
    second.over = true;
    if (second.timer !== null) clearTimeout(second.timer);
    if (second.go) self.core.destroyObject(second.go);
    second.go = null;
    second.component = null;
  }
  function pageMessage(e) {
    let msg = e && e.detail;
    if (typeof msg === "string") {
      try {
        msg = JSON.parse(msg);
      } catch (err) {
        return null;
      }
    }
    return msg && typeof msg === "object" && msg.from === "yt-resolve" ? msg : null;
  }
  function onMessage(self, e) {
    const msg = self.pageMessage(e);
    if (!msg) return;
    if (msg.type === "ready") {
      if (self.isReady) return;
      self.isReady = true;
      self.failed = null;
      self.wakes = 0;
      clearTimeout(self.injectTimer);
      clearTimeout(self.readyTimer);
      console.log(`[YouTubeNative] The lookup page is ready (${Math.round(performance.now() - self.createdAt)} ms).`);
      self.readyWaiters.splice(0).forEach((w) => w(true));
      return;
    }
    if (msg.type === "log") {
      console.log(`[YouTubeNative] Lookup page: ${String(msg.text || "").slice(0, 500)}`);
      return;
    }
    if (msg.type === "block-tested") {
      if (self.endBlockTest && !self.second) self.endBlockTest();
      return;
    }
    if (msg.type === "captions") {
      self.lateCaptions(msg);
      return;
    }
    if (msg.type === "result") {
      const p = self.pending.get(msg.n);
      if (!p) return;
      self.pending.delete(msg.n);
      clearTimeout(p.timer);
      p.resolve(msg);
    }
  }

  // src/youtube/native-lookup.ts
  async function resolve(self, id, maxHeight, deadline, choice) {
    const audio = String(choice && choice.audio || "");
    const caps = String(choice && choice.caps || "");
    const key = `${id}@${maxHeight}@${audio}@${caps}`;
    const gen = self.generation(id);
    const cached = self.cache.get(key);
    const fresh = cached && Date.now() - cached.at < CACHE_MS ? cached.answer : null;
    if (fresh && !fresh.capsLate) {
      if (!/[?&]k=/.test(fresh.url)) return fresh;
      const k2 = await self.shortName(fresh.m, deadline);
      if (k2 === null && self.generation(id) === gen) {
        const direct = `${self.playlistBase()}?m=${fresh.m}`;
        return direct.length <= PLAYER_URL_LIMIT ? Object.assign({}, fresh, { url: direct }) : self.noTimeToShorten();
      }
      if (k2 && self.generation(id) === gen) {
        fresh.url = `${self.playlistBase()}?k=${k2}`;
        return fresh;
      }
      self.cache.delete(key);
      return self.ask(id, maxHeight, key, false, deadline, audio, caps);
    }
    const found = await self.ask(id, maxHeight, key, false, deadline, audio, caps);
    if (found.ok || !fresh || self.generation(id) !== gen) return found;
    if (!/[?&]k=/.test(fresh.url)) return fresh;
    const k = await self.shortName(fresh.m, deadline);
    if (self.generation(id) !== gen) return found;
    if (!k) {
      const direct = `${self.playlistBase()}?m=${fresh.m}`;
      return direct.length <= PLAYER_URL_LIMIT ? Object.assign({}, fresh, { url: direct }) : found;
    }
    fresh.url = `${self.playlistBase()}?k=${k}`;
    return fresh;
  }
  async function ask(self, id, maxHeight, key, retried, deadline, audio, caps) {
    const gen = self.generation(id);
    if (!await self.whenReady()) return { ok: false, reason: self.failed || "The YouTube lookup page is gone." };
    const n = ++self.n;
    const started = performance.now();
    const marked = self.freshIds.delete(id);
    const fresh = marked || !!retried;
    const msg = await new Promise((res) => {
      const timer = setTimeout(() => {
        self.pending.delete(n);
        self.handshake();
        res({ ok: false, reason: "YouTube didn't answer in time." });
      }, REQUEST_TIMEOUT_MS);
      self.pending.set(n, { resolve: res, timer });
      const req = {
        type: "resolve",
        n,
        id,
        maxHeight,
        fresh,
        pot: self.allowsPoToken(),
        audio,
        caps
      };
      const json = JSON.stringify({ actions: [{ actionType: "postmessage", strParam1: JSON.stringify(req) }] });
      try {
        self.component.RunActions(json);
      } catch (e) {
        clearTimeout(timer);
        self.pending.delete(n);
        if (marked) self.freshIds.add(id);
        res({ ok: false, reason: `Couldn't ask the lookup page: ${nativeErrorText(e)}` });
      }
    });
    if (!msg.ok) {
      if (msg.botCheck && /^tried/.test(String(msg.pot || ""))) self.potFailed = true;
      console.warn(`[YouTubeNative] ${id}: ${msg.reason}${msg.botCheck ? ` (PO token: ${msg.pot || "no word from the lookup page"})` : ""}`);
      if (msg.botCheck && String(self.core.params["youtube-block-test"]).toLowerCase() === "true") self.testBlock(id);
      return {
        ok: false,
        reason: String(msg.reason || ""),
        unplayable: !!msg.unplayable,
        live: !!msg.live,
        shorts: !!msg.shorts,
        botCheck: !!msg.botCheck
      };
    }
    const okMsg = msg;
    if (self.generation(id) !== gen) {
      console.log(`[YouTubeNative] ${id}: forgotten while it was looked up, so asked again.`);
      return retried ? { ok: false, reason: "The lookup was out of date." } : self.ask(id, maxHeight, key, true, deadline, audio, caps);
    }
    const base = self.playlistBase();
    let url = `${base}?m=${okMsg.m}`;
    let late = null;
    if (url.length > MAX_PLAYER_URL) {
      self.awaitingName.set(n, null);
      let k;
      try {
        k = await self.shortName(String(okMsg.m), deadline);
      } finally {
        late = self.awaitingName.get(n) || null;
        self.awaitingName.delete(n);
      }
      if (self.generation(id) !== gen) {
        console.log(`[YouTubeNative] ${id}: forgotten while it was looked up, so asked again.`);
        return retried ? { ok: false, reason: "The lookup was out of date." } : self.ask(id, maxHeight, key, true, deadline, audio, caps);
      }
      if (k === null && url.length > PLAYER_URL_LIMIT) return self.noTimeToShorten();
      if (k) url = `${base}?k=${k}`;
      else console.warn(`[YouTubeNative] ${id}: its playlist's address is ${url.length} characters, which some players refuse, and the server gave no shorter one${k === null ? " in time" : ""}.`);
    }
    const cues = late ? late : self.cleanCues(okMsg.cues);
    if (late) okMsg.capsLate = false;
    const answer = {
      ok: true,
      n,
      url,
      m: String(okMsg.m),
      height: Number(okMsg.height) || 0,
      title: String(okMsg.title || ""),
      cues,
      capsLate: !!okMsg.capsLate,
      audioTracks: self.cleanTracks(okMsg.audioTracks),
      audio: String(okMsg.audio || ""),
      captionTracks: self.cleanTracks(okMsg.captionTracks),
      caption: String(okMsg.caption || "")
    };
    if (answer.audioTracks.length) {
      const playing = answer.audioTracks.find((t) => t.id === answer.audio);
      const missing = audio && audio !== "-" && !answer.audioTracks.some((t) => t.id === audio);
      const why = okMsg.audioFallback ? ` (${audio || "the usual sound"}'s stream didn't load, so another plays)` : missing ? ` (${audio} was asked for, which it doesn't have)` : "";
      console.log(`[YouTubeNative] ${id}: ${answer.audioTracks.length} sound tracks, playing ${playing ? `"${playing.name}"` : answer.audio || "the first"}${why}.`);
    }
    const ipv = Number(okMsg.ipv) === 4 || Number(okMsg.ipv) === 6 ? `, tied to IPv${okMsg.ipv}` : "";
    console.log(`[YouTubeNative] ${id}: ${answer.height}p${ipv}, ${fresh ? "asked afresh" : "looked up"} in ${Math.round(performance.now() - started)} ms.`);
    if (url.length <= MAX_PLAYER_URL && !okMsg.audioFallback && (!audio || answer.audio === audio) && (!caps || answer.caption === caps)) {
      self.remember(key, answer);
    }
    return answer;
  }
  function lateCaptions(self, msg) {
    const id = String(msg.id || "");
    const cues = self.cleanCues(msg.cues);
    if (self.awaitingName.has(msg.n)) {
      self.awaitingName.set(msg.n, cues);
      return;
    }
    for (const v of self.cache.values()) {
      if (v.answer && v.answer.n === msg.n) {
        v.answer.cues = cues;
        v.answer.capsLate = false;
      }
    }
    const screen = self.core.nativeScreen;
    if (screen && !screen.destroyed && screen.youtubeId === id && screen.lookupN === msg.n) {
      screen.cues = cues;
      screen.capsReady = true;
      const carry = self.core.ytCapsCarry;
      if (carry && carry.id === id && screen.tracks && carry.trackId === screen.tracks.caption) {
        self.core.ytCapsCarry = null;
        self.core.chooseYouTubeTrack(id, "caps", carry.trackId);
      }
      if (self.core.playlistPanel) self.core.playlistPanel.renderSoon();
      console.log(`[YouTubeNative] ${id}: its captions came (${cues.length} lines).`);
    } else if (screen && !screen.destroyed && screen.youtubeId === id && screen.capsHeldN === msg.n) {
      screen.capsHeldCues = cues;
    }
  }
  function cleanTracks(list) {
    return (Array.isArray(list) ? list : []).filter((t) => !!(t && typeof t === "object" && typeof t.id === "string" && t.id)).slice(0, 60).map((t) => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80), original: !!t.original }));
  }
  async function captions(self, id, caps) {
    if (!await self.whenReady()) return { ok: false, reason: self.failed || "The YouTube lookup page is gone." };
    const n = ++self.n;
    const msg = await new Promise((res) => {
      const timer = setTimeout(() => {
        self.pending.delete(n);
        self.handshake();
        res({ ok: false, reason: "YouTube didn't answer in time." });
      }, REQUEST_TIMEOUT_MS);
      self.pending.set(n, { resolve: res, timer });
      const req = {
        type: "captions-for",
        n,
        id,
        caps: String(caps || ""),
        pot: self.allowsPoToken()
      };
      const json = JSON.stringify({ actions: [{ actionType: "postmessage", strParam1: JSON.stringify(req) }] });
      try {
        self.component.RunActions(json);
      } catch (e) {
        clearTimeout(timer);
        self.pending.delete(n);
        res({ ok: false, reason: `Couldn't ask the lookup page: ${nativeErrorText(e)}` });
      }
    });
    if (!msg.ok) {
      console.warn(`[YouTubeNative] ${id}: no captions (${msg.reason}).`);
      return { ok: false, reason: String(msg.reason || "") };
    }
    return { ok: true, cues: self.cleanCues(msg.cues), caption: String(msg.caption || "") };
  }
  function cleanCues(list) {
    return (Array.isArray(list) ? list : []).filter((c) => Array.isArray(c) && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && typeof c[2] === "string").map((c) => [Number(c[0]), Number(c[1]), c[2].slice(0, 300)]).sort((x, y) => x[0] - y[0]);
  }
  function forget(self, id) {
    for (const k of [...self.cache.keys()]) if (k.startsWith(`${id}@`)) self.cache.delete(k);
    self.freshIds.add(id);
    self.generations.set(id, self.generation(id) + 1);
  }
  async function seen(self, m) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4e3);
    try {
      const r = await fetch(
        `${self.core.getProtocol()}://${self.core.hostUrl}/yt-hls/seen?m=${encodeURIComponent(String(m))}`,
        { signal: controller.signal, credentials: "omit" }
      );
      return r.ok ? await r.json() : null;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  async function shortName(self, m, deadline) {
    for (let i = 0; i < SHORT_NAME_WAITS_MS.length; i++) {
      if (self.destroyed) return "";
      let wait = SHORT_NAME_WAITS_MS[i];
      if (typeof deadline === "number" && Number.isFinite(deadline)) {
        const left = deadline - performance.now() - SHORT_NAME_LOAD_RESERVE_MS;
        if (left < SHORT_NAME_MIN_WAIT_MS) {
          console.warn(`[YouTubeNative] No time left to ask the server for a short name${i ? " again" : ""}.`);
          return null;
        }
        wait = Math.min(wait, left);
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), wait);
      let why;
      try {
        const r = await fetch(`${self.core.getProtocol()}://${self.core.hostUrl}/yt-hls/keep`, {
          method: "POST",
          body: m,
          headers: { "Content-Type": "text/plain" },
          signal: controller.signal,
          credentials: "omit"
        });
        if (r.ok) {
          const payload = await r.json();
          const k = payload.k;
          if (typeof k === "string" && /^[A-Za-z0-9_-]{43}$/.test(k)) return k;
          why = "an answer without a name";
        } else {
          why = `HTTP ${r.status}`;
          if (r.status >= 400 && r.status < 500) {
            console.warn(`[YouTubeNative] The server refused a short name (${why}).`);
            return "";
          }
        }
      } catch (e) {
        why = controller.signal.aborted ? `no answer in ${Math.round(wait / 100) / 10}s` : nativeErrorText(e);
      } finally {
        clearTimeout(timer);
      }
      const again = i + 1 < SHORT_NAME_WAITS_MS.length;
      console.warn(`[YouTubeNative] No short name from the server (${why})${again ? ", asking again." : "."}`);
    }
    return "";
  }
  function remember(self, key, answer) {
    const now = Date.now();
    for (const [k, v] of self.cache) if (now - v.at >= CACHE_MS) self.cache.delete(k);
    self.cache.delete(key);
    self.cache.set(key, { at: now, answer });
    while (self.cache.size > CACHE_MAX) {
      const oldest = self.cache.keys().next().value;
      if (oldest !== void 0) self.cache.delete(oldest);
    }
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
    if (self.endBlockTest) self.endBlockTest();
    if (self.second) self.removeSecond(self.second);
    if (self.go) self.core.destroyObject(self.go);
    self.go = null;
    self.component = null;
  }

  // src/youtube/native-resolver.ts
  var FireYouTubeResolver = class {
    constructor(core) {
      this.core = core;
      this.n = 0;
      this.pending = /* @__PURE__ */ new Map();
      this.cache = /* @__PURE__ */ new Map();
      this.freshIds = /* @__PURE__ */ new Set();
      this.generations = /* @__PURE__ */ new Map();
      this.awaitingName = /* @__PURE__ */ new Map();
      this.readyWaiters = [];
      this.isReady = false;
      this.failed = null;
      this.createdAt = performance.now();
      this.readyTimer = setTimeout(() => this.giveUp("The YouTube lookup page didn't start."), READY_TIMEOUT_MS);
      this.ready = this.create().catch((e) => this.giveUp(`Couldn't make the YouTube lookup browser: ${nativeErrorText(e)}`));
    }
    /** The resolver's script on this player's server. */
    scriptUrl() {
      return `${this.core.getProtocol()}://${this.core.hostUrl}/yt-resolve.js?v=${SCRIPT_VERSION}`;
    }
    async create() {
      await this.makeBrowser(this, "FireVPlayer_YouTubeLookup", {}, (e) => this.onMessage(e));
      if (this.component) this.inject();
    }
    makeBrowser(holder, name, settings, onMessage2) {
      return makeBrowser(this, holder, name, settings, onMessage2);
    }
    loader() {
      return loader(this);
    }
    inject() {
      inject(this);
    }
    handshake() {
      handshake(this);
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
    testBlock(id) {
      return testBlock(this, id);
    }
    removeSecond(second) {
      removeSecond(this, second);
    }
    pageMessage(e) {
      return pageMessage(e);
    }
    onMessage(e) {
      onMessage(this, e);
    }
    resolve(id, maxHeight, deadline, choice) {
      return resolve(this, id, maxHeight, deadline, choice);
    }
    /**
     * Whether the lookup page may try a PO token from YouTube's own BotGuard after YouTube's bot
     * check (yt-resolve.js potRetry): the `youtube-po-token` setting, on unless it's "false".
     */
    allowsPoToken() {
      if (this.potFailed && this.reopened) return false;
      return String(this.core.params["youtube-po-token"]).toLowerCase() !== "false";
    }
    /** How many times a video has been forgotten: a lookup from before the last forget is stale. */
    generation(id) {
      return this.generations.get(id) || 0;
    }
    ask(id, maxHeight, key, retried, deadline, audio, caps) {
      return ask(this, id, maxHeight, key, retried, deadline, audio, caps);
    }
    lateCaptions(msg) {
      lateCaptions(this, msg);
    }
    cleanTracks(list) {
      return cleanTracks(list);
    }
    captions(id, caps) {
      return captions(this, id, caps);
    }
    cleanCues(list) {
      return cleanCues(list);
    }
    forget(id) {
      forget(this, id);
    }
    seen(m) {
      return seen(this, m);
    }
    /** The master playlist's address on this player's server, without its query. */
    playlistBase() {
      return `${this.core.getProtocol()}://${this.core.hostUrl}/yt-hls/master.m3u8`;
    }
    shortName(m, deadline) {
      return shortName(this, m, deadline);
    }
    /**
     * No short name for an address too long for the world's player (see MAX_PLAYER_URL) and no time
     * left to ask: a passing failure, so the screen's browser plays it (native-video.js).
     */
    noTimeToShorten() {
      return { ok: false, reason: "No time left to shorten the playlist's address." };
    }
    remember(key, answer) {
      remember(this, key, answer);
    }
    destroy() {
      destroy(this);
    }
  };
  return __toCommonJS(youtube_native_exports);
})().FireYouTubeResolver;
