/**
 * @fileoverview YouTube on the world's own video player (native-video.js). The video player plays
 * MP4, HLS and MPEG-TS, so a YouTube link is turned into HLS first: this viewer's own device asks
 * YouTube for the streams, from a tiny hidden BS Browser parked on youtube.com (yt-resolve.js runs
 * there), and the server writes playlists from what it found (server/youtube/hls.js). The video
 * itself comes straight from YouTube. YouTube ties the addresses to the viewer who asked, so each
 * viewer looks videos up for themselves; sync is still by the YouTube link and the time.
 *
 * The hidden browser is its own object, apart from the screen's browser (which is removed while
 * the world's video player is up, just when this is needed). It's made the first time a YouTube
 * video is wanted, and kept for the visit.
 * @module public/youtube-native
 */

// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['youtube-native'] = '__FVP_BUILD__';

var FireYouTubeResolver = (() => {
  /** The page the hidden browser sits on: on YouTube's own site, and tiny. */
  const PAGE_URL = 'https://www.youtube.com/robots.txt';
  /** Bump when yt-resolve.js changes, so browsers don't keep an old copy. */
  const SCRIPT_VERSION = 14;
  /** How often the loader is put on the page until it says it's ready, and for how long. */
  const INJECT_EVERY_MS = 500;
  const READY_TIMEOUT_MS = 20000;
  /** The longest one lookup may take. */
  const REQUEST_TIMEOUT_MS = 15000;
  /**
   * The user agent of the second browser testBlock makes: Safari's, which fits the lookup (it asks
   * as a Vision Pro), as yt-dlp sends with the same kind of ask. Apps too old for
   * useCustomUserAgent ignore it; the test's log line says which one the page really had.
   */
  const FITTING_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  /** The longest testBlock waits for one browser: starting (the second one only), then its asks. */
  const BLOCK_TEST_TIMEOUT_MS = 30000;
  /** How long a lookup is kept: YouTube's addresses last about 6 hours. */
  const CACHE_MS = 60 * 60 * 1000;
  /** The most lookups kept (each with its captions): the oldest go first. */
  const CACHE_MAX = 40;
  // The longest playlist address given to the world's player: the AltspaceVR client's refuses one
  // over 4,096 characters ("the address isn't an http or https URL"), and the packed `m` can be
  // 14,000. A longer one goes by the server's short name for it (server/youtube/hls.js keep).
  const MAX_PLAYER_URL = 4000;
  /** The client's own limit: with no time to ask for a short name, an address up to it is still tried. */
  const PLAYER_URL_LIMIT = 4096;
  /**
   * How long each ask for a short name waits for the server (see shortName). Together well inside
   * the world's player's 20 s for a YouTube video's lookup and loading (native-video.js).
   */
  const SHORT_NAME_WAITS_MS = [4000, 6000];
  /**
   * With a deadline (resolve's), the time kept after the last ask for a short name for the world's
   * player to load the video, and the shortest ask worth making: a lookup that took long leaves
   * less, and the asks are cut to fit, or not made.
   */
  const SHORT_NAME_LOAD_RESERVE_MS = 4000;
  const SHORT_NAME_MIN_WAIT_MS = 1000;

  return class {
    /** @param {Object} core - The Core. */
    constructor(core) {
      this.core = core;
      this.n = 0;
      this.pending = new Map(); // n -> { resolve, timer }
      this.cache = new Map();   // `${id}@${maxHeight}` -> { at, answer }
      this.freshIds = new Set(); // videos whose next lookup asks YouTube again (see forget)
      this.generations = new Map(); // id -> how many times it's been forgotten (see forget)
      this.awaitingName = new Map(); // n -> captions that came while its short name was asked for (see ask)
      this.readyWaiters = [];
      this.isReady = false;
      this.failed = null;       // why the hidden page never became ready, once it hasn't
      this.createdAt = performance.now();
      // The page must be ready in time, making its object and browser included (they can stall).
      this.readyTimer = setTimeout(() => this.giveUp("The YouTube lookup page didn't start."), READY_TIMEOUT_MS);
      this.ready = this.create().catch(e => this.giveUp(`Couldn't make the YouTube lookup browser: ${e && e.message || e}`));
    }

    /** The resolver's script on this player's server. */
    scriptUrl() {
      return `${this.core.getProtocol()}://${this.core.hostUrl}/yt-resolve.js?v=${SCRIPT_VERSION}`;
    }

    async create() {
      await this.makeBrowser(this, 'FireVPlayer_YouTubeLookup', {}, e => this.onMessage(e));
      if (this.component) this.inject();
    }

    /**
     * Makes a hidden browser on YouTube's site: its object and component go on `holder` (`go`,
     * `component`), unless the lookups are over by then.
     * @param {Object} settings - BS.Browser settings besides the page and its size.
     */
    async makeBrowser(holder, name, settings, onMessage) {
      const core = this.core;
      const t = core.screenTransform();
      // Out of sight (50 m below the screen) and too small to see or click.
      const position = new BS.Vector3(t.position.x, t.position.y - 50, t.position.z);
      const go = await core.makeObject(name, { position, scale: new BS.Vector3(0.0001, 0.0001, 0.0001) });
      // Removed, or its test over (testBlock), meanwhile: what was made goes.
      if (this.destroyed || holder.over) { core.destroyObject(go); return; }
      holder.go = go;
      go.On('browser-message', onMessage);
      const component = await core.addComponent(go, core.bsComponent('Browser',
        Object.assign({ url: PAGE_URL, pageWidth: 320, pageHeight: 180 }, settings), 'BanterBrowser', [PAGE_URL, false, 1300, 320, 180, null]));
      if (this.destroyed) return; // destroy() has destroyed the object
      holder.component = component;
      try { if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(false); } catch (e) {}
      // Quiet: it has no sound of its own, but it's a browser all the same.
      try { if ('volume' in component) component.volume = 0; } catch (e) {}
    }

    /** The action that puts yt-resolve.js on the page. */
    loader() {
      // The browser starts on about:blank, so the loader is put on the page until it's there.
      // Already on the page, it's asked to say it's ready again (see handshake).
      const code = `(function(){if(location.hostname!=="www.youtube.com")return;if(window.__fvpYtLoader){if(window.__fvpYtHello)window.__fvpYtHello();return;}window.__fvpYtLoader=1;`
        + `var s=document.createElement("script");s.src=${JSON.stringify(this.scriptUrl())};`
        // A script that fails to load clears the mark, so the next try puts it on again.
        + `s.onerror=function(){window.__fvpYtLoader=0;s.remove();};`
        + `(document.head||document.documentElement).appendChild(s);})();`;
      return JSON.stringify({ actions: [{ actionType: 'runscript', strParam1: code }] });
    }

    /** Puts the loader on the page every INJECT_EVERY_MS until it says it's ready (or it's given up on). */
    inject() {
      clearTimeout(this.injectTimer);
      if (this.isReady || this.destroyed || this.failed || !this.component) return;
      try { this.component.RunActions(this.loader()); } catch (e) {}
      this.injectTimer = setTimeout(() => this.inject(), INJECT_EVERY_MS);
    }

    /**
     * A lookup went unanswered: the hidden page may have loaded again, without the script. It's
     * asked to say it's ready again (and given the script if it lost it), within READY_TIMEOUT_MS.
     */
    handshake() {
      if (!this.isReady || this.destroyed || !this.component) return;
      console.warn('[YouTubeNative] A lookup went unanswered, so the lookup page is checked again.');
      this.isReady = false;
      clearTimeout(this.readyTimer);
      this.readyTimer = setTimeout(() => this.giveUp("The YouTube lookup page stopped answering."), READY_TIMEOUT_MS);
      this.inject();
    }

    giveUp(reason) {
      if (this.isReady || this.failed) return;
      this.failed = reason;
      clearTimeout(this.injectTimer);
      clearTimeout(this.readyTimer);
      console.warn(`[YouTubeNative] ${reason}`);
      this.readyWaiters.splice(0).forEach(w => w(false));
    }

    whenReady() {
      if (this.isReady) return Promise.resolve(true);
      if (this.failed || this.destroyed) return Promise.resolve(false);
      return new Promise(resolve => this.readyWaiters.push(resolve));
    }

    /**
     * With the `youtube-block-test` setting on, after YouTube's bot check, once a visit: which ways of asking YouTube refuses, for the log
     * (yt-resolve.js testBlock). First on the lookup page, then on a second hidden browser with a
     * user agent that fits the lookup, which is removed after. The lookup itself doesn't wait for it.
     */
    async testBlock(id) {
      if (this.blockTested || this.destroyed) return;
      this.blockTested = true;
      const ask = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify({ type: 'test-block', id }) }] });
      // Settles when `start`'s browser says it's done, when the time is up, or when the player goes.
      const wait = start => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no answer in ${BLOCK_TEST_TIMEOUT_MS / 1000} s`)), BLOCK_TEST_TIMEOUT_MS);
        this.endBlockTest = () => { clearTimeout(timer); resolve(); };
        Promise.resolve().then(start).catch(e => { clearTimeout(timer); reject(e); });
      });
      try {
        await wait(() => this.component.RunActions(ask));
      } catch (e) { console.warn(`[YouTubeNative] Block test on the lookup page: ${e && e.message || e}`); }
      if (this.destroyed) return;
      const second = this.second = { go: null, component: null, ready: false, over: false, timer: null };
      try {
        await wait(async () => {
          await this.makeBrowser(second, 'FireVPlayer_YouTubeBlockTest', { useCustomUserAgent: true, userAgent: FITTING_USER_AGENT }, e => {
            const msg = this.pageMessage(e);
            if (!msg || second.over) return;
            if (msg.type === 'log') console.log(`[YouTubeNative] Second lookup page: ${String(msg.text || '').slice(0, 500)}`);
            else if (msg.type === 'block-tested') this.endBlockTest();
            else if (msg.type === 'ready' && !second.ready) {
              second.ready = true;
              clearTimeout(second.timer);
              try { second.component.RunActions(ask); } catch (err) {}
            }
          });
          const put = () => {
            if (second.ready || second.over || !second.component) return;
            try { second.component.RunActions(this.loader()); } catch (e) {}
            second.timer = setTimeout(put, INJECT_EVERY_MS);
          };
          // Made after the time was up: it goes at once.
          if (second.over) this.removeSecond(second); else put();
        });
      } catch (e) { console.warn(`[YouTubeNative] Block test on a second lookup page: ${e && e.message || e}`); }
      this.removeSecond(second);
    }

    removeSecond(second) {
      second.over = true;
      clearTimeout(second.timer);
      if (second.go) this.core.destroyObject(second.go);
      second.go = null;
      second.component = null;
    }

    /** A hidden page's message (yt-resolve.js), or null when it's something else. */
    pageMessage(e) {
      let msg = e && e.detail;
      if (typeof msg === 'string') {
        try { msg = JSON.parse(msg); } catch (err) { return null; }
      }
      return msg && typeof msg === 'object' && msg.from === 'yt-resolve' ? msg : null;
    }

    /** Answers from the hidden page (window.O.sendMessage), as browser-message events. */
    onMessage(e) {
      const msg = this.pageMessage(e);
      if (!msg) return;
      if (msg.type === 'ready') {
        if (this.isReady) return;
        this.isReady = true;
        this.failed = null; // a late start still counts
        clearTimeout(this.injectTimer);
        clearTimeout(this.readyTimer);
        console.log(`[YouTubeNative] The lookup page is ready (${Math.round(performance.now() - this.createdAt)} ms).`);
        this.readyWaiters.splice(0).forEach(w => w(true));
        return;
      }
      // The lookup page's own lines (its console isn't in the player's log, which Share Log sends).
      if (msg.type === 'log') { console.log(`[YouTubeNative] Lookup page: ${String(msg.text || '').slice(0, 500)}`); return; }
      if (msg.type === 'block-tested') { if (this.endBlockTest && !this.second) this.endBlockTest(); return; }
      if (msg.type === 'captions') { this.lateCaptions(msg); return; }
      if (msg.type === 'result') {
        const p = this.pending.get(msg.n);
        if (!p) return;
        this.pending.delete(msg.n);
        clearTimeout(p.timer);
        p.resolve(msg);
      }
    }

    /**
     * Looks a video up for this viewer: the master playlist to play, or why it can't.
     * @param {string} id - The 11-character video id.
     * @param {number} maxHeight - The sharpest quality wanted (1080, 720, 480, 360 or 240).
     * @param {number} [deadline] - performance.now() by which the world's player must have loaded
     *   it (native-video.js): asking for a short name stops in time for that.
     * @param {{audio?: string, caps?: string}} [choice] - the sound's and the captions' track this
     *   viewer chose (core.youtubeTrackChoice): none is the original sound and English captions.
     * @returns {Promise<{ok: true, url: string, height: number, title: string, cues: Array<[number, number, string]>, audioTracks: Array<{id: string, name: string, original: boolean}>, audio: string, captionTracks: Array<{id: string, name: string}>, caption: string}|{ok: false, reason: string, unplayable?: boolean, live?: boolean, shorts?: boolean}>}
     */
    async resolve(id, maxHeight, deadline, choice) {
      const audio = String((choice && choice.audio) || '');
      const caps = String((choice && choice.caps) || '');
      // Each choice of sound and captions is a lookup of its own.
      const key = `${id}@${maxHeight}@${audio}@${caps}`;
      const gen = this.generation(id);
      const cached = this.cache.get(key);
      const fresh = cached && Date.now() - cached.at < CACHE_MS ? cached.answer : null;
      // One whose captions came too late is looked up again (quick: the page keeps what it found),
      // so they come this time; that answer is kept if this one fails (unless it's been forgotten since).
      if (fresh && !fresh.capsLate) {
        // A short name (?k=) lives only in the server's memory, which a restart empties: named
        // again before it's used (the same name comes back), else YouTube is asked afresh.
        if (!/[?&]k=/.test(fresh.url)) return fresh;
        const k = await this.shortName(fresh.m, deadline);
        // Forgotten while it was named (YouTube refused its addresses): looked up afresh below.
        if (k === null && this.generation(id) === gen) {
          const direct = `${this.playlistBase()}?m=${fresh.m}`;
          return direct.length <= PLAYER_URL_LIMIT ? Object.assign({}, fresh, { url: direct }) : this.noTimeToShorten();
        }
        if (k && this.generation(id) === gen) {
          fresh.url = `${this.playlistBase()}?k=${k}`;
          return fresh;
        }
        this.cache.delete(key);
        return this.ask(id, maxHeight, key, false, deadline, audio, caps);
      }
      const found = await this.ask(id, maxHeight, key, false, deadline, audio, caps);
      if (found.ok || !fresh || this.generation(id) !== gen) return found;
      // The kept answer instead; one by a short name only once it's named again (see above).
      if (!/[?&]k=/.test(fresh.url)) return fresh;
      const k = await this.shortName(fresh.m, deadline);
      if (this.generation(id) !== gen) return found;
      if (!k) {
        // Not named again: its own address, if the client takes one that long.
        const direct = `${this.playlistBase()}?m=${fresh.m}`;
        return direct.length <= PLAYER_URL_LIMIT ? Object.assign({}, fresh, { url: direct }) : found;
      }
      fresh.url = `${this.playlistBase()}?k=${k}`;
      return fresh;
    }

    /**
     * Whether the lookup page may try a PO token from YouTube's own BotGuard after YouTube's bot
     * check (yt-resolve.js potRetry): the `youtube-po-token` setting, on unless it's "false".
     */
    allowsPoToken() { return String(this.core.params['youtube-po-token']).toLowerCase() !== 'false'; }

    /** How many times a video has been forgotten: a lookup from before the last forget is stale. */
    generation(id) { return this.generations.get(id) || 0; }

    async ask(id, maxHeight, key, retried, deadline, audio, caps) {
      const gen = this.generation(id);
      if (!(await this.whenReady())) return { ok: false, reason: this.failed || 'The YouTube lookup page is gone.' };
      const n = ++this.n;
      const started = performance.now();
      // A retry after a forget is always fresh: the forget's marker may have gone with the first try.
      const marked = this.freshIds.delete(id);
      const fresh = marked || !!retried;
      const msg = await new Promise(resolve => {
        const timer = setTimeout(() => {
          this.pending.delete(n);
          this.handshake();
          resolve({ ok: false, reason: "YouTube didn't answer in time." });
        }, REQUEST_TIMEOUT_MS);
        this.pending.set(n, { resolve, timer });
        const json = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify({ type: 'resolve', n, id, maxHeight, fresh, pot: this.allowsPoToken(), audio, caps }) }] });
        try { this.component.RunActions(json); } catch (e) {
          clearTimeout(timer);
          this.pending.delete(n);
          if (marked) this.freshIds.add(id); // never asked: the next lookup still asks YouTube afresh
          resolve({ ok: false, reason: `Couldn't ask the lookup page: ${e && e.message || e}` });
        }
      });
      if (!msg.ok) {
        // YouTube's bot check: what the PO-token try did is said too (yt-resolve.js potRetry).
        console.warn(`[YouTubeNative] ${id}: ${msg.reason}${msg.botCheck ? ` (PO token: ${msg.pot || 'no word from the lookup page'})` : ''}`);
        if (msg.botCheck && String(this.core.params['youtube-block-test']).toLowerCase() === 'true') this.testBlock(id);
        return { ok: false, reason: String(msg.reason || ''), unplayable: !!msg.unplayable, live: !!msg.live, shorts: !!msg.shorts, botCheck: !!msg.botCheck };
      }
      // Forgotten while it was asked (YouTube refused what it had): this answer has the old
      // addresses, so it isn't kept or used, and YouTube is asked afresh (once).
      if (this.generation(id) !== gen) {
        console.log(`[YouTubeNative] ${id}: forgotten while it was looked up, so asked again.`);
        return retried ? { ok: false, reason: 'The lookup was out of date.' } : this.ask(id, maxHeight, key, true, deadline, audio, caps);
      }
      const base = this.playlistBase();
      let url = `${base}?m=${msg.m}`;
      let late = null; // captions for this lookup that come while the short name is asked for
      // Too long for the world's player (see MAX_PLAYER_URL): the server's short name for it instead.
      if (url.length > MAX_PLAYER_URL) {
        this.awaitingName.set(n, null);
        let k;
        try { k = await this.shortName(String(msg.m), deadline); } finally {
          late = this.awaitingName.get(n);
          this.awaitingName.delete(n);
        }
        // Forgotten meanwhile: as above.
        if (this.generation(id) !== gen) {
          console.log(`[YouTubeNative] ${id}: forgotten while it was looked up, so asked again.`);
          return retried ? { ok: false, reason: 'The lookup was out of date.' } : this.ask(id, maxHeight, key, true, deadline, audio, caps);
        }
        if (k === null && url.length > PLAYER_URL_LIMIT) return this.noTimeToShorten();
        if (k) url = `${base}?k=${k}`;
        else console.warn(`[YouTubeNative] ${id}: its playlist's address is ${url.length} characters, which some players refuse, and the server gave no shorter one${k === null ? ' in time' : ''}.`);
      }
      // Its captions, [startMs, durMs, text] each (see yt-resolve.js), for the world's player to show.
      const cues = late ? late : this.cleanCues(msg.cues);
      if (late) msg.capsLate = false;
      // n: which lookup it was, so captions that come later find it (see lateCaptions).
      // m: the packed streams, for asking the server what the world's player came over (see native-video.js).
      // audioTracks, captionTracks: what the viewer can choose from (see cleanTracks); audio, caption: what plays.
      const answer = { ok: true, n, url, m: String(msg.m), height: Number(msg.height) || 0, title: String(msg.title || ''), cues, capsLate: !!msg.capsLate,
        audioTracks: this.cleanTracks(msg.audioTracks), audio: String(msg.audio || ''), captionTracks: this.cleanTracks(msg.captionTracks), caption: String(msg.caption || '') };
      if (answer.audioTracks.length) {
        const playing = answer.audioTracks.find(t => t.id === answer.audio);
        // Another than asked for: the one asked for isn't there, or its stream didn't load (audioFallback).
        const missing = audio && audio !== '-' && !answer.audioTracks.some(t => t.id === audio);
        const why = msg.audioFallback ? ` (${audio || 'the usual sound'}'s stream didn't load, so another plays)` : missing ? ` (${audio} was asked for, which it doesn't have)` : '';
        console.log(`[YouTubeNative] ${id}: ${answer.audioTracks.length} sound tracks, playing ${playing ? `"${playing.name}"` : answer.audio || 'the first'}${why}.`);
      }
      const ipv = Number(msg.ipv) === 4 || Number(msg.ipv) === 6 ? `, tied to IPv${msg.ipv}` : '';
      console.log(`[YouTubeNative] ${id}: ${answer.height}p${ipv}, ${fresh ? 'asked afresh' : 'looked up'} in ${Math.round(performance.now() - started)} ms.`);
      // Not kept without its short name: the next play asks the server for one again.
      // Nor one for a chosen sound or captions that has another: the next lookup for that choice
      // tries it again. Nor one that fell back to another sound than the one it went for (a
      // stream that failed in passing), so the next lookup tries that one again.
      if (url.length <= MAX_PLAYER_URL && !msg.audioFallback && (!audio || answer.audio === audio) && (!caps || answer.caption === caps)) this.remember(key, answer);
      return answer;
    }

    /**
     * Captions that came after their lookup's answer (capsLate): kept with it, and shown on the
     * screen playing that video, if it's still the one the lookup was for.
     */
    lateCaptions(msg) {
      const id = String(msg.id || '');
      const cues = this.cleanCues(msg.cues);
      // Its lookup is still waiting for its short name, so it isn't kept yet: ask() takes them.
      if (this.awaitingName.has(msg.n)) { this.awaitingName.set(msg.n, cues); return; }
      for (const v of this.cache.values()) {
        if (v.answer && v.answer.n === msg.n) { v.answer.cues = cues; v.answer.capsLate = false; }
      }
      const screen = this.core.nativeScreen;
      if (screen && !screen.destroyed && screen.youtubeId === id && screen.lookupN === msg.n) {
        screen.cues = cues;
        screen.capsReady = true;
        // A choice carried from the screen this one replaced, the same track: kept now they've come.
        const carry = this.core.ytCapsCarry;
        if (carry && carry.id === id && screen.tracks && carry.trackId === screen.tracks.caption) {
          this.core.ytCapsCarry = null;
          this.core.chooseYouTubeTrack(id, 'caps', carry.trackId);
        }
        if (this.core.playlistPanel) this.core.playlistPanel.renderSoon(); // no Try again in Subtitles now
        console.log(`[YouTubeNative] ${id}: its captions came (${cues.length} lines).`);
      } else if (screen && !screen.destroyed && screen.youtubeId === id && screen.capsHeldN === msg.n) {
        screen.capsHeldCues = cues; // a caption change is on its way: shown if it fails
      }
    }

    /** A lookup's sound or caption tracks: { id, name, original } each, at most 60. */
    cleanTracks(list) {
      return (Array.isArray(list) ? list : []).filter(t => t && typeof t.id === 'string' && t.id)
        .slice(0, 60).map(t => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80), original: !!t.original }));
    }

    /**
     * Just a video's captions, in the language this viewer chose (a caption track's id, from a
     * lookup's captionTracks): for the Subtitles choice, which doesn't need the video again.
     * @returns {Promise<{ok: true, cues: Array<[number, number, string]>, caption: string}|{ok: false, reason: string}>}
     */
    async captions(id, caps) {
      if (!(await this.whenReady())) return { ok: false, reason: this.failed || 'The YouTube lookup page is gone.' };
      const n = ++this.n;
      const msg = await new Promise(resolve => {
        const timer = setTimeout(() => {
          this.pending.delete(n);
          this.handshake(); // as in ask(): the page may have loaded again, without the script
          resolve({ ok: false, reason: "YouTube didn't answer in time." });
        }, REQUEST_TIMEOUT_MS);
        this.pending.set(n, { resolve, timer });
        const json = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify({ type: 'captions-for', n, id, caps: String(caps || ''), pot: this.allowsPoToken() }) }] });
        try { this.component.RunActions(json); } catch (e) {
          clearTimeout(timer);
          this.pending.delete(n);
          resolve({ ok: false, reason: `Couldn't ask the lookup page: ${e && e.message || e}` });
        }
      });
      if (!msg.ok) {
        console.warn(`[YouTubeNative] ${id}: no captions (${msg.reason}).`);
        return { ok: false, reason: String(msg.reason || '') };
      }
      return { ok: true, cues: this.cleanCues(msg.cues), caption: String(msg.caption || '') };
    }

    /** Captions as the world's player shows them: [startMs, durMs, text] each, in order. */
    cleanCues(list) {
      return (Array.isArray(list) ? list : []).filter(c => Array.isArray(c) && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && typeof c[2] === 'string')
        .map(c => [Number(c[0]), Number(c[1]), c[2].slice(0, 300)]).sort((x, y) => x[0] - y[0]);
    }

    /**
     * Drops what's kept for a video (every quality), here and on the lookup page, so the next
     * lookup asks YouTube afresh.
     */
    forget(id) {
      for (const k of [...this.cache.keys()]) if (k.startsWith(`${id}@`)) this.cache.delete(k);
      this.freshIds.add(id);
      this.generations.set(id, this.generation(id) + 1);
    }

    /**
     * What the world's player came over when it fetched a lookup's playlists, from the server
     * (server/youtube/hls.js): mismatch when it came over IPv4 and YouTube tied the addresses to
     * IPv6, which YouTube refuses. Null when the server couldn't be asked.
     * @param {string} m
     * @returns {Promise<{seen: boolean, mismatch: boolean}|null>}
     */
    async seen(m) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const r = await fetch(`${this.core.getProtocol()}://${this.core.hostUrl}/yt-hls/seen?m=${encodeURIComponent(m)}`, { signal: controller.signal, credentials: 'omit' });
        return r.ok ? await r.json() : null;
      } catch (e) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    /** The master playlist's address on this player's server, without its query. */
    playlistBase() {
      return `${this.core.getProtocol()}://${this.core.hostUrl}/yt-hls/master.m3u8`;
    }

    /**
     * The server's short name for a lookup's packed streams (see MAX_PLAYER_URL), or '' when it gave
     * none. Asked again, waiting longer each time (SHORT_NAME_WAITS_MS), when the server doesn't
     * answer or fails: a server that has just started can be busy for a while (it gets YouTube
     * ready the first time a room needs it), and without the name the world's player can't load
     * the video. Not when it refuses `m` (a 4xx answer), which asking again won't change.
     * With a deadline, each ask waits only as long as leaves the world's player time to load the
     * video before it (SHORT_NAME_LOAD_RESERVE_MS), and none is made once too little is left:
     * then it's null, as the address is too long to play and there's no time to ask for a name.
     * @returns {Promise<string|null>}
     */
    async shortName(m, deadline) {
      for (let i = 0; i < SHORT_NAME_WAITS_MS.length; i++) {
        if (this.destroyed) return '';
        let wait = SHORT_NAME_WAITS_MS[i];
        if (Number.isFinite(deadline)) {
          const left = deadline - performance.now() - SHORT_NAME_LOAD_RESERVE_MS;
          if (left < SHORT_NAME_MIN_WAIT_MS) {
            console.warn(`[YouTubeNative] No time left to ask the server for a short name${i ? ' again' : ''}.`);
            return null;
          }
          wait = Math.min(wait, left);
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), wait);
        let why;
        try {
          // In the body, not the address: a proxy in front of the server may refuse an address this
          // long. Plain text keeps it a simple request (no preflight).
          const r = await fetch(`${this.core.getProtocol()}://${this.core.hostUrl}/yt-hls/keep`, {
            method: 'POST', body: m, headers: { 'Content-Type': 'text/plain' }, signal: controller.signal, credentials: 'omit'
          });
          if (r.ok) {
            const k = (await r.json()).k;
            if (typeof k === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k)) return k;
            why = 'an answer without a name';
          } else {
            why = `HTTP ${r.status}`;
            if (r.status >= 400 && r.status < 500) {
              console.warn(`[YouTubeNative] The server refused a short name (${why}).`);
              return '';
            }
          }
        } catch (e) {
          why = controller.signal.aborted ? `no answer in ${Math.round(wait / 100) / 10}s` : String(e && e.message || e);
        } finally {
          clearTimeout(timer);
        }
        const again = i + 1 < SHORT_NAME_WAITS_MS.length;
        console.warn(`[YouTubeNative] No short name from the server (${why})${again ? ', asking again.' : '.'}`);
      }
      return '';
    }

    /**
     * No short name for an address too long for the world's player (see MAX_PLAYER_URL) and no time
     * left to ask: a passing failure, so the screen's browser plays it (native-video.js).
     */
    noTimeToShorten() {
      return { ok: false, reason: "No time left to shorten the playlist's address." };
    }

    /** Keeps a lookup: expired ones go, and the oldest past CACHE_MAX (captions and all). */
    remember(key, answer) {
      const now = Date.now();
      for (const [k, v] of this.cache) if (now - v.at >= CACHE_MS) this.cache.delete(k);
      this.cache.delete(key);
      this.cache.set(key, { at: now, answer });
      while (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
    }

    destroy() {
      this.destroyed = true;
      clearTimeout(this.injectTimer);
      clearTimeout(this.readyTimer);
      this.pending.forEach(p => { clearTimeout(p.timer); p.resolve({ ok: false, reason: 'The player was removed.' }); });
      this.pending.clear();
      this.readyWaiters.splice(0).forEach(w => w(false));
      if (this.endBlockTest) this.endBlockTest();
      if (this.second) this.removeSecond(this.second);
      if (this.go) this.core.destroyObject(this.go);
      this.go = null;
      this.component = null;
    }
  };
})();
