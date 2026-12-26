// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['core'] = '__FVP_BUILD__';

// Protected space state key holding a space admin's mode choice (see switchMode).
var MODE_STATE_KEY = 'fire-v-player-mode';
var MODE_WRITE_TIMEOUT_MS = 6000;
// Protected space state key a space admin writes to take control of the player (see adminTakeOver).
var ADMIN_STATE_KEY = 'fire-v-player-admin';
// How long the space page waits for the app to say which instance it is in (core.js joinInstanceRoom).
var INSTANCE_ROOM_WAIT_MS = 15000;
// How often a page asks the server whether its connection still works, and how long it goes
// without hearing anything before it connects again (see setupWebsocket).
var HEARTBEAT_EVERY_MS = 20000;
var HEARTBEAT_DEAD_MS = 50000;
var HEARTBEAT_REPLY = '{"path":"heartbeat"}';
// While blacklisted, how often the full volume is put back (in case the page reloaded).
var BLOCKED_VOLUME_MS = 5000;
var CAPTIONS_PREF_KEY = 'fire-v-player-captions';
// Why a link went to the browser that the world's video player may try again (see nativeAnotherGo):
// it was slow or failed in passing, not a link it can't play.
var NATIVE_PASSING_FAILURES = ['not loaded in time', 'setup failed', 'kept stalling', 'ip mismatch', 'cut off', 'never started', 'player failed'];
// Failures of the world's player that a smooth play in between doesn't excuse: they came after it
// had played, or after it had loaded fine, or the SDK's player stopped for good (see playFileInBrowser).
var NATIVE_HARD_FAILURES = ['cut off', 'never started', 'player failed'];
// How long a notice shows (see notice).
var NOTICE_MS = 12000;
// YouTube's "Sign in to confirm you're not a bot", the reason a lookup (youtube-native.js) gives when
// YouTube has flagged this viewer's connection. It's about them, not the video: it plays for others.
function isYouTubeBotCheck(why) { return /not a bot/i.test(String(why || '')); }
var YOUTUBE_BOT_NOTICE = 'YouTube is blocking this video for you because it thinks your connection is a bot.';
// With the notice, within the 300 characters the screen shows (player.js SCREEN_NOTICE). USAGE.md has more.
var YOUTUBE_BOT_HELP = 'It still plays for everyone else. Try turning off IPv6, switching to a hotspot or another network, changing your IP or location, or using a VPN (or turning yours off).';
// How long the warning about out-of-date files stays on the panel and the screen (see warnStaleFiles).
var STALE_NOTICE_MS = 60000;
// A live YouTube video goes back only 12 hours (the server keeps seeks inside it, see hostHandler's
// LIVE_WINDOW_S), and within LIVE_NEAR_S of its live point it counts as at it.
var LIVE_WINDOW_S = 12 * 3600;
var LIVE_NEAR_S = 15;
// SDK layers: clicks only reach colliders on UI (5). UserLayer9 (13) is ignored by teleport, the
// grapple and the ground, but players still touch it, which is what a trigger zone needs.
var LAYER_UI = 5;
var LAYER_TRIGGER = 13;
// The browser screen. Its page is `resolution` pixels wide and 16:9. The SDK draws pages at 1300
// pixels per metre, so the screen object is scaled to keep it SCREEN_WIDTH_M wide (before the
// snippet's scale) whatever the resolution.
var SCREEN_PIXELS_PER_M = 1300;
var SCREEN_WIDTH_M = 1;
var SCREEN_MIN_RESOLUTION = 640;
var SCREEN_MAX_RESOLUTION = 3840;
// The choices in the panel's More view, as page widths: up to 2K (1440p) on standalone headsets
// (Quest), whose browsers struggle with more, and 4K (2160p) too on PC and PC VR.
var SCREEN_RESOLUTIONS = [1280, 1600, 1920, 2560, 3840];
var SCREEN_STANDALONE_MAX_RESOLUTION = 2560;
var RESOLUTION_PREF_KEY = 'fire-v-player-resolution';
// Each viewer's own choice of sound (2d or 3d) over the snippet's `audio`, remembered on their device.
var AUDIO_PREF_KEY = 'fire-v-player-audio';
var FADE_PREF_KEY = 'fire-v-player-fade';
// How often the screen's speakers are looked at again (the SDK makes new ones as videos start).
var AUDIO_CHECK_MS = 1500;
// Where each viewer keeps their hand controls (see HAND_PLACES), remembered on their device.
var HAND_PLACE_PREF_KEY = 'fire-v-player-hand-place';
// Whether each viewer has folded their hand controls away to just the show/hide button.
var HAND_COLLAPSED_PREF_KEY = 'fire-v-player-hand-collapsed';
// The quick options under karaoke's search (karaoke-search-options): words to add to the search,
// and "silence", a search for a silent track (see PlaylistPanel.searchOption).
var DEFAULT_KARAOKE_SEARCH_OPTIONS = ['karaoke', 'lyrics', 'zoom karaoke', 'silence'];
// How far each press of a volume button moves the volume, pressed again and again quickly the
// same way (see volumeStep): the first press, the second, the third, and every one after that.
var VOLUME_STEPS_UP = [1, 3, 5, 10];
var VOLUME_STEPS_DOWN = [3, 5, 10];
var VOLUME_STREAK_MS = 700;
var VOLUME_SAME_PRESS_MS = 60;
// How many blocks the hand controls' volume bar has (see handVolumeStep).
var HAND_VOLUME_STEPS = 10;
// Two countdown end times this close apart are the same countdown, worked out again (see updateScreen).
var COUNTDOWN_SAME_MS = 1500;
// The places the hand controls can go, in the order the panel's button steps through them.
// attach is the SDK's LegacyAttachmentPosition (HEAD 0, LEFT_HAND 2, RIGHT_HAND 3); position and
// rotation are in that attachment's own Unity axes. On a hand, -X is the back of the left hand
// (+X the right's) and Z runs toward the fingers. "front" isn't attached: it's put in the world
// in front of the player when chosen.
// desktop: false and vr: false leave a place out for viewers who couldn't see it there: a wrist
// on desktop, where the hands can't be turned to look at, and a corner of the window in VR, which
// a headset has no edges for (see handPlaceFits).
var HAND_PLACES = {
  left: { label: 'Left Wrist', attach: 2, position: [0, 0.046, 0.07], rotation: [0, 90, 180], scale: 0.1, desktop: false },
  right: { label: 'Right Wrist', attach: 3, position: [0, 0.046, 0.07], rotation: [0, 270, 180], scale: 0.1, desktop: false },
  // The bottom right of what the player sees, for desktop players, whose hands don't turn.
  view: { label: 'In View', attach: 0, position: [0.2, -0.16, 0.5], rotation: [0, 0, 0], scale: 0.1 },
  // The bottom right corner of a desktop window (16:10 or wider): big (the desktop default), or
  // small and out of the way. Both keep the same right and bottom edges.
  'big-corner': { label: 'Big View Corner', attach: 0, position: [0.565, -0.34, 0.5], rotation: [0, 0, 0], scale: 0.12, vr: false },
  corner: { label: 'View Corner', attach: 0, position: [0.6, -0.35, 0.5], rotation: [0, 0, 0], scale: 0.075, vr: false },
  front: { label: 'In Front', scale: 0.15 },
  off: { label: 'Off' }
};
// Altspace (Creator SDK) space-page screen, see claimSpaceSurface. The client keeps this asset
// reference pointed at the space page's own browser texture.
var SPACE_BROWSER_TEXTURE = 'asset_browser_world';
// The wire command for sizing the space page, for clients without scene.SetWorldBrowserSize.
var SET_WORLD_BROWSER_SIZE = '!swbs!';
// How long a size request may take to show up as the space page's own window size.
var SPACE_SIZE_CONFIRM_MS = 5000;
// Set to -1 to mirror the space-page screen, if a client draws the page's texture flipped.
var SURFACE_FLIP_X = 1;
var SURFACE_FLIP_Y = 1;
// An object in the world's Unity scene with a BS Material, named "Fire-V-Player..." or with
// "Fire-V-Player" as its Texture (in any case), shows the screen as well. See syncSecondScreens.
var SECOND_SCREEN_TEXTURE = 'fire-v-player';
// A BS Browser screen's texture is only in Unity's registry once the client's browser view has
// started, which can be seconds after the component exists. A second screen pointed at it before
// then finds nothing and stays white, so they wait for the page to answer (or this long).
var BROWSER_TEXTURE_WAIT_MS = 8000;
// After that, second screens are pointed at the browser's texture again this long after, in
// case Unity still hadn't registered it (setting the same texture again isn't looked up anew).
var BROWSER_TEXTURE_REPOINT_MS = [5000, 15000, 40000];
// The player's pictures (button icons, labels, the loading picture) come from the static host,
// not the player's server, to save its bandwidth. public/assets keeps copies for older links.
var ASSETS_URL = 'https://firer.at/files/fvp';
// The longest tubi-native.js may take to load (it's small) before Tubi lookups go to the server.
var TUBI_SCRIPT_MS = 20000;
// A Tubi lookup page that didn't start is made again this long after, at most this many times.
var TUBI_RESTART_MS = 60000, TUBI_RESTARTS = 2;

// The player's own log, for viewers without the developer tools: the panel's Info view shows its
// last lines and can share them (see FireLog.share). It keeps only the lines this player's scripts
// write (by their [Prefix]), and the notices viewers are shown, so other scripts' lines and other
// people's details stay out of a shared log. Made once, however many players the page has.
var FireLog = typeof FireLog !== 'undefined' ? FireLog : (() => {
  const MAX_LINES = 400, MAX_LINE = 600;
  const OURS = /^(\[(Core|CORE|PlaylistPanel|NativeScreen|YouTubeNative|TubiNative|SiteBrowser|Screen|Screen share|Twitch|Media|MediaSwitch|Player|PLAYER|i18n|Notice)\]|Websocket |VIDYA: )/;
  const lines = [];
  const listeners = new Set();
  const started = Date.now();
  const clock = () => {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
  };
  const text = arg => {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
    if (arg && typeof arg === 'object') { try { return JSON.stringify(arg).slice(0, 200); } catch (e) { return String(arg); } }
    return String(arg);
  };
  // Lines can be shared (see share), so secrets in links (signed addresses' query values) and
  // people's ids in logged data are taken out first; the address's host and path stay.
  const SECRET_QUERY = /([?&](?:access_token|accesstoken|token|auth|key|api_key|apikey|sig|signature|secret|password|session|sessionid|x-amz-[a-z-]+|x-goog-[a-z-]+|expires|policy|key-pair-id)=)[^&\s"'#]*/gi;
  const SECRET_FIELD = /("(?:userId|user_id|uid|token|accessToken|access_token|password|secret|session)"\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d+)/gi;
  const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/?#"']+@/gi; // user:password@ in a link, up to its last @ (a password may have one)
  const redact = s => s.replace(URL_LOGIN, '$1...@').replace(SECRET_QUERY, '$1...').replace(SECRET_FIELD, '$1"..."');
  const add = (level, args) => {
    if (!args.length || typeof args[0] !== 'string' || !OURS.test(args[0])) return;
    const line = redact(`${clock()} ${level === 'log' ? '' : level.toUpperCase() + ' '}${args.map(text).join(' ')}`).slice(0, MAX_LINE);
    lines.push(line);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    listeners.forEach(f => { try { f(line); } catch (e) {} });
  };
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level];
    if (typeof original !== 'function') continue;
    console[level] = function (...args) {
      try { add(level, args); } catch (e) {}
      return original.apply(this, args);
    };
  }
  return {
    /** The last `n` lines (all of them by default), oldest first. */
    lines(n) { return n ? lines.slice(-n) : lines.slice(); },
    /** Calls f(line) for each line from now on; returns a function that stops it. */
    listen(f) { listeners.add(f); return () => listeners.delete(f); },
    /** When it began, for share. */
    started
  };
})();
// Put on again by each core.js the page loads: the log itself may be from an older one loaded first
// (see base-player.js loadOwnScript), whose share would send to an address anyone can read from.
Object.assign(FireLog, {
  /**
   * Uploads the log to this player's server (server/logs.js), which keeps it a week at a short
   * address to share. `about` lines go first (the player's version, the client, the screen).
   * @returns {Promise<{ok: true, code: string, url: string}|{ok: false, reason: string}>}
   */
  async share(serverUrl, about) {
    // The most server/logs.js takes (MAX_BYTES), in UTF-8 bytes: 400 lines of other scripts' text
    // can be more than that, so the newest lines that fit are sent.
    const MAX_SHARE_BYTES = 300 * 1024;
    const lines = FireLog.lines();
    // Names, ids and full links aren't sent unencrypted, except to this computer (as for reading
    // one: server/blacklist.js requireAdminLogin).
    const to = new URL(serverUrl);
    if (to.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(to.hostname)) {
      return { ok: false, reason: "The server isn't on https, so the log would be sent unencrypted." };
    }
    const head = [...(about || []), ...(FireLog.started ? [`Log started ${Math.round((Date.now() - FireLog.started) / 1000)}s before it was shared.`] : []), ''].join('\n');
    const bytes = str => new TextEncoder().encode(str).length;
    let left = MAX_SHARE_BYTES - bytes(head);
    let from = lines.length;
    while (from > 0) {
      const size = bytes(lines[from - 1]) + 1; // and its newline
      if (size > left) break;
      left -= size;
      from--;
    }
    const body = [head, ...lines.slice(from)].join('\n');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      // Plain text, so the browser sends it straight away, without asking the server first. To
      // the address only servers that need the password for reading have: an older one (the
      // server rolled back while this page is open) refuses it, rather than keep it for anyone.
      const r = await fetch(`${serverUrl}/api/locked-logs`, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, credentials: 'omit', signal: controller.signal });
      const answer = await r.json().catch(() => ({}));
      if (!r.ok || !answer.code) return { ok: false, reason: answer.error || `The server answered ${r.status}.` };
      return { ok: true, code: String(answer.code), url: `${serverUrl}/log/${answer.code}` };
    } catch (e) {
      return { ok: false, reason: e && e.name === 'AbortError' ? "The server didn't answer in time." : "Couldn't reach the server." };
    } finally {
      clearTimeout(timer);
    }
  }
});

var Core = class {
    constructor() {
        this.urlParams = new URLSearchParams(window.location.search);
        this.isKaraoke = false;
        this.createdElements = [];
        // GameObjects made in the world, destroyed again by destroy().
        this.worldObjects = [];
    }

    getProtocol() {
        if (this.hostProtocol) return this.hostProtocol;
        if (this.hostUrl && (this.hostUrl.startsWith('localhost') || this.hostUrl.startsWith('127.0.0.1'))) {
            return 'http';
        }
        if (typeof location !== 'undefined' && location.protocol === 'http:') {
            return 'http';
        }
        return 'https';
    }

    getWsProtocol() {
        return this.getProtocol() === 'http' ? 'ws' : 'wss';
    }

  /**
   * The player's files on this page that came from another build than the page's, which
   * FireVPlayer.loadOwnScript couldn't load fresh, or that were loaded before core.js (such as
   * player.js or config.js) and say another build. Notes them and tells the viewer.
   */
  checkBuildMarks() {
    const FVP = window.FireVPlayer || {};
    if (typeof FVP.addStaleFile !== 'function' || !FVP.realBuild(FVP.build)) return;
    const builds = FVP.builds || {};
    Object.keys(builds).forEach(name => {
      if (FVP.realBuild(builds[name]) && builds[name] !== FVP.build) FVP.addStaleFile(name, builds[name]);
    });
    this.warnStaleFiles();
  }
  /** The words for the warning about files from another build, or '' when there are none. */
  staleFilesText() {
    const list = ((window.FireVPlayer || {}).staleFiles || []).map(x => `${x.name}.js`);
    if (!list.length) return '';
    return `Parts of the player on this device are out of date (${list.join(', ')}), so some things may not work. Rejoining, or restarting Banter, should fix it.`;
  }
  /** Tells the viewer about files from another build (on the panel, the screen and a toast), once for each new list. */
  warnStaleFiles() {
    const text = this.staleFilesText();
    if (!text || text === this.staleWarned) return;
    this.staleWarned = text;
    this.notice(text, STALE_NOTICE_MS);
  }
  async init() {
    // For setVolumeScale. Here, not when it's made: core.js loaded twice (an old copy, then a fresh
    // one, see base-player.js) makes two, and only the one used is started.
    Core.volumeShare().cores.add(this);
    this.checkBuildMarks();
    await this.setupToastify();
    // Check the URL for the 'mode' parameter to determine behavior (e.g., skip times).
    this.isKaraoke = this.urlParams.get('mode') === 'karaoke';
    this.imIn = false;
    // The button icons' defaults, each of which a snippet attribute can replace: Material icons on
    // a disc, in the UI Kit's colours (assets/world-icons). The earlier dotted pictures are still
    // there (assets/*.png, such as https://firer.at/files/fvp/VolUp.png) for a snippet that sets them.
    this.setOrDefault("data-playlist-icon-url", this.assetUrl('world-icons/Playlist.png'));
    this.setOrDefault("data-vol-up-icon-url", this.assetUrl('world-icons/VolUp.png'));
    this.setOrDefault("data-vol-down-icon-url", this.assetUrl('world-icons/VolDown.png'));
    this.setOrDefault("data-mute-icon-url", this.assetUrl('world-icons/Mute.png'));
    this.setOrDefault("data-controls-show-icon-url", this.assetUrl('world-icons/ControlsShow.png'));
    this.setOrDefault("data-controls-hide-icon-url", this.assetUrl('world-icons/ControlsHide.png'));
    this.setOrDefault("data-skip-forward-icon-url", this.assetUrl('world-icons/Forward.png'));
    this.setOrDefault("data-skip-backward-icon-url", this.assetUrl('world-icons/Backwards.png'));
    this.setOrDefault("data-reload-icon-url", this.assetUrl('world-icons/Reload.png'));
    this.setOrDefault("data-unmute-icon-url", this.assetUrl('world-icons/Unmute.png'));
    this.setOrDefault("data-play-icon-url", this.assetUrl('world-icons/Play.png'));
    this.setOrDefault("data-pause-icon-url", this.assetUrl('world-icons/Pause.png'));

    if(this.params.announce === 'true') { 
      // this.setupSayNamesScript();
    }
    if(window.isBanter) {
      // Populate window.user from the scene's localUser identity.
      // This is the reliable source after unity-loaded, whereas window.user
      // may not be populated yet by the SDK on all platforms (e.g. Quest 3).
      try {
        const banterScene = this.banterScene();
        if (banterScene && banterScene.localUser) {
          window.user = {
            id: banterScene.localUser.uid,
            name: banterScene.localUser.name || "User"
          };
        }
      } catch (e) {
        console.warn('[Core] Could not get user from the scene:', e);
      }
      // Before anything uses the room: a private (or event) instance has a room of its own.
      await this.joinInstanceRoom();
      // Cleaned up while waiting for the room: the player's start stops too (no websocket after it).
      if (this.destroyed) {
        const e = new Error('The player was removed while it was starting.');
        e.cancelled = true;
        throw e;
      }

      this.setupSpatial();
      this.trackHead();
      this.setupHeadMarker().catch(e => console.warn('[Core] Could not follow the head:', e));
      // By the time this runs, window.user is already set by the entry-point script
      // (playlist.js / karaoke.js) which waited for bs-loaded + unity-loaded before
      // loading anything. No further waiting is needed here.
      if(this.params["hand-controls"] === 'true') {
        this.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
      }
    }else{
      try{
        if(!window.user) {
          if(this.urlParams.has("user")) {
            var userStr = this.urlParams.get("user").split("-_-");
            window.user = {
              id: userStr[0],
              name: decodeURIComponent(userStr[1])
            }
          }else{
            this.generateGuestUser();
          }
        }
      }catch{
        this.generateGuestUser();
      }
    }
  }
  async setupBrowserElement(url) {
    this.initialUrl = url;
    if (!this.inWorld()) {
      console.log("Not in a world with the BS SDK. Creating a fallback 2D player.");
      const iframe = document.createElement('iframe');
      iframe.src = url;
      iframe.style.width = "80vw";
      iframe.style.height = "80vh";
      iframe.style.border = "none";
      iframe.style.position = "fixed";
      iframe.style.top = "10vh";
      iframe.style.left = "10vw";
      iframe.style.zIndex = "1000";
      document.body.appendChild(iframe);

      const proto = this.getProtocol();
      const playlistUrl = `${proto}://${this.hostUrl}/playlist/?instance=${encodeURIComponent(this.params.instance)}&legacy-instance=${encodeURIComponent(this.params['legacy-instance'] || '')}${this.worldRoomQuery()}&user=${window.user.id}-_-${encodeURIComponent(window.user.name)}&mature-links=${this.allowMature === true}&untrusted-links=${this.allowUntrusted === true}`;
      this.showToast(`Player is in 2D mode. See console for playlist URL.`, 5000);
      console.log(`Player is in 2D mode. Open the playlist controls here: ${playlistUrl}`);
      return;
    }
    // Second screens show the loading picture until the screen is up (see syncSecondScreens).
    try { this.syncSecondScreens(); } catch (e) { console.warn('[Core] Could not set up second screens yet:', e); }
    // In Altspace the screen can be the space page's own browser (see claimSpaceSurface). Finding
    // out can take a few seconds, so it runs while the buttons are made.
    const claim = this.spaceSurface ? Promise.resolve() : this.claimSpaceSurface().catch(e => {
      console.warn('[Core] Could not use the space page as the screen:', e);
      this.releaseSpaceSurface();
    });
    try {
      await this.setupBrowserUi();
    } catch (e) {
      console.error('[Core] Could not create the in-world buttons:', e);
    }
    await claim;
    if (this.destroyed) return; // cleaned up while the buttons were being made
    // The screen itself: the browser, or the world's video player when a file is playing.
    this.screenReady = true;
    this.updateScreen();
    // Second screens in the Unity scene may still be loading, or come later: keep looking.
    // A scan with nothing to change touches nothing.
    if (!this.secondScreenTimer) {
      this.secondScreenTimer = setInterval(() => { if (!this.destroyed) this.syncSecondScreens(); }, 5000);
    }
  }

  // ---------------------------------------------------------------- world objects (BS SDK)
  //
  // Everything in the world is a BS SDK GameObject. Script-tag positions and rotations use
  // A-Frame's axes, where Z is mirrored from Unity's (the player once ran on the A-Frame bridge,
  // and existing worlds still use those values), so they're converted here.

  inWorld() {
    return !!(window.isBanter && window.BS && BS.GameObject && this.banterScene());
  }
  vec3(str, def) {
    const p = String(str || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
    return (p.length >= 3 && !p.slice(0, 3).some(isNaN)) ? p.slice(0, 3) : def;
  }
  toUnityPos([x, y, z]) { return new BS.Vector3(x, y, -z); }
  toUnityEuler([x, y, z]) { return new BS.Vector3(-x, -y, z); }
  toVector3([x, y, z]) { return new BS.Vector3(x, y, z); }
  // The screen's world position, rotation and scale, in Unity values.
  screenTransform() {
    return {
      position: this.toUnityPos(this.vec3(this.params.position, [0, 0, 0])),
      rotation: this.toUnityEuler(this.vec3(this.params.rotation, [0, 0, 0])),
      scale: this.toVector3(this.vec3(this.params.scale, [1, 1, 1]))
    };
  }

  // The SDK's components take a settings object (BS.Browser, BS.Plane, ...). Clients from before
  // it only have the Banter* versions, which take the same settings in order.
  modernSdk() {
    return !!BS.Scene && typeof BS.Browser === 'function';
  }
  bsComponent(name, settings, oldName, oldArgs) {
    if (this.modernSdk() && typeof BS[name] === 'function') return new BS[name](settings);
    if (typeof BS[oldName] === 'function') return new BS[oldName](...(oldArgs || []));
    throw new Error(`This client has neither BS.${name} nor BS.${oldName}.`);
  }
  async addComponent(go, component) {
    return (await go.AddComponent(component)) || component;
  }

  async makeObject(name, opts = {}) {
    const config = { name };
    if (opts.parent) config.parent = opts.parent;
    if (opts.position) config.localPosition = opts.position;
    if (opts.rotation) config.localEulerAngles = opts.rotation;
    if (opts.quaternion) config.localRotation = opts.quaternion;
    if (opts.scale) config.localScale = opts.scale;
    if (opts.layer !== undefined) config.layer = opts.layer;
    const go = await new BS.GameObject(config).Async();
    // Cleaned up while this was being made: don't leave it in the world, and stop the build.
    if (this.destroyed) {
      try { go.Destroy(); } catch (e) {}
      throw new Error('The player was removed.');
    }
    this.worldObjects.push(go);
    return go;
  }
  // Takes objects off the world's list without destroying them (children whose parent is, or
  // was, destroyed: they go with it).
  forgetObjects(list) {
    const gone = new Set(list.filter(Boolean));
    if (gone.size) this.worldObjects = this.worldObjects.filter(o => !gone.has(o));
  }
  // Destroying an object destroys everything under it too.
  destroyObject(go) {
    if (!go) return;
    this.worldObjects = this.worldObjects.filter(o => o !== go);
    if (go.destroyed) return;
    try { go.Destroy(); } catch (e) { console.warn(`[Core] Could not destroy ${go.name}:`, e); }
  }

  white() { return new BS.Vector4(1, 1, 1, 1); }
  // A picture you click: a plane with the icon on it, and a thin collider on the UI layer.
  // `alive`, when given, says whether the button is still wanted: once it isn't (its parent was
  // removed meanwhile), no more parts are added, as the client fails on objects that are gone.
  async makeIconButton(name, parent, position, size, iconUrl, callback, rotation, alive) {
    const go = await this.makeImage(name, parent, position, size, size, iconUrl, { rotation, layer: LAYER_UI, alive });
    if (alive && !alive()) return go;
    await this.addColliderBox(go, new BS.Vector3(size, size, 0.01), true);
    go.On('click', () => {
      if (this.blocked) return;
      // A swap button's pictures all take the look, so it shows on the one the press swaps to.
      (go.fvpPressGroup || [go]).forEach(g => this.pressLook(g));
      callback();
    });
    return go;
  }
  // A press on a world button shows: it shrinks a little and takes the accent picked in the
  // panel's Settings for a moment (a world button has no hover look to go by).
  pressLook(go) {
    clearTimeout(go.fvpPressTimer);
    const material = go.fvpMaterial;
    const tint = this.accentTint();
    // Clients without SetActive hide a button by its scale (see setActive), so there the scale is
    // left alone.
    const scale = typeof go.SetActive === 'function' && typeof go.SetLocalScale === 'function';
    try {
      if (material) material.color = tint;
      if (scale) go.SetLocalScale(new BS.Vector3(0.86, 0.86, 0.86));
    } catch (e) {}
    go.fvpPressTimer = setTimeout(() => {
      if (go.destroyed) return;
      try {
        if (material) material.color = this.white();
        if (scale) go.SetLocalScale(new BS.Vector3(1, 1, 1));
      } catch (e) {}
    }, 220);
  }
  // The panel's accent (its light shade, as the white icons are tinted by it), from the panel, or
  // as saved on this device before the panel is made. Teal when neither is there.
  accentTint() {
    let key = this.playlistPanel && this.playlistPanel.accent;
    if (!key) {
      try { key = localStorage.getItem('fvpPanelAccent'); } catch (e) {}
    }
    const accents = typeof ACCENTS !== 'undefined' ? ACCENTS : null;
    const accent = accents && (accents[key] || accents.teal);
    const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(accent ? accent.bright : 'rgb(120, 220, 222)');
    return new BS.Vector4(m[1] / 255, m[2] / 255, m[3] / 255, 1);
  }
  // A flat picture, seen from -Z. Words are pictures too (assets/*Label.png): the world's own
  // text shows as pink blocks on some clients.
  async makeImage(name, parent, position, width, height, url, opts = {}) {
    const go = await this.makeObject(name, { parent, position, rotation: opts.rotation, layer: opts.layer });
    if (opts.made) opts.made.push(go);
    const shader = 'Unlit/DiffuseTransparent';
    if (opts.alive && !opts.alive()) return go; // see makeIconButton
    await this.addComponent(go, this.bsComponent('Plane', { width, height }, 'BanterPlane', [width, height]));
    if (opts.alive && !opts.alive()) return go;
    // Kept for a button's press look (see pressLook).
    go.fvpMaterial = await this.addComponent(go, this.bsComponent('Material', { shaderName: shader, texture: url, color: this.white() },
      'BanterMaterial', [shader, url, this.white(), 0, true]));
    return go;
  }
  assetUrl(file) { return `${ASSETS_URL}/${file}`; }
  /**
   * Adds a box collider component to a GameObject.
   * @param {Object} go - Banter GameObject.
   * @param {Object} size - Box collider dimensions.
   * @param {boolean} isTrigger - Whether collider acts as a trigger.
   * @returns {Promise<Object>}
   */
  addColliderBox(go, size, isTrigger) {
    const center = new BS.Vector3(0, 0, 0);
    return this.addComponent(go, this.bsComponent('BoxCollider', { isTrigger, center, size }, 'BoxCollider', [isTrigger, center, size]));
  }

  // --------------------------------------------------------------- screen (browser or native)
  // Video and audio files play on the world's own video player (native-video.js), which plays
  // links from hosts that won't let a web page load them. Only one of it and the browser exists at
  // a time: the other is destroyed, so it isn't running in the background.
  wantsNativeScreen(link) {
    if (!link || !window.isBanter || typeof FireNativeScreen === 'undefined' || !window.MediaSources) return false;
    if (!this.inWorld()) return false;
    const media = MediaSources.detect(link);
    // A Bilibili video plays as the screen's own page (Bilibili's embed page, run by a script on
    // it: see native-video.js PageVideo), so its volume, pause and seek work. Only where the world
    // allows titles for adults (Bilibili has no ratings); elsewhere the player page says why not.
    if (media && media.type === 'bilibili') {
      return this.allowMature === true && (typeof BS.Browser === 'function' || typeof BS.BanterBrowser === 'function')
        && !(this.browserFiles && this.browserFiles.has(link));
    }
    if (!(BS.VideoPlayer || BS.BanterVideoPlayer)) return false;
    if (media && media.type === 'youtube') return this.wantsNativeYouTube(link);
    // Files come from anywhere, so only where the world's owner allows them (as in the browser).
    if (!media || media.type !== 'file' || this.allowUntrusted !== true) return false;
    // An Archive file plays in the browser where the world doesn't allow titles for adults, as
    // that's where its rating is checked (see VideoElementSource in media-players.js).
    if (media.archive && this.allowMature !== true) return false;
    // Audio files play in the browser: Unity's player on Quest doesn't play audio without video,
    // and can't play Ogg or Opus anywhere.
    const u = MediaSources.parseUrl(media.url || link);
    if (u && /\.(ogg|oga|opus|mp3|m4a|aac|wav|flac)$/i.test(u.pathname)) return false;
    // WebM that Unity can't play (it takes VP8 only on PC) plays in the browser: files named as VP9
    // or AV1 (Wikimedia's copies are), and Wikimedia's own WebM, which is almost always VP9.
    if (u && /\.webm$/i.test(u.pathname) && (/[._-](vp9|av1)[._-]/i.test(u.pathname) || /(^|\.)wikimedia\.org$/i.test(u.hostname))) return false;
    // A file the world's player couldn't start for this viewer plays in the browser too.
    return !(this.browserFiles && this.browserFiles.has(link));
  }
  // The world's video player couldn't start this file (native-video.js gives up on it), so it plays
  // in the browser for this viewer from now on, as the browser plays more formats (VP9, AV1...).
  // A YouTube video it couldn't play goes back to YouTube's own player in the browser the same way.
  // `reason`: the SDK's own words for why its player stopped, when it gave any (native-video.js sdkFailure).
  playFileInBrowser(link, why, reason) {
    if (!link) return;
    // Why, too: Reload Screen tries the world's player again after a passing failure (see reloadScreen).
    (this.browserFiles = this.browserFiles || new Map()).set(link, why || '');
    const youtube = !!(window.MediaSources && MediaSources.youtubeId(link));
    // The world's player failing YouTube for this viewer twice in a row (refused, cut off, kept
    // stalling, not loading or not setting up; a video that plays smoothly in between starts the count again):
    // the rest of their visit's YouTube videos go straight to the browser, rather than each
    // failing first. Only until the page loads again (rejoining, or another world), or Reload
    // Screen, which give the world's player another go.
    // Cut off, or never started after loading: twice in a visit is enough even with smooth play in
    // between, as a video can play smoothly for its first minute and then be cut off.
    // Until then only the failed video stays in the browser, until the room's next video or Reload
    // Screen (see forgetNativeFailures).
    const failed = NATIVE_PASSING_FAILURES.includes(why);
    if (youtube && failed) {
      this.youtubeRefusals = (this.youtubeRefusals || 0) + 1;
      if (NATIVE_HARD_FAILURES.includes(why)) this.youtubeHardFailures = (this.youtubeHardFailures || 0) + 1;
      // Lower qualities didn't help (it still went to the browser: stalling, cut off, slow to load
      // or refused at the lower one), so the next video doesn't start at one.
      this.youtubeQualityCap = null;
      if ((this.youtubeRefusals >= 2 || this.youtubeHardFailures >= 2) && !this.youtubeNativeOff) {
        this.youtubeNativeOff = true;
        console.log('[Core] The world\'s video player failed YouTube twice, so YouTube plays in the browser for the rest of the visit.');
      }
    }
    const bilibili = !!(window.MediaSources && MediaSources.detect(link) && MediaSources.detect(link).type === 'bilibili');
    console.log(`[Core] The world's video player couldn't start ${link}${why ? ` (${why}${reason ? `: ${reason}` : ''})` : ''}, so it plays in the browser.`);
    if (bilibili) {
      this.notice("Bilibili's player didn't load as the screen, so it plays inside the player page instead, where its volume can't be turned down.");
    } else if (youtube) {
      // Live streams and Shorts always go this way, so they get no notice.
      const off = this.youtubeNativeOff && failed ? ' YouTube plays in the browser for the rest of your visit.' : '';
      if (isYouTubeBotCheck(why)) this.notice(`${YOUTUBE_BOT_NOTICE} It plays in the browser instead.`);
      else if (why === 'ip mismatch') this.notice(`YouTube refused the world's video player: your connection mixes IPv4 and IPv6 (often a VPN). It plays in the browser.${off}`);
      else if (why === 'player failed') this.notice(`The world's video player stopped${reason ? ` (${reason})` : ''}, so it plays in the browser.${off}`);
      else if (why === 'cut off') this.notice(`YouTube stopped sending the video to the world's video player, so it plays in the browser.${off}`);
      else if (why === 'not loaded in time') this.notice(`The world's video player didn't start this video in time, so it plays in the browser.${off}`);
      else if (why === 'kept stalling') this.notice(`The video kept stalling on the world's video player, so it plays in the browser.${off}`);
      else if (why === 'never started') this.notice(`The video didn't start on the world's video player, so it plays in the browser.${off}`);
      else if (why !== 'live' && why !== 'shorts') this.notice(`This video can't play on the world's video player, so it plays in the browser.${off}`);
    } else {
      this.notice(`The world's video player can't play this file${reason ? ` (${reason})` : ''}, so it plays in the browser instead.`);
    }
    if (this.screenLink() === link) this.updateScreen();
  }

  // ------------------------------------------------------------- YouTube on the world's player
  // YouTube links play on the world's video player too (youtube-native.js), where the client has
  // a BS Browser to look them up with. The `youtube-native` setting turns it on or off: on by
  // default in snippets, off by default on the old script tag.
  wantsNativeYouTube(link) {
    if (String(this.params['youtube-native']).toLowerCase() !== 'true') return false;
    if (typeof FireYouTubeResolver === 'undefined' || !MediaSources.youtubeId(link)) return false;
    // A Shorts link is a vertical video, which the world's player won't take: straight to the browser.
    const u = MediaSources.parseUrl(link);
    if (u && /^\/shorts\//i.test(u.pathname)) return false;
    if (typeof BS.Browser !== 'function' && typeof BS.BanterBrowser !== 'function') return false;
    // The lookup page never started here (see youtube-native.js): YouTube's own player for the visit.
    if (this.ytResolver && this.ytResolver.failed && !this.ytResolver.isReady) return false;
    if (this.youtubeNativeOff) return false; // see playFileInBrowser
    // Once it couldn't play for this viewer, it stays on YouTube's own player for them.
    return !(this.browserFiles && this.browserFiles.has(link));
  }
  // The hidden browser that looks YouTube videos up, made the first time one is wanted.
  youtubeResolver() {
    if (!this.ytResolver) this.ytResolver = new FireYouTubeResolver(this);
    return this.ytResolver;
  }
  // The hidden browser that looks Tubi up from this viewer's device (tubi-native.js), made the
  // first time it's wanted: search, streams and series, with the server as the fallback. Null
  // where the client has no BS Browser, or after it couldn't start.
  async tubiResolver() {
    if (this.destroyed || !window.isBanter) return null;
    if (typeof FireTubiResolver === 'undefined') {
      if (!this.tubiScript) {
        // Shared by lookups at the same time; one that ends without the resolver (the script
        // failed) is forgotten, so a later lookup tries again.
        const attempt = this.tubiScript = Promise.resolve(this.setupScript(null, 'tubi-native'));
        const forget = () => { if (this.tubiScript === attempt && typeof FireTubiResolver === 'undefined') this.tubiScript = null; };
        attempt.then(forget, forget);
      }
      // A script that neither loads nor fails (a stalled connection) would leave every Tubi lookup
      // waiting for good, and the server never asked: past TUBI_SCRIPT_MS this gives up.
      // The wait that timed out forgets its attempt too (if it's still the current one), so a later
      // lookup loads the script again.
      const current = this.tubiScript;
      let timer;
      const late = await Promise.race([current.then(() => false, () => false), new Promise(resolve => { timer = setTimeout(() => resolve(true), TUBI_SCRIPT_MS); })]);
      clearTimeout(timer);
      if (late && this.tubiScript === current && typeof FireTubiResolver === 'undefined') this.tubiScript = null;
      if (this.destroyed || typeof FireTubiResolver === 'undefined' || !FireTubiResolver.possible()) return null;
    }
    if (!FireTubiResolver.possible()) return null;
    if (!this.tubiLookup) this.tubiLookup = new FireTubiResolver(this);
    if (this.tubiLookup.failed && !this.tubiLookup.isReady) {
      // A page that didn't start is made again, TUBI_RESTART_MS after it failed and at most
      // TUBI_RESTARTS times; until then (and after that) lookups go to the server.
      const old = this.tubiLookup;
      if ((this.tubiRestarts || 0) >= TUBI_RESTARTS || Date.now() - (old.failedAt || 0) < TUBI_RESTART_MS) return null;
      this.tubiRestarts = (this.tubiRestarts || 0) + 1;
      old.destroy();
      this.tubiLookup = new FireTubiResolver(this);
    }
    return this.tubiLookup;
  }
  // The player page asks for a Tubi stream looked up from this device; it falls back to the
  // server's /api/stream when this says it couldn't.
  async answerTubiStream(data) {
    const n = data && data.n;
    const link = String((data && data.link) || '').slice(0, 300);
    // The page that asked: a page made since (another track, a rejoin) didn't ask, so isn't told,
    // whether in a new browser or loaded in the same one.
    const asker = this.browser;
    const navigation = asker && asker.navigation;
    let answer = { ok: false, reason: 'No Tubi lookup on this device.' };
    try {
      const tubi = await this.tubiResolver();
      if (tubi) {
        const found = await tubi.stream(link);
        answer = found.ok ? { ok: true, url: found.url, mature: found.mature !== false } : found;
      }
    } catch (e) {
      answer = { ok: false, reason: String(e && e.message || e) };
    }
    if (this.destroyed || !asker || asker !== this.browser || asker.removed || asker.navigation !== navigation) return;
    // The page doesn't answer this one, so nothing waits for an answer.
    Promise.resolve(this.sendBrowserMessage({ path: Commands.TUBI_STREAM_RESULT, data: Object.assign({ n }, answer) }, true)).catch(() => {});
  }
  // The sharpest YouTube quality for this viewer, from the screen's resolution (the snippet's, or
  // theirs from the panel): the quality nearest its width, so 1600 and up is 1080p, 1280 is 720p.
  // Lower after it kept stalling for them (see dropYouTubeQuality).
  youtubeMaxHeight() {
    const w = this.screenResolution();
    const fromWidth = w >= 1600 ? 1080 : w >= 1100 ? 720 : w >= 740 ? 480 : w >= 520 ? 360 : 240;
    return Math.min(fromWidth, this.youtubeQualityCap || Infinity);
  }
  // The video kept stalling on the world's player at `height`: this viewer gets the next quality
  // down from now on (not below 360p), and the screen starts again at it, where the world is.
  // Not after the world's player already failed a video this visit: stepping down didn't help
  // then, so this one goes to the browser (see playFileInBrowser) instead of failing at each step.
  dropYouTubeQuality(height) {
    if (this.youtubeRefusals >= 1) return false;
    const ladder = [1080, 720, 480, 360];
    const next = ladder.find(q => q < (Number(height) || this.youtubeMaxHeight()));
    if (!next) return false;
    this.youtubeQualityCap = next;
    console.log(`[Core] YouTube kept stalling at ${height}p, so it drops to ${next}p for this viewer.`);
    this.notice(`The video kept stalling, so it drops to ${next}p.`);
    this.rebuildNativeScreen(undefined, true); // from where it was last seen playing, not through the stall
    return true;
  }
  // A YouTube video played smoothly on the world's player: its failures before don't count
  // towards turning it off (see playFileInBrowser), except being cut off, never starting or the
  // SDK's player stopping for good.
  youtubeNativePlayed() {
    if (this.youtubeRefusals) console.log('[Core] YouTube is playing smoothly on the world\'s video player again.');
    this.youtubeRefusals = 0;
  }
  // The world's video player made again for the same link (a new quality), where the world is.
  // A viewer who skipped away from the room (Auto Sync off) keeps that offset: the new one goes to
  // the room's time plus it, not to the room's time.
  // The default video and a viewer's preview (neither follows the room) go on from where they are.
  // `audioOnce`: the sound the new screen's lookup asks for instead of the viewer's choice (see
  // native-video.js retryEarlierSound); it goes with that screen. Left out, one the old screen had
  // and hadn't played yet goes on to the new one (see handOver); null drops it (a new choice).
  // `observed`: from where it was last seen playing, not a time worked out through a stall since.
  rebuildNativeScreen(audioOnce, observed) {
    if (!this.nativeScreen || !this.screenReady) return;
    const old = this.nativeScreen;
    const link = old.link;
    const p = this.player;
    let offset = null;
    // An offset carried to it that it hasn't gone to yet (its first sync with the room, or the
    // viewer's own skip, see native-video.js offsetSynced): it still stands, loaded or not.
    if (!old.isDefault && Number.isFinite(old.localOffset) && (!old.prepared || !old.offsetSynced)) {
      offset = old.localOffset;
    } else if (old.autoSync === false && old.prepared && p && (p.paused || Number.isFinite(Number(p.lastStartTime)))) {
      // Paused, the room is at its currentTime; playing, at the time since its start.
      // `observed` (the earlier sound's one more go): where it was last seen, not through a stall.
      offset = (observed ? old.localTimeAt(false) : old.localTime()) - (p.paused ? Number(p.currentTime) : Date.now() / 1000 - Number(p.lastStartTime));
      if (!Number.isFinite(offset)) offset = null;
    }
    // The default video or a viewer's preview: where it is, as neither has a room time to go to.
    let start = old.defaultStart, localStart = null;
    if (old.prepared && (old.isDefault || old.isPreview())) {
      const t = Number(observed ? old.localTimeAt(false) : old.localTime());
      if (Number.isFinite(t) && t >= 0) { if (old.isDefault) start = t; else localStart = t; }
    } else if (!old.prepared && !old.isDefault && old.isPreview() && old.startPending) {
      // Made again before it had loaded: the place it was to go on from still stands.
      localStart = old.localStart;
    }
    // Captions on their way, and the earlier sound's one more go (see handOver).
    const carried = this.handOver(old, link);
    old.destroy();
    // The default video stays the default video (unsynced: see updateScreen).
    const opts = old.isDefault ? { isDefault: true, start } : localStart != null ? { localStart } : {};
    if (audioOnce === undefined) audioOnce = carried.audioOnce;
    if (typeof audioOnce === 'string') opts.audioOnce = audioOnce;
    this.nativeScreen = new FireNativeScreen(this, link, opts);
    if (offset != null && !old.isDefault) this.nativeScreen.localOffset = offset;
    this.audioBusyUntil = Date.now() + 20000;
    this.syncSecondScreens();
  }
  // Twitch won't start until someone clicks its player, and the space-page screen can't be clicked
  // (it's a picture of a page nobody can reach), so Twitch gets a BS Browser screen, as on clients
  // without the space page. YouTube does too for the rest of the visit once it didn't start there
  // (see Commands.NEEDS_CLICK): it may be asking to confirm the viewer isn't a bot.
  needsClickableScreen(link) {
    const media = link && window.MediaSources ? MediaSources.detect(link) : null;
    if (media && media.type === 'youtube' && this.youtubeNeedsClick) return true;
    return !!media && (media.type === 'twitch' || media.type === 'twitchclip');
  }
  currentLink() {
    if (this.previewVideo && this.previewVideo.link) return this.previewVideo.link;
    const p = this.player;
    const track = p && Array.isArray(p.playlist) && p.playlist.length ? p.playlist[p.currentTrack] : null;
    return track && track.link ? track.link : '';
  }
  // The snippet's default video (`youtube`), as a link, while the room's playlist is empty and no
  // preview plays: the browser page plays it then, and so can the world's video player (see
  // updateScreen). '' otherwise, and before the room's state has come.
  defaultLink() {
    const p = this.player;
    if (this.previewVideo || !p || !Array.isArray(p.playlist) || p.playlist.length) return '';
    let raw = '', id = '';
    try { raw = decodeURIComponent(String(this.params.youtube || '')).trim(); id = this.getId(raw) || ''; } catch (e) { id = ''; }
    if (!id) return '';
    // A Shorts link stays one, so it plays in the browser as Shorts do (see wantsNativeYouTube).
    const u = window.MediaSources && MediaSources.parseUrl ? MediaSources.parseUrl(raw) : null;
    return u && /^\/shorts\//i.test(u.pathname) ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
  }
  // The browser page asks the server to load the snippet's playlist into an empty room as it
  // starts (player.js playPlaylist). With the default video on the world's video player there is
  // no browser page, so the space page asks instead, under the same rules: the server takes it
  // only from the host, into an empty room, and never in karaoke, where an empty room is the
  // normal idle state (nobody singing), so it isn't asked then.
  askDefaultPlaylist() {
    if (this.isKaraoke || !this.params.playlist) return;
    this.sendMessage({ path: Commands.FROM_PLAYLIST, data: { id: this.params.playlist, fromPlayer: true } });
  }
  // What the screen shows: the room's track (or a preview), else the default video.
  screenLink() {
    return this.currentLink() || this.defaultLink();
  }
  // Plays `video` on this viewer's screen only (karaoke song preview), or goes back to the room's
  // track when stopped.
  startPreview(video) {
    if (this.blocked || !video || !video.link) return;
    const hadBrowser = this.browser;
    const sameNative = this.nativeScreen && this.nativeScreen.link === video.link;
    this.previewVideo = video;
    this.previewResume = null; // a new preview starts from its own start, not where an earlier one was
    this.updateScreen();
    if (!this.nativeScreen && this.browser && this.browser === hadBrowser) {
      Promise.resolve(this.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data: video })).catch(() => {});
    } else if (sameNative) {
      this.nativeScreen.previewed = true;
      // Out of the room's countdown: a preview plays at once with its sound, and isn't taken back
      // to the start by the countdown's warming (see native-video.js warmUp).
      this.nativeScreen.clearHold();
      this.nativeScreen.wantPaused = false;
      this.nativeScreen.seek(0);
      this.nativeScreen.applyPaused();
    }
  }
  stopPreview() {
    if (!this.previewVideo) return;
    const hadBrowser = this.browser;
    // The world's video player failing a preview in passing (slow to load, say) doesn't keep the
    // song in the browser when it's sung later: it gets the world's player again then.
    const link = this.previewVideo.link;
    if (link && this.browserFiles && NATIVE_PASSING_FAILURES.includes(this.browserFiles.get(link))) this.browserFiles.delete(link);
    this.previewVideo = null;
    this.previewResume = null;
    this.updateScreen();
    if (!this.nativeScreen && this.browser && this.browser === hadBrowser) {
      Promise.resolve(this.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data: null })).catch(() => {});
    } else if (this.nativeScreen) {
      this.nativeScreen.resync();
    }
  }
  // The browser page's address, with the mode, captions, mute and volume as they are now.
  browserUrl() {
    const volume = this.blocked ? this.params.volume : this.heardVolume();
    this.defaultResumeUrl = null; // set again below if this address carries it
    const url = String(this.initialUrl || '')
      .replace(/([?&]mode=)[^&]*/, `$1${this.getMode()}`)
      .replace(/([?&]captions=)[^&]*/, `$1${this.captions !== false}`)
      .replace(/([?&]mute=)[^&]*/, `$1${this.params.mute}`)
      .replace(/([?&]volume=)[^&]*/, `$1${volume}`)
      // The default video going on from where the world's video player left it (see updateScreen).
      // Kept for a page built in its place (a space-page screen, say) until one takes it: its page's
      // first message (see onBrowserMessage) uses it up, and later builds start as usual.
      .replace(/([?&]start=)[^&]*/, (all, key) => {
        const r = this.defaultResume;
        if (!r || this.currentLink() || r.link !== this.defaultLink() || !Number.isFinite(r.start) || r.start < 0) return all;
        this.defaultResumeUrl = r; // for the browser built with this address (createBrowser)
        return `${key}${r.start}`;
      })
      .replace(/&notice=[^&]*/, '').replace(/&notice-until=[^&]*/, '');
    // A notice the page shows when it loads (a message sent before then would be lost), until it
    // would have gone (notice-until, ms since 1970), so the page connecting again later doesn't.
    const notice = this.currentNotice();
    const until = notice ? Math.round(Date.now() + this.screenNotice.until - performance.now()) : 0;
    return notice && url ? `${url}${url.includes('?') ? '&' : '?'}notice=${encodeURIComponent(notice.slice(0, 300))}&notice-until=${until}` : url;
  }
  // Puts up whichever screen the current track needs. `json` is the message that changed things.
  updateScreen(json) {
    if (!this.screenReady) return;
    // The default video while the playlist is empty: it plays for this viewer alone (see
    // native-video.js isDefault), so it's a different screen from the same video as the room's track.
    const room = this.currentLink();
    const isDefault = !room && !!this.defaultLink();
    const link = room || this.defaultLink();
    const path = json && json.path;
    // The next video tries the world's player first again. Not a preview, nor the same video after one.
    if (!this.previewVideo && link !== this.lastRoomLink) {
      this.lastRoomLink = link;
      this.forgetNativeFailures();
    }
    // Captions carried for another video's screen aren't for this one: dropped, so coming back to
    // that video later doesn't ask for them again.
    if (this.ytCapsCarry && (!window.MediaSources || this.ytCapsCarry.id !== MediaSources.youtubeId(link || ''))) this.ytCapsCarry = null;
    // So are those handed to the browser for another video and not yet shown there.
    if (this.embedCapsIntent && (!window.MediaSources || this.embedCapsIntent.id !== MediaSources.youtubeId(link || ''))) this.embedCapsIntent = null;
    if (this.wantsNativeScreen(link)) {
      const same = this.nativeScreen && this.nativeScreen.link === link && !!this.nativeScreen.isDefault === isDefault;
      // Back on the room's track from a preview of it, or counting down to a start again after it
      // has played: made anew, as Unity's player on Quest plays the sound over a black picture
      // when it's taken back to its start and held there (see native-video.js hasPlayed).
      const countingDown = (Number(this.countdownUntil) || 0) > performance.now();
      // Once per countdown (its end time is its identity): another message during the same one (a
      // seek, or the room's state again after a reconnect) leaves the screen made for it alone,
      // even after that screen has played. The end time is worked out on this device's clock from
      // each message, a little differently each time, so one within COUNTDOWN_SAME_MS is the same
      // countdown: a reconnect just before the end had made the screen all over again.
      const countdown = countingDown ? Number(this.countdownUntil) : null;
      const sameCountdown = Number.isFinite(this.nativeScreen && this.nativeScreen.countdownFor)
        && Math.abs(this.nativeScreen.countdownFor - countdown) < COUNTDOWN_SAME_MS;
      const fresh = same && !this.previewVideo && (this.nativeScreen.previewed
        || (countingDown && !sameCountdown && this.nativeScreen.hasPlayed()));
      if (same && !fresh) {
        // The same file again (a restart, a one-song playlist), or the host moved it.
        if (path === Commands.TRACK_CHANGED || path === Commands.HOST_SEEK || path === Commands.READY_START) this.nativeScreen.resync(path === Commands.TRACK_CHANGED);
        return;
      }
      if (fresh) console.log('[Core] The world\'s video player starts this track again from scratch.');
      this.removeBrowser();
      // Started again (a fresh countdown), or the same video in another role (the default video
      // queued by the room): what's still on its way goes on to the new screen (see handOver).
      const carried = this.nativeScreen ? this.handOver(this.nativeScreen, link) : {};
      const audioOnce = carried.audioOnce;
      if (this.nativeScreen) this.nativeScreen.destroy();
      // With the link and the message that brought it, as a run of these (the track changing many
      // times in a row) makes and drops the player each time.
      console.log(`[Core] This ${isDefault ? 'default video' : 'track'} plays on the world's video player, so it takes the browser's place: ${link}${path ? ` (${path})` : ''}.`);
      // The world's player again: captions handed to the browser for this video and not yet shown
      // there are asked for on it (carried, see native-video.js), and kept only once they load.
      const intent = this.embedCapsIntent;
      if (intent && window.MediaSources && intent.id === MediaSources.youtubeId(link)) this.ytCapsCarry = { id: intent.id, trackId: intent.trackId };
      this.embedCapsIntent = null;
      this.nativeScreen = new FireNativeScreen(this, link, Object.assign(isDefault ? { isDefault: true, start: this.params.start } : {}, audioOnce != null ? { audioOnce } : {}));
      if (isDefault) this.askDefaultPlaylist();
      this.nativeScreen.countdownFor = countdown;
      this.audioBusyUntil = Date.now() + 20000; // its speakers appear as it starts (see applyAudio)
      this.syncSecondScreens();
      return;
    }
    if (this.nativeScreen) {
      console.log('[Core] Back to the browser screen.');
      // The default video plays for this viewer alone, so the browser page can't take the room's
      // time: it goes on from where the world's video player stopped (cut off, kept stalling),
      // not from the snippet's start (see browserUrl).
      const old = this.nativeScreen;
      this.defaultResume = null;
      this.previewResume = null;
      // Captions chosen and still on their way, for the same video: carried (handOver), then asked
      // of the browser's player below.
      this.handOver(old, link);
      const preview = !old.isDefault && !isDefault && old.link === link && !!(this.previewVideo && this.previewVideo.link === link);
      if ((old.isDefault && isDefault && old.link === link) || preview) {
        // Not yet playing (made again for another sound, say): where it was to start.
        const unity = Number(old.vp && old.vp.time);
        const t = !old.prepared ? (preview ? old.localStart : old.defaultStart) : Number.isFinite(unity) && unity > 0 ? unity : Number(old.localTimeAt(false));
        if (Number.isFinite(t) && t >= 0) {
          // A karaoke preview the same way, once: the page's preview starts there (see createBrowser).
          if (preview) this.previewResume = { link, start: Math.floor(t) };
          else this.defaultResume = { link, start: Math.floor(t) };
          console.log(`[Core] The ${preview ? 'preview' : 'default video'} goes on in the browser from ${Math.floor(t)}s.`);
        }
      }
      this.nativeScreen.destroy();
      this.nativeScreen = null;
    }
    // Captions carried for this video (from a native screen just gone, or Reload Screen's): asked
    // of the browser's player, and kept as the choice only once it shows them (see
    // embedCaptionTracks), so the last choice that worked stays till then.
    const capsCarry = this.ytCapsCarry;
    if (capsCarry && window.MediaSources && capsCarry.id === MediaSources.youtubeId(link || '')) {
      this.embedCapsIntent = { id: capsCarry.id, trackId: capsCarry.trackId };
      this.ytCapsCarry = null;
    }
    // The space page when this player has it, unless the track needs clicking.
    // Nor when 2D sound or an audio position is needed: the space page's speakers aren't the world's, so the page can't set them.
    const surface = this.spaceSurface && !this.needsClickableScreen(link) && !this.wantsRealAudio() ? this.spaceSurface : null;
    if (this.browser && (this.browser.surface || null) !== surface) {
      console.log(surface ? '[Core] Back to the space-page screen.'
        : this.wantsRealAudio() ? '[Core] 2D sound or an audio position needs a browser\'s speakers, so the screen is a browser.'
        : '[Core] This needs clicking, so the screen is a browser for now.');
      this.removeBrowser();
    }
    if (!this.browser) this.createBrowser(this.browserUrl(), surface);
  }
  // Builds this viewer's screen again from scratch, for when the video froze or didn't load for
  // them: only their own screen, so nobody else's playback is touched. The new page starts at the
  // host's current time, as for someone joining late.
  // Captions chosen on `old` (a native screen being made again) and still on their way: asked for
  // again on the next screen once it has its tracks (see native-video.js), as the old screen's
  // answer is ignored. One not yet taken by a screen made before is kept for the next.
  carryCaptions(old) {
    const carried = this.ytCapsCarry && this.ytCapsCarry.id === old.youtubeId ? this.ytCapsCarry : null;
    this.ytCapsCarry = old.capsPending && old.capsPendingTrack && old.youtubeId ? { id: old.youtubeId, trackId: old.capsPendingTrack } : carried;
  }
  // What a native screen being replaced passes on to the next screen for the same YouTube video
  // (made again for a quality or a sound, started again, in another role, reloaded, or the
  // browser): captions chosen and still on their way (ytCapsCarry, see carryCaptions), and the
  // earlier sound's one more go while it hasn't played ({ audioOnce }). For another video, nothing.
  handOver(old, link) {
    const id = old && old.youtubeId;
    if (!id || !window.MediaSources || MediaSources.youtubeId(link || '') !== id) return {};
    this.carryCaptions(old);
    return { audioOnce: !old.playedOnce && typeof old.audioOnce === 'string' ? old.audioOnce : undefined };
  }
  reloadScreen() {
    if (this.blocked || !this.screenReady) return;
    const now = Date.now();
    if (this.lastScreenReload && now - this.lastScreenReload < 3000) return; // a double click
    this.lastScreenReload = now;
    console.log('[Core] Reloading this viewer\'s screen.');
    // A link that went to the browser only because it was slow or its setup failed gets the
    // world's player again; one it can't play (a Short, a live stream, a format) stays in the browser.
    const link = this.screenLink();
    this.nativeAnotherGo(link);
    // What's still on its way goes on to the reloaded screen (see handOver).
    const old = this.nativeScreen;
    const carried = old ? this.handOver(old, link) : {};
    if (old) {
      old.destroy();
      this.nativeScreen = null;
    }
    this.removeBrowser();
    this.updateScreen();
    // Before its lookup starts (create waits for its object first).
    const s = this.nativeScreen;
    if (typeof carried.audioOnce === 'string' && s && s !== old && s.youtubeId === old.youtubeId && s.audioOnce == null) s.audioOnce = carried.audioOnce;
    this.showToast('Reloading the video for you');
  }
  // A YouTube video's sound and captions on the world's video player, as this viewer chose them in
  // the playlist panel (Audio track, Subtitles): for the visit, each video its own. None is the
  // video's original sound and the captions the lookup picks (English when there are some).
  youtubeTrackChoice(id) {
    return Object.assign({}, this.ytTrackChoices && this.ytTrackChoices.get(id));
  }
  // The sound and caption tracks of the YouTube video on this viewer's screen, to choose from:
  // { audioTracks, audio, captionTracks, caption } (see native-video.js), or null.
  // On YouTube's own player in the screen's browser, its caption languages (Commands.CAPTION_TRACKS)
  // with no audio tracks, as its API can't change them; embed: true.
  youtubeTracks() {
    const s = this.nativeScreen;
    if (s) return !s.destroyed && s.youtubeId && s.tracks ? s.tracks : null;
    const e = this.embedCaptions;
    // Only the current page's report: a page made again (Reload Screen) reports afresh.
    if (!e || !this.browser || e.browser !== this.browser || !window.MediaSources || e.videoId !== MediaSources.youtubeId(this.screenLink() || '')) return null;
    // translated: the page shows (or has shown) YouTube's English translation of the track; while
    // it shows it, `caption` is '', the default, as the panel offers it beside the track itself.
    return { audioTracks: [], audio: '', captionTracks: e.tracks, caption: e.translated ? '' : e.current || null, translated: !!e.canTranslate, embed: true };
  }
  // The world's player has the video's captions to ask for again: they didn't come, and none are
  // on their way (Subtitles then offers to try again, see setYouTubeCaptions).
  youtubeCaptionsMissing() {
    const s = this.nativeScreen;
    return !!(s && !s.destroyed && s.tracks && s.capsReady === false && !s.capsPending);
  }
  // The screen page's caption languages for its YouTube video: kept for the panel, and this
  // viewer's earlier choice for that video sent back if the page isn't showing it (a new page).
  embedCaptionTracks(data) {
    const videoId = String((data && data.videoId) || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return;
    const tracks = (Array.isArray(data.tracks) ? data.tracks : []).filter(t => t && typeof t.id === 'string' && t.id)
      .slice(0, 60).map(t => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80) }));
    // canTranslate: the page has shown the translation for this video (at any time in the visit),
    // so it stays a choice after the viewer picks the track itself, or comes back to the video.
    const translated = data.translated === true;
    if (!this.ytTranslated) this.ytTranslated = new Set();
    if (translated) {
      this.ytTranslated.delete(videoId);
      this.ytTranslated.add(videoId);
      while (this.ytTranslated.size > 50) this.ytTranslated.delete(this.ytTranslated.values().next().value);
    }
    // current: what the page says it shows (the panel shows that); this viewer's choice is asked
    // for apart from it.
    this.embedCaptions = { videoId, tracks, current: String(data.current || ''), translated, canTranslate: this.ytTranslated.has(videoId), browser: this.browser };
    // Captions chosen on the world's player and on their way when it went to the browser: asked for
    // here, and kept as the choice once shown; dropped if this page doesn't have them.
    let intent = this.embedCapsIntent || null;
    if (intent && (intent.id !== videoId || !tracks.some(t => t.id === intent.trackId))) intent = this.embedCapsIntent = null;
    // A choice is a string: '' is YouTube's English translation, chosen; none (undefined) asks nothing.
    const want = intent ? intent.trackId : this.youtubeTrackChoice(videoId).caps;
    const chose = typeof want === 'string';
    // Shown in YouTube's English translation, the track isn't what this viewer chose (the original);
    // the translation chosen shows when the page says it's translated.
    const shows = chose && (want === '' ? translated : want === this.embedCaptions.current && !translated);
    if (intent && shows) { this.embedCapsIntent = null; this.chooseYouTubeTrack(videoId, 'caps', want); }
    const asked = this.embedCapsAsked;
    if (shows || !asked || asked.videoId !== videoId || asked.id !== want) this.embedCapsAsked = null;
    // Asked again at most twice for one choice, so a page that won't take it isn't asked forever.
    // Not while captions are off: choosing captions turns them on, and the page shows the choice then.
    const has = want === '' ? this.embedCaptions.canTranslate : tracks.some(t => t.id === want);
    if (chose && !shows && this.captions !== false && has && !(this.embedCapsAsked && this.embedCapsAsked.n >= 2)) {
      // Counted as asked once sent: one that couldn't be sent isn't an attempt.
      const prev = this.embedCapsAsked;
      const next = this.embedCapsAsked = { videoId, id: want, n: (prev ? prev.n : 0) + 1 };
      Promise.resolve(this.sendBrowserMessage({ path: Commands.CAPTION_TRACK, data: { videoId, id: want } }, true))
        .catch(() => { if (this.embedCapsAsked === next) this.embedCapsAsked = prev; });
    }
    if (this.playlistPanel) this.playlistPanel.renderSoon();
  }
  chooseYouTubeTrack(id, kind, trackId) {
    // A newer caption choice: one handed to the browser earlier isn't asked for any more.
    if (kind === 'caps' && this.embedCapsIntent && this.embedCapsIntent.id === id) this.embedCapsIntent = null;
    if (!this.ytTrackChoices) this.ytTrackChoices = new Map();
    const c = Object.assign({}, this.ytTrackChoices.get(id), { [kind]: String(trackId || '') });
    this.ytTrackChoices.delete(id);
    this.ytTrackChoices.set(id, c);
    while (this.ytTrackChoices.size > 50) this.ytTrackChoices.delete(this.ytTrackChoices.keys().next().value);
  }
  // Another sound for this viewer: their screen is made again with it, at the room's time (as
  // Reload Screen does, but without asking YouTube afresh: the lookup page still has the video).
  setYouTubeAudio(trackId) {
    if (this.blocked || !this.screenReady) return;
    const tracks = this.youtubeTracks();
    const s = this.nativeScreen;
    if (!tracks || !tracks.audioTracks.some(t => t.id === trackId) || tracks.audio === trackId) return;
    const id = s.youtubeId;
    // The sound that played, kept until this one plays (youtubeSoundSettled): each video its own,
    // for the screen that looks it up with this one (see native-video.js).
    if (!this.ytSoundTrials) this.ytSoundTrials = new Map();
    const earlier = this.ytSoundTrials.get(id);
    // was: the viewer's kept choice, theirs again if this one fails; playing: the sound that played
    // then, which the world's player's one more go uses (it may not be `was`, if that didn't load).
    // Not the sound this screen's lookup gave if it hasn't played yet: the last one seen playing
    // (native-video.js), else the viewer's kept choice.
    const proven = this.ytAudioPlayed && this.ytAudioPlayed.get(id);
    const was = earlier ? earlier.was : this.youtubeTrackChoice(id).audio || '';
    this.ytSoundTrials.set(id, { was, playing: earlier ? earlier.playing : proven != null ? proven || '' : was });
    while (this.ytSoundTrials.size > 50) this.ytSoundTrials.delete(this.ytSoundTrials.keys().next().value);
    this.chooseYouTubeTrack(id, 'audio', trackId);
    const t = tracks.audioTracks.find(x => x.id === trackId);
    console.log(`[Core] ${id}: this viewer's sound is now "${t.name}", so their screen is made again.`);
    // Made again as for a new quality: a viewer away from the room's time (Auto Sync off) keeps
    // their offset, the rest go to the room's time.
    this.rebuildNativeScreen(null); // not the earlier sound's one more go: this choice
    this.showToast('Changing the sound for you');
  }
  // The world's player played (ok) or gave up on (to the browser) a YouTube video: a sound this
  // viewer just chose for it is kept if it played, else the one that played before is theirs
  // again, so Reload Screen tries that and not the sound that stalled.
  youtubeSoundTrial(id) {
    return (this.ytSoundTrials && this.ytSoundTrials.get(id)) || null;
  }
  youtubeSoundSettled(id, ok, trial) {
    if (!trial || !this.ytSoundTrials || this.ytSoundTrials.get(id) !== trial) return; // not this screen's
    this.ytSoundTrials.delete(id);
    if (ok) return;
    this.chooseYouTubeTrack(id, 'audio', trial.was);
    this.showToast("That sound didn't play here, so yours is back as it was");
  }
  // Other captions for this viewer: just the captions are asked for, and the video plays on.
  // Choosing some turns captions on.
  // `retry`: Subtitles' Try loading the captions again, which isn't a choice: the captions come,
  // but this viewer's choice (or none) stays as it was.
  // `carried`: a choice carried to a screen made again, which leaves CC as the viewer has it.
  setYouTubeCaptions(trackId, retry, carried) {
    if (this.blocked) return;
    // A newer choice: one carried from a screen made again is no longer wanted.
    if (!retry && this.ytCapsCarry) this.ytCapsCarry = null;
    const tracks = this.youtubeTracks();
    // '' on YouTube's own player: back to its default, the English translation.
    const toDefault = trackId === '' && !!(tracks && tracks.embed && tracks.translated);
    if (!tracks || (!toDefault && !tracks.captionTracks.some(t => t.id === trackId))) return;
    if (tracks.embed) {
      // YouTube's own player, in the screen's browser: the page switches its captions.
      const videoId = this.embedCaptions.videoId;
      this.embedCapsIntent = null; // a newer choice
      this.chooseYouTubeTrack(videoId, 'caps', trackId);
      if (this.captions === false) this.setCaptions(true);
      const prev = this.embedCapsAsked;
      const next = this.embedCapsAsked = { videoId, id: trackId, n: 1 }; // the page's answer shows what it took
      Promise.resolve(this.sendBrowserMessage({ path: Commands.CAPTION_TRACK, data: { videoId, id: trackId } }, true))
        .catch(() => { if (this.embedCapsAsked === next) this.embedCapsAsked = prev; }); // not sent: not an attempt
      console.log(`[Core] ${videoId}: this viewer's captions are now ${trackId} (YouTube's own player).`);
      return;
    }
    const s = this.nativeScreen;
    const id = s.youtubeId;
    if (this.captions === false && !carried) this.setCaptions(true);
    // The same track again is nothing to do once its captions have come (or are on their way);
    // if they didn't come, it asks for them again.
    if (tracks.caption === trackId && (s.capsReady !== false || s.capsPending)) {
      // Already here: a choice all the same (over an older one kept), but not a retry. On its way
      // (a retry, say): marked as chosen, so its answer keeps it.
      if (!retry && !s.capsPending) this.chooseYouTubeTrack(id, 'caps', trackId);
      else if (!retry) s.capsPendingTrack = trackId;
      return;
    }
    if (!this.ytResolver) return;
    // Kept as this viewer's choice (which a rebuilt screen asks for) only once these have come.
    // The captions on screen now (not one asked for that hasn't come): restored if these fail.
    if (s.capsShown === undefined) s.capsShown = tracks.caption;
    const before = s.capsShown;
    tracks.caption = trackId; // shown as chosen while they come
    // The first lookup's late captions (capsLate) aren't these: held aside, for if these fail.
    if (s.lookupN != null) { s.capsHeldN = s.lookupN; s.capsHeldCues = null; }
    s.lookupN = null;
    const req = s.capsReq = (s.capsReq || 0) + 1; // only the latest change is applied
    s.capsPending = true;
    s.capsPendingTrack = retry ? null : trackId; // a choice, carried to a screen made meanwhile
    this.ytResolver.captions(id, trackId).then(r => {
      if (this.nativeScreen !== s || s.destroyed || s.capsReq !== req) return;
      const chosen = s.capsPendingTrack; // set by a choice (here, or of the same track while it came), not a retry
      s.capsPending = false;
      s.capsPendingTrack = null;
      if (!r.ok) {
        tracks.caption = before;
        // Back to the first lookup's captions: any that came meanwhile, and any still to come.
        if (s.capsHeldN != null) {
          s.lookupN = s.capsHeldN;
          if (s.capsHeldCues) {
            s.cues = s.capsHeldCues;
            s.capsReady = true;
            // A carried choice of the track these are: kept now they're shown (as in youtube-native.js lateCaptions).
            const carry = this.ytCapsCarry;
            if (carry && carry.id === id && carry.trackId === before) { this.ytCapsCarry = null; this.chooseYouTubeTrack(id, 'caps', before); }
          }
        }
        s.capsHeldN = s.capsHeldCues = null;
        this.showToast("Those captions didn't load");
        if (this.playlistPanel) this.playlistPanel.renderSoon();
        return;
      }
      s.cues = r.cues;
      s.capsReady = true;
      if (chosen) this.chooseYouTubeTrack(id, 'caps', chosen);
      // A carried choice of this track (a retry brought it, say): kept now, and no longer to ask for.
      const carry = this.ytCapsCarry;
      if (carry && carry.id === id && carry.trackId === trackId) {
        this.ytCapsCarry = null;
        if (!chosen) this.chooseYouTubeTrack(id, 'caps', trackId);
      }
      s.capsHeldN = s.capsHeldCues = null;
      tracks.caption = r.caption || trackId;
      s.capsShown = tracks.caption;
      console.log(`[Core] ${id}: this viewer's captions are now ${trackId} (${r.cues.length} lines).`);
      if (this.playlistPanel) this.playlistPanel.renderSoon();
    });
  }
  // The room moved on to another video: links the world's player failed only in passing may try it
  // again when they next come up, with YouTube asked afresh. Until then they stay in the browser.
  forgetNativeFailures() {
    for (const [link, why] of [...(this.browserFiles || [])]) {
      if (!NATIVE_PASSING_FAILURES.includes(why)) continue;
      this.browserFiles.delete(link);
      const ytId = window.MediaSources ? MediaSources.youtubeId(link) : null;
      if (ytId && this.ytResolver && typeof this.ytResolver.forget === 'function') this.ytResolver.forget(ytId);
    }
  }
  // The world's video player gets another go at `link` (Reload Screen, or YouTube refusing it to
  // embedded players): a link that went to the browser only because the world's player was slow or
  // failed in passing is let back, and YouTube is asked afresh, as a kept lookup's addresses may
  // be what stopped it. YouTube on the world's player is on again for the visit (failing once more
  // turns it off again). One the world's player can't play (a Short, a live stream,
  // a format) stays in the browser.
  nativeAnotherGo(link) {
    if (this.browserFiles && NATIVE_PASSING_FAILURES.includes(this.browserFiles.get(link))) this.browserFiles.delete(link);
    if (this.youtubeNativeOff) { this.youtubeNativeOff = false; this.youtubeRefusals = 1; this.youtubeHardFailures = Math.min(this.youtubeHardFailures || 0, 1); }
    const ytId = link && window.MediaSources ? MediaSources.youtubeId(link) : null;
    if (ytId && this.ytResolver && typeof this.ytResolver.forget === 'function') this.ytResolver.forget(ytId);
    // A YouTube lookup page that never started gets another go (it's made again when wanted).
    if (this.ytResolver && this.ytResolver.failed && !this.ytResolver.isReady) {
      this.ytResolver.destroy();
      this.ytResolver = null;
    }
  }
  // The browser page says YouTube refuses `link` to embedded players (`embed`, error 101, 150 or
  // 153), which the world's video player isn't: that gets it back, once per link, as the browser
  // can't play it at all. A video that only got stuck in the browser stays there until the next
  // video or Reload Screen. One that's
  // `unavailable` (101 or 150) and that the world's player doesn't take back is reported to the
  // room (VIDEO_UNAVAILABLE, which offers the host another version), as the page would without a world.
  // YouTube didn't start on the space-page screen, which can't be clicked (Commands.NEEDS_CLICK):
  // it gets a screen that can be for the rest of the visit.
  youtubeGetsClickableScreen() {
    this.youtubeNeedsClick = true;
    console.log('[Core] YouTube didn\'t start on the space-page screen, which can\'t be clicked, so YouTube gets a screen that can for the rest of the visit.');
    this.notice("YouTube didn't start. If it asks you to confirm you're not a bot, you can click the screen now.");
    this.updateScreen();
  }
  browserYouTubeStuck(link, { embed = false, unavailable = false, title = '' } = {}) {
    if (!link || !(window.MediaSources && MediaSources.youtubeId(link))) return;
    const report = () => {
      if (!unavailable) return;
      // On the screen too: the screen's page leaves it to this, as the world's player may take it back.
      // The world's player met YouTube's bot check for it: that's the reason to give, not the region.
      const bot = isYouTubeBotCheck(this.browserFiles && this.browserFiles.get(link));
      const text = bot ? `${YOUTUBE_BOT_NOTICE} ${YOUTUBE_BOT_HELP}` : `Video unavailable in your region: ${title || link}`;
      if (bot) this.notice(text, NOTICE_MS * 2);
      else this.showToast(text);
      if (this.browser) Promise.resolve(this.sendBrowserMessage({ path: Commands.SCREEN_NOTICE, data: { text } }, true)).catch(() => {});
      (this.unsentUnavailable = this.unsentUnavailable || new Set()).add(link);
      this.sendUnavailable();
    };
    // The screen moved on before this came: nothing to take back, but it's still unavailable here
    // (the server ignores it if it's left the playlist). One the world's player already plays isn't.
    if (link !== this.screenLink()) return report();
    if (this.nativeScreen) return;
    this.nativeRetried = this.nativeRetried || new Set();
    if (this.nativeRetried.has(link)) return report();
    const why = this.browserFiles && this.browserFiles.get(link);
    // YouTube refusing it to embedded players leaves the world's player as its only way to play,
    // so that gets one more go whatever stopped it there (YouTube's bot check, say), except a
    // live stream or a Short, which it never takes.
    const anotherGo = embed && why !== 'live' && why !== 'shorts';
    if (!anotherGo) return report();
    const before = { off: this.youtubeNativeOff, refusals: this.youtubeRefusals, hard: this.youtubeHardFailures };
    this.nativeAnotherGo(link);
    if (this.browserFiles) this.browserFiles.delete(link);
    // Counted only when the world's player can take it: one that still can't (YouTube on it is off
    // in this snippet, say) doesn't use up the video's one go, and the visit's fallback stays as it was.
    if (!this.wantsNativeScreen(link)) {
      this.youtubeNativeOff = before.off;
      this.youtubeRefusals = before.refusals;
      this.youtubeHardFailures = before.hard;
      if (why !== undefined) (this.browserFiles = this.browserFiles || new Map()).set(link, why);
      return report();
    }
    this.nativeRetried.add(link);
    console.log(`[Core] YouTube's own player isn't allowed to play ${link} in the browser, so the world's video player tries it again.`);
    this.notice("YouTube doesn't allow this video in the browser, so the world's video player tries it again.");
    this.updateScreen();
  }
  // Tells the room about videos YouTube won't play here (VIDEO_UNAVAILABLE, the host's offer of
  // another version). Only once this connection is in the room (its initial-sync has come): the
  // server joins it while loading the room, and drops a report that comes before it's loaded. One
  // that can't go now waits for that, after a reconnect too.
  sendUnavailable() {
    if (!this.roomJoined) return;
    for (const link of [...(this.unsentUnavailable || [])]) {
      if (!this.sendMessage({ path: Commands.VIDEO_UNAVAILABLE, data: { link } })) return;
      this.unsentUnavailable.delete(link);
    }
  }
  removeBrowser() {
    const browser = this.browser;
    if (!browser) return;
    // A screen still being built destroys itself when it sees this.
    browser.removed = true;
    clearTimeout(browser.textureTimer);
    (browser.repointTimers || []).forEach(clearTimeout);
    this.destroyObject(browser.go);
    // The space-page screen's page goes too, so it doesn't play on behind the world's video
    // player. The space page itself stays claimed and sized for the next screen.
    if (browser.iframe) {
      try { browser.iframe.src = 'about:blank'; } catch (e) {}
      browser.iframe.remove();
      browser.iframe = null;
    }
    this.browser = null;
    this.embedCaptions = null; // its caption languages (this viewer's choices are kept)
    this.embedCapsAsked = null; // the next page is asked for their choice afresh (twice at most)
    // Messages still waiting for the old page will never be answered.
    this.browserAcks = {};
  }
  // The screen: a BS Browser showing the player page. It's built in the background; actions sent
  // before it's ready wait in `queue`.
  // In Altspace, when this player has the space page (claimSpaceSurface), the page is an iframe
  // on it instead, and the screen draws the space page's texture.
  createBrowser(url, surface = this.spaceSurface) {
    const browser = this.browser = { url, go: null, component: null, queue: [], removed: false, surface: surface || null };
    browser.resume = this.defaultResumeUrl || null; // the default video's start it was built with (see browserUrl)
    this.defaultResumeUrl = null;
    // A preview handed over from the world's player goes on from where it was: kept for a page
    // built in its place until one is up (see onBrowserMessage), as the default video's is.
    browser.previewResume = (this.previewVideo && this.previewResume) || null;
    const build = browser.surface ? this.buildSpaceScreen(browser) : this.buildBrowser(browser);
    browser.ready = build.catch(e => {
      console.error('[Core] Could not create the browser screen:', e);
      this.showToast("Couldn't create the screen.", 6000);
    });
  }
  async buildBrowser(browser) {
    const p = this.params;
    const t = this.screenTransform();
    const go = browser.go = await this.makeObject('FireVPlayer_Screen', { position: t.position, rotation: t.rotation, scale: this.browserScale(), layer: LAYER_UI });
    if (browser.removed) { this.destroyObject(go); return; }
    go.On('browser-message', e => {
      this.browserTextureReady(browser, 'the page answered');
      this.onBrowserMessage(e);
    });
    const url = browser.url;
    const [w, h] = browser.size = this.screenPageSize();
    // pixelsPerUnit only matters to clients from before the SDK, which honour it.
    const ppu = SCREEN_PIXELS_PER_M;
    const component = await this.addComponent(go, this.bsComponent('Browser',
      { url, pageWidth: w, pageHeight: h, mipMaps: p['mip-maps'], pixelsPerUnit: ppu },
      'BanterBrowser', [url, p['mip-maps'], ppu, w, h, null]));
    if (browser.removed) { this.destroyObject(go); return; }
    browser.component = component;
    // Second screens show the loading picture until the page answers (see secondScreenTexture).
    browser.textureTimer = setTimeout(() => this.browserTextureReady(browser, `after ${BROWSER_TEXTURE_WAIT_MS / 1000}s`), BROWSER_TEXTURE_WAIT_MS);
    // Clicks on the page, except for a blacklisted person (see setBlocked).
    this.setScreenInteraction(!this.blocked);
    // The sound plays from the screen at the same volume everywhere (the SDK's Flat fade); the
    // `spatial` setting does its own fade. On PC it's heard from the screen's direction unless
    // the `audio` setting says otherwise (see applyAudio); on Quest the page plays its own sound,
    // which isn't placed.
    if ('rolloffMode' in component || this.modernSdk()) component.rolloffMode = 0;
    this.applyAudio(true);
    // A size picked meanwhile in the panel.
    if (this.screenPageSize()[0] !== w) this.applyScreenResolution();
    // The address may have changed while the screen was being made.
    if (browser.url !== url) component.url = browser.url;
    browser.queue.splice(0).forEach(json => component.RunActions(json));
    this.syncSecondScreens();
    if (p.geometry && p.geometry !== "false") await this.addScreenShape(go);
  }
  // The optional `geometry` setting: a white shape at the screen, in A-Frame's geometry syntax
  // ("primitive: box; width: 1.1; height: 0.6; depth: 0.05").
  async addScreenShape(parent) {
    const g = {};
    String(this.params.geometry).split(';').forEach(part => {
      const i = part.indexOf(':');
      if (i > 0) g[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    });
    const n = (key, def) => Number.isFinite(parseFloat(g[key])) ? parseFloat(g[key]) : def;
    const shapes = {
      box: ['Box', { width: n('width', 1), height: n('height', 1), depth: n('depth', 1) }],
      plane: ['Plane', { width: n('width', 1), height: n('height', 1) }],
      sphere: ['Sphere', { radius: n('radius', 1) }],
      cylinder: ['Cylinder', { radiusTop: n('radius', 1), radiusBottom: n('radius', 1), height: n('height', 1) }]
    };
    const shape = shapes[String(g.primitive || 'box').toLowerCase()];
    if (!shape || !this.modernSdk() || typeof BS[shape[0]] !== 'function') {
      console.warn(`[Core] Can't make the geometry "${this.params.geometry}" in this client.`);
      return;
    }
    const go = await this.makeObject('FireVPlayer_ScreenShape', { parent });
    await this.addComponent(go, new BS[shape[0]](shape[1]));
    await this.addComponent(go, new BS.Material({ shaderName: 'Unlit/Diffuse', color: this.white() }));
  }
  // Runs BS Browser actions on the screen. False when there is no browser screen.
  runBrowserActions(actions) {
    const browser = this.browser;
    if (!browser) return false;
    if (browser.surface) {
      // The iframe's page takes the same messages by postMessage. It can't be clicked.
      actions.forEach(a => {
        if (a.actionType === 'postmessage') this.postToSpaceScreen(browser, a.strParam1);
        else console.log(`[Core] The space-page screen can't do the browser action "${a.actionType}".`);
      });
      return true;
    }
    const json = JSON.stringify({ actions });
    if (browser.component) browser.component.RunActions(json);
    else browser.queue.push(json);
    return true;
  }
  // Loads an address on the screen. Setting the same address again reloads the page.
  setBrowserUrl(url) {
    const browser = this.browser;
    if (!browser) return;
    // A new page in the same browser: answers meant for the page before don't go to it (see answerTubiStream).
    browser.navigation = (browser.navigation || 0) + 1;
    // Its caption languages too: the new page reports its own, and is asked for this viewer's
    // choice afresh (the choice is kept).
    this.embedCaptions = null;
    this.embedCapsAsked = null;
    browser.url = url;
    if (browser.iframe) {
      browser.loaded = false;
      browser.iframe.src = this.spaceScreenUrl(url);
    }
    if (browser.component) browser.component.url = url;
  }
  // The preview playing, if any, for a page that has just come up, from where the world's player
  // left it (previewResume).
  sendPreviewToPage() {
    const video = this.previewVideo, r = this.previewResume;
    if (!video || this.nativeScreen) return;
    const data = r && r.link === video.link && r.start > 0 ? Object.assign({}, video, { start: r.start }) : video;
    Promise.resolve(this.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data })).catch(() => {});
  }
  // Messages from the screen's page (window.O.sendMessage), such as the answer to a volume change.
  onBrowserMessage(e) {
    let msg = e && e.detail;
    if (typeof msg === 'string') {
      try { msg = JSON.parse(msg); } catch { return; }
    }
    // The page built with the default video's start (browserUrl) is up: it has it now.
    const b = this.browser;
    if (b && b.resume && this.defaultResume === b.resume) this.defaultResume = null;
    // Ready for messages (once per page load), so it's given the preview now, from where the
    // world's player left it: one sent while it was loading would be lost. Its other messages
    // (a log line, say) can come before then, so they don't use up the resume point.
    if (b && msg && msg.path === Commands.SCREEN_PAGE_READY) {
      // A volume scale set while the page was loading was lost too (its address has the older volume).
      if (Core.volumeShare().used && !this.blocked && !this.nativeScreen) {
        Promise.resolve(this.sendVolume('world')).catch(() => {});
      }
      this.sendPreviewToPage();
      if (b.previewResume && this.previewResume === b.previewResume) this.previewResume = null;
    }
    if (msg && typeof msg === 'object') this.recieveBrowserMessage(msg);
  }
  // `fx`/`fy` place the click as a fraction of the page (0.5 = the middle), as the page doesn't know
  // its size in the browser's pixels; `x`/`y` are page pixels.
  clickBrowser(x, y, fx, fy) {
    const browser = this.browser;
    if (!browser) return; // the world's video player is up instead
    const [w, h] = browser.size || this.screenPageSize();
    if (Number.isFinite(fx) && Number.isFinite(fy)) { x = Math.round(w * fx); y = Math.round(h * fy); }
    this.runBrowserActions([{actionType: "click2d", numParam1: x, numParam2: y}]);
  }

  // ---------------------------------------------------------------- space-page screen (Altspace)
  //
  // The Altspace client renders the space page (the page this script runs in) in a browser of its
  // own that nobody sees, and lets a material draw it through the SPACE_BROWSER_TEXTURE asset. So
  // the player page can run in an iframe laid over the whole space page, and the screen is a plane
  // with that texture: no second browser is opened. There is one space page, so one player per
  // space can have it (window.__vpSurfaceOwner, shared with other players that do the same); any
  // other gets the BS Browser screen. Used only where the client can size the space page and the
  // size shows up as this window's size, unless the `space-screen` setting turns it off.

  spaceScreenSetting() {
    const v = String(this.params['space-screen'] || 'auto').trim().toLowerCase();
    if (v === 'false' || v === 'off' || v === 'no') return 'off';
    return 'auto';
  }
  spacePageIs(w, h) {
    return Math.abs(window.innerWidth - w) <= 2 && Math.abs(window.innerHeight - h) <= 2;
  }
  // Asks the client to make the space page w x h. False when it has no way to.
  requestSpacePageSize(w, h) {
    const scene = this.banterScene();
    if (!scene) return false;
    try {
      if (typeof scene.SetWorldBrowserSize === 'function') { scene.SetWorldBrowserSize(w, h); return true; }
      // Clients without the named call still carry the wire command: SetProp sends it as it is.
      if (typeof scene.SetProp === 'function') { scene.SetProp(SET_WORLD_BROWSER_SIZE, { w: String(w), h: String(h) }); return true; }
    } catch (e) {
      console.warn('[Core] Could not size the space page:', e);
    }
    return false;
  }
  // Sizes the space page, true once this window really is that size.
  setSpacePageSize(w, h) {
    const surface = this.spaceSurface;
    if (!this.requestSpacePageSize(w, h)) return Promise.resolve(false);
    if (surface) { surface.sized = true; surface.size = [w, h]; }
    return new Promise(resolve => {
      if (this.spacePageIs(w, h)) { resolve(true); return; }
      let timer = null;
      const done = ok => {
        window.removeEventListener('resize', onResize);
        clearTimeout(timer);
        if (!ok) console.warn(`[Core] The space page never became ${w} x ${h} (it's ${window.innerWidth} x ${window.innerHeight}).`);
        resolve(ok);
      };
      const onResize = () => { if (this.spacePageIs(w, h)) done(true); };
      timer = setTimeout(() => done(this.spacePageIs(w, h)), SPACE_SIZE_CONFIRM_MS);
      window.addEventListener('resize', onResize);
    });
  }
  // Takes the space page for the screen, or leaves this.spaceSurface null when it can't be used.
  async claimSpaceSurface() {
    if (this.spaceScreenSetting() === 'off') {
      console.log('[Core] space-screen is off: using a browser for the screen.');
      return null;
    }
    const scene = this.banterScene();
    const named = !!scene && typeof scene.SetWorldBrowserSize === 'function';
    if (!scene || !this.modernSdk() || typeof BS.Plane !== 'function' || typeof BS.Material !== 'function'
      || (!named && typeof scene.SetProp !== 'function')) {
      return null; // not a client that can share its space page (Banter)
    }
    if (window.__vpSurfaceOwner) {
      console.log(`[Core] Another player (${this.roomForLog(window.__vpSurfaceOwner)}) has the space page, so this one uses a browser for its screen.`);
      return null;
    }
    const owner = window.__vpSurfaceOwner = `fire-v-player:${this.params.instance}`;
    const surface = this.spaceSurface = {
      owner, sized: false, size: null, named, layer: null, onMessage: null,
      original: [window.innerWidth, window.innerHeight]
    };
    const [w, h] = this.screenPageSize();
    let ok = true;
    // SetProp sends the command whether or not the client knows it, so a page that already has
    // the size proves nothing: move it off that size first and see it come back.
    if (!named && this.spacePageIs(w, h)) ok = await this.setSpacePageSize(w, h - 16);
    if (ok && this.spaceSurface === surface) ok = await this.setSpacePageSize(w, h);
    if (this.destroyed || this.spaceSurface !== surface) {
      if (this.spaceSurface === surface) this.releaseSpaceSurface();
      return null;
    }
    if (!ok) {
      console.log('[Core] This client did not size the space page, so the screen is a browser.');
      this.releaseSpaceSurface();
      return null;
    }
    // Over everything the space page shows: the whole page is the screen.
    const layer = surface.layer = document.createElement('div');
    layer.setAttribute('data-fire-v-player-screen', owner);
    Object.assign(layer.style, {
      position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', margin: '0', padding: '0',
      overflow: 'hidden', background: '#000', zIndex: '2147483647'
    });
    (document.body || document.documentElement).appendChild(layer);
    surface.onMessage = e => this.onSpaceScreenMessage(e);
    window.addEventListener('message', surface.onMessage);
    console.log(`[Core] The screen is the space page (${w} x ${h}).`);
    return surface;
  }
  // Gives the space page back: no layer, its own size, and no owner.
  releaseSpaceSurface() {
    const surface = this.spaceSurface;
    if (!surface) return;
    this.spaceSurface = null;
    if (surface.onMessage) window.removeEventListener('message', surface.onMessage);
    if (surface.layer) surface.layer.remove();
    if (surface.sized) {
      const scene = this.banterScene();
      try {
        // An empty request puts the space page back to the client's own size.
        if (scene && typeof scene.SetProp === 'function') scene.SetProp(SET_WORLD_BROWSER_SIZE, {});
        else if (scene && typeof scene.SetWorldBrowserSize === 'function') scene.SetWorldBrowserSize(surface.original[0], surface.original[1]);
      } catch (e) {
        console.warn('[Core] Could not put the space page back to its size:', e);
      }
    }
    if (window.__vpSurfaceOwner === surface.owner) delete window.__vpSurfaceOwner;
  }
  // Logs anything that could make the space screen's page count as hidden to an embed that checks
  // (Twitch won't autoplay then): what is drawn on top at the centre, and see-through or
  // transformed elements above the iframe.
  logSpaceScreenCover(iframe) {
    try {
      const describe = el => el === iframe ? 'the player' : `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}`;
      const top = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2).slice(0, 3).map(describe);
      const odd = [];
      for (let el = iframe; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (Number(s.opacity) < 1 || s.transform !== 'none' || s.filter !== 'none' || s.visibility !== 'visible') {
          odd.push(`${describe(el)} (opacity ${s.opacity}, transform ${s.transform}, filter ${s.filter}, visibility ${s.visibility})`);
        }
      }
      console.log(`[Core] Space screen: on top at the centre ${top.join(' > ')}; page ${document.visibilityState}; ${odd.length ? 'styled above it: ' + odd.join(', ') : 'nothing see-through or transformed above it'}.`);
    } catch (e) {
      console.log('[Core] Could not check the space screen:', e);
    }
  }
  // The player page's origin, the only one the iframe's messages are taken from or sent to.
  playerPageOrigin() {
    try { return new URL(this.initialUrl, location.href).origin; } catch (e) { return ''; }
  }
  // The player page's address in the iframe: it's told to talk to this page by postMessage.
  spaceScreenUrl(url) {
    let origin = '';
    try { origin = new URL(url, location.href).origin; } catch (e) {}
    if (!origin || origin !== this.playerPageOrigin()) return url; // some other page (SET_BROWSER_URL)
    return `${url}${url.includes('?') ? '&' : '?'}embed=space&po=${encodeURIComponent(location.origin)}`;
  }
  async buildSpaceScreen(browser) {
    const surface = browser.surface;
    const p = this.params;
    browser.origin = this.playerPageOrigin();
    const iframe = browser.iframe = document.createElement('iframe');
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    // The client passes the pointer to the space page wherever it is, so the player page would
    // always have a mouse over it, and YouTube would keep its title, share button and play
    // button up. The screen can't be clicked anyway, so the page gets no pointer at all.
    Object.assign(iframe.style, { width: '100%', height: '100%', border: '0', display: 'block', pointerEvents: 'none' });
    // Messages sent before the page has loaded wait for it.
    iframe.addEventListener('load', () => {
      if (browser.removed || browser.iframe !== iframe) return;
      browser.loaded = true;
      browser.queue.splice(0).forEach(data => this.postToSpaceScreen(browser, data));
      setTimeout(() => this.logSpaceScreenCover(iframe), 3000);
    });
    iframe.src = this.spaceScreenUrl(browser.url);
    surface.layer.appendChild(iframe);
    // A size picked while the world's video player had the screen.
    const [w, h] = this.screenPageSize();
    browser.size = surface.size || [w, h];
    if (browser.size[0] !== w || browser.size[1] !== h) this.applyScreenResolution();
    const t = this.screenTransform();
    const [sx, sy, sz] = this.vec3(p.scale, [1, 1, 1]);
    const go = browser.go = await this.makeObject('FireVPlayer_SpaceScreen', {
      position: t.position, rotation: t.rotation, scale: new BS.Vector3(SURFACE_FLIP_X * sx, SURFACE_FLIP_Y * sy, sz)
    });
    if (browser.removed) { this.destroyObject(go); return; }
    // The same size as the browser screen: SCREEN_WIDTH_M wide, 16:9, before the snippet's scale.
    await this.addComponent(go, new BS.Plane({ width: SCREEN_WIDTH_M, height: SCREEN_WIDTH_M * 9 / 16 }));
    await this.addComponent(go, new BS.Material({ shaderName: 'Unlit/Texture', texture: SPACE_BROWSER_TEXTURE, color: this.white() }));
    if (browser.removed) return;
    this.syncSecondScreens();
    if (p.geometry && p.geometry !== "false") await this.addScreenShape(go);
  }
  // Sends one message (a JSON string) to the iframe's page, pinned to the player page's origin.
  postToSpaceScreen(browser, data) {
    if (browser.removed) return;
    const target = browser.iframe && browser.iframe.contentWindow;
    if (!browser.loaded || !target) { browser.queue.push(data); return; }
    try { target.postMessage(data, browser.origin); } catch (e) { console.warn('[Core] Could not message the screen:', e); }
  }
  // Messages from the iframe's page, as the BS Browser's browser-message events.
  onSpaceScreenMessage(e) {
    const browser = this.browser;
    if (!browser || !browser.iframe || e.source !== browser.iframe.contentWindow) return;
    if (e.origin !== browser.origin || typeof e.data !== 'string') return;
    this.onBrowserMessage({ detail: e.data });
  }

  // ---------------------------------------------------------------- second screens
  //
  // A world can show the screen on more surfaces: any object in its Unity scene with a BS Material
  // whose Texture is "Fire-V-Player" (the Unity menu Fire-V-Player > Second Screen makes one).
  // Their material follows whichever texture the screen draws: the space
  // page's, the BS Browser's (whose reference is only known once it exists), or the world's video
  // player's while it plays a file, from its first frame. While that screen has words over the
  // file (loading, waiting for everyone, a karaoke countdown), they show the same words as
  // pictures; on a client whose video player shares no texture, they go black after that. (The Unity video kit's walls and screens take the
  // picture from a second screen.)

  // The texture reference the screen draws now, or null when there isn't one to share.
  secondScreenTexture() {
    // A file on the world's video player: the SDK shares its picture under this name (see
    // native-video.js's textureId), at the video's own size, so nothing is copied. While the
    // screen has words over the video (loading, waiting for everyone, a countdown), the same
    // words as a picture instead (see secondScreenPicture).
    if (this.nativeScreen) {
      if (this.destroyed) return null;
      const picture = this.nativeScreen.secondScreenPicture();
      return picture ? this.assetUrl(picture) : this.nativeScreen.textureId();
    }
    const browser = this.browser;
    if (this.destroyed || !browser || browser.removed) return null;
    if (browser.surface) return browser.go ? SPACE_BROWSER_TEXTURE : null;
    const id = browser.component && browser.component.unityId;
    // Only once the browser has started: before then Unity has no texture by that name, and a
    // second screen pointed at it stays white (see browserTextureReady).
    return id != null && id !== '' && browser.textureReady ? `asset_browser_${id}` : null;
  }
  // The BS Browser screen's page is up (it sent a message), or it has had BROWSER_TEXTURE_WAIT_MS:
  // second screens can show its texture now. They're pointed at it again a few times after, as
  // Unity only looks a texture up when it's set, and one set too early left them white until
  // the viewer rejoined.
  browserTextureReady(browser, why) {
    if (!browser || browser.textureReady || browser.removed || browser !== this.browser || this.destroyed) return;
    browser.textureReady = true;
    clearTimeout(browser.textureTimer);
    if (this.secondScreenCount) console.log(`[Core] Second screens show the browser screen (${why}).`);
    this.syncSecondScreens();
    browser.repointTimers = BROWSER_TEXTURE_REPOINT_MS.map(ms => setTimeout(() => this.repointSecondScreens(browser), ms));
  }
  // Sets the second screens' texture again, by way of the loading picture so the change can't be
  // taken for no change, to have Unity look it up afresh.
  repointSecondScreens(browser) {
    if (browser.removed || browser !== this.browser || this.destroyed || this.nativeScreen || !this.secondScreens) return;
    const texture = this.secondScreenTexture();
    if (!texture) return;
    this.secondScreens.forEach(material => {
      if (material.__fvpShowing !== texture) return;
      try {
        material.texture = this.secondScreenLoadingUrl();
        material.texture = texture;
      } catch (e) {
        delete material.__fvpShowing; // written again on the next scan (syncSecondScreens)
        console.warn('[Core] Could not update a second screen:', e);
      }
    });
  }
  // The picture second screens show while the player loads.
  secondScreenLoadingUrl() {
    return this.assetUrl('SecondScreenLoading.png');
  }
  // The BS Materials of the scene's second screens. The page knows every object with a BS
  // component, so these are among scene.objects.
  findSecondScreens() {
    const scene = this.banterScene();
    if (!scene || !scene.objects || !this.modernSdk() || !BS.CT || BS.CT.Material == null) return [];
    // Once the player has set a screen's texture it no longer reads "Fire-V-Player", so screens
    // already found are remembered.
    const known = this.secondScreens || (this.secondScreens = new Set());
    const unasked = [];
    Object.values(scene.objects).forEach(go => {
      let material = null;
      try { material = go && go.GetComponent(BS.CT.Material); } catch (e) {}
      if (!material) return;
      // Its Texture says "Fire-V-Player", or its object's name starts with it. The name is the
      // dependable one: some clients load the world's BS Materials with an empty Texture.
      if (String(material.texture || '').trim().toLowerCase() === SECOND_SCREEN_TEXTURE ||
          String(go.name || '').trim().toLowerCase().startsWith(SECOND_SCREEN_TEXTURE)) known.add(material);
      else if (!known.has(material) && !material.__fvpAsked && material.unityId) unasked.push(material);
    });
    this.askMaterialTextures(scene, unasked);
    return Array.from(known);
  }
  // A material from the Unity scene can reach the page without its values (it reads ""), so each
  // one's Texture is asked of Unity once; the answer updates the material, then the screens sync.
  askMaterialTextures(scene, materials) {
    if (!materials.length || typeof BS.ComponentQuery !== 'function' || !BS.PN || BS.PN.texture == null ||
        typeof scene.QueryComponents !== 'function') return;
    // Optional: a client whose query throws just goes without, and never breaks the screen build.
    let asked;
    try {
      const query = new BS.ComponentQuery();
      materials.forEach(material => { material.__fvpAsked = true; query.Add(material, [BS.PN.texture]); });
      asked = scene.QueryComponents(query);
    } catch (e) {
      console.warn('[Core] Could not ask for the scene\'s material textures:', e);
      materials.forEach(material => { delete material.__fvpAsked; }); // a later scan asks again
      return;
    }
    Promise.resolve(asked)
      .then(() => {
        if (this.destroyed) return;
        this.syncSecondScreens();
        if (!this.secondScreenCount && !this.secondScreenAskLogged) {
          this.secondScreenAskLogged = true;
          console.log(`[Core] Still no second screen after asking Unity for ${materials.length} material(s). ${this.secondScreenSummary()}`);
        }
      })
      .catch(e => console.warn('[Core] Could not read the scene\'s material textures:', e));
  }
  // What the page can see of the scene's materials, for the log: says why no second screen was found.
  secondScreenSummary() {
    try {
      const scene = this.banterScene();
      if (!this.modernSdk() || !BS.CT || BS.CT.Material == null) return '(this client has no BS.CT.Material)';
      const objects = Object.values((scene && scene.objects) || {});
      let count = 0;
      const textured = [];
      objects.forEach(go => {
        const material = go && go.GetComponent && go.GetComponent(BS.CT.Material);
        if (!material) return;
        count++;
        // Only the ones with a texture or a name that looks like a screen: there can be hundreds.
        const texture = String(material.texture || '');
        if (texture || /screen|fire-v/i.test(go.name || '')) textured.push(`${go.name || '?'}: "${texture}"`);
      });
      return `(${objects.length} objects, ${count} BS Materials; with a texture or "screen" in the name: ${textured.slice(0, 20).join(', ') || 'none'})`;
    } catch (e) {
      return `(could not list materials: ${e && e.message})`;
    }
  }
  // Points every second screen at the screen's texture (or black). Safe to call often: a screen
  // already showing the right thing isn't touched.
  syncSecondScreens() {
    if (!this.inWorld()) return;
    const screens = this.findSecondScreens();
    if (screens.length !== this.secondScreenCount) {
      this.secondScreenCount = screens.length;
      console.log(`[Core] ${screens.length} second screen(s) in the scene. ${this.secondScreenSummary()}`);
    }
    let texture = this.secondScreenTexture();
    // Until the screen has a texture to share, a picture saying the player is loading (instead of
    // the white Unity draws for the "Fire-V-Player" marker). A file on the world's video player
    // gives its own pictures while loading (secondScreenTexture), so it's black only when one
    // has no frame to share once its words have gone.
    if (!texture && !this.nativeScreen && !this.destroyed) texture = this.secondScreenLoadingUrl();
    screens.forEach(material => {
      if (material.__fvpShowing === texture) return;
      // Marked only once written, so one that failed is tried again on the next scan.
      try {
        material.texture = texture || '';
        material.color = texture ? this.white() : new BS.Vector4(0, 0, 0, 1);
        material.__fvpShowing = texture;
      } catch (e) {
        delete material.__fvpShowing;
        console.warn('[Core] Could not update a second screen:', e);
      }
    });
  }

  // Gives the second screens back their "Fire-V-Player" marker, black, so a player started later
  // on this page can find them again.
  releaseSecondScreens() {
    if (!this.secondScreens) return;
    this.secondScreens.forEach(material => {
      delete material.__fvpShowing;
      try {
        material.texture = SECOND_SCREEN_TEXTURE;
        material.color = new BS.Vector4(0, 0, 0, 1);
      } catch (e) {
        console.warn('[Core] Could not release a second screen:', e);
      }
    });
    this.secondScreens.clear();
  }

  // ---------------------------------------------------------------- screen resolution
  // `resolution` is the page's width in pixels (16:9). Each viewer can pick another in the panel,
  // remembered on their device, as their screen is their own browser.
  clampResolution(value) {
    const w = Math.round(Number(value));
    if (!Number.isFinite(w) || w <= 0) return null;
    return Math.max(SCREEN_MIN_RESOLUTION, Math.min(SCREEN_MAX_RESOLUTION, w));
  }
  defaultResolution() { return this.clampResolution(this.params.resolution) || 1600; }
  // A standalone headset (Quest, Pico) or phone. The app's browser on a Quest gives a Windows
  // user agent, so the platform is looked at too: "Linux aarch64" there, with Android as the
  // user agent data's platform.
  isStandaloneDevice() {
    try {
      const data = navigator.userAgentData;
      return /Android|Quest|OculusBrowser|Pico|Mobile/i.test(navigator.userAgent || '')
        || /Android|aarch64|arm/i.test(navigator.platform || '')
        || !!(data && /Android/i.test(data.platform || ''));
    } catch (e) { return false; }
  }
  // A standalone headset (Quest, Pico), not a phone. The Quest app's browser gives a Windows user
  // agent on an ARM Linux platform, which no phone does: a phone says Android or Mobile.
  isStandaloneHeadset() {
    try {
      const ua = navigator.userAgent || '';
      if (/Quest|OculusBrowser|Pico/i.test(ua)) return true;
      const data = navigator.userAgentData;
      return !/Android|Mobile/i.test(ua) && (/aarch64|arm/i.test(navigator.platform || '') || !!(data && /Android/i.test(data.platform || '')));
    } catch (e) { return false; }
  }
  // The highest resolution a viewer can pick for themselves on this device (the snippet's own
  // `resolution` still goes up to SCREEN_MAX_RESOLUTION for everyone).
  viewerMaxResolution() { return this.isStandaloneDevice() ? SCREEN_STANDALONE_MAX_RESOLUTION : SCREEN_MAX_RESOLUTION; }
  // The panel's choices on this device, without the snippet's own (that's the "default" step).
  screenResolutionChoices() {
    const max = this.viewerMaxResolution();
    return SCREEN_RESOLUTIONS.filter(w => w <= max && w !== this.defaultResolution());
  }
  screenResolution() { return this.viewerResolution || this.defaultResolution(); }
  screenPageSize() {
    const w = this.screenResolution();
    return [w, Math.round(w * 9 / 16)];
  }
  // The screen object's scale: the snippet's, times what keeps the page SCREEN_WIDTH_M wide.
  browserScale() {
    const k = SCREEN_WIDTH_M * SCREEN_PIXELS_PER_M / this.screenPageSize()[0];
    const [x, y, z] = this.vec3(this.params.scale, [1, 1, 1]);
    return new BS.Vector3(x * k, y * k, z);
  }
  loadResolutionPref() {
    try {
      const saved = this.clampResolution(localStorage.getItem(RESOLUTION_PREF_KEY));
      if (saved) this.viewerResolution = Math.min(saved, this.viewerMaxResolution());
    } catch (e) {}
    return this.screenResolution();
  }
  // null goes back to the snippet's resolution.
  setScreenResolution(width) {
    const picked = this.clampResolution(width);
    const w = picked && Math.min(picked, this.viewerMaxResolution());
    this.viewerResolution = w && w !== this.defaultResolution() ? w : null;
    try {
      if (this.viewerResolution) localStorage.setItem(RESOLUTION_PREF_KEY, String(this.viewerResolution));
      else localStorage.removeItem(RESOLUTION_PREF_KEY);
    } catch (e) {}
    this.applyScreenResolution();
    const [pw, ph] = this.screenPageSize();
    this.showToast(`Screen resolution ${pw} x ${ph}`);
  }
  // Resizes the page and rescales the screen, so it stays the same size in the world.
  applyScreenResolution() {
    // A YouTube video on the world's player starts again at the quality the new size wants.
    const native = this.nativeScreen;
    if (native && native.youtubeId && native.maxHeight && native.maxHeight !== this.youtubeMaxHeight()) this.rebuildNativeScreen();
    // A Bilibili page on the screen takes the new size itself (see native-video.js).
    if (native && native.bilibili) native.applyResolution();
    const browser = this.browser;
    if (browser && browser.surface) {
      // The space page is the page: it's resized, and the screen keeps its size in metres.
      const [w, h] = browser.size = this.screenPageSize();
      this.setSpacePageSize(w, h).then(ok => {
        if (ok) console.log(`[Core] Screen page is now ${w} x ${h}.`);
      });
      return;
    }
    if (!browser || !browser.component) return;
    const [w, h] = browser.size = this.screenPageSize();
    browser.component.pageWidth = w;
    browser.component.pageHeight = h;
    if (browser.go && typeof browser.go.SetLocalScale === 'function') browser.go.SetLocalScale(this.browserScale());
    console.log(`[Core] Screen page is now ${w} x ${h}.`);
  }
  // Where each button in the row under the screen goes (x, in the row's own metres). With the
  // optional Reload and Play/Pause buttons turned off it's the original row. Play/Pause comes first
  // in its group, so for everyone but the host (who alone sees it) it's just a wider gap.
  // unity/Editor/FireVPlayerSnippetPreview.cs draws the same layout.
  screenButtonLayout() {
    const playPause = this.params['play-pause-button'] !== 'false';
    const reload = this.params['reload-button'] !== 'false';
    if (!playPause && !reload) {
      return { Playlist: -0.633, SkipBack: -0.332, SkipForward: -0.081, Mute: 0.23, VolumeDown: 0.471, VolumeUp: 0.693 };
    }
    const groups = [['Playlist', reload && 'Reload'], [playPause && 'PlayPause', 'SkipBack', 'SkipForward'], ['Mute', 'VolumeDown', 'VolumeUp']]
      .map(g => g.filter(Boolean));
    const STEP = 0.24, GAP = 0.31, CENTRE = 0.03; // the original row's middle
    const layout = {};
    let x = 0;
    groups.forEach((group, i) => {
      if (i) x += GAP - STEP;
      group.forEach(name => { layout[name] = x; x += STEP; });
    });
    const shift = CENTRE - (x - STEP) / 2;
    Object.keys(layout).forEach(name => { layout[name] = Math.round((layout[name] + shift) * 1000) / 1000; });
    return layout;
  }
  // The row of buttons under the screen: Playlist (Singers), Reload, Play/Pause (host), skip
  // back/forward, mute, volume.
  async setupBrowserUi() {
    const p = this.params;
    const screenPos = this.vec3(p.position, [0, 0, 0]);
    const yScale = this.vec3(p.scale, [1, 1, 1])[1];
    const under = [screenPos[0], screenPos[1] - yScale * 0.335, screenPos[2]];
    const position = p["button-position"] === "0 0 0" && !this.positionIsSet('button-position') ? under : this.vec3(p["button-position"], under);
    const rotation = this.vec3(p["button-rotation"] === "0 0 0" ? p.rotation : p["button-rotation"], [0, 0, 0]);
    // Kept (in Unity values) to work out where the Singers button is.
    this.buttonsTransform = { position: this.toUnityPos(position), rotation: this.toUnityEuler(rotation), scale: this.toVector3(this.vec3(p["button-scale"], [1, 1, 1])) };
    this.playlistContainer = await this.makeObject('FireVPlayer_Buttons', this.buttonsTransform);
    const row = await this.fillButtonRow(this.playlistContainer);
    this.playlistButtonHolder = row.playlistHolder;
    this.playlistButtonText = row.playlistLabel;
    this.playlistLabelKaraoke = row.labelKaraoke;
    this.muteButton = row.muteButton;
    this.playPauseButton = row.playPauseButton;
    // More copies of the row (button-2-position, button-3-position, ...; see parseParams), each
    // with its own place, doing the same as the first.
    this.extraButtonRows = [];
    for (const n of this.extraButtonRowNumbers || []) {
      try {
        const rot = p[`button-${n}-rotation`];
        const container = await this.makeObject(`FireVPlayer_Buttons${n}`, {
          position: this.toUnityPos(this.vec3(p[`button-${n}-position`], under)),
          rotation: this.toUnityEuler(this.vec3(!rot || rot === "0 0 0" ? p.rotation : rot, [0, 0, 0])),
          scale: this.toVector3(this.vec3(p[`button-${n}-scale`], [1, 1, 1]))
        });
        this.extraButtonRows.push({ container, ...(await this.fillButtonRow(container, n)) });
      } catch (e) {
        console.error(`[Core] Could not create button row ${n}:`, e);
      }
    }
    // The mode may have changed while the rows were being made, after a row's label was: every
    // row's label to the mode's now (setPlaylistLabel skips a row it doesn't know yet).
    const labelled = [row, ...this.extraButtonRows].filter(r => r.playlistHolder);
    if (labelled.some(r => r.labelKaraoke !== !!this.isKaraoke)) {
      this.setPlaylistLabel(!!this.isKaraoke).catch(e => console.error('[Core] Could not change the Playlist button label:', e));
    }
    this.updateScreenButtons();
  }
  // Puts the row's buttons in `container` (see setupBrowserUi). `n` tells a copy's objects apart.
  async fillButtonRow(container, n = '') {
    const layout = this.screenButtonLayout();
    const labelKaraoke = !!this.isKaraoke; // the label setupPlaylistButton gives it
    const playlist = this.hasPlaylistButton(n) ? await this.setupPlaylistButton(container, n) : { holder: null, label: null };
    await this.setupVolButton(true, container, n);
    await this.setupVolButton(false, container, n);
    const muteButton = await this.setupMuteButton(container, n);
    await this.setupSkipButton(true, container, n);
    await this.setupSkipButton(false, container, n);
    if (layout.Reload !== undefined) {
      await this.setupButton(container, `Reload${n}`, layout.Reload, this.params["data-reload-icon-url"], () => this.reloadScreen());
    }
    let playPauseButton = null;
    if (layout.PlayPause !== undefined) {
      playPauseButton = await this.setupSwapButton(container, `ButtonPlayPause${n}`, new BS.Vector3(layout.PlayPause, 0, 0),
        { pause: this.params["data-pause-icon-url"], play: this.params["data-play-icon-url"] },
        () => this.sendMessage({ path: Commands.TOGGLE_PAUSE }));
    }
    return { playlistHolder: playlist.holder, playlistLabel: playlist.label, labelKaraoke, muteButton, playPauseButton };
  }
  // Whether row `n` (empty: the first) has the Playlist button (button-playlist, button-N-playlist).
  hasPlaylistButton(n = '') {
    return this.params[n ? `button-${n}-playlist` : 'button-playlist'] !== 'false';
  }
  // A button with a picture for each state (see showSwapButton). Each picture is its own icon
  // button, and only the one for the current state is active, so it's the one seen and clicked.
  // Null when `alive` (see makeIconButton) says it's no longer wanted.
  async setupSwapButton(parent, name, position, icons, callback, size = 0.2, alive) {
    const holder = await this.makeObject(`FireVPlayer_${name}`, { parent, position });
    if (alive && !alive()) return null;
    const button = { holder, icons: {}, state: null, shown: true };
    for (const state of Object.keys(icons)) {
      const go = await this.makeIconButton(`FireVPlayer_${name}_${state}`, holder, new BS.Vector3(0, 0, 0), size, icons[state], callback, undefined, alive);
      if (alive && !alive()) return null;
      button.icons[state] = go;
      this.setActive(go, false);
    }
    const group = Object.values(button.icons);
    group.forEach(go => { go.fvpPressGroup = group; });
    return button;
  }
  // Shows the picture for `state`, or hides the whole button when `shown` is false.
  showSwapButton(button, state, shown = true) {
    if (!button) return;
    if (button.shown !== shown) {
      button.shown = shown;
      this.setActive(button.holder, shown);
    }
    if (button.state === state) return;
    button.state = state;
    Object.keys(button.icons).forEach(key => this.setActive(button.icons[key], key === state));
  }
  setActive(go, on) {
    if (!go) return;
    try {
      if (typeof go.SetActive === 'function') Promise.resolve(go.SetActive(!!on)).catch(() => {});
      // Clients without SetActive: shrunk to nothing, collider and all, so it can't be clicked.
      else if (typeof go.SetLocalScale === 'function') go.SetLocalScale(on ? new BS.Vector3(1, 1, 1) : new BS.Vector3(0.0001, 0.0001, 0.0001));
    } catch (e) {
      console.warn(`[Core] Could not ${on ? 'show' : 'hide'} ${go.name}:`, e);
    }
  }
  isHost() {
    const p = this.player;
    return !!(p && p.host && window.user && p.host.id === window.user.id);
  }
  // The Mute button shows Unmute while muted, and Play/Pause shows what pressing it does, only to the host.
  updateScreenButtons() {
    const mute = this.params.mute === 'true' ? 'unmute' : 'mute';
    const p = this.player;
    const play = p && p.paused ? 'play' : 'pause';
    const host = this.isHost();
    this.showSwapButton(this.muteButton, mute);
    this.showSwapButton(this.handMuteButton, mute);
    this.updateHandVolume();
    this.showSwapButton(this.playPauseButton, play, host);
    (this.extraButtonRows || []).forEach(row => {
      this.showSwapButton(row.muteButton, mute);
      this.showSwapButton(row.playPauseButton, play, host);
    });
  }
  setVolume(isUp, amount) {
    if(isUp) {
      this.params.volume += amount || 1;
      if(this.params.volume > 100) {
        this.params.volume = 100;
      }
    }else{
      this.params.volume -= amount || 3;
      if(this.params.volume < 0) {
        this.params.volume = 0;
      }
    }
  }
  // The volume this viewer hears: the setting, faded by their distance while `spatial` is on, and
  // scaled by the world's script (setVolumeScale).
  heardVolume() {
    const fade = this.fadesVolume() && Number.isFinite(this.spatialFade) ? this.spatialFade : 1;
    return Math.round(this.params.volume * fade * Core.volumeShare().scale);
  }
  // The world's own volume scale, 0 to 1 (see setVolumeScale), shared by every player on the page.
  // It's kept on the window so a player made later (or by a reloaded core.js) starts with it.
  static volumeShare() {
    return window.__fvpVolume || (window.__fvpVolume = { scale: 1, used: false, cores: new Set() });
  }
  /**
   * For world scripts: scales the volume heard here, such as fading the music out as the viewer
   * leaves a room. It multiplies the viewer's volume and any distance fade, and leaves their volume
   * setting as it is. It applies to every player on the page, and to ones made later, until the page
   * reloads. It can be called every frame: the screen is only told when the volume changes.
   * @param {number} scale - 0 (silent) to 1 (unchanged). Anything outside is clamped.
   */
  setVolumeScale(scale) {
    if (typeof scale !== 'number' || !Number.isFinite(scale)) {
      console.warn('[Core] setVolumeScale needs a number from 0 to 1, so it was ignored.');
      return;
    }
    const share = Core.volumeShare();
    share.used = true;
    share.scale = Math.max(0, Math.min(1, scale));
    share.cores.forEach(core => core.applyVolumeScale());
  }
  // Sends the screen the volume with the world's scale, when that changes it. A blocked viewer's
  // stays full (see forceFullVolume); the scale is back with their next fade or volume change.
  applyVolumeScale() {
    if (this.blocked || this.destroyed || !this.params) return;
    const volume = this.heardVolume();
    if (volume === this.tempVolume) return;
    // Rejected while there's no screen: the next one starts at this volume (see browserUrl).
    Promise.resolve(this.sendVolume('world')).catch(() => {});
  }
  // Sends the screen the volume this viewer hears. The buttons go through here, so with `spatial`
  // on a press changes the faded volume; sending the setting itself was louder until the next
  // head movement faded it again, which sounded like the volume dropping by itself.
  sendVolume(type) {
    this.updateHandVolume();
    this.tempVolume = this.heardVolume();
    return this.sendBrowserMessage({path: Commands.SET_VOLUME, data: this.tempVolume, type});
  }
  setAbsoluteVolume(amount) {
    if (this.blocked) return;
    this.params.volume = amount;
    if(this.params.volume > 100) {
      this.params.volume = 100;
    } else if (this.params.volume < 0) {
      this.params.volume = 0;
    }
    this.sendVolume();
    if (this.playlistPanel) this.playlistPanel.renderSoon();
  }
  setVolumeIncrement(amount) {
    if (this.blocked) return;
    this.params.volume += amount;
    if(this.params.volume > 100) {
      this.params.volume = 100;
    } else if (this.params.volume < 0) {
      this.params.volume = 0;
    }
    this.sendVolume();
    if (this.playlistPanel) this.playlistPanel.renderSoon();
  }
  /**
   * Sets up karaoke's 3D in-world Singers button and optional trigger volume box.
   * Cleans up automatically on mode changes or teardown.
   * @returns {Promise<void>}
   */
  async setupJoinLeaveButton() {
    if (!this.playlistContainer || !this.inWorld()) return;
    this.removeJoinLeaveButton();
    // removeJoinLeaveButton() during the build replaces the token, and the build then cleans up.
    const token = this.singerToken = {};
    const made = this.singerButtonElements = [];
    const alive = () => {
      if (token === this.singerToken) return true;
      made.forEach(go => this.destroyObject(go));
      return false;
    };
    const p = this.params;
    const world = p["singer-button-space"] === 'world';
    const position = this.toUnityPos(this.vec3(p["singer-button-position"], [0, 0, 0]));
    const rotation = this.toUnityEuler(this.vec3(p["singer-button-rotation"], [0, 0, 0]));
    const button = await this.makeObject('FireVPlayer_SingerButton', {
      parent: world ? null : this.playlistContainer, position, rotation, layer: LAYER_UI
    });
    made.push(button);
    if (!alive()) return;
    // A picture on each side, so it reads from either one. Each is tracked in `made` too: if the
    // button is removed while one is being made, it can end up with no parent, loose in the world.
    const url = this.assetUrl('SingersButton.png');
    const front = await this.makeImage('FireVPlayer_SingerButtonFront', button, new BS.Vector3(0, 0, -0.005), 1, 0.3, url, { made, layer: LAYER_UI });
    if (!alive()) return;
    const back = await this.makeImage('FireVPlayer_SingerButtonBack', button, new BS.Vector3(0, 0, 0.005), 1, 0.3, url,
      { made, layer: LAYER_UI, rotation: new BS.Vector3(0, 180, 0) });
    if (!alive()) return;
    await this.addColliderBox(button, new BS.Vector3(1, 0.3, 0.05), true);
    // Like the hand's Playlist button, it brings the panel to itself (just above it).
    button.On('click', () => {
      if (this.blocked) return;
      this.pressLook(front);
      this.pressLook(back);
      this.openPlaylist('singer');
    });
    // Where it is in the world, for the panel. Unity only reports a transform when it changes, so
    // a button that never moves is worked out from its settings (see PlaylistPanel.singerPose).
    this.singerLayout = { world, position, rotation, parent: this.buttonsTransform };
    this.watchSingerButton(button, token);

    const triggerEnter = p["box-trigger-enter-enabled"] === "true";
    const triggerExit = p["box-trigger-exit-enabled"] === "true";
    if (triggerEnter || triggerExit) {
      const boxTrigger = await this.makeObject('FireVPlayer_BoxTrigger', {
        parent: this.playlistContainer,
        position: this.toUnityPos(this.vec3(p["box-trigger-position"], [0, 0, 0])),
        rotation: this.toUnityEuler(this.vec3(p["box-trigger-rotation"], [0, 0, 0])),
        scale: this.toVector3(this.vec3(p["box-trigger-scale"], [1, 1, 1])),
        layer: LAYER_TRIGGER
      });
      made.push(boxTrigger);
      if (!alive()) return;
      await this.addColliderBox(boxTrigger, new BS.Vector3(1, 1, 1), true);
      // ColliderEvents sends the trigger's contacts to the page.
      if (this.modernSdk() && typeof BS.ColliderEvents === 'function') await this.addComponent(boxTrigger, new BS.ColliderEvents());
      else if (typeof BS.BanterColliderEvents === 'function') await this.addComponent(boxTrigger, new BS.BanterColliderEvents());
      if (!alive()) return;
      this.watchBoxTrigger(boxTrigger, triggerEnter, triggerExit);
    }
  }
  /**
   * Monitors avatar body part contacts with the trigger volume to auto-start or stop karaoke.
   * @param {Object} boxTrigger - Trigger volume GameObject.
   * @param {boolean} triggerEnter - Auto-queue song on enter.
   * @param {boolean} triggerExit - Auto-remove and stop on exit.
   */
  watchBoxTrigger(boxTrigger, triggerEnter, triggerExit) {
    const inside = new Set();
    const isLocal = d => {
      const user = d && d.user;
      if (!user) return false;
      const scene = this.banterScene();
      return user.isLocal === true || !!(scene && scene.localUser && user.uid === scene.localUser.uid);
    };
    const part = d => {
      const c = d.collider;
      return String(c && typeof c === 'object' ? (c.id || c.name) : (c != null ? c : d.name));
    };
    let hasStarted = false;
    let hasStartedTimeout;
    boxTrigger.On('trigger-enter', e => {
      const d = e && e.detail;
      if (!isLocal(d)) return;
      const wasOutside = inside.size === 0;
      inside.add(part(d));
      if (!wasOutside) return;
      clearTimeout(hasStartedTimeout);
      // The next approved singer starts their song by stepping in, unless one is already playing.
      const next = this.nextSinger();
      if(triggerEnter && next && next.id === window.user.id && !hasStarted) {
        if(this.player.locked) {
          this.showToast("Player is locked! The host needs to unlock it first!");
        }else if(this.player.playlist && this.player.playlist.length) {
          this.showToast("Wait for the current song to finish!");
        }else{
          // The server starts the next singer's song and takes them off the queue.
          this.sendMessage({path: Commands.PLAY_KARAOKE_TRACK});
          hasStarted = true;
        }
      }
    });
    boxTrigger.On('trigger-exit', e => {
      const d = e && e.detail;
      if (!isLocal(d)) return;
      inside.delete(part(d));
      if (inside.size > 0) return;
      clearTimeout(hasStartedTimeout);
      hasStartedTimeout = setTimeout(() => {
        if(!hasStarted) return;
        hasStarted = false;
        if(!triggerExit) return;
        // Once started, the singer is off the queue and their song is the one playing: leaving
        // the stage stops it (the server stops a song when its singer removes themselves).
        const song = this.player && this.player.playlist && this.player.playlist[0];
        if(song && song.user && song.user.id === window.user.id) {
          this.sendMessage({path: Commands.REMOVE_FROM_PLAYERS, data: window.user.id });
        }
      }, 5000);
    });
  }
  /**
   * Tracks the world transform of the Singers button to position the playlist panel directly above it.
   * @param {Object} button - Singers button GameObject.
   * @param {Object} token - Cancellation token for current build lifecycle.
   * @returns {Promise<void>}
   */
  async watchSingerButton(button, token) {
    const PN = BS.PN || BS.PropertyName;
    if (typeof button.WatchTransform !== 'function' || !PN) return;
    try {
      await button.WatchTransform([PN.position, PN.rotation], t => {
        if (token === this.singerToken && t && t.position) this.singerPose = { position: t.position, rotation: t.rotation };
      });
    } catch (e) {
      console.warn('[Core] Could not watch the Singers button:', e);
    }
  }

  /**
   * Cleans up and destroys all GameObjects associated with the karaoke Singers button and trigger.
   */
  removeJoinLeaveButton() {
    this.singerToken = null;
    this.singerPose = null;
    this.singerLayout = null;
    (this.singerButtonElements || []).forEach(go => this.destroyObject(go));
    this.singerButtonElements = [];
  }
  // Something a viewer should know (a video moved to the browser, a quality drop): in the log, on
  // the panel's status line, and on the screen, whichever screen is up or comes next (the world's
  // player's words over the picture, or the screen page's, which gets it in its address).
  notice(text, ms = NOTICE_MS) {
    console.log(`[Notice] ${text}`);
    this.screenNotice = { text, until: performance.now() + ms };
    if (this.playlistPanel) this.playlistPanel.setStatus(text, ms);
    this.showToast(text, ms);
  }
  /** The notice the screen should show now, or ''. */
  currentNotice() {
    const n = this.screenNotice;
    return n && performance.now() < n.until ? n.text : '';
  }
  showToast(text, duration = 3000) {
    if(typeof Toastify !== 'undefined') {
      Toastify({
        text: text,
        duration: duration,
        // close: true,
        gravity: "bottom", // `top` or `bottom`
        position: "right", // `left`, `center` or `right`
        offset: {
          y: '3em' // Moves the toast up from the bottom edge
        },
        // stopOnFocus: true, // Prevents dismissing of toast on hover
        style: {
          background: `url(${this.assetUrl('Button_bg.png')}) center center no-repeat`,
          backgroundSize: "cover",
          opacity: 0.7,
          fontSize: "2em",
          fontFamily: "'Roboto', sans-serif"
        },
        // onClick: function(){} // Callback after click
      }).showToast();
    }
  }
  /**
   * Sets up the in-world 3D Playlist/Singers button under the video screen.
   * @param {Object} playlistContainer - Parent container GameObject.
   * @returns {Promise<void>}
   */
  async setupPlaylistButton(playlistContainer, n = '') {
    const playlistIconUrl = this.params["data-playlist-icon-url"];
    // Use the isKaraoke flag to provide a context-specific text label
    const buttonText = this.isKaraoke ? 'Singers' : 'Playlist';
    // Its holder and label are kept (by setupBrowserUi) so the label can follow a mode change.
    return this.setupButton(playlistContainer, `Playlist${n}`, this.screenButtonLayout().Playlist, playlistIconUrl, () => this.openPlaylist(n ? `row${n}` : undefined), buttonText);
  }
  // The label under a button, as a picture (assets/<text>Label.png).
  makeButtonLabel(name, holder, text) {
    return this.makeImage(`FireVPlayer_Button${name}Text`, holder, new BS.Vector3(0, -0.15, -0.005), 0.32, 0.08, this.assetUrl(`${text}Label.png`));
  }
  // Swaps the Playlist button's label for the mode's (Playlist or Singers), on every row.
  // A row without the button (button-playlist="false", button-N-playlist) is skipped.
  async setPlaylistLabel(karaoke) {
    if (!this.playlistContainer) return;
    const token = this.playlistLabelToken = {};
    const text = karaoke ? 'Singers' : 'Playlist';
    if (this.playlistButtonHolder) {
      const old = this.playlistButtonText;
      const label = await this.makeButtonLabel('Playlist', this.playlistButtonHolder, text);
      if (token !== this.playlistLabelToken || !this.playlistButtonHolder) { this.destroyObject(label); return; }
      this.playlistButtonText = label;
      this.playlistLabelKaraoke = !!karaoke;
      this.destroyObject(old);
    }
    for (const row of this.extraButtonRows || []) {
      if (!row.playlistHolder) continue;
      const was = row.playlistLabel;
      const made = await this.makeButtonLabel('Playlist', row.playlistHolder, text);
      if (token !== this.playlistLabelToken || !this.extraButtonRows || !this.extraButtonRows.includes(row)) { this.destroyObject(made); return; }
      row.playlistLabel = made;
      row.labelKaraoke = !!karaoke;
      this.destroyObject(was);
    }
  }

  /**
   * Toggles or opens the playlist panel or web interface.
   * @param {'front'|'singer'|string|undefined} [where] - Where to place the panel ('front' in front of player, 'singer' above karaoke button or at singer-panel-position, 'rowN' at playlist-panel-N-position, or undefined for beside screen).
   */
  openPlaylist(where) {
    if (this.blocked) return;
    // Clicks can arrive twice in quick succession (pointer + trigger), so debounce.
    const now = Date.now();
    if (this._lastPlaylistToggle && now - this._lastPlaylistToggle < 600) return;
    this._lastPlaylistToggle = now;
    console.log(`[Core] Playlist button pressed (${this.playlistPanel ? 'toggling the in-world panel' : 'opening the menu page'}).`);

    // In-world UI Toolkit panel (new SDK), when one was set up for this player.
    if (this.playlistPanel) {
      this.playlistPanel.toggle(where);
      return;
    }
    this.openPlaylistPage();
  }

  getPlaylistPageUrl() {
    // Determine the mode ('karaoke' or 'playlist') based on the in-world script's setting.
    const mode = this.isKaraoke ? 'karaoke' : 'playlist';
    const playlistParam = (this.params.playlist ? `&playlist=${encodeURIComponent(this.params.playlist)}` : "")
      + (this.params.playlists ? `&playlists=${encodeURIComponent(this.params.playlists)}` : "");
    // Pass the mode as a URL parameter so the UI page knows its context.
    const proto = this.getProtocol();
    // The room's old code too, so the old room is copied even when this page joins first.
    const legacy = this.params['legacy-instance'] ? `&legacy-instance=${encodeURIComponent(this.params['legacy-instance'])}` : '';
    return `${proto}://${this.hostUrl}/${mode}/?instance=${encodeURIComponent(this.params.instance)}${legacy}${this.worldRoomQuery()}${playlistParam}&user=${window.user.id}-_-${encodeURIComponent(window.user.name)}&mode=${mode}&mature-links=${this.allowMature === true}&untrusted-links=${this.allowUntrusted === true}`;
  }

  // Opens the 2D playlist page in the client's menu browser.
  openPlaylistPage() {
    if (!window.user || !window.user.id) {
      console.warn('[Core] openPlaylist called but window.user is not set. Skipping.');
      return false;
    }
    return this.openPage(this.getPlaylistPageUrl());
  }

  // Old Banter exposed a global window.openPage. Some clients have window.banter.openPage or the
  // scene's OpenPage() instead.
  openPage(url) {
    const shown = this.urlForLog(url);
    try {
      if (typeof window.openPage === 'function') { console.log('[Core] Opening page with window.openPage:', shown); window.openPage(url); return true; }
      if (window.banter && typeof window.banter.openPage === 'function') { console.log('[Core] Opening page with banter.openPage:', shown); window.banter.openPage(url); return true; }
      const scene = this.banterScene();
      if (scene && typeof scene.OpenPage === 'function') { console.log('[Core] Opening page with the scene\'s OpenPage:', shown); scene.OpenPage(url); return true; }
    } catch (e) {
      console.error('[Core] Failed to open page:', e);
      return false;
    }
    console.warn(`[Core] No openPage API available. Playlist URL: ${shown}`);
    return false;
  }
  // A room (or text with one in it) as the console shows it: a private instance's key hidden.
  roomForLog(room) {
    return typeof room === 'string' ? room.replace(/ private:\S+/g, ' private:[redacted]') : room;
  }
  // A page address as the console shows it: a private instance's key in its room (instance=,
  // see joinInstanceRoom) hidden, as it lets anyone in and logs can be shared.
  urlForLog(url) {
    try {
      const u = new URL(url);
      const room = u.searchParams.get('instance');
      if (room && / private:\S/.test(room)) {
        u.searchParams.set('instance', this.roomForLog(room));
        return u.toString();
      }
      return url;
    } catch (e) {
      return String(url).replace(/(private(?::|%3A))[^&\s]+/gi, '$1[redacted]');
    }
  }

  // "panel" = in-world UI Toolkit panel, "page" = 2D menu browser page,
  // "auto" = panel whenever the app has the UI system and its UI Kit (the panel is built from the
  // kit's controls; an older app gets the page). (The SideQuest/Altspace client can define a
  // window.openPage that doesn't open anything, so its presence doesn't mean the page works.)
  shouldUsePlaylistPanel() {
    if (!window.isBanter) return false;
    const UIClass = window.BS && (BS.UI || BS.BanterUI);
    const hasKit = !!(UIClass && UIClass.prototype && typeof UIClass.prototype.CreateKitButton === 'function');
    const mode = String(this.params["playlist-ui"] || 'auto').toLowerCase();
    const use = mode === 'page' ? false : hasKit;
    console.log(`[Core] playlist-ui=${mode}, UI Kit ${hasKit ? 'found' : 'missing'}, window.openPage ${typeof window.openPage}: using the ${use ? 'in-world panel' : 'menu page'}.`);
    return use;
  }

  async setupPlaylistPanel() {
    try {
      // The panel's translations (i18n.js), then the panel. Without i18n.js it stays in English,
      // and a load that never finishes doesn't hold the panel up for more than 8 seconds.
      if (typeof FvpI18n === 'undefined') {
        let timer;
        const waited = await Promise.race([
          this.setupScript(null, "i18n").then(() => true),
          new Promise(resolve => { timer = setTimeout(() => resolve(false), 8000); })
        ]);
        clearTimeout(timer);
        if (!waited) console.warn('[Core] i18n.js took over 8s to load: the panel stays in English.');
      }
      if (this.destroyed) return; // cleaned up while waiting: make nothing new
      if (typeof FirePlaylistPanel === 'undefined') {
        await this.setupScript(null, "playlist-panel");
        if (this.destroyed) return;
      }
      console.log('[Core] Creating the in-world playlist panel.');
      this.playlistPanel = new FirePlaylistPanel(this);
      // Build in the background so the first click is quick. toggle() waits for it if needed.
      this.playlistPanel.build();
    } catch (e) {
      console.error('[Core] Could not create the in-world playlist panel, falling back to the page.', e);
      this.playlistPanel = null;
    }
  }

  // ---------------------------------------------------------------- mode (playlist / karaoke)
  //
  // The snippet (or script tag) picks the default mode. A space admin can switch it in world from
  // the panel; that choice is saved as protected space state, which only the world's owner, the
  // community's Owners and Moderators, and SideQuest admins can write (the server enforces it).
  // Everyone in the space follows it, and players who join later start in it. "default" means no
  // override. Space state lasts 24 hours after its last change, so after a quiet day the player
  // goes back to the snippet's mode.

  getMode() { return this.isKaraoke ? 'karaoke' : 'playlist'; }

  banterScene() {
    // BS.Scene in the current SDK, BS.BanterScene in older clients.
    try {
      const Scene = window.BS && (BS.Scene || BS.BanterScene);
      return Scene ? Scene.GetInstance() : null;
    } catch (e) { return null; }
  }

  // Informational only (it can read false for a real admin); the server decides who may write.
  isSpaceAdmin() {
    const scene = this.banterScene();
    return !!(scene && scene.localUser && scene.localUser.isSpaceAdmin);
  }

  parseModeValue(value) {
    if (value && typeof value === 'object' && 'value' in value) value = value.value;
    const v = String(value == null ? '' : value).trim().replace(/^"|"$/g, '').toLowerCase();
    return v === 'karaoke' || v === 'playlist' ? v : null;
  }

  // The saved override from the local copy of the space state (protected values only).
  readModeOverride() {
    const scene = this.banterScene();
    if (!scene) return null;
    const json = scene.spaceStateJson && scene.spaceStateJson.protected;
    if (json && json[MODE_STATE_KEY] !== undefined) return this.parseModeValue(json[MODE_STATE_KEY]);
    const str = scene.spaceState && scene.spaceState.protected;
    return str ? this.parseModeValue(str[MODE_STATE_KEY]) : null;
  }

  // The override, asked of the server when the SDK can, so a player who has just arrived starts in
  // the right mode instead of switching a moment later.
  async loadModeOverride(timeoutMs = 4000) {
    const scene = this.banterScene();
    if (!scene) return null;
    if (typeof scene.SpaceStateGetAll === 'function') {
      try {
        const all = await Promise.race([
          scene.SpaceStateGetAll(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), timeoutMs))
        ]);
        if (all && all.protected) {
          this.modeStateRead = true;
          const v = all.protected[MODE_STATE_KEY];
          return v === undefined ? this.readModeOverride() : this.parseModeValue(v);
        }
      } catch (e) {
        console.log(`[Core] Could not read the space state (${e && (e.code || e.message)}), using the local copy.`);
      }
    }
    this.modeStateRead = false;
    return this.readModeOverride();
  }

  // When the space state couldn't be read at the start, keep trying for a while, so a player that
  // loaded slowly still ends up in the space admin's mode. Changes this player only.
  async retryModeOverride(tries = 6, everyMs = 5000) {
    for (let i = 0; i < tries && !this.modeStateRead; i++) {
      await new Promise(r => setTimeout(r, everyMs));
      if (this.destroyed) return;
      const v = await this.loadModeOverride();
      if (this.destroyed) return;
      if (!this.modeStateRead && !v) continue;
      this.modeOverride = v;
      const mode = v || this.defaultMode;
      if (mode !== this.getMode()) {
        console.log(`[Core] Read the space admin's mode late: ${mode}.`);
        await this.switchMode(mode);
      }
      return;
    }
  }

  // Follows changes to the saved mode. Public writes to the same key are ignored, so only an
  // admin's choice counts.
  watchModeOverride() {
    const scene = this.banterScene();
    if (!scene || this.watchingMode) return;
    this.watchingMode = true;
    this.onSpaceStateChanged = e => {
      const d = e && e.detail;
      const changes = Array.isArray(d) ? d : (d && Array.isArray(d.changes) ? d.changes : []);
      const admin = changes.find(c => c && c.property === ADMIN_STATE_KEY);
      if (admin) this.adminStateChanged(admin);
      const c = changes.find(c => c && c.property === MODE_STATE_KEY);
      if (!c) return;
      const isPublic = c.isPublic === true || c.type === 'public';
      if (!isPublic) { clearTimeout(this.modeWriteTimer); this.modeWriteTimer = null; }
      const isProtected = c.isPublic === false || c.type === 'protected';
      if (isPublic) return;
      const override = isProtected ? this.parseModeValue(c.newValue) : this.readModeOverride();
      this.modeOverride = override;
      // Only a change known to be to the protected value (which only admins can write) switches
      // the room for everyone. Anything less certain changes this player only.
      this.switchMode(override || this.defaultMode, isProtected);
    };
    this.onSpaceStateError = e => {
      const d = (e && e.detail) || {};
      if (d.key === ADMIN_STATE_KEY || d.path === ADMIN_STATE_KEY) {
        console.warn('[Core] Could not take control as a space admin:', d.code, d.message);
        this.adminWriteRefused(d.code);
        return;
      }
      if (d.key !== MODE_STATE_KEY && d.path !== MODE_STATE_KEY) return;
      console.warn('[Core] Could not save the mode:', d.code, d.message);
      this.modeWriteRefused(d.code);
    };
    scene.On('space-state-changed', this.onSpaceStateChanged);
    scene.On('space-state-error', this.onSpaceStateError);
  }

  // Saves the mode for everyone in the space ('karaoke', 'playlist', or null for the snippet's).
  // The change comes back through space-state-changed, which does the switch.
  // Anyone can press the button, since the client can't always tell who is a space admin
  // (isSpaceAdmin can read false for a real one). The server refuses other players' writes: that
  // may arrive as a space-state-error, or as nothing at all, so a switch that hasn't come back
  // after a few seconds is reported as refused too.
  // True when asked, false without the SDK, null when refused here with a reason shown.
  setModeOverride(mode) {
    const scene = this.banterScene();
    if (!scene || typeof scene.SetProtectedSpaceProps !== 'function') return false;
    if (this.instanceRoomUnknown) {
      // As for Admin Take Over: this may be a private instance whose creator is an admin only in
      // there, while this player is in the world's room (joinInstanceRoom).
      const msg = "The mode can't be changed: the app didn't say which instance this is. Rejoin and try again.";
      this.showToast(msg);
      if (this.playlistPanel) this.playlistPanel.setStatus(msg);
      return null;
    }
    clearTimeout(this.modeWriteTimer);
    this.modeWriteTimer = setTimeout(() => this.modeWriteRefused(), MODE_WRITE_TIMEOUT_MS);
    scene.SetProtectedSpaceProps({ [MODE_STATE_KEY]: mode || 'default' });
    return true;
  }

  modeWriteRefused(code) {
    clearTimeout(this.modeWriteTimer);
    this.modeWriteTimer = null;
    const msg = code && code !== 'not_authorized'
      ? 'Could not change the mode.'
      : "The mode didn't change. Only space admins can switch it.";
    this.showToast(msg);
    if (this.playlistPanel) this.playlistPanel.setStatus(msg);
  }

  // ---------------------------------------------------------------- space admin take over
  //
  // A space admin can take control of the player even when it's locked or Take Over is off. The
  // server can't tell who is a space admin, but only a space admin can write protected space state,
  // so the admin's press writes ADMIN_STATE_KEY there, naming themselves. When that change comes
  // back, the named person's player asks the server for control (Commands.ADMIN_TAKE_OVER). The
  // time in the value makes every press a change. A write from anyone else is refused, which may
  // arrive as a space-state-error or as nothing at all, as for the mode.
  // True when asked, false without the SDK (or a user), null when refused here with a reason shown.
  adminTakeOver() {
    const scene = this.banterScene();
    const uid = window.user && window.user.id;
    if (!scene || typeof scene.SetProtectedSpaceProps !== 'function' || !uid) return false;
    if (this.instanceRoomUnknown) {
      // This may be a private instance whose creator is an admin only in there (joinInstanceRoom).
      const msg = "Admin Take Over isn't available: the app didn't say which instance this is. Rejoin and try again.";
      this.showToast(msg);
      if (this.playlistPanel) this.playlistPanel.setStatus(msg);
      return null; // refused, with its reason shown (not false: the app lacks the SDK)
    }
    this.watchModeOverride();
    clearTimeout(this.adminWriteTimer);
    this.adminWriteTimer = setTimeout(() => this.adminWriteRefused(), MODE_WRITE_TIMEOUT_MS);
    // "uid:time". Not "|", "§" or "¶": the SDK uses those to separate its own messages, and refuses
    // a value with one in it ("Invalid prop").
    scene.SetProtectedSpaceProps({ [ADMIN_STATE_KEY]: `${String(uid).replace(/[|§¶:]/g, '')}:${Date.now()}` });
    return true;
  }

  adminStateChanged(c) {
    // Anyone can write a public value with the same name, so only a protected one counts.
    if (c.isPublic === true || c.type === 'public') return;
    let value = c.newValue;
    if (value && typeof value === 'object' && 'value' in value) value = value.value;
    const uid = String(value == null ? '' : value).trim().replace(/^"|"$/g, '').split(':')[0];
    const me = window.user && String(window.user.id).replace(/[|§¶:]/g, '');
    if (!uid || uid !== me) return;
    // As adminTakeOver: space state is the instance's, so with the instance unknown this may be a
    // private one's admin while this player is in the world's room.
    if (this.instanceRoomUnknown) {
      console.warn("[Core] Not taking control: the app didn't say which instance this is.");
      return;
    }
    // Without a type on the change, check it's in the local copy of the protected state.
    if (c.isPublic !== false && c.type !== 'protected' && !this.protectedValueHas(ADMIN_STATE_KEY, uid)) return;
    clearTimeout(this.adminWriteTimer);
    this.adminWriteTimer = null;
    console.log('[Core] Taking control of the player as a space admin.');
    this.sendMessage({ path: Commands.ADMIN_TAKE_OVER });
    const msg = 'You have control of the player (space admin).';
    this.showToast(msg);
    if (this.playlistPanel) this.playlistPanel.setStatus(msg);
  }

  protectedValueHas(key, text) {
    const scene = this.banterScene();
    if (!scene) return false;
    const json = scene.spaceStateJson && scene.spaceStateJson.protected;
    const str = scene.spaceState && scene.spaceState.protected;
    const v = json && json[key] !== undefined ? json[key] : (str ? str[key] : undefined);
    return v !== undefined && String(typeof v === 'object' && v && 'value' in v ? v.value : v).includes(text);
  }

  adminWriteRefused(code) {
    clearTimeout(this.adminWriteTimer);
    this.adminWriteTimer = null;
    const msg = code && code !== 'not_authorized'
      ? 'Could not take control.'
      : 'Only space admins can take control this way.';
    this.showToast(msg);
    if (this.playlistPanel) this.playlistPanel.setStatus(msg);
  }

  // Karaoke: the next singer in the queue whose song is approved (see karaokeHandler).
  nextSinger() {
    const list = this.player && Array.isArray(this.player.players) ? this.player.players : [];
    return list.find(p => p.a !== false) || null;
  }

  // ---------------------------------------------------------------- blacklist
  //
  // The server tells a blacklisted person's player (Commands.SET_BLOCKED). They can still watch,
  // but nothing they press does anything and their volume stays at 100%, so the player just looks
  // frozen. The server ignores their controls as well, so this is only how it looks to them.
  setBlocked(blocked) {
    blocked = !!blocked;
    if (this.blocked === blocked) return;
    this.blocked = blocked;
    clearInterval(this.blockedTimer);
    this.blockedTimer = null;
    // No clicking on the screen either (to pause or skip their own copy). The player's own clicks
    // (Commands.CLICK_BROWSER, for Twitch) are browser actions, so they still work.
    this.setScreenInteraction(!blocked);
    if (!blocked) return;
    this.stopPreview();
    if (this.playlistPanel && this.playlistPanel.visible) {
      Promise.resolve(this.playlistPanel.close()).catch(() => {});
    }
    this.forceFullVolume(true);
    this.blockedTimer = setInterval(() => this.forceFullVolume(false), BLOCKED_VOLUME_MS);
  }

  // Turns clicks on the screen's page on or off (the SDK's input handler on the browser).
  setScreenInteraction(enabled) {
    const component = this.browser && this.browser.component;
    if (!component || typeof component.ToggleInteraction !== 'function') return;
    try { component.ToggleInteraction(!!enabled); } catch (e) { console.warn('[Core] Could not change screen interaction:', e); }
  }

  // The page only shows a toast when the volume changes, but on every mute message, so unmute once.
  forceFullVolume(unmute) {
    this.params.volume = 100;
    this.tempVolume = 100;
    this.params.mute = 'false';
    this.updateScreenButtons();
    // Rejected while there's no screen yet; the page then starts at the volume from browserUrl().
    if (unmute) Promise.resolve(this.sendBrowserMessage({ path: Commands.MUTE, data: 'false' })).catch(() => {});
    Promise.resolve(this.sendBrowserMessage({ path: Commands.SET_VOLUME, data: 100 })).catch(() => {});
  }

  // Switches this player in place: the server room, the buttons, the panel and the video page.
  // Switches run one at a time, so quick changes can't interleave the panel rebuild.
  // Each player follows the space admin's mode (the protected space state) by itself. Only a
  // change an admin made to that setting (forEveryone, from watchModeOverride) switches the room on
  // the server; any other switch, e.g. a player that read the setting late, changes this player
  // only, so one player seeing something different can't switch everyone else.
  switchMode(mode, forEveryone = false) {
    const run = () => this._switchMode(mode, forEveryone).catch(e => console.error('[Core] Mode switch failed:', e));
    this.modeSwitch = (this.modeSwitch || Promise.resolve()).then(run, run);
    return this.modeSwitch;
  }

  async _switchMode(mode, forEveryone = false) {
    mode = mode === 'karaoke' ? 'karaoke' : 'playlist';
    if (mode === this.getMode()) {
      if (this.playlistPanel) this.playlistPanel.renderSoon();
      return;
    }
    const karaoke = mode === 'karaoke';
    console.log(`[Core] Switching to ${mode} mode${forEveryone ? ' (a space admin changed it)' : ''}.`);
    this.stopPreview();
    this.isKaraoke = karaoke;
    // Without forEveryone the server only uses this when nobody else is in the space (see
    // App.requestInstanceMode). While the instance is unknown nothing is sent: this player is in
    // the world's room, and the mode (an admin's change in space state included) may be a private
    // instance's, which mustn't change the world's room, even with nobody else in it. This player
    // still switches.
    if (!this.instanceRoomUnknown) {
      this.sendMessage({ path: Commands.SET_INSTANCE_MODE, data: mode, switch: forEveryone === true });
    }
    // The video page only uses the mode for its skip times, and every message to it carries the
    // mode (see sendBrowserMessage), so it needs no message of its own.
    this.setPlaylistLabel(karaoke).catch(e => console.error('[Core] Could not change the Playlist button label:', e));
    if (karaoke) this.setupJoinLeaveButton().catch(e => console.error('[Core] Could not create the Singers button:', e));
    else this.removeJoinLeaveButton();
    if (this.playlistPanel) {
      // The panel's layout depends on the mode, so build a new one, open on the same view.
      const wasOpen = this.playlistPanel.visible;
      const view = this.playlistPanel.view;
      this.playlistPanel.destroy();
      this.playlistPanel = null;
      await this.setupPlaylistPanel();
      if (this.playlistPanel) this.playlistPanel.view = view;
      if (wasOpen && this.playlistPanel && this.getMode() === mode) {
        await this.playlistPanel.build();
        if (this.playlistPanel && !this.playlistPanel.failed) await this.playlistPanel.open(true);
      }
    }
    this.showToast(karaoke ? 'Switched to Karaoke mode' : 'Switched to Playlist mode');
  }

  // Lets other modules (e.g. the in-world playlist panel) observe server messages.
  addMessageListener(fn) {
    this.messageListeners = this.messageListeners || [];
    this.messageListeners.push(fn);
  }
  removeMessageListener(fn) {
    if (this.messageListeners) this.messageListeners = this.messageListeners.filter(f => f !== fn);
  }
  setupVolButton(isUp, playlistContainer, n = '') {
    const volIconUrl = isUp ? this.params["data-vol-up-icon-url"] : this.params["data-vol-down-icon-url"];
    const name = isUp ? 'VolumeUp' : 'VolumeDown';
    return this.setupButton(playlistContainer, `${name}${n}`, this.screenButtonLayout()[name], volIconUrl, () => this.volume(isUp));
  }
  setupSkipButton(isBack, playlistContainer, n = '') {
    const skipIconUrl = isBack ? this.params["data-skip-backward-icon-url"] : this.params["data-skip-forward-icon-url"];
    const name = isBack ? 'SkipBack' : 'SkipForward';
    return this.setupButton(playlistContainer, `${name}${n}`, this.screenButtonLayout()[name], skipIconUrl, () => (isBack ? this.back() : this.forward()));
  }
  volume(isUp) {
    if (this.blocked) return;
    const step = this.volumeStep(isUp);
    if (step == null) return; // the same press again (see volumeStep)
    this.setVolume(isUp, step);
    if(isUp && this.params.mute == 'true') {
      this.params.mute = 'false';
      this.sendBrowserMessage({path: Commands.MUTE, data: this.params.mute});
      this.updateScreenButtons();
    }
    this.sendVolume();
    // The panel shows the volume, and the buttons under the screen change it too.
    if (this.playlistPanel) this.playlistPanel.renderSoon();
  }
  // How far a press of a volume button moves the volume: a small step at first, and a bigger one
  // for each quick press after it the same way (VOLUME_STEPS_UP / VOLUME_STEPS_DOWN). A pause of
  // VOLUME_STREAK_MS, or a press the other way, starts again from the small step. A second press
  // within VOLUME_SAME_PRESS_MS is the same press arriving twice (pointer and trigger): null, so
  // it doesn't move the volume again or make the next step bigger.
  volumeStep(isUp) {
    const now = Date.now();
    const s = this.volumeStreak;
    const steps = isUp ? VOLUME_STEPS_UP : VOLUME_STEPS_DOWN;
    // The same press again keeps the streak as the first left it, its time too, so duplicates
    // don't stretch it past VOLUME_STREAK_MS.
    if (s && s.up === isUp && now - s.at < VOLUME_SAME_PRESS_MS) return null;
    let n = 0;
    if (s && s.up === isUp && now - s.at < VOLUME_STREAK_MS) n = s.n + 1;
    this.volumeStreak = { up: isUp, at: now, n };
    return steps[Math.min(n, steps.length - 1)];
  }
  // This viewer's volume from a slider (the panel's, the hand controls' bar), 0 to 100. Turning it
  // up while muted unmutes, as the volume up button does.
  setOwnVolume(value) {
    if (this.blocked) return;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return;
    const volume = Math.max(0, Math.min(100, n));
    const up = volume > this.params.volume;
    this.params.volume = volume;
    if (up && this.params.mute == 'true') {
      this.params.mute = 'false';
      this.sendBrowserMessage({path: Commands.MUTE, data: this.params.mute});
      this.updateScreenButtons();
    }
    this.sendVolume();
    if (this.playlistPanel) this.playlistPanel.renderSoon();
  }
  
  mute() {
    if (this.blocked) return;
    this.params.mute = this.params.mute == 'true' ? 'false' : 'true';
    this.sendBrowserMessage({path: Commands.MUTE, data: this.params.mute});
    this.updateScreenButtons();
    if (this.playlistPanel) this.playlistPanel.renderSoon();
  }
  setupMuteButton(playlistContainer, n = '') {
    return this.setupSwapButton(playlistContainer, `ButtonMute${n}`, new BS.Vector3(this.screenButtonLayout().Mute, 0, 0),
      { mute: this.params["data-mute-icon-url"], unmute: this.params["data-unmute-icon-url"] }, () => this.mute());
  }

  // ---------------------------------------------------------------- spatial volume
  // With `spatial` on, the volume fades with the local player's distance from the screen. The
  // SDK sends the head's world position as pose-update, only while the player moves.
  // Keeps the local player's latest head pose (world space), for opening the panel in front of them.
  trackHead() {
    const scene = this.banterScene();
    if (!scene || this.onHeadPose) return;
    this.onHeadPose = e => {
      const head = e && e.detail && e.detail.head;
      if (head && head.position && head.rotation) this.lastHead = head;
    };
    scene.On('pose-update', this.onHeadPose);
  }
  // An empty object on the local player's head. Unity reports where it is in the world, which is
  // more dependable than pose-update (whose values didn't match the world on Quest: the panel
  // opened behind the player and low).
  // The SDK drops attachments when the player leaves, so the marker is removed then and made
  // again when they come back, as the hand controls are.
  async setupHeadMarker() {
    const scene = this.banterScene();
    if (this.headMarker || this.destroyed || !scene || !this.inWorld()) return;
    if (!this.onHeadUserLeft) {
      this.onHeadUserLeft = e => { if (e && e.detail && e.detail.isLocal) this.removeHeadMarker(); };
      this.onHeadUserJoined = e => {
        if (!(e && e.detail && e.detail.isLocal) || this.headMarker) return;
        // A moment after joining, as for the hand controls, so the SDK is ready.
        clearTimeout(this.headRejoinTimer);
        this.headRejoinTimer = setTimeout(() => this.setupHeadMarker().catch(err => console.warn('[Core] Could not follow the head:', err)), 5000);
      };
      scene.On('user-left', this.onHeadUserLeft);
      scene.On('user-joined', this.onHeadUserJoined);
    }
    const uid = (scene.localUser && scene.localUser.uid) || (window.user && window.user.id);
    if (!uid) return;
    const go = await this.makeObject('FireVPlayer_HeadMarker');
    if (this.headMarker || this.destroyed) { this.destroyObject(go); return; }
    this.headMarker = go;
    if (typeof BS.AttachedObject === 'function') {
      const head = BS.AvatarBoneName ? BS.AvatarBoneName.HEAD : 0;
      const attached = await this.addComponent(go, new BS.AttachedObject({ uid, avatarAttachmentPoint: head }));
      if (this.headMarker !== go) return; // removed meanwhile
      await attached.Attach(uid);
    } else if (typeof scene.LegacyAttachObject === 'function' && BS.LegacyAttachmentPosition && BS.LegacyAttachmentPosition.HEAD !== undefined) {
      await scene.LegacyAttachObject(go, uid, BS.LegacyAttachmentPosition.HEAD);
    } else {
      console.log('[Core] No way to attach to the head here, so the panel uses pose-update.');
      return;
    }
    if (this.headMarker !== go) return;
    const PN = BS.PN || BS.PropertyName;
    if (typeof go.WatchTransform !== 'function' || !PN) return;
    try {
      await go.WatchTransform([PN.position, PN.rotation], t => {
        if (this.headMarker !== go || !t || !t.position) return;
        this.headMarkerPose = { position: t.position, rotation: t.rotation };
        this.updateSpatialVolume(t.position);
      });
    } catch (e) {
      console.warn('[Core] Could not watch the head marker:', e);
      return;
    }
    console.log('[Core] Following the head.');
  }
  removeHeadMarker() {
    clearTimeout(this.headRejoinTimer);
    if (this.headMarker) this.destroyObject(this.headMarker);
    this.headMarker = null;
    this.headMarkerPose = null; // so headPose() uses pose-update until the new marker reports
  }
  // Keeps this[key] = { position, rotation } in world space as Unity moves the object.
  async watchWorldPose(go, key) {
    const PN = BS.PN || BS.PropertyName;
    if (!go || typeof go.WatchTransform !== 'function' || !PN) return;
    try {
      await go.WatchTransform([PN.position, PN.rotation], t => {
        if (t && t.position) this[key] = { position: t.position, rotation: t.rotation };
      });
    } catch (e) {
      console.warn(`[Core] Could not watch ${go.name}:`, e);
    }
  }
  // The local player's head in world space: from the head marker when it reports, else pose-update.
  headPose() {
    const m = this.headMarkerPose;
    if (m && m.position) return Object.assign({ source: 'marker' }, m);
    return this.lastHead ? Object.assign({ source: 'pose-update' }, this.lastHead) : null;
  }
  // The head's pose read from Unity at this moment, where the app's typed API (BS.Unity) allows:
  // the marker's reports can be a moment old, and a panel opened on a stale pose opens where the
  // player was looking, not where they look now. Falls back to headPose().
  async freshHeadPose() {
    const marker = this.headMarker;
    const U = typeof BS !== 'undefined' && BS.Unity;
    try {
      if (marker && U && U.Transform && typeof marker.GetComponentAsync === 'function') {
        if (this.headTransformOf !== marker) {
          this.headTransform = await marker.GetComponentAsync(U.Transform);
          this.headTransformOf = marker;
        }
        const t = this.headTransform;
        if (t) {
          const [position, rotation] = await Promise.all([t.GetPosition(), t.GetRotation()]);
          if (position && rotation && this.headMarker === marker) this.headMarkerPose = { position, rotation };
        }
      }
    } catch (e) {}
    return this.headPose();
  }
  setupSpatial() {
    const scene = this.banterScene();
    if (!scene || this.onPoseUpdate) return;
    this.loadAudioPref();
    this.spatialSentAt = Date.now();
    this.onPoseUpdate = e => {
      // The head marker when it reports (pose-update's values don't match the world on Quest, see
      // setupHeadMarker); its own reports also update the fade.
      const marker = this.headMarkerPose;
      const head = marker && marker.position ? marker : e && e.detail && e.detail.head;
      this.updateSpatialVolume(head && head.position);
    };
    scene.On('pose-update', this.onPoseUpdate);
    if ((this.audioMode() === '2d' || this.hasAudioPosition()) && !this.canSetSpeakers()) {
      console.warn('[Core] audio-3d="false" (2D) and the audio positions need the SDK\'s typed API (BS.Unity), which this app doesn\'t have: they do nothing here.');
    }
    // Looks at the speakers often for a while after the screen or the choice changes (the SDK
    // makes them as the sound starts), then only now and then: each look is a search of the
    // screen's children in Unity, which a Quest in a heavy world shouldn't do every second.
    this.audioTimer = setInterval(() => {
      this.audioTick = (this.audioTick || 0) + 1;
      if (Date.now() < (this.audioBusyUntil || 0) || this.audioTick % 6 === 0) this.applyAudio(false);
    }, AUDIO_CHECK_MS);
  }
  // Fades the volume for the head at `position` (world space), at most every 500 ms, and sends it
  // only when the volume heard changes. `now` skips the wait (the sound setting just changed).
  updateSpatialVolume(position, now) {
    if (position) this.spatialHead = position;
    position = position || this.spatialHead;
    if (this.blocked) return;
    const at = Date.now();
    if (!now && at - this.spatialSentAt <= 500) return;
    this.spatialSentAt = at;
    if (this.fadesVolume() && position) {
      const from = this.audioWorldPosition();
      const minDistance = Number(this.params["spatial-min-distance"]);
      const maxDistance = Number(this.params["spatial-max-distance"]);
      const a = position.x - from.x;
      const b = position.y - from.y;
      const c = position.z - from.z;
      const distance = Math.sqrt(a * a + b * b + c * c);
      const fade = Math.max(0, Math.min(1, (maxDistance - (distance - minDistance)) / maxDistance));
      this.spatialFade = Number.isFinite(fade) ? fade : 1;
    } else {
      this.spatialFade = 1;
    }
    const roundedVolume = this.heardVolume();
    // Nothing to send before the first fade: the screen starts at the volume setting.
    if(this.tempVolume != roundedVolume && (this.tempVolume !== undefined || this.fadesVolume())) {
      // Rejected while there's no screen yet, which is fine: the next pose tries again.
      Promise.resolve(this.sendBrowserMessage({path: Commands.SET_VOLUME, data: roundedVolume, type: 'spatial'}))
        .catch(() => {});
    }
    this.tempVolume = roundedVolume;
  }

  // ---------------------------------------------------------------- 2D or 3D sound
  // The `audio-3d` setting (`true` = 3D, `false` = 2D), or the viewer's own choice in the panel:
  //   2d    the same in both ears.
  //   3d    from where the screen is (or `audio-position`).
  // Whether it gets quieter with distance is the separate `spatial` setting (see fadeOn), between
  // spatial-min-distance and spatial-max-distance past it, for both.
  // 2d and 3d are real where the sound plays through Unity Audio Sources the page can reach with
  // the SDK's typed API (BS.Unity): a BS Browser's speakers on PC, and the world's video player
  // on PC and Quest. Elsewhere (a BS Browser on Quest, whose page plays its own sound, and the
  // space-page screen) the sound stays as the SDK plays it.
  audioMode() {
    if (this.viewerAudio === '2d' || this.viewerAudio === '3d') return this.viewerAudio;
    return String(this.params['audio-3d']).toLowerCase() === 'false' ? '2d' : '3d';
  }
  // Where the sound comes from, in Unity's axes: `audio-position`, else the screen. A speaker
  // that plays both sides (a browser's) goes here; it can't be split between the left and right
  // places, which are for speakers that play one side each (the video player's).
  audioWorldPosition() {
    const p = this.vec3(this.params['audio-position'], null) || this.vec3(this.params.position, [0, 0, 0]);
    return { x: p[0], y: p[1], z: -p[2] };
  }
  // `audio-position-left` or `audio-position-right` in Unity's axes, or null.
  audioSidePosition(side) {
    const p = this.vec3(this.params['audio-position-' + side], null);
    return p ? { x: p[0], y: p[1], z: -p[2] } : null;
  }
  hasAudioPosition() {
    return !!(this.vec3(this.params['audio-position'], null) || this.audioSidePosition('left') || this.audioSidePosition('right'));
  }
  // Whether this app lets a page set speakers at all: the SDK's typed API (BS.Unity).
  canSetSpeakers() {
    const U = typeof BS !== 'undefined' && BS.Unity;
    return !!(U && U.AudioSource);
  }
  // Whether the sound chosen needs speakers the page can set (see applyAudio).
  wantsRealAudio() {
    return this.canSetSpeakers() && (this.audioMode() === '2d' || this.hasAudioPosition());
  }
  // Whether the sound gets quieter with distance: the `spatial` setting, or the viewer's own
  // choice in the panel. It's separate from 2D or 3D, so either can fade or not.
  fadeOn() {
    return this.viewerFade ? this.viewerFade === 'on' : this.params.spatial === 'true';
  }
  // Whether this page fades the volume by distance itself. Real 3D sound is faded by Unity.
  fadesVolume() {
    return this.fadeOn() && !(this.audioMode() === '3d' && this.realAudio);
  }
  loadAudioPref() {
    try {
      const saved = localStorage.getItem(AUDIO_PREF_KEY);
      if (saved === '2d' || saved === '3d') this.viewerAudio = saved;
      const fade = localStorage.getItem(FADE_PREF_KEY);
      if (fade === 'on' || fade === 'off') this.viewerFade = fade;
    } catch (e) {}
    return this.audioMode();
  }
  // 'on' or 'off'. The snippet's own `spatial` setting isn't kept as the viewer's choice, so a
  // viewer who agrees with it follows the space if its setting changes.
  setFade(fade) {
    if (this.blocked) return;
    const space = this.params.spatial === 'true' ? 'on' : 'off';
    this.viewerFade = (fade === 'on' || fade === 'off') && fade !== space ? fade : null;
    try {
      if (this.viewerFade) localStorage.setItem(FADE_PREF_KEY, this.viewerFade);
      else localStorage.removeItem(FADE_PREF_KEY);
    } catch (e) {}
    this.applyAudio(true).then(() => this.showToast(`Distance fade: ${this.fadeOn() ? 'on' : 'off'}${this.viewerFade ? '' : ' (the space\'s setting)'}`, 4000));
  }
  fadeLabel() {
    return (this.fadeOn() ? 'On' : 'Off') + (this.viewerFade ? '' : ' (default)');
  }
  // The distances real 3D sound fades between; with the fade off, too far away to matter.
  audioFadeRange() {
    if (!this.fadeOn()) return [100000, 100001];
    const min = Math.max(0.01, Number(this.params['spatial-min-distance']) || 0.01);
    return [min, min + Math.max(0.01, Number(this.params['spatial-max-distance']) || 0.01)];
  }
  // '2d' or '3d'. The snippet's own `audio-3d` setting isn't kept as the viewer's choice, so a
  // viewer who agrees with it follows the space if its setting changes.
  setAudioMode(mode) {
    if (this.blocked) return;
    const space = String(this.params['audio-3d']).toLowerCase() === 'false' ? '2d' : '3d';
    this.viewerAudio = (mode === '2d' || mode === '3d') && mode !== space ? mode : null;
    try {
      if (this.viewerAudio) localStorage.setItem(AUDIO_PREF_KEY, this.viewerAudio);
      else localStorage.removeItem(AUDIO_PREF_KEY);
    } catch (e) {}
    this.updateScreen(); // the space-page screen can't do 2D, a browser can
    this.applyAudio(true).then(() => {
      const now = this.audioMode();
      // Say so when this app can't do it, so nobody thinks they're hearing what they chose.
      if (!this.canSetSpeakers()) {
        return this.showToast(`This app can't change where sound comes from yet, so ${now.toUpperCase()} does nothing here.`, 7000);
      }
      this.showToast(`Sound: ${now.toUpperCase()}${this.viewerAudio ? '' : ' (the space\'s setting)'}`, 4000);
    });
  }
  audioModeLabel() {
    return this.audioMode().toUpperCase() + (this.viewerAudio ? '' : ' (default)');
  }
  // The object whose children are the speakers of whatever is playing, or null when there are
  // none the page can reach (the space-page screen, or no SDK with BS.Unity).
  audioScreenObject() {
    const U = typeof BS !== 'undefined' && BS.Unity;
    if (!U || !U.AudioSource) return null;
    const go = this.nativeScreen ? this.nativeScreen.go : this.browser && !this.browser.surface ? this.browser.go : null;
    return go && typeof go.GetComponentsInChildrenAsync === 'function' ? go : null;
  }
  // Sets the screen's speakers to the sound chosen. The SDK makes new speakers whenever a video
  // or the page's sound starts, so this runs every few seconds: it sets them again when they,
  // the screen or the choice have changed (`force`: now), and every fifth look anyway.
  async applyAudio(force) {
    if (force) this.audioBusyUntil = Date.now() + 20000;
    if (this.destroyed || this.audioApplying) { if (force) this.audioAgain = true; return; }
    this.audioApplying = true;
    try {
      const mode = this.audioMode();
      const browser = this.browser;
      // A BS Browser's own fade, which its speakers get as the SDK makes them.
      if (browser && browser.component && !browser.surface && ('rolloffMode' in browser.component || this.modernSdk())) {
        const linear = mode === '3d' && this.fadeOn();
        const [min, max] = this.audioFadeRange();
        const fade = linear ? `2|${min}|${max}` : '0';
        if (browser.audioFade !== fade) {
          browser.audioFade = fade;
          browser.component.rolloffMode = linear ? 2 : 0; // the SDK's Linear and Flat
          if (linear) { browser.component.maxDistance = max; browser.component.minDistance = min; }
        }
      }
      const go = this.audioScreenObject();
      const moved = this.hasAudioPosition();
      let real = false;
      if (go) {
        let sources = [];
        try { sources = (await go.GetComponentsInChildrenAsync(BS.Unity.AudioSource)) || []; } catch (e) { sources = []; }
        const p = this.params;
        // The speakers by their handles (a Unity object's id, never reused), so a new set of the same
        // number is set at once too, not on the fifth look; just the number where there are none.
        const ids = sources.map(s => s && (s.handle != null ? s.handle : s.unityId));
        const speakers = ids.every(id => id != null) ? ids.join(',') : sources.length;
        const key = `${mode}|${this.fadeOn()}|${moved ? [p['audio-position'], p['audio-position-left'], p['audio-position-right']].join('/') : ''}|${speakers}`;
        this.audioLooks = (this.audioLooks || 0) + 1;
        if (sources.length && (force || this.audioTouched !== go || this.audioKey !== key || this.audioLooks % 5 === 0)) {
          const places = await this.speakerPlaces(go, sources.length);
          const set = await Promise.all(sources.map((source, i) => this.setSpeaker(source, mode, moved, places[i])));
          this.audioSides = set.map(r => r.label);
          this.audioSet = set.some(r => r.side !== 'failed'); // at least one speaker took it
          if (this.audioTouched !== go || this.audioKey !== key) console.log(`[Core] Sound: ${mode}${moved ? ', placed' : ''}, on ${sources.length} speaker(s): ${(this.audioSides || []).join(', ')}.`);
          this.audioTouched = go;
          this.audioKey = key;
        }
        // Only speakers that took the setting count: if every one failed, the page keeps fading.
        real = sources.length > 0 && this.audioTouched === go && !!this.audioSet;
      }
      // Unity fades real 3D sound, so this page's own fade stops (and starts again without it).
      if (real !== !!this.realAudio || force) {
        this.realAudio = real;
        this.updateSpatialVolume(null, true);
      }
    } catch (e) {
      console.warn('[Core] Could not set the sound:', e);
    } finally {
      this.audioApplying = false;
      if (this.audioAgain) { this.audioAgain = false; this.applyAudio(true); }
    }
  }
  // One Unity Audio Source: 2D or 3D, how it fades, and where it is.
  async setSpeaker(source, mode, moved, place) {
    try {
      await source.SetSpatialBlend(mode === '3d' ? 1 : 0);
      if (mode === '3d' && this.nativeScreen) {
        // A BS Browser sets its speakers' fade itself (see applyAudio); the video player's get it here.
        const [min, max] = this.audioFadeRange();
        const modes = BS.Unity.AudioRolloffMode;
        await source.SetRolloffMode(modes && modes.Linear !== undefined ? modes.Linear : 1);
        // Unity keeps the minimum at or below the maximum, so the minimum goes down first.
        await source.SetMinDistance(0.01);
        await source.SetMaxDistance(max);
        await source.SetMinDistance(min);
      }
      // The left and right speakers (the SDK names them: "Video Sound FrontLeft"...) go to their
      // own places when they have one; a speaker that plays both sides goes between them.
      const name = String(place ? place.name : typeof source.GetName === 'function' ? await source.GetName() : '');
      const side = /left/i.test(name) ? 'left' : /right/i.test(name) ? 'right' : 'both';
      if (moved) {
        const at = (side !== 'both' && this.audioSidePosition(side)) || this.audioWorldPosition();
        const transform = place ? place.transform : await this.speakerTransform(source);
        if (transform) await transform.SetPosition(new BS.Vector3(at.x, at.y, at.z));
        else if (!this.audioWarned) { this.audioWarned = true; console.warn('[Core] This app gives no way to move a speaker.'); }
      }
      return { side, label: `${name || 'speaker'} (${side})` };
    } catch (e) {
      if (!this.audioWarned) { this.audioWarned = true; console.warn('[Core] Could not set a speaker:', e); }
      return { side: 'failed', label: 'failed' };
    }
  }
  // The speakers' Transforms and names under the screen object, in the speakers' order: the SDK
  // names them ("OraSpeaker" for a browser's, "Video Sound FrontLeft"... for the video player's).
  // Empty when they can't be matched to the `count` speakers found.
  async speakerPlaces(go, count) {
    try {
      const all = (await go.GetComponentsInChildrenAsync(BS.Unity.Transform)) || [];
      const named = await Promise.all(all.map(async transform => ({ transform, name: String(typeof transform.GetName === 'function' ? await transform.GetName() : '') })));
      const speakers = named.filter(p => /speaker|sound/i.test(p.name) && typeof p.transform.SetPosition === 'function');
      return speakers.length === count ? speakers : [];
    } catch (e) {
      return [];
    }
  }
  // A speaker's Transform from the speaker itself, where the app's typed API gives it.
  async speakerTransform(source) {
    const call = async (o, name) => (o && typeof o[name] === 'function' ? await o[name]() : null);
    let t = await call(source, 'GetTransform');
    if (!t) {
      const go = await call(source, 'GetGameObject');
      t = (await call(go, 'GetTransform')) || (go && typeof go.GetComponentAsync === 'function' && BS.Unity.Transform ? await go.GetComponentAsync(BS.Unity.Transform) : null);
    }
    return t && typeof t.SetPosition === 'function' ? t : null;
  }

  // ---------------------------------------------------------------- hand controls
  // Six buttons (mute, volume, skip, the panel) that go where each viewer chooses (HAND_PLACES).
  // The snippet's hand-controls-place is the default; "auto" is the left wrist in VR and the big view corner
  // on desktop, where the hands can't be turned to see the buttons.
  async isVR() {
    // A standalone headset is always in VR, whatever the client says or doesn't. A phone asks the client.
    if (this.isStandaloneHeadset()) return true;
    if (this.vrCheck === undefined) {
      const scene = this.banterScene();
      this.vrCheck = (async () => {
        if (!scene || typeof scene.IsVR !== 'function') return true; // older clients: as before
        try {
          const answer = await Promise.race([scene.IsVR(), new Promise(resolve => setTimeout(() => resolve(null), 3000))]);
          console.log(answer === null ? '[Core] The client did not say whether it is in VR.' : `[Core] This client is ${answer ? '' : 'not '}in VR.`);
          return answer !== false;
        } catch (e) {
          return true;
        }
      })();
    }
    return this.vrCheck;
  }
  // The viewer's own choice, else the snippet's (a place's name or "auto").
  handPlaceChoice() {
    if (this.chosenHandPlace) return this.chosenHandPlace;
    try {
      const saved = localStorage.getItem(HAND_PLACE_PREF_KEY);
      if (saved && HAND_PLACES[saved]) return saved;
    } catch (e) {}
    const p = String(this.params['hand-controls-place'] || 'auto').trim().toLowerCase();
    return HAND_PLACES[p] ? p : 'auto';
  }
  // Whether a place can be seen by this kind of viewer (see HAND_PLACES).
  handPlaceFits(place, vr) {
    const p = HAND_PLACES[place];
    return !!p && (vr ? p.vr !== false : p.desktop !== false);
  }
  // The places this viewer can choose, in the panel button's order. A client that doesn't say
  // whether it's in VR is taken to be (see isVR).
  async handPlaces() {
    const vr = await this.isVR();
    return Object.keys(HAND_PLACES).filter(p => this.handPlaceFits(p, vr));
  }
  async handPlace() {
    const choice = this.handPlaceChoice();
    const vr = await this.isVR();
    // A choice this viewer can't see (the snippet's, or one saved on desktop and now in VR) is
    // the default for them instead.
    if (choice !== 'auto' && this.handPlaceFits(choice, vr)) return choice;
    return vr ? 'left' : 'big-corner';
  }
  // Steps to the next place this viewer can see, remembered on this device, and moves the buttons there.
  async nextHandPlace() {
    const order = await this.handPlaces();
    const now = this.currentHandPlace || await this.handPlace();
    this.setHandPlace(order[(order.indexOf(now) + 1) % order.length]);
  }
  setHandPlace(place) {
    if (!HAND_PLACES[place]) return;
    try { localStorage.setItem(HAND_PLACE_PREF_KEY, place); } catch (e) {}
    this.chosenHandPlace = this.currentHandPlace = place;
    // A build still running sees the choice changed and stops, then builds again for the latest
    // choice (see setupHandControls), Off included, which builds nothing.
    // While a build is running, that build removes what it made at its next step, as removing it
    // now would leave the client adding parts to objects that are gone.
    this.handPlaceVersion = (this.handPlaceVersion || 0) + 1;
    this.showToast(`Hand controls: ${HAND_PLACES[place].label}`);
    if (this.handControlsBuilding) { this.handControlsRebuild = true; return; }
    this.removeHandControls();
    if (place !== 'off') this.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
  }
  handPlaceLabel() {
    const place = HAND_PLACES[this.currentHandPlace];
    return place ? place.label : '...';
  }
  /**
   * Sets up the hand controls where the viewer wants them.
   * Reattaches automatically when users rejoin or scene resets.
   * @returns {Promise<void>}
   */
  async setupHandControls() {
    if (this.destroyed) return;
    const scene = this.banterScene();
    if (!scene || !this.inWorld()) {
      console.warn('[Core] Not in a world with the BS SDK, so no hand controls.');
      return;
    }
    if (!this.watchingHandUser) {
      this.watchingHandUser = true;
      this.onHandUserLeft = e => {
        if (!(e && e.detail && e.detail.isLocal)) return;
        clearTimeout(this.handRejoinTimer);
        this.handJoinedDuringBuild = false;
        // A build still running sees this and removes what it made (see buildHandControls).
        this.handLeftCount = (this.handLeftCount || 0) + 1;
        this.removeHandControls();
      };
      // user-joined also fires for the local player on arrival, when the controls already exist.
      this.onHandUserJoined = e => {
        if (!(e && e.detail && e.detail.isLocal) || this.handControls) return;
        // A build running now may be one the player left: it rebuilds once that one ends.
        if (this.handControlsBuilding) { this.handJoinedDuringBuild = true; return; }
        this.scheduleHandRejoin();
      };
      scene.On('user-left', this.onHandUserLeft);
      scene.On('user-joined', this.onHandUserJoined);
    }
    if (this.handControls || this.handControlsBuilding) return;
    this.handControlsBuilding = true;
    const left = this.handLeftCount;
    try {
      await this.buildHandControls(scene);
    } finally {
      this.handControlsBuilding = false;
      // After leaving, a place chosen meanwhile waits for the next join's build, which is now
      // when the player joined again before this build ended.
      const joined = this.handJoinedDuringBuild;
      this.handJoinedDuringBuild = false;
      if (left !== this.handLeftCount) {
        this.handControlsRebuild = false;
        if (joined && !this.destroyed) this.scheduleHandRejoin();
      }
      if (this.handControlsRebuild) {
        // Another place was chosen meanwhile: whatever that build left goes, then the new one.
        this.handControlsRebuild = false;
        this.removeHandControls();
        if (!this.destroyed) this.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
      }
    }
  }
  // Builds the hand controls a moment after the local player joins, which avoids a race on Quest.
  scheduleHandRejoin() {
    clearTimeout(this.handRejoinTimer);
    this.handRejoinTimer = setTimeout(() => this.setupHandControls().catch(err => console.error('[Core] Could not set up the hand controls:', err)), 5000);
  }
  async buildHandControls(scene) {
    // False once the player chooses another place (or the player is removed) during a wait.
    const version = this.handPlaceVersion, left = this.handLeftCount;
    const current = () => !this.destroyed && this.handPlaceVersion === version && this.handLeftCount === left;
    // The build is out of date once the controls were removed or another place was chosen; then
    // it removes what it made (if still there) and stops.
    let root = null;
    const stale = () => {
      if (root === this.handControls && current()) return false;
      if (root && root === this.handControls) this.removeHandControls();
      return true;
    };
    const name = await this.handPlace();
    if (!current()) return;
    this.currentHandPlace = name;
    const place = HAND_PLACES[name];
    if (name === 'off') return;
    const uid = (scene.localUser && scene.localUser.uid) || (window.user && window.user.id);
    if (place.attach !== undefined && (!uid || typeof scene.LegacyAttachObject !== 'function')) {
      console.warn('[Core] The local player or LegacyAttachObject is missing, so no hand controls.');
      return;
    }
    const front = name === 'front' ? await this.handFrontPose() : null;
    if (!current()) return;
    if (name === 'front' && !front) {
      this.showToast("Couldn't tell where you are, so the hand controls aren't in front of you. Move a little and choose In Front again.", 6000);
      return;
    }
    root = await this.makeObject('FireVPlayer_HandControls', front || {});
    if (!current()) { this.destroyObject(root); return; }
    this.handControls = root;
    // The buttons lie flat, facing out of the wrist (or toward the player). On the wrists the
    // hand-controls-position and hand-controls-rotation settings change where, mirrored for the right.
    let position = place.position || [0, 0, 0], rotation = place.rotation || [0, 0, 0];
    if (name === 'left' || name === 'right') {
      const mirror = name === 'right';
      const p = this.vec3(this.params['hand-controls-position'], null);
      const r = this.vec3(this.params['hand-controls-rotation'], null);
      if (p) position = mirror ? [-p[0], p[1], p[2]] : p;
      if (r) rotation = mirror ? [r[0], -r[1], -r[2]] : r;
    }
    // Each step checks the build is still wanted, so nothing is added to, shown or hidden on
    // controls that were removed meanwhile (the client fails on objects that are gone).
    const alive = () => !stale();
    const wrapper = await this.makeObject('FireVPlayer_HandWrapper', {
      parent: root,
      position: this.toVector3(position),
      rotation: this.toVector3(rotation),
      scale: new BS.Vector3(place.scale, place.scale, place.scale)
    });
    // The show/hide button on the left, then the volume row on top and the playback row under it.
    // Reload is at the far end from Volume Up, so reaching for the volume doesn't reload the screen.
    if (stale()) return;
    const group = await this.makeObject('FireVPlayer_HandButtons', { parent: wrapper });
    if (stale()) return;
    const toggle = await this.setupSwapButton(wrapper, 'HandToggle', new BS.Vector3(-1.0, 0.175, -0.3),
      { show: this.params["data-controls-show-icon-url"], hide: this.params["data-controls-hide-icon-url"] },
      () => this.toggleHandControls(), 0.36, alive);
    if (!toggle || stale()) return;
    this.handToggleButton = toggle;
    this.handButtonGroup = group;
    this.showHandButtons();
    const buttons = [
      ['Mute', -0.38, 0.4, "data-mute-icon-url", () => this.mute()],
      ['VolumeDown', 0, 0.4, "data-vol-down-icon-url", () => this.volume(false)],
      ['VolumeUp', 0.38, 0.4, "data-vol-up-icon-url", () => this.volume(true)],
      ['Reload', -0.57, -0.05, "data-reload-icon-url", () => this.reloadScreen()],
      ['SkipBack', -0.19, -0.05, "data-skip-backward-icon-url", () => this.sendBrowserMessage({path: Commands.SKIP_BACK})],
      ['SkipForward', 0.19, -0.05, "data-skip-forward-icon-url", () => this.sendBrowserMessage({path: Commands.SKIP_FORWARD})],
      ['Playlist', 0.57, -0.05, "data-playlist-icon-url", () => this.openPlaylist('front')]
    ].filter(([button]) => button !== 'Playlist' || this.params['hand-controls-playlist'] !== 'false');
    for (const [button, x, y, icon, callback] of buttons) {
      if (stale()) return;
      // Just off the wrist, toward -Z: the side a button is seen from.
      const at = new BS.Vector3(x, y, -0.3);
      const click = () => { Promise.resolve(callback()).catch(() => {}); };
      if (button === 'Mute') {
        // Shows Unmute while muted, like the one under the screen.
        const mute = await this.setupSwapButton(group, 'HandMute', at,
          { mute: this.params[icon], unmute: this.params["data-unmute-icon-url"] }, click, 0.36, alive);
        if (!mute || stale()) return;
        this.handMuteButton = mute;
        this.updateScreenButtons();
      } else {
        await this.makeIconButton(`FireVPlayer_Hand${button}`, group, at, 0.36, this.params[icon], click, undefined, alive);
      }
    }
    // The volume bar under the buttons (see handVolumeStep).
    const blocks = [];
    for (let k = 1; k <= HAND_VOLUME_STEPS; k++) {
      if (stale()) return;
      const x = -0.68 + (k - 1) * 1.36 / (HAND_VOLUME_STEPS - 1);
      const block = await this.makeBlock(`FireVPlayer_HandVolume${k}`, group, new BS.Vector3(x, -0.39, -0.3), 0.125, 0.13,
        this.handVolumeColour(false), () => this.handVolumeStep(k), alive);
      if (stale()) return;
      blocks.push(block);
    }
    this.handVolumeBlocks = blocks;
    this.updateHandVolume();
    if (stale()) return;
    if (place.attach === undefined) {
      console.log('[Core] Hand controls put in front of the player.');
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
    if (stale()) return;
    await scene.LegacyAttachObject(root, uid, place.attach);
    console.log(`[Core] Hand controls attached: ${place.label}.`);
    // Where the hand is, for opening the panel the way the player is looking.
    if (name === 'left' || name === 'right') this.watchWorldPose(root, 'handPose');
  }
  // A world position and rotation just in front of the player, a little below their eyes, tilted
  // back to face them (Unity axes). Waits a few seconds for the head to report, as just after
  // joining it may not have yet.
  async handFrontPose() {
    let head = await this.freshHeadPose();
    for (let k = 0; k < 10 && !(head && head.position && head.rotation); k++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      head = this.headPose();
    }
    if (!head || !head.position || !head.rotation) return null;
    const q = head.rotation;
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    if (Math.abs(fx) + Math.abs(fz) < 1e-6) return null;
    const yaw = Math.atan2(fx, fz);
    const d = 0.55;
    // pose-update's height is about the floor on Quest (see the panel's frontPose).
    const frontHeight = parseFloat(this.params['playlist-panel-front-height']);
    const y = head.source === 'pose-update' ? head.position.y + (Number.isFinite(frontHeight) ? frontHeight : 1.4) - 0.3 : head.position.y - 0.3;
    return {
      position: new BS.Vector3(head.position.x + Math.sin(yaw) * d, y, head.position.z + Math.cos(yaw) * d),
      rotation: new BS.Vector3(30, yaw * 180 / Math.PI, 0)
    };
  }
  // Folded away, the hand controls are just the show/hide button. Remembered on this device.
  handControlsCollapsed() {
    try { return localStorage.getItem(HAND_COLLAPSED_PREF_KEY) === 'true'; } catch (e) { return false; }
  }
  toggleHandControls() {
    const collapsed = !this.handControlsCollapsed();
    try { localStorage.setItem(HAND_COLLAPSED_PREF_KEY, String(collapsed)); } catch (e) {}
    this.showHandButtons();
  }
  showHandButtons() {
    const collapsed = this.handControlsCollapsed();
    this.setActive(this.handButtonGroup, !collapsed);
    this.showSwapButton(this.handToggleButton, collapsed ? 'show' : 'hide');
  }
  removeHandControls() {
    this.handPose = null;
    this.handMuteButton = null;
    this.handVolumeBlocks = null;
    this.handToggleButton = null;
    this.handButtonGroup = null;
    if (!this.handControls) return;
    console.log('[Core] Removing the hand controls.');
    this.destroyObject(this.handControls);
    this.handControls = null;
  }

  // The hand controls' volume bar: HAND_VOLUME_STEPS blocks, each setting this viewer's volume to
  // its share of 100 (the fifth of ten: 50), and unmuting. The first, pressed again at its own
  // volume or below while not muted, turns it right down. The blocks up to the volume are lit in the panel's accent (grey while muted).
  // A second press of the same block within VOLUME_SAME_PRESS_MS is the same press arriving twice
  // (pointer and trigger), as in volumeStep, so it is ignored: otherwise the first
  // block's second delivery, finding the volume already down, would turn it back up.
  handVolumeStep(k) {
    const now = Date.now();
    const last = this.handVolumePress;
    if (last && last.k === k && now - last.at < VOLUME_SAME_PRESS_MS) return;
    const per = 100 / HAND_VOLUME_STEPS;
    const v = Math.round(k * per);
    // Muted: any block unmutes, at its volume (the first doesn't turn it down instead, which
    // would leave it muted at 0).
    const muted = this.params.mute == 'true';
    const volume = !muted && k === 1 && this.params.volume > 0 && this.params.volume <= v ? 0 : v;
    this.handVolumePress = { k, at: now };
    if (muted) {
      this.params.mute = 'false';
      this.sendBrowserMessage({path: Commands.MUTE, data: this.params.mute});
      this.updateScreenButtons();
    }
    this.setOwnVolume(volume);
  }
  handVolumeColour(lit, muted) {
    if (!lit) return new BS.Vector4(0.22, 0.22, 0.24, 1);
    return muted ? new BS.Vector4(0.55, 0.55, 0.58, 1) : this.accentTint();
  }
  updateHandVolume() {
    const blocks = this.handVolumeBlocks;
    if (!blocks || typeof BS === 'undefined') return;
    const lit = Math.round(this.params.volume / (100 / HAND_VOLUME_STEPS));
    const muted = this.params.mute === 'true';
    blocks.forEach((go, i) => {
      const on = i < lit;
      const look = `${on}:${on && muted}:${this.playlistPanel && this.playlistPanel.accent}`;
      if (!go || go.destroyed || !go.fvpMaterial || go.fvpLook === look) return;
      go.fvpLook = look;
      try { go.fvpMaterial.color = this.handVolumeColour(on, muted); } catch (e) {}
    });
  }
  // A block of one colour for the hand controls' volume bar: a white rounded picture
  // (world-icons/VolumeBlock.png) tinted by its material, as the icons are by pressLook, seen from
  // -Z and pressed like an icon button when `onClick` is given. Stops early once `alive` says the
  // build is no longer wanted, as makeIconButton does.
  async makeBlock(name, parent, position, width, height, colour, onClick, alive) {
    const go = await this.makeImage(name, parent, position, width, height, this.assetUrl('world-icons/VolumeBlock.png'), { layer: LAYER_UI, alive });
    if (alive && !alive()) return go;
    try { if (go.fvpMaterial) go.fvpMaterial.color = colour; } catch (e) {}
    if (!onClick) return go;
    await this.addColliderBox(go, new BS.Vector3(width, height, 0.01), true);
    go.On('click', () => {
      if (this.blocked) return;
      onClick();
    });
    return go;
  }

  // One of the buttons under the screen, with an optional label below it.
  async setupButton(playlistContainer, name, xOffset, iconUrl, callback, text) {
    const holder = await this.makeObject(`FireVPlayer_Button${name}`, { parent: playlistContainer, position: new BS.Vector3(xOffset, 0, 0) });
    await this.makeIconButton(`FireVPlayer_Button${name}Icon`, holder, new BS.Vector3(0, 0, 0), 0.2, iconUrl, callback);
    // Just in front of the icon (toward -Z, the side it's seen from), below it.
    const label = text ? await this.makeButtonLabel(name, holder, text) : null;
    return { holder, label };
  }

  generateGuestUser() {
    const id = this.getUniquId();
    window.user = {id, name: "Guest " + id};
    localStorage.setItem('user', JSON.stringify(window.user));
  }
  getUniquId() {
    return (Math.random() + 1).toString(36).substring(7);
  }
  parseParams(currentScript) {
    this.currentScript = currentScript;
    this.params = {};
    if (this.currentScript) {
      this.createdElements.push(this.currentScript);
    }
    this.setOrDefault("position", "0 0 0");
    this.setOrDefault("rotation", "0 0 0");
    this.setOrDefault("scale", "1 1 1");
    const yScale = Number(this.params.scale.split(" ")[1]);
    this.setOrDefault("singer-button-position", `0 ${-yScale*0.335} 3`);
    this.setOrDefault("singer-button-rotation", "-30 180 0");
    // "world": the singer button's position and rotation are world values (set by snippet.js),
    // not offsets from the buttons.
    this.setOrDefault("singer-button-space", "");
    // Where karaoke's Singers button opens the panel, in the world; empty: just above the button.
    this.setOrDefault("singer-panel-position", "");
    this.setOrDefault("singer-panel-rotation", "");
    this.setOrDefault("button-position", `0 0 0`);
    this.setOrDefault("button-rotation", `0 0 0`);
    this.setOrDefault("button-scale", `1 1 1`);
    // Whether a row has the Playlist (Singers) button: button-playlist for the first row,
    // button-2-playlist and so on for the others, each on its own. Without it there's a gap where
    // it was, so the rows' other buttons stay in the same places.
    this.setOrDefault("button-playlist", 'true');
    // More copies of the button row: button-2-position (and -rotation, -scale), button-3-..., by
    // consecutive numbers. A row is made when its position is set (empty or "0 0 0" is not set,
    // as Unity shows an unset one as 0 0 0); the numbers stop at the first one that isn't.
    this.extraButtonRowNumbers = [];
    for (let n = 2; n < 100; n++) {
      this.setOrDefault(`button-${n}-position`, '');
      const pos = String(this.params[`button-${n}-position`] || '').trim();
      const v = this.vec3(pos, null);
      if (!v || (v.every(x => x === 0) && !this.positionIsSet(`button-${n}-position`))) { delete this.params[`button-${n}-position`]; break; }
      this.setOrDefault(`button-${n}-rotation`, '0 0 0');
      this.setOrDefault(`button-${n}-scale`, '1 1 1');
      this.setOrDefault(`button-${n}-playlist`, 'true');
      // Where this row's Playlist button opens the panel (see PlaylistPanel.fixedPlace); empty:
      // where the first row's does.
      this.setOrDefault(`playlist-panel-${n}-position`, '');
      this.setOrDefault(`playlist-panel-${n}-rotation`, '');
      this.extraButtonRowNumbers.push(n);
    }
    this.setOrDefault("box-trigger-enter-enabled", 'false');
    this.setOrDefault("box-trigger-exit-enabled", 'false');
    this.setOrDefault("box-trigger-position", '0 0 0');
    this.setOrDefault("box-trigger-rotation", '0 0 0');
    this.setOrDefault("box-trigger-scale", '1 1 1');
    this.setOrDefault("resolution", '1600');
    // Altspace: "auto" draws the screen from the space page's own browser where the client allows
    // it (see claimSpaceSurface), "false" always opens a browser for it.
    this.setOrDefault("space-screen", 'auto');
    // The world video player's size for files (native-video.js); empty matches the browser.
    this.setOrDefault("native-screen-size", '');
    // YouTube on the world's video player (youtube-native.js) instead of the browser: on by default
    // in snippets (snippet.js), off by default on the old script tag.
    this.setOrDefault("youtube-native", this.currentScript && this.currentScript.snippet ? 'true' : 'false');
    // "false": no PO-token try after YouTube's bot check in YouTube lookups (yt-resolve.js potRetry).
    this.setOrDefault("youtube-po-token", 'true');
    // "true": after YouTube's bot check, the log says which ways of asking YouTube it refuses
    // (youtube-native.js testBlock). Off: it's more asks from a connection YouTube already distrusts.
    this.setOrDefault("youtube-block-test", 'false');
    this.setOrDefault("one-for-each-instance", "false");
    // The longest a new playlist track waits for every screen to load it, in seconds (0: no wait).
    this.setOrDefault("ready-delay", '8');
    // How long in-world changes to the playlist last once nobody is in the room, in hours (or
    // "30m", "1d"); empty: as long as the server keeps rooms (a week). See server/app.js resetAfterMs.
    this.setOrDefault("playlist-reset-after", '');
    // The room. Pages the player opens get the finished room in their address (?instance=). Only
    // those pages (on the player's own server) take it from there: a space's own address can have
    // ?instance= too (a private copy of the space), and that's already part of the room.
    const ownPage = !!this.hostUrl && location.host === this.hostUrl;
    const roomFromAddress = ownPage && !this.currentScript.getAttribute('instance') && this.urlParams.has('instance');
    this.roomFromAddress = roomFromAddress;
    if (ownPage) this.setOrDefault("instance", "");
    else this.params.instance = this.currentScript.getAttribute('instance') || '';
    if (!roomFromAddress) this.setRoom(this.params.instance);
    // A page the player opens gets the room's old code too, so whichever page joins first copies it.
    else {
      this.params['legacy-instance'] = this.urlParams.get('legacy-instance') || '';
      // The world's room without the instance's part (joinInstanceRoom), for saved lists.
      // The space page sends it (worldRoomQuery); without it (an older page), the instance's part
      // is the room's ending, which joinInstanceRoom adds last.
      this.params['world-instance'] = this.urlParams.has('world-instance') ? this.urlParams.get('world-instance')
        : String(this.params.instance || '').replace(/ (?:private|event):\S+$/, '');
      // And its old code, which a private instance's page isn't sent: what follows " room:" in the
      // world's room, as the server reads it (server/app.js createVideoPlayer). Not in Unity play
      // mode, whose rooms (" snippet:") have no old code.
      const world = this.params['world-instance'], at = world.indexOf(' room:');
      this.params['world-legacy-instance'] = this.params['legacy-instance'] || this.urlParams.get('world-legacy-instance')
        || (at !== -1 && world.indexOf(' snippet:') === -1 ? world.slice(at + 6) : '');
    }
    this.setOrDefault("playlist", "");
    this.setOrDefault("volume", '40');
    this.setOrDefault("mute", 'false');
    this.setOrDefault("captions", 'true');
    // Shows the screen page's size, zoom and pixel ratio on the screen, for checking its fit.
    this.setOrDefault("screen-debug", 'false');
    this.setOrDefault("untrusted-links", 'false');
    this.setOrDefault("mature-links", 'false');
    this.setOrDefault("is3d", 'false');
    this.setOrDefault("announce", 'true');
    this.setOrDefault("announce-four-twenty", 'false');
    // Optional buttons in the row under the screen: Reload (this viewer's screen) and Play/Pause
    // (only the host sees it). "false" leaves the row as it was before them.
    this.setOrDefault("reload-button", 'true');
    this.setOrDefault("play-pause-button", 'true');
    this.setOrDefault("hand-controls", 'false');
    // Where the hand buttons start: auto (left wrist in VR, big view corner on desktop), left, right,
    // view, big-corner, corner, front or off. Each viewer can choose another in the panel (HAND_PLACES).
    // The wrists are for VR and the corners for desktop: a place the viewer can't see is auto for them.
    this.setOrDefault("hand-controls-place", 'auto');
    // Fine-tunes where the hand buttons sit on the wrist, in the left hand's own Unity axes
    // (mirrored for the right): "x y z" metres and "x y z" degrees. Empty uses the built-in layout.
    this.setOrDefault("hand-controls-position", '');
    this.setOrDefault("hand-controls-rotation", '');
    // Whether the hand controls have the Playlist (Singers) button.
    this.setOrDefault("hand-controls-playlist", 'true');
    this.setOrDefault("playlist-panel-front-height", '1.4');
    this.setOrDefault("mip-maps", '1');
    this.setOrDefault("spatial", 'true');
    this.setOrDefault("geometry", "false");
    this.setOrDefault("spatial-min-distance", '5');
    this.setOrDefault("spatial-max-distance", '40');
    // "false" hides the "(spatial) vol" notices as the volume fades with distance (see player.js setVolume).
    this.setOrDefault("spatial-toasts", 'true');
    // true = 3D sound from the screen, false = 2D in both ears, and where the sound comes from ("x y z", empty: the screen).
    this.setOrDefault("audio-3d", 'true');
    this.setOrDefault("audio-position", '');
    this.setOrDefault("audio-position-left", '');
    this.setOrDefault("audio-position-right", '');
    this.setOrDefault("youtube", "https://www.youtube.com/watch?v=GiwStUzx8fg");
    this.setOrDefault("start", '0');
    // In-world playlist panel (new SDK), in the same A-Frame units as "position"/"rotation".
    // playlist-panel-position places it in the world, and playlist-panel-rotation is then a world
    // rotation (empty = the screen's). Otherwise offset/rotation are relative to the screen, and an
    // empty offset puts it just right of the screen.
    this.setOrDefault("playlist-ui", 'auto');
    this.setOrDefault("playlist-panel-position", '');
    this.setOrDefault("playlist-panel-offset", '');
    this.setOrDefault("playlist-panel-rotation", '');
    this.setOrDefault("playlist-panel-scale", '1');

    // Saved playlists for the Lists view: comma separated YouTube playlists and list links.
    this.setOrDefault("playlists", "");
    // The quick options under karaoke's search, comma separated: words each adds to the search,
    // and "silence", which searches for a silent track. Empty: the default list; "none": no options.
    this.setOrDefault("karaoke-search-options", "");
    this.karaokeSearchOptions = this.parseSearchOptions(this.params["karaoke-search-options"]);

    if (this.params.playlist) {
      // A YouTube playlist, or a link to a list of links (a .txt or .m3u file, a Google Doc, a
      // Drive folder, an archive.org item), which the server reads.
      const extractedId = this.getPlaylistId(this.params.playlist) || this.getListLink(this.params.playlist);
      if (!extractedId) {
        console.warn(`Could not extract a valid playlist ID or list link from provided playlist parameter: "${this.params.playlist}". It will be ignored.`);
      }
      this.params.playlist = extractedId || "";
    }
    
    this.params.volume = Number(this.params.volume);
    this.params['mip-maps'] = Number(this.params['mip-maps']);
    this.tempVolume = Math.round(this.params.volume * Core.volumeShare().scale);
    this.params.mute = this.params.mute === 'true' ? 'true' : 'false';
    // Closed captions, for this viewer only. The setting is the default; loadCaptionsPref() and
    // setCaptions() change it.
    this.captions = String(this.params.captions).toLowerCase() !== 'false';
    // Links from any site (video files, streams) besides YouTube, Twitch and Vimeo. Off unless the
    // world's owner turns it on, as those links aren't moderated.
    this.allowUntrusted = String(this.params["untrusted-links"]).toLowerCase() === 'true';
    // Titles for adults from Tubi (R, TV-MA, not rated) and the Internet Archive (its adult films).
    // Off unless the world's owner turns it on, as neither site asks for a viewer's age. Links from
    // any site turn it on too: a file from anywhere has no rating to check, so they'd get round it.
    this.allowMature = String(this.params["mature-links"]).toLowerCase() === 'true' || this.allowUntrusted === true;
    if(this.params["one-for-each-instance"] === "true" && window.user && window.user.instance) {
        this.params.instance += window.user.instance;
        // The old room had the same ending (it was the code and this), so the server can match it.
        if (this.params['legacy-instance']) this.params['legacy-instance'] += window.user.instance;
    }
  }
  /**
   * The room (instance) for this space, from the world's room code:
   * - no code: the space's address, as before;
   * - a code: the space's address and the code, so spaces that happen to pick the same code
   *   don't share a playlist;
   * - "shared:<code>": the code alone, the same room in every world that uses it (how every code
   *   worked before), for linking worlds on purpose.
   * Unity play mode has the same localhost address for every creator, so there the snippet's own
   * id (BSSnippet's per-placement id) is added too, giving each project its own room.
   * `legacy-instance` is the room this code used before, which the server copies a saved
   * playlist from the first time the new room is used.
   * @param {string} code - The world's room code (`room` on the snippet, `instance` on the script tag).
   */
  setRoom(code) {
    code = String(code || '').trim();
    let room = location.href, legacy = '';
    if (/^shared:/i.test(code)) room = code.slice(7).trim() || location.href;
    else if (code) { room = `${location.href} room:${code}`; legacy = code; }
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
    const placement = local && this.currentScript.getAttribute('placement-id');
    if (placement) { room += ` snippet:${placement}`; legacy = ''; }
    this.params.instance = room;
    this.params['legacy-instance'] = legacy;
  }
  /**
   * Gives a private instance, or an event's instance, a room of its own: the space's room with
   * " private:<key>" (or " event:<id>") after it. The app strips the query from a space's
   * address, so every instance of a world has the same address, and a private instance's creator
   * (a space admin only in there) could otherwise Admin Take Over the public instance's playlist.
   * The room is joined a moment after the page loads, so this waits for it (scene.GetRoomInfo, or
   * the "instances" "room" host-ext event). An app without private instances answers
   * app_unavailable and keeps the space's room, as does one without GetRoomInfo: the SDK added
   * private instances and GetRoomInfo together, so an app without it has no private instances. If the room never comes, the space's room is
   * kept too, but Admin Take Over is refused (see adminTakeOver), as this may be a private one.
   */
  /** For a page the player opens in a private or event instance: the world's own room (see above). */
  worldRoomQuery() {
    if (!this.instanceRoomJoined) return '';
    return `&world-instance=${encodeURIComponent(this.params['world-instance'] || '')}`
      + `&world-legacy-instance=${encodeURIComponent(this.params['world-legacy-instance'] || '')}`;
  }
  async joinInstanceRoom() {
    this.instanceRoomUnknown = false;
    if (this.roomFromAddress || this.instanceRoomJoined) return;
    const scene = this.banterScene();
    if (!scene || typeof scene.GetRoomInfo !== 'function') return;
    const info = await new Promise(resolve => {
      let done = false, poll = null, giveUp = null, off = null;
      const finish = v => {
        if (done) return;
        done = true;
        clearInterval(poll);
        clearTimeout(giveUp);
        try { if (off) off(); } catch (e) {}
        resolve(v);
      };
      const take = r => {
        if (!r) return;
        if (r.ok === false && r.error !== 'loading' && r.error !== 'unavailable') return finish(r);
        if (r.roomKind) finish(r);
      };
      const ask = () => {
        if (this.destroyed) return finish(null);
        try {
          // GetRoomInfo resolves through the app; never wait on it longer than the poll.
          Promise.race([scene.GetRoomInfo(), new Promise(r => setTimeout(r, 3000))])
            .then(take, e => console.warn('[Core] GetRoomInfo failed:', e));
        } catch (e) {
          console.warn('[Core] GetRoomInfo failed:', e);
        }
      };
      const onRoom = e => {
        const d = e && e.detail;
        if (d && d.command === 'instances' && d.evt === 'room') take(Object.assign({ ok: true }, d.data));
      };
      // The timers first, so a finish() from the first ask() or the listener (a player removed
      // meanwhile) clears them, rather than their being made after it and never cleared.
      poll = setInterval(ask, 2000);
      giveUp = setTimeout(() => finish(null), INSTANCE_ROOM_WAIT_MS);
      try {
        if (typeof scene.On === 'function') {
          const r = scene.On('host-ext', onRoom);
          off = typeof r === 'function' ? r : () => scene.removeEventListener && scene.removeEventListener('host-ext', onRoom);
        } else if (typeof scene.addEventListener === 'function') {
          scene.addEventListener('host-ext', onRoom);
          off = () => scene.removeEventListener('host-ext', onRoom);
        }
      } catch (e) {}
      ask();
    });
    if (this.destroyed) return;
    if (!info) {
      this.instanceRoomUnknown = true;
      console.warn("[Core] The app didn't say which instance this is, so using the world's room. Admin Take Over is off until the page reloads.");
      return;
    }
    if (info.ok === false) {
      if (info.error !== 'app_unavailable' && info.error !== 'not_a_world') {
        this.instanceRoomUnknown = true;
        console.warn('[Core] Could not tell which instance this is:', info.error, info.message, "- using the world's room; Admin Take Over is off.");
      }
      return;
    }
    // Not the private instance's key: it lets anyone in, and logs can be shared.
    console.log('[Core] Room kind:', info.roomKind, info.isPrivateInstance ? `(private instance${info.key ? ', key [redacted]' : ', no key'})` : info.isEventInstance ? `(event ${info.eventsV2Id})` : '');
    let suffix = '';
    if (info.isPrivateInstance || info.roomKind === 'private') {
      if (!info.key) {
        this.instanceRoomUnknown = true;
        console.warn("[Core] A private instance without a key: using the world's room; Admin Take Over is off.");
        return;
      }
      suffix = ` private:${String(info.key).replace(/\s+/g, '')}`;
    } else if (info.isEventInstance || info.roomKind === 'event') {
      const id = String(info.eventsV2Id || info.key || '').replace(/\s+/g, '');
      if (!id || id === '0') {
        this.instanceRoomUnknown = true;
        console.warn("[Core] An event's instance without an id: using the world's room; Admin Take Over is off.");
        return;
      }
      suffix = ` event:${id}`;
    }
    if (!suffix) return;
    this.instanceRoomJoined = true;
    // The world's own room, for what a viewer keeps across instances (saved lists).
    this.params['world-instance'] = this.params.instance;
    this.params.instance += suffix;
    // Only the world's room copies a saved playlist from the code's old room; this one starts new.
    // The old code is kept apart for the lists a viewer saved under it (playlist-panel.js).
    this.params['world-legacy-instance'] = this.params['legacy-instance'];
    this.params['legacy-instance'] = '';
  }

  // karaoke-search-options as a list (see parseParams): each entry trimmed, repeats left out.
  parseSearchOptions(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return DEFAULT_KARAOKE_SEARCH_OPTIONS.slice();
    if (text.toLowerCase() === 'none') return [];
    const seen = new Set();
    return text.split(',').map(s => s.trim().replace(/\s+/g, ' ')).filter(s => {
      const key = s.toLowerCase();
      if (!s || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  // Whether a "0 0 0" button position was set on purpose: snippet.js says so when an offset from
  // the screen (controls-follow-screen) lands exactly at the world's origin.
  positionIsSet(attr) {
    const src = this.currentScript;
    try { return !!(src && typeof src.getAttribute === 'function' && src.getAttribute(`${attr}-is-set`) === 'true'); } catch (e) { return false; }
  }
  setOrDefault(attr, defaultValue) {
    const value = this.currentScript.getAttribute(attr);
    // A true/false setting from a snippet checkbox may come as "True"/"False", or empty when it's
    // unticked. Empty must mean false here, not the default, or unticking a box that's on by
    // default (spatial) would do nothing.
    if (defaultValue === 'true' || defaultValue === 'false') {
      const v = String(value == null ? '' : value).trim().toLowerCase();
      if (v === 'true' || v === 'false') { this.params[attr] = v; return; }
      if (value != null && v === '') { this.params[attr] = 'false'; return; }
    }
    this.params[attr] = value || (this.urlParams.has(attr) ? this.urlParams.get(attr) : defaultValue);
  }
  setupWebsocket(type, messageCallback, connectedCallback, closeCallback){
    return new Promise(resolve => {
      if (this.destroyed) return resolve();
      const ws = this.ws = new WebSocket(`${this.getWsProtocol()}://${this.hostUrl}/`);
      let reconnecting = false;
      let answered = false; // this connection's server answers heartbeats
      let heard = false; // anything has come on this connection
      const reconnect = () => {
        if (reconnecting) return;
        reconnecting = true;
        clearInterval(this.heartbeatTimer);
        clearTimeout(this.silenceTimer);
        this.roomJoined = false; // until the room's initial-sync on the next connection (see sendUnavailable)
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          if (this.destroyed) return;
          if(closeCallback) {
            closeCallback();
          }
          this.setupWebsocket(type, messageCallback, connectedCallback, closeCallback);
        }, 1000);
      };
      ws.onopen = (event) => {
        console.log("Websocket connected!");
        resolve();
        connectedCallback();
        this.sendMessage({path: Commands.SET_WS_TYPE, data: type})
        // A connection can die without closing (the server restarted behind a proxy, a network
        // change): sending still works, but nothing comes back, so the page shows an old room and
        // its controls do nothing. The server answers a heartbeat at once; with nothing heard for
        // HEARTBEAT_DEAD_MS this one is dropped and a new one made. Only once this server has
        // answered one on this connection, so a server without heartbeats doesn't have its pages
        // reconnect forever, or while nothing at all has come (every server answers joining). The
        // first heartbeat goes now, so its answer comes with the room's and a connection that dies
        // straight after is still noticed.
        this.lastHeard = performance.now();
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (this.ws !== ws) { clearInterval(this.heartbeatTimer); return; }
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ path: Commands.HEARTBEAT }));
        }, HEARTBEAT_EVERY_MS);
        // Its own timer, due HEARTBEAT_DEAD_MS after the last thing heard (not at the next
        // heartbeat, up to HEARTBEAT_EVERY_MS later): when it comes due with something heard since,
        // it waits again for the rest.
        const checkSilence = () => {
          if (this.ws !== ws) return;
          const quiet = performance.now() - this.lastHeard;
          if (quiet >= HEARTBEAT_DEAD_MS && (answered || !heard)) {
            console.warn(`[Core] Nothing from the server for ${Math.round(quiet / 1000)}s, so connecting again.`);
            ws.onclose = null;
            ws.onmessage = null;
            try { ws.close(); } catch (e) {}
            reconnect();
            return;
          }
          // Not yet due, or an older server (heard, but no heartbeat answer): looked at again later.
          this.silenceTimer = setTimeout(checkSilence, quiet < HEARTBEAT_DEAD_MS ? Math.max(1000, HEARTBEAT_DEAD_MS - quiet) : HEARTBEAT_DEAD_MS);
        };
        clearTimeout(this.silenceTimer);
        this.silenceTimer = setTimeout(checkSilence, HEARTBEAT_DEAD_MS);
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ path: Commands.HEARTBEAT }));
      };
      ws.onmessage = (event) => {
        this.lastHeard = performance.now();
        heard = true;
        if(typeof event.data === 'string'){
          if (event.data === HEARTBEAT_REPLY) { answered = true; return; }
          messageCallback ? messageCallback(event.data) : this.parseMessage(event.data);
        }
      }
      ws.onclose =  (event) => {
        console.log("Websocket closed...");
        reconnect();
      };
    });
  }
  connected() {
    return this.ws && this.ws.readyState === WebSocket.OPEN;
  }
  sendMessage(msg){
    msg.u = window.user;
    if(this.connected()) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }
  recieveBrowserMessage(msg) {
    if(msg.id && this.browserAcks && this.browserAcks[msg.id]) {
      this.browserAcks[msg.id]();
      delete this.browserAcks[msg.id];
    }else{
      switch(msg.path) {
        case Commands.ERROR:
          if (msg.data && msg.data.preview) this.notifyListeners(msg);
          break;
        case Commands.TUBI_STREAM:
          this.answerTubiStream(msg.data);
          break;
        case Commands.CAPTION_TRACKS:
          this.embedCaptionTracks(msg.data);
          break;
        case Commands.NEEDS_CLICK: {
          // Only from the space-page screen showing this link: a BS Browser screen can be clicked already.
          const link = msg.data && String(msg.data.link || '');
          if (this.youtubeNeedsClick || !this.browser || !this.browser.surface || !link || link !== this.currentLink()) break;
          if (!(window.MediaSources && MediaSources.youtubeId(link))) break;
          this.youtubeGetsClickableScreen();
          break;
        }
        case Commands.BROWSER_YOUTUBE_STUCK:
          this.browserYouTubeStuck(msg.data && String(msg.data.link || ''), {
            embed: !!(msg.data && msg.data.embed === true),
            unavailable: !!(msg.data && msg.data.unavailable === true),
            title: msg.data && typeof msg.data.title === 'string' ? msg.data.title.slice(0, 200) : ''
          });
          break;
        case Commands.SCREEN_LOG: {
          // The screen page's console isn't the one a viewer watches: its notable lines come here.
          const text = `[Screen] ${String((msg.data && msg.data.text) || '').slice(0, 500)}`;
          if (msg.data && msg.data.warn) console.warn(text); else console.log(text);
          // One a viewer should see (the page shows it on the screen itself): on the panel too.
          const notice = msg.data && typeof msg.data.notice === 'string' ? msg.data.notice.slice(0, 300) : '';
          if (notice && this.playlistPanel) this.playlistPanel.setStatus(notice, NOTICE_MS);
          break;
        }
      }
    }
  }
  // Closed captions are per viewer: each person's screen is their own browser. Each visit starts
  // with the room's choice (the snippet's captions): a viewer's own CC choice lasts for the visit
  // only. Older versions remembered it on the device, which then overrode a room that had them
  // off, so that is cleared.
  loadCaptionsPref() {
    try { localStorage.removeItem(CAPTIONS_PREF_KEY); } catch (e) {}
    return this.captions;
  }
  setCaptions(on) {
    if (this.blocked) return;
    this.captions = !!on; // for this visit (see loadCaptionsPref)
    Promise.resolve(this.sendBrowserMessage({ path: Commands.CAPTIONS, data: this.captions })).catch(() => {});
    this.showToast(this.captions ? 'Captions on' : 'Captions off');
  }
  // noAck: for a message the page doesn't send back, so no answer is waited for.
  sendBrowserMessage(msg, noAck){
    if(!window.isBanter) {
      return;
    }
    this.browserAcks = this.browserAcks || {};
    msg.u = window.user;
    msg.i = this.params.instance;
    msg.id = this.getUniquId();
    msg.km = !!this.isKaraoke; // the current mode, which can change in world
    msg.cc = this.captions !== false; // this viewer's closed captions setting
    // While a file plays on the world's video player there is no browser page: it takes these.
    if (this.nativeScreen) {
      this.nativeScreen.handle(msg);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      if(this.browser) {
        // Without an answer to wait for, done once it has gone (or failed to go).
        if (!noAck) this.browserAcks[msg.id] = resolve;
        let sent = false;
        try { sent = this.runBrowserActions([{actionType: "postmessage", strParam1: JSON.stringify(msg)}]) !== false; } catch (e) {
          delete this.browserAcks[msg.id];
          reject(e);
          return;
        }
        if (!sent) { delete this.browserAcks[msg.id]; reject(new Error("The browser screen is gone.")); return; }
        if (noAck) resolve();
      }else{
        reject(new Error("Browser element not initialized. Cannot send message."));
      }
    });
  }
  makeAndAddElement(type, style, parent) {
    const element = document.createElement(type);
    // Pictures (thumbnails) are asked for without saying which page wants them: Bilibili's picture
    // server refuses ones asked for from other sites.
    if (type === 'img') element.referrerPolicy = 'no-referrer';
    Object.assign(element.style, style || {});
    (parent ? parent : document.body).appendChild(element);
    return element;
  }
  parseMessage(msg) {
    let json;
    try { json = JSON.parse(msg); } catch { return; }
    switch(json.path) {
      case Commands.ERROR:
        // Show the server's reason (e.g. a link this world doesn't allow), not just that it refused.
        console.error((json.data && json.data.message) || (typeof json.data === 'string' && json.data) || "I can't let you do that...");
        break;
      case Commands.SET_BLOCKED:
        this.setBlocked(json.data && json.data.blocked === true);
        break;
      case Commands.RESET_BROWSER:
        if(window.isBanter && this.browser) {
          // console.log("RESET_BROWSER", {"url": this.initialUrl});
          // The mode may have changed in world since the page first loaded.
          this.setBrowserUrl(this.browserUrl());
        }
        break;
      case Commands.ITEM_REMOVED:
        // Apply the removal directly to the in-world player's playlist state.
        if (this.player && this.player.playlist) {
          this.player.playlist.splice(json.data.index, 1);
          this.player.currentTrack = json.data.newCurrentTrack;
          console.log(`In-world player updated: Removed item at index ${json.data.index}, new current track ${json.data.newCurrentTrack}`);
        }
        break;
      case Commands.ITEM_APPENDED:
        if (this.player && this.player.playlist) {
          this.player.playlist.push(json.data.video);
          console.log(`In-world player updated: Appended item "${json.data.video.title}"`);
        }
        break;
      case Commands.ITEM_INSERTED:
        if (this.player && this.player.playlist) {
          // Insert the new video at the specified index.
          this.player.playlist.splice(json.data.index, 0, json.data.video);
          // The currentTrack index is not affected when inserting after the current song.
          console.log(`In-world player updated: Inserted item at index ${json.data.index}`);
        }
        break;
      case Commands.ITEM_MOVED:
        if (this.player && this.player.playlist) {
          const { oldIndex, newIndex, newCurrentTrack } = json.data;
          const [itemToMove] = this.player.playlist.splice(oldIndex, 1);
          this.player.playlist.splice(newIndex, 0, itemToMove);
          this.player.currentTrack = newCurrentTrack;
          console.log(`In-world player updated: Moved item from ${oldIndex} to ${newIndex}, new current track ${newCurrentTrack}`);
        }
        break;
      case Commands.ITEM_REPLACED:
        if (this.player && this.player.playlist) {
          const { index, newVideo } = json.data;
          if (this.player.playlist[index]) {
            this.player.playlist[index] = newVideo;
            console.log(`In-world player updated: Replaced item at index ${index}`);
          }
        }
        break;

      case Commands.STOP:
      case Commands.PLAYBACK_UPDATE:
        // Merge new data into the existing player state.
        // This is crucial because the in-world script shares this state object with the UI.
        this.player = Object.assign(this.player || {}, json.data.video);
        // A song from another play (one before a reconnect) goes; this play's is sent again.
        if (this.nowPlaying && this.nowPlaying.start !== this.player.lastStartTime) this.nowPlaying = null;
        // Joining while a karaoke song counts down to its start (a time below zero): when it
        // ends, as a track change sets it, so the world's video player waits too.
        if (json.data.type === 'initial-sync') {
          this.roomJoined = true;
          if (this.unsentUnavailable && this.unsentUnavailable.size) this.sendUnavailable();
          const video = json.data.video || {};
          const countdown = -Number(video.currentTime);
          this.countdownUntil = countdown > 0 && video.paused !== true ? performance.now() + countdown * 1000 : 0;
        }
        // The server's build (see server/version.js), shown in the panel. Older servers don't send it.
        if (typeof json.data.version === 'string') {
          const was = this.serverVersion;
          this.serverVersion = json.data.version;
          // A server updated since this page loaded its files: they still work together, but
          // the log says so, as it explains new things not being there.
          const FVP = window.FireVPlayer || {};
          if (was !== this.serverVersion && typeof FVP.realBuild === 'function' && FVP.realBuild(FVP.build) && FVP.build !== this.serverVersion) {
            console.log(`[Core] The server runs build ${this.serverVersion}; this page's files are from build ${FVP.build}.`);
          }
        }
        break;
      // Playlist mode: videos added while locked, waiting for the host. The host hears of new ones.
      case Commands.WAITING_VIDEOS:
        if (this.player && json.data && Array.isArray(json.data.waiting)) {
          const before = new Set((this.player.waiting || []).map(w => w.v && w.v.link));
          const added = json.data.waiting.filter(w => w.v && !before.has(w.v.link));
          this.player.waiting = json.data.waiting;
          const isHost = this.player.host && window.user && this.player.host.id === window.user.id;
          if (isHost && added.length) {
            const w = added[added.length - 1];
            this.showToast(`${w.name || 'Someone'} wants to add "${(w.v && w.v.title) || 'a video'}". Approve it in the playlist.`);
          }
        }
        break;
      case Commands.SINGER_LIST_UPDATED:
        if (this.player) {
          this.player.players = json.data.players;
          // The server now sends the list pre-sorted. The client should not re-sort it.
        }
        break;
      // Karaoke: keep the singer queue in step, for the Singers panel and the box trigger.
      case Commands.SINGER_ADDED:
        if (this.player && json.data && json.data.player) {
          if (!Array.isArray(this.player.players)) this.player.players = [];
          if (!this.player.players.some(p => p.id === json.data.player.id)) this.player.players.push(json.data.player);
        }
        break;
      case Commands.SINGER_REMOVED:
        if (this.player && Array.isArray(this.player.players) && json.data) {
          this.player.players = this.player.players.filter(p => p.id !== json.data.userId);
        }
        break;
      case Commands.SINGER_MOVED:
        if (this.player && Array.isArray(this.player.players) && json.data) {
          const { oldIndex, newIndex } = json.data;
          const list = this.player.players;
          if (oldIndex >= 0 && oldIndex < list.length && newIndex >= 0 && newIndex < list.length) {
            const [moved] = list.splice(oldIndex, 1);
            list.splice(newIndex, 0, moved);
          } else {
            this.requestState();
          }
        }
        break;
      case Commands.AUTO_ADVANCE_STATE_CHANGED:
        if (this.player && json.data) this.player.autoAdvance = json.data.autoAdvance;
        break;
      case Commands.SYNC_TIME:
        json.volume = this.tempVolume;
        this.sendBrowserMessage(json);
        break;
      // The viewer's own skips and Auto Sync from their menu page, sent here while the world's
      // video player has the browser page's place (see the server's userScreens).
      case Commands.SKIP_FORWARD:
      case Commands.SKIP_BACK:
      case Commands.AUTO_SYNC:
        if (this.nativeScreen) this.nativeScreen.handle(json);
        break;
      case Commands.SET_BROWSER_URL:
        if(window.isBanter && this.browser) {
          // console.log("SET_BROWSER_URL", {"url": json.data.link});
          this.setBrowserUrl(json.data.link);
        }
        break;
      case Commands.CLICK_BROWSER:
        if(window.isBanter) {
          this.clickBrowser(json.data.x, json.data.y, json.data.fx, json.data.fy);
        }
        break;
      case Commands.SHOW_REPLACE_PROMPT:
        // This is a notification for the host in the 3D space to check their playlist UI.
        this.showToast("Video unavailable for a user. Check playlist to replace.", 5000);
        break;
      case Commands.SET_ABSOLUTE_VOLUME:
        this.setAbsoluteVolume(json.data);
        break;
      case Commands.SET_VOLUME_INCREMENT:
        this.setVolumeIncrement(json.data);
        break;
      case 'pause-state-changed':
        console.log("[CORE] PAUSE_STATE_CHANGED received", json.data);
        if (this.player) {
          this.player.paused = json.data.paused;
          this.player.currentTime = json.data.currentTime;
          this.player.lastStartTime = json.data.lastStartTime;
          console.log("[CORE] Forwarding to browser player");
          this.sendBrowserMessage(json);
        } else {
          console.log("[CORE] Player state missing, cannot handle pause change.");
        }
        break;
      // The song the room's radio station says it's playing, for the panel (kept with its link, so
      // it only shows while that station is the current track).
      case Commands.NOW_PLAYING:
        this.nowPlaying = json.data && typeof json.data.link === 'string' ? { link: json.data.link, text: String(json.data.text || '').slice(0, 200), start: json.data.start } : null;
        break;
      // The following keep this.player complete so in-world UI (and host checks) stay accurate.
      case Commands.TRACK_CHANGED:
        if (this.player) {
          if (json.data.playlist) this.player.playlist = json.data.playlist;
          this.player.currentTrack = json.data.newTrackIndex;
          this.player.lastStartTime = json.data.newLastStartTime;
          this.player.currentTime = json.data.newCurrentTime || 0;
          // A new play's song comes from the server on its next tick (as player.js does); one sent
          // for this very play (before this message) stays.
          if (this.nowPlaying && this.nowPlaying.start !== json.data.newLastStartTime) this.nowPlaying = null;
          // A time below zero is a countdown to the start (karaoke songs). When it ends, on this
          // device's own clock, for the world's video player (see native-video.js).
          const countdown = -Number(json.data.newCurrentTime);
          this.countdownUntil = countdown > 0 && json.data.paused !== true ? performance.now() + countdown * 1000 : 0;
          // The server resumes playback when the track changes (skip, set track, auto-advance).
          this.player.paused = typeof json.data.paused === 'boolean' ? json.data.paused : false;
          this.fixTrackMismatch(this.player, json.data);
          const track = this.player.playlist && this.player.playlist[this.player.currentTrack];
          if (track) this.player.duration = track.duration / 1000;
          // If this viewer's own karaoke turn just started, end any song preview so their song plays.
          if (this.isKaraoke && this.previewVideo && track && track.user && window.user && track.user.id === window.user.id) {
            this.stopPreview();
          }
        }
        break;
      case Commands.LISTS_UPDATED:
        if (this.player && json.data && Array.isArray(json.data.lists)) this.player.lists = json.data.lists;
        break;
      case Commands.PLAYLIST_UPDATED:
        if (this.player) {
          this.player.playlist = json.data.playlist;
          this.player.currentTrack = json.data.currentTrack;
          // A Twitch video, file or stream gets its length once a player has loaded it.
          const current = this.player.playlist && this.player.playlist[this.player.currentTrack];
          if (current) this.player.duration = (current.duration || 0) / 1000;
        }
        break;
      case Commands.LOCK_STATE_CHANGED:
        if (this.player) this.player.locked = json.data.locked;
        break;
      // This viewer's Auto Sync choice, as their screen page reports it: kept for the world's
      // video player, which takes the page's place while a file plays (see native-video.js).
      case Commands.AUTO_SYNC_STATE_CHANGED:
        if (json.data && typeof json.data.enabled === 'boolean') this.autoSync = json.data.enabled;
        break;
      case Commands.CAN_TAKE_OVER_STATE_CHANGED:
        if (this.player) this.player.canTakeOver = json.data.canTakeOver;
        break;
      case Commands.HOST_CHANGED:
        if (this.player) this.player.host = json.data.host;
        break;
      case Commands.VOTING_STATE_CHANGED:
        if (this.player) this.player.canVote = json.data.canVote;
        break;
      case Commands.HOST_SEEK:
        if (this.player) {
          this.player.lastStartTime = json.data.newLastStartTime;
          this.player.currentTime = json.data.newCurrentTime;
          if (typeof json.data.paused === 'boolean') this.player.paused = json.data.paused;
        }
        break;
      case Commands.LIVE_POSITION:
        // A live video's live point is known: the room's time is now the stream's own (see liveEnd).
        if (this.player && json.data) {
          this.player.lastStartTime = json.data.newLastStartTime;
          this.player.currentTime = json.data.newCurrentTime;
          (this.player.playlist || []).forEach(v => {
            if (v.link === json.data.link) { v.live = true; v.liveStart = json.data.liveStart; }
          });
        }
        break;
      case Commands.READY_START:
        // Every screen has loaded the new track, so it starts at a new time: sooner than its wait
        // said, or for karaoke, a full countdown from now (see the server's releaseIfReady).
        if (this.player && json.data) {
          const track = this.player.playlist && this.player.playlist[this.player.currentTrack];
          if (track && track.link === json.data.link && !this.player.paused) {
            this.player.lastStartTime = json.data.newLastStartTime;
            this.player.currentTime = json.data.newCurrentTime;
            const left = -Number(json.data.newCurrentTime);
            this.countdownUntil = left > 0 ? performance.now() + left * 1000 : 0;
          }
        }
        break;
    }
    // A file track needs the world's video player in place of the browser, and back again after.
    try { this.updateScreen(json); } catch (e) { console.error('[Core] Could not switch screens:', e); }
    try { this.updateScreenButtons(); } catch (e) { console.error('[Core] Could not update the screen buttons:', e); }
    this.notifyListeners(json);
  }
  /**
   * Where the current track's live point is, in its own time, when it's a live video whose live
   * point is known: what the progress bar runs to and seeks can reach. 0 otherwise.
   * @param {number} serverNow - The server's clock now (seconds), as the caller reckons it.
   * @returns {number}
   */
  liveEnd(serverNow) {
    const p = this.player;
    const v = p && p.playlist && p.playlist[p.currentTrack];
    return v && v.live && v.liveStart ? Math.max(0, serverNow - v.liveStart) : 0;
  }
  /**
   * The part of the current live video a seek can reach: from LIVE_WINDOW_S before its live point
   * (or its start) to the live point. Null when it isn't a live video whose live point is known.
   * @param {number} serverNow - The server's clock now (seconds), as the caller reckons it.
   * @returns {{start: number, end: number}|null}
   */
  liveRange(serverNow) {
    const end = this.liveEnd(serverNow);
    return end > 0 ? { start: Math.max(0, end - LIVE_WINDOW_S), end } : null;
  }
  /**
   * A live video's time as how far behind its live point it is: "LIVE" at the live point, else
   * "-1:23:45 / LIVE" (in the caller's timeCode). Months into a stream, its own time means nothing.
   */
  liveTimeText(t, range, timeCode) {
    const behind = range.end - t;
    return behind < LIVE_NEAR_S ? 'LIVE' : `-${timeCode(behind)} / LIVE`;
  }
  /** Whether a live video's time is at its live point (see liveTimeText). */
  atLivePoint(t, range) { return !!range && range.end - t < LIVE_NEAR_S; }
  // Passes a message to the panel and the other listeners, as if it came from the server.
  notifyListeners(json) {
    if (this.messageListeners) {
      this.messageListeners.forEach(fn => {
        try { fn(json); } catch (e) { console.error('[Core] Message listener error:', e); }
      });
    }
  }
  // Asks the server for the whole player state again (it replies as on joining).
  // Returns false when not connected, as the socket then reconnects and refreshes by itself.
  requestState() {
    if (!this.connected()) return false;
    this.sendMessage({ path: Commands.REQUEST_STATE });
    return true;
  }
  // For a TRACK_CHANGED message: when the server's track isn't at that index in this copy
  // of the playlist, puts it there and asks for the full state, so the copy lines up again.
  // Returns true when the copy was out of date.
  fixTrackMismatch(state, data) {
    if (!state || !data || !data.track) return false;
    if (!Array.isArray(state.playlist)) state.playlist = [];
    const copy = state.playlist[data.newTrackIndex];
    if (copy && copy.link === data.track.link) return false;
    console.warn(`Playlist copy is out of date at track ${data.newTrackIndex}; refreshing from the server.`);
    state.playlist[data.newTrackIndex] = data.track;
    this.requestState();
    return true;
  }
  // A YouTube video id from a bare id or a YouTube link, or false (see MediaSources.youtubeId).
  getId(url){
    if (!url) return false;
    url = url.trim();
    if (url.length === 11 && /^[a-zA-Z0-9_-]{11}$/.test(url)) {
      return url;
    }
    if (window.MediaSources && MediaSources.youtubeId) return MediaSources.youtubeId(url);
    // Before media-sources.js has loaded: the same rule, only YouTube's own hosts.
    if (!/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:[\/?#:]|$)/i.test(url)) return false;
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|live\/|watch\?v=|\&v=)([^#\&\?\/]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : false;
  }
  // A YouTube playlist id from a bare id or any link with list= in it (a playlist page, or a
  // video in a playlist), or null. The same kinds as the server takes (server/lists.js): playlists
  // (PL), albums (OLAK5uy_), a channel's uploads (UU) and favourites (FL); not mixes (RD).
  getPlaylistId(urlOrId) {
    const s = String(urlOrId || '').trim();
    const kind = /^(PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]{10,}$/;
    if (kind.test(s)) return s;
    // Only YouTube's own links, as on the server: a list file's link may have list= in it too.
    if (!/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:[\/?#:]|$)/i.test(s)) return null;
    const match = /[?&]list=([^#&?]+)/.exec(s);
    return match && kind.test(match[1]) ? match[1] : null;
  }
  // A link that may be a list of links (a .txt or .m3u file, a Google Doc, a Drive folder, an
  // archive.org item), or null. Only the server can tell for sure, as it reads the file; this
  // only rules out what can't be one (YouTube links, single videos and streams, non-links).
  getListLink(input) {
    const s = String(input || '').trim();
    if (!/^https?:\/\/[^\s]+$/i.test(s) || s.length > 2000) return null;
    const media = window.MediaSources ? MediaSources.detect(s) : null;
    // Drive file links play as videos, but as a playlist setting they are text files of links. A
    // Tubi series is a list of its episodes, and an archive.org item page (not one of its files) a
    // list of its videos (the server reads both as lists).
    const archiveItem = media && media.type === 'archive' && !media.file && /^\/details\//i.test(new URL(s).pathname);
    if (media && !media.drive && !(media.type === 'tubi' && media.kind === 'series') && !archiveItem) return null;
    return s;
  }
  // A single video or stream link (YouTube, Twitch, a .m3u8 or VRCDN stream...), or null. In the
  // playlists setting one shows in Lists as a list of just that video.
  getSingleLink(input) {
    const s = String(input || '').trim();
    if (!/^https?:\/\/[^\s]+$/i.test(s) || s.length > 2000 || !window.MediaSources) return null;
    return MediaSources.detect(s) ? s : null;
  }
  // The saved playlists for the Lists view: the default playlist (the playlist setting), then the
  // playlists setting's comma separated YouTube playlists, list links and single video or stream
  // links, at most 10.
  getSavedLists() {
    const out = [];
    const seen = new Set();
    const add = (raw, isDefault) => {
      const s = String(raw || '').trim().replace(/[\s,]+$/, ''); // a stray comma at the end
      const id = s && (this.getPlaylistId(s) || this.getListLink(s) || (!isDefault && this.getSingleLink(s)));
      if (!id || seen.has(id) || out.length >= 10) return;
      seen.add(id);
      out.push({ id, label: this.listLabel(id), isDefault: !!isDefault });
    };
    add(this.params && this.params.playlist, true);
    String((this.params && this.params.playlists) || '').split(/\s*,\s*(?=https?:\/\/|PL|OLAK5uy_|UU|FL)|\s*\n\s*/).forEach(s => add(s, false));
    return out;
  }
  // A name for a saved list until the server says what it's called.
  listLabel(id) {
    if (this.getPlaylistId(id)) return 'YouTube playlist';
    const single = this.getSingleLink(id) && MediaSources.detect(id);
    if (single && single.type !== 'archive') {
      const names = { youtube: 'YouTube video', twitch: single.channel ? `Twitch: ${single.channel}` : 'Twitch video', twitchclip: 'Twitch clip',
        vimeo: 'Vimeo video', vdoninja: 'VDO.Ninja stream', sdq: `Screen share: ${single.room}`, hls: 'Stream', mpegts: single.live ? 'Live stream' : 'Video', file: 'Video file',
        tubi: single.kind === 'series' ? 'Tubi series' : 'Tubi video', nasa: 'NASA+ video', eso: 'ESO video', radio: 'Radio station', bilibili: 'Bilibili video', image: 'Image' };
      return names[single.type] || 'Video';
    }
    try {
      const u = new URL(id);
      if (/docs\.google\.com$/i.test(u.hostname)) return 'Google Doc';
      if (/drive\.google\.com$/i.test(u.hostname)) return /folders|embeddedfolderview/.test(u.pathname) ? 'Google Drive folder' : 'Google Drive file';
      if (/archive\.org$/i.test(u.hostname)) return `archive.org: ${u.pathname.split('/').filter(Boolean)[1] || 'item'}`;
      if (/tubitv\.com$/i.test(u.hostname)) return `Tubi: ${(u.pathname.split('/').filter(Boolean)[1] || 'category').replace(/_/g, ' ')}`;
      if (/plus\.nasa\.gov$/i.test(u.hostname)) return 'NASA+ series';
      if (/(^|\.)eso\.org$/i.test(u.hostname)) return 'ESO videos';
      if (/(^|\.)esahubble\.org$/i.test(u.hostname)) return 'ESA/Hubble videos';
      let name = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
      try { name = decodeURIComponent(name); } catch (e) {}
      return name.replace(/\.(txt|m3u)$/i, '') || u.hostname;
    } catch (e) {
      return 'Playlist';
    }
  }
  async setupToastify() {
    if (typeof Toastify === 'undefined') {
      // Load CSS
      const cssLink = document.createElement('link');
      cssLink.rel = 'stylesheet';
      cssLink.type = 'text/css';
      cssLink.href = 'https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.css';
      document.head.appendChild(cssLink);
      this.createdElements.push(cssLink);

      // Load JS
      await this._loadExternalScript('https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.js');
    }
  }
  _loadExternalScript(url) {
    // Optional third-party scripts (e.g. Toastify) must never block start-up,
    // so resolve on error or after a timeout as well as on load.
    return new Promise(resolve => {
      let myScript = document.createElement("script");
      myScript.setAttribute("src", url);
      const timeout = setTimeout(() => {
        console.warn(`[Core] Timed out loading ${url}, continuing without it.`);
        resolve();
      }, 10000);
      myScript.addEventListener("load", () => { clearTimeout(timeout); resolve(); }, false);
      myScript.addEventListener("error", () => {
        clearTimeout(timeout);
        console.warn(`[Core] Failed to load ${url}, continuing without it.`);
        resolve();
      }, false);
      document.body.appendChild(myScript);
      this.createdElements.push(myScript);
    });
  }
  setupSayNamesScript(callback) {
    return this.setupScript(callback, "say-names", {"four-twenty": this.params["announce-four-twenty"]});
  }
  setupCommandsScript(callback) {
    return this.setupScript(callback, "commands");
  }
  /**
   * Loads one of the player's own scripts, public/<name>.js. Through base-player.js's
   * FireVPlayer.loadOwnScript where there is one: by an address with this page's build in it, and
   * again by a new address if it came from another build (see there). The viewer is told if it
   * still did (warnStaleFiles). Language files aren't checked, nor say-names.js and
   * media-players.js, which can't run twice.
   * @returns {Promise<*>} Resolves once it has run, or failed to load.
   */
  setupScript(callback, name, attrs) {
    const FVP = window.FireVPlayer || {};
    if (typeof FVP.loadOwnScript === 'function') {
      // Nor media-players.js, which has no build mark (so it would always look out of date) and
      // can't run twice either.
      const check = !name.includes('/') && name !== 'say-names' && name !== 'media-players';
      return FVP.loadOwnScript(`${this.getProtocol()}://${this.hostUrl}/${name}.js`, name, { attrs, check, track: s => this.createdElements.push(s) }).then(ok => {
        if (!ok) console.error(`[Core] Failed to load ${name}.js`);
        this.warnStaleFiles();
      });
    }
    return new Promise(resolve => {
      let myScript = document.createElement("script");
      myScript.setAttribute("src", `${this.getProtocol()}://${this.hostUrl}/${name}.js`);
      if(attrs) {
        Object.keys(attrs).forEach(k => {
          myScript.setAttribute(k, attrs[k]);
        })
      }
      myScript.addEventListener ("load", resolve, false);
      myScript.addEventListener ("error", () => {
        console.error(`[Core] Failed to load ${name}.js`);
        resolve();
      }, false);
      this.createdElements.push(myScript);
      document.body.appendChild(myScript);
    });
  }
  back() {
    if (this.blocked) return;
    const isHost = this.player && this.player.host && this.player.host.id === window.user.id;
    // The host can only perform a global skip in playlist mode.
    // In karaoke mode, their skip is local, just like any other user.
    if (isHost && !this.isKaraoke) {
      // If the host skips, send a command to the server to sync everyone.
      this.sendMessage({ path: Commands.HOST_SKIP_BACK });
    } else {
      // If a regular user skips, or if the host is in karaoke mode, it's a local-only adjustment.
      this.sendBrowserMessage({ path: Commands.SKIP_BACK });
    }
  }
  forward() {
    if (this.blocked) return;
    const isHost = this.player && this.player.host && this.player.host.id === window.user.id;
    // The host can only perform a global skip in playlist mode.
    // In karaoke mode, their skip is local, just like any other user.
    if (isHost && !this.isKaraoke) {
      this.sendMessage({ path: Commands.HOST_SKIP_FORWARD });
    } else {
      this.sendBrowserMessage({ path: Commands.SKIP_FORWARD });
    }
  }
  vol(num) {
    if (this.blocked) return;
    this.sendBrowserMessage({path: Commands.SET_VOLUME, data: num});
  }
  destroy() { // To Use : window.cleanupVideoPlayer();
    console.log("Cleaning up Fire-V-Player instance...");
    // Builds still running (buttons, screen, hand controls) stop when they see this.
    this.destroyed = true;
    Core.volumeShare().cores.delete(this);
    clearInterval(this.audioTimer);
    clearTimeout(this.handRejoinTimer);
    clearTimeout(this.headRejoinTimer);
    clearInterval(this.blockedTimer);
    clearInterval(this.secondScreenTimer);
    this.blockedTimer = null;
    clearTimeout(this.adminWriteTimer);
    this.adminWriteTimer = null;
    clearTimeout(this.modeWriteTimer);
    this.modeWriteTimer = null;
    this.removeJoinLeaveButton();
    this.previewVideo = null;

    if (this.playlistPanel) {
      this.playlistPanel.destroy();
      this.playlistPanel = null;
    }

    clearInterval(this.heartbeatTimer);
    clearTimeout(this.silenceTimer);
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.onclose = null; // prevent reconnection logic
      this.ws.close();
      console.log("WebSocket disconnected.");
    }

    this.createdElements.forEach(element => {
      if (element.parentNode) {
        element.parentNode.removeChild(element);
      }
    });
    this.createdElements = [];
    console.log("Removed created DOM elements.");

    if (this.nativeScreen) {
      this.nativeScreen.destroy();
      this.nativeScreen = null;
    }
    if (this.tubiLookup) {
      this.tubiLookup.destroy();
      this.tubiLookup = null;
    }
    if (this.ytResolver) {
      this.ytResolver.destroy();
      this.ytResolver = null;
    }
    this.screenReady = false;

    // The world's objects: the screen, buttons, hand controls and anything else made here.
    this.removeBrowser();
    this.releaseSecondScreens(); // black, and findable by the next player
    // The space page goes back to how it was (Altspace's space-page screen).
    this.releaseSpaceSurface();
    this.removeHandControls();
    this.worldObjects.slice().forEach(go => this.destroyObject(go));
    this.worldObjects = [];
    const scene = this.banterScene();
    if (scene && typeof scene.Off === 'function') {
      if (this.onPoseUpdate) scene.Off('pose-update', this.onPoseUpdate);
      if (this.onHeadPose) scene.Off('pose-update', this.onHeadPose);
      if (this.onHandUserLeft) scene.Off('user-left', this.onHandUserLeft);
      if (this.onHandUserJoined) scene.Off('user-joined', this.onHandUserJoined);
      if (this.onHeadUserLeft) scene.Off('user-left', this.onHeadUserLeft);
      if (this.onHeadUserJoined) scene.Off('user-joined', this.onHeadUserJoined);
      if (this.onSpaceStateChanged) scene.Off('space-state-changed', this.onSpaceStateChanged);
      if (this.onSpaceStateError) scene.Off('space-state-error', this.onSpaceStateError);
    }
    this.onSpaceStateChanged = this.onSpaceStateError = null;
    this.onPoseUpdate = this.onHeadPose = this.onHandUserLeft = this.onHandUserJoined = this.onHeadUserLeft = this.onHeadUserJoined = null;
    this.watchingHandUser = false;
    console.log("Removed the world's objects.");

    // Remove any global references to this instance
    this.browser = null;
    this.playlistContainer = null;
    this.playlistButtonHolder = null;
    this.playlistButtonText = null;
    this.muteButton = this.playPauseButton = null;
    this.extraButtonRows = null;
    this.ws = null;
    if (window.playlistPlayerInstance) {
      window.playlistPlayerInstance = null;
    }
    if (window.karaokePlayerInstance) {
      window.karaokePlayerInstance = null;
    }
    // Nullify the other global instances to allow for complete garbage collection.
    if (window.playerInstance) {
      window.playerInstance = null;
    }
    if (window.playlistUiInstance) {
      window.playlistUiInstance = null;
    }
    if (window.karaokeUiInstance) {
      window.karaokeUiInstance = null;
    }
    window.videoPlayerCore = null;

    // Remove event listeners from the window, if any were added directly.
    // This is a general cleanup step.
    window.onYouTubeIframeAPIReady = null;
    // You might have other global event listeners. Add them here as needed.

    console.log("Clean up complete.");
  }
  
  // This new method centralizes all the logic for the search overlay UI.
  setupSearchOverlay(searchCallback, storageKey) {
    this.searchOverlay = document.querySelector('.search-overlay');
    if (!this.searchOverlay) return; // Don't run if the overlay isn't on the page

    this.openSearchButton = document.querySelector('#open-search-overlay-btn');
    this.searchInputOverlay = document.querySelector('.search-overlay-box .searchInput');
    this.clearSearchButton = document.querySelector('#clear-search-btn');
    this.closeSearchButton = document.querySelector('#close-search-btn');
    this.submitSearchButton = document.querySelector('#submit-search-btn');

    const populateRecentSearches = () => {
        const recentSearches = JSON.parse(localStorage.getItem(`recent${storageKey}Searches`) || '[]');
        const recentSearchesContainer = document.querySelector('.recent-searches');
        if (!recentSearchesContainer) return;

        recentSearchesContainer.innerHTML = '';
        if (recentSearches.length > 0) {
            recentSearches.forEach(search => {
                const item = document.createElement('div');
                item.textContent = search;
                item.classList.add('recent-search-item');
                item.addEventListener('click', () => setSearchAndSubmit(search));
                recentSearchesContainer.appendChild(item);
            });
        }
    };

    const showSearchOverlay = () => {
        this.searchOverlay.style.display = 'flex';
        this.searchInputOverlay.focus();
        const lastSearch = localStorage.getItem(`last${storageKey}Search`);
        if (lastSearch) {
            this.searchInputOverlay.value = lastSearch;
        }
        populateRecentSearches();
    };

    const hideSearchOverlay = () => {
        this.searchOverlay.style.display = 'none';
        localStorage.setItem(`last${storageKey}Search`, this.searchInputOverlay.value);
    };

    const submitSearch = () => {
        const query = this.searchInputOverlay.value;
        if (query.trim() !== "") {
            hideSearchOverlay();
            localStorage.setItem(`last${storageKey}Search`, query);
            let recentSearches = JSON.parse(localStorage.getItem(`recent${storageKey}Searches`) || '[]');
            recentSearches = [query, ...recentSearches.filter(s => s !== query)].slice(0, 5);
            localStorage.setItem(`recent${storageKey}Searches`, JSON.stringify(recentSearches));
            searchCallback(query);
        }
    };

    const setSearchAndSubmit = (searchTerm) => {
        this.searchInputOverlay.value = searchTerm;
        submitSearch();
    };

    this.openSearchButton.addEventListener('click', showSearchOverlay);
    this.closeSearchButton.addEventListener('click', hideSearchOverlay);
    this.submitSearchButton.addEventListener('click', submitSearch);
    this.clearSearchButton.addEventListener('click', () => {
        this.searchInputOverlay.value = '';
        this.searchInputOverlay.focus();
    });

    // Add a listener to close the overlay when clicking on the dark background.
    this.searchOverlay.addEventListener('click', (event) => {
      if (event.target === this.searchOverlay) {
        hideSearchOverlay();
      }
    });

    // Add a listener for the Enter key on the input field.
    this.searchInputOverlay.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault(); // Prevent any default form submission behavior
        submitSearch();
      }
    });
  }
}
window.videoPlayerCore = new Core();
window.cleanupVideoPlayer = () => {
  if (window.videoPlayerCore) {
    window.videoPlayerCore.destroy();
  }
};