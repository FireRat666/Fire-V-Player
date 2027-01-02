// Generated from src/native-video/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['native-video'] = '__FVP_BUILD__';

var FireNativeScreen = (() => {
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

  // src/native-video/index.ts
  var index_exports = {};
  __export(index_exports, {
    FireNativeScreen: () => FireNativeScreen
  });

  // src/native-video/constants.ts
  var DEFAULT_SIZE = [1, 0.5625];
  var POLL_MS = 1e3;
  var GET_TIMEOUT_MS = 3e3;
  var DURATION_TRIES = 15;
  var SYNC_EVERY_MS = 5e3;
  var MAX_DRIFT_S = 1;
  var MAX_SEEK_LEAD_S = 6;
  var TOGGLE_COOLDOWN_MS = 1500;
  var PREPARE_TIMEOUT_MS = 2e4;
  var WEBM_PREPARE_TIMEOUT_MS = 1e4;
  var MAX_PICTURE_W = 1920;
  var MAX_PICTURE_H = 1088;
  var YOUTUBE_PREPARE_TIMEOUT_MS = 2e4;
  var STALL_MS = 2500;
  var LONG_STALL_MS = 8e3;
  var STALLS = 3;
  var STALL_WINDOW_MS = 6e4;
  var SMOOTH_PLAY_MS = 1e4;
  var IP_CHECKS_MS = [4e3, 9e3];
  var STALL_GRACE_MS = 6e3;
  var SETTLE_MS = 1500;
  var SETTLE_STANDALONE_MS = 3e3;
  var SKIP_S = 5;
  var SKIP_KARAOKE_S = 0.25;
  var HOME_NAME = "fire-v-player world video";
  var OVERLAY_W = 1600;
  var OVERLAY_TICK_MS = 200;
  var COUNTDOWN_NUMBERS_S = 3;
  var START_CHECK_MS = 3e3;
  var START_KICKS = 2;
  var UNLABELLED_AUDIO = "-";
  var ADVANCING_MS = 2500;
  var TRACE_MS = 2e4;
  var WARM_REWIND_MS = 1500;
  var WARM_RUN_MS = 400;
  var WARM_START_S = 0.1;
  var AUDIOMACK_SCRIPT = `(function () {
  if (window.__fvpBili) return;
  var want = { play: false, volume: 0, seek: 0, seekN: 0 }, seekN = 0, blocked = '', el = null, pressed = 0;
  function send(o) {
    o.from = 'fvp-bili';
    try { if (window.O && typeof window.O.sendMessage === 'function') window.O.sendMessage('app', JSON.stringify(o)); } catch (e) {}
  }
  var play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (/^audiomack-player/.test(this.id || '')) { el = this; this.volume = want.play ? want.volume : 0; }
    var r = play.apply(this, arguments);
    if (el === this && r && typeof r.then === 'function') r.then(function () { blocked = ''; }, function (e) { if (e && e.name === 'NotAllowedError') blocked = e.name; });
    return r;
  };
  function apply() {
    if (!el) {
      var b = document.querySelector('[data-amlabs-play-button],button[aria-label^="Play"]');
      if (b && Date.now() - pressed > 3000) { pressed = Date.now(); b.click(); }
      return;
    }
    if (el.readyState < 1) { if (blocked) { try { el.play(); } catch (e) {} } return; }
    if (want.seekN > seekN) { seekN = want.seekN; try { el.currentTime = want.seek; } catch (e) {} }
    if (el.volume !== want.volume) { try { el.volume = want.volume; } catch (e) {} }
    if (want.play && el.paused && !el.ended) { try { el.play(); } catch (e) {} }
    else if (!want.play && !el.paused) el.pause();
  }
  function report() {
    send({ type: 'state', ready: !!(el && el.readyState >= 2), t: el ? el.currentTime : 0, dur: el && isFinite(el.duration) ? el.duration : 0,
      paused: !el || el.paused, ended: !!(el && el.ended), seekN: seekN, blocked: blocked });
  }
  function dress() {
    if (!document.body) return false;
    var cover = document.createElement('div');
    cover.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;background:transparent';
    ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu', 'wheel'].forEach(function (n) {
      cover.addEventListener(n, function (e) { e.preventDefault(); e.stopPropagation(); if (n === 'click') { pressed = 0; apply(); } }, true);
    });
    document.body.appendChild(cover);
    return true;
  }
  window.__fvpBili = { set: function (w) { if (w && typeof w === 'object') want = w; apply(); report(); } };
  var dressed = dress();
  setInterval(function () { if (!dressed) dressed = dress(); apply(); report(); }, 500);
  send({ type: 'hello' });
})();`;
  var BILIBILI_SCRIPT = `(function () {
  if (window.__fvpBili) return;
  var want = { play: false, volume: 1, seek: 0, seekN: 0 }, seekN = 0, blocked = '';
  function send(o) {
    o.from = 'fvp-bili';
    try { if (window.O && typeof window.O.sendMessage === 'function') window.O.sendMessage('app', JSON.stringify(o)); } catch (e) {}
  }
  function player() { var p = window.player; return p && typeof p.play === 'function' && typeof p.getCurrentTime === 'function' ? p : null; }
  function video() { return document.querySelector('video'); }
  function paused(p, v) { try { return typeof p.isPaused === 'function' ? !!p.isPaused() : v.paused; } catch (e) { return v.paused; } }
  function apply() {
    var p = player(), v = video();
    if (!p || !v) return;
    try { if (Math.abs(Number(p.getVolume()) - want.volume) > 0.001) p.setVolume(want.volume); } catch (e) {}
    if (want.seekN > seekN) { seekN = want.seekN; try { p.seek(want.seek); } catch (e) {} }
    var now = paused(p, v);
    if (want.play && now && !v.ended) {
      try {
        var r = p.play();
        if (r && typeof r.then === 'function') r.then(function () { blocked = ''; }, function (e) { blocked = String((e && e.name) || e); });
      } catch (e) { blocked = String((e && e.name) || e); }
    } else if (!want.play && !now) {
      try { p.pause(); } catch (e) {}
    }
  }
  function report() {
    var p = player(), v = video();
    var dur = 0, t = 0;
    try { dur = Number(p && p.getDuration()) || 0; t = Number(p && p.getCurrentTime()) || 0; } catch (e) {}
    /* Ready once it has a frame to show (HAVE_CURRENT_DATA), not just its length. */
    send({ type: 'state', ready: !!(p && v && v.readyState >= 2), t: t, dur: dur,
      paused: !p || !v || paused(p, v), ended: !!(v && v.ended), seekN: seekN, blocked: blocked });
  }
  function dress() {
    if (!document.head || !document.body) return false;
    var css = document.createElement('style');
    css.textContent = '.bpx-player-top-wrap,.bpx-player-control-wrap,.bpx-player-state-wrap,.bpx-player-ending-wrap,'
      + '.bpx-player-toast-wrap,.bpx-player-sending-area,.bpx-player-row-dm-wrap,.bpx-player-adv-dm-wrap,'
      + '.bpx-player-bas-dm-wrap,.bpx-player-cmd-dm-wrap,.bpx-player-share-panel,.bpx-player-relation-wrap,'
      + '.bpx-player-enter-button{display:none!important}';
    document.head.appendChild(css);
    var cover = document.createElement('div');
    cover.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;background:transparent';
    ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu', 'wheel'].forEach(function (n) {
      cover.addEventListener(n, function (e) { e.preventDefault(); e.stopPropagation(); if (n === 'click') apply(); }, true);
    });
    document.body.appendChild(cover);
    return true;
  }
  window.__fvpBili = { set: function (w) { if (w && typeof w === 'object') want = w; apply(); report(); } };
  var dressed = dress();
  setInterval(function () { if (!dressed) dressed = dress(); apply(); report(); }, 500);
  send({ type: 'hello' });
})();`;

  // src/lyrics/feed.ts
  var HAS_WORDS = /karaoke|lyric|sing[ -]?along|with words|カラオケ|歌詞|歌词|伴奏|노래방|가사|\bletras?\b|\bparoles\b|\btesto\b|караоке|текст/i;
  var NOT_SONGS = ["sdq", "vdoninja", "image", "radio", "twitch", "mpegts", "mixcloud", "owncast"];
  var SONG_SITES = ["beatsaver", "soundcloud", "audiomack", "audius", "hayasaka", "monochrome", "amhook"];
  var SOUND_FILE = /\.(mp3|m4a|ogg|oga|opus|wav|flac|aac)$/i;
  var NEXT_EARLY_MS = 6e3;
  var RETRY_MS = 15e3;
  var MAX_TRIES = 4;
  function wantsLyrics(video, mode, karaoke) {
    if (!video || !video.link || !video.title || video.live || !mode || mode === "off") return false;
    const media = window.MediaSources ? window.MediaSources.detect(video.link) : null;
    const type = media ? media.type || "" : "";
    if (NOT_SONGS.includes(type)) return false;
    const sound = type === "file" && SOUND_FILE.test(video.link.split(/[?#]/)[0]);
    return mode === "on" || SONG_SITES.includes(type) || karaoke && (sound || !HAS_WORDS.test(video.title));
  }
  function lyricsAt(song, ms) {
    const lines = song.lines;
    let at = -1;
    while (at + 1 < lines.length && lines[at + 1][0] <= ms) at++;
    const current = at >= 0 && ms < lines[at][1] ? lines[at] : null;
    const after = lines[at + 1];
    const next = after && (current || after[0] - ms <= NEXT_EARLY_MS) ? after[2] : "";
    const name = song.track.toLowerCase().includes(song.artist.toLowerCase()) ? song.track : `${song.artist} - ${song.track}`;
    const credit = at < 0 ? `♪ ${name} (lyrics from ${song.from || "LRCLIB"})` : "";
    if (!current && !next && !credit) return null;
    let sung = -1;
    if (current && current[3]) {
      sung = 0;
      for (const w of current[3]) if (w[0] <= ms) sung += w[1].length;
      sung = Math.min(sung, current[2].length);
    }
    return { line: current ? current[2] : "", sung, next, credit };
  }
  var LyricsFeed = class {
    /** `base`: the server's address, as the world's own page is on another site. `onLoad`: called once lyrics come, or none do. */
    constructor(base, onLoad) {
      this.base = base;
      this.onLoad = onLoad;
      this.key = "";
      this.song = null;
      this.offset = 0;
      this.tries = 0;
      this.looked = false;
    }
    /** The video playing now, or null when it shows no lyrics. Looks its lyrics up when it's a new one. */
    follow(video) {
      const chosen = video && video.lyrics || {};
      this.offset = Number(chosen.offset) || 0;
      const key = video ? JSON.stringify([video.link, video.title, video.duration || 0, chosen.id || 0]) : "";
      if (key === this.key) return;
      const same = !!video && !!this.key && JSON.parse(this.key)[0] === video.link;
      this.key = key;
      if (!same) this.song = null;
      this.looked = false;
      this.tries = 0;
      clearTimeout(this.timer);
      if (video) this.load(video, chosen.id);
    }
    load(video, id) {
      const key = this.key;
      const query = `title=${encodeURIComponent(video.title || "")}&duration=${Math.round(Number(video.duration) || 0)}`;
      fetch(`${this.base}/api/lyrics?${query}${id ? `&id=${id}` : ""}`).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      }).then((got) => {
        if (this.key !== key) return;
        this.song = got && got.found && Array.isArray(got.lines) ? got : null;
        this.looked = true;
        if (this.onLoad) this.onLoad();
        console.log(this.song ? `[Lyrics] "${got.track}" by ${got.artist} from ${got.from || "LRCLIB"}.` : `[Lyrics] None found for "${video.title}".`);
      }).catch((e) => {
        if (this.key !== key) return;
        console.warn("[Lyrics] Couldn't get the lyrics:", e.message);
        if (++this.tries < MAX_TRIES) this.timer = setTimeout(() => this.load(video, id), RETRY_MS);
      });
    }
    /** Whether the video has lyrics here to show. */
    get ready() {
      return !!this.song;
    }
    /** Whose words they are and the site they're from; null when none were found, undefined until that's known. */
    get source() {
      if (!this.looked) return void 0;
      const s = this.song;
      return s && { id: s.id, track: s.track, artist: s.artist, from: s.from || "LRCLIB" };
    }
    /** What to show at `seconds` into the video. */
    at(seconds) {
      return this.song && Number.isFinite(seconds) ? lyricsAt(this.song, (seconds - this.offset) * 1e3) : null;
    }
    stop() {
      this.key = "";
      this.song = null;
      this.looked = false;
      clearTimeout(this.timer);
    }
  };

  // src/native-video/lyrics.ts
  function lyricsUp(s) {
    return !!s.lyricsFeed && s.lyricsFeed.ready;
  }
  function updateLyrics(s) {
    if (s.destroyed || !s.go || s.lyricsFailed) return;
    const song = s.isPreview() ? s.core.previewVideo : s.currentTrack();
    const want = wantsLyrics(song, s.core.lyrics, s.core.isKaraoke === true);
    if (!s.lyricsFeed) {
      if (!want) return;
      const core = s.core;
      s.lyricsFeed = new LyricsFeed(core.getProtocol && core.hostUrl ? `${core.getProtocol()}://${core.hostUrl}` : "");
    }
    s.lyricsFeed.follow(want && song ? song : null);
    const now = lyricsUp(s) && s.prepared && !s.overlayState() ? s.lyricsFeed.at(s.localTime()) : null;
    const line = now ? now.line || now.credit : "";
    const next = now ? now.next : "";
    const key = `${line}
${next}`;
    if (key === (s.lyricsKey || "\n") || s.lyricsBuilding) return;
    s.lyricsKey = key;
    s.lyricsBuilding = true;
    buildLyrics(s).then((p) => {
      if (!p || s.destroyed) return;
      p.line.text = line;
      p.next.text = next;
      const on = !!(line || next);
      if (typeof p.go.SetActive === "function") p.go.SetActive(on);
      else p.root.SetStyles({ display: on ? "flex" : "none" });
    }).catch((e) => {
      console.warn("[NativeScreen] Couldn't show the lyrics:", e);
      s.lyricsFailed = true;
      if (s.lyricsFeed) s.lyricsFeed.stop();
    }).finally(() => {
      s.lyricsBuilding = false;
    });
  }
  async function buildLyrics(s) {
    if (s.lyricsPanel) return s.lyricsPanel;
    const UIClass = BS.UI || BS.BanterUI;
    if (typeof UIClass !== "function" || !s.go) throw new Error("This client has no UI panels.");
    const [w, h] = s.size();
    const H = Math.round(OVERLAY_W * h / w);
    const scale = w / (OVERLAY_W / 100);
    const go = await s.core.makeObject("FireVPlayer_VideoScreenLyrics", {
      parent: s.go,
      position: new BS.Vector3(0, 0, -9e-3),
      scale: new BS.Vector3(scale, scale, scale)
    });
    if (s.destroyed) {
      s.core.destroyObject(go);
      return null;
    }
    const made = new UIClass(new BS.Vector2(OVERLAY_W, H), false);
    const ui = await go.AddComponent(made) || made;
    if (s.destroyed) return null;
    if (typeof ui.SetBackgroundColor === "function") ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    const { root, line, next } = await makeLyricsLabels(ui, H);
    if (s.destroyed) return null;
    s.lyricsPanel = { go, ui, root, line, next };
    return s.lyricsPanel;
  }
  async function makeLyricsLabels(ui, H) {
    const root = await ui.CreateVisualElement();
    root.SetStyles({
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "flex-end",
      width: "100%",
      height: "100%",
      paddingBottom: `${Math.round(H * 0.05)}px`,
      backgroundColor: "rgba(0, 0, 0, 0)"
    });
    const label = async (size2, color) => {
      const el = await ui.CreateLabel(void 0, root);
      el.SetStyles({
        color,
        backgroundColor: "rgba(0, 0, 0, 0.7)",
        textAlign: "center",
        whiteSpace: "normal",
        maxWidth: "92%",
        fontSize: `${Math.round(H * size2)}px`,
        paddingLeft: `${Math.round(H * 0.02)}px`,
        paddingRight: `${Math.round(H * 0.02)}px`
      });
      el.text = "";
      return el;
    };
    const line = await label(0.07, "#ffd54f");
    const next = await label(0.045, "#dddddd");
    return { root, line, next };
  }

  // src/native-video/captions.ts
  function currentCaption(s) {
    const cues = s.cues || [];
    if (!cues.length || s.core.captions === false || lyricsUp(s) || !s.prepared || s.overlayState()) return "";
    const t = s.localTime() * 1e3;
    let lo = 0;
    let hi = cues.length - 1;
    let at = -1;
    while (lo <= hi) {
      const mid = lo + hi >> 1;
      if (cues[mid][0] <= t) {
        at = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    for (let i = at; i >= 0; i--) {
      if (t < cues[i][0] + Math.max(cues[i][1], 500)) return cues[i][2];
    }
    return "";
  }
  function updateCaptions(s) {
    if (s.destroyed || !s.go || s.captionsFailed) return;
    const text = s.currentCaption();
    if (text === s.captionText) return;
    if (!text && !s.captionPanel) {
      s.captionText = text;
      return;
    }
    if (s.captionBuilding) return;
    s.captionText = text;
    s.captionBuilding = true;
    s.buildCaptions().then((c) => {
      if (!c || s.destroyed) return;
      const now = s.captionText = s.currentCaption();
      try {
        if (c.label.text !== now) c.label.text = now;
      } catch (e) {
      }
      try {
        if (typeof c.go.SetActive === "function") c.go.SetActive(!!now);
        else c.root.SetStyles({ display: now ? "flex" : "none" });
      } catch (e) {
      }
    }).catch((e) => {
      console.warn("[NativeScreen] Couldn't show captions:", e);
      s.captionsFailed = true;
    }).finally(() => {
      s.captionBuilding = false;
    });
  }
  async function buildCaptions(s) {
    if (s.captionPanel) return s.captionPanel;
    const UIClass = BS.UI || BS.BanterUI;
    if (typeof UIClass !== "function" || !s.go) return null;
    const [w, h] = s.size();
    const W = OVERLAY_W;
    const H = Math.round(OVERLAY_W * h / w);
    const scale = w / (W / 100);
    const go = await s.core.makeObject("FireVPlayer_VideoScreenCaptions", {
      parent: s.go,
      position: new BS.Vector3(0, 0, -8e-3),
      scale: new BS.Vector3(scale, scale, scale)
    });
    if (s.destroyed) {
      s.core.destroyObject(go);
      return null;
    }
    const made = new UIClass(new BS.Vector2(W, H), false);
    const ui = await go.AddComponent(made) || made;
    if (s.destroyed) return null;
    if (typeof ui.SetBackgroundColor === "function") ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    const root = await ui.CreateVisualElement();
    root.SetStyles({
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "flex-end",
      width: "100%",
      height: "100%",
      backgroundColor: "rgba(0, 0, 0, 0)"
    });
    const label = await ui.CreateLabel(void 0, root);
    styleCaption(label, H);
    label.text = "";
    if (s.destroyed) return null;
    s.captionPanel = { go, ui, root, label };
    return s.captionPanel;
  }
  function styleCaption(label, H) {
    label.SetStyles({
      color: "#ffffff",
      backgroundColor: "rgba(0, 0, 0, 0.75)",
      textAlign: "center",
      whiteSpace: "normal",
      maxWidth: "86%",
      fontSize: `${Math.round(H * 0.05)}px`,
      paddingLeft: `${Math.round(H * 0.015)}px`,
      paddingRight: `${Math.round(H * 0.015)}px`,
      paddingTop: `${Math.round(H * 6e-3)}px`,
      paddingBottom: `${Math.round(H * 6e-3)}px`,
      marginBottom: `${Math.round(H * 0.06)}px`
    });
  }

  // src/native-video/overlay.ts
  function overlayState(s) {
    if (s.destroyed) return null;
    const preview = s.isPreview();
    const track = preview ? s.core.previewVideo : s.currentTrack();
    const title = track && track.title || "";
    const karaoke = s.core.isKaraoke === true && !preview;
    if (karaoke && s.held()) {
      const left = Math.ceil((s.holdUntil - performance.now()) / 1e3);
      const singer = track && track.user && track.user.name;
      const big = left <= COUNTDOWN_NUMBERS_S ? String(Math.max(1, left)) : "";
      return {
        key: `k|${big}|${title}|${singer || ""}`,
        karaoke: true,
        top: singer ? `Now singing: ${singer}` : "",
        big,
        bottom: big ? title : `Get ready
${title}`
      };
    }
    const notice = typeof s.core.currentNotice === "function" ? s.core.currentNotice() : "";
    if (!s.prepared) return { key: `l|${title}|${karaoke}|${notice}`, karaoke, top: notice, big: "Loading...", bottom: title };
    if (s.held()) return { key: `w|${title}`, karaoke, top: "", big: "Starting soon", bottom: "Waiting for everyone to load it" };
    return null;
  }
  function updateOverlay(s) {
    if (s.destroyed || !s.go || s.overlayDone) return;
    const want = s.overlayState();
    const key = want ? want.key : "";
    if (key === s.overlayKey) return;
    if (!want && !s.overlay) {
      s.overlayKey = key;
      return;
    }
    if (s.overlayBuilding) return;
    s.overlayKey = key;
    if (!want) {
      s.showOverlay(false);
      return;
    }
    s.overlayBuilding = true;
    s.buildOverlay().then((o) => {
      if (!o || s.destroyed) return;
      if (s.overlayDone) {
        s.showOverlay(false);
        return;
      }
      const now = s.overlayState();
      if (!now || now.key !== want.key) {
        s.overlayKey = void 0;
        s.showOverlay(false);
        return;
      }
      const set = (el, text) => {
        try {
          if (el.text !== text) el.text = text;
        } catch (e) {
        }
      };
      set(o.top, want.top);
      set(o.big, want.big);
      set(o.bottom, want.bottom);
      try {
        o.root.SetStyles({ backgroundColor: want.karaoke ? "rgba(40, 12, 80, 0.94)" : "rgba(0, 0, 0, 0.78)" });
        o.big.SetStyles({
          fontSize: /^\d$/.test(want.big) ? `${Math.round(o.h * 0.45)}px` : `${Math.round(o.h * 0.12)}px`,
          color: /^\d$/.test(want.big) ? "#00e5ff" : "#ffffff"
        });
      } catch (e) {
      }
      s.showOverlay(true);
    }).catch((e) => {
      console.warn("[NativeScreen] Couldn't show the words over the screen:", e);
      s.overlayFailed = true;
    }).finally(() => {
      s.overlayBuilding = false;
    });
  }
  async function buildOverlay(s) {
    if (s.overlay) return s.overlay;
    if (s.overlayFailed) return null;
    const UIClass = BS.UI || BS.BanterUI;
    if (typeof UIClass !== "function" || !s.go) return null;
    const [w, h] = s.size();
    const W = OVERLAY_W;
    const H = Math.round(OVERLAY_W * h / w);
    const scale = w / (W / 100);
    const go = await s.core.makeObject("FireVPlayer_VideoScreenWords", {
      parent: s.go,
      position: new BS.Vector3(0, 0, -0.01),
      scale: new BS.Vector3(scale, scale, scale)
    });
    if (s.destroyed) {
      s.core.destroyObject(go);
      return null;
    }
    const made = new UIClass(new BS.Vector2(W, H), false);
    const ui = await go.AddComponent(made) || made;
    if (s.destroyed) return null;
    if (typeof ui.SetBackgroundColor === "function") ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    const root = await ui.CreateVisualElement();
    root.SetStyles({
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      width: "100%",
      height: "100%",
      backgroundColor: "rgba(0, 0, 0, 0.78)"
    });
    const label = async (styles) => {
      const el = await ui.CreateLabel(void 0, root);
      el.SetStyles(
        Object.assign(
          {
            color: "#ffffff",
            backgroundColor: "rgba(0,0,0,0)",
            textAlign: "center",
            whiteSpace: "normal",
            maxWidth: "90%"
          },
          styles
        )
      );
      el.text = "";
      return el;
    };
    const top = await label({ fontSize: `${Math.round(H * 0.08)}px`, color: "#ffd54f", fontWeight: "bold" });
    const big = await label({ fontSize: `${Math.round(H * 0.12)}px`, fontWeight: "bold" });
    const bottom = await label({
      fontSize: `${Math.round(H * 0.055)}px`,
      color: "#dddddd",
      marginTop: `${Math.round(H * 0.02)}px`
    });
    if (s.destroyed) return null;
    s.overlay = { go, ui, root, top, big, bottom, h: H };
    return s.overlay;
  }
  function showOverlay(s, on) {
    const o = s.overlay;
    if (!o || o.shown === on) return;
    o.shown = on;
    try {
      if (typeof o.go.SetActive === "function") o.go.SetActive(on);
      else o.root.SetStyles({ display: on ? "flex" : "none" });
    } catch (e) {
    }
  }

  // src/native-video/picture.ts
  function size(s) {
    if (s.bilibili) return [SCREEN_WIDTH_M, SCREEN_WIDTH_M * 9 / 16];
    const parts = String(s.core.params["native-screen-size"] || "").trim().split(/\s+/).map(Number);
    return parts.length === 2 && parts.every((n) => n > 0) ? [parts[0], parts[1]] : DEFAULT_SIZE;
  }
  function pageScale(width) {
    const k = SCREEN_WIDTH_M * SCREEN_PIXELS_PER_M / width;
    return new BS.Vector3(k, k, 1);
  }
  function applyResolution(s) {
    const component = s.vp && "component" in s.vp ? s.vp.component : null;
    if (!s.bilibili || !component) return;
    const [w, h] = s.core.screenPageSize();
    if (s.pageSize && s.pageSize[0] === w) return;
    s.pageSize = [w, h];
    component.pageWidth = w;
    component.pageHeight = h;
    try {
      if (s.pageGo && typeof s.pageGo.SetLocalScale === "function") s.pageGo.SetLocalScale(s.pageScale(w));
    } catch (e) {
    }
  }
  function checkSize(s) {
    if (s.youtubeId || s.bilibili || typeof document === "undefined") return;
    const el = document.createElement("video");
    s.stopSizeCheck = () => {
      s.stopSizeCheck = null;
      clearTimeout(timer);
      el.onloadedmetadata = el.onerror = null;
      el.removeAttribute("src");
      el.load();
    };
    const stop = () => {
      if (s.stopSizeCheck) s.stopSizeCheck();
    };
    const timer = setTimeout(stop, PREPARE_TIMEOUT_MS);
    el.onerror = stop;
    el.onloadedmetadata = () => {
      const w = el.videoWidth;
      const h = el.videoHeight;
      stop();
      if (s.destroyed || s.warned || s.wentToBrowser || !(w > MAX_PICTURE_W || h > MAX_PICTURE_H)) return;
      s.warned = true;
      console.warn(
        `[NativeScreen] ${s.link} is ${w}x${h}, bigger than the world's video player takes (${MAX_PICTURE_W}x${MAX_PICTURE_H}), so the browser plays it.`
      );
      s.toBrowser("too big");
    };
    el.preload = "metadata";
    el.muted = true;
    el.src = s.link;
  }
  function textureId(s) {
    if (s.vp && "textureId" in s.vp && typeof s.vp.textureId === "function") return s.prepared ? s.vp.textureId() : null;
    const id = s.vp && "unityId" in s.vp ? s.vp.unityId : void 0;
    return s.prepared && id != null && id !== "" ? `asset_video_${id}` : null;
  }
  function secondScreenPicture(s) {
    if (s.overlayDone) return null;
    const st = s.overlayState();
    if (!st) return null;
    if (st.key.startsWith("k|")) return /^[1-3]$/.test(st.big) ? `SecondScreenCount${st.big}.png` : "SecondScreenGetReady.png";
    return st.key.startsWith("w|") ? "SecondScreenStarting.png" : "SecondScreenLoading.png";
  }
  function updateSecondScreens(s) {
    if (s.destroyed) return;
    const picture = s.secondScreenPicture();
    if (picture === s.secondScreenShown) return;
    s.secondScreenShown = picture;
    s.core.syncSecondScreens();
  }

  // src/native-video/types.ts
  function isPageVideo(vp) {
    return typeof vp.read === "function";
  }
  function isPagePlayControl(vp) {
    return typeof vp.setPlaying === "function";
  }

  // src/native-video/polling.ts
  function startPolling(s) {
    s.state = { isPrepared: false, isPlaying: false, duration: 0 };
    s.lastRaw = s.vp.time;
    s.pollTimer = setInterval(() => s.poll(), POLL_MS);
    s.syncTimer = setInterval(() => {
      if (s.autoSync && !s.wantPaused) s.requestSync(false);
    }, SYNC_EVERY_MS);
  }
  async function readState(s) {
    const vp = s.vp;
    const P = BS.PN || BS.PropertyName;
    if (!vp || !P && !isPageVideo(vp)) return;
    const st = s.state;
    const get = (name) => {
      if (isPageVideo(vp)) return Promise.resolve(vp.read(name));
      if (typeof vp.GetProperty !== "function") return Promise.resolve(vp[name]);
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(void 0), GET_TIMEOUT_MS);
        const done = (v) => {
          clearTimeout(timer);
          resolve(v);
        };
        try {
          Promise.resolve(vp.GetProperty(P[name])).then(done, () => done(void 0));
        } catch (e) {
          done(void 0);
        }
      });
    };
    const names = ["isPlaying"];
    if (!st.isPrepared) names.push("isPrepared");
    if (!(st.duration > 0) && (s.durationTries || 0) < DURATION_TRIES) {
      names.push("duration");
      if (s.prepared) s.durationTries = (s.durationTries || 0) + 1;
    }
    if (P && P.failure != null && !st.isPlaying) names.push("failure");
    const values = await Promise.all(names.map(get));
    if (s.destroyed || vp !== s.vp) return;
    const said = names.map((n, i) => `${n} ${values[i]}`).join(", ");
    if (said !== s.lastSaid) {
      s.lastSaid = said;
      s.trace(`Unity says ${said} (time ${vp.time})`);
    }
    names.forEach((n, i) => {
      const v = values[i];
      if (v === void 0 || v === null) return;
      if (n === "duration") {
        const d = Number(v);
        st.duration = Number.isFinite(d) && d > 0 ? d : 0;
      } else if (n === "failure") {
        st.failure = typeof v === "string" ? v : "";
      } else {
        st[n] = v === true || v === "true" || v === 1;
      }
    });
    const isPlaying = names.indexOf("isPlaying");
    const reported = isPlaying >= 0 && values[isPlaying] !== void 0 && values[isPlaying] !== null;
    if (isPageVideo(vp)) {
      if (vp.reported && vp.reported.ended && s.endedAt == null && !s.wantPaused) s.endedAt = s.localTimeAt(true);
      else if (reported && st.isPlaying) s.seenPlaying = true;
      return;
    }
    if (reported && st.isPlaying) s.seenPlaying = true;
    else if (reported && s.seenPlaying && !s.wantPaused && s.endedAt == null && (!s.youtubeId || s.duration() > 0 && s.localTimeAt(true) >= s.duration() - 3)) {
      s.endedAt = s.localTimeAt(true);
    }
  }
  function movedSinceRead(s, now) {
    const vp = s.vp;
    if (!vp || s.lastRaw == null || vp.time === s.lastRaw) return false;
    const step = Number(vp.time) - Number(s.lastRaw);
    const since = s.lastTimeAt != null ? (now - s.lastTimeAt) / 1e3 : 1;
    return step >= 0.5 && step <= since + 1.5;
  }
  async function poll(s) {
    if (!s.vp || s.destroyed || s.polling) return;
    s.polling = true;
    try {
      await s.readState();
    } finally {
      s.polling = false;
    }
    const vp = s.vp;
    if (!vp || s.destroyed) return;
    const reason = s.warned || s.wentToBrowser ? "" : s.sdkFailure();
    if (reason && typeof s.core.playFileInBrowser === "function") {
      s.playerFailed(reason);
      return;
    }
    const now = performance.now();
    if (vp.time !== s.lastRaw) {
      s.trace(`Unity's time ${s.lastRaw} -> ${vp.time}`);
      const step = Number(vp.time) - Number(s.lastRaw);
      const since = s.lastTimeAt != null ? (now - s.lastTimeAt) / 1e3 : 1;
      const meantToPlay = !s.wantPaused && !(s.held() && !s.warming);
      if (meantToPlay && s.movedSinceRead(now)) {
        s.lastAdvancedAt = now;
        if (s.youtubeId && !s.held() && !s.warming) s.playedOnce = true;
        if (s.youtubeId && !s.held() && s.tracks) {
          const played = s.core.ytAudioPlayed = s.core.ytAudioPlayed || /* @__PURE__ */ new Map();
          played.delete(s.youtubeId);
          played.set(
            s.youtubeId,
            s.tracks.audio || (s.tracks.audioTracks && s.tracks.audioTracks.length ? UNLABELLED_AUDIO : "")
          );
          while (played.size > 50) {
            const oldest = played.keys().next().value;
            if (oldest !== void 0) played.delete(oldest);
          }
        }
        if (s.youtubeId && !s.soundSettled && !s.held()) {
          s.soundSettled = true;
          if (typeof s.core.youtubeSoundSettled === "function") {
            s.core.youtubeSoundSettled(s.youtubeId, true, s.soundTrial);
          }
        }
      }
      if (s.lastRaw != null && step > 0 && step <= since + 1.5 && !s.wantPaused && !s.held()) {
        s.playedMs = (s.playedMs || 0) + step * 1e3;
        const stalled = (since - step) * 1e3 >= STALL_MS && s.lastTimeAt != null && (s.lastPlayPauseAt || -Infinity) < s.lastTimeAt;
        const before = stalled ? 0 : s.smoothMs || 0;
        s.smoothMs = stalled ? 0 : before + step * 1e3;
        if (s.youtubeId && before < SMOOTH_PLAY_MS && s.smoothMs >= SMOOTH_PLAY_MS && typeof s.core.youtubeNativePlayed === "function") {
          s.core.youtubeNativePlayed();
        }
      }
      s.lastRaw = vp.time;
      s.lastTimeAt = now;
      s.baseTime = Number(vp.time) || 0;
      s.baseAt = now;
      s.lastMovedAt = now;
    }
    const page = isPageVideo(vp);
    const st = s.state;
    if (!s.prepared && (st.isPrepared || !page && (st.duration > 0 || Number(vp.time) > 0))) {
      s.prepared = true;
      s.trace(`prepared (isPrepared ${st.isPrepared}, duration ${st.duration}, time ${vp.time})`);
      s.core.syncSecondScreens();
      s.reportDuration();
      s.requestSync(true);
      s.reportReadySoon();
      if (s.youtubeId && !s.wantPaused && !s.held() && (!s.isPreview() || s.soundTrial || s.audioOnce != null)) {
        s.watchStart(performance.now(), 0);
      }
      if (s.isDefault && (s.startPending || s.defaultStart > 0)) {
        s.startPending = false;
        s.seek(s.defaultStart);
      } else if (s.startPending && s.isPreview()) {
        s.startPending = false;
        s.seek(s.localStart);
      }
    }
    const u = typeof MediaSources !== "undefined" && MediaSources.parseUrl ? MediaSources.parseUrl(String(s.link)) : null;
    const webm = !!u && /\.webm$/i.test(u.pathname);
    const timeout = s.youtubeId ? YOUTUBE_PREPARE_TIMEOUT_MS : webm ? WEBM_PREPARE_TIMEOUT_MS : PREPARE_TIMEOUT_MS;
    if (!s.prepared && now - s.startedAt > timeout && !s.warned) {
      s.warned = true;
      console.warn(`[NativeScreen] ${s.link} hasn't loaded after ${timeout / 1e3}s.`);
      if (s.youtubeId && s.m) s.logSeen();
      if (s.retryEarlierSound()) return;
      if (typeof s.core.playFileInBrowser === "function") s.toBrowser("not loaded in time");
      else {
        s.core.showToast(
          "This file won't load on the world's video player. The link may be wrong, or the format unsupported.",
          8e3
        );
      }
    }
    if (s.youtubeId && s.m && !s.prepared && !s.warned && s.madeAt != null) {
      s.ipChecks = s.ipChecks || 0;
      if (s.ipChecks < IP_CHECKS_MS.length && now - s.madeAt > IP_CHECKS_MS[s.ipChecks]) {
        s.ipChecks++;
        s.checkAddresses().then((mismatch) => {
          if (!mismatch || s.destroyed || s.warned || s.prepared) return;
          s.warned = true;
          s.toBrowser("ip mismatch");
        });
      }
    }
    if (s.prepared) {
      if (!s.durationReported) s.reportDuration();
      s.warmUp();
      s.applyPaused();
      if (s.youtubeId) s.watchStalls(now);
    }
  }
  function duration(s) {
    return s.state && s.state.duration > 0 ? s.state.duration : 0;
  }
  function playing(s) {
    return !!(s.vp && s.state && s.state.isPlaying);
  }
  function localTime(s) {
    return s.localTimeAt(s.playing());
  }
  function localTimeAt(s, isPlaying) {
    if (s.endedAt != null) return s.endedAt;
    const t = s.baseTime + (isPlaying ? (performance.now() - s.baseAt) / 1e3 : 0);
    const d = s.duration();
    return d ? Math.min(t, d) : t;
  }
  function isPreview(s) {
    return s.isDefault || !!(s.core.previewVideo && s.core.previewVideo.link === s.link);
  }
  function reportDuration(s) {
    if (s.karaokeUrl || s.isPreview()) return;
    const d = s.duration();
    if (!d) return;
    s.durationReported = true;
    const track = s.currentTrack();
    if (track && track.link === s.link && !track.duration) {
      s.core.sendMessage({ path: Commands.MEDIA_DURATION, data: { link: s.link, duration: d, native: true } });
    }
  }
  function currentTrack(s) {
    const p = s.core.player;
    return p && Array.isArray(p.playlist) ? p.playlist[p.currentTrack] : null;
  }
  function reportReadySoon(s) {
    if (s.isPreview()) return;
    clearTimeout(s.readyTimer);
    const standalone = typeof s.core.isStandaloneDevice === "function" && s.core.isStandaloneDevice();
    const start = s.core.player ? Number(s.core.player.lastStartTime) : NaN;
    const send = () => {
      if (s.destroyed || !s.prepared || s.isPreview()) return;
      const track = s.currentTrack();
      if (!track || track.link !== s.link) return;
      const now = s.core.player ? Number(s.core.player.lastStartTime) : NaN;
      if (Number.isFinite(start) && now !== start) return;
      if (!s.core.sendMessage({
        path: Commands.TRACK_READY,
        data: Object.assign({ link: s.link, native: true }, Number.isFinite(start) ? { start } : {})
      })) {
        s.readyTimer = setTimeout(send, 1e3);
      }
    };
    s.readyTimer = setTimeout(send, standalone ? SETTLE_STANDALONE_MS : SETTLE_MS);
  }
  function hasPlayed(s) {
    return s.previewed || s.prepared && !s.warming && (s.endedAt != null || s.localTime() > 0.5);
  }

  // src/native-video/second-words.ts
  var MAX_SECOND_SCREENS = 8;
  var SAME_SIZE = 0.05;
  var BOUNDS_WAIT_MS = 4e3;
  function updateSecondWords(s) {
    if (s.destroyed || !s.core.secondScreens) return;
    const [line, next] = s.lyricsFailed ? ["", ""] : (s.lyricsKey || "\n").split("\n");
    const caption = s.captionsFailed ? "" : s.captionText || "";
    const key = JSON.stringify([line, next, caption]);
    const all = s.secondWords || (s.secondWords = /* @__PURE__ */ new Map());
    let used = 0;
    all.forEach((w, m) => {
      if (!w.refused && !(m.gameObject && m.gameObject.destroyed)) used++;
    });
    s.core.secondScreens.forEach((material) => {
      let words = all.get(material);
      if (!words) {
        if (!(line || next || caption) || used >= MAX_SECOND_SCREENS) return;
        const made = words = { shown: "" };
        all.set(material, made);
        used++;
        makePanel(s, material, made).catch((e) => console.warn("[NativeScreen] Couldn't put the words on a second screen:", e)).then(() => {
          if (made.root || s.destroyed) return;
          made.refused = true;
          updateSecondWords(s);
        });
      }
      if (!words.root || !words.go || words.shown === key) return;
      words.shown = key;
      try {
        setLabel(words.line, line);
        setLabel(words.next, next);
        setLabel(words.caption, caption);
        const on = !!(line || next || caption);
        if (typeof words.go.SetActive === "function") words.go.SetActive(on);
        else words.root.SetStyles({ display: on ? "flex" : "none" });
      } catch (e) {
        console.warn("[NativeScreen] Couldn't change the words on a second screen:", e);
      }
    });
  }
  function removeSecondWords(s) {
    if (!s.secondWords) return;
    s.secondWords.forEach((words) => {
      if (words.go) s.core.destroyObject(words.go);
    });
    s.secondWords.clear();
  }
  function setLabel(label, text) {
    if (!label) return;
    label.text = text;
    label.SetStyles({ display: text ? "flex" : "none" });
  }
  function sizeOf(go) {
    const ct = BS.CT && BS.CT.BanterPlane;
    const plane = ct != null && go.GetComponent ? go.GetComponent(ct) : null;
    const w = plane ? Number(plane.width) : 0;
    const h = plane ? Number(plane.height) : 0;
    return w > 0 && h > 0 ? { w, h, sure: true } : { w: 1, h: 1, sure: false };
  }
  async function boundsOf(go) {
    if (typeof go.GetBounds !== "function") return null;
    const got = await Promise.race([
      go.GetBounds(),
      new Promise((resolve) => setTimeout(() => resolve(null), BOUNDS_WAIT_MS))
    ]);
    const size2 = got && got.size;
    return size2 ? [size2.x, size2.y, size2.z] : null;
  }
  async function makePanel(s, material, words) {
    const screen = material.gameObject;
    const UIClass = BS.UI || BS.BanterUI;
    if (typeof UIClass !== "function" || !screen || screen.destroyed) return;
    const { w, h, sure } = sizeOf(screen);
    const before = sure ? null : await boundsOf(screen);
    if (s.destroyed || !sure && !before) return;
    const scale = screen.transform && screen.transform.localScale;
    const shape = scale && scale.x && scale.y ? Math.abs(h * scale.y / (w * scale.x)) : h / w;
    const H = Math.round(OVERLAY_W * shape);
    const go = await s.core.makeObject("FireVPlayer_SecondScreenWords", {
      parent: screen,
      position: new BS.Vector3(0, 0, -9e-3),
      scale: new BS.Vector3(w * 100 / OVERLAY_W, h * 100 / H, 1)
      // a panel is 100 pixels per metre
    });
    const gone = () => {
      if (!s.destroyed) return false;
      s.core.destroyObject(go);
      return true;
    };
    if (gone()) return;
    words.go = go;
    const made = new UIClass(new BS.Vector2(OVERLAY_W, H), false);
    const ui = await go.AddComponent(made) || made;
    if (gone()) return;
    if (typeof ui.SetBackgroundColor === "function") ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
    if (!sure) {
      const now = await boundsOf(go);
      if (gone()) return;
      const most = Math.max(...before);
      if (!now || !now.every((n, i) => Math.abs(n - before[i]) <= most * SAME_SIZE)) {
        words.go = void 0;
        s.core.destroyObject(go);
        console.log(`[NativeScreen] No lyrics or captions on the second screen "${screen.name || ""}": it isn't a flat rectangle.`);
        return;
      }
    }
    const { root, line, next } = await makeLyricsLabels(ui, H);
    const caption = await ui.CreateLabel(void 0, root);
    styleCaption(caption, H);
    caption.SetStyles({ marginBottom: "0px" });
    if (gone()) return;
    Object.assign(words, { root, line, next, caption });
  }

  // src/native-video/am-hook.ts
  var AM_HOOK_SCRIPT = `(function () {
  if (window.__fvpBili || !document.body) return;
  var want, started = false, seekN = 0, toggled = -Infinity, blocked = '';
  function send(o) {
    o.from = 'fvp-bili';
    if (window.O && window.O.sendMessage) window.O.sendMessage('app', JSON.stringify(o));
  }
  function update() {
    if (!want) return;
    var bar = document.querySelector('#player');
    if (!bar) return;
    var volume = bar.querySelector('.volume');
    var target = want.play ? want.volume : 0;
    if (volume && Math.abs(Number(volume.value) - target) > 0.005) {
      volume.value = String(target);
      volume.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (!started) {
      var start = document.querySelector('#play-best');
      if (!start || start.disabled) return;
      started = true;
      start.click();
    }
    var toggle = bar.querySelector('.player-toggle'), slider = bar.querySelector('.seek');
    if (!toggle || !slider) return;
    var dur = Number(slider.getAttribute('aria-valuemax'));
    var state = toggle.getAttribute('data-state');
    if (!(dur > 0) || (state !== 'pause' && state !== 'play')) return;
    var fill = slider.querySelector('.seek-fill');
    var pct = fill && parseFloat(fill.style.width);
    var t = typeof pct === 'number' && isFinite(pct) ? pct * dur / 100 : Number(slider.getAttribute('aria-valuenow'));
    var paused = state === 'play';
    if (want.seekN > seekN) {
      var box = slider.getBoundingClientRect();
      if (box.width > 0) {
        var pos = Math.max(0, Math.min(1, want.seek / dur));
        ['pointerdown', 'pointerup'].forEach(function (type) {
          slider.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0,
            clientX: box.left + box.width * pos, clientY: box.top + box.height / 2 }));
        });
        seekN = want.seekN;
        return;
      }
    }
    var ended = paused && t >= dur - 0.25;
    if (!paused || !want.play) blocked = '';
    if (!ended && paused === want.play && performance.now() - toggled > 1500) {
      toggled = performance.now();
      toggle.click();
      if (paused) blocked = 'Play';
    }
    send({ type: 'state', ready: true, t: t, dur: dur, paused: paused, ended: ended, seekN: seekN, blocked: blocked });
  }
  var cover = document.createElement('div');
  cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:transparent';
  cover.addEventListener('click', function () { toggled = -Infinity; update(); });
  document.body.appendChild(cover);
  window.__fvpBili = { set: function (w) { want = w; update(); } };
  setInterval(update, 500);
  send({ type: 'hello' });
})();`;

  // src/native-video/page-video.ts
  function bilibiliEmbed(media) {
    const id = String(media.id || "");
    const key = /^av/i.test(id) ? `aid=${id.slice(2)}` : `bvid=${encodeURIComponent(id)}`;
    return `https://player.bilibili.com/player.html?${key}&p=${media.part || 1}&autoplay=0&danmaku=0&high_quality=1`;
  }
  function audiomackEmbed(media) {
    return `https://audiomack.com/embed/${String(media.id || "").replace("/", "/song/")}`;
  }
  var PageVideo = class {
    constructor(go, component, volume, play, type = "bilibili") {
      this.script = type === "amhook" ? AM_HOOK_SCRIPT : type === "audiomack" ? AUDIOMACK_SCRIPT : BILIBILI_SCRIPT;
      this.go = go;
      this.component = component;
      this.want = { play: !!play, volume: Number(volume) || 0, seek: 0, seekN: 0 };
      this.reported = { ready: false, t: 0, dur: 0, paused: true, ended: false };
      this.t = 0;
      this.seekAt = -Infinity;
      this.scriptIn = false;
      this.clickedAt = -Infinity;
      this.hellos = 0;
      go.On("browser-message", (e) => this.onMessage(e));
      this.tick();
    }
    get time() {
      return this.t;
    }
    set time(t) {
      this.t = Math.max(0, Number(t) || 0);
      this.want.seek = this.t;
      this.want.seekN++;
      this.seekAt = performance.now();
      this.reported.ended = false;
      this.push();
    }
    get volume() {
      return this.want.volume;
    }
    set volume(v) {
      this.want.volume = Math.max(0, Math.min(1, Number(v) || 0));
      this.push();
    }
    /** Plays if it says it's paused, and pauses if it says it's playing (as the world's player does). */
    PlayToggle() {
      this.setPlaying(!this.read("isPlaying"));
    }
    /** Asks the page to play or pause, whatever it last reported (applyPaused uses this). */
    setPlaying(play) {
      this.want.play = !!play;
      this.push();
    }
    /** Whether it's been asked to play. */
    wants() {
      return this.want.play;
    }
    WatchProperties() {
    }
    /** What readState asks for: isPlaying, isPrepared or duration. */
    read(name) {
      const r = this.reported;
      if (name === "isPlaying") return r.ready && !r.paused && !r.ended;
      if (name === "isPrepared") return r.ready;
      if (name === "duration") return r.dur;
      return void 0;
    }
    /** The page's picture as a texture second screens (and so the Video Walls) can show. */
    textureId() {
      const id = this.component && this.component.unityId;
      return id != null && id !== "" ? `asset_browser_${id}` : null;
    }
    run(scripts) {
      if (this.destroyed) return;
      const actions = scripts.map((s) => ({ actionType: "runscript", strParam1: s }));
      try {
        if (this.component.RunActions) this.component.RunActions(JSON.stringify({ actions }));
      } catch (e) {
      }
    }
    setScript() {
      return `window.__fvpBili&&window.__fvpBili.set(${JSON.stringify(this.want)})`;
    }
    push() {
      this.run([this.setScript()]);
    }
    /** The whole script until the page says it has it, then what's wanted (and whether it's lost it). */
    tick() {
      if (this.destroyed) return;
      const scripts = [];
      if (!this.scriptIn) scripts.push(this.script);
      scripts.push(
        `window.__fvpBili?window.__fvpBili.set(${JSON.stringify(this.want)}):(window.O&&O.sendMessage&&O.sendMessage('app','{"from":"fvp-bili","type":"gone"}'))`
      );
      this.run(scripts);
      this.timer = setTimeout(() => this.tick(), this.scriptIn ? 2e3 : 1e3);
    }
    onMessage(e) {
      let raw = e && e.detail;
      if (typeof raw === "string") {
        try {
          raw = JSON.parse(raw);
        } catch (err) {
          return;
        }
      }
      if (!raw || typeof raw !== "object") return;
      const msg = raw;
      if (msg.from !== "fvp-bili" || this.destroyed) return;
      if (msg.type === "hello") {
        this.scriptIn = true;
        this.push();
        if (this.hellos++ && typeof this.onFresh === "function") this.onFresh();
        return;
      }
      if (msg.type === "gone") {
        this.scriptIn = false;
        return;
      }
      if (msg.type !== "state") return;
      const r = this.reported;
      r.ready = msg.ready === true;
      r.dur = Number(msg.dur) > 0 ? Number(msg.dur) : 0;
      r.paused = msg.paused !== false;
      r.ended = msg.ended === true && Number(msg.seekN) === this.want.seekN;
      const t = Number(msg.t);
      if (Number.isFinite(t) && (performance.now() - this.seekAt > 1500 || Math.abs(t - this.want.seek) < 1.5)) {
        this.t = Math.max(0, t);
      }
      if (msg.blocked && this.want.play && r.paused && performance.now() - this.clickedAt > 4e3) {
        this.clickedAt = performance.now();
        console.log(`[NativeScreen] The page couldn't start playing (${msg.blocked}), so it gets a click.`);
        const [w, h] = [Number(this.component.pageWidth) || 1280, Number(this.component.pageHeight) || 720];
        try {
          if (this.component.RunActions) {
            this.component.RunActions(
              JSON.stringify({
                actions: [{ actionType: "click2d", numParam1: Math.round(w / 2), numParam2: Math.round(h / 2) }]
              })
            );
          }
        } catch (err) {
        }
      }
    }
    destroy() {
      this.destroyed = true;
      clearTimeout(this.timer);
    }
  };

  // src/native-video/setup.ts
  function trace(s, what) {
    if (performance.now() > s.traceUntil) return;
    console.log(`[NativeScreen] +${((performance.now() - s.traceFrom) / 1e3).toFixed(2)}s ${what}`);
  }
  async function create(s) {
    const core = s.core;
    if (!core.inWorld()) throw new Error("No BS SDK scene.");
    if (s.bilibili ? !(BS.Browser || BS.BanterBrowser) : !(BS.VideoPlayer || BS.BanterVideoPlayer)) {
      throw new Error("No BS SDK video player or browser.");
    }
    const u = typeof MediaSources !== "undefined" && MediaSources.parseUrl ? MediaSources.parseUrl(String(s.link)) : null;
    if (s.youtubeId && typeof core.youtubeSoundTrial === "function") s.soundTrial = core.youtubeSoundTrial(s.youtubeId);
    const limit = s.youtubeId ? YOUTUBE_PREPARE_TIMEOUT_MS : !!u && /\.webm$/i.test(u.pathname) ? WEBM_PREPARE_TIMEOUT_MS : PREPARE_TIMEOUT_MS;
    s.setupTimer = setTimeout(() => {
      if (s.destroyed || s.vp || s.warned) return;
      s.warned = true;
      console.warn(`[NativeScreen] ${s.link} wasn't set up after ${limit / 1e3}s.`);
      if (s.retryEarlierSound()) return;
      s.toBrowser(s.youtubeId ? "not loaded in time" : "setup failed");
    }, Math.max(0, limit - (performance.now() - s.startedAt)));
    s.checkSize();
    const t = core.screenTransform();
    const home = s.findHome();
    const go = s.go = await core.makeObject("FireVPlayer_Music_VideoScreen", {
      parent: home || void 0,
      position: t.position,
      rotation: t.rotation,
      scale: t.scale
    });
    if (s.destroyed || s.warned) {
      core.destroyObject(go);
      if (s.go === go) s.go = null;
      return;
    }
    s.overlayTimer = setInterval(() => {
      s.updateOverlay();
      updateLyrics(s);
      if (lyricsUp(s)) {
        setTimeout(() => {
          updateLyrics(s);
          updateSecondWords(s);
        }, OVERLAY_TICK_MS / 2);
      }
      s.updateCaptions();
      updateSecondWords(s);
      s.updateSecondScreens();
    }, OVERLAY_TICK_MS);
    s.updateOverlay();
    const toBrowser2 = (why) => s.toBrowser(why);
    if (s.bilibili) {
      await s.createPage(go);
      return;
    }
    let url = s.karaokeUrl || s.link;
    if (s.youtubeId) {
      s.maxHeight = core.youtubeMaxHeight();
      let late;
      const left = YOUTUBE_PREPARE_TIMEOUT_MS - (performance.now() - s.startedAt);
      const found = await Promise.race([
        core.youtubeResolver().resolve(s.youtubeId, s.maxHeight, s.startedAt + YOUTUBE_PREPARE_TIMEOUT_MS, s.lookupChoice()),
        new Promise((resolve) => {
          late = setTimeout(() => resolve(null), Math.max(0, left));
        })
      ]);
      clearTimeout(late);
      if (s.destroyed || s.warned) return;
      if (!found) {
        s.warned = true;
        console.warn(`[NativeScreen] ${s.link} wasn't looked up after ${YOUTUBE_PREPARE_TIMEOUT_MS / 1e3}s.`);
        toBrowser2("not loaded in time");
        return;
      }
      if (!found.ok) {
        if (!found.live && !found.shorts && !found.unplayable && s.retryEarlierSound()) return;
        toBrowser2(found.live ? "live" : found.shorts ? "shorts" : found.unplayable ? found.reason : "not loaded in time");
        return;
      }
      s.height = found.height;
      url = found.url;
      s.m = found.m;
      s.cues = Array.isArray(found.cues) ? found.cues : [];
      s.capsReady = !found.capsLate;
      s.lookupN = found.n;
      s.tracks = {
        audioTracks: found.audioTracks || [],
        audio: found.audio || "",
        captionTracks: found.captionTracks || [],
        caption: found.caption || ""
      };
      const askedAudio = s.trackChoice().audio;
      if (askedAudio && askedAudio !== s.tracks.audio) {
        const same = (x, y) => (x === "-" ? "" : x || "") === (y === "-" ? "" : y || "");
        if (s.soundTrial && !same(s.soundTrial.playing, s.tracks.audio) && s.retryEarlierSound()) return;
        if (s.soundTrial) s.soundFailed();
        else {
          if (!core.ytSoundNoticed) core.ytSoundNoticed = /* @__PURE__ */ new Map();
          if (core.ytSoundNoticed.get(s.youtubeId) !== askedAudio) {
            core.ytSoundNoticed.set(s.youtubeId, askedAudio);
            while (core.ytSoundNoticed.size > 50) {
              const oldest = core.ytSoundNoticed.keys().next().value;
              if (oldest !== void 0) core.ytSoundNoticed.delete(oldest);
            }
            core.showToast("That sound didn't load");
          }
        }
      }
      const carry = core.ytCapsCarry;
      if (carry && carry.id === s.youtubeId && core.nativeScreen === s) {
        if (!s.tracks.captionTracks.some((tr) => tr.id === carry.trackId)) core.ytCapsCarry = null;
        else if (carry.trackId !== s.tracks.caption) core.setYouTubeCaptions(carry.trackId, false, true);
        else if (s.capsReady !== false) {
          core.ytCapsCarry = null;
          core.chooseYouTubeTrack(s.youtubeId, "caps", carry.trackId);
        }
      }
      if (core.playlistPanel) core.playlistPanel.renderSoon();
    }
    const [w, h] = s.size();
    await core.addComponent(go, core.bsComponent("Plane", { width: w, height: h }, "BanterPlane", [w, h]));
    await core.addComponent(go, core.bsComponent("Material", { shaderName: "Unlit/Diffuse" }, "BanterMaterial", ["Unlit/Diffuse"]));
    if (s.destroyed || s.warned) return;
    const settings = {
      url,
      volume: s.unityVolume(),
      loop: false,
      playOnAwake: !s.wantPaused && !s.held(),
      skipOnDrop: true,
      waitForFirstFrame: true
    };
    const vp = await core.addComponent(
      go,
      core.bsComponent("VideoPlayer", settings, "BanterVideoPlayer", [
        settings.url,
        settings.volume,
        settings.loop,
        settings.playOnAwake,
        settings.skipOnDrop,
        settings.waitForFirstFrame
      ])
    );
    clearTimeout(s.setupTimer);
    if (s.destroyed || s.warned) return;
    s.vp = vp;
    s.applyVolume();
    s.madeAt = performance.now();
    s.trace(
      `made the player: playOnAwake ${settings.playOnAwake}, volume ${settings.volume}, held ${s.held()}, wantPaused ${s.wantPaused}`
    );
    const P = BS.PN || BS.PropertyName;
    try {
      if (P) vp.WatchProperties([P.time]);
    } catch (e) {
    }
    if (!s.youtubeId) s.startedAt = performance.now();
    s.startPolling();
    console.log(`[NativeScreen] Playing ${s.link}${s.youtubeId ? ` (${s.height}p)` : ""} on the world's video player.`);
  }
  async function createPage(s, go) {
    const core = s.core;
    const [w, h] = core.screenPageSize();
    const holder = s.pageGo = await core.makeObject("FireVPlayer_ScreenPage", {
      parent: go,
      position: new BS.Vector3(0, 0, 0),
      rotation: new BS.Vector3(0, 0, 0),
      scale: s.pageScale(w),
      layer: LAYER_UI
    });
    if (s.destroyed) {
      core.forgetObjects([holder]);
      return;
    }
    const media = s.bilibili;
    const url = media.type === "amhook" ? media.url : media.type === "audiomack" ? audiomackEmbed(media) : bilibiliEmbed(media);
    const mips = core.params["mip-maps"];
    const component = await core.addComponent(
      holder,
      core.bsComponent(
        "Browser",
        { url, pageWidth: w, pageHeight: h, mipMaps: mips, pixelsPerUnit: SCREEN_PIXELS_PER_M },
        "BanterBrowser",
        [url, mips, SCREEN_PIXELS_PER_M, w, h, null]
      )
    );
    if (s.destroyed) return;
    if ("rolloffMode" in component || core.modernSdk()) component.rolloffMode = 0;
    s.pageSize = [w, h];
    clearTimeout(s.setupTimer);
    if (s.destroyed || s.warned) return;
    const pageVp = new PageVideo(holder, component, s.unityVolume(), !s.wantPaused && !s.held(), s.bilibili.type);
    pageVp.onFresh = () => {
      if (!s.destroyed) s.requestSync(true);
    };
    s.vp = pageVp;
    s.applyResolution();
    s.startedAt = performance.now();
    s.startPolling();
    core.applyAudio(true);
    console.log(`[NativeScreen] Playing ${s.link} as the screen's own page (${media.site || (media.type === "audiomack" ? "Audiomack" : "Bilibili")}'s player).`);
  }
  function findHome(s) {
    try {
      const scene = s.core.banterScene();
      const home = Object.values(scene && scene.objects || {}).find(
        (go) => go && String(go.name || "").trim().toLowerCase() === HOME_NAME
      );
      if (home) console.log("[NativeScreen] Playing under the world's video home, so the world can share the picture.");
      return home || null;
    } catch (e) {
      return null;
    }
  }
  function destroy(s) {
    s.destroyed = true;
    clearInterval(s.pollTimer);
    clearInterval(s.syncTimer);
    clearTimeout(s.resumeSyncTimer);
    clearTimeout(s.countdownTimer);
    clearTimeout(s.settleTimer);
    clearTimeout(s.readyTimer);
    clearInterval(s.overlayTimer);
    if (s.lyricsFeed) s.lyricsFeed.stop();
    clearTimeout(s.startTimer === null ? void 0 : s.startTimer);
    clearTimeout(s.rewindTimer);
    clearTimeout(s.setupTimer);
    if (s.stopSizeCheck) s.stopSizeCheck();
    if (s.vp && "destroy" in s.vp && typeof s.vp.destroy === "function") s.vp.destroy();
    s.core.forgetObjects([s.pageGo, s.overlay && s.overlay.go, s.captionPanel && s.captionPanel.go]);
    if (s.lyricsPanel) s.core.forgetObjects([s.lyricsPanel.go]);
    removeSecondWords(s);
    if (s.go) s.core.destroyObject(s.go);
    s.go = null;
    s.vp = null;
  }

  // src/native-video/stalls.ts
  function sdkFailure(s) {
    const said = s.state && s.state.failure || s.vp && s.vp.failure;
    return String(said || "").trim();
  }
  function playerFailed(s, reason) {
    s.warned = true;
    console.warn(
      `[NativeScreen] The SDK's video player stopped ${s.link}: ${reason} (${s.prepared ? `loaded, at ${s.localTimeAt(false).toFixed(1)}s` : "before it loaded"}${s.youtubeId ? `, ${s.height}p` : ""}).`
    );
    if (s.youtubeId && s.m) s.logSeen();
    if (s.retryEarlierSound()) return;
    s.toBrowser("player failed", reason);
  }
  function toBrowser(s, why, reason) {
    if (s.wentToBrowser) return;
    s.wentToBrowser = true;
    s.soundFailed();
    s.overlayDone = true;
    clearInterval(s.overlayTimer);
    s.showOverlay(false);
    if (s.vp && why !== void 0 && ["cut off", "never started", "kept stalling", "not loaded in time"].includes(why)) {
      console.log(
        `[NativeScreen] The SDK's video player gave no reason (${s.vp.failure === void 0 ? "this SDK can't say" : "it reports no failure"}).`
      );
    }
    if (s.core.playFileInBrowser) s.core.playFileInBrowser(s.link, why, reason);
  }
  function watchStalls(s, now) {
    if (s.stallsDone) return;
    if (s.preparedAt == null) s.preparedAt = now;
    if (s.lastMovedAt == null) s.lastMovedAt = now;
    const still = s.stuckFor(now);
    if (still < STALL_MS) {
      s.inStall = false;
      return;
    }
    if (!s.inStall) {
      s.inStall = true;
      s.smoothMs = 0;
      s.stalls = (s.stalls || []).filter((t) => now - t < STALL_WINDOW_MS);
      s.stalls.push(now);
      console.log(`[NativeScreen] Stalling at ${s.height}p (${s.stalls.length} in the last minute).`);
    }
    s.stalls = (s.stalls || []).filter((t) => now - t < STALL_WINDOW_MS);
    const count = Math.max(s.stalls.length, 1);
    if (count >= STALLS || still >= LONG_STALL_MS) {
      s.stallsDone = true;
      const played = (s.playedMs || 0) >= SMOOTH_PLAY_MS;
      s.afterStalls(count === 1 && still >= LONG_STALL_MS && played);
    }
  }
  function stuckFor(s, now) {
    const d = s.duration();
    const preparedAt = s.preparedAt === void 0 ? NaN : s.preparedAt;
    const lastMovedAt = s.lastMovedAt === void 0 ? NaN : s.lastMovedAt;
    const calm = now - Math.max(preparedAt, s.lastPlayPauseAt || -Infinity, s.lastSeekAt || -Infinity) > STALL_GRACE_MS;
    const shouldPlay = calm && !s.wantPaused && !s.held() && s.endedAt == null && !(d && s.localTimeAt(false) >= d - 2);
    return shouldPlay ? now - Math.max(lastMovedAt, s.lastPlayPauseAt || -Infinity, (s.lastSeekAt || -Infinity) + STALL_GRACE_MS) : 0;
  }
  async function afterStalls(s, deadStop) {
    const movedAt = s.lastMovedAt;
    const toggledAt = s.lastPlayPauseAt;
    const soughtAt = s.lastSeekAt;
    const timeWas = s.vp && s.vp.time;
    const run = s.runs;
    const mismatch = await s.checkAddresses();
    if (s.destroyed || s.warned || s.runs !== run) return;
    const changed = s.lastMovedAt !== movedAt || s.lastPlayPauseAt !== toggledAt || s.lastSeekAt !== soughtAt || (s.vp && s.vp.time) !== timeWas;
    if (changed || s.stuckFor(performance.now()) < STALL_MS) {
      console.log(`[NativeScreen] Moving again at ${s.height}p, so it stays as it is.`);
      s.stallsDone = false;
      s.inStall = false;
      return;
    }
    if (mismatch) {
      s.toBrowser("ip mismatch");
      return;
    }
    if (s.retryEarlierSound()) return;
    if (deadStop) {
      console.warn(
        `[NativeScreen] Stopped dead at ${s.height}p after playing smoothly: YouTube likely cut it off, so the browser plays it (no lower quality).`
      );
      s.toBrowser("cut off");
      return;
    }
    if (!s.core.dropYouTubeQuality(s.height)) s.toBrowser("kept stalling");
  }
  async function checkAddresses(s) {
    if (!s.m || !s.core.ytResolver) return false;
    const r = await s.core.ytResolver.seen(s.m);
    if (r && r.mismatch) {
      console.warn(
        `[NativeScreen] ${s.link}: the world's player fetches over IPv4, but YouTube tied this lookup to IPv6, so YouTube refuses it (403).`
      );
      return true;
    }
    return false;
  }
  async function logSeen(s) {
    const r = s.core.ytResolver ? await s.core.ytResolver.seen(s.m) : null;
    const ip = (n) => n === 4 || n === 6 ? `IPv${n}` : "an unknown IP";
    const what = !r ? "the server couldn't be asked whether this lookup's playlists were fetched" : (
      // The server notes only playlists it sent: one it refused (a short name it no longer has,
      // after a restart) leaves no note either.
      !r.seen ? "the server has no playlist for this lookup on record as sent: the world's player didn't ask, or the server refused it" : `this lookup's playlists were fetched over ${ip(r.client)} (by this player, or an earlier one of the same video; the lookup is tied to ${ip(r.bound)})${s.prepared ? "" : ", but the video never loaded from YouTube"}`
    );
    console.warn(`[NativeScreen] ${s.youtubeId}: ${what}.`);
  }

  // src/native-video/sync.ts
  function unityVolume(s) {
    return s.muted || s.warming ? 0 : Math.max(0, Math.min(1, Number(s.volume) / 100 || 0));
  }
  function applyVolume(s) {
    if (!s.vp) return;
    const v = s.unityVolume();
    if (s.vp.volume !== v) s.vp.volume = v;
  }
  function applyPaused(s) {
    const vp = s.vp;
    const page = !!vp && isPagePlayControl(vp);
    if (!vp || !page && !s.prepared) return;
    const now = performance.now();
    if (now - s.lastToggleAt < TOGGLE_COOLDOWN_MS) return;
    const paused = s.wantPaused || s.held() && !s.warming;
    if (paused !== s.lastWantPaused) {
      s.lastWantPaused = paused;
      s.lastPlayPauseAt = now;
    }
    const advancing = (s.lastAdvancedAt || -Infinity) > s.lastToggleAt && now - (s.lastAdvancedAt || -Infinity) < ADVANCING_MS;
    if (page ? vp.wants() === !paused : (s.playing() || advancing) === !paused) return;
    const d = s.duration();
    if (!paused && (s.endedAt != null || d && s.localTime() >= d - 0.5)) return;
    if (page) {
      s.lastToggleAt = now;
      s.seenPlaying = false;
      s.trace(`Asking the page to ${paused ? "pause" : "play"}`);
      vp.setPlaying(!paused);
      return;
    }
    s.lastToggleAt = now;
    s.seenPlaying = false;
    s.trace(
      `PlayToggle to ${paused ? "pause" : "play"} (we had Unity as ${s.state.isPlaying ? "playing" : "not playing"}, time ${vp.time})`
    );
    vp.PlayToggle();
    s.state.isPlaying = !paused;
  }
  function seek(s, t) {
    if (!s.vp) return;
    const d = s.duration();
    t = Math.max(0, d ? Math.min(t, d - 0.25) : t);
    if (s.endedAt != null) {
      if (t >= s.endedAt) return;
      s.endedAt = null;
      s.seenPlaying = false;
    }
    s.trace(`seek to ${t.toFixed(2)} (Unity's time ${s.vp.time})`);
    s.vp.time = t;
    if (s.startTimer) s.watchStart(performance.now(), s.startKicks || 0);
    s.lastSeekAt = performance.now();
    s.lastRaw = s.vp.time;
    s.lastTimeAt = s.lastSeekAt;
    s.baseTime = t;
    s.baseAt = performance.now();
  }
  function requestSync(s, hard) {
    if (s.destroyed || s.isPreview()) return;
    s.pendingSync = { hard: !!hard || s.pendingSync && s.pendingSync.hard };
    s.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now(), native: true } });
  }
  function resync(s, newRun) {
    if (s.isPreview()) return;
    if (newRun) {
      s.playedMs = 0;
      s.smoothMs = 0;
      s.stalls = [];
      s.runs = (s.runs || 0) + 1;
      s.stallsDone = false;
      s.inStall = false;
      const now = performance.now();
      if (s.preparedAt != null) s.preparedAt = now;
      if (s.lastMovedAt != null) s.lastMovedAt = now;
    }
    s.localOffset = null;
    s.autoSync = s.core.autoSync === true;
    if (s.core.player) s.wantPaused = !!s.core.player.paused;
    s.hostSyncPending = true;
    s.holdFromCore();
    s.requestSync(true);
    if (s.prepared && s.holding()) s.reportReadySoon();
  }
  function onSync(s, data) {
    if (!data || !s.prepared || s.isPreview()) return;
    const p = s.core.player;
    if (p && typeof data.currentTrack === "number" && data.currentTrack !== p.currentTrack) return;
    let hard = s.pendingSync && s.pendingSync.hard;
    const settling = !hard && !!s.settling;
    s.settling = false;
    s.pendingSync = null;
    s.resumeSyncPending = false;
    s.hostSyncPending = false;
    const latency = Math.max(0, Date.now() - Number(data.clientTimestamp || Date.now())) / 2e3;
    let serverTime = Number(data.currentTime) + (s.wantPaused ? 0 : latency);
    if (!Number.isFinite(serverTime)) return;
    if (serverTime < 0) {
      if (!s.wantPaused) s.setHold(-serverTime);
      return;
    }
    const finishing = !s.holding() && s.rewindLeft() > 0;
    if (!finishing && s.clearHold()) {
      hard = true;
      s.applyPaused();
    }
    const d = s.duration();
    const offset = typeof s.localOffset === "number" && Number.isFinite(s.localOffset);
    if (offset) {
      serverTime = Math.max(0, serverTime + s.localOffset);
      if (d) serverTime = Math.min(serverTime, d - 0.5);
    } else if (d && serverTime >= d - 0.5) return;
    if (s.endedAt != null && !hard) return;
    const drift = serverTime - s.localTime();
    const jump = hard || (s.autoSync || settling) && Math.abs(drift) > MAX_DRIFT_S;
    if (offset && (jump || Math.abs(drift) <= MAX_DRIFT_S)) s.offsetSynced = true;
    if (jump) {
      const now = performance.now();
      if (!hard && !s.wantPaused && now - s.lastJumpAt < SYNC_EVERY_MS * 2.5 && Math.abs(drift) <= MAX_SEEK_LEAD_S) {
        s.seekLead = Math.max(0, Math.min(MAX_SEEK_LEAD_S, s.seekLead + drift));
        s.core.nativeSeekLead = s.seekLead;
      }
      s.lastJumpAt = now;
      const lead = s.wantPaused ? 0 : s.seekLead;
      if (!hard) {
        console.log(
          `[NativeScreen] ${drift > 0 ? "Behind" : "Ahead"} by ${Math.abs(drift).toFixed(2)}s, jumping${lead ? ` (${lead.toFixed(2)}s ahead, for the time a jump takes here)` : ""}.`
        );
      }
      if (s.warming) clearTimeout(s.rewindTimer);
      s.seek(serverTime + lead);
      if (hard) s.settleLeft = 2;
      clearTimeout(s.settleTimer);
      if (s.settleLeft > 0 && !s.wantPaused) {
        s.settleLeft--;
        s.settleTimer = setTimeout(() => {
          s.settling = true;
          s.requestSync(false);
        }, SYNC_EVERY_MS);
      }
    }
  }
  function handle(s, msg) {
    if (!msg || s.destroyed) return;
    switch (msg.path) {
      case Commands.SET_VOLUME:
        if (Number(msg.data) >= 0 && Number(msg.data) <= 100) {
          s.volume = Number(msg.data);
          s.applyVolume();
        }
        break;
      case Commands.MUTE:
        s.muted = msg.data === true || msg.data === "true";
        s.applyVolume();
        break;
      case Commands.SKIP_BACK:
      case Commands.SKIP_FORWARD: {
        if (s.isPreview()) {
          const step = msg.path === Commands.SKIP_FORWARD ? SKIP_S : -SKIP_S;
          if (!s.prepared) {
            if (s.isDefault) s.defaultStart = Math.max(0, (s.defaultStart || 0) + step);
            else s.localStart = Math.max(0, (s.localStart || 0) + step);
            s.startPending = true;
            break;
          }
          s.seek(s.localTime() + step);
          s.watchRecovery();
          break;
        }
        clearTimeout(s.settleTimer);
        clearTimeout(s.startTimer === null ? void 0 : s.startTimer);
        s.startTimer = null;
        if (!s.hostSyncPending) s.pendingSync = null;
        s.settleLeft = 0;
        s.settling = false;
        if (s.autoSync) {
          s.autoSync = false;
          s.core.autoSync = false;
          if (typeof s.core.notifyListeners === "function") {
            s.core.notifyListeners({ path: Commands.AUTO_SYNC_STATE_CHANGED, data: { enabled: false } });
          }
        }
        if (!s.prepared) {
          if (s.hostSyncPending) break;
          const roomNow = s.roomTime();
          if (Number.isFinite(roomNow)) {
            const amt = s.core.isKaraoke ? SKIP_KARAOKE_S : SKIP_S;
            const track = s.currentTrack();
            const d = s.duration() || (track && track.link === s.link ? Number(track.duration) / 1e3 || 0 : 0);
            const curOffset = typeof s.localOffset === "number" && Number.isFinite(s.localOffset) ? s.localOffset : 0;
            const t = roomNow + curOffset + (msg.path === Commands.SKIP_FORWARD ? amt : -amt);
            const target = Math.max(0, d > 0 ? Math.min(t, d - 0.25) : t);
            s.localOffset = target - roomNow;
            s.offsetSynced = false;
          }
          break;
        }
        clearTimeout(s.resumeSyncTimer);
        if (s.resumeSyncPending) {
          s.resumeSyncPending = false;
          s.pendingSync = s.hostSyncPending ? { hard: true } : null;
        }
        if (s.warming) {
          clearTimeout(s.rewindTimer);
          s.rewindCancelled = true;
        }
        const amount = s.core.isKaraoke ? SKIP_KARAOKE_S : SKIP_S;
        const delta = msg.path === Commands.SKIP_FORWARD ? amount : -amount;
        const room = s.roomTime();
        if (typeof s.localOffset === "number" && Number.isFinite(s.localOffset) && !s.offsetSynced && Number.isFinite(room)) {
          const d = s.duration();
          const t = room + s.localOffset + delta;
          const target = Math.max(0, d ? Math.min(t, d - 0.25) : t);
          s.localOffset = target - room;
          s.seek(target);
          s.watchRecovery();
          break;
        }
        s.offsetSynced = true;
        s.seek(s.localTime() + delta);
        s.watchRecovery();
        break;
      }
      case Commands.PAUSE_STATE_CHANGED: {
        if (s.isPreview()) break;
        const data = msg.data && typeof msg.data === "object" ? msg.data : {};
        const wasMeantToPlay = !s.wantPaused && !(s.held() && !s.warming);
        s.wantPaused = !!data.paused;
        if (s.wantPaused && wasMeantToPlay && s.movedSinceRead(performance.now())) s.lastAdvancedAt = performance.now();
        s.localOffset = null;
        s.clearHold();
        const at = Number(data.currentTime);
        if (!s.wantPaused && Number.isFinite(at)) {
          if (at < 0) s.setHold(-at);
          else s.seek(at + s.seekLead);
        }
        s.lastToggleAt = -Infinity;
        s.applyPaused();
        if (!s.wantPaused && s.prepared && s.youtubeId && !s.held() && !s.startTimer && (s.soundTrial && !s.soundSettled || s.audioOnce != null && !s.playedOnce)) {
          s.watchStart(performance.now(), 0);
        }
        if (s.wantPaused) s.lastAdvancedAt = null;
        clearTimeout(s.resumeSyncTimer);
        if (!s.wantPaused) {
          s.resumeSyncTimer = setTimeout(() => {
            if (s.wantPaused) return;
            s.resumeSyncPending = true;
            s.requestSync(true);
          }, 1500);
        }
        break;
      }
      case Commands.SYNC_TIME:
        s.onSync(msg.data);
        break;
      case Commands.AUTO_SYNC:
        s.autoSync = msg.data === true || msg.data === "true";
        s.core.autoSync = s.autoSync;
        if (s.autoSync) {
          s.localOffset = null;
          s.requestSync(false);
        }
        break;
    }
  }

  // src/native-video/tracks.ts
  function trackChoice(s) {
    return typeof s.core.youtubeTrackChoice === "function" ? s.core.youtubeTrackChoice(s.youtubeId) : {};
  }
  function lookupChoice(s) {
    const choice = s.trackChoice();
    if (s.audioOnce != null) choice.audio = s.audioOnce;
    return choice;
  }
  function retryEarlierSound(s) {
    if (!s.soundTrial || s.soundSettled || s.core.nativeScreen !== s || typeof s.core.rebuildNativeScreen !== "function") {
      return false;
    }
    console.warn("[NativeScreen] The sound being tried didn't play, so the one before it gets another go.");
    const trial = s.soundTrial;
    s.soundFailed();
    if (!s.core.ytSoundNoticed) s.core.ytSoundNoticed = /* @__PURE__ */ new Map();
    s.core.ytSoundNoticed.set(s.youtubeId, trial.was);
    while (s.core.ytSoundNoticed.size > 50) {
      const oldest = s.core.ytSoundNoticed.keys().next().value;
      if (oldest !== void 0) s.core.ytSoundNoticed.delete(oldest);
    }
    s.core.rebuildNativeScreen(trial.playing || "", true);
    return true;
  }
  function soundFailed(s) {
    if (s.youtubeId && !s.soundSettled) {
      s.soundSettled = true;
      if (typeof s.core.youtubeSoundSettled === "function") {
        s.core.youtubeSoundSettled(s.youtubeId, false, s.soundTrial);
      }
    }
  }

  // src/native-video/warming.ts
  function holding(s) {
    return performance.now() < s.holdUntil;
  }
  function held(s) {
    return s.holding() && !s.isPreview();
  }
  function holdFromCore(s) {
    if (s.isPreview()) return;
    const left = (Number(s.core.countdownUntil) || 0) - performance.now();
    if (left > 0) s.setHold(left / 1e3);
    else s.clearHold();
  }
  function setHold(s, seconds) {
    if (!s.holding()) s.rewindCancelled = false;
    s.holdUntil = performance.now() + seconds * 1e3;
    clearTimeout(s.countdownTimer);
    const letGo = () => {
      const warmed = s.warming;
      s.clearHold();
      s.lastToggleAt = -Infinity;
      s.applyPaused();
      const at = (t) => t == null ? "?" : `+${((t - s.traceFrom) / 1e3).toFixed(2)}s`;
      if (warmed) {
        console.log(
          `[NativeScreen] Countdown over at ${at(performance.now())}: sound on. Went back to the start at ${at(s.rewoundAt)}; Unity last said ${s.vp && s.vp.time} at ${at(s.lastTimeAt)}.`
        );
      }
      s.traceUntil = performance.now() + TRACE_MS;
      s.trace("countdown over");
      console.log(
        `[NativeScreen] Countdown over, playing (Unity says ${s.state && s.state.isPlaying ? "playing" : "not playing"}, at ${s.localTime().toFixed(2)}s).`
      );
      s.watchStart(performance.now(), 0);
      s.countdownTimer = setTimeout(() => s.requestSync(false), 1e3);
    };
    s.countdownTimer = setTimeout(() => {
      const wait = s.rewindLeft();
      if (!wait) {
        letGo();
        return;
      }
      console.log(
        `[NativeScreen] Countdown over, but it loaded late: its sound comes on in ${(wait / 1e3).toFixed(2)}s, once it's back at its start.`
      );
      s.countdownTimer = setTimeout(letGo, wait);
    }, seconds * 1e3);
    if (s.warming) s.scheduleRewind();
    else if (s.prepared && s.localTime() > 0.2) s.seek(0);
    s.lastToggleAt = -Infinity;
    s.warmUp();
    s.applyPaused();
  }
  function roomTime(s) {
    const p = s.core.player;
    return p ? p.paused ? Number(p.currentTime) : Date.now() / 1e3 - Number(p.lastStartTime) : NaN;
  }
  function watchRecovery(s) {
    if (!s.prepared || !s.youtubeId || s.wantPaused || s.held()) return;
    if (s.soundTrial && !s.soundSettled || s.audioOnce != null && !s.playedOnce) {
      s.watchStart(performance.now(), START_KICKS);
    }
  }
  function watchStart(s, since, kicks) {
    clearTimeout(s.startTimer === null ? void 0 : s.startTimer);
    s.startFrom = Number(s.vp && s.vp.time) || 0;
    s.startKicks = kicks;
    s.startTimer = setTimeout(() => {
      s.startTimer = null;
      if (s.destroyed || s.wantPaused || s.held() || s.endedAt != null) return;
      const moved = s.lastAdvancedAt != null && s.lastAdvancedAt > since || (Number(s.vp && s.vp.time) || 0) - (s.startFrom || 0) >= 1;
      console.log(
        `[NativeScreen] ${START_CHECK_MS / 1e3}s after starting: time ${moved ? "moving" : "not moving"} (Unity: time ${Number(s.vp && s.vp.time).toFixed(2)}, ${s.state && s.state.isPlaying ? "playing" : "not playing"}).`
      );
      if (moved) return;
      if (s.youtubeId && s.audioOnce != null && !s.soundTrial && !s.playedOnce) {
        console.warn("[NativeScreen] The earlier sound didn't start either, so the browser plays it.");
        s.toBrowser("never started");
        return;
      }
      if (s.isPreview()) {
        s.retryEarlierSound();
        return;
      }
      if (kicks >= START_KICKS) {
        if (s.youtubeId) {
          if (s.retryEarlierSound()) return;
          console.warn(
            `[NativeScreen] Still not playing after ${START_KICKS} jumps to where the world is, so the browser plays it.`
          );
          s.toBrowser("never started");
        }
        return;
      }
      console.warn("[NativeScreen] It hasn't started, so it goes to where the world is and plays.");
      s.lastToggleAt = -Infinity;
      s.requestSync(true);
      s.applyPaused();
      s.watchStart(performance.now(), kicks + 1);
    }, START_CHECK_MS);
  }
  function warmUp(s) {
    if (s.warming || !s.vp || isPageVideo(s.vp) || !s.prepared) return;
    if (!s.held() || s.wantPaused || s.endedAt != null) return;
    const left = s.holdUntil - performance.now();
    s.warming = true;
    s.warmedAt = performance.now();
    s.applyVolume();
    console.log(
      `[NativeScreen] Loaded with ${(left / 1e3).toFixed(2)}s of the countdown left: playing it muted until then (Unity's time ${s.vp.time}).`
    );
    s.lastToggleAt = -Infinity;
    s.applyPaused();
    s.scheduleRewind();
  }
  function scheduleRewind(s) {
    if (s.rewindCancelled || s.rewoundFor != null && Math.abs(s.holdUntil - s.rewoundFor) < 500) return;
    clearTimeout(s.rewindTimer);
    const warmedAt = s.warmedAt === void 0 ? NaN : s.warmedAt;
    s.rewindAt = Math.max(performance.now(), s.holdUntil - WARM_REWIND_MS, warmedAt + WARM_RUN_MS);
    s.rewindTimer = setTimeout(() => {
      if (s.destroyed || !s.warming || !s.vp) return;
      s.rewoundAt = performance.now();
      s.rewoundFor = s.holdUntil;
      console.log(
        `[NativeScreen] Back to ${WARM_START_S}s, muted, ${(Math.abs(s.holdUntil - s.rewoundAt) / 1e3).toFixed(2)}s ${s.holdUntil >= s.rewoundAt ? "before the countdown ends" : "after the countdown ended"} (Unity's time ${s.vp.time}).`
      );
      s.seek(WARM_START_S);
    }, s.rewindAt - performance.now());
  }
  function rewindLeft(s) {
    if (!s.warming || s.rewindCancelled || s.rewindAt == null) return 0;
    const left = s.rewindAt + WARM_REWIND_MS - performance.now();
    return left > 100 ? left : 0;
  }
  function clearHold(s) {
    const was = s.holding();
    s.holdUntil = 0;
    clearTimeout(s.countdownTimer);
    clearTimeout(s.rewindTimer);
    s.rewoundFor = null;
    if (s.warming) {
      s.warming = false;
      s.applyVolume();
    }
    if (was) s.lastToggleAt = -Infinity;
    return was;
  }

  // src/native-video/screen.ts
  var FireNativeScreen = class {
    constructor(core, link, opts) {
      this.core = core;
      this.link = link;
      this.isDefault = !!(opts && opts.isDefault);
      this.defaultStart = this.isDefault ? Math.max(0, Number(opts.start) || 0) : 0;
      this.localStart = opts && Number(opts.localStart) > 0 ? Number(opts.localStart) : 0;
      this.startPending = !!opts && (this.isDefault ? opts.start != null && Number.isFinite(Number(opts.start)) : opts.localStart != null && Number.isFinite(Number(opts.localStart)));
      this.audioOnce = opts && typeof opts.audioOnce === "string" ? opts.audioOnce : null;
      if (opts == null ? void 0 : opts.karaokeUrl) {
        this.karaokeUrl = opts.karaokeUrl;
        this.durationReported = true;
      }
      this.youtubeId = !this.karaokeUrl && typeof MediaSources !== "undefined" ? MediaSources.youtubeId(link) || null : null;
      const detected = typeof MediaSources !== "undefined" ? MediaSources.detect(link) : null;
      this.bilibili = detected && (detected.type === "bilibili" || detected.type === "audiomack" || detected.type === "amhook") ? detected : null;
      this.destroyed = false;
      this.prepared = false;
      this.autoSync = core.autoSync === true;
      this.settleLeft = 0;
      this.wantPaused = !this.isPreview() && !!(core.player && core.player.paused);
      this.volume = Number.isFinite(Number(core.tempVolume)) ? Number(core.tempVolume) : Number(core.params.volume);
      this.muted = core.params.mute === "true" || core.params.mute === true;
      this.baseTime = 0;
      this.baseAt = performance.now();
      this.lastToggleAt = -Infinity;
      this.pendingSync = null;
      this.hostSyncPending = false;
      this.holdUntil = 0;
      this.seekLead = Number(core.nativeSeekLead) || 0;
      this.lastJumpAt = -Infinity;
      this.previewed = !this.isDefault && this.isPreview();
      this.startedAt = performance.now();
      this.traceFrom = performance.now();
      this.traceUntil = this.traceFrom + TRACE_MS;
      this.holdFromCore();
      this.ready = this.create().catch((e) => {
        console.error("[NativeScreen] Could not set up the video player.", e);
        if (this.destroyed || this.wentToBrowser) return;
        if (this.retryEarlierSound()) return;
        this.wentToBrowser = true;
        this.soundFailed();
        this.overlayDone = true;
        clearInterval(this.overlayTimer);
        this.showOverlay(false);
        if (typeof this.core.playFileInBrowser === "function") this.core.playFileInBrowser(this.link, "setup failed");
        else this.core.showToast("Couldn't start the world's video player.", 6e3);
      });
    }
    size() {
      return size(this);
    }
    trace(what) {
      return trace(this, what);
    }
    create() {
      return create(this);
    }
    trackChoice() {
      return trackChoice(this);
    }
    lookupChoice() {
      return lookupChoice(this);
    }
    retryEarlierSound() {
      return retryEarlierSound(this);
    }
    soundFailed() {
      return soundFailed(this);
    }
    sdkFailure() {
      return sdkFailure(this);
    }
    playerFailed(reason) {
      return playerFailed(this, reason);
    }
    toBrowser(why, reason) {
      return toBrowser(this, why, reason);
    }
    checkSize() {
      return checkSize(this);
    }
    startPolling() {
      return startPolling(this);
    }
    createPage(go) {
      return createPage(this, go);
    }
    pageScale(width) {
      return pageScale(width);
    }
    applyResolution() {
      return applyResolution(this);
    }
    findHome() {
      return findHome(this);
    }
    readState() {
      return readState(this);
    }
    movedSinceRead(now) {
      return movedSinceRead(this, now);
    }
    poll() {
      return poll(this);
    }
    watchStalls(now) {
      return watchStalls(this, now);
    }
    stuckFor(now) {
      return stuckFor(this, now);
    }
    afterStalls(deadStop) {
      return afterStalls(this, deadStop);
    }
    checkAddresses() {
      return checkAddresses(this);
    }
    logSeen() {
      return logSeen(this);
    }
    textureId() {
      return textureId(this);
    }
    duration() {
      return duration(this);
    }
    playing() {
      return playing(this);
    }
    localTime() {
      return localTime(this);
    }
    localTimeAt(isPlaying) {
      return localTimeAt(this, isPlaying);
    }
    isPreview() {
      return isPreview(this);
    }
    reportDuration() {
      return reportDuration(this);
    }
    currentTrack() {
      return currentTrack(this);
    }
    reportReadySoon() {
      return reportReadySoon(this);
    }
    hasPlayed() {
      return hasPlayed(this);
    }
    overlayState() {
      return overlayState(this);
    }
    secondScreenPicture() {
      return secondScreenPicture(this);
    }
    updateSecondScreens() {
      return updateSecondScreens(this);
    }
    updateOverlay() {
      return updateOverlay(this);
    }
    buildOverlay() {
      return buildOverlay(this);
    }
    currentCaption() {
      return currentCaption(this);
    }
    updateCaptions() {
      return updateCaptions(this);
    }
    buildCaptions() {
      return buildCaptions(this);
    }
    showOverlay(on) {
      return showOverlay(this, on);
    }
    holding() {
      return holding(this);
    }
    held() {
      return held(this);
    }
    holdFromCore() {
      return holdFromCore(this);
    }
    setHold(seconds) {
      return setHold(this, seconds);
    }
    roomTime() {
      return roomTime(this);
    }
    watchRecovery() {
      return watchRecovery(this);
    }
    watchStart(since, kicks) {
      return watchStart(this, since, kicks);
    }
    warmUp() {
      return warmUp(this);
    }
    scheduleRewind() {
      return scheduleRewind(this);
    }
    rewindLeft() {
      return rewindLeft(this);
    }
    clearHold() {
      return clearHold(this);
    }
    unityVolume() {
      return unityVolume(this);
    }
    applyVolume() {
      return applyVolume(this);
    }
    applyPaused() {
      return applyPaused(this);
    }
    seek(t) {
      return seek(this, t);
    }
    requestSync(hard) {
      return requestSync(this, hard);
    }
    resync(newRun) {
      return resync(this, newRun);
    }
    onSync(data) {
      return onSync(this, data);
    }
    handle(msg) {
      return handle(this, msg);
    }
    destroy() {
      return destroy(this);
    }
  };
  return __toCommonJS(index_exports);
})().FireNativeScreen;
