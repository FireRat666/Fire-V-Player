// Generated from src/player/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['player'] = '__FVP_BUILD__';

var __fvpPlayer = (() => {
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

  // src/player/index.ts
  var index_exports = {};
  __export(index_exports, {
    bootstrapPlayer: () => bootstrapPlayer
  });

  // src/shared/open-playlist.ts
  var TOASTIFY_URL = "https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.js";

  // src/player/captions.ts
  function applyCaptions(p, force) {
    const pl = p.player;
    if (!pl || typeof pl.getVideoData !== "function") return;
    const on = p.core.captions !== false && !p.lyricsUp;
    if (typeof pl.setCaptions === "function") pl.setCaptions(on);
    if (pl.isYouTube && !pl.isYouTube()) return;
    p.logAudioApi(p.yt || pl);
    const key = `${(pl.getVideoData() || {}).video_id || ""}:${on}`;
    if (!force && p.captionsApplied === key) return;
    p.captionsApplied = key;
    try {
      clearTimeout(p.captionsTimer);
      if (on) {
        pl.loadModule("captions");
        p.pickCaptionTrack(0);
      } else {
        clearTimeout(p.captionCheckTimer);
        pl.setOption("captions", "track", {});
        pl.unloadModule("captions");
        p.discoverCaptionTracks(0);
      }
    } catch (e) {
      console.warn("[PLAYER] Could not change captions:", e);
    }
  }
  function discoverCaptionTracks(p, tries) {
    clearTimeout(p.captionsTimer);
    const pl = p.player;
    if (!pl || p.core.captions !== false) return;
    let list = [];
    let videoId = "";
    let cur = null;
    try {
      pl.loadModule("captions");
      try {
        cur = pl.getOption("captions", "track");
      } catch (e) {
      }
      pl.setOption("captions", "track", {});
      list = pl.getOption("captions", "tracklist") || [];
      videoId = (pl.getVideoData() || {}).video_id || "";
    } catch (e) {
    }
    if (cur && cur.languageCode && !list.some((t) => p.captionTrackId(t) === p.captionTrackId(cur))) {
      const own = Object.assign({}, cur);
      delete own.translationLanguage;
      list = list.concat([own]);
    }
    if (list.length || tries >= 20) {
      try {
        pl.unloadModule("captions");
      } catch (e) {
      }
      if (list.length) p.reportCaptionTracks(videoId, list, null, false);
      return;
    }
    p.captionsTimer = setTimeout(() => p.discoverCaptionTracks(tries + 1), 500);
  }
  function pickCaptionTrack(p, tries) {
    clearTimeout(p.captionsTimer);
    clearTimeout(p.captionCheckTimer);
    const pl = p.player;
    if (!pl || p.core.captions === false) return;
    const isEnglish = (t) => /^en/i.test(t && t.languageCode || "");
    let list = [];
    let current = null;
    let languages = [];
    try {
      list = pl.getOption("captions", "tracklist") || [];
    } catch (e) {
    }
    try {
      current = pl.getOption("captions", "track");
    } catch (e) {
    }
    if (current && !current.languageCode) current = null;
    let videoId = "";
    try {
      videoId = (pl.getVideoData() || {}).video_id || "";
    } catch (e) {
    }
    const want = p.chosenCaptions && p.chosenCaptions.get(videoId) || "";
    const chosen = want ? list.concat(current ? [current] : []).find((t) => p.captionTrackId(t) === want) : void 0;
    if (chosen) {
      const original = Object.assign({}, chosen);
      delete original.translationLanguage;
      p.writeCaptionTrack(pl, videoId, list, original);
      return;
    }
    const base = list.find(isEnglish) || list[0] || current;
    if (base) {
      try {
        languages = pl.getOption("captions", "translationLanguages") || [];
      } catch (e) {
      }
      const english = languages.find(isEnglish);
      const translated = !!(!isEnglish(base) && english && base.is_translateable !== false);
      if (translated) p.writeCaptionTrack(pl, videoId, list, Object.assign({}, base, { translationLanguage: english }));
      else if (base !== current) p.writeCaptionTrack(pl, videoId, list, { languageCode: base.languageCode }, base);
      else p.reportCaptionTracks(videoId, list, base, false);
      return;
    }
    if (tries < 20) p.captionsTimer = setTimeout(() => p.pickCaptionTrack(tries + 1), 500);
  }
  function writeCaptionTrack(p, pl, videoId, list, track, shown = track) {
    let before = null;
    try {
      before = pl.getOption("captions", "track");
    } catch (e) {
    }
    if (before && before.languageCode && !list.some((t) => p.captionTrackId(t) === p.captionTrackId(before))) {
      const own = Object.assign({}, before);
      delete own.translationLanguage;
      list = list.concat([own]);
    }
    const reportShown = (written) => {
      let now = null;
      let nowVideo = "";
      try {
        nowVideo = (pl.getVideoData() || {}).video_id || "";
      } catch (e) {
      }
      if (nowVideo !== videoId) return;
      if (written) now = shown;
      else {
        try {
          now = pl.getOption("captions", "track");
        } catch (e) {
        }
      }
      if (now && now.languageCode) p.reportCaptionTracks(videoId, list, now, !!now.translationLanguage);
      else p.reportCaptionTracks(videoId, list, null, false);
    };
    clearTimeout(p.captionCheckTimer);
    try {
      pl.setOption("captions", "track", track);
    } catch (e) {
      reportShown(false);
      return;
    }
    p.captionCheckTimer = setTimeout(() => {
      if (p.player === pl && p.core.captions !== false) reportShown(true);
    }, 500);
  }
  function captionTrackId(t) {
    if (!t || !t.languageCode) return "";
    return String(t.vss_id || t.vssId || `${t.kind === "asr" ? "a" : ""}.${t.languageCode}`);
  }
  function reportCaptionTracks(p, videoId, list, shown, translated) {
    if (!videoId) return;
    const tracks = [];
    list.concat(shown ? [shown] : []).forEach((t) => {
      const id = p.captionTrackId(t);
      if (!id || tracks.some((x) => x.id === id)) return;
      tracks.push({ id: id.slice(0, 80), name: String(t.displayName || t.languageName || t.languageCode).slice(0, 80) });
    });
    const current = p.captionTrackId(shown);
    const key = JSON.stringify([videoId, tracks, current, !!translated]);
    if (key === p.captionsReported && !p.captionAnswerDue) return;
    p.captionAnswerDue = false;
    p.captionsReported = key;
    p.sendBrowserMessage({
      path: Commands.CAPTION_TRACKS,
      data: { videoId, tracks: tracks.slice(0, 60), current, translated: !!translated }
    });
  }
  function logAudioApi(p, yt) {
    if (p.audioApiLogged || typeof yt.getApiInterface !== "function") return;
    let fns = [];
    try {
      fns = (yt.getApiInterface() || []).filter((n) => /audio/i.test(n));
    } catch (e) {
      if (!p.audioApiFailLogged) {
        p.audioApiFailLogged = true;
        const err = e;
        p.worldLog(`[PLAYER] Couldn't read YouTube's embedded player's calls: ${err && err.message || e}.`);
      }
      return;
    }
    p.audioApiLogged = true;
    p.worldLog(
      `[PLAYER] YouTube's embedded player offers ${fns.length ? `these audio calls: ${fns.join(", ")}` : "no audio track calls"}.`
    );
  }

  // src/player/constants.ts
  var SkipJumpTimePlaylist = 5;
  var SkipJumpTimeKaraoke = 0.25;
  var SYNC_INTERVAL_FAST = 800;
  var DEFAULT_VIDEO_WAIT_MS = 8e3;
  var PAUSED_FRAME_MAX_MS = 2e4;
  var SYNC_INTERVAL_NORMAL = 2e3;
  var SYNC_INTERVAL_SLOW = 4e3;
  var LARGE_DRIFT_THRESHOLD = 0.5;
  var SMALL_DRIFT_THRESHOLD = 0.15;
  var SETTLED_DRIFT_THRESHOLD = 0.05;
  var MAX_SYNC_ROUND_TRIP_MS = 400;
  var LARGE_DRIFT_READINGS = 2;
  var START_SYNC_THRESHOLD = 0.3;
  var START_SYNC_PASSES = 3;
  var PROPORTIONAL_GAIN = 0.15;
  var MAX_SPEED_ADJUSTMENT = 0.05;
  var COUNTDOWN_NUMBERS_S = 3;
  var LOADING_TICK_MS = 300;
  var LOADING_SHOW_MS = 700;
  var LOADING_MAX_MS = 45e3;
  var STALL_CHECK_MS = 2e3;
  var STALL_RELOAD_MS = 15e3;
  var LIVE_REPORT_RETRY_MS = 3e4;
  var LIVE_EDGE_SETTLE_MS = 3e3;
  var LIVE_REPORT_TRIES = 3;
  var STALL_REBUILD_MS = 15e3;
  var STALL_RETRY_MS = 6e4;
  var YT_PERMANENT_ERRORS = [2, 100, 101, 150, 153];
  var YT_ERROR_MEANINGS = {
    2: "a bad video id",
    5: "YouTube's HTML5 player couldn't go on with it",
    100: "removed or private",
    101: "its owner doesn't allow it embedded",
    150: "its owner doesn't allow it embedded",
    153: "YouTube wants the page it is embedded in"
  };
  var NOTICE_MS = 12e3;
  var SILENCE_VIDEO_URL = "https://www.youtube.com/watch?v=GiwStUzx8fg";

  // src/player/live.ts
  function isLiveTrack(p, video) {
    if (!video) return false;
    if (video.live) return true;
    try {
      const pl = p.player;
      if (!pl || pl.isYouTube && !pl.isYouTube()) return false;
      const d = pl.getVideoData && pl.getVideoData();
      return !!(d && d.isLive && d.video_id && d.video_id === p.core.getId(video.link));
    } catch (e) {
      return false;
    }
  }
  function liveUnsynced(p, video) {
    return p.isLiveTrack(video) && !(video && video.liveStart);
  }
  function startAt(p, video, t) {
    if (!p.isLiveTrack(video)) return t;
    if (video && video.liveStart && t !== void 0 && t >= 10) return t;
    p.livePending = video ? video.link : null;
    return void 0;
  }
  function seekLiveEdge(p) {
    try {
      const end = p.yt && p.yt.getDuration();
      if (end && end > 0) p.yt.seekTo(end, true);
      if (p.currentVideo) p.livePending = p.currentVideo.link;
    } catch (e) {
    }
  }
  function reportLivePosition(p) {
    const video = p.currentVideo;
    if (!video || p.previewVideo || video.liveStart || p.livePending !== video.link || !p.isLiveTrack(video)) return;
    let loaded = null;
    try {
      const d = p.yt.getVideoData();
      loaded = d && d.video_id;
    } catch (e) {
    }
    if (loaded !== p.core.getId(video.link)) return;
    let position = 0;
    try {
      position = p.yt.getCurrentTime();
    } catch (e) {
    }
    if (!(position > 0)) return;
    p.livePending = null;
    console.log(`[PLAYER] Live point of ${video.link}: ${Math.round(position)}s into the stream.`);
    p.core.sendMessage({ path: Commands.LIVE_POSITION, data: { link: video.link, position } });
    if (p.liveReports && p.liveReports.link === video.link) p.liveReports.count++;
    else p.liveReports = { link: video.link, count: 1 };
    clearTimeout(p.liveRetryTimer);
    if (p.liveReports.count < LIVE_REPORT_TRIES) {
      p.liveRetryTimer = setTimeout(() => {
        const v = p.currentVideo;
        if (!v || v.link !== video.link || v.liveStart || p.previewVideo) return;
        p.seekLiveEdge();
        setTimeout(() => {
          let state = null;
          try {
            state = p.yt.getPlayerState();
          } catch (e) {
          }
          if (state === 1) p.reportLivePosition();
        }, LIVE_EDGE_SETTLE_MS);
      }, LIVE_REPORT_RETRY_MS);
    }
  }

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
  function setLyricsOf(items, data, preview = false) {
    const d = data || {};
    if (!!d.preview !== preview) return;
    items.forEach((v) => {
      if (v && d.link && v.link === d.link) v.lyrics = d.lyrics || {};
    });
  }

  // src/player/lyrics.ts
  var LYRICS_TICK_MS = 100;
  function songNow(p) {
    if (p.previewVideo) return p.previewVideo;
    const pd = p.playerData;
    const track = pd && Array.isArray(pd.playlist) && pd.currentTrack !== void 0 ? pd.playlist[pd.currentTrack] : null;
    return track && p.currentVideo && track.link === p.currentVideo.link ? track : null;
  }
  function timeNow(p) {
    const read = p.player.getCurrentTime();
    const last = p.lyricsClock;
    const now = Date.now();
    if (!last || last.read !== read) {
      p.lyricsClock = { read, at: now };
      return read;
    }
    const playing = p.player.getPlayerState() === YT.PlayerState.PLAYING;
    return playing ? read + Math.min(1, (now - last.at) / 1e3) : read;
  }
  function updateLyrics(p) {
    const song = songNow(p);
    const want = wantsLyrics(song, p.core.lyrics, p.core.isKaraoke === true);
    if (!p.lyricsFeed) {
      if (!want) return;
      p.lyricsFeed = new LyricsFeed("");
    }
    p.lyricsFeed.follow(want ? song : null);
    const up = p.lyricsFeed.ready;
    if (up !== !!p.lyricsUp) {
      p.lyricsUp = up;
      p.applyCaptions(true);
      clearInterval(p.lyricsTimer);
      if (up) p.lyricsTimer = setInterval(() => p.updateLyrics(), LYRICS_TICK_MS);
    }
    let now = null;
    if (up && song && p.player && !p.countdownEl && !p.holdTimer && !p.loadingEl && p.loadedLink === song.link) {
      try {
        now = p.lyricsFeed.at(timeNow(p));
      } catch (e) {
      }
    }
    if (!now) {
      if (p.lyricsEl) p.lyricsEl.style.display = "none";
      return;
    }
    const el = p.lyricsEl || (p.lyricsEl = makeLyrics());
    el.style.display = "flex";
    const [sung, rest, next] = Array.from(el.querySelectorAll("span"));
    const set = (part, text) => {
      if (part.textContent !== text) part.textContent = text;
    };
    const at = now.sung < 0 ? now.line.length : now.sung;
    set(sung, now.line.slice(0, at));
    set(rest, now.line.slice(at) || (now.line ? "" : now.credit));
    set(next, now.next);
    sung.style.color = now.sung < 0 ? "#ffffff" : "#ffd54f";
    sung.parentElement.style.fontSize = now.line ? "6.5vh" : "4vh";
  }
  function makeLyrics() {
    const el = document.createElement("div");
    el.id = "fvp-lyrics";
    Object.assign(el.style, {
      position: "fixed",
      left: "0",
      right: "0",
      bottom: "0",
      zIndex: "9000",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      padding: "8vh 5vw 6vh",
      background: "linear-gradient(transparent, rgba(0, 0, 0, 0.75) 35%)",
      color: "#fff",
      fontFamily: "'Roboto', sans-serif",
      textAlign: "center",
      textShadow: "0 0 1vh #000, 0 0.2vh 0.4vh #000",
      pointerEvents: "none"
    });
    el.innerHTML = '<div style="font-weight: 700; line-height: 1.25; min-height: 1.25em; white-space: pre-wrap"><span></span><span></span></div><div style="font-size: 4.2vh; line-height: 1.3; margin-top: 1vh; min-height: 1.3em; opacity: 0.7"><span></span></div>';
    document.body.appendChild(el);
    return el;
  }

  // src/player/messaging-world.ts
  function setupBrowserMessaging(p, spaceFrame) {
    const seen = [];
    p.browserQueue = [];
    const onMessage = (e) => {
      const ev = e;
      const message = ev && ev.detail && ev.detail.message;
      try {
        const parsed = JSON.parse(message);
        const id = parsed && parsed.id;
        if (id) {
          if (seen.includes(id)) return;
          seen.push(id);
          if (seen.length > 50) seen.shift();
        }
      } catch (err) {
      }
      if (!p.player || !p.ytReady) {
        if (p.browserQueue.length < 100) p.browserQueue.push(message);
        return;
      }
      p.parseMessage(message);
    };
    window.addEventListener("bsmessage", onMessage);
    window.addEventListener("bantermessage", onMessage);
    if (spaceFrame) {
      spaceFrame.listener = (message) => onMessage({ detail: { message } });
      spaceFrame.buffer.splice(0).forEach(spaceFrame.listener);
    }
  }
  function drainBrowserMessages(p) {
    const queued = (p.browserQueue || []).splice(0);
    queued.forEach((message) => p.parseMessage(message));
  }
  function worldLog(p, text, warn, notice) {
    if (warn) console.warn(text);
    else console.log(text);
    if (notice) p.core.showToast(notice, NOTICE_MS);
    p.sendBrowserMessage({
      path: Commands.SCREEN_LOG,
      data: { text, warn: !!warn, notice: notice || void 0 }
    });
  }
  function sendBrowserMessage(spaceFrame, msg) {
    if (spaceFrame) {
      window.parent.postMessage(JSON.stringify(msg), spaceFrame.target);
    } else if (window.O && typeof window.O.sendMessage === "function") {
      window.O.sendMessage("app", JSON.stringify(msg));
    } else if (window.bantermessage) {
      window.bantermessage(JSON.stringify(msg));
    } else {
      console.log("No way to message the world, is this in a world?");
    }
  }
  function askWorldForTubiStream(p, spaceFrame, link) {
    const inWorld = !!(window.O && typeof window.O.sendMessage === "function") || !!window.bantermessage || !!spaceFrame;
    if (!inWorld) return Promise.resolve(null);
    p.tubiAsks = p.tubiAsks || /* @__PURE__ */ new Map();
    const n = p.tubiAskN = (p.tubiAskN || 0) + 1;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        p.tubiAsks.delete(n);
        resolve(null);
      }, 3e4);
      p.tubiAsks.set(n, { resolve, timer });
      p.sendBrowserMessage({ path: Commands.TUBI_STREAM, data: { n, link } });
    });
  }
  function clickMiddle(p) {
    p.core.sendMessage({
      path: Commands.CLICK_BROWSER,
      data: {
        x: Math.round(window.innerWidth / 2),
        y: Math.round(window.innerHeight / 2),
        fx: 0.5,
        fy: 0.5
      }
    });
  }

  // src/player/sync.ts
  function setupVisibilityHandler(p) {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (p.player && p.readyToPlay && !p.previewVideo) {
          p.isResumingFromPassthrough = true;
          p.resumeSyncPending = true;
          p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
        }
      }
    });
  }
  function durationText(seconds, clock) {
    seconds = Math.max(0, Number(seconds) || 0);
    if (seconds < 60 && !clock) return `${Math.round(seconds * 100) / 100}s`;
    const t = Math.round(seconds);
    const h = Math.floor(t / 3600);
    const m = Math.floor(t / 60) % 60;
    const sec = String(t % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }
  function handleSyncTime(p, data) {
    p.currentTime = data.currentTime;
    if (p.previewVideo) return;
    if (p.player && (p.player.isLive && p.player.isLive() || p.liveUnsynced(p.currentVideo))) {
      p.isResumingFromPassthrough = false;
      p.resumeSyncPending = false;
      p.startSyncPasses = 0;
      return;
    }
    if (p.player && p.readyToPlay) {
      const roundTripTime = Date.now() - data.clientTimestamp;
      const latency = roundTripTime / 2 / 1e3;
      if (Number(data.currentTime) < 0 && !(p.isResumingFromPassthrough && p.startSyncPasses)) return;
      const serverTime = data.currentTime + latency;
      const localTime = p.player.getCurrentTime();
      const timediff = serverTime - localTime;
      p.driftHistory.push(timediff * 1e3);
      p.latencyHistory.push(latency * 1e3);
      if (p.driftHistory.length > p.maxHistoryPoints) p.driftHistory.shift();
      if (p.latencyHistory.length > p.maxHistoryPoints) p.latencyHistory.shift();
      if (p.statusElement) {
        p.updateGraphDisplay(timediff, latency);
      }
      if (p.isResumingFromPassthrough) {
        p.isResumingFromPassthrough = false;
        p.resumeSyncPending = false;
        p.player.setPlaybackRate(1);
        if (p.playerData && p.playerData.paused) {
          p.holdPausedAt(data.currentTime);
          return;
        }
        const passes = p.startSyncPasses || 0;
        p.startSyncPasses = 0;
        if (passes) {
          if (!Number.isFinite(timediff)) {
            p.syncAfterLoad(passes);
            return;
          }
          if (serverTime < 0) {
            if (!p.holdTimer) {
              try {
                p.player.pauseVideo();
                p.player.seekTo(0);
              } catch (e) {
              }
              p.holdStart(-serverTime);
            }
            return;
          }
          if (Math.abs(timediff) > START_SYNC_THRESHOLD) {
            console.log(`[PLAYER] The new track is ${timediff.toFixed(2)}s behind the world after loading, catching up.`);
            p.core.showToast(`Catching up: ${timediff > 0 ? "+" : "-"}${p.durationText(Math.abs(timediff))}`);
            p.player.seekTo(serverTime);
            p.player.playVideo();
            if (passes > 1) p.syncAfterLoad(passes - 1);
          }
          if (p.autoSync) {
            p.syncIntervalMs = SYNC_INTERVAL_FAST;
            p.scheduleNextSync();
          }
          return;
        }
        p.core.showToast(`Resyncing after pause...`);
        p.player.seekTo(serverTime);
        p.player.playVideo();
        if (p.autoSync) {
          p.syncIntervalMs = SYNC_INTERVAL_FAST;
          p.scheduleNextSync();
        }
        return;
      }
      if (p.autoSync && p.playerData && !p.playerData.paused) {
        if (p.player.getPlayerState() === YT.PlayerState.PAUSED) {
          p.core.showToast("Playback resumed by AutoSync.");
          p.player.playVideo();
        }
        const correcting = p.player.getPlaybackRate() !== 1;
        const late = roundTripTime > MAX_SYNC_ROUND_TRIP_MS;
        const large = !late && Math.abs(timediff) > LARGE_DRIFT_THRESHOLD;
        p.largeDriftReadings = large ? (p.largeDriftReadings || 0) + 1 : 0;
        if (late) {
          if (correcting) p.player.setPlaybackRate(1);
          p.syncIntervalMs = SYNC_INTERVAL_NORMAL;
        } else if (large && p.largeDriftReadings < LARGE_DRIFT_READINGS) {
          p.syncIntervalMs = SYNC_INTERVAL_FAST;
        } else if (large) {
          p.largeDriftReadings = 0;
          const direction = timediff > 0 ? "FORWARDS +" : "BACKWARDS -";
          const amount = Math.abs(Math.round(timediff * 100) / 100);
          p.core.showToast(`Resyncing: ${direction}${amount}s`);
          p.player.seekTo(serverTime);
          p.player.setPlaybackRate(1);
          p.syncIntervalMs = SYNC_INTERVAL_FAST;
        } else if (Math.abs(timediff) > (correcting ? SETTLED_DRIFT_THRESHOLD : SMALL_DRIFT_THRESHOLD)) {
          let adjustment = timediff * PROPORTIONAL_GAIN;
          adjustment = Math.max(-MAX_SPEED_ADJUSTMENT, Math.min(MAX_SPEED_ADJUSTMENT, adjustment));
          const newRate = 1 + adjustment;
          p.player.setPlaybackRate(newRate);
          p.syncIntervalMs = SYNC_INTERVAL_NORMAL;
        } else {
          if (correcting) {
            p.player.setPlaybackRate(1);
          }
          p.syncIntervalMs = SYNC_INTERVAL_SLOW;
        }
        p.scheduleNextSync();
      }
    }
  }
  function syncAfterLoad(p, passes = START_SYNC_PASSES) {
    clearTimeout(p.resumeSyncTimer);
    let tries = 0;
    const resync = () => {
      if (p.previewVideo || !p.player || p.playerData && p.playerData.paused) return;
      let state;
      try {
        state = p.player.getPlayerState();
      } catch (e) {
      }
      if (state !== YT.PlayerState.PLAYING && ++tries < 30) {
        p.resumeSyncTimer = setTimeout(resync, 500);
        return;
      }
      p.startSyncPasses = passes;
      p.resumeSyncPending = true;
      p.isResumingFromPassthrough = true;
      p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
    };
    p.resumeSyncTimer = setTimeout(resync, 500);
  }
  function scheduleNextSync(p) {
    clearTimeout(p.syncTimeout);
    if (!p.autoSync) return;
    p.syncTimeout = setTimeout(() => {
      p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
    }, p.syncIntervalMs);
  }
  function enableAutoSync(p) {
    if (!p.autoSync) {
      p.autoSync = true;
      if (p.statusElement) p.statusElement.style.display = "flex";
      p.core.showToast("AutoSync has been enabled.");
      p.syncIntervalMs = SYNC_INTERVAL_FAST;
      p.scheduleNextSync();
    }
  }
  function disableAutoSync(p, fromManualSkip = false) {
    if (p.autoSync) {
      p.autoSync = false;
      clearTimeout(p.syncTimeout);
      p.syncTimeout = null;
      try {
        if (p.player && p.player.getPlaybackRate() !== 1) p.player.setPlaybackRate(1);
      } catch (e) {
      }
      if (p.statusElement) p.statusElement.style.display = "none";
      p.core.showToast(fromManualSkip ? "AutoSync disabled by manual skip." : "AutoSync has been disabled.");
      if (fromManualSkip) {
        p.core.sendMessage({ path: Commands.AUTO_SYNC_STATE_CHANGED, data: { enabled: false } });
      }
    }
  }

  // src/player/messaging-playback.ts
  function skipHere(p, json) {
    if (p.previewVideo) {
      const amount2 = SkipJumpTimePlaylist;
      const forward2 = json.path === Commands.SKIP_FORWARD;
      p.player.seekTo(Math.max(0, p.player.getCurrentTime() + (forward2 ? amount2 : -amount2)));
      p.player.playVideo();
      p.core.showToast(`${forward2 ? "+" : "-"}${amount2}s (preview)`);
      return;
    }
    p.disableAutoSync(true);
    clearTimeout(p.resumeSyncTimer);
    if (p.resumeSyncPending) {
      p.resumeSyncPending = false;
      p.isResumingFromPassthrough = false;
      p.startSyncPasses = 0;
    }
    const amount = p.core.isKaraoke ? SkipJumpTimeKaraoke : SkipJumpTimePlaylist;
    const forward = json.path === Commands.SKIP_FORWARD;
    const hostPaused = !!(p.playerData && p.playerData.paused);
    const by = forward ? amount : -amount;
    const frame = p.pausedFrame;
    if (hostPaused && frame && frame.start === null) frame.skip += by;
    else {
      const to = (frame && frame.start !== null ? frame.start : p.player.getCurrentTime()) + by;
      if (hostPaused) p.holdPausedAt(to);
      else {
        p.player.seekTo(to);
        p.player.playVideo();
      }
    }
    p.core.showToast(`${forward ? "+" : "-"}${amount}s${hostPaused ? " (the host has paused it)" : ""}`);
  }
  function playbackUpdate(p, json) {
    const data = json.data;
    const before = p.playerData;
    if (data.type === "initial-sync") {
      p.playerData = data.video;
    } else {
      p.playerData = Object.assign(p.playerData || {}, data.video);
    }
    if (p.nowPlaying && p.playerData && p.nowPlaying.start !== p.playerData.lastStartTime) p.applyNowPlaying(null);
    if (data.video && Number.isFinite(Number(data.video.lastStartTime)) && Number.isFinite(Number(data.video.currentTime)) && !data.video.paused) {
      p.clockSkew = Date.now() / 1e3 - (Number(data.video.lastStartTime) + Number(data.video.currentTime));
    }
    if (data.type === "stop" && p.holdTimer) p.endHold();
    if (data.type === "stop" && p.readyToPlay && !p.previewVideo) loadSilence(p);
    if (data.type === "initial-sync" && p.readyToPlay && !p.previewVideo) {
      if (p.initialSyncComplete) catchUp(p, before);
      else p.playInitialSync();
    }
  }
  function loadSilence(p) {
    clearTimeout(p.resumeSyncTimer);
    p.player.loadVideoById(p.core.getId(SILENCE_VIDEO_URL), 0);
    p.currentVideo = null;
    p.lastUrl = null;
  }
  function catchUp(p, before) {
    const now = p.playerData;
    if (!now) return;
    const list = now.playlist || [];
    const track = list[now.currentTrack || 0];
    if (!track) {
      if (p.holdTimer) p.endHold();
      if (p.currentVideo || before && before.playlist && before.playlist.length) loadSilence(p);
      return;
    }
    if (!p.currentVideo || p.currentVideo.link !== track.link) {
      if (p.holdTimer) p.endHold();
      p.initialSyncComplete = false;
      p.playInitialSync();
    } else if (before && !!before.paused !== !!now.paused) {
      if (now.paused) p.holdPausedAt(Number(now.currentTime) || 0);
      else {
        p.endPausedFrame(false);
        p.player.playVideo();
        p.syncAfterLoad();
      }
    }
  }
  function trackChanged(p, json) {
    const data = json.data;
    if (p.nowPlaying && !(data && data.newLastStartTime === p.nowPlaying.start)) p.applyNowPlaying(null);
    if (data && Number(data.newCurrentTime) < 0 && data.paused !== true && Number.isFinite(Number(data.newLastStartTime))) {
      p.clockSkew = Date.now() / 1e3 - (Number(data.newLastStartTime) + Number(data.newCurrentTime));
    }
    if (p.playerData && p.readyToPlay) {
      p.applyTrackChange(data);
    } else {
      p.pendingTrackChange = data;
    }
  }
  function readyStart(p, json) {
    const d = json.data;
    if (!d || !p.playerData) return;
    const track = p.playerData.playlist && p.playerData.currentTrack !== void 0 ? p.playerData.playlist[p.playerData.currentTrack] : void 0;
    if (!track || track.link !== d.link || p.playerData.paused) return;
    p.playerData.lastStartTime = d.newLastStartTime;
    p.playerData.currentTime = d.newCurrentTime;
    if (p.pendingTrackChange) {
      p.pendingTrackChange.newLastStartTime = d.newLastStartTime;
      p.pendingTrackChange.newCurrentTime = d.newCurrentTime;
      return;
    }
    if (p.previewVideo) return;
    const left = Math.max(0, -Number(d.newCurrentTime) || 0);
    console.log(`[PLAYER] Every screen has loaded the track; starting in ${left.toFixed(1)}s.`);
    if (p.holdTimer) p.holdUntil = Date.now() + left * 1e3;
    else if (left > 0) p.holdStart(left);
  }
  function livePosition(p, json) {
    if (p.holdTimer) p.endHold();
    const data = json.data;
    if (p.playerData && data) {
      p.playerData.lastStartTime = data.newLastStartTime;
      p.playerData.currentTime = data.newCurrentTime;
      const allItems = [...p.playerData.playlist || [], p.currentVideo];
      allItems.forEach((v) => {
        if (v && v.link === data.link) {
          v.live = true;
          v.liveStart = data.liveStart;
        }
      });
      const pending = p.pendingTrackChange;
      if (pending) {
        const list = pending.playlist || p.playerData.playlist || [];
        const listItem = list[pending.newTrackIndex];
        const link = pending.track && pending.track.link || listItem && listItem.link;
        if (link === data.link) {
          [pending.track, listItem].forEach((v) => {
            if (v && v.link === data.link) {
              v.live = true;
              v.liveStart = data.liveStart;
            }
          });
          pending.newLastStartTime = data.newLastStartTime;
          pending.newCurrentTime = data.newCurrentTime;
        }
      }
      if (p.currentVideo && p.currentVideo.link === data.link && !p.previewVideo && !p.playerData.paused) {
        p.syncAfterLoad();
      }
    }
  }
  function hostSeek(p, json) {
    const data = json.data;
    if (p.holdTimer) {
      clearInterval(p.holdTimer);
      p.holdTimer = null;
      p.hideCountdown();
    }
    if (p.playerData && data) {
      p.playerData.lastStartTime = data.newLastStartTime;
      p.playerData.currentTime = data.newCurrentTime;
      if (typeof data.paused === "boolean") p.playerData.paused = data.paused;
    }
    if (p.previewVideo) return;
    if (p.player && p.readyToPlay && p.playerData && data) {
      const oldTime = p.player.getCurrentTime();
      const newTime = data.newCurrentTime;
      const diff = newTime - oldTime;
      if (p.playerData.paused) p.holdPausedAt(newTime);
      else {
        p.player.seekTo(newTime);
        p.player.playVideo();
      }
      const moved = Number.isFinite(Number(data.skipped)) ? Number(data.skipped) : diff;
      const amount = `${moved < 0 ? "-" : "+"}${p.durationText(Math.abs(moved))}`;
      p.core.showToast(
        data.seek ? `Host seek to ${p.durationText(newTime, true)} (${amount})` : `Host skip: ${amount}`
      );
      p.disableAutoSync(true);
    }
  }
  function pauseStateChanged(p, json) {
    const data = json.data;
    console.log("[PLAYER] PAUSE_STATE_CHANGED received from world", data);
    if (p.playerData && data) {
      p.playerData.paused = data.paused;
      p.playerData.currentTime = data.currentTime;
      p.playerData.lastStartTime = data.lastStartTime;
    }
    if (p.previewVideo) return;
    if (p.player && p.readyToPlay && data) {
      const { paused, currentTime } = data;
      if (!paused) p.endPausedFrame(false);
      if (paused) {
        console.log("[PLAYER] Pausing YouTube");
        p.holdPausedAt(Number(currentTime), false);
        p.core.showToast("Host paused playback.");
      } else if (Number(currentTime) < 0) {
        console.log("[PLAYER] Resuming during the countdown,", -currentTime, "s left");
        clearTimeout(p.resumeSyncTimer);
        try {
          p.player.seekTo(0);
        } catch (e) {
        }
        p.holdStart(-Number(currentTime));
        p.core.showToast("Host resumed playback.");
      } else if (p.liveUnsynced(p.currentVideo)) {
        console.log("[PLAYER] Resuming a live video at its live point");
        p.seekLiveEdge();
        p.player.playVideo();
        p.core.showToast("Host resumed playback.");
      } else {
        console.log("[PLAYER] Resuming YouTube at", currentTime);
        p.player.seekTo(currentTime);
        p.player.playVideo();
        p.core.showToast("Host resumed playback.");
        clearTimeout(p.resumeSyncTimer);
        p.resumeSyncTimer = setTimeout(() => {
          if (!p.player || p.playerData && p.playerData.paused) return;
          p.resumeSyncPending = true;
          p.isResumingFromPassthrough = true;
          p.core.sendMessage({ path: Commands.REQUEST_SYNC, data: { clientTimestamp: Date.now() } });
        }, 1500);
      }
    } else {
      console.log("[PLAYER] Player not ready or missing", { player: !!p.player, ready: p.readyToPlay });
    }
  }

  // src/player/messaging-parse.ts
  function parseMessage(p, msg) {
    let json;
    try {
      json = JSON.parse(msg);
    } catch (e) {
      return;
    }
    if (json && typeof json.km === "boolean") p.core.isKaraoke = json.km;
    if (json && typeof json.cc === "boolean" && json.cc !== (p.core.captions !== false)) {
      p.core.captions = json.cc;
      p.applyCaptions(true);
    }
    if (json && json.ly) p.core.lyrics = json.ly;
    switch (json.path) {
      // Words from the world (a video YouTube won't play here, which its player didn't take back).
      case Commands.SCREEN_NOTICE: {
        const d = json.data;
        if (d && typeof d.text === "string") p.core.showToast(d.text.slice(0, 300), NOTICE_MS);
        break;
      }
      case Commands.SET_VOLUME: {
        const vol = Number(json.data);
        if (vol >= 0 && vol <= 100) {
          p.core.params.volume = vol;
          p.setVolume(json.type);
          p.setMute();
          p.sendBrowserMessage(json);
        }
        break;
      }
      case Commands.TUBI_STREAM_RESULT: {
        const d = json.data || {};
        const wait = d.n !== void 0 && p.tubiAsks ? p.tubiAsks.get(d.n) : void 0;
        if (wait) {
          p.tubiAsks.delete(d.n);
          clearTimeout(wait.timer);
          wait.resolve(
            d.ok && /^https:\/\//.test(String(d.url || "")) ? { url: d.url, mature: d.mature !== false } : null
          );
        }
        break;
      }
      case Commands.PREVIEW_VIDEO:
        p.applyPreview(json.data || null);
        break;
      case Commands.SKIP_BACK:
      case Commands.SKIP_FORWARD:
        skipHere(p, json);
        break;
      case Commands.AUTO_SYNC:
        if (json.data) {
          p.enableAutoSync();
        } else {
          p.disableAutoSync();
        }
        break;
      case Commands.PLAYBACK_UPDATE:
        playbackUpdate(p, json);
        break;
      case Commands.PLAYLIST_UPDATED: {
        const data = json.data;
        if (p.playerData) {
          p.playerData.playlist = data.playlist;
          p.playerData.currentTrack = data.currentTrack;
        }
        if (p.pendingTrackChange) {
          p.pendingTrackChange.playlist = data.playlist;
          p.pendingTrackChange.newTrackIndex = data.currentTrack;
        }
        break;
      }
      // --- Add granular playlist management to keep the player's state in sync ---
      case Commands.ITEM_REMOVED: {
        const data = json.data;
        if (p.playerData && p.playerData.playlist) {
          p.playerData.playlist.splice(data.index, 1);
          p.playerData.currentTrack = data.newCurrentTrack;
        }
        break;
      }
      case Commands.ITEM_APPENDED: {
        const data = json.data;
        if (p.playerData && p.playerData.playlist) {
          p.playerData.playlist.push(data.video);
        }
        break;
      }
      case Commands.ITEM_INSERTED: {
        const data = json.data;
        if (p.playerData && p.playerData.playlist) {
          p.playerData.playlist.splice(data.index, 0, data.video);
        }
        break;
      }
      case Commands.ITEM_MOVED: {
        const data = json.data;
        if (p.playerData && p.playerData.playlist) {
          const { oldIndex, newIndex, newCurrentTrack } = data;
          const [itemToMove] = p.playerData.playlist.splice(oldIndex, 1);
          p.playerData.playlist.splice(newIndex, 0, itemToMove);
          p.playerData.currentTrack = newCurrentTrack;
        }
        break;
      }
      case Commands.ITEM_REPLACED: {
        const data = json.data;
        if (p.playerData && p.playerData.playlist) {
          const { index, newVideo } = data;
          if (p.playerData.playlist[index]) {
            p.playerData.playlist[index] = newVideo;
          }
        }
        break;
      }
      case Commands.NOW_PLAYING: {
        const data = json.data;
        if (data) {
          p.applyNowPlaying({
            link: String(data.link || ""),
            text: String(data.text || ""),
            start: data.start
          });
        }
        break;
      }
      case Commands.TRACK_CHANGED:
        trackChanged(p, json);
        break;
      case Commands.READY_START:
        readyStart(p, json);
        break;
      case Commands.LIVE_POSITION:
        livePosition(p, json);
        break;
      case Commands.HOST_SEEK:
        hostSeek(p, json);
        break;
      case "pause-state-changed":
        pauseStateChanged(p, json);
        break;
      case Commands.LYRICS_MODE:
        p.core.lyrics = json.data === "on" || json.data === "off" ? json.data : "auto";
        break;
      case Commands.LYRICS_CHANGED:
        if (p.playerData) setLyricsOf(p.playerData.playlist || [], json.data);
        setLyricsOf([p.previewVideo], json.data, true);
        break;
      case Commands.CAPTIONS:
        p.core.captions = json.data !== false;
        p.applyCaptions(true);
        break;
      case Commands.CAPTION_TRACK:
        captionTrack(p, json);
        break;
      case Commands.MUTE:
        p.core.params.mute = json.data;
        p.core.showToast(p.core.params.mute === true || p.core.params.mute === "true" ? "mute" : "unmute");
        p.setMute();
        break;
      case Commands.SYNC_TIME:
        handleSyncTime(p, json.data);
        break;
    }
  }
  function captionTrack(p, json) {
    const d = json.data || {};
    if (typeof d.videoId !== "string" || typeof d.id !== "string") return;
    if (!p.chosenCaptions) p.chosenCaptions = /* @__PURE__ */ new Map();
    p.chosenCaptions.delete(d.videoId);
    p.chosenCaptions.set(d.videoId, d.id);
    while (p.chosenCaptions.size > 20) {
      const oldest = p.chosenCaptions.keys().next().value;
      if (oldest !== void 0) p.chosenCaptions.delete(oldest);
    }
    let nowVideo = "";
    try {
      nowVideo = (p.player && p.player.getVideoData && p.player.getVideoData() || {}).video_id || "";
    } catch (e) {
    }
    if (nowVideo !== d.videoId) return;
    p.captionAnswerDue = true;
    if (p.core.captions !== false && !p.lyricsUp) p.pickCaptionTrack(0);
  }

  // src/player/messaging.ts
  function playPlaylist(p, shouldClear) {
    if (p.core.isKaraoke) return;
    p.core.sendMessage({
      path: Commands.FROM_PLAYLIST,
      data: { id: p.core.params.playlist, shouldClear, fromPlayer: true }
    });
  }
  function reportMediaDuration(p, link, seconds) {
    if (p.previewVideo) return;
    const video = p.currentVideo;
    if (!video || video.link !== link || video.duration) return;
    p.core.sendMessage({ path: Commands.MEDIA_DURATION, data: { link, duration: seconds } });
  }

  // src/player/overlays.ts
  function setupStatusDisplay(p) {
    const statusContainer = document.createElement("div");
    statusContainer.id = "status";
    Object.assign(statusContainer.style, {
      position: "fixed",
      left: "10px",
      background: "rgba(0, 0, 0, 0.7)",
      color: "white",
      padding: "5px 10px",
      borderRadius: "5px",
      fontFamily: "monospace",
      fontSize: "14px",
      zIndex: "9999",
      display: "none",
      // Initially hidden
      flexDirection: "column",
      gap: "5px"
      // Removed the fixed height to prevent it from extending to the bottom.
    });
    const textDisplay = document.createElement("div");
    textDisplay.id = "status-text";
    statusContainer.appendChild(textDisplay);
    const graphsContainer = document.createElement("div");
    Object.assign(graphsContainer.style, {
      display: "flex",
      gap: "10px",
      flexDirection: "column"
      // Stack graphs vertically
    });
    statusContainer.appendChild(graphsContainer);
    const driftGraphContainer = document.createElement("div");
    driftGraphContainer.id = "drift-graph";
    Object.assign(driftGraphContainer.style, {
      display: "flex",
      alignItems: "flex-end",
      gap: "1px",
      borderLeft: "1px solid #888",
      borderBottom: "1px solid #888",
      padding: "2px",
      height: "50px"
      // Set a fixed height for the graph
    });
    graphsContainer.appendChild(driftGraphContainer);
    const latencyGraphContainer = document.createElement("div");
    latencyGraphContainer.id = "latency-graph";
    Object.assign(latencyGraphContainer.style, {
      display: "flex",
      alignItems: "flex-end",
      gap: "1px",
      borderLeft: "1px solid #888",
      borderBottom: "1px solid #888",
      padding: "2px",
      height: "50px"
      // Set a fixed height for the graph
    });
    graphsContainer.appendChild(latencyGraphContainer);
    document.body.appendChild(statusContainer);
    p.statusElement = statusContainer;
    p.statusTextElement = textDisplay;
    p.driftGraphElement = driftGraphContainer;
    p.latencyGraphElement = latencyGraphContainer;
  }
  function updateGraphDisplay(p, currentDrift, currentLatency) {
    p.statusTextElement.innerHTML = `Drift: ${Math.round(currentDrift * 1e3)}ms | Latency: ${Math.round(currentLatency * 1e3)}ms`;
    p.driftGraphElement.innerHTML = "";
    p.driftHistory.forEach((driftMs) => {
      const bar = document.createElement("div");
      const height = Math.min(50, Math.abs(driftMs) * 0.2);
      let color = "#4caf50";
      if (Math.abs(driftMs) > SMALL_DRIFT_THRESHOLD * 1e3) {
        color = driftMs > 0 ? "#ffeb3b" : "#03a9f4";
      }
      if (Math.abs(driftMs) > LARGE_DRIFT_THRESHOLD * 1e3) {
        color = "#f44336";
      }
      Object.assign(bar.style, {
        width: "2px",
        height: `${height}px`,
        backgroundColor: color
      });
      p.driftGraphElement.appendChild(bar);
    });
    p.latencyGraphElement.innerHTML = "";
    p.latencyHistory.forEach((latencyMs) => {
      const bar = document.createElement("div");
      const height = Math.min(50, latencyMs * 0.2);
      let color = "#4caf50";
      if (latencyMs > 100) color = "#ffeb3b";
      if (latencyMs > 200) color = "#ff9800";
      if (latencyMs > 300) color = "#f44336";
      Object.assign(bar.style, {
        width: "2px",
        height: `${height}px`,
        backgroundColor: color
      });
      p.latencyGraphElement.appendChild(bar);
    });
  }
  function showCountdown(p, number, singer, title) {
    let el = p.countdownEl;
    if (!el) {
      if (!document.getElementById("fvp-countdown-style")) {
        const style = document.createElement("style");
        style.id = "fvp-countdown-style";
        style.textContent = `
            #fvp-countdown { position: fixed; inset: 0; z-index: 99999; display: flex; flex-direction: column;
              align-items: center; justify-content: center; color: #fff; font-family: 'Roboto', sans-serif;
              background: radial-gradient(circle at center, rgba(74,20,140,0.92) 0%, rgba(10,10,25,0.97) 70%);
              opacity: 1; transition: opacity 0.25s ease-out; pointer-events: none; text-align: center; }
            #fvp-countdown.out { opacity: 0; }
            #fvp-countdown .who { font-size: 6vh; font-weight: 700; letter-spacing: 0.04em; color: #ffd54f; text-shadow: 0 0 2vh rgba(255,213,79,0.6); max-width: 90vw; }
            #fvp-countdown .what { font-size: 3.6vh; margin-top: 1vh; opacity: 0.85; max-width: 80vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            #fvp-countdown .ring { position: relative; width: 44vh; height: 44vh; margin-top: 4vh; display: flex; align-items: center; justify-content: center; }
            #fvp-countdown svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
            #fvp-countdown circle { fill: none; stroke-width: 6; }
            #fvp-countdown .track { stroke: rgba(255,255,255,0.15); }
            #fvp-countdown .sweep { stroke: #00e5ff; stroke-linecap: round; stroke-dasharray: 283; }
            #fvp-countdown .sweep.run { animation: fvp-sweep 1s linear; }
            #fvp-countdown .num { font-size: 30vh; font-weight: 900; line-height: 1; text-shadow: 0 0 4vh rgba(0,229,255,0.9), 0 0 10vh rgba(213,0,249,0.7); }
            #fvp-countdown .num.pop { animation: fvp-pop 1s cubic-bezier(.2,1.6,.4,1); }
            #fvp-countdown .ready { font-size: 4vh; margin-top: 3vh; letter-spacing: 0.3em; text-transform: uppercase; opacity: 0.8; }
            @keyframes fvp-pop { 0% { transform: scale(2.4); opacity: 0; } 25% { transform: scale(1); opacity: 1; } 80% { transform: scale(1); opacity: 1; } 100% { transform: scale(0.7); opacity: 0.2; } }
            @keyframes fvp-sweep { from { stroke-dashoffset: 0; } to { stroke-dashoffset: 283; } }`;
        document.head.appendChild(style);
      }
      el = p.countdownEl = document.createElement("div");
      el.id = "fvp-countdown";
      el.innerHTML = '<div class="who"></div><div class="what"></div><div class="ring"><svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="45"></circle><circle class="sweep" cx="50" cy="50" r="45"></circle></svg><div class="num"></div></div><div class="ready">Get ready</div>';
      document.body.appendChild(el);
    }
    clearTimeout(p.countdownHideTimer);
    el.classList.remove("out");
    if (singer !== void 0) el.querySelector(".who").textContent = singer ? `Now singing: ${singer}` : "";
    if (title !== void 0) el.querySelector(".what").textContent = title || "";
    if (number == null) return;
    const num = el.querySelector(".num");
    const sweep = el.querySelector(".sweep");
    num.textContent = String(number);
    num.classList.remove("pop");
    sweep.classList.remove("run");
    void num.offsetWidth;
    num.classList.add("pop");
    sweep.classList.add("run");
  }
  function updateLoading(p) {
    const video = p.previewVideo || p.currentVideo;
    const pd = p.playerData;
    const roomTrack = pd && Array.isArray(pd.playlist) && pd.currentTrack !== void 0 ? pd.playlist[pd.currentTrack] : null;
    const active = !!(video && video.link) && (p.previewVideo ? true : !!(roomTrack && roomTrack.link === video.link));
    const failure = active && video && p.failure && p.failure.link === video.link ? p.failure : null;
    let want = active && !!video && video.link !== p.unplayableLink && !p.countdownEl && !(pd && pd.paused && !p.previewVideo);
    if (want && video && p.player) {
      try {
        if (p.player.getPlayerState() === YT.PlayerState.PLAYING && p.hasTrackLoaded(video)) p.loadedLink = video.link;
      } catch (e) {
      }
    }
    if (want && video && p.loadedLink === video.link) want = false;
    if (want && video && p.loadingFor !== video.link) {
      p.loadingFor = video.link;
      p.loadingSince = Date.now();
    }
    if (want && video && window.MediaSources && /^twitch/.test((window.MediaSources.detect(video.link) || { type: "" }).type || "")) {
      want = false;
    }
    if (video && p.shownLink === video.link) want = false;
    if (want && (Date.now() - (p.loadingSince || 0) < LOADING_SHOW_MS || Date.now() - (p.loadingSince || 0) > LOADING_MAX_MS)) {
      want = false;
    }
    if (failure) want = true;
    let el = p.loadingEl;
    if (!want || !video) {
      if (el) {
        el.remove();
        p.loadingEl = null;
      }
      return;
    }
    if (!el) {
      el = p.loadingEl = document.createElement("div");
      Object.assign(el.style, {
        position: "fixed",
        inset: "0",
        zIndex: "99990",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.72)",
        color: "#fff",
        fontFamily: "'Roboto', sans-serif",
        pointerEvents: "none",
        textAlign: "center"
      });
      el.innerHTML = '<div class="head" style="font-size: 9vh; font-weight: 700; letter-spacing: 0.04em">Loading...</div><div class="why" style="display: none; font-size: 5vh; margin-top: 2vh; max-width: 85vw; line-height: 1.3"></div><div class="what" style="font-size: 4vh; margin-top: 2vh; opacity: 0.85; max-width: 85vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"></div>';
      document.body.appendChild(el);
    }
    const head = el.querySelector(".head");
    const why = el.querySelector(".why");
    const headText = failure ? "Can't play this here" : "Loading...";
    if (head.textContent !== headText) head.textContent = headText;
    const whyText = failure ? failure.message : "";
    if (why.textContent !== whyText) why.textContent = whyText;
    why.style.display = failure ? "" : "none";
    const what = el.querySelector(".what");
    const title = video.title || "";
    if (what.textContent !== title) what.textContent = title;
  }
  function hideCountdown(p) {
    const el = p.countdownEl;
    if (!el) return;
    p.countdownEl = null;
    el.classList.add("out");
    p.countdownHideTimer = setTimeout(() => el.remove(), 300);
  }
  function restartLoading(p) {
    if (p.stall) p.stall.playedLink = null;
    p.loadedLink = null;
    p.loadingFor = null;
    p.loadingSince = 0;
  }

  // src/player/playback.ts
  function waitFor(seconds) {
    return new Promise((resolve) => {
      setTimeout(() => resolve(), seconds * 1e3);
    });
  }
  function startPlaying(p) {
    if (p.readyToPlay) return;
    p.readyToPlay = true;
    if (p.previewVideo) {
      if (p.pendingTrackChange && p.playerData) p.applyTrackChange(p.pendingTrackChange);
      p.pendingTrackChange = null;
      p.initialSyncComplete = true;
      return;
    }
    if (p.pendingTrackChange && p.playerData) {
      const data = p.pendingTrackChange;
      p.pendingTrackChange = null;
      p.applyTrackChange(data);
    } else {
      p.playInitialSync();
    }
  }
  function playInitialSync(p) {
    if (p.previewVideo) {
      p.initialSyncComplete = true;
      return;
    }
    if (!p.playerData || !p.playerData.playlist || !p.playerData.playlist.length || p.initialSyncComplete) return;
    const d = p.playerData;
    const live = Date.now() / 1e3 - (p.clockSkew || 0) - Number(d.lastStartTime);
    const start = !d.paused && Number.isFinite(live) ? Math.max(0, live) : d.currentTime;
    p.playVidya(d.currentTrack, start, true);
    p.initialSyncComplete = true;
    if (!d.paused && live < 0 && live > -30) p.holdStart(-live);
    else if (!d.paused) p.syncAfterLoad();
    if (p.autoSync) {
      p.syncIntervalMs = SYNC_INTERVAL_FAST;
      p.scheduleNextSync();
    }
  }
  function startPlayerOrNot(p) {
    if (p.player && !p.isPlayerStarted && p.core.connected() && !p.readyToPlay) {
      p.clickMiddle();
      p.isPlayerStarted = true;
    }
  }
  function seek(p, time) {
    if (p.player) {
      const timeForward = p.player.getCurrentTime() + time;
      p.player.seekTo(timeForward);
      return "Seeking to: " + timeForward;
    }
    return void 0;
  }
  function applyNowPlaying(p, np) {
    p.nowPlaying = np;
    if (p.player && typeof p.player.setNowPlaying === "function") {
      p.player.setNowPlaying(np ? np.link : "", np ? np.text : "");
    }
  }
  function applyTrackChange(p, data) {
    const pd = p.playerData;
    if (data.playlist) {
      pd.playlist = data.playlist;
    }
    if (!Array.isArray(pd.playlist)) pd.playlist = [];
    pd.currentTrack = data.newTrackIndex;
    pd.lastStartTime = data.newLastStartTime;
    pd.currentTime = Number(data.newCurrentTime) || 0;
    if (typeof data.paused === "boolean") pd.paused = data.paused;
    const index = data.newTrackIndex;
    p.core.fixTrackMismatch(pd, data);
    p.initialSyncComplete = true;
    if (p.previewVideo) return;
    let at = Number(data.newCurrentTime) || 0;
    if (at < 0 && Number.isFinite(p.clockSkew) && Number.isFinite(Number(data.newLastStartTime))) {
      at = Math.max(at, Date.now() / 1e3 - p.clockSkew - Number(data.newLastStartTime));
    }
    p.playVidya(index, Math.max(0, at), true, void 0, data.track);
    clearInterval(p.holdTimer);
    p.holdTimer = null;
    p.hideCountdown();
    if (pd.paused) return;
    if (at < 0) p.holdStart(-at);
    else p.syncAfterLoad();
    if (p.autoSync) {
      p.syncIntervalMs = SYNC_INTERVAL_FAST;
      p.scheduleNextSync();
    }
  }
  function holdStart(p, seconds) {
    clearTimeout(p.resumeSyncTimer);
    p.holdUntil = Date.now() + seconds * 1e3;
    console.log(`[PLAYER] Holding the new track for ${seconds.toFixed(1)}s so everyone starts together.`);
    let shown = 0;
    const video = p.currentVideo || null;
    const countdown = p.core.isKaraoke === true;
    if (countdown) {
      const singer = video ? video.user ? video.user.name : video.user : void 0;
      p.showCountdown(null, singer, video ? video.title : void 0);
    }
    let readySent = false;
    const start = p.playerData ? Number(p.playerData.lastStartTime) : NaN;
    const ready = () => {
      if (readySent || !(video && video.link)) return;
      readySent = true;
      p.core.sendMessage({
        path: Commands.TRACK_READY,
        data: Object.assign({ link: video.link }, Number.isFinite(start) ? { start } : {})
      });
    };
    p.holdLoaded = () => {
      try {
        p.player.pauseVideo();
        if (p.player.getCurrentTime() > 0.2) p.player.seekTo(0);
      } catch (e) {
      }
      ready();
    };
    try {
      if (p.player.getPlayerState() === YT.PlayerState.PLAYING && p.hasTrackLoaded(video)) p.holdLoaded();
    } catch (e) {
    }
    clearInterval(p.holdTimer);
    p.holdTimer = setInterval(() => {
      const paused = p.playerData && p.playerData.paused;
      let live = false;
      try {
        live = p.isLiveTrack(video);
      } catch (e) {
      }
      if (Date.now() >= p.holdUntil || p.previewVideo || paused || live) {
        p.endHold();
        if (p.previewVideo || paused) return;
        if (live) {
          ready();
          try {
            p.player.playVideo();
          } catch (e) {
          }
          return;
        }
        let state;
        try {
          state = p.player.getPlayerState();
        } catch (e) {
        }
        console.log(`[PLAYER] Countdown over, playing (the player's state was ${state}).`);
        try {
          p.player.playVideo();
        } catch (e) {
        }
        p.syncAfterLoad();
        return;
      }
      const left = Math.ceil((p.holdUntil - Date.now()) / 1e3);
      if (countdown && left !== shown && left <= COUNTDOWN_NUMBERS_S) {
        shown = left;
        p.showCountdown(left);
      }
      try {
        const state = p.player.getPlayerState();
        if (!p.hasTrackLoaded(video)) {
        } else if (state === YT.PlayerState.PLAYING) {
          p.holdLoaded();
        } else if (state === YT.PlayerState.PAUSED && p.loadedSome()) {
          ready();
        }
      } catch (e) {
      }
    }, 150);
  }
  function hasTrackLoaded(p, video) {
    try {
      if (p.player.isYouTube && !p.player.isYouTube()) return true;
      if (!video || !video.link) return false;
      const yt = p.yt || p.player;
      const d = yt.getVideoData && yt.getVideoData();
      return !!(d && d.video_id && d.video_id === p.core.getId(video.link));
    } catch (e) {
      return false;
    }
  }
  function endHold(p) {
    clearInterval(p.holdTimer);
    p.holdTimer = null;
    p.holdLoaded = null;
    p.hideCountdown();
  }
  function loadedSome(p) {
    try {
      if (p.player.isYouTube && !p.player.isYouTube()) return true;
      if (!p.hasTrackLoaded(p.currentVideo)) return false;
      const yt = p.yt || p.player;
      return typeof yt.getVideoLoadedFraction === "function" && yt.getVideoLoadedFraction() > 0 && typeof yt.getDuration === "function" && yt.getDuration() > 0;
    } catch (e) {
      return false;
    }
  }
  function applyPreview(p, video) {
    clearTimeout(p.resumeSyncTimer);
    p.resumeSyncPending = false;
    p.isResumingFromPassthrough = false;
    if (video && video.link) {
      p.endPausedFrame(false);
      p.previewVideo = video;
      if (p.pendingTrackChange && p.playerData) {
        const pending = p.pendingTrackChange;
        p.pendingTrackChange = null;
        p.applyTrackChange(pending);
      }
      p.readyToPlay = true;
      clearTimeout(p.syncTimeout);
      try {
        p.player.setPlaybackRate(1);
      } catch (e) {
      }
      p.failure = null;
      p.shownLink = "";
      const start = Math.max(0, Number(video.start) || 0);
      if (p.player.loadMedia) p.player.loadMedia(video.link, start, video);
      else p.player.loadVideoById(p.core.getId(video.link), start);
      p.player.playVideo();
      p.restartLoading();
      p.setVolume("spatial");
      p.lastUrl = video.link;
      p.currentVideo = video;
      p.core.showToast("Previewing: " + (video.title || "song"));
      return;
    }
    if (!p.previewVideo) return;
    p.previewVideo = null;
    p.lastUrl = null;
    try {
      p.player.setPlaybackRate(1);
    } catch (e) {
    }
    const d = p.playerData;
    if (d && Array.isArray(d.playlist) && d.playlist.length > 0 && d.currentTrack !== void 0 && d.playlist[d.currentTrack]) {
      const live = Date.now() / 1e3 - (p.clockSkew || 0) - Number(d.lastStartTime);
      const counting = !d.paused && live < 0 && live > -30;
      const start = d.paused ? Math.max(0, Number(d.currentTime) || 0) : counting ? 0 : Math.max(0, p.worldTime());
      p.playVidya(d.currentTrack, start, true);
      p.initialSyncComplete = true;
      if (counting) p.holdStart(-live);
      else if (!d.paused) p.syncAfterLoad();
      if (p.autoSync) {
        p.syncIntervalMs = SYNC_INTERVAL_FAST;
        p.scheduleNextSync();
      }
    } else {
      p.currentVideo = null;
      if (p.player.loadMedia) p.player.loadMedia(SILENCE_VIDEO_URL, 0);
      else p.player.loadVideoById(p.core.getId(SILENCE_VIDEO_URL), 0);
      p.core.showToast("Preview stopped");
    }
  }
  function playVidya(p, currentTrack, currentTime, force, _volume, track) {
    if (p.playerData) {
      const video = track || p.playerData.playlist && p.playerData.playlist[currentTrack];
      if (!video) {
        console.warn(`[PLAYER] No track at index ${currentTrack}.`);
        return;
      }
      if (p.lastUrl !== video.link || force) {
        const start = p.startAt(video, currentTime);
        p.liveJumped = null;
        p.failure = null;
        p.shownLink = "";
        p.endPausedFrame(false);
        if (p.player.loadMedia) p.player.loadMedia(video.link, start, video);
        else p.player.loadVideoById(p.core.getId(video.link), start);
        p.restartLoading();
        if (p.playerData.paused && (!p.player.isYouTube || p.player.isYouTube())) {
          p.showPausedFrame(video, start);
        } else if (p.playerData.paused) {
          p.player.pauseVideo();
        } else {
          p.player.playVideo();
        }
        p.core.showToast("Playing: " + video.title);
        p.setVolume("spatial");
      }
      p.lastUrl = video.link;
      p.currentVideo = video;
    } else {
      console.log("No player data!");
    }
  }
  function showPausedFrame(p, video, start) {
    p.pausedFrame = { link: video.link, start: Number.isFinite(start) ? start : null, skip: 0 };
    try {
      p.player.mute();
    } catch (e) {
    }
    p.player.playVideo();
    clearTimeout(p.pausedFrameTimer);
    p.pausedFrameTimer = setTimeout(() => p.endPausedFrame(true), PAUSED_FRAME_MAX_MS);
  }
  function holdPausedAt(p, time, seek2 = true) {
    if (p.pausedFrame) {
      if (Number.isFinite(Number(time))) p.pausedFrame.start = Number(time);
      return;
    }
    if (seek2) p.player.seekTo(time);
    p.player.pauseVideo();
  }
  function endPausedFrame(p, pause) {
    const f = p.pausedFrame;
    if (!f) return;
    p.pausedFrame = null;
    clearTimeout(p.pausedFrameTimer);
    const video = p.currentVideo;
    if (pause && p.playerData && p.playerData.paused && !p.previewVideo && video && video.link === f.link) {
      try {
        p.player.pauseVideo();
        if (f.start !== null) p.player.seekTo(f.start);
        else if (f.skip && p.hasTrackLoaded(video)) {
          p.player.seekTo(Math.max(0, p.player.getCurrentTime() + f.skip));
        }
      } catch (e) {
      }
    }
    try {
      p.setMute();
    } catch (e) {
    }
  }
  function setMute(p) {
    if (p.pausedFrame || p.core.params.mute === "true" || p.core.params.volume === 0) {
      p.player.mute();
    } else {
      p.player.unMute();
    }
  }
  function setVolume(p, type) {
    p.core.params.volume = Number(p.core.params.volume);
    if (p.player.getVolume() != p.core.params.volume) {
      p.player.setVolume(p.core.params.volume);
      if (type === "world") {
        clearTimeout(p.spatialUpdateTimeout);
        return;
      }
      const isSpatial = type === "spatial";
      if (isSpatial && p.core.params["spatial-toasts"] === "false") return;
      const showToast = () => p.core.showToast((isSpatial ? "(spatial) " : "") + "vol: " + p.core.params.volume + "%");
      if (isSpatial) {
        clearTimeout(p.spatialUpdateTimeout);
        p.spatialUpdateTimeout = setTimeout(() => showToast(), 600);
      } else {
        showToast();
      }
    }
  }

  // src/player/stall.ts
  function startStallWatch(p) {
    if (p.stall) return;
    p.stall = { lastTime: null, lastProgress: Date.now(), stage: 0 };
    setInterval(() => p.checkStall(), STALL_CHECK_MS);
  }
  function checkStall(p, spaceFrame) {
    const s = p.stall;
    const now = Date.now();
    const pl = p.player;
    const d = p.playerData;
    const video = p.currentVideo;
    const watching = pl && p.ytReady && p.readyToPlay && !p.pendingYt && !p.previewVideo && video && d && !d.paused && !p.holdTimer && !document.hidden && (!pl.isYouTube || pl.isYouTube()) && video.link !== p.unplayableLink;
    let t;
    let state;
    try {
      t = pl.getCurrentTime();
      state = pl.getPlayerState();
    } catch (e) {
      t = null;
    }
    if (!Number.isFinite(t)) t = null;
    if (!watching || t === null || state === YT.PlayerState.ENDED || s.link !== video.link) {
      s.lastTime = null;
      s.lastProgress = now;
      s.stage = 0;
      if (video && s.link !== video.link) s.askedClick = null;
      if (!video || video.link !== s.link) p.stalledRebuild = void 0;
      s.link = video ? video.link : void 0;
      return;
    }
    if (state === YT.PlayerState.PLAYING && s.lastTime !== null && t > s.lastTime) {
      if (s.stage) p.worldLog("[PLAYER] YouTube is playing again.");
      p.stalledRebuild = void 0;
      s.playedLink = video.link;
      s.lastTime = t;
      s.lastProgress = now;
      s.stage = 0;
      return;
    }
    if (state === YT.PlayerState.PLAYING && s.lastTime !== null && t < s.lastTime) s.lastTime = t;
    if (s.lastTime === null) s.lastTime = t;
    const stalled = now - s.lastProgress;
    const id = p.core.getId(video.link);
    const neverStarted = s.stage === 0 && stalled > STALL_RELOAD_MS && s.playedLink !== video.link;
    const rebuild = neverStarted || s.stage === 1 && stalled > STALL_REBUILD_MS;
    const askClick = spaceFrame && s.askedClick !== video.link && rebuild;
    if (askClick) {
      s.askedClick = video.link;
      p.worldLog(
        `[PLAYER] YouTube ${s.playedLink === video.link ? "still isn't playing" : "never started"} (state ${state}) on the space-page screen, which can't be clicked: asking for a screen that can.`,
        true
      );
      p.sendBrowserMessage({ path: Commands.NEEDS_CLICK, data: { link: video.link } });
    }
    if (p.core.isKaraoke && p.stalledRebuild === video.link && stalled > STALL_REBUILD_MS && p.backupRequested !== video.link && !p.isLiveTrack(video)) {
      p.backupRequested = video.link;
      p.sendBrowserMessage({ path: Commands.BROWSER_YOUTUBE_STUCK, data: { link: video.link } });
    }
    if (s.stage === 0 && stalled > STALL_RELOAD_MS && !neverStarted) {
      s.stage = 1;
      s.lastProgress = now;
      const at = p.worldTime();
      p.worldLog(
        `[PLAYER] YouTube hasn't moved for ${Math.round(stalled / 1e3)}s (at ${t.toFixed(1)}s, state ${state}), loading it again at ${at.toFixed(1)}s.`,
        true,
        "YouTube stopped, reloading the video..."
      );
      pl.loadVideoById(id, p.startAt(video, at));
      pl.playVideo();
    } else if (rebuild) {
      s.stage = 2;
      s.lastProgress = now;
      p.worldLog(
        `[PLAYER] YouTube ${neverStarted ? `hasn't started after ${Math.round(stalled / 1e3)}s` : "still isn't playing"} (state ${state}), starting a new YouTube player.`,
        true,
        neverStarted ? "YouTube didn't start, restarting the player..." : "YouTube still stopped, restarting the player..."
      );
      if (p.core.isKaraoke) p.stalledRebuild = video.link;
      p.rebuildYouTube();
    } else if (s.stage === 2 && stalled > STALL_RETRY_MS) {
      s.stage = 0;
      s.lastProgress = now - STALL_RELOAD_MS;
    }
  }
  function worldTime(p) {
    const d = p.playerData;
    const live = Date.now() / 1e3 - (p.clockSkew || 0) - Number(d.lastStartTime);
    if (Number.isFinite(live) && live >= 0) return live;
    return (p.stall.lastTime || 0) + (Date.now() - p.stall.lastProgress) / 1e3;
  }

  // src/player/youtube.ts
  function onYouTubeIframeAPIReady(p, start) {
    p.yt = new YT.Player("player", {
      height: window.innerHeight,
      width: window.innerWidth,
      videoId: p.core.getId(decodeURIComponent(String(p.core.params.youtube))),
      playerVars: p.youTubePlayerVars(start),
      events: {
        onStateChange: (event) => p.onYouTubeState(event),
        onError: (event) => p.onYouTubeError(event),
        onPlaybackQualityChange: (event) => p.onYouTubeQuality(event),
        onApiChange: async () => {
        },
        onReady: () => {
          p.ytReady = true;
          p.setVolume();
          p.setMute();
          p.player.playVideo();
          p.drainBrowserMessages();
          p.sendBrowserMessage({ path: Commands.SCREEN_PAGE_READY });
          p.startStallWatch();
          setTimeout(() => {
            if (p.readyToPlay) return;
            console.log("[PLAYER] The default video never played, so starting the world's track.");
            p.startPlaying();
          }, DEFAULT_VIDEO_WAIT_MS);
        }
      }
    });
    const SwitchCtor = window.MediaSwitch;
    p.player = SwitchCtor ? new SwitchCtor(p.yt, {
      getId: (link) => p.core.getId(link),
      onDuration: (link, seconds) => p.reportMediaDuration(link, seconds),
      onError: (message, notice, link) => {
        const failed = p.previewVideo || p.currentVideo;
        const failedLink = link || failed && failed.link;
        if (notice || !failedLink) p.core.showToast(message, 6e3);
        else {
          p.failure = { link: failedLink, message: String(message || "This can't play here.") };
          p.updateLoading();
        }
        if (p.previewVideo) {
          p.sendBrowserMessage({ path: Commands.ERROR, data: { message, preview: true } });
        }
      },
      // Untrusted links only play if this viewer's own world allows them.
      allowUntrusted: () => p.core.allowUntrusted === true,
      // Titles for adults (Tubi's R and TV-MA, the Archive's adult films) only play if this
      // viewer's own world allows them.
      allowMature: () => p.core.allowMature === true,
      // Asks this viewer's world to click the middle of their screen, for players (Twitch) that
      // won't start on their own until someone does.
      requestClick: () => p.clickMiddle(),
      // A site's player that won't start may be asking the viewer to confirm they're not a bot:
      // nothing covers it, and the world gives it a screen that can be clicked.
      showPage: (link) => {
        const now = p.previewVideo || p.currentVideo;
        if (!now || now.link !== link) return;
        p.shownLink = link;
        p.updateLoading();
        p.worldLog(`[PLAYER] ${link} didn't start: asking for a screen that can be clicked.`, true);
        p.sendBrowserMessage({ path: Commands.NEEDS_CLICK, data: { link } });
      },
      // A Tubi stream looked up from this viewer's own device (see askWorldForTubiStream).
      deviceStream: (link) => p.askWorldForTubiStream(link)
    }) : p.yt;
    if (p.player.setCaptions) p.player.setCaptions(p.core.captions !== false);
    if (p.nowPlaying) p.applyNowPlaying(p.nowPlaying);
  }
  function youTubePlayerVars(p, start) {
    return {
      playsinline: 1,
      autoplay: 1,
      disablekb: 1,
      controls: 0,
      modestbranding: true,
      cc_load_policy: p.core.captions === false ? 0 : 1,
      cc_lang_pref: "en",
      iv_load_policy: 3,
      origin: window.location.origin,
      start: Number(start) || 0,
      vq: p.youTubeQuality()
    };
  }
  function youTubeQuality() {
    const height = Math.round((window.innerHeight || 720) * (window.devicePixelRatio || 1));
    const levels = [
      [360, "medium"],
      [480, "large"],
      [720, "hd720"],
      [1080, "hd1080"],
      [1440, "hd1440"],
      [2160, "hd2160"]
    ];
    const level = levels.find(([h]) => height <= h * 1.05) || levels[levels.length - 1];
    return level[1];
  }
  function onYouTubeState(p, event) {
    if (event.data === YT.PlayerState.UNSTARTED) {
      clearTimeout(p.captionsTimer);
      clearTimeout(p.captionCheckTimer);
      p.captionsApplied = null;
    }
    if (event.data === YT.PlayerState.PLAYING) {
      p.applyCaptions();
      p.startPlaying();
      const video = p.currentVideo;
      if (p.backupRequested) {
        const link = p.backupRequested;
        p.backupRequested = void 0;
        p.sendBrowserMessage({ path: Commands.BROWSER_YOUTUBE_STUCK, data: { link, recovered: true } });
      }
      if (video && !video.duration && !p.isLiveTrack(video)) {
        let length = 0;
        try {
          const data = p.yt.getVideoData();
          if (data && data.video_id === p.core.getId(video.link)) length = p.yt.getDuration();
        } catch (e) {
        }
        if (length > 0) p.reportMediaDuration(video.link, length);
      }
      if (video && !video.live && !p.previewVideo && p.liveJumped !== video.link && p.isLiveTrack(video)) {
        p.liveJumped = video.link;
        console.log("[PLAYER] This is a live video; going to its live point.");
        p.seekLiveEdge();
        clearTimeout(p.liveReportTimer);
        p.liveReportTimer = setTimeout(() => p.reportLivePosition(), 3e3);
      } else {
        p.reportLivePosition();
      }
      if (p.holdTimer && p.holdLoaded && !p.isLiveTrack(video) && p.hasTrackLoaded(video)) p.holdLoaded();
      if (p.pausedFrame && video && p.pausedFrame.link === video.link && p.hasTrackLoaded(video)) p.endPausedFrame(true);
    }
  }
  function onYouTubeError(p, spaceFrame, event) {
    var _a;
    if (p.previewVideo) {
      const msg = "Can't play this video here (blocked on embedded players). Try another version.";
      p.core.showToast(msg, 6e3);
      p.sendBrowserMessage({ path: Commands.ERROR, data: { message: msg, preview: true } });
      return;
    }
    if (p.readyToPlay) {
      const currentVideo = p.currentVideo || (p.playerData && p.playerData.playlist && p.playerData.currentTrack !== void 0 ? p.playerData.playlist[p.playerData.currentTrack] : void 0);
      const youtube = !p.player.isYouTube || p.player.isYouTube();
      if (p.core.isKaraoke && currentVideo && event.target) {
        if (p.yt && event.target !== p.yt) return;
        try {
          const failedId = (_a = event.target.getVideoData()) == null ? void 0 : _a.video_id;
          if (failedId && failedId !== p.core.getId(currentVideo.link)) return;
        } catch (e) {
        }
      }
      const unavailable = (event.data === 150 || event.data === 101) && youtube && !!currentVideo;
      if (YT_PERMANENT_ERRORS.includes(event.data) && currentVideo) p.unplayableLink = currentVideo.link;
      const world = !!(spaceFrame || window.O && typeof window.O.sendMessage === "function" || window.bantermessage);
      const embed = [101, 150, 153].includes(event.data);
      const karaokeError = p.core.isKaraoke && (event.data === 5 || event.data === 100);
      if ((embed || karaokeError) && currentVideo && youtube && world) {
        if (p.core.isKaraoke) p.backupRequested = currentVideo.link;
        p.sendBrowserMessage({
          path: Commands.BROWSER_YOUTUBE_STUCK,
          data: { link: currentVideo.link, embed, unavailable, title: currentVideo.title }
        });
      } else if (unavailable && currentVideo) {
        p.core.showToast(`Video unavailable in your region: ${currentVideo.title}`);
        p.core.sendMessage({ path: Commands.VIDEO_UNAVAILABLE, data: { link: currentVideo.link } });
      }
    }
    let at = "";
    try {
      const pl = p.player;
      const yt = pl && pl.yt || p.yt || pl;
      const t = pl.getCurrentTime();
      const loaded = yt.getVideoLoadedFraction && yt.getVideoLoadedFraction();
      if (Number.isFinite(t)) {
        at = ` at ${t.toFixed(1)}s${Number.isFinite(loaded) ? `, ${Math.round(loaded * 100)}% loaded` : ""}`;
      }
      const q = yt.getPlaybackQuality && yt.getPlaybackQuality();
      if (q) at += `, quality ${q}`;
    } catch (e) {
    }
    const meaning = YT_ERROR_MEANINGS[event.data] || "unknown";
    const id = p.currentVideo ? p.core.getId(p.currentVideo.link) : "";
    const notice = event.data === 5 && p.readyToPlay ? "YouTube stopped sending this video (error 5). It will be loaded again. On a VPN, YouTube often does this." : "";
    p.worldLog(`[PLAYER] YouTube's player gave error ${event.data} (${meaning})${id ? ` for ${id}` : ""}${at}.`, true, notice);
    p.startPlaying();
  }
  function onYouTubeQuality(p, event) {
    let at = "";
    try {
      const t = p.player.getCurrentTime();
      if (Number.isFinite(t)) at = ` at ${t.toFixed(1)}s`;
    } catch (e) {
    }
    const id = p.currentVideo ? p.core.getId(p.currentVideo.link) : "";
    console.log(`[PLAYER] YouTube now plays${id ? ` ${id}` : ""} at quality ${event.data}${at}.`);
  }
  function rebuildYouTube(p) {
    const old = p.yt;
    const oldFrame = old.getIframe && old.getIframe();
    const parent = oldFrame && oldFrame.parentNode || document.getElementById("stage") || document.body;
    const el = document.createElement("div");
    Object.assign(el.style, {
      position: "absolute",
      top: "0",
      left: "0",
      width: "100%",
      height: "100%",
      border: "0",
      visibility: "hidden"
    });
    const destroy = (player) => {
      let frame = null;
      try {
        frame = player.getIframe ? player.getIframe() : null;
      } catch (e) {
      }
      const next = frame && frame.nextSibling;
      const parentNode = frame && frame.parentNode;
      try {
        player.destroy();
      } catch (e) {
      }
      const back = parentNode && (next ? next.previousSibling : parentNode.lastChild);
      if (back && back !== frame && back.tagName === "DIV" && !back.childNodes.length) {
        back.remove();
      }
    };
    parent.insertBefore(el, oldFrame ? oldFrame.nextSibling : parent.firstChild);
    const yt = p.pendingYt = new YT.Player(el, {
      height: window.innerHeight,
      width: window.innerWidth,
      playerVars: p.youTubePlayerVars(0),
      events: {
        onStateChange: (event) => {
          if (p.yt === yt) p.onYouTubeState(event);
        },
        onError: (event) => {
          if (p.yt === yt) p.onYouTubeError(event);
        },
        onPlaybackQualityChange: (event) => {
          if (p.yt === yt) p.onYouTubeQuality(event);
        },
        onReady: () => {
          if (p.pendingYt !== yt) return;
          p.pendingYt = null;
          destroy(old);
          const frame = yt.getIframe();
          const left = document.getElementById("player");
          if (left && left !== frame) left.remove();
          frame.id = "player";
          p.yt = yt;
          if (p.player === old) p.player = yt;
          else p.player.yt = yt;
          clearTimeout(p.captionsTimer);
          p.captionsApplied = null;
          yt.setVolume(Number(p.core.params.volume));
          if (p.core.params.mute === "true" || p.core.params.mute === true || Number(p.core.params.volume) === 0) {
            yt.mute();
          } else {
            yt.unMute();
          }
          if (p.player.isYouTube && !p.player.isYouTube()) return;
          frame.style.visibility = "visible";
          if (p.previewVideo) {
            yt.loadVideoById(p.core.getId(p.previewVideo.link), 0);
            return;
          }
          const d = p.playerData;
          const video = p.currentVideo;
          if (!video || !d) return;
          if (d.paused) yt.cueVideoById(p.core.getId(video.link), p.startAt(video, Number(d.currentTime) || 0));
          else yt.loadVideoById(p.core.getId(video.link), p.startAt(video, p.worldTime()));
          console.log("[PLAYER] The new YouTube player is ready.");
        }
      }
    });
    setTimeout(() => {
      if (p.pendingYt !== yt) return;
      p.pendingYt = null;
      console.log("[PLAYER] The new YouTube player never got ready, keeping the old one.");
      destroy(yt);
    }, 2e4);
  }
  function setupYoutubeScript(start) {
    window.onYouTubeIframeAPIReady = () => {
      const inst = window.playerInstance;
      if (inst) {
        inst.onYouTubeIframeAPIReady(start);
      }
    };
    return new Promise((resolve) => {
      const myScript = document.createElement("script");
      myScript.setAttribute("src", "https://www.youtube.com/iframe_api");
      myScript.addEventListener("load", resolve, false);
      document.body.appendChild(myScript);
    });
  }

  // src/player/player.ts
  function definePlayerClass(playerScript, spaceFrame) {
    class Player extends BasePlayer {
      constructor() {
        super(playerScript);
        this.pendingTrackChange = null;
        this.init();
      }
      async init() {
        await super.init();
        await this.core.setupScript(null, "media-sources");
        await this.core.setupScript(null, "media-players");
        await this.setupBrowserMessaging();
        this.setupVisibilityHandler();
        this.setupStatusDisplay();
        this.loadingTimer = setInterval(() => {
          this.updateLoading();
          this.updateLyrics();
        }, LOADING_TICK_MS);
        const lyricsMode = this.core.urlParams && this.core.urlParams.get("lyrics");
        if (lyricsMode === "on" || lyricsMode === "off") this.core.lyrics = lyricsMode;
        this.isResumingFromPassthrough = false;
        this.initialSyncComplete = false;
        this.currentTime = 0;
        this.syncTimeout = null;
        this.driftHistory = [];
        this.latencyHistory = [];
        this.maxHistoryPoints = 100;
        this.syncIntervalMs = SYNC_INTERVAL_SLOW;
        await this.core.setupWebsocket(
          "player",
          (data) => this.parseMessage(data),
          () => {
            const start = this.core.params.start || 0;
            this.setupYoutubeScript(start);
            const notice = this.core.urlParams && this.core.urlParams.get("notice");
            const until = Number(this.core.urlParams && this.core.urlParams.get("notice-until"));
            const left = Number.isFinite(until) && until > 0 ? until - Date.now() : NOTICE_MS;
            if (notice && left > 0) this.core.showToast(notice.slice(0, 300), Math.min(NOTICE_MS, left));
            this.core.sendMessage({
              path: "instance",
              data: this.core.params.instance,
              u: window.user,
              mature: this.core.allowMature === true,
              legacy: this.core.params["legacy-instance"] || void 0
            });
            this.core.sendMessage({ path: "user-video-player", data: window.user });
          },
          () => {
            this.core.showToast("Reconnecting...");
          }
        );
        this.playPlaylist();
        window.seek = this.seek.bind(this);
      }
      setupBrowserMessaging() {
        return setupBrowserMessaging(this, spaceFrame);
      }
      worldLog(text, warn, notice) {
        return worldLog(this, text, warn, notice);
      }
      sendBrowserMessage(msg) {
        return sendBrowserMessage(spaceFrame, msg);
      }
      setupVisibilityHandler() {
        return setupVisibilityHandler(this);
      }
      setupStatusDisplay() {
        return setupStatusDisplay(this);
      }
      waitFor(seconds) {
        return waitFor(seconds);
      }
      playPlaylist(shouldClear) {
        return playPlaylist(this, shouldClear);
      }
      onYouTubeIframeAPIReady(start) {
        return onYouTubeIframeAPIReady(this, start);
      }
      askWorldForTubiStream(link) {
        return askWorldForTubiStream(this, spaceFrame, link);
      }
      youTubePlayerVars(start) {
        return youTubePlayerVars(this, start);
      }
      youTubeQuality() {
        return youTubeQuality();
      }
      onYouTubeState(event) {
        return onYouTubeState(this, event);
      }
      onYouTubeError(event) {
        return onYouTubeError(this, spaceFrame, event);
      }
      onYouTubeQuality(event) {
        return onYouTubeQuality(this, event);
      }
      startStallWatch() {
        return startStallWatch(this);
      }
      checkStall() {
        return checkStall(this, spaceFrame);
      }
      isLiveTrack(video) {
        return isLiveTrack(this, video);
      }
      liveUnsynced(video) {
        return liveUnsynced(this, video);
      }
      startAt(video, t) {
        return startAt(this, video, t);
      }
      seekLiveEdge() {
        return seekLiveEdge(this);
      }
      reportLivePosition() {
        return reportLivePosition(this);
      }
      worldTime() {
        return worldTime(this);
      }
      rebuildYouTube() {
        return rebuildYouTube(this);
      }
      startPlaying() {
        return startPlaying(this);
      }
      playInitialSync() {
        return playInitialSync(this);
      }
      durationText(seconds, clock) {
        return durationText(seconds, clock);
      }
      drainBrowserMessages() {
        return drainBrowserMessages(this);
      }
      clickMiddle() {
        return clickMiddle(this);
      }
      reportMediaDuration(link, seconds) {
        return reportMediaDuration(this, link, seconds);
      }
      startPlayerOrNot() {
        return startPlayerOrNot(this);
      }
      seek(time) {
        return seek(this, time);
      }
      applyNowPlaying(np) {
        return applyNowPlaying(this, np);
      }
      parseMessage(msg) {
        return parseMessage(this, msg);
      }
      updateGraphDisplay(currentDrift, currentLatency) {
        return updateGraphDisplay(this, currentDrift, currentLatency);
      }
      applyCaptions(force) {
        return applyCaptions(this, force);
      }
      discoverCaptionTracks(tries) {
        return discoverCaptionTracks(this, tries);
      }
      pickCaptionTrack(tries) {
        return pickCaptionTrack(this, tries);
      }
      writeCaptionTrack(p, videoId, list, track, shown = track) {
        return writeCaptionTrack(this, p, videoId, list, track, shown);
      }
      captionTrackId(t) {
        return captionTrackId(t);
      }
      reportCaptionTracks(videoId, list, shown, translated) {
        return reportCaptionTracks(this, videoId, list, shown, translated);
      }
      logAudioApi(p) {
        return logAudioApi(this, p);
      }
      applyTrackChange(data) {
        return applyTrackChange(this, data);
      }
      holdStart(seconds) {
        return holdStart(this, seconds);
      }
      hasTrackLoaded(video) {
        return hasTrackLoaded(this, video);
      }
      endHold() {
        return endHold(this);
      }
      loadedSome() {
        return loadedSome(this);
      }
      showCountdown(number, singer, title) {
        return showCountdown(this, number, singer, title);
      }
      updateLoading() {
        return updateLoading(this);
      }
      updateLyrics() {
        return updateLyrics(this);
      }
      hideCountdown() {
        return hideCountdown(this);
      }
      syncAfterLoad(passes = START_SYNC_PASSES) {
        return syncAfterLoad(this, passes);
      }
      restartLoading() {
        return restartLoading(this);
      }
      applyPreview(video) {
        return applyPreview(this, video);
      }
      playVidya(currentTrack, currentTime, force, volume, track) {
        return playVidya(this, currentTrack, currentTime, force, volume, track);
      }
      scheduleNextSync() {
        return scheduleNextSync(this);
      }
      enableAutoSync() {
        return enableAutoSync(this);
      }
      disableAutoSync(fromManualSkip = false) {
        return disableAutoSync(this, fromManualSkip);
      }
      showPausedFrame(video, start) {
        return showPausedFrame(this, video, start);
      }
      holdPausedAt(time, seek2 = true) {
        return holdPausedAt(this, time, seek2);
      }
      endPausedFrame(pause) {
        return endPausedFrame(this, pause);
      }
      setMute() {
        return setMute(this);
      }
      setVolume(type) {
        return setVolume(this, type);
      }
      setupYoutubeScript(start) {
        return setupYoutubeScript(start);
      }
    }
    return Player;
  }

  // src/player/space-frame.ts
  function initSpaceFrame() {
    const query = new URLSearchParams(location.search);
    if (query.get("embed") !== "space" || window.parent === window) return null;
    const origin = query.get("po") || "";
    const ancestors = location.ancestorOrigins;
    if (!origin || ancestors && ancestors.length && ancestors[0] !== origin) {
      console.warn("[Player] Framed by a page other than the one named, so not talking to it.");
      return null;
    }
    const frame = {
      origin,
      target: origin === "null" ? "*" : origin,
      buffer: [],
      listener: null
    };
    window.addEventListener("message", (e) => {
      if (e.source !== window.parent || e.origin !== origin || typeof e.data !== "string") return;
      if (frame.listener) frame.listener(e.data);
      else if (frame.buffer.length < 100) frame.buffer.push(e.data);
    });
    return frame;
  }

  // src/player/bootstrap.ts
  function bootstrapPlayer(start) {
    const playerScript = document.currentScript;
    const spaceFrame = initSpaceFrame();
    const baseScript = document.createElement("script");
    const currentScriptUrl = new URL(playerScript.src);
    baseScript.setAttribute("src", `${currentScriptUrl.origin}/base-player.js?r=${Date.now()}`);
    baseScript.addEventListener(
      "load",
      () => {
        const FVP = window.FireVPlayer;
        if (FVP && FVP.preloadScripts) {
          FVP.preloadScripts(["config", "core", "commands", "media-sources", "media-players"].map((name) => `${currentScriptUrl.origin}/${name}.js`));
          if (typeof Toastify === "undefined") FVP.preloadScripts([TOASTIFY_URL], false);
        }
        const Player = definePlayerClass(playerScript, spaceFrame);
        start(Player);
      },
      false
    );
    document.body.appendChild(baseScript);
  }
  return __toCommonJS(index_exports);
})();
__fvpPlayer.bootstrapPlayer(function (Player) {
  window.playerInstance = new Player();
});
