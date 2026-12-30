// Timing, threshold, layout and sizing constants, plus the Bilibili embed page script
// injected by PageVideo.

/** Default screen dimensions in meters [width, height] prior to snippet scale. */
export const DEFAULT_SIZE: [number, number] = [1, 0.5625];

/** Polling interval in milliseconds to query Unity player state. */
export const POLL_MS = 1000;

/** Property query timeout in milliseconds to prevent stalling. */
export const GET_TIMEOUT_MS = 3000;

/** Maximum poll attempts to retrieve duration before giving up on live/unknown streams. */
export const DURATION_TRIES = 15;

/** Periodic time synchronization interval in milliseconds. */
export const SYNC_EVERY_MS = 5000;

/** Maximum allowable drift in seconds before hard-seeking to catch up. */
export const MAX_DRIFT_S = 1.0;

/** The most a jump aims ahead to make up for the time the player takes to play again (see seekLead). */
export const MAX_SEEK_LEAD_S = 6;

/** Cooldown in milliseconds after toggling playback state. */
export const TOGGLE_COOLDOWN_MS = 1500;

/** Timeout in milliseconds before warning that video failed to prepare. */
export const PREPARE_TIMEOUT_MS = 20000;

/** The same for WebM, which most often fails for its codec (VP9), and loads as fast as MP4 when it plays. */
export const WEBM_PREPARE_TIMEOUT_MS = 10000;

/**
 * The biggest picture the world's player takes where it decodes on the CPU (Proton, say). It drops
 * a bigger one but keeps its sound and says it's playing, so a file over this goes to the browser
 * (see checkSize).
 */
export const MAX_PICTURE_W = 1920;
export const MAX_PICTURE_H = 1088;

/**
 * The same for YouTube, counted from the start of its lookup (youtube-native.js), which takes
 * a few seconds, and the video starts in about 2 s after that when it plays.
 */
export const YOUTUBE_PREPARE_TIMEOUT_MS = 20000;

/**
 * A YouTube video whose time stands still this long while it should be playing is stalling.
 * STALLS of them within STALL_WINDOW_MS, or one of LONG_STALL_MS, drops it a quality for this viewer.
 */
export const STALL_MS = 2500;
export const LONG_STALL_MS = 8000;
export const STALLS = 3;
export const STALL_WINDOW_MS = 60000;

/**
 * A long stall counts as a dead stop (YouTube cutting it off) only once the video has played
 * this long since it loaded: before that, it's as likely a slow connection, which a lower
 * quality may help.
 */
export const SMOOTH_PLAY_MS = 10000;

/**
 * A YouTube video not loaded this long after its player was made (and again later) has the
 * server asked what the player came over (see checkAddresses): addresses YouTube tied to IPv6,
 * fetched over IPv4, are refused, so it goes to the browser then instead of at the deadline.
 */
export const IP_CHECKS_MS = [4000, 9000];

/** Not counted as stalls: the time just after it starts, a seek, or a play or pause. */
export const STALL_GRACE_MS = 6000;

/**
 * How long a new track sits loaded at its first frame, paused, before this screen tells the room
 * it's ready (TRACK_READY), so it has some of the video in hand when everyone starts together
 * and doesn't stutter or skip in its first seconds. Longer on a standalone headset (a Quest).
 */
export const SETTLE_MS = 1500;
export const SETTLE_STANDALONE_MS = 3000;

/** Skip jump increment in seconds for standard and karaoke mode. */
export const SKIP_S = 5;
export const SKIP_KARAOKE_S = 0.25;

/**
 * An object in the world's Unity scene with this name (in any case) holds the video player: it's
 * made under it, so a Unity graph that knows the object can find the player and share its picture
 * (the Fire-V-Player video kit's Video Walls and Video Screens do). It must be at the world's
 * origin, unturned and unscaled, as the screen's place is given in world terms.
 */
export const HOME_NAME = 'fire-v-player world video';

/**
 * The words over the screen while a track loads, or a karaoke song counts down (see
 * overlayState): a UI panel just in front of the picture, as the browser page that shows them
 * elsewhere is gone while this player is up. Laid out on OVERLAY_W pixels across, updated every
 * OVERLAY_TICK_MS. The numbers come in the last COUNTDOWN_NUMBERS_S, as on the browser page.
 */
export const OVERLAY_W = 1600;
export const OVERLAY_TICK_MS = 200;
export const COUNTDOWN_NUMBERS_S = 3;

/** How long after a countdown its video must be moving, and how often it's nudged if not (see watchStart). */
export const START_CHECK_MS = 3000;
export const START_KICKS = 2;

// The sound asked for when the one that played had no track name (yt-resolve.js audioChoice).
export const UNLABELLED_AUDIO = '-';

// Unity's time moved on within this long: it's playing (see applyPaused). It sends it once a second.
export const ADVANCING_MS = 2500;

/**
 * How long after a track's player is made, and after a countdown lets it go, every step of its
 * start is logged (see trace): what the page asked of Unity and what Unity said back.
 */
export const TRACE_MS = 20000;

/**
 * Warming (see warmUp): a video that has loaded while a countdown holds it plays muted through
 * the countdown instead of waiting paused at its first frame, as Unity's player sometimes then
 * plays its sound over a black picture. WARM_REWIND_MS before the countdown ends it jumps back to
 * its start (still muted): such a jump took about 1.3 s to play again on PC, so it's playing from
 * the start as the countdown ends and its sound comes on. The server starts a track 2 s after
 * every screen has loaded it (READY_LEAD_S), which leaves room for that. One that loads later than
 * that still does it: it plays muted for WARM_RUN_MS first (so the jump isn't made from the first
 * frame), and its sound comes on WARM_REWIND_MS after the jump, a moment after the countdown ends.
 */
export const WARM_REWIND_MS = 1500;
export const WARM_RUN_MS = 400;

/**
 * Where it goes back to: just after the start, not 0:00 itself. Every start that went back to
 * exactly 0:00 played its sound over a black (or frozen) picture; jumps to anywhere later didn't.
 */
export const WARM_START_S = 0.1;

/**
 * Put on Audiomack's embed page (audiomack.com/embed/...) when it's the screen's page: the same
 * messages as BILIBILI_SCRIPT. The page makes its sound element when its Play button is first
 * pressed, off the page, so it's caught as it starts (play()); from then the element itself is
 * played, paused, moved and turned down. Until the room should be playing, it's stopped again as
 * soon as it has loaded.
 */
export const AUDIOMACK_SCRIPT = `(function () {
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

/**
 * Put on Bilibili's embed page (player.bilibili.com/player.html) when it's the screen's page (see
 * PageVideo). It runs once per page (window.__fvpBili), so the injection can repeat. The page's
 * own player object (window.player) does the playing: what's wanted (play, volume, a seek) comes
 * from set(), and the page reports its time and state every half second (O.sendMessage). Its
 * title, controls, comments and end screen are hidden, and a cover takes every click, so nobody's
 * click pauses or seeks one screen only; a click on the cover is a gesture that lets it play.
 */
export const BILIBILI_SCRIPT = `(function () {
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
